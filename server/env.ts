import { createHash, createHmac } from 'node:crypto';

let warnedDerivedSessionSecret = false;
let warnedDerivedPiiKey = false;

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

export function getResendApiKey(): string {
  return process.env.RESEND_API_KEY?.trim() || '';
}

export function isResendConfigured(): boolean {
  return getResendApiKey().length >= 10;
}

export function getEmailFromAddress(): string {
  return (
    process.env.EMAIL_FROM?.trim() || 'Session Helper <onboarding@resend.dev>'
  );
}

export function getCronSecret(): string {
  return process.env.CRON_SECRET?.trim() || '';
}

export interface WhatsAppCloudConfig {
  enabled: boolean;
  accessToken: string;
  phoneNumberId: string;
  verifyToken: string;
  appSecret: string;
}

export function getWhatsAppCloudConfig(): WhatsAppCloudConfig {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || '';
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '';
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim() || '';
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim() || '';
  return {
    enabled: Boolean(accessToken && phoneNumberId && verifyToken),
    accessToken,
    phoneNumberId,
    verifyToken,
    appSecret,
  };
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
  const explicit = process.env.DATA_ENCRYPTION_KEY?.trim();
  if (explicit && explicit.length >= 16) {
    return createHash('sha256').update(explicit, 'utf8').digest();
  }

  if (isProductionRuntime() && !warnedDerivedPiiKey) {
    warnedDerivedPiiKey = true;
    console.warn(
      '[SessionHelper:env] DATA_ENCRYPTION_KEY not set; deriving PII key from SESSION_SECRET. Set an independent DATA_ENCRYPTION_KEY in Vercel Project Settings for defense-in-depth.'
    );
  }

  const raw = `derived:${getSessionSecret()}:pii-v1`;
  return createHash('sha256').update(raw, 'utf8').digest();
}

/**
 * Returns ordered AES-256-GCM decryption keys (primary first, plus optional rotation key).
 * Allows zero-downtime rotation via DATA_ENCRYPTION_KEY_PREVIOUS without breaking existing rows.
 */
export function getPiiDecryptionKeys(): Buffer[] {
  const primary = getPiiEncryptionKey();
  const keys: Buffer[] = [primary];

  const previous = process.env.DATA_ENCRYPTION_KEY_PREVIOUS?.trim();
  if (previous && previous.length >= 16) {
    const prevKey = createHash('sha256').update(previous, 'utf8').digest();
    if (!prevKey.equals(primary)) {
      keys.push(prevKey);
    }
  }

  return keys;
}
