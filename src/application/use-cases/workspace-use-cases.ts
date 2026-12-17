import type {
  AuditLogEntry,
  BookingRecord,
  BusinessConfig,
  ChatSession,
  EntryIntentCode,
  SectorKey,
  SmsDispatchMode,
  SmsQueueItem,
  SmsReminderRecord,
  StoredClinicProfile,
  VoiceNoteMeta,
  WorkspaceSnapshot,
} from '@/domain/entities';
import type {
  IComputeEngine,
  ICryptoService,
  ILogger,
  IWorkspaceRepository,
} from '@/domain/ports';
import {
  buildGreetingForConfig,
  buildSample24hBookings,
  calculateSmsMetrics,
  createZeroPiiBooking,
  ENTRY_TRIGGERS,
  generateSafeId,
  getAvailableSlots,
  getDefaultReminderTemplates,
  maskPhoneForDisplay,
  normalizeWhatsAppPhone,
  parseMinutes,
  PRESET_ORDER,
  presetClinicId,
  renderReminderPreview,
  sanitizeBusinessConfig,
  sanitizeReminderTemplates,
  SECTOR_TEMPLATES,
  shortHashRef,
  validateBusinessConfig,
  validateSmsMessageBody,
} from '@/domain/services';
import {
  createInitialWorkspaceSnapshot,
  DEMO_SESSION_ID,
} from '../workspace-initializer';

function sortClinics(list: StoredClinicProfile[]): StoredClinicProfile[] {
  return [...list].sort((a, b) => {
    if (a.isPreset !== b.isPreset) return a.isPreset ? 1 : -1;
    if (a.isPreset && b.isPreset) {
      return PRESET_ORDER.indexOf(a.sector) - PRESET_ORDER.indexOf(b.sector);
    }
    return a.businessName.localeCompare(b.businessName, 'tr-TR');
  });
}

function belongsToClinic(
  itemClinicId: string | undefined,
  targetClinicId: string
): boolean {
  const effective = itemClinicId || presetClinicId('psychology');
  return effective === targetClinicId;
}

function withUpdatedPendingGreeting(
  sessions: ChatSession[],
  activeSessionId: string,
  clinic: StoredClinicProfile
): ChatSession[] {
  const greeting = clinic.greetingMessage?.trim() || buildGreetingForConfig(clinic);
  return sessions.map((session) => {
    const isDemo = session.sessionId === DEMO_SESSION_ID;
    const base = isDemo ? { ...session, clinicId: clinic.id } : session;
    if (
      base.sessionId !== activeSessionId ||
      base.consentStatus !== 'PENDING_CONSENT'
    ) {
      return base;
    }
    const lastGateIdx = [...base.messages]
      .reverse()
      .findIndex((m) => m.sender === 'ai' && m.kvkkGate);
    if (lastGateIdx < 0) return base;
    const realIdx = base.messages.length - 1 - lastGateIdx;
    const updatedMessages = base.messages.map((m, idx) =>
      idx === realIdx ? { ...m, text: greeting, timestamp: new Date().toISOString() } : m
    );
    return { ...base, messages: updatedMessages };
  });
}

/**
 * Application Use Cases: orchestrates pure Domain rules, Web Worker compute,
 * Web Crypto PII protection, and Repository persistence.
 */
export class WorkspaceUseCases {
  private readonly repo: IWorkspaceRepository;
  private readonly compute: IComputeEngine;
  private readonly crypto: ICryptoService;
  private readonly logger: ILogger;

  constructor(deps: {
    repo: IWorkspaceRepository;
    compute: IComputeEngine;
    crypto: ICryptoService;
    logger: ILogger;
  }) {
    this.repo = deps.repo;
    this.compute = deps.compute;
    this.crypto = deps.crypto;
    this.logger = deps.logger;
  }

  public async loadOrInitWorkspace(ownerId: string): Promise<WorkspaceSnapshot> {
    const existing = await this.repo.load(ownerId);
    if (existing && existing.clinics.length > 0) {
      this.logger.info('workspace', 'Loaded encrypted local workspace', {
        clinics: existing.clinics.length,
        bookings: existing.bookings.length,
      });
      return existing;
    }
    const created = await createInitialWorkspaceSnapshot(ownerId, this.crypto);
    const persisted = await this.persist(created);
    this.logger.info('workspace', 'Initialized new local workspace', { ownerId });
    return persisted;
  }

