import { generateHexToken, sha256HexServer } from './crypto.js';
import type { WorkspacePayloadDto } from './types.js';

export const PUBLIC_CODE_RE = /^[a-z0-9][a-z0-9-]{4,46}[a-z0-9]$/;

/**
 * Unicode-safe Turkish medical boundary keywords (avoids JS ASCII-only \b blind spots on ç/ğ/ı/İ/ö/ş/ü).
 */
export const SERVER_MEDICAL_KEYWORDS: readonly string[] = [
  'tanı',
  'teşhis',
  'semptom',
  'ilaç',
  'antidepresan',
  'reçete',
  'doz',
  'tahlil',
  'kan testi',
  'mr sonucu',
  'mr raporu',
  'röntgen',
  'panik atak',
  'depresyon',
  'anksiyete',
  'travma',
  'şizofreni',
  'bipolar',
  'intihar',
  'kendime zarar',
  'ameliyat',
  'diyabet ilacı',
  'insülin',
  'tansiyon hapı',
  'ağrı kesici',
  'tiroid',
  'bel fıtığı',
];

export function containsSensitiveMedicalTerms(text: string): boolean {
  const normalized = text.toLocaleLowerCase('tr-TR');
  return SERVER_MEDICAL_KEYWORDS.some((kw) => normalized.includes(kw));
}

export interface PublicServiceDto {
  id: string;
  name: string;
  durationMinutes: number;
  mode: 'Online' | 'Yüz Yüze' | 'Her İkisi';
}

export interface PublicIntakeQuestionDto {
  id: string;
  prompt: string;
}

export interface PublicDaySlotsDto {
  date: string; // YYYY-MM-DD
  dateLabel: string; // e.g. "13 Aralık Pazar"
  times: string[]; // ["09:00", "10:00", ...]
}

export interface PublicLunchBreakDto {
  enabled: boolean;
  start: string;
  end: string;
}

export interface PublicClinicDto {
  publicCode: string;
  businessName: string;
  practitionerName: string;
  assistantName: string;
  assistantTitle: string;
  assistantInitials: string;
  sector: string;
  whatsappPhone: string;
  workStart: string;
  workEnd: string;
  bufferMinutes: number;
  workingDays?: number[];
  lunchBreak?: PublicLunchBreakDto;
  greetingMessage: string;
  services: PublicServiceDto[];
  intakeQuestions: PublicIntakeQuestionDto[];
}

export interface PublicClinicPayload {
  clinic: PublicClinicDto;
  slotsByService: Record<string, PublicDaySlotsDto[]>;
  aiEnabled: boolean;
}

export function slugifyTurkish(raw: string): string {
  const map: Record<string, string> = {
    ç: 'c',
    Ç: 'c',
    ğ: 'g',
    Ğ: 'g',
    ı: 'i',
    İ: 'i',
    I: 'i',
    ö: 'o',
    Ö: 'o',
    ş: 's',
    Ş: 's',
    ü: 'u',
    Ü: 'u',
  };
  return raw
    .split('')
    .map((ch) => map[ch] ?? ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 22);
}

export function buildDeterministicPublicCode(
  ownerId: string,
  clinicId: string,
  businessName: string
): string {
  const base = slugifyTurkish(businessName) || 'klinik';
  const suffix = sha256HexServer(`${ownerId}:${clinicId}`).slice(0, 8);
  const candidate = `${base}-${suffix}`;
  return candidate.length >= 6 ? candidate : `klinik-${suffix}`;
}

export function parseMinutesSafe(hhmm: string, fallback = 9 * 60): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallback;
  return Math.max(0, Math.min(23 * 60 + 59, h * 60 + m));
}

