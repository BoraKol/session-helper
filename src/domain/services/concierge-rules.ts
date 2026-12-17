import type {
  AuditEventType,
  AuditLogEntry,
  BookingRecord,
  BusinessConfig,
  ChatMessage,
  ChatSession,
  ServiceItem,
} from '../entities';
import type { ConciergeProcessInput, ConciergeProcessResult } from '../ports';
import {
  buildKvkkConsentMessage,
  buildMedicalBoundaryReminder,
  detectSensitiveMedicalContent,
  extractIntentFromMessage,
  isErasureCommand,
  isExplicitConsent,
  shortHashRef,
} from './privacy-guard';
import {
  getDefaultReminderTemplates,
  renderReminderPreview,
  sanitizeReminderTemplates,
} from './reminder-service';
import {
  createZeroPiiBooking,
  formatWorkingDaysLabelTR,
  generateSafeId,
  getAvailableSlots,
  getLunchBreakRange,
  getTomorrowDateISO,
  isClinicOpenOnDate,
  parseMinutes,
  toLocalDateISO,
} from './scheduling-service';
import { ENTRY_TRIGGERS } from './sector-templates';

/**
 * Chain-of-Responsibility context shared across concierge pipeline stages.
 * Zero external paid APIs — runs deterministically inside the dedicated Web Worker.
 */
interface PipelineContext {
  readonly config: BusinessConfig;
  readonly session: ChatSession;
  readonly bookings: BookingRecord[];
  readonly effectiveText: string;
  readonly now: Date;
  readonly nowISO: string;
  readonly sessionPatch: Partial<Omit<ChatSession, 'sessionId' | 'messages'>>;
  readonly newMessages: ChatMessage[];
  readonly auditLogs: AuditLogEntry[];
  createdBooking?: BookingRecord;
  purged?: boolean;
  handled: boolean;
}

type PipelineHandler = (ctx: PipelineContext) => void;

const DAY_NAMES_TR: ReadonlyArray<{ keyword: string; weekday: number }> = [
  { keyword: 'pazar', weekday: 0 },
  { keyword: 'pazartesi', weekday: 1 },
  { keyword: 'salı', weekday: 2 },
  { keyword: 'sali', weekday: 2 },
  { keyword: 'çarşamba', weekday: 3 },
  { keyword: 'carsamba', weekday: 3 },
  { keyword: 'perşembe', weekday: 4 },
  { keyword: 'persembe', weekday: 4 },
  { keyword: 'cuma', weekday: 5 },
  { keyword: 'cumartesi', weekday: 6 },
];

function pushAudit(
  ctx: PipelineContext,
  eventType: AuditEventType,
  summary: string,
  detail: string,
  severity: AuditLogEntry['severity'] = 'info'
): void {
  ctx.auditLogs.push({
    id: generateSafeId('log'),
    timestamp: new Date(ctx.now.getTime() + ctx.auditLogs.length * 2).toISOString(),
    eventType,
    hashedSessionRef: shortHashRef(ctx.session.hashedPhone),
    summary,
    detail,
    severity,
  });
}

function formatDateShortTR(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'long',
    weekday: 'long',
  });
}

function resolveRequestedDate(text: string, baseDate: Date): string {
  const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];

  const lower = text.toLocaleLowerCase('tr-TR');
  if (lower.includes('bugün') || lower.includes('bugun')) {
    return toLocalDateISO(baseDate);
  }
  if (lower.includes('yarın') || lower.includes('yarin')) {
    return getTomorrowDateISO(baseDate);
  }
  if (lower.includes('ertesi gün') || lower.includes('öbür gün')) {
    const dt = new Date(baseDate);
    dt.setDate(dt.getDate() + 2);
    return toLocalDateISO(dt);
  }

  for (const day of DAY_NAMES_TR) {
    if (new RegExp(`(?:^|[^\\p{L}])${day.keyword}(?=$|[^\\p{L}])`, 'iu').test(lower)) {
      const currentDay = baseDate.getDay();
      let diff = (day.weekday - currentDay + 7) % 7;
      if (diff === 0) diff = 7;
      const dt = new Date(baseDate);
      dt.setDate(dt.getDate() + diff);
      return toLocalDateISO(dt);
    }
  }

  // Match Turkish date like "15 Aralık" or "16 aralık"
  const months: Record<string, number> = {
    ocak: 0,
    şubat: 1,
    subat: 1,
    mart: 2,
    nisan: 3,
    mayıs: 4,
    mayis: 4,
    haziran: 5,
    temmuz: 6,
    ağustos: 7,
    agustos: 7,
    eylül: 8,
    eylul: 8,
    ekim: 9,
    kasım: 10,
    kasim: 10,
    aralık: 11,
    aralik: 11,
  };
  const trDateMatch = lower.match(
    /\b(\d{1,2})\s+(ocak|şubat|subat|mart|nisan|mayıs|mayis|haziran|temmuz|ağustos|agustos|eylül|eylul|ekim|kasım|kasim|aralık|aralik)\b/
  );
  if (trDateMatch) {
    const dayNum = Number(trDateMatch[1]);
    const monthIdx = months[trDateMatch[2]];
    if (Number.isFinite(dayNum) && monthIdx !== undefined) {
      const candidate = new Date(baseDate.getFullYear(), monthIdx, dayNum);
      if (candidate.getTime() < baseDate.getTime() - 24 * 60 * 60 * 1000) {
        candidate.setFullYear(candidate.getFullYear() + 1);
      }
      return toLocalDateISO(candidate);
    }
  }

  return getTomorrowDateISO(baseDate);
}