  private async persist(next: WorkspaceSnapshot): Promise<WorkspaceSnapshot> {
    const reconciled = await this.repo.save(next);
    return reconciled ?? next;
  }

  public async selectSector(
    snapshot: WorkspaceSnapshot,
    sector: SectorKey
  ): Promise<{ snapshot: WorkspaceSnapshot; clinicName: string }> {
    const targetId = presetClinicId(sector);
    let clinics = snapshot.clinics;
    let target = clinics.find((c) => c.id === targetId);

    if (!target) {
      target = sanitizeBusinessConfig(
        { ...structuredClone(SECTOR_TEMPLATES[sector]), id: targetId },
        true
      );
      clinics = sortClinics([...clinics, target]);
    }

    const next: WorkspaceSnapshot = {
      ...snapshot,
      clinics,
      pointers: { ...snapshot.pointers, activeClinicId: target.id },
      sessions: withUpdatedPendingGreeting(
        snapshot.sessions,
        snapshot.pointers.activeSessionId,
        target
      ),
      updatedAt: new Date().toISOString(),
    };
    const persisted = await this.persist(next);
    this.logger.info('workspace', 'Switched sector preset', { sector });
    return { snapshot: persisted, clinicName: target.businessName };
  }

  public async selectClinic(
    snapshot: WorkspaceSnapshot,
    clinicId: string
  ): Promise<{ snapshot: WorkspaceSnapshot; clinicName: string }> {
    const target = snapshot.clinics.find((c) => c.id === clinicId);
    if (!target) return { snapshot, clinicName: '' };

    const next: WorkspaceSnapshot = {
      ...snapshot,
      pointers: { ...snapshot.pointers, activeClinicId: target.id },
      sessions: withUpdatedPendingGreeting(
        snapshot.sessions,
        snapshot.pointers.activeSessionId,
        target
      ),
      updatedAt: new Date().toISOString(),
    };
    const persisted = await this.persist(next);
    return { snapshot: persisted, clinicName: target.businessName };
  }

  public async saveClinic(
    snapshot: WorkspaceSnapshot,
    config: BusinessConfig
  ): Promise<{ snapshot: WorkspaceSnapshot; savedClinic: StoredClinicProfile }> {
    const validation = validateBusinessConfig(config);
    if (!validation.valid) {
      throw new Error(
        validation.error || 'Klinik ayarları doğrulamadan geçemedi.'
      );
    }

    const isPreset = Boolean(config.id?.startsWith('preset-'));
    const sanitized = sanitizeBusinessConfig(config, isPreset);
    const exists = snapshot.clinics.some((c) => c.id === sanitized.id);
    const clinics = sortClinics(
      exists
        ? snapshot.clinics.map((c) => (c.id === sanitized.id ? sanitized : c))
        : [...snapshot.clinics, sanitized]
    );

    const next: WorkspaceSnapshot = {
      ...snapshot,
      clinics,
      pointers: { ...snapshot.pointers, activeClinicId: sanitized.id },
      sessions: withUpdatedPendingGreeting(
        snapshot.sessions,
        snapshot.pointers.activeSessionId,
        sanitized
      ),
      updatedAt: new Date().toISOString(),
    };

    const persisted = await this.persist(next);
    const savedClinic =
      persisted.clinics.find((c) => c.id === sanitized.id) ?? sanitized;
    this.logger.info('workspace', 'Saved clinic configuration', {
      clinicId: savedClinic.id,
      sector: savedClinic.sector,
    });
    return { snapshot: persisted, savedClinic };
  }

  public async deleteClinic(
    snapshot: WorkspaceSnapshot,
    clinicId: string
  ): Promise<WorkspaceSnapshot> {
    const clinics = snapshot.clinics.filter((c) => c.id !== clinicId);
    const nextActiveId =
      snapshot.pointers.activeClinicId === clinicId
        ? presetClinicId('psychology')
        : snapshot.pointers.activeClinicId;

    const bookings = snapshot.bookings.filter(
      (b) => !belongsToClinic(b.clinicId, clinicId)
    );
    const smsReminders = snapshot.smsReminders.filter(
      (r) => !belongsToClinic(r.clinicId, clinicId)
    );
    const sessions = snapshot.sessions.filter(
      (s) =>
        s.sessionId === DEMO_SESSION_ID || !belongsToClinic(s.clinicId, clinicId)
    );

    const next: WorkspaceSnapshot = {
      ...snapshot,
      clinics,
      bookings,
      smsReminders,
      sessions,
      pointers: { ...snapshot.pointers, activeClinicId: nextActiveId },
      updatedAt: new Date().toISOString(),
    };
    const persisted = await this.persist(next);
    this.logger.info('workspace', 'Deleted saved clinic profile', { clinicId });
    return persisted;
  }

