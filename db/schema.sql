
-- ============================================================================
-- Session Helper — Neon PostgreSQL Schema (100% Free Tier Compatible)
-- ============================================================================
-- Güvenlik Mimarisi:
-- - Tüm sorgular parametreli Neon SQL şablonları ile çalışır (SQL Injection koruması).
-- - sh_users: parolalar kullanıcı başına 16 bayt salt + 64 bayt scrypt ile saklanır.
-- - sh_workspaces.payload: tüm danışan PII alanları (ad, telefon, e-posta, sohbet
--   mesajları, sesli not dökümleri, ön görüşme yanıtları, SMS metinleri) sunucuda
--   AES-256-GCM (enc:s1:) ile şifrelenerek saklanır.
-- - sh_auth_tokens: yalnızca SHA-256 özeti (token_hash) tutulur; tek kullanımlıktır.
-- - Tüm alt tablolar ON DELETE CASCADE ile kullanıcı silindiğinde otomatik temizlenir.
-- Not: Uygulama ilk istekte bu tabloları otomatik olarak (idempotent) oluşturur.

CREATE TABLE IF NOT EXISTS sh_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE CHECK (email = lower(email) AND length(email) <= 254),
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE sh_users
  ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS sh_workspaces (
  owner_id TEXT PRIMARY KEY REFERENCES sh_users(id) ON DELETE CASCADE,
  payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sh_auth_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES sh_users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('password_reset', 'email_verify')),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sh_reminder_dispatches (
  booking_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES sh_users(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'sms')),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sh_public_clinics (
  public_code TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES sh_users(id) ON DELETE CASCADE,
  clinic_id TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, clinic_id)
);

CREATE INDEX IF NOT EXISTS idx_sh_workspaces_updated_at
  ON sh_workspaces (updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_sh_auth_tokens_user_purpose
  ON sh_auth_tokens (user_id, purpose);

CREATE INDEX IF NOT EXISTS idx_sh_auth_tokens_expires_at
  ON sh_auth_tokens (expires_at);

CREATE INDEX IF NOT EXISTS idx_sh_public_clinics_owner
  ON sh_public_clinics (owner_id);
