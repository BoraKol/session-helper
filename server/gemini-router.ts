export type TrafficLoadLevel = 'low' | 'medium' | 'high';

export const MIN_REQUIRED_GEMINI_MODEL = 'gemini-3.5-flash';

/**
 * Ordered from highest capability (low traffic) down to guaranteed floor (high traffic).
 * Every model in this ladder satisfies the >= gemini-3.5-flash minimum floor policy.
 */
export const DEFAULT_GEMINI_MODEL_POOL: readonly string[] = [
  'gemini-4-neon',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
];

const SLIDING_WINDOW_MS = 60_000;
const MAX_TRACKED_TIMESTAMPS = 500;
const MAX_LATENCY_SAMPLES = 20;
const RATE_LIMIT_COOLDOWN_MS = 60_000;
const UNAVAILABLE_MODEL_COOLDOWN_MS = 10 * 60_000;

interface ModelHealth {
  cooldownUntilMs: number;
  consecutiveFailures: number;
  lastErrorCode?: number;
}

export interface RouterSnapshot {
  loadLevel: TrafficLoadLevel;
  inFlight: number;
  rpm: number;
  avgLatencyMs: number;
  activePool: readonly string[];
  minFloorModel: string;
}

export interface RoutedExecutionResult<T> {
  data: T;
  modelUsed: string;
  loadLevel: TrafficLoadLevel;
  attemptedModels: string[];
  latencyMs: number;
}

/**
 * Strict floor guard: enforces that ONLY models at or above `gemini-3.5-flash` are eligible.
 * Rejects flash-lite variants and all < 3.5 generations (e.g. 3.0, 2.5, 2.0, 1.5).
 */
export function isAtLeastGemini35Flash(modelId: string): boolean {
  const normalized = modelId.trim().toLowerCase();
  if (!normalized.startsWith('gemini-')) return false;
  if (normalized.includes('lite')) return false;

  const match = /^gemini-(\d+)(?:\.(\d+))?-/.exec(normalized);
  if (!match) return false;

  const major = Number(match[1]);
  const minor = match[2] !== undefined ? Number(match[2]) : 0;

  if (major > 3) return true;
  if (major === 3 && minor >= 5) return true;
  return false;
}

/**
 * Sanitizes a configured pool while strictly preserving the >= gemini-3.5-flash floor.
 */
export function buildSafeModelPool(override?: readonly string[] | null): string[] {
  const source =
    override && override.length > 0 ? override : DEFAULT_GEMINI_MODEL_POOL;
  const uniqueEligible: string[] = [];

  for (const candidate of source) {
    const clean = candidate.trim();
    if (
      clean &&
      isAtLeastGemini35Flash(clean) &&
      !uniqueEligible.includes(clean)
    ) {
      uniqueEligible.push(clean);
    }
  }

  if (uniqueEligible.length === 0) {
    return [...DEFAULT_GEMINI_MODEL_POOL];
  }
  if (!uniqueEligible.includes(MIN_REQUIRED_GEMINI_MODEL)) {
    uniqueEligible.push(MIN_REQUIRED_GEMINI_MODEL);
  }
  return uniqueEligible;
}

function extractHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const errObj = error as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
    message?: unknown;
  };
  if (typeof errObj.status === 'number') return errObj.status;
  if (typeof errObj.statusCode === 'number') return errObj.statusCode;
  if (typeof errObj.code === 'number') return errObj.code;

  const msg = typeof errObj.message === 'string' ? errObj.message : '';
  if (/\b429\b|RESOURCE_EXHAUSTED|quota/i.test(msg)) return 429;
  if (/\b503\b|UNAVAILABLE|overloaded/i.test(msg)) return 503;
  if (/\b404\b|NOT_FOUND/i.test(msg)) return 404;
  if (/\b403\b|PERMISSION_DENIED/i.test(msg)) return 403;
  if (/\b400\b|INVALID_ARGUMENT/i.test(msg)) return 400;
  if (/abort|timeout/i.test(msg)) return 504;
  return undefined;
}

/**
 * Load-aware Adaptive Gemini Model Router with per-model Circuit Breaker & Cascade.
 * - Low load: prioritizes top-tier intelligence (e.g. gemini-4-neon -> gemini-3.8-flash).
 * - Medium load: shifts to balanced high-speed Flash (gemini-3.8-flash -> gemini-3.6-flash).
 * - High load: shifts to high-throughput floor tier (gemini-3.6-flash -> gemini-3.5-flash).
 * - Never drops below gemini-3.5-flash.
 */
export class AdaptiveGeminiRouter {
  private readonly pool: string[];
  private requestTimestamps: number[] = [];
  private readonly latencySamples: number[] = [];
  private readonly health = new Map<string, ModelHealth>();
  private inFlight = 0;

  constructor(poolOverride?: readonly string[] | null) {
    this.pool = buildSafeModelPool(poolOverride);
  }

  public getPool(): readonly string[] {
    return this.pool;
  }

  public getSnapshot(nowMs = Date.now()): RouterSnapshot {
    this.pruneTimestamps(nowMs);
    const rpm = this.requestTimestamps.length;
    const avgLatencyMs = this.computeAvgLatency();
    const loadLevel = this.classifyLoad(rpm, avgLatencyMs, nowMs);
    return {
      loadLevel,
      inFlight: this.inFlight,
      rpm,
      avgLatencyMs,
      activePool: this.pool,
      minFloorModel: MIN_REQUIRED_GEMINI_MODEL,
    };
  }