  public async selectSession(
    snapshot: WorkspaceSnapshot,
    sessionId: string
  ): Promise<WorkspaceSnapshot> {
    if (!snapshot.sessions.some((s) => s.sessionId === sessionId)) {
      return snapshot;
    }
    const next: WorkspaceSnapshot = {
      ...snapshot,
      pointers: { ...snapshot.pointers, activeSessionId: sessionId },
      updatedAt: new Date().toISOString(),
    };
    return this.persist(next);
  }

  public async sendClientMessage(params: {
    snapshot: WorkspaceSnapshot;
    clinic: StoredClinicProfile;
    session: ChatSession;
    text: string;
    voiceNote?: VoiceNoteMeta;
  }): Promise<{ snapshot: WorkspaceSnapshot; createdBooking?: BookingRecord }> {
    const { snapshot, clinic, session, text, voiceNote } = params;
    const clinicBookings = snapshot.bookings.filter((b) =>
      belongsToClinic(b.clinicId, clinic.id)
    );
    const result = await this.compute.processClientMessage({
      config: clinic,
      session,
      bookings: clinicBookings,
      text,
      voiceNote,
      nowISO: new Date().toISOString(),
    });

    if (result.purged) {
      const purged = await this.purgeSession(snapshot, session.sessionId);
      return { snapshot: purged };
    }

    const nowISO = new Date().toISOString();
    const sessions = snapshot.sessions.map((s) => {
      if (s.sessionId !== session.sessionId) return s;
      return {
        ...s,
        ...result.sessionPatch,
        intakeAnswers: result.sessionPatch.intakeAnswers ?? s.intakeAnswers,
        messages: [...s.messages, ...result.newMessages].slice(-100),
        updatedAt: nowISO,
      };
    });

    const bookings = result.createdBooking
      ? [result.createdBooking, ...snapshot.bookings]
      : snapshot.bookings;

    const auditLogs = [...result.auditLogs.reverse(), ...snapshot.auditLogs].slice(
      0,
      60
    );

    const next: WorkspaceSnapshot = {
      ...snapshot,
      sessions,
      bookings,
      auditLogs,
      updatedAt: nowISO,
    };

    const persisted = await this.persist(next);
    this.logger.info('concierge', 'Processed client message', {
      workerMode: this.compute.mode,
      bookingCreated: Boolean(result.createdBooking),
      auditEvents: result.auditLogs.length,
    });

    return { snapshot: persisted, createdBooking: result.createdBooking };
  }

