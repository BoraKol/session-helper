import type {
  AiLoadLevel,
  AiRuntimeStatus,
  IBackendStatus,
  ILogger,
  StorageMode,
} from '@/domain/ports';

export const DEMO_OWNER_ID = 'demo-workspace-owner';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

interface HealthResponse {
  ok?: boolean;
  storage?: string;
  ready?: boolean;
  latencyMs?: number;
  ai?: {
    enabled?: boolean;
    minModel?: string;
    loadLevel?: AiLoadLevel;
    pool?: string[];
  };
  email?: {
    enabled?: boolean;
  };
  whatsappWebhook?: {
    enabled?: boolean;
  };
}

const DEFAULT_AI_STATUS: AiRuntimeStatus = {
  enabled: false,
  minModel: 'gemini-3.5-flash',
  activeModel: null,
  loadLevel: 'low',
  pool: [],
};

/**
 * Probes /api/health once to detect Vercel Serverless + Neon PostgreSQL + Gemini Free Tier status.
 * Transparently falls back to browser-local mode when running static Vite dev or unconfigured preview.
 */
export class BackendClient implements IBackendStatus {
  private currentMode: StorageMode = 'local-browser';
  private currentAiStatus: AiRuntimeStatus = DEFAULT_AI_STATUS;
  private isEmailEnabled = false;
  private isWhatsappWebhookEnabled = false;
  private probePromise: Promise<StorageMode> | null = null;
  private readonly modeListeners = new Set<(mode: StorageMode) => void>();
  private readonly aiListeners = new Set<(status: AiRuntimeStatus) => void>();
  private readonly logger: ILogger;

  constructor(logger: ILogger) {
    this.logger = logger;
  }

  public get mode(): StorageMode {
    return this.currentMode;
  }

  public get aiStatus(): AiRuntimeStatus {
    return this.currentAiStatus;
  }

  public get emailEnabled(): boolean {
    return this.isEmailEnabled;
  }

  public get whatsappWebhookEnabled(): boolean {
    return this.isWhatsappWebhookEnabled;
  }

  public subscribe(listener: (mode: StorageMode) => void): () => void {
    this.modeListeners.add(listener);
    return () => this.modeListeners.delete(listener);
  }

  public subscribeAi(listener: (status: AiRuntimeStatus) => void): () => void {
    this.aiListeners.add(listener);
    return () => this.aiListeners.delete(listener);
  }

  public updateAiTelemetry(meta: {
    modelUsed: string;
    loadLevel: AiLoadLevel;
  }): void {
    this.setAiStatus({
      ...this.currentAiStatus,
      enabled: true,
      activeModel: meta.modelUsed,
      loadLevel: meta.loadLevel,
    });
  }

  public async resolveMode(): Promise<StorageMode> {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') {
      return 'local-browser';
    }

    if (!this.probePromise) {
      this.probePromise = this.probeHealth();
    }
    return this.probePromise;
  }

  public async requestJson<T>(
    path: string,
    init: RequestInit = {},
    timeoutMs = 15_000
  ): Promise<T> {
    const headers = new Headers(init.headers);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const controller = new AbortController();
    const externalSignal = init.signal;
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const timer =
      typeof globalThis.setTimeout === 'function'
        ? globalThis.setTimeout(() => controller.abort(), timeoutMs)
        : null;

    let res: Response;
    try {
      res = await fetch(path, {
        ...init,
        credentials: 'same-origin',
        headers,
        signal: controller.signal,
      });
    } catch (err) {
      if (controller.signal.aborted && !externalSignal?.aborted) {
        throw new ApiClientError(
          'Sunucu yanıtı zaman aşımına uğradı. Lütfen bağlantınızı kontrol edip tekrar deneyin.',
          408,
          'TIMEOUT'
        );
      }
      throw err;
    } finally {
      if (timer !== null) globalThis.clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }

    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const body = isJson
      ? ((await res.json()) as { error?: string; code?: string } & T)
      : null;

    if (!res.ok) {
      throw new ApiClientError(
        body?.error || `Sunucu isteği başarısız oldu (HTTP ${res.status}).`,
        res.status,
        body?.code
      );
    }

    if (!body) {
      throw new ApiClientError(
        'Sunucudan beklenen JSON yanıtı alınamadı.',
        res.status
      );
    }

    return body;
  }

  private async probeHealth(): Promise<StorageMode> {
    const controller = new AbortController();
    // 9s accommodates Neon Free Tier cold-start wake-up (~1.5-4.5s) cleanly
    const timer = window.setTimeout(() => controller.abort(), 9000);
    let transientFailure = false;
    try {
      const res = await fetch('/api/health', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
      });

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = (await res.json()) as HealthResponse;

        if (data.ai) {
          this.setAiStatus({
            enabled: Boolean(data.ai.enabled),
            minModel: data.ai.minModel || 'gemini-3.5-flash',
            activeModel:
              data.ai.enabled && data.ai.pool?.length
                ? data.ai.pool[0]
                : null,
            loadLevel: data.ai.loadLevel || 'low',
            pool: Array.isArray(data.ai.pool) ? data.ai.pool : [],
          });
          if (data.ai.enabled) {
            this.logger.info('ai', 'Adaptive Gemini Free Tier detected', {
              minModel: data.ai.minModel,
              loadLevel: data.ai.loadLevel,
            });
          }
        }

        if (data.email) {
          this.isEmailEnabled = Boolean(data.email.enabled);
        }
        if (data.whatsappWebhook) {
          this.isWhatsappWebhookEnabled = Boolean(data.whatsappWebhook.enabled);
        }

        if (res.ok && data.storage === 'neon-postgres' && data.ready === true) {
          this.setMode('neon-postgres');
          this.logger.info(
            'backend',
            'Connected to Vercel Serverless + Neon PostgreSQL',
            { latencyMs: data.latencyMs }
          );
          return 'neon-postgres';
        }

        // Transient 5xx (e.g., Neon waking up) — allow retry on next login/register
        if (res.status >= 500 || (data.storage === 'neon-postgres' && !data.ready)) {
          transientFailure = true;
        }
      } else if (res.status >= 500) {
        transientFailure = true;
      }
    } catch {
      // Timeout or temporary network error — allow retry on next auth attempt
      transientFailure = true;
    } finally {
      window.clearTimeout(timer);
      if (transientFailure) {
        this.probePromise = null;
      }
    }

    this.setMode('local-browser');
    this.logger.info(
      'backend',
      transientFailure
        ? 'Backend health check timed out or returned transient error; will retry on next auth action'
        : 'Remote Neon backend not configured; using browser-local encrypted storage'
    );
    return 'local-browser';
  }

  private setMode(next: StorageMode): void {
    if (this.currentMode === next) return;
    this.currentMode = next;
    this.modeListeners.forEach((fn) => fn(next));
  }

  private setAiStatus(next: AiRuntimeStatus): void {
    this.currentAiStatus = next;
    this.aiListeners.forEach((fn) => fn(next));
  }
}