export function formatMinutesSafe(total: number): string {
  const normalized = ((Math.round(total) % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Returns YYYY-MM-DD in Europe/Istanbul (UTC+3) to avoid UTC date rollovers.
 */
export function getIstanbulDateISO(offsetDays = 0, nowMs = Date.now()): string {
  const istanbulMs = nowMs + 3 * 60 * 60 * 1000 + offsetDays * 86_400_000;
  const d = new Date(istanbulMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatIstanbulDateLabel(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
  return dt.toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'long',
    weekday: 'short',
    timeZone: 'Europe/Istanbul',
  });
}

export function extractPublicClinicDto(
  rawClinic: Record<string, unknown>,
  publicCode: string
): PublicClinicDto {
  const businessName =
    typeof rawClinic.businessName === 'string' && rawClinic.businessName.trim()
      ? rawClinic.businessName.trim()
      : 'Klinik';
  const practitionerName =
    typeof rawClinic.practitionerName === 'string'
      ? rawClinic.practitionerName.trim()
      : '';
  const assistantName =
    typeof rawClinic.assistantName === 'string' && rawClinic.assistantName.trim()
      ? rawClinic.assistantName.trim()
      : 'Mira';
  const assistantTitle =
    typeof rawClinic.assistantTitle === 'string' && rawClinic.assistantTitle.trim()
      ? rawClinic.assistantTitle.trim()
      : `${assistantName} • Randevu Asistanı`;
  const assistantInitials =
    typeof rawClinic.assistantInitials === 'string' &&
    rawClinic.assistantInitials.trim()
      ? rawClinic.assistantInitials.trim().slice(0, 2)
      : assistantName.slice(0, 2).toLocaleUpperCase('tr-TR');

  const rawServices = Array.isArray(rawClinic.services) ? rawClinic.services : [];
  const services: PublicServiceDto[] = rawServices
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .map((s, idx) => {
      const modeRaw = typeof s.mode === 'string' ? s.mode : 'Online';
      const mode: PublicServiceDto['mode'] =
        modeRaw === 'Yüz Yüze' || modeRaw === 'Her İkisi' ? modeRaw : 'Online';
      const dur =
        typeof s.durationMinutes === 'number' && Number.isFinite(s.durationMinutes)
          ? Math.max(10, Math.min(180, Math.round(s.durationMinutes)))
          : 30;
      return {
        id:
          typeof s.id === 'string' && s.id.trim() ? s.id.trim() : `srv-${idx + 1}`,
        name:
          typeof s.name === 'string' && s.name.trim()
            ? s.name.trim()
            : 'Ön Görüşme',
        durationMinutes: dur,
        mode,
      };
    });

  if (services.length === 0) {
    services.push({
      id: 'srv-default',
      name: 'Ön Görüşme',
      durationMinutes: 30,
      mode: 'Her İkisi',
    });
  }

  const rawQuestions = Array.isArray(rawClinic.intakeQuestions)
    ? rawClinic.intakeQuestions
    : [];
  const intakeQuestions: PublicIntakeQuestionDto[] = rawQuestions
    .filter((q): q is Record<string, unknown> => Boolean(q && typeof q === 'object'))
    .slice(0, 2)
    .map((q, idx) => ({
      id: typeof q.id === 'string' && q.id.trim() ? q.id.trim() : `q-${idx + 1}`,
      prompt:
        typeof q.prompt === 'string' && q.prompt.trim()
          ? q.prompt.trim().slice(0, 180)
          : '',
    }))
    .filter((q) => q.prompt.length > 0);

  const greetingMessage = `Merhaba! Ben ${assistantName}, ${businessName} 7/24 Randevu ve Bilgi Asistanıyım. Hizmetlerimiz, çalışma saatlerimiz veya müsait randevular hakkında bana sorabilir, sağdaki formdan saniyeler içinde yerinizi ayırtabilirsiniz.`;

  const rawWaDigits =
    typeof rawClinic.whatsappPhone === 'string'
      ? rawClinic.whatsappPhone.replace(/\D/g, '')
      : '';
  const LEGACY_DEMO_NUMBERS = new Set([
    '905321004500',
    '905332008800',
    '905353007700',
    '905364009900',
  ]);
  const whatsappPhone =
    rawClinic.isPreset && LEGACY_DEMO_NUMBERS.has(rawWaDigits)
      ? ''
      : rawWaDigits;

  const rawWorkingDays = Array.isArray(rawClinic.workingDays)
    ? Array.from(
        new Set(
          rawClinic.workingDays.filter(
            (d): d is number =>
              typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6
          )
        )
      )
    : undefined;

  const rawLunch =
    rawClinic.lunchBreak && typeof rawClinic.lunchBreak === 'object'
      ? (rawClinic.lunchBreak as Record<string, unknown>)
      : null;
  const lunchBreak: PublicLunchBreakDto | undefined = rawLunch
    ? {
        enabled: Boolean(rawLunch.enabled),
        start:
          typeof rawLunch.start === 'string' && /^\d{2}:\d{2}$/.test(rawLunch.start)
            ? rawLunch.start
            : '12:30',
        end:
          typeof rawLunch.end === 'string' && /^\d{2}:\d{2}$/.test(rawLunch.end)
            ? rawLunch.end
            : '13:30',
      }
    : undefined;

  return {
    publicCode,
    businessName,
    practitionerName,
    assistantName,
    assistantTitle,
    assistantInitials,
    sector: typeof rawClinic.sector === 'string' ? rawClinic.sector : 'custom',
    whatsappPhone,
    workStart:
      typeof rawClinic.workStart === 'string' && rawClinic.workStart
        ? rawClinic.workStart
        : '09:00',
    workEnd:
      typeof rawClinic.workEnd === 'string' && rawClinic.workEnd
        ? rawClinic.workEnd
        : '18:00',
    bufferMinutes:
      typeof rawClinic.bufferMinutes === 'number' &&
      Number.isFinite(rawClinic.bufferMinutes)
        ? Math.max(0, Math.min(60, Math.round(rawClinic.bufferMinutes)))
        : 15,
    ...(rawWorkingDays && rawWorkingDays.length > 0
      ? { workingDays: rawWorkingDays }
      : {}),
    ...(lunchBreak ? { lunchBreak } : {}),
    greetingMessage,
    services,
    intakeQuestions,
  };
}

const PUBLIC_WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
const PUBLIC_WEEKDAY_SHORT: Record<number, string> = {
  1: 'Pzt',
  2: 'Sal',
  3: 'Çar',
  4: 'Per',
  5: 'Cum',
  6: 'Cmt',
  0: 'Paz',
};

export function formatPublicWorkingScheduleLabel(clinic: PublicClinicDto): string {
  const days = clinic.workingDays;
  let dayLabel = 'Her gün';
  if (Array.isArray(days) && days.length > 0 && days.length < 7) {
    const set = new Set(days);
    const ordered = PUBLIC_WEEKDAY_ORDER.filter((d) => set.has(d));
    if (ordered.length === 5 && ordered.every((d, i) => d === [1, 2, 3, 4, 5][i])) {
      dayLabel = 'Hafta içi (Pzt–Cum)';
    } else if (
      ordered.length === 6 &&
      ordered.every((d, i) => d === [1, 2, 3, 4, 5, 6][i])
    ) {
      dayLabel = 'Pzt–Cmt';
    } else {
      dayLabel = ordered.map((d) => PUBLIC_WEEKDAY_SHORT[d]).join(', ');
    }
  }
  const lunchLabel =
    clinic.lunchBreak?.enabled && clinic.lunchBreak.end > clinic.lunchBreak.start
      ? ` · Öğle arası ${clinic.lunchBreak.start}–${clinic.lunchBreak.end}`
      : '';
  return `${dayLabel} · ${clinic.workStart} – ${clinic.workEnd}${lunchLabel}`;
}

function getDateWeekdayUTC(dateISO: string): number {
  const [y, m, d] = dateISO.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0)).getUTCDay();
}

/**
 * Computes Zero-PII live available slots for the next `days` calendar days (default 10 so Mon–Fri
 * clinics still display a full week of open booking days) respecting workingDays and lunchBreak.
 */
export function computePublicSlotsForClinic(params: {
  clinic: PublicClinicDto;
  clinicId: string;
  allBookings: WorkspacePayloadDto['bookings'];
  days?: number;
  nowMs?: number;
}): Record<string, PublicDaySlotsDto[]> {
  const { clinic, clinicId, allBookings, days = 10, nowMs = Date.now() } = params;
  const startMin = parseMinutesSafe(clinic.workStart, 9 * 60);
  const endMin = parseMinutesSafe(clinic.workEnd, 18 * 60);
  const buffer = Math.max(0, clinic.bufferMinutes);
  const lunchEnabled = Boolean(clinic.lunchBreak?.enabled);
  const lunchStart = lunchEnabled
    ? parseMinutesSafe(clinic.lunchBreak?.start || '12:30', 12 * 60 + 30)
    : -1;
  const lunchEnd = lunchEnabled
    ? parseMinutesSafe(clinic.lunchBreak?.end || '13:30', 13 * 60 + 30)
    : -1;
  const hasValidLunch = lunchEnabled && lunchEnd > lunchStart;

  const clinicBookings = allBookings.filter((b) => {
    const bClinicId =
      typeof b.clinicId === 'string' && b.clinicId ? b.clinicId : 'preset-psychology';
    return bClinicId === clinicId && b.status === 'Onaylandı';
  });

  // Current Istanbul clock minutes for filtering already-passed slots today
  const todayISO = getIstanbulDateISO(0, nowMs);
  const istanbulDate = new Date(nowMs + 3 * 60 * 60 * 1000);
  const nowIstanbulMin =
    istanbulDate.getUTCHours() * 60 + istanbulDate.getUTCMinutes() + 30; // 30m lead time

  const openDaysSet =
    Array.isArray(clinic.workingDays) && clinic.workingDays.length > 0
      ? new Set(clinic.workingDays)
      : null;

  const dateList: string[] = [];
  for (let offset = 0; offset < days; offset++) {
    const iso = getIstanbulDateISO(offset, nowMs);
    if (openDaysSet && !openDaysSet.has(getDateWeekdayUTC(iso))) {
      continue;
    }
    dateList.push(iso);
  }

  const slotsByService: Record<string, PublicDaySlotsDto[]> = {};

  for (const service of clinic.services) {
    const safeDuration = Math.max(10, service.durationMinutes);
    const step = Math.max(15, safeDuration + buffer);
    const dayRows: PublicDaySlotsDto[] = [];

    for (const dateISO of dateList) {
      const occupied = clinicBookings
        .filter((b) => b.date === dateISO)
        .map((b) => ({
          start: parseMinutesSafe(String(b.startTime ?? '00:00'), 0),
          end: parseMinutesSafe(String(b.endTime ?? '00:00'), 0) + buffer,
        }));

      const times: string[] = [];
      let cursor = startMin;
      while (cursor + safeDuration <= endMin) {
        const slotEnd = cursor + safeDuration;
        if (hasValidLunch && cursor < lunchEnd && slotEnd > lunchStart) {
          cursor = Math.max(cursor + step, lunchEnd);
          continue;
        }
        if (!(dateISO === todayISO && cursor < nowIstanbulMin)) {
          const overlaps = occupied.some(
            (r) => cursor < r.end && slotEnd + buffer > r.start
          );
          if (!overlaps) {
            times.push(formatMinutesSafe(cursor));
          }
        }
        cursor += step;
      }

      if (times.length > 0) {
        dayRows.push({
          date: dateISO,
          dateLabel: formatIstanbulDateLabel(dateISO),
          times,
        });
      }
    }

    slotsByService[service.id] = dayRows;
  }

  return slotsByService;
}

export function buildDeterministicPublicReply(params: {
  clinic: PublicClinicDto;
  slotsByService: Record<string, PublicDaySlotsDto[]>;
  userMessage: string;
}): {
  replyText: string;
  suggestedDate: string | null;
  suggestedTime: string | null;
  suggestedService: string | null;
  medicalGuardTriggered: boolean;
} {
  const { clinic, slotsByService, userMessage } = params;
  const lower = userMessage.toLocaleLowerCase('tr-TR');

  if (containsSensitiveMedicalTerms(userMessage)) {
    return {
      replyText:
        'Gizliliğiniz gereği bu sohbet üzerinden sağlık durumu, tanı, ilaç veya tahlil bilgisi paylaşılmamaktadır. Bu detayları görüşmeniz sırasında doğrudan uzmanınızla paylaşabilirsiniz. Randevu planlamak için uygun gün ve saat seçebilirsiniz.',
      suggestedDate: null,
      suggestedTime: null,
      suggestedService: null,
      medicalGuardTriggered: true,
    };
  }

  const firstService = clinic.services[0];
  const firstDays = slotsByService[firstService.id] ?? [];
  const nextDay = firstDays[0];
  const nextTime = nextDay?.times[0] ?? null;

  if (/(hizmet|seans|neler|ne kadar|süre|dakika|online|yüz yüze)/.test(lower)) {
    const list = clinic.services
      .map((s) => `• ${s.name} (${s.durationMinutes} dk · ${s.mode})`)
      .join('\n');
    return {
      replyText: `${clinic.businessName} bünyesinde sunduğumuz hizmetler:\n${list}\n\nÇalışma saatlerimiz ${clinic.workStart} – ${clinic.workEnd} arasındadır. Yan panelden istediğiniz hizmeti seçip anında randevu oluşturabilirsiniz.`,
      suggestedDate: nextDay?.date ?? null,
      suggestedTime: nextTime,
      suggestedService: firstService.name,
      medicalGuardTriggered: false,
    };
  }

  if (/(çalışma|saat kaç|açık|kapanış|mesai|hangi gün|öğle)/.test(lower)) {
    return {
      replyText: `${clinic.businessName} çalışma düzenimiz: ${formatPublicWorkingScheduleLabel(clinic)} (seans arası ${clinic.bufferMinutes} dk mola).${
        nextDay && nextTime
          ? ` En yakın boş saatimiz ${nextDay.dateLabel} ${nextTime}.`
          : ''
      }`,
      suggestedDate: nextDay?.date ?? null,
      suggestedTime: nextTime,
      suggestedService: firstService.name,
      medicalGuardTriggered: false,
    };
  }

  if (/(müsait|boş|randevu|yarın|bugün|saat|yer var)/.test(lower)) {
    if (!nextDay || nextDay.times.length === 0) {
      return {
        replyText:
          'Önümüzdeki günlerde tüm saatlerimiz dolu görünüyor. WhatsApp üzerinden kliniğimize yazarak yedek liste talebi bırakabilirsiniz.',
        suggestedDate: null,
        suggestedTime: null,
        suggestedService: null,
        medicalGuardTriggered: false,
      };
    }
    const summaryDays = firstDays
      .slice(0, 2)
      .map((d) => `• ${d.dateLabel}: ${d.times.slice(0, 4).join(', ')}`)
      .join('\n');
    return {
      replyText: `${firstService.name} (${firstService.durationMinutes} dk) için en yakın müsait saatlerimiz:\n${summaryDays}\n\nAşağıdaki "Bu Saati Seç" butonuyla veya randevu formundan hemen onaylayabilirsiniz.`,
      suggestedDate: nextDay.date,
      suggestedTime: nextTime,
      suggestedService: firstService.name,
      medicalGuardTriggered: false,
    };
  }

  return {
    replyText: `Merhaba! Ben ${clinic.assistantName}, ${clinic.businessName} 7/24 Randevu Asistanıyım. Çalışma saatlerimiz ${clinic.workStart} – ${clinic.workEnd}.${
      nextDay && nextTime
        ? ` En yakın müsait saatimiz ${nextDay.dateLabel} saat ${nextTime}.`
        : ''
    } Hizmetlerimiz veya uygun saatler hakkında sorabilir, randevu formundan saniyeler içinde yerinizi ayırtabilirsiniz.`,
    suggestedDate: nextDay?.date ?? null,
    suggestedTime: nextTime,
    suggestedService: firstService.name,
    medicalGuardTriggered: false,
  };
}

export function buildPublicBookingRecords(params: {
  clinic: PublicClinicDto;
  clinicId: string;
  service: PublicServiceDto;
  mode: 'Online' | 'Yüz Yüze';
  date: string;
  startTime: string;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  intakeAnswers: Record<string, string>;
}): {
  booking: Record<string, unknown> & {
    id: string;
    bookingCode: string;
    localClientName: string;
    localClientPhone?: string;
    localClientEmail?: string;
    date: string;
    startTime: string;
    endTime: string;
    mode: 'Online' | 'Yüz Yüze';
    serviceName: string;
    meetingLink?: string;
  };
  auditLog: Record<string, unknown>;
} {
  const bookingId = `bk-${generateHexToken(6)}`;
  const codeNum =
    1000 + (parseInt(generateHexToken(2), 16) % 9000);
  const bookingCode = `RNV-${codeNum}`;
  const startMin = parseMinutesSafe(params.startTime, 10 * 60);
  const endTime = formatMinutesSafe(startMin + params.service.durationMinutes);
  const nowISO = new Date().toISOString();
  const meetingLink =
    params.mode === 'Online' ? 'https://meet.google.com/new' : undefined;
  const zeroPiiCalendarTitle = `${params.service.name} (${params.mode}) · İsim Gizli [${bookingCode}]`;
  const hashedPhone = sha256HexServer(params.clientPhone || bookingId).slice(0, 16);

  const booking = {
    id: bookingId,
    bookingCode,
    clinicId: params.clinicId,
    sessionId: `public-${bookingId}`,
    hashedPhone,
    localClientName: params.clientName.trim(),
    ...(params.clientPhone ? { localClientPhone: params.clientPhone.trim() } : {}),
    ...(params.clientEmail
      ? { localClientEmail: params.clientEmail.trim().toLowerCase() }
      : {}),
    serviceId: params.service.id,
    serviceName: params.service.name,
    mode: params.mode,
    date: params.date,
    startTime: params.startTime,
    endTime,
    durationMinutes: params.service.durationMinutes,
    status: 'Onaylandı',
    zeroPiiCalendarTitle,
    calendarProvider: 'Yerel Takvim (.ics)',
    ...(meetingLink ? { meetingLink } : {}),
    intakeAnswers: params.intakeAnswers,
    createdAt: nowISO,
  };

  const auditLog = {
    id: `aud-${generateHexToken(6)}`,
    timestamp: nowISO,
    eventType: 'TAKVIM_SIFIR_PII',
    hashedSessionRef: `ref_${hashedPhone.slice(0, 6)}`,
    summary: `7/24 Danışan Asistanı ile yeni randevu onaylandı (${bookingCode})`,
    detail: `${formatIstanbulDateLabel(params.date)} ${params.startTime} · ${params.service.name} (${params.mode}) randevusu takvime ve hatırlatma kuyruğuna eklendi.`,
    severity: 'success',
  };

  return { booking, auditLog };
}
