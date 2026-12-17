import type {
  AuditLogEntry,
  BookingRecord,
  BusinessConfig,
  ChatMessage,
  ChatSession,
  SmsQueueItem,
  SmsQueueSummary,
  SmsReminderRecord,
  TimelineRow,
  UserAccount,
  VoiceNoteMeta,
  WorkspaceSnapshot,
} from '../entities';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';
export type StorageMode = 'neon-postgres' | 'local-browser';
export type AiLoadLevel = 'low' | 'medium' | 'high';

export interface AiRuntimeStatus {
  enabled: boolean;
  minModel: string;
  activeModel: string | null;
  loadLevel: AiLoadLevel;
  pool: readonly string[];
}

export interface IBackendStatus {
  readonly mode: StorageMode;
  readonly aiStatus: AiRuntimeStatus;
  readonly emailEnabled: boolean;
  readonly whatsappWebhookEnabled: boolean;
  resolveMode(): Promise<StorageMode>;
  subscribe(listener: (mode: StorageMode) => void): () => void;
  subscribeAi(listener: (status: AiRuntimeStatus) => void): () => void;
}

export interface LogEntry {
  timestamp: string;
  level: Exclude<LogLevel, 'silent'>;
  scope: string;
  message: string;
  meta?: Record<string, unknown>;
}

export interface ILogger {
  debug(scope: string, message: string, meta?: Record<string, unknown>): void;
  info(scope: string, message: string, meta?: Record<string, unknown>): void;
  warn(scope: string, message: string, meta?: Record<string, unknown>): void;
  error(scope: string, message: string, meta?: Record<string, unknown>): void;
  getRecentLogs(): readonly LogEntry[];
  clear(): void;
}

export interface ICryptoService {
  sha256Hex(input: string): Promise<string>;
  encryptPii(plaintext: string): Promise<string>;
  decryptPii(ciphertext: string): Promise<string>;
  hashPassword(password: string, saltHex: string): Promise<string>;
  generateRandomHex(byteLength: number): string;
}

export interface AuthCredentials {
  email: string;
  password: string;
  displayName?: string;
}

export interface IAuthRepository {
  getCurrentUser(): Promise<UserAccount | null>;
  register(credentials: AuthCredentials): Promise<UserAccount>;
  login(credentials: Omit<AuthCredentials, 'displayName'>): Promise<UserAccount>;
  loginAsDemo(): Promise<UserAccount>;
  logout(): Promise<void>;
  subscribe(listener: (user: UserAccount | null) => void): () => void;
}

export interface IWorkspaceRepository {
  load(ownerId: string): Promise<WorkspaceSnapshot | null>;
  save(snapshot: WorkspaceSnapshot): Promise<WorkspaceSnapshot | void>;
  clear(ownerId: string): Promise<void>;
  subscribeExternalChange(
    ownerId: string,
    listener: (snapshot: WorkspaceSnapshot) => void
  ): () => void;
}

export interface ConciergeProcessInput {
  config: BusinessConfig;
  session: ChatSession;
  bookings: BookingRecord[];
  text: string;
  voiceNote?: VoiceNoteMeta;
  nowISO?: string;
}

export interface ConciergeProcessResult {
  purged?: boolean;
  sessionPatch: Partial<Omit<ChatSession, 'sessionId' | 'messages'>>;
  newMessages: ChatMessage[];
  createdBooking?: BookingRecord;
  auditLogs: AuditLogEntry[];
}

export interface PractitionerMetrics {
  activeAppointments: number;
  onlineAppointments: number;
  inPersonAppointments: number;
  totalSessions: number;
  sessionBase: number;
  convertedSessions: number;
  conversionRate: number;
  autonomousBookings: number;
  automationRate: number;
  humanTakeoverSessions: number;
}

export interface IComputeEngine {
  readonly mode: 'worker' | 'main-fallback';
  processClientMessage(input: ConciergeProcessInput): Promise<ConciergeProcessResult>;
  computeMetrics(sessions: ChatSession[], bookings: BookingRecord[]): Promise<PractitionerMetrics>;
  buildSmsQueue(params: {
    bookings: BookingRecord[];
    sessions: Array<Pick<ChatSession, 'sessionId' | 'hashedPhone' | 'displayPhoneMasked'>>;
    config: BusinessConfig;
    persistedReminders: SmsReminderRecord[];
    nowISO?: string;
  }): Promise<{ items: SmsQueueItem[]; summary: SmsQueueSummary }>;
  computeDayTimeline(params: {
    config: BusinessConfig;
    bookings: BookingRecord[];
    dateISO: string;
    maxRows?: number;
  }): Promise<TimelineRow[]>;
  dispose(): void;
}
