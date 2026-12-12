import { neon } from '@neondatabase/serverless';
import { getDatabaseUrl, isDatabaseConfigured } from './env.js';

export type SqlClient = ReturnType<typeof neon>;

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super(
      'Veritabanı bağlantısı (DATABASE_URL) yapılandırılmamış. Lütfen Vercel ayarlarına Neon PostgreSQL ekleyin.'
    );
    this.name = 'DatabaseNotConfiguredError';
  }
}

let cachedUrl = '';
let cachedClient: SqlClient | null = null;
let schemaReadyPromise: Promise<void> | null = null;

/**
 * Returns a memoized Neon HTTP serverless query client.
 * Zero idle TCP pool overhead — ideal for Vercel Serverless Functions + Neon scale-to-zero.
 */
export function getSqlClient(): SqlClient {
  if (!isDatabaseConfigured()) {
    throw new DatabaseNotConfiguredError();
  }
  const url = getDatabaseUrl();
  if (!cachedClient || cachedUrl !== url) {
    cachedUrl = url;
    cachedClient = neon(url);
    schemaReadyPromise = null;
  }
  return cachedClient;
}

/**
 * Idempotently bootstraps required tables once per serverless isolate.
 * Resets cached promise on failure so transient Neon wake-up errors recover automatically.
 */
export async function ensureDatabaseSchema(sql = getSqlClient()): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS sh_users (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL UNIQUE CHECK (email = lower(email) AND length(email) <= 254),
          display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
          password_salt TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          email_verified BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        ALTER TABLE sh_users
          ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS sh_workspaces (
          owner_id TEXT PRIMARY KEY REFERENCES sh_users(id) ON DELETE CASCADE,
          payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
          version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS sh_auth_tokens (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES sh_users(id) ON DELETE CASCADE,
          purpose TEXT NOT NULL CHECK (purpose IN ('password_reset', 'email_verify')),
          expires_at TIMESTAMPTZ NOT NULL,
          used_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS sh_reminder_dispatches (
          booking_id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL REFERENCES sh_users(id) ON DELETE CASCADE,
          channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'sms')),
          sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS sh_public_clinics (
          public_code TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL REFERENCES sh_users(id) ON DELETE CASCADE,
          clinic_id TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (owner_id, clinic_id)
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_sh_workspaces_updated_at
          ON sh_workspaces (updated_at DESC)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_sh_auth_tokens_user_purpose
          ON sh_auth_tokens (user_id, purpose)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_sh_auth_tokens_expires_at
          ON sh_auth_tokens (expires_at)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_sh_public_clinics_owner
          ON sh_public_clinics (owner_id)
      `;
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

export async function pingDatabase(): Promise<{
  ready: boolean;
  latencyMs: number;
}> {
  const start = Date.now();
  const sql = getSqlClient();
  await sql`SELECT 1 AS ok`;
  return {
    ready: true,
    latencyMs: Date.now() - start,
  };
}
