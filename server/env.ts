import { createHash, createHmac } from 'node:crypto';

let warnedDerivedSessionSecret = false;

/**
 * Resolves the Neon PostgreSQL connection string from standard Vercel/Neon env vars.
 */
export function getDatabaseUrl(): string {
  return (
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.NEON_DATABASE_URL?.trim() ||
    ''
  );
}

export function isDatabaseConfigured(): boolean {
  const url = getDatabaseUrl();
  return url.startsWith('postgres://') || url.startsWith('postgresql://');
}

export function isProductionRuntime(): boolean {
  return (
    process.env.VERCEL === '1' ||
    process.env.NODE_ENV === 'production'
  );
}

export function getGeminiApiKey(): string {
  return process.env.GEMINI_API_KEY?.trim() || '';
}

export function isGeminiConfigured(): boolean {
  return getGeminiApiKey().length >= 10;
}

export function getGeminiModelPoolOverride(): string[] | null {
  const raw = process.env.GEMINI_MODEL_POOL?.trim();
  if (!raw) return null;
  const parsed = raw
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  return parsed.length > 0 ? parsed : null;
}

/**
 * Resolves HMAC secret for signed HttpOnly session cookies.
 * Falls back deterministically from DATABASE_URL if unset so 1-click Vercel Neon installs work immediately.
 */
export function getSessionSecret(): string {
  const explicit = process.env.SESSION_SECRET?.trim();
  if (explicit && explicit.length >= 16) {
    return explicit;
  }

  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    if (!warnedDerivedSessionSecret) {
      warnedDerivedSessionSecret = true;
      console.warn(
        '[SessionHelper:env] SESSION_SECRET not set; deriving deterministic secret from DATABASE_URL. Set SESSION_SECRET in Vercel Project Settings for best security.'
      );
    }
    return createHmac('sha256', 'session-helper-session-secret-v1')
      .update(dbUrl)
      .digest('hex');
  }

  return 'session-helper-local-dev-ephemeral-secret';
}

/**
 * Resolves 32-byte AES-256-GCM key for encrypting PII fields inside Neon JSONB storage.
 */
export function getPiiEncryptionKey(): Buffer {
  const raw =
    process.env.DATA_ENCRYPTION_KEY?.trim() ||
    `derived:${getSessionSecret()}:pii-v1`;
  return createHash('sha256').update(raw, 'utf8').digest();
}
