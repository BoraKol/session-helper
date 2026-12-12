export type CalendarProvider = 'Google Takvim (Bağlantı)' | 'Yerel Takvim (.ics)';
export type BookingStatus = 'Onaylandı' | 'İptal Edildi';

export interface CalendarSyncSettings {
  enabled: boolean;
  calendarId: string;
  calendarSummary: string;
  autoSyncConfirmed: boolean;
  includeMeetingLink: boolean;
  reminderMinutes: number;
  timeZone: string;
}

export interface BookingRecord {
  id: string;
  bookingCode: string; // e.g., RNV-4821
  clinicId?: string;
  sessionId: string;
  hashedPhone: string;
  localClientName: string; // Plaintext in UI memory, AES-256-GCM encrypted at rest
  localClientPhone?: string; // Optional real phone (E.164 digits) for 1-click SMS/WhatsApp, AES-256-GCM encrypted at rest
  localClientEmail?: string; // Optional email for automated 24h email reminders, AES-256-GCM encrypted at rest
  serviceId: string;
  serviceName: string;
  mode: 'Online' | 'Yüz Yüze';
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  durationMinutes: number;
  status: BookingStatus;
  zeroPiiCalendarTitle: string; // e.g., Online Ön Görüşme (Online) · İsim Gizli
  calendarProvider: CalendarProvider;
  meetingLink?: string;
  intakeAnswers: Record<string, string>;
  createdAt: string;
}

export interface TimeSlot {
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  available: boolean;
}

export interface TimelineRow {
  key: string;
  date: string;
  startTime: string;
  endTime: string;
  booking?: BookingRecord;
}
