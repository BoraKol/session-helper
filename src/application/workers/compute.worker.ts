/// <reference lib="webworker" />

import {
  buildDayTimelineRows,
  buildSmsReminderQueue,
  computePractitionerMetrics,
  processConciergeMessage,
} from '@/domain/services';
import type { WorkerRequest, WorkerResponse } from './worker-protocol';

/**
 * Dedicated background Web Worker thread.
 * Offloads NLP concierge evaluation, scheduling conflict math, SMS GSM-7/UCS-2 queue
 * building, and KPI aggregation so the browser main thread stays 100% dedicated to UI.
 */
const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  const startedAt = performance.now();

  try {
    let result: unknown;

    switch (req.type) {
      case 'process_message':
        result = processConciergeMessage(req.payload);
        break;
      case 'compute_metrics':
        result = computePractitionerMetrics(
          req.payload.sessions,
          req.payload.bookings
        );
        break;
      case 'build_sms_queue':
        result = buildSmsReminderQueue({
          bookings: req.payload.bookings,
          sessions: req.payload.sessions,
          config: req.payload.config,
          persistedReminders: req.payload.persistedReminders,
          now: req.payload.nowISO ? new Date(req.payload.nowISO) : new Date(),
        });
        break;
      case 'compute_day_timeline':
        result = buildDayTimelineRows(req.payload);
        break;
      default: {
        const exhaustive: never = req;
        throw new Error(`Unknown worker request: ${String(exhaustive)}`);
      }
    }

    const response: WorkerResponse = {
      id: req.id,
      ok: true,
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
      result: result as WorkerResponse['ok'] extends true ? never : never,
    } as WorkerResponse;

    ctx.postMessage(response);
  } catch (err) {
    const response: WorkerResponse = {
      id: req.id,
      ok: false,
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
      error: err instanceof Error ? err.message : 'Worker computation failed',
    };
    ctx.postMessage(response);
  }
};
