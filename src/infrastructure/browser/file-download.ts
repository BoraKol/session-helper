import type { CalendarSyncSettings } from '@/domain/entities';
import {
  buildBatchIcsContent,
  buildIcsContent,
  type IcsBookingInput,
} from '@/domain/services';

/**
 * Triggers a browser file download and immediately revokes the temporary Object URL
 * to prevent memory leaks.
 */
export function downloadTextFile(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 100);
}

export function downloadBookingIcsFile(
  booking: IcsBookingInput,
  businessName: string,
  options?: Partial<
    Pick<CalendarSyncSettings, 'includeMeetingLink' | 'reminderMinutes' | 'timeZone'>
  >
): void {
  const ics = buildIcsContent(booking, businessName, options);
  const safeTime = booking.startTime.replace(':', '');
  downloadTextFile(
    ics,
    `randevu-${booking.date}-${safeTime}.ics`,
    'text/calendar;charset=utf-8'
  );
}

export function downloadBatchBookingsIcsFile(
  bookings: IcsBookingInput[],
  businessName: string,
  options?: Partial<
    Pick<CalendarSyncSettings, 'includeMeetingLink' | 'reminderMinutes' | 'timeZone'>
  >
): void {
  if (bookings.length === 0) return;
  const ics = buildBatchIcsContent(bookings, businessName, options);
  const slug = businessName
    .toLocaleLowerCase('tr-TR')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'klinik';
  downloadTextFile(
    ics,
    `${slug}-randevular.ics`,
    'text/calendar;charset=utf-8'
  );
}
