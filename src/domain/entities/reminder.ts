import type { BookingRecord } from './booking';

export type ReminderTriggerType =
  | 'reminder_24h'
  | 'reminder_2h'
  | 'confirmation'
  | 'missed_call';

export interface ReminderTemplate {
  id: string;
  trigger: ReminderTriggerType;
  title: string;
  timingHours: number;
  enabled: boolean;
  body: string;
}

export type SmsReminderStatus = 'queued' | 'dispatched' | 'skipped' | 'failed';
export type SmsDispatchMode = 'manual' | 'auto_batch';

export interface SmsReminderRecord {
  id: string;
  clinicId: string;
  bookingId: string;
  bookingCode: string;
  sessionId: string;
  recipientMasked: string;
  localClientName: string;
  serviceName: string;
  appointmentDate: string; // YYYY-MM-DD
  appointmentTime: string; // HH:mm
  scheduledFor: string; // ISO string (24h before appointment)
  messageBody: string;
  segmentCount: number;
  status: SmsReminderStatus;
  dispatchMode: SmsDispatchMode;
  receiptId?: string;
  dispatchedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type SmsQueueStage =
  | 'due_now'
  | 'upcoming'
  | 'dispatched'
  | 'skipped'
  | 'failed';

export interface SmsEncodingMetrics {
  charCount: number;
  encoding: 'GSM-7' | 'UCS-2';
  segmentCount: number;
  charsPerSegment: number;
  remainingInSegment: number;
}

export interface SmsQueueItem {
  reminderId: string;
  booking: BookingRecord;
  recipientMasked: string;
  appointmentAtISO: string;
  scheduledForISO: string;
  hoursUntilAppointment: number;
  within24hWindow: boolean;
  templateTrigger?: 'reminder_24h' | 'reminder_2h';
  stage: SmsQueueStage;
  messageBody: string;
  defaultMessageBody: string;
  metrics: SmsEncodingMetrics;
  persisted?: SmsReminderRecord;
}

export interface SmsQueueSummary {
  total: number;
  dueNowCount: number;
  upcomingCount: number;
  dispatchedCount: number;
  skippedCount: number;
  failedCount: number;
  windowHours: number;
  dueSegments: number;
  upcomingSegments: number;
  pendingSegments: number;
  dispatchedSegments: number;
  auto24hEnabled: boolean;
}
