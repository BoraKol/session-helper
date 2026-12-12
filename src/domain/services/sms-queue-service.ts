import type {
  BookingRecord,
  BusinessConfig,
  ChatSession,
  SmsEncodingMetrics,
  SmsQueueItem,
  SmsQueueStage,
  SmsQueueSummary,
  SmsReminderRecord,
} from '../entities';
import {
  detectSensitiveMedicalContent,
  maskPhoneForDisplay,
  normalizeWhatsAppPhone,
} from './privacy-guard';
import {
  getDefaultReminderTemplates,
  renderReminderPreview,
  sanitizeReminderTemplates,
} from './reminder-service';
import { getAvailableSlots, toLocalDateISO } from './scheduling-service';

export const SMS_BODY_MIN_LENGTH = 10;
export const SMS_BODY_MAX_LENGTH = 480;
export const SMS_WINDOW_HOURS = 24;

export interface SmsValidationResult {
  valid: boolean;
  error?: string;
}

const GSM7_BASIC_REGEX =
  /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà]*$/;

const STAGE_ORDER: Record<SmsQueueStage, number> = {
  due_now: 0,
  failed: 1,
  upcoming: 2,
  dispatched: 3,
  skipped: 4,
};

export function smsReminderDocId(bookingId: string): string {
  const safe = bookingId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
  return `sms-24h-${safe || 'item'}`;
}

export function calculateSmsMetrics(text: string): SmsEncodingMetrics {
  const normalized = text.replace(/\r\n/g, '\n');
  const charCount = normalized.length;
  const isGsm7 = GSM7_BASIC_REGEX.test(normalized);
  const encoding: 'GSM-7' | 'UCS-2' = isGsm7 ? 'GSM-7' : 'UCS-2';
  const singleLimit = isGsm7 ? 160 : 70;
  const multiLimit = isGsm7 ? 153 : 67;

  if (charCount === 0) {
    return {
      charCount: 0,
      encoding,
      segmentCount: 1,
      charsPerSegment: singleLimit,
      remainingInSegment: singleLimit,
    };
  }

  if (charCount <= singleLimit) {
    return {
      charCount,
      encoding,
      segmentCount: 1,
      charsPerSegment: singleLimit,
      remainingInSegment: singleLimit - charCount,
    };
  }

  const segmentCount = Math.min(6, Math.ceil(charCount / multiLimit));
  const usedInLast = charCount % multiLimit;
  const remainingInSegment = usedInLast === 0 ? 0 : multiLimit - usedInLast;

  return {
    charCount,
    encoding,
    segmentCount,
    charsPerSegment: multiLimit,
    remainingInSegment,
  };
}

export function validateSmsMessageBody(text: string): SmsValidationResult {
  const trimmed = text.trim();
  if (trimmed.length < SMS_BODY_MIN_LENGTH) {
    return {
      valid: false,
      error: `SMS metni en az ${SMS_BODY_MIN_LENGTH} karakter olmalıdır.`,
    };
  }
  if (trimmed.length > SMS_BODY_MAX_LENGTH) {
    return {
      valid: false,
      error: `SMS metni en fazla ${SMS_BODY_MAX_LENGTH} karakter olabilir.`,
    };
  }
  // DRY: delegates medical/health screening to single domain privacy guard
  const medicalCheck = detectSensitiveMedicalContent(trimmed);
  if (medicalCheck.detected) {
    return {
      valid: false,
      error: `SMS içeriği gizlilik gereği sağlık veya tanı ifadesi içeremez (${medicalCheck.matchedTerms.join(', ')}).`,
    };
  }
  return { valid: true };
}

export function parseAppointmentDateTime(dateStr: string, timeStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  return new Date(
    Number.isFinite(y) ? y : 2026,
    (Number.isFinite(m) ? m : 1) - 1,
    Number.isFinite(d) ? d : 1,
    Number.isFinite(hh) ? hh : 9,
    Number.isFinite(mm) ? mm : 0,
    0,
    0
  );
}

function formatSmsDateLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(
    Number.isFinite(y) ? y : 2026,
    (Number.isFinite(m) ? m : 1) - 1,
    Number.isFinite(d) ? d : 1
  );
  return dt.toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'long',
    weekday: 'long',
  });
}

export function buildSmsMessageForTrigger(
  booking: Pick<
    BookingRecord,
    'serviceName' | 'date' | 'startTime' | 'mode' | 'meetingLink'
  >,
  config: Pick<
    BusinessConfig,
    'sector' | 'businessName' | 'practitionerName' | 'reminderTemplates'
  >,
  trigger: 'reminder_24h' | 'reminder_2h' | 'confirmation' = 'reminder_24h'
): string {
  const defaults = getDefaultReminderTemplates({
    sector: config.sector,
    businessName: config.businessName,
    practitionerName: config.practitionerName,
  });
  const templates = sanitizeReminderTemplates(config.reminderTemplates, defaults);
  const selectedTpl =
    templates.find((t) => t.trigger === trigger) ??
    defaults.find((t) => t.trigger === trigger) ??
    defaults[0];

  const rendered = renderReminderPreview(selectedTpl.body, {
    businessName: config.businessName,
    practitionerName: config.practitionerName,
    serviceName: booking.serviceName,
    dateLabel: formatSmsDateLabel(booking.date),
    timeLabel: booking.startTime,
    mode: booking.mode,
    meetingLink: booking.meetingLink,
  });

  const smsFormatted = rendered
    .replace(/\*\*/g, '')
    .replace(/^•\s*/gm, '- ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (smsFormatted.length <= SMS_BODY_MAX_LENGTH) {
    return smsFormatted;
  }
  return `${smsFormatted.slice(0, SMS_BODY_MAX_LENGTH - 1).trimEnd()}…`;
}

export function buildSms24hMessage(
  booking: Pick<
    BookingRecord,
    'serviceName' | 'date' | 'startTime' | 'mode' | 'meetingLink'
  >,
  config: Pick<
    BusinessConfig,
    'sector' | 'businessName' | 'practitionerName' | 'reminderTemplates'
  >
): string {
  return buildSmsMessageForTrigger(booking, config, 'reminder_24h');
}

export function formatCountdownTR(hoursUntil: number): string {
  if (hoursUntil <= 0) {
    return 'Seans saati geçti';
  }
  if (hoursUntil < 1) {
    const mins = Math.max(1, Math.round(hoursUntil * 60));
    return `${mins} dk kaldı`;
  }
  if (hoursUntil < 48) {
    return `${Math.round(hoursUntil)} sa kaldı`;
  }
  const days = Math.floor(hoursUntil / 24);
  const remHours = Math.round(hoursUntil % 24);
  return remHours > 0 ? `${days} gün ${remHours} sa kaldı` : `${days} gün kaldı`;
}

