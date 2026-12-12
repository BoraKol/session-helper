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
  IComputeEngine,
  ILogger,
  PractitionerMetrics,
} from '@/domain/ports';
import {
  buildDayTimelineRows,
  buildSmsReminderQueue,
  computePractitionerMetrics,
  processConciergeMessage,
} from '@/domain/services';
import type {
  WorkerRequest,
  WorkerResponse,
  WorkerResultMap,
} from './worker-protocol';

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  fallback: () => unknown;
  timer: ReturnType<typeof setTimeout>;
  type: WorkerRequest['type'];
}

const REQUEST_TIMEOUT_MS = 8000;

/**
 * Facade & Singleton-managed Web Worker bridge implementing IComputeEngine.
 * Keeps UI rendering on a dedicated main thread while providing transparent
 * fallback in non-Worker environments (Node unit tests, restricted iframes).
 */
export class WorkerComputeEngine implements IComputeEngine {
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, PendingCall>();
  private readonly logger: ILogger;
  private workerBroken = false;

  constructor(logger: ILogger) {
    this.logger = logger;
  }

  public get mode(): 'worker' | 'main-fallback' {
    return !this.workerBroken && typeof Worker !== 'undefined'
      ? 'worker'
      : 'main-fallback';
  }

  public async processClientMessage(
    input: ConciergeProcessInput
  ): Promise<ConciergeProcessResult> {
    return this.invoke('process_message', input, () =>
      processConciergeMessage(input)
    );
  }

  public async computeMetrics(
    sessions: ChatSession[],
    bookings: BookingRecord[]
  ): Promise<PractitionerMetrics> {
    return this.invoke('compute_metrics', { sessions, bookings }, () =>
      computePractitionerMetrics(sessions, bookings)
    );
  }

  public async buildSmsQueue(params: {
    bookings: BookingRecord[];
    sessions: Array<
      Pick<ChatSession, 'sessionId' | 'hashedPhone' | 'displayPhoneMasked'>
    >;
    config: BusinessConfig;
    persistedReminders: SmsReminderRecord[];
    nowISO?: string;
  }): Promise<{ items: SmsQueueItem[]; summary: SmsQueueSummary }> {
    return this.invoke('build_sms_queue', params, () =>
      buildSmsReminderQueue({
        bookings: params.bookings,
        sessions: params.sessions,
        config: params.config,
        persistedReminders: params.persistedReminders,
        now: params.nowISO ? new Date(params.nowISO) : new Date(),
      })
    );
  }

  public async computeDayTimeline(params: {
    config: BusinessConfig;
    bookings: BookingRecord[];
    dateISO: string;
    maxRows?: number;
  }): Promise<TimelineRow[]> {
    return this.invoke('compute_day_timeline', params, () =>
      buildDayTimelineRows(params)
    );
  }

  public dispose(): void {
    for (const [id, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('Compute worker disposed'));
      this.pending.delete(id);
    }
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
      this.logger.debug('worker', 'Dedicated compute worker terminated cleanly');
    }
  }

  private ensureWorker(): Worker | null {
    if (this.workerBroken || typeof Worker === 'undefined') {
      return null;
    }
    if (this.worker) return this.worker;

    try {
      const worker = new Worker(
        new URL('./compute.worker.ts', import.meta.url),
        { type: 'module' }
      );

      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const res = event.data;
        const entry = this.pending.get(res.id);
        if (!entry) return;

        clearTimeout(entry.timer);
        this.pending.delete(res.id);

        if (res.ok) {
          this.logger.debug('worker', `Completed ${entry.type}`, {
            durationMs: res.durationMs,
          });
          entry.resolve(res.result);
        } else {
          this.logger.error('worker', `Task ${entry.type} failed`, {
            error: res.error,
          });
          entry.reject(new Error(res.error));
        }
      };

      worker.onerror = (err) => {
        this.logger.warn(
          'worker',
          'Web Worker encountered an error; resolving pending calls via main-thread fallback',
          { message: err.message }
        );
        this.workerBroken = true;
        for (const [id, entry] of this.pending.entries()) {
          clearTimeout(entry.timer);
          this.pending.delete(id);
          try {
            entry.resolve(entry.fallback());
          } catch (fallbackErr) {
            entry.reject(
              fallbackErr instanceof Error
                ? fallbackErr
                : new Error(String(fallbackErr))
            );
          }
        }
        if (this.worker) {
          this.worker.terminate();
          this.worker = null;
        }
      };

      this.worker = worker;
      this.logger.info('worker', 'Dedicated compute Web Worker initialized');
      return worker;
    } catch (err) {
      this.workerBroken = true;
      this.logger.warn(
        'worker',
        'Web Worker unavailable; using main-thread fallback',
        { reason: err instanceof Error ? err.message : 'unsupported' }
      );
      return null;
    }
  }

  private async invoke<K extends keyof WorkerResultMap>(
    type: K,
    payload: Extract<WorkerRequest, { type: K }>['payload'],
    fallbackFn: () => WorkerResultMap[K]
  ): Promise<WorkerResultMap[K]> {
    const worker = this.ensureWorker();
    if (!worker) {
      return fallbackFn();
    }

    const id = this.nextId++;

    return new Promise<WorkerResultMap[K]>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.logger.warn('worker', `Task ${type} timed out; falling back`, {
          timeoutMs: REQUEST_TIMEOUT_MS,
        });
        try {
          resolve(fallbackFn());
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      }, REQUEST_TIMEOUT_MS);

      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
        fallback: fallbackFn,
        timer,
        type,
      });

      try {
        worker.postMessage({ id, type, payload } as WorkerRequest);
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        this.workerBroken = true;
        this.logger.warn('worker', 'postMessage failed; using fallback', {
          reason: err instanceof Error ? err.message : 'clone-error',
        });
        resolve(fallbackFn());
      }
    });
  }
}
