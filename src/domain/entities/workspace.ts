import type { CalendarSyncSettings } from './booking';
import type { ReminderTemplate } from './reminder';
import type { AuditLogEntry } from './audit';
import type { BookingRecord } from './booking';
import type { ChatSession } from './session';
import type { SmsReminderRecord } from './reminder';

export type SectorKey =
  | 'psychology'
  | 'dietitian'
  | 'physiotherapy'
  | 'custom';

export type ServiceMode = 'Online' | 'Yüz Yüze' | 'Her İkisi';

export interface ServiceItem {
  id: string;
  name: string;
  durationMinutes: number;
  mode: ServiceMode;
  intentTag: string;
}

export interface IntakeQuestion {
  id: string;
  prompt: string;
}

export interface LunchBreakConfig {
  enabled: boolean;
  start: string; // HH:mm
  end: string;   // HH:mm
}

export interface BusinessConfig {
  id?: string;
  publicCode?: string;
  sector: SectorKey;
  businessName: string;
  practitionerName: string;
  assistantName?: string;
  assistantTitle?: string;
  assistantInitials?: string;
  greetingMessage?: string;
  whatsappPhone: string;
  workStart: string; // HH:mm
  workEnd: string;   // HH:mm
  bufferMinutes: number;
  /** Active JS weekday numbers (0 = Sun .. 6 = Sat). When omitted, all 7 days are open. */
  workingDays?: number[];
  /** Optional daily midday / lunch break window blocked from booking. */
  lunchBreak?: LunchBreakConfig;
  services: ServiceItem[];
  intakeQuestions: IntakeQuestion[];
  reminderTemplates?: ReminderTemplate[];
  calendarSync?: CalendarSyncSettings;
}

export interface StoredClinicProfile extends BusinessConfig {
  id: string;
  isPreset: boolean;
}

export interface UserAccount {
  id: string;
  email: string;
  displayName: string;
  emailVerified?: boolean;
  isDemo: boolean;
  createdAt: string;
}

export interface WorkspacePointers {
  activeClinicId: string;
  activeSessionId: string;
}

export interface WorkspaceSnapshot {
  version: number;
  ownerId: string;
  pointers: WorkspacePointers;
  clinics: StoredClinicProfile[];
  sessions: ChatSession[];
  bookings: BookingRecord[];
  smsReminders: SmsReminderRecord[];
  auditLogs: AuditLogEntry[];
  updatedAt: string;
}