export function buildSmsReminderQueue(params: {
  bookings: BookingRecord[];
  sessions: Array<
    Pick<ChatSession, 'sessionId' | 'hashedPhone' | 'displayPhoneMasked'>
  >;
  config: BusinessConfig;
  persistedReminders: SmsReminderRecord[];
  now?: Date;
}): { items: SmsQueueItem[]; summary: SmsQueueSummary } {
  const { bookings, sessions, config, persistedReminders } = params;
  const now = params.now ?? new Date();
  const nowMs = now.getTime();

  const defaults = getDefaultReminderTemplates({
    sector: config.sector,
    businessName: config.businessName,
    practitionerName: config.practitionerName,
  });
  const templates = sanitizeReminderTemplates(config.reminderTemplates, defaults);
  const tpl24h =
    templates.find((t) => t.trigger === 'reminder_24h') ?? defaults[0];
  const tpl2h = templates.find((t) => t.trigger === 'reminder_2h');
  const auto24hEnabled = Boolean(tpl24h?.enabled);
  const windowHours = Math.min(
    72,
    Math.max(1, tpl24h?.timingHours || SMS_WINDOW_HOURS)
  );
  const sameDayHours =
    tpl2h?.enabled && tpl2h.timingHours > 0 ? tpl2h.timingHours : 0;

  const sessionById = new Map(sessions.map((s) => [s.sessionId, s]));
  const sessionByHash = new Map(sessions.map((s) => [s.hashedPhone, s]));
  const persistedByBookingId = new Map(
    persistedReminders.map((r) => [r.bookingId, r])
  );

  const items: SmsQueueItem[] = [];

  for (const booking of bookings) {
    if (booking.status !== 'Onaylandı') continue;

    const appointmentDate = parseAppointmentDateTime(
      booking.date,
      booking.startTime
    );
    const appointmentMs = appointmentDate.getTime();
    const hoursUntilAppointment = (appointmentMs - nowMs) / (1000 * 60 * 60);
    const persisted = persistedByBookingId.get(booking.id);

    if (hoursUntilAppointment <= 0 && persisted?.status !== 'dispatched') {
      continue;
    }

    const scheduledForDate = new Date(
      appointmentMs - windowHours * 60 * 60 * 1000
    );
    const within24hWindow =
      hoursUntilAppointment > 0 && hoursUntilAppointment <= windowHours;
    const activeTrigger: 'reminder_24h' | 'reminder_2h' =
      sameDayHours > 0 &&
      hoursUntilAppointment > 0 &&
      hoursUntilAppointment <= sameDayHours &&
      sameDayHours < windowHours
        ? 'reminder_2h'
        : 'reminder_24h';

    const matchedSession =
      sessionById.get(booking.sessionId) ??
      sessionByHash.get(booking.hashedPhone);
    const bookingMaskedPhone = booking.localClientPhone
      ? maskPhoneForDisplay(normalizeWhatsAppPhone(booking.localClientPhone, booking.localClientPhone))
      : '';
    const recipientMasked =
      persisted?.recipientMasked ||
      matchedSession?.displayPhoneMasked ||
      (bookingMaskedPhone && bookingMaskedPhone !== '***' ? bookingMaskedPhone : '') ||
      '+90 5** *** ** **';

    const defaultMessageBody = buildSmsMessageForTrigger(
      booking,
      config,
      activeTrigger
    );
    const messageBody = persisted?.messageBody || defaultMessageBody;
    const metrics = calculateSmsMetrics(messageBody);

    let stage: SmsQueueStage;
    if (persisted?.status === 'dispatched') {
      stage = 'dispatched';
    } else if (persisted?.status === 'skipped') {
      stage = 'skipped';
    } else if (persisted?.status === 'failed') {
      stage = 'failed';
    } else if (within24hWindow) {
      stage = 'due_now';
    } else {
      stage = 'upcoming';
    }

    items.push({
      reminderId: persisted?.id || smsReminderDocId(booking.id),
      booking,
      recipientMasked,
      appointmentAtISO: appointmentDate.toISOString(),
      scheduledForISO: scheduledForDate.toISOString(),
      hoursUntilAppointment,
      within24hWindow,
      templateTrigger: activeTrigger,
      stage,
      messageBody,
      defaultMessageBody,
      metrics,
      persisted,
    });
  }

  items.sort((a, b) => {
    const stageDiff = STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage];
    if (stageDiff !== 0) return stageDiff;
    return a.appointmentAtISO.localeCompare(b.appointmentAtISO);
  });

  // Single-pass summary aggregation (O(n) memory-friendly)
  let dueNowCount = 0;
  let upcomingCount = 0;
  let dispatchedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  let dueSegments = 0;
  let upcomingSegments = 0;
  let dispatchedSegments = 0;

  for (const item of items) {
    switch (item.stage) {
      case 'due_now':
        dueNowCount += 1;
        dueSegments += item.metrics.segmentCount;
        break;
      case 'upcoming':
        upcomingCount += 1;
        upcomingSegments += item.metrics.segmentCount;
        break;
      case 'dispatched':
        dispatchedCount += 1;
        dispatchedSegments += item.metrics.segmentCount;
        break;
      case 'skipped':
        skippedCount += 1;
        break;
      case 'failed':
        failedCount += 1;
        break;
    }
  }

  const summary: SmsQueueSummary = {
    total: items.length,
    dueNowCount,
    upcomingCount,
    dispatchedCount,
    skippedCount,
    failedCount,
    windowHours,
    dueSegments,
    upcomingSegments,
    pendingSegments: dueSegments + upcomingSegments,
    dispatchedSegments,
    auto24hEnabled,
  };

  return { items, summary };
}