  /**
   * Computes ordered candidate models for the current load level, skipping cooled-down models.
   */
  public selectCandidates(nowMs = Date.now()): {
    loadLevel: TrafficLoadLevel;
    candidates: string[];
  } {
    this.pruneTimestamps(nowMs);
    const rpm = this.requestTimestamps.length;
    const avgLatencyMs = this.computeAvgLatency();
    const loadLevel = this.classifyLoad(rpm, avgLatencyMs, nowMs);

    const lastIdx = this.pool.length - 1;
    let startIndex = 0;
    if (loadLevel === 'medium' && this.pool.length >= 3) {
      startIndex = 1;
    } else if (loadLevel === 'high') {
      startIndex = Math.max(0, lastIdx - 1);
    }

    const ordered = this.pool.slice(startIndex);
    const healthy = ordered.filter((model) => !this.isCoolingDown(model, nowMs));

    if (healthy.length > 0) {
      return { loadLevel, candidates: healthy };
    }

    // If all preferred models for this load band are cooling down, try remaining healthy models
    const anyHealthy = this.pool.filter(
      (model) => !this.isCoolingDown(model, nowMs)
    );
    if (anyHealthy.length > 0) {
      return { loadLevel, candidates: anyHealthy };
    }

    // All models cooled down: make a single last-chance probe on the guaranteed floor model
    return {
      loadLevel: 'high',
      candidates: [this.pool[lastIdx]],
    };
  }

  public recordFailure(model: string, error: unknown, nowMs = Date.now()): {
    shouldCascade: boolean;
    status?: number;
  } {
    const status = extractHttpStatus(error);
    const prev = this.health.get(model) ?? {
      cooldownUntilMs: 0,
      consecutiveFailures: 0,
    };

    if (status === 400) {
      return { shouldCascade: false, status };
    }

    const cooldownMs =
      status === 404 || status === 403
        ? UNAVAILABLE_MODEL_COOLDOWN_MS
        : RATE_LIMIT_COOLDOWN_MS;

    this.health.set(model, {
      cooldownUntilMs: nowMs + cooldownMs,
      consecutiveFailures: prev.consecutiveFailures + 1,
      lastErrorCode: status,
    });

    return { shouldCascade: true, status };
  }

  public recordSuccess(model: string, latencyMs: number): void {
    this.health.delete(model);
    this.latencySamples.push(latencyMs);
    if (this.latencySamples.length > MAX_LATENCY_SAMPLES) {
      this.latencySamples.shift();
    }
  }

  public async execute<T>(
    invoke: (model: string) => Promise<T>,
    nowProvider: () => number = Date.now
  ): Promise<RoutedExecutionResult<T>> {
    const startNow = nowProvider();
    this.requestTimestamps.push(startNow);
    const { loadLevel, candidates } = this.selectCandidates(startNow);

    this.inFlight += 1;
    const attemptedModels: string[] = [];
    let lastError: unknown = null;

    try {
      for (const model of candidates) {
        attemptedModels.push(model);
        const attemptStart = nowProvider();
        try {
          const data = await invoke(model);
          const latencyMs = Math.max(0, nowProvider() - attemptStart);
          this.recordSuccess(model, latencyMs);
          return {
            data,
            modelUsed: model,
            loadLevel,
            attemptedModels,
            latencyMs,
          };
        } catch (err) {
          lastError = err;
          const decision = this.recordFailure(model, err, nowProvider());
          if (!decision.shouldCascade) {
            throw err;
          }
        }
      }
      throw lastError ?? new Error('Tüm Gemini modelleri şu anda yoğun.');
    } finally {
      this.inFlight = Math.max(0, this.inFlight - 1);
    }
  }

  private classifyLoad(
    rpm: number,
    avgLatencyMs: number,
    nowMs: number
  ): TrafficLoadLevel {
    const topModel = this.pool[0];
    const topModelThrottled = topModel
      ? this.isRateLimited(topModel, nowMs)
      : false;

    if (
      this.inFlight >= 4 ||
      rpm >= 18 ||
      avgLatencyMs >= 4_000 ||
      topModelThrottled
    ) {
      return 'high';
    }
    if (this.inFlight >= 2 || rpm >= 8 || avgLatencyMs >= 2_000) {
      return 'medium';
    }
    return 'low';
  }

  private isCoolingDown(model: string, nowMs: number): boolean {
    const state = this.health.get(model);
    return Boolean(state && state.cooldownUntilMs > nowMs);
  }

  private isRateLimited(model: string, nowMs: number): boolean {
    const state = this.health.get(model);
    return Boolean(
      state &&
        state.cooldownUntilMs > nowMs &&
        (state.lastErrorCode === 429 || state.lastErrorCode === 503)
    );
  }

  private pruneTimestamps(nowMs: number): void {
    const cutoff = nowMs - SLIDING_WINDOW_MS;
    const len = this.requestTimestamps.length;
    if (len === 0) return;

    let firstValid = 0;
    while (firstValid < len && this.requestTimestamps[firstValid] < cutoff) {
      firstValid += 1;
    }

    const remaining = len - firstValid;
    if (remaining > MAX_TRACKED_TIMESTAMPS) {
      firstValid = len - MAX_TRACKED_TIMESTAMPS;
    }
    if (firstValid > 0) {
      this.requestTimestamps = this.requestTimestamps.slice(firstValid);
    }
  }

  private computeAvgLatency(): number {
    if (this.latencySamples.length === 0) return 0;
    let sum = 0;
    for (const ms of this.latencySamples) sum += ms;
    return Math.round(sum / this.latencySamples.length);
  }
}