  public async resetOrTriggerDemoSession(params: {
    snapshot: WorkspaceSnapshot;
    clinic: StoredClinicProfile;
    intentCode?: EntryIntentCode;
  }): Promise<WorkspaceSnapshot> {
    const { snapshot, clinic, intentCode } = params;
    const now = new Date();
    const nowISO = now.toISOString();
    const demoPhone = `90532${Math.floor(1000000 + Math.random() * 8999999)}`;
    const hashed = await this.crypto.sha256Hex(
      `session-helper:${snapshot.ownerId}:${demoPhone}`
    );
    const trigger = intentCode
      ? ENTRY_TRIGGERS.find((t) => t.intentCode === intentCode)
      : undefined;

    const defaultGreeting =
      clinic.greetingMessage?.trim() || buildGreetingForConfig(clinic);
    let greeting = defaultGreeting;
    if (intentCode === 'CEVAPSIZ_CAGRI_DONUS') {
      const defaults = getDefaultReminderTemplates(clinic);
      const templates = sanitizeReminderTemplates(
        clinic.reminderTemplates,
        defaults
      );
      const missedTpl = templates.find(
        (t) => t.trigger === 'missed_call' && t.enabled
      );
      if (missedTpl) {
        const renderedMissed = renderReminderPreview(missedTpl.body, {
          businessName: clinic.businessName,
          practitionerName: clinic.practitionerName,
          serviceName: clinic.services[0]?.name || 'Ön Görüşme',
          dateLabel: 'Yarın',
          timeLabel: clinic.workStart,
          mode:
            clinic.services[0]?.mode === 'Yüz Yüze' ? 'Yüz Yüze' : 'Online',
        });
        greeting = `${renderedMissed}\n\nGizliliğiniz için bu sohbet yalnızca randevu amaçlıdır; başlamak için **Onaylıyorum** yazabilirsiniz.`;
      }
    }
    const messages = [];

    if (trigger && intentCode) {
      messages.push({
        id: generateSafeId('m'),
        sender: 'client' as const,
        text: trigger.prefilledMessage.replace(/\[INTENT:[A-Z0-9_]+\]/i, '').trim(),
        intentTag: intentCode,
        timestamp: nowISO,
      });
    }

    messages.push({
      id: generateSafeId('m'),
      sender: 'ai' as const,
      text: greeting,
      timestamp: new Date(now.getTime() + 10).toISOString(),
      kvkkGate: true,
    });

    const freshSession: ChatSession = {
      sessionId: DEMO_SESSION_ID,
      clinicId: clinic.id,
      hashedPhone: hashed,
      displayPhoneMasked: maskPhoneForDisplay(demoPhone),
      localClientName: 'Yeni Danışan',
      consentStatus: 'PENDING_CONSENT',
      activeIntent: intentCode,
      activeIntentLabel: trigger?.label,
      humanTakeover: false,
      intakeAnswers: {},
      messages,
      updatedAt: nowISO,
    };

    const exists = snapshot.sessions.some((s) => s.sessionId === DEMO_SESSION_ID);
    const sessions = exists
      ? snapshot.sessions.map((s) =>
          s.sessionId === DEMO_SESSION_ID ? freshSession : s
        )
      : [freshSession, ...snapshot.sessions];

    const auditEntry: AuditLogEntry = {
      id: generateSafeId('log'),
      timestamp: nowISO,
      eventType: intentCode ? 'INTENT_KANAL_GIRISI' : 'PII_TOKENIZASYON',
      hashedSessionRef: shortHashRef(hashed),
      summary: intentCode
        ? `${trigger?.label || 'Hazır bağlantı'} üzerinden sohbet başladı`
        : 'Yeni sohbet gizli kimlikle başlatıldı',
      detail: intentCode
        ? 'Ön tanımlı bağlantı bağlamı oturuma eklendi; danışan onayı bekleniyor.'
        : `Oturum ${shortHashRef(hashed)} onay bekler durumda açıldı.`,
      severity: 'info',
    };

    const next: WorkspaceSnapshot = {
      ...snapshot,
      pointers: {
        activeClinicId: clinic.id,
        activeSessionId: DEMO_SESSION_ID,
      },
      sessions,
      auditLogs: [auditEntry, ...snapshot.auditLogs].slice(0, 60),
      updatedAt: nowISO,
    };

    return this.persist(next);
  }

  public async toggleHumanTakeover(params: {
    snapshot: WorkspaceSnapshot;
    sessionId: string;
    enabled: boolean;
    practitionerLabel: string;
  }): Promise<WorkspaceSnapshot> {
    const { snapshot, sessionId, enabled, practitionerLabel } = params;
    const target = snapshot.sessions.find((s) => s.sessionId === sessionId);
    if (!target) return snapshot;

    const nowISO = new Date().toISOString();
    const sessions = snapshot.sessions.map((s) => {
      if (s.sessionId !== sessionId) return s;
      return {
        ...s,
        humanTakeover: enabled,
        updatedAt: nowISO,
        messages: [
          ...s.messages,
          {
            id: generateSafeId('m'),
            sender: 'system' as const,
            text: enabled
              ? `${practitionerLabel} sohbeti canlı olarak devraldı. Randevu asistanı geçici olarak duraklatıldı.`
              : 'Randevu asistanı yeniden etkinleştirildi.',
            timestamp: nowISO,
          },
        ],
      };
    });

    const auditEntry: AuditLogEntry = {
      id: generateSafeId('log'),
      timestamp: nowISO,
      eventType: 'UZMAN_DEVRALMA',
      hashedSessionRef: shortHashRef(target.hashedPhone),
      summary: enabled
        ? 'Uzman sohbeti canlı olarak devraldı'
        : 'Sohbet yeniden randevu asistanına devredildi',
      detail: `Uzman: ${practitionerLabel}`,
      severity: enabled ? 'warning' : 'info',
    };

    const next: WorkspaceSnapshot = {
      ...snapshot,
      sessions,
      auditLogs: [auditEntry, ...snapshot.auditLogs].slice(0, 60),
      updatedAt: nowISO,
    };

    return this.persist(next);
  }

