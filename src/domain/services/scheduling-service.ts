import type {
  BookingRecord,
  BusinessConfig,
  ServiceItem,
  TimeSlot,
  TimelineRow,
} from '../entities';
import { formatZeroPiiCalendarTitle } from './privacy-guard';

export interface CreateBookingInput {
  config: BusinessConfig;
  service: ServiceItem;
  mode: 'Online' | 'Yüz Yüze';
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  sessionId: string;
  hashedPhone: string;
  localClientName: string;
  localClientPhone?: string;
  localClientEmail?: string;
  intakeAnswers: Record<string, string>;
  nowISO?: string;
}

export function parseMinutes(hhmm: string, fallbackMinutes = 9 * 60): number {
  const [hRaw, mRaw] = hhmm.split(':').map((n) => parseInt(n, 10));
  if (!Number.isFinite(hRaw) || !Number.isFinite(mRaw)) {
    return fallbackMinutes;
  }
  return Math.max(0, Math.min(23 * 60 + 59, hRaw * 60 + mRaw));
}

export function formatMinutes(total: number): string {
  const normalized = ((Math.round(total) % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Single source of truth for formatting HH:mm–HH:mm slot ranges (DRY).
 */
export function formatSlotRange(startHHMM: string, durationMinutes: number): string {
  const startTotal = parseMinutes(startHHMM, 9 * 60);
  const safeDuration =
    Number.isFinite(durationMinutes) && durationMinutes > 0
      ? Math.round(durationMinutes)
      : 20;
  return `${formatMinutes(startTotal)}–${formatMinutes(startTotal + safeDuration)}`;
}

export function toLocalDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTomorrowDateISO(baseDate: Date = new Date()): string {
  const next = new Date(baseDate);
  next.setDate(next.getDate() + 1);
  return toLocalDateISO(next);
}

export function getUpcomingDates(days = 4, baseDate: Date = new Date()): string[] {
  const out: string[] = [];
  for (let i = 1; i <= days; i++) {
    const d = new Date(baseDate);
    d.setDate(d.getDate() + i);
    out.push(toLocalDateISO(d));
  }
  return out;
}

export const WEEKDAY_ORDER_TR = [1, 2, 3, 4, 5, 6, 0] as const;

export const WEEKDAY_SHORT_TR: Record<number, string> = {
  1: 'Pzt',
  2: 'Sal',
  3: 'Çar',
  4: 'Per',
  5: 'Cum',
  6: 'Cmt',
  0: 'Paz',
};

export function getDateWeekday(dateISO: string): number {
  const [y, m, d] = dateISO.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0)).getUTCDay();
}

export function isClinicOpenOnDate(
  config: Pick<BusinessConfig, 'workingDays'>,
  dateISO: string
): boolean {
  if (!Array.isArray(config.workingDays) || config.workingDays.length === 0) {
    return true;
  }
  return config.workingDays.includes(getDateWeekday(dateISO));
}

export function getLunchBreakRange(
  config: Pick<BusinessConfig, 'lunchBreak'>
): { start: number; end: number; startLabel: string; endLabel: string } | null {
  const lb = config.lunchBreak;
  if (!lb?.enabled) return null;
  const start = parseMinutes(lb.start || '12:30', 12 * 60 + 30);
  const end = parseMinutes(lb.end || '13:30', 13 * 60 + 30);
  if (end <= start) return null;
  return {
    start,
    end,
    startLabel: formatMinutes(start),
    endLabel: formatMinutes(end),
  };
}

export function formatWorkingDaysLabelTR(workingDays?: number[]): string {
  if (!Array.isArray(workingDays) || workingDays.length === 0 || workingDays.length >= 7) {
    return 'Her gün';
  }
  const set = new Set(workingDays);
  const ordered = WEEKDAY_ORDER_TR.filter((d) => set.has(d));
  if (ordered.length === 5 && ordered.every((d, i) => d === [1, 2, 3, 4, 5][i])) {
    return 'Hafta içi (Pzt–Cum)';
  }
  if (ordered.length === 6 && ordered.every((d, i) => d === [1, 2, 3, 4, 5, 6][i])) {
    return 'Pzt–Cmt';
  }
  return ordered.map((d) => WEEKDAY_SHORT_TR[d]).join(', ');
}

export function getAvailableSlots(params: {
  config: BusinessConfig;
  date: string;
  durationMinutes: number;
  existingBookings: BookingRecord[];
  afterTime?: string;
  beforeTime?: string;
}): TimeSlot[] {
  const { config, date, durationMinutes, existingBookings, afterTime, beforeTime } =
    params;
  if (!isClinicOpenOnDate(config, date)) {
    return [];
  }

  const startMin = parseMinutes(config.workStart || '09:00', 9 * 60);
  const endMin = parseMinutes(config.workEnd || '20:00', 20 * 60);
  const buffer = Math.max(0, config.bufferMinutes ?? 15);
  const safeDuration = Math.max(10, durationMinutes);
  const step = Math.max(15, safeDuration + buffer);
  const lunchRange = getLunchBreakRange(config);

  const minFilter = afterTime ? parseMinutes(afterTime, startMin) : startMin;
  const maxFilter = beforeTime ? parseMinutes(beforeTime, endMin) : endMin;

  const occupiedRanges = existingBookings
    .filter((b) => b.date === date && b.status === 'Onaylandı')
    .map((b) => ({
      start: parseMinutes(b.startTime, 0),
      end: parseMinutes(b.endTime, 0) + buffer,
    }));

  const slots: TimeSlot[] = [];
  let cursor = startMin;
  while (cursor + safeDuration <= endMin) {
    const slotEnd = cursor + safeDuration;

    // Skip midday lunch break cleanly and resume right at lunch end
    if (lunchRange && cursor < lunchRange.end && slotEnd > lunchRange.start) {
      cursor = Math.max(cursor + step, lunchRange.end);
      continue;
    }

    if (cursor >= minFilter && slotEnd <= maxFilter) {
      const overlaps = occupiedRanges.some(
        (r) => cursor < r.end && slotEnd + buffer > r.start
      );
      if (!overlaps) {
        slots.push({
          date,
          startTime: formatMinutes(cursor),
          endTime: formatMinutes(slotEnd),
          available: true,
        });
      }
    }
    cursor += step;
  }

  return slots;
}

export function buildDayTimelineRows(params: {
  config: BusinessConfig;
  bookings: BookingRecord[];
  dateISO: string;
  maxRows?: number;
}): TimelineRow[] {
  const { config, bookings, dateISO, maxRows = 6 } = params;
  const slotDuration = config.services[0]?.durationMinutes ?? 30;

  const dayBookings = bookings
    .filter((b) => b.date === dateISO && b.status === 'Onaylandı')
    .sort((a, b) => parseMinutes(a.startTime) - parseMinutes(b.startTime));

  const rows: TimelineRow[] = dayBookings.map((b) => ({
    key: `bk-${b.id}`,
    date: dateISO,
    startTime: b.startTime,
    endTime: b.endTime,
    booking: b,
  }));

  const available = getAvailableSlots({
    config,
    date: dateISO,
    durationMinutes: slotDuration,
    existingBookings: bookings,
  });

  const openNeeded = Math.max(0, maxRows - rows.length);
  if (openNeeded > 0 && available.length > 0) {
    // Spread open slots evenly across the clinic's actual working hours
    const step =
      available.length > openNeeded ? available.length / openNeeded : 1;
    const picked = new Set<string>();
    for (let i = 0; i < openNeeded && i < available.length; i++) {
      const idx = Math.min(available.length - 1, Math.floor(i * step));
      const slot = available[idx];
      if (slot && !picked.has(slot.startTime)) {
        picked.add(slot.startTime);
        rows.push({
          key: `open-${dateISO}-${slot.startTime}`,
          date: dateISO,
          startTime: slot.startTime,
          endTime: slot.endTime,
        });
      }
    }
  }

  return rows
    .sort((a, b) => parseMinutes(a.startTime) - parseMinutes(b.startTime))
    .slice(0, maxRows);
}

function randomIntInclusive(min: number, max: number): number {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return min + (buf[0] % (max - min + 1));
  }
  return Math.floor(min + Math.random() * (max - min + 1));
}

