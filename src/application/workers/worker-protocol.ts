import type {
  BookingRecord,
  BusinessConfig,
  ChatSession,
  SmsQueueItem,
  SmsQueueSummary,
  SmsReminderRecord,
  TimelineRow,
} from '@/domain/entities';
import type {
  ConciergeProcessInput,
  ConciergeProcessResult,
  PractitionerMetrics,
} from '@/domain/ports';

export type WorkerRequest =
  | {
      id: number;
      type: 'process_message';
      payload: ConciergeProcessInput;
    }
  | {
      id: number;
      type: 'compute_metrics';
      payload: {
        sessions: ChatSession[];
        bookings: BookingRecord[];
      };
    }
  | {
      id: number;
      type: 'build_sms_queue';
      payload: {
        bookings: BookingRecord[];
        sessions: Array<
          Pick<ChatSession, 'sessionId' | 'hashedPhone' | 'displayPhoneMasked'>
        >;
        config: BusinessConfig;
        persistedReminders: SmsReminderRecord[];
        nowISO?: string;
      };
    }
  | {
      id: number;
      type: 'compute_day_timeline';
      payload: {
        config: BusinessConfig;
        bookings: BookingRecord[];
        dateISO: string;
        maxRows?: number;
      };
    };

export type WorkerResultMap = {
  process_message: ConciergeProcessResult;
  compute_metrics: PractitionerMetrics;
  build_sms_queue: { items: SmsQueueItem[]; summary: SmsQueueSummary };
  compute_day_timeline: TimelineRow[];
};

export type WorkerResponse<K extends keyof WorkerResultMap = keyof WorkerResultMap> =
  | {
      id: number;
      ok: true;
      durationMs: number;
      result: WorkerResultMap[K];
    }
  | {
      id: number;
      ok: false;
      durationMs: number;
      error: string;
    };