  public async sendPractitionerReply(params: {
    snapshot: WorkspaceSnapshot;
    sessionId: string;
    text: string;
  }): Promise<WorkspaceSnapshot> {
    const trimmed = params.text.trim();
    if (!trimmed) return params.snapshot;
    const nowISO = new Date().toISOString();

    const sessions = params.snapshot.sessions.map((s) => {
      if (s.sessionId !== params.sessionId) return s;
      return {
        ...s,
        humanTakeover: true,
        updatedAt: nowISO,
        messages: [
          ...s.messages,
          {
            id: generateSafeId('m'),
            sender: 'practitioner' as const,
            text: trimmed,
            timestamp: nowISO,
          },
        ],
      };
    });

    const next: WorkspaceSnapshot = {
      ...params.snapshot,
      sessions,
      updatedAt: nowISO,
    };
    return this.persist(next);
  }

  public async purgeSession(
    snapshot: WorkspaceSnapshot,
    sessionId: string
  ): Promise<WorkspaceSnapshot> {
    const target = snapshot.sessions.find((s) => s.sessionId === sessionId);
    if (!target) return snapshot;

    const nowISO = new Date().toISOString();
    const sessions = snapshot.sessions.filter((s) => s.sessionId !== sessionId);
    const bookings = snapshot.bookings.filter((b) => b.sessionId !== sessionId);
    const smsReminders = snapshot.smsReminders.filter(
      (r) => r.sessionId !== sessionId
    );

    const auditEntry: AuditLogEntry = {
      id: generateSafeId('log'),
      timestamp: nowISO,
      eventType: 'UNUTULMA_HAKKI',
      hashedSessionRef: shortHashRef(target.hashedPhone),
      summary: 'Oturum ve randevu kayıtları kalıcı olarak silindi',
      detail:
        'KVKK Madde 7 gereği sohbet geçmişi, randevular ve ilişkili SMS kuyruğu temizlendi.',
      severity: 'danger',
    };

    const nextActiveSessionId =
      snapshot.pointers.activeSessionId === sessionId
        ? sessions[0]?.sessionId ?? ''
        : snapshot.pointers.activeSessionId;

    const next: WorkspaceSnapshot = {
      ...snapshot,
      pointers: { ...snapshot.pointers, activeSessionId: nextActiveSessionId },
      sessions,
      bookings,
      smsReminders,
      auditLogs: [auditEntry, ...snapshot.auditLogs].slice(0, 60),
      updatedAt: nowISO,
    };

    const persisted = await this.persist(next);
    this.logger.warn('privacy', 'Session purged per Right-to-Erasure', {
      sessionRef: shortHashRef(target.hashedPhone),
    });
    return persisted;
  }

  public async dispatchSmsReminders(params: {
    snapshot: WorkspaceSnapshot;
    clinicId: string;
    entries: Array<{ item: SmsQueueItem; messageBody: string }>;
    mode: SmsDispatchMode;
  }): Promise<WorkspaceSnapshot> {
    const { snapshot, clinicId, entries, mode } = params;
    if (entries.length === 0) return snapshot;

    for (const entry of entries) {
      const check = validateSmsMessageBody(entry.messageBody);
      if (!check.valid) {
        throw new Error(
          check.error || 'SMS metni gizlilik kurallarına uygun değil.'
        );
      }
    }

    const nowISO = new Date().toISOString();
    const byId = new Map(snapshot.smsReminders.map((r) => [r.id, r]));
    const newLogs: AuditLogEntry[] = [];

    for (const { item, messageBody } of entries) {
      const cleanBody = messageBody.trim();
      const segs = calculateSmsMetrics(cleanBody).segmentCount;
      const receiptId = `SMS-${this.crypto.generateRandomHex(4).toUpperCase()}`;

      const record: SmsReminderRecord = {
        id: item.reminderId,
        clinicId,
        bookingId: item.booking.id,
        bookingCode: item.booking.bookingCode,
        sessionId: item.booking.sessionId,
        recipientMasked: item.recipientMasked,
        localClientName: item.booking.localClientName,
        serviceName: item.booking.serviceName,
        appointmentDate: item.booking.date,
        appointmentTime: item.booking.startTime,
        scheduledFor: item.scheduledForISO,
        messageBody: cleanBody,
        segmentCount: segs,
        status: 'dispatched',
        dispatchMode: mode,
        receiptId,
        dispatchedAt: nowISO,
        createdAt: item.persisted?.createdAt ?? nowISO,
        updatedAt: nowISO,
      };
      byId.set(record.id, record);

      newLogs.push({
        id: generateSafeId('log'),
        timestamp: nowISO,
        eventType: 'SMS_HATIRLATMA_GONDERILDI',
        hashedSessionRef: shortHashRef(item.booking.hashedPhone),
        summary: `24 saatlik SMS hatırlatması gönderildi (${receiptId})`,
        detail: `${item.recipientMasked} alıcısına ${segs} parça SMS (${mode === 'auto_batch' ? 'toplu kuyruk' : 'tekil gönderim'}) kaydedildi.`,
        severity: 'success',
      });
    }

    const next: WorkspaceSnapshot = {
      ...snapshot,
      smsReminders: Array.from(byId.values()),
      auditLogs: [...newLogs, ...snapshot.auditLogs].slice(0, 60),
      updatedAt: nowISO,
    };

    const persisted = await this.persist(next);
    this.logger.info('sms', 'Dispatched local SMS reminders', {
      count: entries.length,
      mode,
    });
    return persisted;
  }

