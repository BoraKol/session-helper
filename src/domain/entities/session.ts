export type ConsentStatus = 'PENDING_CONSENT' | 'CONSENT_GRANTED' | 'PURGED';

export type EntryIntentCode =
  | 'ONLINE_ON_GORUSME'
  | 'CEVAPSIZ_CAGRI_DONUS'
  | 'KLINIK_QR_YUZ_YUZE'
  | 'DIRECT_MESSAGE';

export interface VoiceNoteMeta {
  durationSeconds: number;
  transcript: string;
}

export interface BookingCardPayload {
  bookingCode: string;
  serviceName: string;
  mode: 'Online' | 'Yüz Yüze';
  date: string;
  startTime: string;
  endTime: string;
  meetingLink?: string;
  zeroPiiCalendarTitle: string;
}

export interface ChatMessage {
  id: string;
  sender: 'client' | 'ai' | 'practitioner' | 'system';
  text: string;
  timestamp: string;
  voiceNote?: VoiceNoteMeta;
  bookingCard?: BookingCardPayload;
  intentTag?: EntryIntentCode;
  kvkkGate?: boolean;
  medicalGuardrail?: boolean;
}

export interface ChatSession {
  sessionId: string;
  clinicId?: string;
  hashedPhone: string;
  displayPhoneMasked: string;
  localClientName: string;
  consentStatus: ConsentStatus;
  consentTimestamp?: string;
  activeIntent?: EntryIntentCode;
  activeIntentLabel?: string;
  humanTakeover: boolean;
  messages: ChatMessage[];
  intakeAnswers: Record<string, string>;
  lastToolCall?: string;
  updatedAt: string;
}

export interface VoiceNoteSample {
  id: string;
  label: string;
  durationSeconds: number;
  transcript: string;
  badgeHint: string;
}

export interface EntryTriggerOption {
  intentCode: EntryIntentCode;
  label: string;
  channel: string;
  prefilledMessage: string;
  description: string;
}