function toLocalTimeStr(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function pickWorkingSampleSlot(params: {
  config: BusinessConfig;
  durationMinutes: number;
  now: Date;
  minHours: number;
  maxHours: number;
  existing: BookingRecord[];
}): { date: string; startTime: string; endTime: string } {
  const { config, durationMinutes, now, minHours, maxHours, existing } = params;
  const nowMs = now.getTime();
  let fallback: { date: string; startTime: string; endTime: string } | null = null;

  for (let dayOffset = 0; dayOffset <= 10; dayOffset++) {
    const dt = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + dayOffset
    );
    const dateISO = toLocalDateISO(dt);
    const slots = getAvailableSlots({
      config,
      date: dateISO,
      durationMinutes,
      existingBookings: existing,
    });

    for (const slot of slots) {
      const slotDate = parseAppointmentDateTime(dateISO, slot.startTime);
      const hoursUntil = (slotDate.getTime() - nowMs) / (1000 * 60 * 60);
      if (hoursUntil < 1) continue;
      if (!fallback && hoursUntil >= minHours) {
        fallback = { date: dateISO, startTime: slot.startTime, endTime: slot.endTime };
      }
      if (hoursUntil >= minHours && hoursUntil <= maxHours) {
        return { date: dateISO, startTime: slot.startTime, endTime: slot.endTime };
      }
    }
  }

  if (fallback) return fallback;

  // Absolute fallback inside clinic workStart if all 10 days are somehow unavailable
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const [sh, sm] = (config.workStart || '10:00').split(':').map(Number);
  const start = new Date(
    tomorrow.getFullYear(),
    tomorrow.getMonth(),
    tomorrow.getDate(),
    Number.isFinite(sh) ? sh : 10,
    Number.isFinite(sm) ? sm : 0
  );
  const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
  return {
    date: toLocalDateISO(start),
    startTime: toLocalTimeStr(start),
    endTime: toLocalTimeStr(end),
  };
}

