import type { BookingRecord, CalendarSyncSettings } from '../entities';

export type IcsBookingInput = Pick<
  BookingRecord,
  | 'bookingCode'
  | 'date'
  | 'startTime'
  | 'endTime'
  | 'mode'
  | 'zeroPiiCalendarTitle'
  | 'meetingLink'
> & {
  serviceName?: string;
};

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function toIcsTimestamp(date: string, hhmm: string): string {
  const cleanDate = date.replace(/-/g, '');
  const cleanTime = hhmm.replace(/:/g, '').padEnd(4, '0');
  return `${cleanDate}T${cleanTime}00`;
}

function formatDtStamp(now: Date = new Date()): string {
  return now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

function buildVEventLines(
  booking: IcsBookingInput,
  businessName: string,
  options?: Partial<Pick<CalendarSyncSettings, 'includeMeetingLink' | 'reminderMinutes' | 'timeZone'>>,
  now: Date = new Date()
): string[] {
  const includeLink = options?.includeMeetingLink ?? true;
  const timeZone = options?.timeZone || 'Europe/Istanbul';
  const reminderMinutes = options?.reminderMinutes ?? 30;

  const dtStart = toIcsTimestamp(booking.date, booking.startTime);
  const dtEnd = toIcsTimestamp(booking.date, booking.endTime);
  const dtStamp = formatDtStamp(now);

  const modeDetailLine =
    booking.mode === 'Online'
      ? includeLink && booking.meetingLink
        ? `Online Bağlantı: ${booking.meetingLink}`
        : 'Online Görüşme (Bağlantı uzman panelinde)'
      : 'Klinik Yüz Yüze Görüşme';

  const descriptionLines = [
    `Kurum: ${businessName.trim() || 'Klinik'}`,
    ...(booking.serviceName ? [`Hizmet: ${booking.serviceName}`] : []),
    `Görüşme Türü: ${booking.mode}`,
    modeDetailLine,
    'Gizlilik Notu: Bu takvim davetinde danışan adı, telefon numarası veya sağlık verisi yer almaz.',
  ];

  const location =
    booking.mode === 'Online' && includeLink && booking.meetingLink
      ? booking.meetingLink
      : businessName.trim() || 'Klinik';

  const lines = [
    'BEGIN:VEVENT',
    `UID:${booking.bookingCode}@sessionhelper.app`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART;TZID=${timeZone}:${dtStart}`,
    `DTEND;TZID=${timeZone}:${dtEnd}`,
    `SUMMARY:${escapeIcsText(booking.zeroPiiCalendarTitle)}`,
    `DESCRIPTION:${escapeIcsText(descriptionLines.join('\n'))}`,
    `LOCATION:${escapeIcsText(location)}`,
    'STATUS:CONFIRMED',
  ];

  if (reminderMinutes > 0) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `TRIGGER:-PT${Math.min(1440, Math.round(reminderMinutes))}M`,
      `DESCRIPTION:${escapeIcsText(booking.zeroPiiCalendarTitle)}`,
      'END:VALARM'
    );
  }

  lines.push('END:VEVENT');
  return lines;
}

/**
 * Single source of truth for RFC 5545 .ics calendar invites (Zero-PII).
 */
export function buildIcsContent(
  booking: IcsBookingInput,
  businessName: string,
  options?: Partial<Pick<CalendarSyncSettings, 'includeMeetingLink' | 'reminderMinutes' | 'timeZone'>>,
  now: Date = new Date()
): string {
  const timeZone = options?.timeZone || 'Europe/Istanbul';
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SessionHelper//ZeroPII Booking//TR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-TIMEZONE:${timeZone}`,
    ...buildVEventLines(booking, businessName, options, now),
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

/**
 * Generates a single multi-event RFC 5545 .ics bundle for batch calendar imports (100% free, zero APIs).
 */
export function buildBatchIcsContent(
  bookings: IcsBookingInput[],
  businessName: string,
  options?: Partial<Pick<CalendarSyncSettings, 'includeMeetingLink' | 'reminderMinutes' | 'timeZone'>>,
  now: Date = new Date()
): string {
  const timeZone = options?.timeZone || 'Europe/Istanbul';
  const eventLines = bookings.flatMap((booking) =>
    buildVEventLines(booking, businessName, options, now)
  );
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SessionHelper//ZeroPII Batch Export//TR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-TIMEZONE:${timeZone}`,
    ...eventLines,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

/**
 * Builds a 100% free, zero-API-key Google Calendar event creation URL containing ZERO client PII.
 */
export function buildGoogleCalendarTemplateUrl(
  booking: IcsBookingInput,
  businessName: string,
  options?: Partial<Pick<CalendarSyncSettings, 'includeMeetingLink' | 'timeZone'>>
): string {
  const includeLink = options?.includeMeetingLink ?? true;
  const timeZone = options?.timeZone || 'Europe/Istanbul';
  const startStamp = toIcsTimestamp(booking.date, booking.startTime);
  const endStamp = toIcsTimestamp(booking.date, booking.endTime);

  const modeDetailLine =
    booking.mode === 'Online'
      ? includeLink && booking.meetingLink
        ? `Online Görüşme Bağlantısı: ${booking.meetingLink}`
        : 'Online Görüşme (Bağlantı uzman panelinde)'
      : 'Klinik Yüz Yüze Görüşme';

  const details = [
    `Kurum: ${businessName.trim() || 'Klinik'}`,
    ...(booking.serviceName ? [`Hizmet: ${booking.serviceName}`] : []),
    `Görüşme Türü: ${booking.mode}`,
    modeDetailLine,
    'Gizlilik Notu: Bu takvim etkinliğinde danışan adı veya telefon numarası bulunmaz.',
  ].join('\n');

  const location =
    booking.mode === 'Online' && includeLink && booking.meetingLink
      ? booking.meetingLink
      : businessName.trim() || 'Klinik';

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: booking.zeroPiiCalendarTitle,
    dates: `${startStamp}/${endStamp}`,
    ctz: timeZone,
    details,
    location,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
