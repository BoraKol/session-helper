import type { BookingRecord, CalendarSyncSettings } from '../entities';

export const DEFAULT_CALENDAR_SYNC_SETTINGS: CalendarSyncSettings = {
  enabled: true,
  calendarId: 'primary',
  calendarSummary: 'Ana Takvim (.ics & Google Bağlantı)',
  autoSyncConfirmed: true,
  includeMeetingLink: true,
  reminderMinutes: 30,
  timeZone: 'Europe/Istanbul',
};

export const CALENDAR_REMINDER_OPTIONS: ReadonlyArray<{
  minutes: number;
  label: string;
}> = [
  { minutes: 0, label: 'Takvim bildirimi kapalı' },
  { minutes: 10, label: '10 dakika önce' },
  { minutes: 15, label: '15 dakika önce' },
  { minutes: 30, label: '30 dakika önce' },
  { minutes: 60, label: '1 saat önce' },
  { minutes: 120, label: '2 saat önce' },
];

export const TIMEZONE_OPTIONS: readonly string[] = [
  'Europe/Istanbul',
  'Europe/London',
  'Europe/Berlin',
  'UTC',
];

export function sanitizeCalendarSyncSettings(
  input: Partial<CalendarSyncSettings> | undefined
): CalendarSyncSettings {
  if (!input || typeof input !== 'object') {
    return { ...DEFAULT_CALENDAR_SYNC_SETTINGS };
  }

  const calendarId =
    String(input.calendarId ?? '').trim().slice(0, 200) || 'primary';
  const calendarSummary =
    String(input.calendarSummary ?? '').trim().slice(0, 120) ||
    DEFAULT_CALENDAR_SYNC_SETTINGS.calendarSummary;
  const rawMinutes = Math.round(Number(input.reminderMinutes));
  const reminderMinutes = Number.isFinite(rawMinutes)
    ? Math.min(1440, Math.max(0, rawMinutes))
    : DEFAULT_CALENDAR_SYNC_SETTINGS.reminderMinutes;
  const rawTz = String(input.timeZone ?? '').trim().slice(0, 64);
  const timeZone = rawTz.length >= 3 ? rawTz : 'Europe/Istanbul';

  return {
    enabled:
      input.enabled !== undefined
        ? Boolean(input.enabled)
        : DEFAULT_CALENDAR_SYNC_SETTINGS.enabled,
    calendarId,
    calendarSummary,
    autoSyncConfirmed:
      input.autoSyncConfirmed !== undefined
        ? Boolean(input.autoSyncConfirmed)
        : DEFAULT_CALENDAR_SYNC_SETTINGS.autoSyncConfirmed,
    includeMeetingLink:
      input.includeMeetingLink !== undefined
        ? Boolean(input.includeMeetingLink)
        : DEFAULT_CALENDAR_SYNC_SETTINGS.includeMeetingLink,
    reminderMinutes,
    timeZone,
  };
}

export function filterConfirmedUnsyncedBookings(
  bookings: BookingRecord[]
): BookingRecord[] {
  return bookings.filter(
    (b) => b.status === 'Onaylandı' && b.calendarProvider !== 'Google Takvim (Bağlantı)'
  );
}