  public async updateSmsStatus(params: {
    snapshot: WorkspaceSnapshot;
    clinicId: string;
    item: SmsQueueItem;
    nextStatus: 'queued' | 'skipped';
    messageBody: string;
  }): Promise<WorkspaceSnapshot> {
    const { snapshot, clinicId, item, nextStatus, messageBody } = params;
    const nowISO = new Date().toISOString();
    const byId = new Map(snapshot.smsReminders.map((r) => [r.id, r]));

    byId.set(item.reminderId, {
      id: item.reminderId,
      clinicId,
      bookingId: item.booking.id,
      bookingCode: item.booking.bookingCode,
      sessionId: item.booking.sessionId,
      recipientMasked: item.recipientMasked,
      localClientName: item.booking.localClientName,
      serviceName: item.booking.serviceName,
      appointmentDate: item.booking.date,
      appointmentTime: item.booking.startTime,
      scheduledFor: item.scheduledForISO,
      messageBody: messageBody.trim(),
      segmentCount: calculateSmsMetrics(messageBody).segmentCount,
      status: nextStatus,
      dispatchMode: 'manual',
      createdAt: item.persisted?.createdAt ?? nowISO,
      updatedAt: nowISO,
    });

    const next: WorkspaceSnapshot = {
      ...snapshot,
      smsReminders: Array.from(byId.values()),
      updatedAt: nowISO,
    };
    return this.persist(next);
  }

  public async toggleAuto24hSms(
    snapshot: WorkspaceSnapshot,
    clinic: StoredClinicProfile,
    enabled: boolean
  ): Promise<WorkspaceSnapshot> {
    const defaults = getDefaultReminderTemplates(clinic);
    const templates = sanitizeReminderTemplates(
      clinic.reminderTemplates,
      defaults
    ).map((tpl) =>
      tpl.trigger === 'reminder_24h' ? { ...tpl, enabled } : tpl
    );

    const { snapshot: updated } = await this.saveClinic(snapshot, {
      ...clinic,
      reminderTemplates: templates,
    });
    return updated;
  }

  public async seedSample24hBookings(
    snapshot: WorkspaceSnapshot,
    clinic: StoredClinicProfile
  ): Promise<{ snapshot: WorkspaceSnapshot; addedCount: number }> {
    const now = new Date();
    const sample = buildSample24hBookings(clinic, now);
    const existingSessionIds = new Set(snapshot.sessions.map((s) => s.sessionId));
    const nowISO = now.toISOString();

    const newSessions: ChatSession[] = sample.sessions
      .filter((s) => !existingSessionIds.has(s.sessionId))
      .map((s) => ({
        sessionId: s.sessionId,
        clinicId: clinic.id,
        hashedPhone: s.hashedPhone,
        displayPhoneMasked: s.displayPhoneMasked,
        localClientName: s.localClientName,
        consentStatus: 'CONSENT_GRANTED',
        consentTimestamp: nowISO,
        humanTakeover: false,
        intakeAnswers: {},
        messages: [],
        updatedAt: nowISO,
      }));

    const next: WorkspaceSnapshot = {
      ...snapshot,
      sessions: [...snapshot.sessions, ...newSessions],
      bookings: [...sample.bookings, ...snapshot.bookings],
      updatedAt: nowISO,
    };
    const persisted = await this.persist(next);
    return { snapshot: persisted, addedCount: sample.bookings.length };
  }