function extractTimeWindow(text: string): {
  afterTime?: string;
  beforeTime?: string;
  exactTime?: string;
} {
  const lower = text.toLocaleLowerCase('tr-TR');

  // Check if message contains an explicit filter phrase like "18:00 sonrası" or "6 dan sonra"
  const afterExplicit = lower.match(
    /\b([01]?\d|2[0-3])(?:[:.]([0-5]\d))?\s*(?:'?(?:den|dan|ten|tan)\s*sonra|sonrası|sonrasi)\b/
  );
  if (afterExplicit) {
    let hour = Number(afterExplicit[1]);
    const minute = afterExplicit[2] ? Number(afterExplicit[2]) : 0;
    if (hour <= 9 && (lower.includes('akşam') || lower.includes('aksam'))) {
      hour += 12;
    }
    return {
      afterTime: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    };
  }

  const beforeExplicit = lower.match(
    /\b([01]?\d|2[0-3])(?:[:.]([0-5]\d))?\s*(?:'?(?:den|dan|ten|tan)\s*önce|öncesi|oncesi)\b/
  );
  if (beforeExplicit) {
    const hour = Number(beforeExplicit[1]);
    const minute = beforeExplicit[2] ? Number(beforeExplicit[2]) : 0;
    return {
      beforeTime: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    };
  }

  // Exact time selection like "18:15", "14:00", "09.30"
  const exactMatch = text.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
  if (exactMatch) {
    const hh = exactMatch[1].padStart(2, '0');
    const mm = exactMatch[2];
    return { exactTime: `${hh}:${mm}` };
  }

  if (lower.includes('sabah')) {
    return { afterTime: '08:00', beforeTime: '12:30' };
  }
  if (lower.includes('öğleden sonra') || lower.includes('ogleden sonra') || lower.includes('öğle')) {
    return { afterTime: '12:30', beforeTime: '18:00' };
  }
  if (lower.includes('akşam') || lower.includes('aksam') || lower.includes('mesai sonrası')) {
    return { afterTime: '18:00' };
  }

  return {};
}

function extractClientName(text: string): string | undefined {
  const patterns = [
    /(?:adım|adim|ismim)\s+([A-ZÇĞİÖŞÜa-zçğıöşü]+(?:\s+[A-ZÇĞİÖŞÜa-zçğıöşü]+)?)/i,
    /\bben\s+([A-ZÇĞİÖŞÜ][a-zçğıöşü]+\s+[A-ZÇĞİÖŞÜ][a-zçğıöşü]+)/,
  ];
  for (const regex of patterns) {
    const match = text.match(regex);
    if (match?.[1]) {
      const candidate = match[1].trim();
      const forbidden = ['çalıştığım', 'randevu', 'online', 'yüz', 'yarın', 'sabah', 'akşam'];
      if (
        candidate.length >= 3 &&
        !forbidden.includes(candidate.toLocaleLowerCase('tr-TR').split(' ')[0])
      ) {
        return candidate
          .split(/\s+/)
          .map(
            (w) =>
              w.charAt(0).toLocaleUpperCase('tr-TR') +
              w.slice(1).toLocaleLowerCase('tr-TR')
          )
          .join(' ');
      }
    }
  }
  return undefined;
}

function resolveServiceAndMode(
  config: BusinessConfig,
  text: string,
  activeIntent?: ChatSession['activeIntent']
): { service: ServiceItem; mode: 'Online' | 'Yüz Yüze' } {
  const lower = text.toLocaleLowerCase('tr-TR');
  const wantsInPerson =
    lower.includes('yüz yüze') ||
    lower.includes('yuz yuze') ||
    lower.includes('klinikte') ||
    lower.includes('ofiste') ||
    activeIntent === 'KLINIK_QR_YUZ_YUZE';
  const wantsOnline =
    lower.includes('online') ||
    lower.includes('çevrimiçi') ||
    activeIntent === 'ONLINE_ON_GORUSME';

  // Try matching a configured service by keyword overlap
  let bestService: ServiceItem | undefined;
  let bestScore = 0;

  for (const srv of config.services) {
    const words = srv.name
      .toLocaleLowerCase('tr-TR')
      .split(/[\s&/,-]+/)
      .filter((w) => w.length >= 4);
    let score = 0;
    for (const w of words) {
      if (lower.includes(w)) score += 2;
    }
    if (wantsInPerson && (srv.mode === 'Yüz Yüze' || srv.mode === 'Her İkisi')) {
      score += 1;
    }
    if (wantsOnline && (srv.mode === 'Online' || srv.mode === 'Her İkisi')) {
      score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestService = srv;
    }
  }

  const service = bestService ?? config.services[0];
  let mode: 'Online' | 'Yüz Yüze';
  if (service.mode === 'Online') {
    mode = 'Online';
  } else if (service.mode === 'Yüz Yüze') {
    mode = 'Yüz Yüze';
  } else {
    mode = wantsInPerson && !wantsOnline ? 'Yüz Yüze' : 'Online';
  }

  return { service, mode };
}

function extractIntakeNote(text: string): Record<string, string> {
  const notes: Record<string, string> = {};
  const lower = text.toLocaleLowerCase('tr-TR');
  if (lower.includes('daha önce online') || lower.includes('zoom')) {
    notes['Online Görüşme Deneyimi'] = 'Daha önce online görüşme yaptı';
  }
  if (lower.includes('akşam') || lower.includes('18:00')) {
    notes['Saat Tercihi'] = 'Akşam / mesai sonrası';
  } else if (lower.includes('sabah')) {
    notes['Saat Tercihi'] = 'Sabah saatleri';
  } else if (lower.includes('öğleden sonra')) {
    notes['Saat Tercihi'] = 'Öğleden sonra';
  }
  return notes;
}

// ---------------------------------------------------------------------------
// Chain-of-Responsibility Pipeline Handlers
// ---------------------------------------------------------------------------

/** Stage 1: Instant Right-to-Erasure ("Verilerimi sil" / "IPTAL" / "STOP") */
const handleErasure: PipelineHandler = (ctx) => {
  if (isErasureCommand(ctx.effectiveText)) {
    ctx.purged = true;
    ctx.handled = true;
  }
};

/** Stage 2: Human Takeover Pause — never generate automated replies while practitioner is live */
const handleHumanTakeover: PipelineHandler = (ctx) => {
  if (ctx.session.humanTakeover) {
    pushAudit(
      ctx,
      'UZMAN_DEVRALMA',
      'Yeni mesaj uzman yanıtı için bekletiliyor',
      'Canlı devralma modu aktif olduğundan asistan yanıt üretmedi.'
    );
    ctx.handled = true;
  }
};

/** Stage 3: Mandatory KVKK Explicit Consent Gate */
const handleConsentGate: PipelineHandler = (ctx) => {
  if (ctx.session.consentStatus !== 'PENDING_CONSENT') return;

  if (!isExplicitConsent(ctx.effectiveText)) {
    const consentPrompt = buildKvkkConsentMessage(
      ctx.config.businessName,
      ctx.session.activeIntentLabel,
      ctx.config.greetingMessage
    );
    ctx.newMessages.push({
      id: generateSafeId('m'),
      sender: 'ai',
      text: consentPrompt,
      timestamp: new Date(ctx.now.getTime() + 5).toISOString(),
      kvkkGate: true,
    });
    pushAudit(
      ctx,
      'KVKK_RIZASI_ISTENDI',
      'Onay verilmeden sohbete devam edilmedi',
      'Danışandan devam etmek için açık onay tekrar talep edildi.',
      'warning'
    );
    ctx.handled = true;
    return;
  }

  // Explicit consent granted
  const consentTime = new Date(ctx.now.getTime() + 4).toISOString();
  ctx.session.consentStatus = 'CONSENT_GRANTED';
  ctx.session.consentTimestamp = consentTime;
  ctx.sessionPatch.consentStatus = 'CONSENT_GRANTED';
  ctx.sessionPatch.consentTimestamp = consentTime;

  pushAudit(
    ctx,
    'KVKK_RIZASI_ONAYLANDI',
    'Danışan devam etmek için açık onay verdi',
    'Onay kapısı geçildi; akıllı randevu asistanı yetkilendirildi.',
    'success'
  );

  // If entered via a smart channel link (Web / SMS / QR), immediately offer slots on the next open day
  if (ctx.session.activeIntent && ctx.session.activeIntent !== 'DIRECT_MESSAGE') {
    const { service, mode } = resolveServiceAndMode(
      ctx.config,
      ctx.session.activeIntentLabel || '',
      ctx.session.activeIntent
    );

    let targetDate = getTomorrowDateISO(ctx.now);
    let slots: ReturnType<typeof getAvailableSlots> = [];
    for (let offset = 1; offset <= 7; offset++) {
      const candidate = new Date(ctx.now);
      candidate.setDate(candidate.getDate() + offset);
      const candidateISO = toLocalDateISO(candidate);
      const found = getAvailableSlots({
        config: ctx.config,
        date: candidateISO,
        durationMinutes: service.durationMinutes,
        existingBookings: ctx.bookings,
      });
      if (found.length > 0) {
        targetDate = candidateISO;
        slots = found;
        break;
      }
    }
    const topSlots = slots.slice(0, 3).map((s) => s.startTime);
    ctx.sessionPatch.lastToolCall = 'check_availability()';

    pushAudit(
      ctx,
      'CONCIERGE_ARAC_CAGRISI',
      'Takvimdeki uygun saatler kontrol edildi',
      `${targetDate} (${service.name}) -> ${slots.length} uygun slot`
    );

    const slotOffer =
      topSlots.length > 0
        ? `Onayınız için teşekkür ederim. ${formatDateShortTR(targetDate)} için **${service.name}** (${service.durationMinutes} dk · ${mode}) uygun saatlerimiz: ${topSlots.join(', ')}. Hangisini sizin için ayıralım?`
        : `Onayınız için teşekkür ederim. ${service.name} için önümüzdeki günlerde uygun saatlerimiz dolu görünüyor; farklı bir tarih belirtmek ister misiniz?`;

    ctx.newMessages.push({
      id: generateSafeId('m'),
      sender: 'ai',
      text: slotOffer,
      timestamp: new Date(ctx.now.getTime() + 10).toISOString(),
    });
    ctx.handled = true;
    return;
  }

  const serviceNames = ctx.config.services.map((s) => s.name).join(', ');
  ctx.newMessages.push({
    id: generateSafeId('m'),
    sender: 'ai',
    text: `Onayınız için teşekkür ederim. ${ctx.config.businessName} için randevu planlamanıza yardımcı olabilirim. Hangi hizmetimiz (${serviceNames}) ve hangi gün/saat aralığı için müsaitlik kontrol edelim?`,
    timestamp: new Date(ctx.now.getTime() + 10).toISOString(),
  });
  ctx.handled = true;
};

/** Stage 4: Deterministic Non-Medical Privacy Guardrail */
const handleMedicalGuardrail: PipelineHandler = (ctx) => {
  const medicalCheck = detectSensitiveMedicalContent(ctx.effectiveText);
  if (!medicalCheck.detected) return;

  ctx.newMessages.push({
    id: generateSafeId('m'),
    sender: 'ai',
    text: buildMedicalBoundaryReminder(ctx.config.businessName),
    timestamp: new Date(ctx.now.getTime() + 10).toISOString(),
    medicalGuardrail: true,
  });
  ctx.sessionPatch.lastToolCall = 'flag_medical_boundary()';

  pushAudit(
    ctx,
    'TIBBI_SINIR_KORUMASI',
    'Sağlık bilgisi sohbet dışında tutuldu ve uyarı yapıldı',
    `Sağlık içeriği (${medicalCheck.matchedTerms.slice(0, 3).join(', ')}) kayıt dışı bırakıldı; sohbet randevu planlamasına yönlendirildi.`,
    'danger'
  );
  ctx.handled = true;
};

/** Stage 5: Natural Turkish Appointment Availability & Zero-PII Booking Engine */
const handleSchedulingIntent: PipelineHandler = (ctx) => {
  pushAudit(
    ctx,
    'PII_TOKENIZASYON',
    'Mesaj telefon numarası gizlenerek yerel motorda işlendi',
    `Aktarılan oturum kimliği: ${shortHashRef(ctx.session.hashedPhone)} (sıfır dış API).`
  );

  const extractedName = extractClientName(ctx.effectiveText);
  const effectiveName =
    extractedName ||
    (ctx.session.localClientName &&
    ctx.session.localClientName !== 'Yeni Danışan' &&
    ctx.session.localClientName !== 'Yeni Test Danışanı'
      ? ctx.session.localClientName
      : 'Danışan');

  if (extractedName) {
    ctx.sessionPatch.localClientName = extractedName;
  }

  const mergedIntake = {
    ...ctx.session.intakeAnswers,
    ...extractIntakeNote(ctx.effectiveText),
  };
  if (Object.keys(mergedIntake).length > Object.keys(ctx.session.intakeAnswers).length) {
    ctx.sessionPatch.intakeAnswers = mergedIntake;
  }

  const lower = ctx.effectiveText.toLocaleLowerCase('tr-TR');
  const targetDate = resolveRequestedDate(ctx.effectiveText, ctx.now);
  const timeWindow = extractTimeWindow(ctx.effectiveText);
  const { service, mode } = resolveServiceAndMode(
    ctx.config,
    ctx.effectiveText,
    ctx.session.activeIntent
  );

  // Price or duration question without explicit time booking
  if (
    !timeWindow.exactTime &&
    (lower.includes('fiyat') ||
      lower.includes('ücret') ||
      lower.includes('süre') ||
      lower.includes('kaç dakika') ||
      lower.includes('ne kadar'))
  ) {
    const summaryList = ctx.config.services
      .map((s) => `${s.name} (${s.durationMinutes} dk · ${s.mode})`)
      .join(', ');
    ctx.newMessages.push({
      id: generateSafeId('m'),
      sender: 'ai',
      text: `${ctx.config.businessName} bünyesinde sunduğumuz hizmetler: ${summaryList}. Güncel ücret bilgisi randevu teyidinde paylaşılır. Hangi gün ve saat aralığı için müsaitlik bakalım?`,
      timestamp: new Date(ctx.now.getTime() + 10).toISOString(),
    });
    ctx.handled = true;
    return;
  }

  // Exact time selected -> verify working day, working hours, lunch break & full range overlap (with buffer) before booking!
  if (timeWindow.exactTime) {
    if (!isClinicOpenOnDate(ctx.config, targetDate)) {
      ctx.sessionPatch.lastToolCall = 'check_availability()';
      ctx.newMessages.push({
        id: generateSafeId('m'),
        sender: 'ai',
        text: `${formatDateShortTR(targetDate)} kliniğimizin kapalı olduğu bir gündür (${formatWorkingDaysLabelTR(ctx.config.workingDays)}). Çalışma günlerimizden birini yazabilir misiniz?`,
        timestamp: new Date(ctx.now.getTime() + 10).toISOString(),
      });
      ctx.handled = true;
      return;
    }

    const allSlotsForDay = getAvailableSlots({
      config: ctx.config,
      date: targetDate,
      durationMinutes: service.durationMinutes,
      existingBookings: ctx.bookings,
    });

    const requestedStart = parseMinutes(timeWindow.exactTime, -1);
    const requestedEnd = requestedStart + service.durationMinutes;
    const workStartMin = parseMinutes(ctx.config.workStart || '09:00', 9 * 60);
    const workEndMin = parseMinutes(ctx.config.workEnd || '20:00', 20 * 60);
    const buffer = Math.max(0, ctx.config.bufferMinutes ?? 15);
    const lunch = getLunchBreakRange(ctx.config);

    // Block already-elapsed clock times when user explicitly asks for today
    if (targetDate === toLocalDateISO(ctx.now)) {
      const nowMinutes = ctx.now.getHours() * 60 + ctx.now.getMinutes();
      if (requestedStart <= nowMinutes) {
        const remainingToday = allSlotsForDay
          .filter((s) => parseMinutes(s.startTime, 0) > nowMinutes)
          .slice(0, 3)
          .map((s) => s.startTime);
        ctx.sessionPatch.lastToolCall = 'check_availability()';
        ctx.newMessages.push({
          id: generateSafeId('m'),
          sender: 'ai',
          text:
            remainingToday.length > 0
              ? `Saat ${timeWindow.exactTime} geçmiş görünüyor. Bugün için kalan uygun saatlerimiz: ${remainingToday.join(', ')}. Hangisini ayıralım?`
              : `Saat ${timeWindow.exactTime} geçmiş görünüyor ve bugün için kalan uygun saatimiz kalmadı. Yarın için uygun saatlere bakalım mı?`,
          timestamp: new Date(ctx.now.getTime() + 10).toISOString(),
        });
        ctx.handled = true;
        return;
      }
    }

    if (requestedStart < workStartMin || requestedEnd > workEndMin) {
      const alternatives = allSlotsForDay.slice(0, 3).map((s) => s.startTime);
      ctx.sessionPatch.lastToolCall = 'check_availability()';
      pushAudit(
        ctx,
        'CONCIERGE_ARAC_CAGRISI',
        'Çalışma saatleri dışı talep; uygun saatler önerildi',
        `${targetDate} ${timeWindow.exactTime} çalışma saatleri (${ctx.config.workStart}–${ctx.config.workEnd}) dışında`
      );
      ctx.newMessages.push({
        id: generateSafeId('m'),
        sender: 'ai',
        text: `Çalışma saatlerimiz ${ctx.config.workStart}–${ctx.config.workEnd} arasındadır. ${formatDateShortTR(targetDate)} için uygun saatlerimiz: ${alternatives.join(', ') || 'ertesi gün uygun slotlar mevcut'}. Hangisini ayıralım?`,
        timestamp: new Date(ctx.now.getTime() + 10).toISOString(),
      });
      ctx.handled = true;
      return;
    }

    if (lunch && requestedStart < lunch.end && requestedEnd > lunch.start) {
      const alternatives = allSlotsForDay.slice(0, 3).map((s) => s.startTime);
      ctx.sessionPatch.lastToolCall = 'check_availability()';
      ctx.newMessages.push({
        id: generateSafeId('m'),
        sender: 'ai',
        text: `${lunch.startLabel}–${lunch.endLabel} arası öğle molamızdır. ${formatDateShortTR(targetDate)} için uygun saatlerimiz: ${alternatives.join(', ') || 'farklı bir gün seçebilirsiniz'}. Hangisini ayıralım?`,
        timestamp: new Date(ctx.now.getTime() + 10).toISOString(),
      });
      ctx.handled = true;
      return;
    }

    const isOccupied = ctx.bookings.some((b) => {
      if (b.date !== targetDate || b.status !== 'Onaylandı') return false;
      const bStart = parseMinutes(b.startTime, 0);
      const bEnd = parseMinutes(b.endTime, bStart + service.durationMinutes);
      return requestedStart < bEnd + buffer && requestedEnd + buffer > bStart;
    });

    if (isOccupied) {
      const alternatives = allSlotsForDay.slice(0, 3).map((s) => s.startTime);
      ctx.sessionPatch.lastToolCall = 'check_availability()';
      pushAudit(
        ctx,
        'CONCIERGE_ARAC_CAGRISI',
        'Çakışma algılandı; alternatif saatler önerildi',
        `${targetDate} ${timeWindow.exactTime} dolu -> ${alternatives.length} alternatif`
      );

      ctx.newMessages.push({
        id: generateSafeId('m'),
        sender: 'ai',
        text: `${formatDateShortTR(targetDate)} saat ${timeWindow.exactTime} başka bir randevu ile çakışıyor. Aynı gün için uygun saatlerimiz: ${alternatives.join(', ') || 'ertesi gün uygun slotlar mevcut'}. Hangisini ayıralım?`,
        timestamp: new Date(ctx.now.getTime() + 10).toISOString(),
      });
      ctx.handled = true;
      return;
    }

    const booking = createZeroPiiBooking({
      config: ctx.config,
      service,
      mode,
      date: targetDate,
      startTime: timeWindow.exactTime,
      sessionId: ctx.session.sessionId,
      hashedPhone: ctx.session.hashedPhone,
      localClientName: effectiveName,
      intakeAnswers: mergedIntake,
      nowISO: ctx.nowISO,
    });

    ctx.createdBooking = booking;
    ctx.sessionPatch.localClientName = booking.localClientName;
    ctx.sessionPatch.lastToolCall = 'create_appointment()';

    pushAudit(
      ctx,
      'CONCIERGE_ARAC_CAGRISI',
      'Yeni randevu takvime işlendi',
      `${booking.zeroPiiCalendarTitle} (${booking.date} ${booking.startTime})`
    );
    pushAudit(
      ctx,
      'TAKVIM_SIFIR_PII',
      'Takvime danışan adı gizlenerek kayıt eklendi',
      `Harici takvim başlığı: "${booking.zeroPiiCalendarTitle}". Danışan adı veya telefon gönderilmedi.`,
      'success'
    );

    const greetingPrefix =
      effectiveName !== 'Danışan' ? `Teşekkürler ${effectiveName}. ` : 'Harika. ';

    const defaultTemplates = getDefaultReminderTemplates({
      sector: ctx.config.sector,
      businessName: ctx.config.businessName,
      practitionerName: ctx.config.practitionerName,
    });
    const clinicTemplates = sanitizeReminderTemplates(
      ctx.config.reminderTemplates,
      defaultTemplates
    );
    const confirmationTpl = clinicTemplates.find(
      (t) => t.trigger === 'confirmation' && t.enabled
    );
    const confirmationText = confirmationTpl
      ? renderReminderPreview(confirmationTpl.body, {
          businessName: ctx.config.businessName,
          practitionerName: ctx.config.practitionerName,
          serviceName: booking.serviceName,
          dateLabel: formatDateShortTR(booking.date),
          timeLabel: `${booking.startTime}–${booking.endTime}`,
          mode: booking.mode,
          meetingLink: booking.meetingLink,
        })
      : `${greetingPrefix}${formatDateShortTR(booking.date)} saat ${booking.startTime}–${booking.endTime} için **${booking.serviceName}** (${booking.mode}) randevunuz onaylandı. İsimsiz takvim davetiniz aşağıda hazırlandı.`;

    ctx.newMessages.push({
      id: generateSafeId('m'),
      sender: 'ai',
      text: confirmationText,
      timestamp: new Date(ctx.now.getTime() + 10).toISOString(),
      bookingCard: {
        bookingCode: booking.bookingCode,
        serviceName: booking.serviceName,
        mode: booking.mode,
        date: booking.date,
        startTime: booking.startTime,
        endTime: booking.endTime,
        meetingLink: booking.meetingLink,
        zeroPiiCalendarTitle: booking.zeroPiiCalendarTitle,
      },
    });
    ctx.handled = true;
    return;
  }

  // Otherwise check availability for the requested date & time-of-day window
  const availableSlots = getAvailableSlots({
    config: ctx.config,
    date: targetDate,
    durationMinutes: service.durationMinutes,
    existingBookings: ctx.bookings,
    afterTime: timeWindow.afterTime,
    beforeTime: timeWindow.beforeTime,
  });

  ctx.sessionPatch.lastToolCall = 'check_availability()';
  pushAudit(
    ctx,
    'CONCIERGE_ARAC_CAGRISI',
    'Takvimdeki uygun saatler kontrol edildi',
    `${targetDate} (${service.name}${timeWindow.afterTime ? `, ${timeWindow.afterTime}+` : ''}) -> ${availableSlots.length} uygun slot`
  );

  if (availableSlots.length === 0) {
    if (!isClinicOpenOnDate(ctx.config, targetDate)) {
      ctx.newMessages.push({
        id: generateSafeId('m'),
        sender: 'ai',
        text: `${formatDateShortTR(targetDate)} kliniğimizin kapalı olduğu bir gündür (${formatWorkingDaysLabelTR(ctx.config.workingDays)}). Çalışma günlerimizden biri için uygun saatleri kontrol etmemi ister misiniz?`,
        timestamp: new Date(ctx.now.getTime() + 10).toISOString(),
      });
      ctx.handled = true;
      return;
    }

    const fallbackSlots = getAvailableSlots({
      config: ctx.config,
      date: targetDate,
      durationMinutes: service.durationMinutes,
      existingBookings: ctx.bookings,
    }).slice(0, 3);

    const reply =
      fallbackSlots.length > 0
        ? `Belirttiğiniz saat aralığında boş yer kalmamış, ancak ${formatDateShortTR(targetDate)} günü için ${fallbackSlots.map((s) => s.startTime).join(', ')} saatlerimiz müsait. Bunlardan birini ayıralım mı?`
        : `${formatDateShortTR(targetDate)} için tüm saatlerimiz dolu görünüyor. Ertesi gün için uygun saatleri kontrol etmemi ister misiniz?`;

    ctx.newMessages.push({
      id: generateSafeId('m'),
      sender: 'ai',
      text: reply,
      timestamp: new Date(ctx.now.getTime() + 10).toISOString(),
    });
    ctx.handled = true;
    return;
  }

  const suggested = availableSlots.slice(0, 3).map((s) => s.startTime);
  const nameNote =
    extractedName ? `Memnuniyetle ${extractedName}. ` : 'Memnuniyetle. ';
  const windowLabel = timeWindow.afterTime
    ? ` (${timeWindow.afterTime} sonrası)`
    : '';

  ctx.newMessages.push({
    id: generateSafeId('m'),
    sender: 'ai',
    text: `${nameNote}${formatDateShortTR(targetDate)}${windowLabel} için **${service.name}** (${service.durationMinutes} dk · ${mode}) müsait saatlerimiz: ${suggested.join(', ')}. Hangisini sizin için onaylayalım?`,
    timestamp: new Date(ctx.now.getTime() + 10).toISOString(),
  });
  ctx.handled = true;
};

const PIPELINE: readonly PipelineHandler[] = [
  handleErasure,
  handleHumanTakeover,
  handleConsentGate,
  handleMedicalGuardrail,
  handleSchedulingIntent,
];

/**
 * Processes an incoming client message purely and deterministically.
 * Designed to execute inside the dedicated Web Worker thread.
 */
export function processConciergeMessage(
  input: ConciergeProcessInput
): ConciergeProcessResult {
  const now = input.nowISO ? new Date(input.nowISO) : new Date();
  const nowISO = now.toISOString();
  const session: ChatSession = {
    ...input.session,
    intakeAnswers: { ...input.session.intakeAnswers },
    messages: [...input.session.messages],
  };

  const { intentCode, cleanText } = extractIntentFromMessage(input.text);
  const effectiveText = cleanText || input.text.trim();

  const ctx: PipelineContext = {
    config: input.config,
    session,
    bookings: input.bookings,
    effectiveText,
    now,
    nowISO,
    sessionPatch: {},
    newMessages: [],
    auditLogs: [],
    handled: false,
  };

  if (intentCode) {
    const trigger = ENTRY_TRIGGERS.find((t) => t.intentCode === intentCode);
    session.activeIntent = intentCode;
    session.activeIntentLabel = trigger?.label || intentCode;
    ctx.sessionPatch.activeIntent = intentCode;
    ctx.sessionPatch.activeIntentLabel = session.activeIntentLabel;
    pushAudit(
      ctx,
      'INTENT_KANAL_GIRISI',
      `${trigger?.label || 'Hazır bağlantı'} ile giriş algılandı`,
      'Ön tanımlı bağlantı bağlamı sohbete işlendi.'
    );
  }

  // Check instant erasure BEFORE recording message
  handleErasure(ctx);
  if (ctx.handled) {
    return {
      purged: ctx.purged,
      sessionPatch: ctx.sessionPatch,
      newMessages: [],
      auditLogs: [],
    };
  }

  // Record incoming client message
  const incomingMessage: ChatMessage = {
    id: generateSafeId('m'),
    sender: 'client',
    text: effectiveText,
    timestamp: nowISO,
    voiceNote: input.voiceNote,
    intentTag: intentCode,
  };
  session.messages.push(incomingMessage);
  ctx.newMessages.push(incomingMessage);

  // Restart consent cycle if previously purged
  if (session.consentStatus === 'PURGED') {
    session.consentStatus = 'PENDING_CONSENT';
    session.localClientName = 'Yeni Danışan';
    ctx.sessionPatch.consentStatus = 'PENDING_CONSENT';
    ctx.sessionPatch.localClientName = 'Yeni Danışan';
  }

  // Execute remaining Chain-of-Responsibility stages
  for (let i = 1; i < PIPELINE.length; i++) {
    PIPELINE[i](ctx);
    if (ctx.handled) break;
  }

  return {
    purged: ctx.purged,
    sessionPatch: ctx.sessionPatch,
    newMessages: ctx.newMessages,
    createdBooking: ctx.createdBooking,
    auditLogs: ctx.auditLogs,
  };
}
