-- ============================================================================
-- Session Helper — Neon PostgreSQL Schema (100% Free Tier Compatible)
-- ============================================================================
-- Not: Uygulama ilk istekte bu tabloları otomatik olarak (idempotent) oluşturur.
-- İsterseniz Neon SQL Editor üzerinde doğrudan çalıştırabilirsiniz.

CREATE TABLE IF NOT EXISTS sh_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sh_workspaces (
  owner_id TEXT PRIMARY KEY REFERENCES sh_users(id) ON DELETE CASCADE,
  payload JSONB NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sh_workspaces_updated_at
  ON sh_workspaces (updated_at DESC);