  public async markBookingsSynced(
    snapshot: WorkspaceSnapshot,
    bookingIds: string[]
  ): Promise<WorkspaceSnapshot> {
    const targetIds = new Set(bookingIds);
    const bookings = snapshot.bookings.map((b) =>
      targetIds.has(b.id)
        ? { ...b, calendarProvider: 'Google Takvim (Bağlantı)' as const }
        : b
    );
    const next: WorkspaceSnapshot = {
      ...snapshot,
      bookings,
      updatedAt: new Date().toISOString(),
    };
    return this.persist(next);
  }

  public async updateBookingStatus(
    snapshot: WorkspaceSnapshot,
    bookingId: string,
    nextStatus: 'Onaylandı' | 'İptal Edildi'
  ): Promise<WorkspaceSnapshot> {
    const target = snapshot.bookings.find((b) => b.id === bookingId);
    if (!target || target.status === nextStatus) return snapshot;

    if (nextStatus === 'Onaylandı') {
      const targetClinicId = target.clinicId || presetClinicId('psychology');
      const targetClinic = snapshot.clinics.find((c) => c.id === targetClinicId);
      const buffer = Math.max(0, targetClinic?.bufferMinutes ?? 15);
      const targetStart = parseMinutes(target.startTime, 0);
      const targetEnd = parseMinutes(
        target.endTime,
        targetStart + Math.max(10, target.durationMinutes || 30)
      );

      const conflict = snapshot.bookings.find((b) => {
        if (
          b.id === bookingId ||
          !belongsToClinic(b.clinicId, targetClinicId) ||
          b.status !== 'Onaylandı' ||
          b.date !== target.date
        ) {
          return false;
        }
        const bStart = parseMinutes(b.startTime, 0);
        const bEnd = parseMinutes(
          b.endTime,
          bStart + Math.max(10, b.durationMinutes || 30)
        );
        return targetStart < bEnd + buffer && targetEnd + buffer > bStart;
      });
      if (conflict) {
        throw new Error(
          'Bu tarih ve saat aralığı zaten başka bir onaylı randevu veya seans arası mola süresiyle çakışıyor.'
        );
      }
    }

    const nowISO = new Date().toISOString();
    const bookings = snapshot.bookings.map((b) =>
      b.id === bookingId ? { ...b, status: nextStatus } : b
    );

    const sessions = snapshot.sessions.map((s) => {
      if (s.sessionId !== target.sessionId) return s;
      return {
        ...s,
        updatedAt: nowISO,
        messages: [
          ...s.messages,
          {
            id: generateSafeId('m'),
            sender: 'system' as const,
            text:
              nextStatus === 'İptal Edildi'
                ? `${target.date} ${target.startTime} tarihli ${target.serviceName} randevusu iptal edildi ve saat takvimde yeniden açıldı.`
                : `${target.date} ${target.startTime} tarihli ${target.serviceName} randevusu yeniden onaylandı.`,
            timestamp: nowISO,
          },
        ].slice(-100),
      };
    });

    const auditEntry: AuditLogEntry = {
      id: generateSafeId('log'),
      timestamp: nowISO,
      eventType: 'TAKVIM_SIFIR_PII',
      hashedSessionRef: shortHashRef(target.hashedPhone),
      summary:
        nextStatus === 'İptal Edildi'
          ? `Randevu iptal edildi (${target.serviceName} · ${target.startTime})`
          : `Randevu yeniden onaylandı (${target.serviceName} · ${target.startTime})`,
      detail: `${target.date} ${target.startTime} · Durum: ${nextStatus}`,
      severity: nextStatus === 'İptal Edildi' ? 'warning' : 'success',
    };

    const next: WorkspaceSnapshot = {
      ...snapshot,
      bookings,
      sessions,
      auditLogs: [auditEntry, ...snapshot.auditLogs].slice(0, 60),
      updatedAt: nowISO,
    };

    return this.persist(next);
  }