export function buildSample24hBookings(
  config: BusinessConfig,
  now: Date = new Date()
): {
  bookings: BookingRecord[];
  sessions: Array<
    Pick<
      ChatSession,
      'sessionId' | 'hashedPhone' | 'displayPhoneMasked' | 'localClientName'
    >
  >;
} {
  const firstService = config.services[0] ?? {
    id: 'srv-default-1',
    name: 'Online Ön Görüşme',
    durationMinutes: 30,
    mode: 'Online' as const,
  };
  const secondService = config.services[1] ?? firstService;

  const mode1: 'Online' | 'Yüz Yüze' =
    firstService.mode === 'Yüz Yüze' ? 'Yüz Yüze' : 'Online';
  const mode2: 'Online' | 'Yüz Yüze' =
    secondService.mode === 'Online' ? 'Online' : 'Yüz Yüze';

  const sessions = [
    {
      sessionId: 'sess-sms-ayse',
      hashedPhone: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
      displayPhoneMasked: '+90 533 *** ** 45',
      localClientName: 'Ayşe Yılmaz',
    },
    {
      sessionId: 'sess-sms-kerem',
      hashedPhone: 'b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5',
      displayPhoneMasked: '+90 535 *** ** 82',
      localClientName: 'Kerem Arslan',
    },
    {
      sessionId: 'sess-sms-selin',
      hashedPhone: 'c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6',
      displayPhoneMasked: '+90 532 *** ** 19',
      localClientName: 'Selin Kaya',
    },
  ];

  const suffix = now.getTime().toString(36).slice(-4);
  const bookings: BookingRecord[] = [];

  const slot1 = pickWorkingSampleSlot({
    config,
    durationMinutes: firstService.durationMinutes,
    now,
    minHours: 2,
    maxHours: 20,
    existing: bookings,
  });
  bookings.push({
    id: `bk-sms-1-${suffix}`,
    bookingCode: 'RNV-4821',
    clinicId: config.id,
    sessionId: sessions[0].sessionId,
    hashedPhone: sessions[0].hashedPhone,
    localClientName: sessions[0].localClientName,
    serviceId: firstService.id,
    serviceName: firstService.name,
    mode: mode1,
    date: slot1.date,
    startTime: slot1.startTime,
    endTime: slot1.endTime,
    durationMinutes: firstService.durationMinutes,
    status: 'Onaylandı',
    zeroPiiCalendarTitle: `${firstService.name} (${mode1}) · İsim Gizli`,
    calendarProvider: 'Yerel Takvim (.ics)',
    meetingLink:
      mode1 === 'Online' ? 'https://meet.google.com/new' : undefined,
    intakeAnswers: {},
    createdAt: new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString(),
  });

  const slot2 = pickWorkingSampleSlot({
    config,
    durationMinutes: secondService.durationMinutes,
    now,
    minHours: 4,
    maxHours: 23,
    existing: bookings,
  });
  bookings.push({
    id: `bk-sms-2-${suffix}`,
    bookingCode: 'RNV-5190',
    clinicId: config.id,
    sessionId: sessions[1].sessionId,
    hashedPhone: sessions[1].hashedPhone,
    localClientName: sessions[1].localClientName,
    serviceId: secondService.id,
    serviceName: secondService.name,
    mode: mode2,
    date: slot2.date,
    startTime: slot2.startTime,
    endTime: slot2.endTime,
    durationMinutes: secondService.durationMinutes,
    status: 'Onaylandı',
    zeroPiiCalendarTitle: `${secondService.name} (${mode2}) · İsim Gizli`,
    calendarProvider: 'Yerel Takvim (.ics)',
    meetingLink:
      mode2 === 'Online' ? 'https://meet.google.com/new' : undefined,
    intakeAnswers: {},
    createdAt: new Date(now.getTime() - 4 * 60 * 60 * 1000).toISOString(),
  });

  const slot3 = pickWorkingSampleSlot({
    config,
    durationMinutes: firstService.durationMinutes,
    now,
    minHours: 26,
    maxHours: 120,
    existing: bookings,
  });
  bookings.push({
    id: `bk-sms-3-${suffix}`,
    bookingCode: 'RNV-6034',
    clinicId: config.id,
    sessionId: sessions[2].sessionId,
    hashedPhone: sessions[2].hashedPhone,
    localClientName: sessions[2].localClientName,
    serviceId: firstService.id,
    serviceName: firstService.name,
    mode: mode1,
    date: slot3.date,
    startTime: slot3.startTime,
    endTime: slot3.endTime,
    durationMinutes: firstService.durationMinutes,
    status: 'Onaylandı',
    zeroPiiCalendarTitle: `${firstService.name} (${mode1}) · İsim Gizli`,
    calendarProvider: 'Yerel Takvim (.ics)',
    meetingLink:
      mode1 === 'Online' ? 'https://meet.google.com/new' : undefined,
    intakeAnswers: {},
    createdAt: new Date(now.getTime() - 6 * 60 * 60 * 1000).toISOString(),
  });

  return { bookings, sessions };
}

/**
 * 100% Free native SMS URI (works directly from phone/desktop Messages app, zero paid gateway).
 * Pre-fills recipient phone when available for 1-click real dispatch.
 */
export function buildNativeSmsUri(
  messageBody: string,
  recipientPhone?: string
): string {
  const digits = recipientPhone
    ? normalizeWhatsAppPhone(recipientPhone, '')
    : '';
  const target = digits ? `+${digits}` : '';
  return `sms:${target}?body=${encodeURIComponent(messageBody)}`;
}

/**
 * 100% Free WhatsApp Web/App share link (zero paid API).
 */
export function buildWhatsAppReminderUrl(
  clinicPhone: string,
  messageBody: string
): string {
  const digits = normalizeWhatsAppPhone(clinicPhone, '');
  const base = digits ? `https://wa.me/${digits}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(messageBody)}`;
}
