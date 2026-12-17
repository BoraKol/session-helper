interface Bucket {
  count: number;
  resetAtMs: number;
}

const MAX_TRACKED_KEYS = 2_000;

/**
 * Bounded O(1) in-memory fixed-window rate limiter to protect Free Tier AI quotas.
 */
export class MemoryRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly limit: number;
  private readonly windowMs: number;

  constructor(limit: number, windowMs: number) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  public check(key: string, nowMs = Date.now()): {
    allowed: boolean;
    remaining: number;
    retryAfterSec: number;
  } {
    if (this.buckets.size >= MAX_TRACKED_KEYS) {
      this.prune(nowMs);
    }

    const existing = this.buckets.get(key);
    if (!existing || existing.resetAtMs <= nowMs) {
      this.buckets.set(key, { count: 1, resetAtMs: nowMs + this.windowMs });
      return {
        allowed: true,
        remaining: Math.max(0, this.limit - 1),
        retryAfterSec: 0,
      };
    }

    if (existing.count >= this.limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000)),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, this.limit - existing.count),
      retryAfterSec: 0,
    };
  }

  private prune(nowMs: number): void {
    for (const [k, b] of this.buckets) {
      if (b.resetAtMs <= nowMs) {
        this.buckets.delete(k);
      }
    }
    while (this.buckets.size >= MAX_TRACKED_KEYS) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey === undefined) break;
      this.buckets.delete(oldestKey);
    }
  }
}

export function extractClientIp(request: Request): string {
  // Prioritize tamper-proof edge headers on Vercel before generic x-forwarded-for
  const vercelForwarded = request.headers.get('x-vercel-forwarded-for');
  if (vercelForwarded) {
    const first = vercelForwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  return 'anonymous';
}