export function generateSafeId(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${randomIntInclusive(1000, 9999)}`;
}

export function generateBookingCode(): string {
  return `RNV-${randomIntInclusive(1000, 9999)}`;
}

export function generateMeetingLink(_bookingCode?: string): string {
  // Official Google Meet instant room launcher (100% free, always valid, zero fake codes)
  return 'https://meet.google.com/new';
}

export function createZeroPiiBooking(input: CreateBookingInput): BookingRecord {
  const bookingCode = generateBookingCode();
  const startMin = parseMinutes(input.startTime, 10 * 60);
  const endTime = formatMinutes(startMin + input.service.durationMinutes);
  const zeroPiiTitle = formatZeroPiiCalendarTitle(
    bookingCode,
    input.service.name,
    input.mode
  );
  const meetingLink =
    input.mode === 'Online' ? generateMeetingLink(bookingCode) : undefined;

  return {
    id: generateSafeId('bk'),
    bookingCode,
    clinicId: input.config.id,
    sessionId: input.sessionId,
    hashedPhone: input.hashedPhone,
    localClientName: input.localClientName.trim() || 'Danışan',
    ...(input.localClientPhone ? { localClientPhone: input.localClientPhone } : {}),
    ...(input.localClientEmail ? { localClientEmail: input.localClientEmail } : {}),
    serviceId: input.service.id,
    serviceName: input.service.name,
    mode: input.mode,
    date: input.date,
    startTime: input.startTime,
    endTime,
    durationMinutes: input.service.durationMinutes,
    status: 'Onaylandı',
    zeroPiiCalendarTitle: zeroPiiTitle,
    calendarProvider: input.config.calendarSync?.enabled
      ? 'Google Takvim (Bağlantı)'
      : 'Yerel Takvim (.ics)',
    meetingLink,
    intakeAnswers: { ...input.intakeAnswers },
    createdAt: input.nowISO ?? new Date().toISOString(),
  };
}