  public async createManualBooking(params: {
    snapshot: WorkspaceSnapshot;
    clinic: StoredClinicProfile;
    clientName: string;
    clientPhone?: string;
    clientEmail?: string;
    serviceId: string;
    mode: 'Online' | 'Yüz Yüze';
    date: string;
    startTime: string;
    note?: string;
  }): Promise<{ snapshot: WorkspaceSnapshot; createdBooking: BookingRecord }> {
    const { snapshot, clinic, mode, date, startTime } = params;
    const clientName = params.clientName.trim();
    if (clientName.length < 2) {
      throw new Error('Lütfen danışan adını ve soyadını girin.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new Error('Lütfen geçerli bir randevu tarihi seçin.');
    }
    const [yy, mm, dd] = date.split('-').map(Number);
    const checkDate = new Date(Date.UTC(yy, mm - 1, dd));
    if (
      checkDate.getUTCFullYear() !== yy ||
      checkDate.getUTCMonth() + 1 !== mm ||
      checkDate.getUTCDate() !== dd
    ) {
      throw new Error('Lütfen takvimde geçerli bir tarih seçin.');
    }
    if (!/^\d{2}:\d{2}$/.test(startTime)) {
      throw new Error('Lütfen geçerli bir randevu saati seçin.');
    }

    const service =
      clinic.services.find((s) => s.id === params.serviceId) ??
      clinic.services[0];
    if (!service) {
      throw new Error('Randevu için geçerli bir hizmet bulunamadı.');
    }

    const clinicBookings = snapshot.bookings.filter((b) =>
      belongsToClinic(b.clinicId, clinic.id)
    );
    const freeSlots = getAvailableSlots({
      config: clinic,
      date,
      durationMinutes: service.durationMinutes,
      existingBookings: clinicBookings,
    });
    const isSlotFree = freeSlots.some((slot) => slot.startTime === startTime);
    if (!isSlotFree) {
      throw new Error(
        'Seçilen saat bu klinikte dolu veya çalışma saatleri dışında. Lütfen başka bir müsait saat seçin.'
      );
    }

    const rawPhoneDigits = (params.clientPhone || '').replace(/\D/g, '');
    const normalizedPhone = rawPhoneDigits
      ? normalizeWhatsAppPhone(rawPhoneDigits, '')
      : '';
    if (rawPhoneDigits && !normalizedPhone) {
      throw new Error(
        'Lütfen geçerli bir telefon numarası girin (örn. 05321234567) veya boş bırakın.'
      );
    }

    const cleanedEmail = (params.clientEmail || '').trim().toLowerCase();
    if (cleanedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      throw new Error(
        'Lütfen geçerli bir danışan e-posta adresi girin veya boş bırakın.'
      );
    }

    const nowISO = new Date().toISOString();
    const phoneForHash = normalizedPhone || `manual-${generateSafeId('p')}`;
    const hashedPhone = await this.crypto.sha256Hex(
      `session-helper:${snapshot.ownerId}:${phoneForHash}`
    );
    const displayPhoneMasked = normalizedPhone
      ? maskPhoneForDisplay(normalizedPhone)
      : 'Telefon girilmedi';

    const sessionId = generateSafeId('sess');
    const createdBooking = createZeroPiiBooking({
      config: clinic,
      service,
      mode,
      date,
      startTime,
      sessionId,
      hashedPhone,
      localClientName: clientName,
      localClientPhone: normalizedPhone || undefined,
      localClientEmail: cleanedEmail || undefined,
      intakeAnswers: {
        Kayıt: 'Uzman tarafından eklendi',
        ...(params.note?.trim() ? { Not: params.note.trim().slice(0, 120) } : {}),
      },
      nowISO,
    });

    const newSession: ChatSession = {
      sessionId,
      clinicId: clinic.id,
      hashedPhone,
      displayPhoneMasked,
      localClientName: clientName,
      consentStatus: 'CONSENT_GRANTED',
      consentTimestamp: nowISO,
      humanTakeover: true,
      intakeAnswers: createdBooking.intakeAnswers,
      messages: [
        {
          id: generateSafeId('m'),
          sender: 'system',
          text: `${date} ${startTime} · ${service.name} (${mode}) randevusu uzman tarafından takvime eklendi.`,
          timestamp: nowISO,
        },
      ],
      updatedAt: nowISO,
    };

    const auditEntry: AuditLogEntry = {
      id: generateSafeId('log'),
      timestamp: nowISO,
      eventType: 'TAKVIM_SIFIR_PII',
      hashedSessionRef: shortHashRef(hashedPhone),
      summary: `Manuel randevu eklendi (${createdBooking.zeroPiiCalendarTitle})`,
      detail: `${date} ${startTime} · ${clinic.businessName}`,
      severity: 'success',
    };

    const next: WorkspaceSnapshot = {
      ...snapshot,
      sessions: [newSession, ...snapshot.sessions],
      bookings: [createdBooking, ...snapshot.bookings],
      auditLogs: [auditEntry, ...snapshot.auditLogs].slice(0, 60),
      updatedAt: nowISO,
    };

    const persisted = await this.persist(next);
    return { snapshot: persisted, createdBooking };
  }
}
