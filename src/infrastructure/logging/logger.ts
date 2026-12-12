import type { ILogger, LogEntry, LogLevel } from '@/domain/ports';

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

const MAX_BUFFER_SIZE = 200;
const PHONE_REGEX = /\b(?:\+?90|0)?5\d{9}\b/g;

function parseLogLevel(raw: unknown, fallback: LogLevel): LogLevel {
  if (
    raw === 'debug' ||
    raw === 'info' ||
    raw === 'warn' ||
    raw === 'error' ||
    raw === 'silent'
  ) {
    return raw;
  }
  return fallback;
}

function redactValue(value: unknown): unknown {
  if (typeof value === 'string') {
    if (value.startsWith('enc:v1:')) return '[REDACTED_CIPHER]';
    return value.replace(PHONE_REGEX, '[REDACTED_PHONE]');
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map(redactValue);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (/password|secret|token|phone/i.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactValue(v);
      }
    }
    return out;
  }
  return value;
}

function resolveDefaultLogLevel(): LogLevel {
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, unknown> })
      ?.env;
    const configured = metaEnv?.VITE_LOG_LEVEL;
    const isDev = Boolean(metaEnv?.DEV);
    return parseLogLevel(configured, isDev ? 'debug' : 'warn');
  } catch {
    return 'warn';
  }
}

/**
 * Bounded, PII-safe structured Singleton Logger.
 * Prevents console noise in production and guarantees O(1) bounded memory via ring buffer.
 */
export class AppLogger implements ILogger {
  private readonly buffer: LogEntry[] = [];
  private minLevel: LogLevel;
  private readonly enableConsole: boolean;

  constructor(
    initialLevel: LogLevel = resolveDefaultLogLevel(),
    enableConsole = true
  ) {
    this.minLevel = initialLevel;
    this.enableConsole = enableConsole;
  }

  public setLevel(level: LogLevel): void {
    this.minLevel = level;
  }

  public debug(scope: string, message: string, meta?: Record<string, unknown>): void {
    this.emit('debug', scope, message, meta);
  }

  public info(scope: string, message: string, meta?: Record<string, unknown>): void {
    this.emit('info', scope, message, meta);
  }

  public warn(scope: string, message: string, meta?: Record<string, unknown>): void {
    this.emit('warn', scope, message, meta);
  }

  public error(scope: string, message: string, meta?: Record<string, unknown>): void {
    this.emit('error', scope, message, meta);
  }

  public getRecentLogs(): readonly LogEntry[] {
    return [...this.buffer];
  }

  public clear(): void {
    this.buffer.length = 0;
  }

  private emit(
    level: Exclude<LogLevel, 'silent'>,
    scope: string,
    message: string,
    meta?: Record<string, unknown>
  ): void {
    if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[this.minLevel]) {
      return;
    }

    const sanitizedMeta = meta
      ? (redactValue(meta) as Record<string, unknown>)
      : undefined;

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      scope,
      message,
      meta: sanitizedMeta,
    };

    this.buffer.push(entry);
    if (this.buffer.length > MAX_BUFFER_SIZE) {
      this.buffer.shift();
    }

    if (this.enableConsole) {
      this.writeConsole(level, `[SessionHelper:${scope}]`, message, sanitizedMeta);
    }
  }

  private writeConsole(
    level: Exclude<LogLevel, 'silent'>,
    prefix: string,
    message: string,
    meta?: Record<string, unknown>
  ): void {
    if (typeof console === 'undefined') return;
    /* eslint-disable no-console */
    if (level === 'error') {
      console.error(prefix, message, meta ?? '');
    } else if (level === 'warn') {
      console.warn(prefix, message, meta ?? '');
    } else if (level === 'info') {
      console.info(prefix, message, meta ?? '');
    } else if (typeof console.debug === 'function') {
      console.debug(prefix, message, meta ?? '');
    }
    /* eslint-enable no-console */
  }
}

export const logger = new AppLogger();
