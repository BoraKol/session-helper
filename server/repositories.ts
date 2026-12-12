import {
  boundWorkspacePayload,
  decryptWorkspacePii,
  encryptWorkspacePii,
  generateHexToken,
  hashPasswordScrypt,
  verifyPasswordScrypt,
} from './crypto.js';
import { ensureDatabaseSchema, getSqlClient } from './db.js';
import { getPiiEncryptionKey } from './env.js';
import type {
  PublicUserDto,
  ServerUserRecord,
  WorkspacePayloadDto,
} from './types.js';

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  password_salt: string;
  password_hash: string;
  created_at: string | Date;
}

interface WorkspaceRow {
  payload: WorkspacePayloadDto;
  version: number;
  updated_at: string | Date;
}

function mapUserRow(row: UserRow): ServerUserRecord {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    passwordSalt: row.password_salt,
    passwordHash: row.password_hash,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
  };
}

export function toPublicUser(record: ServerUserRecord): PublicUserDto {
  return {
    id: record.id,
    email: record.email,
    displayName: record.displayName,
    isDemo: false,
    createdAt: record.createdAt,
  };
}

export async function findUserByEmail(
  email: string
): Promise<ServerUserRecord | null> {
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);
  const rows = (await sql`
    SELECT id, email, display_name, password_salt, password_hash, created_at
    FROM sh_users
    WHERE email = ${email}
    LIMIT 1
  `) as UserRow[];
  return rows[0] ? mapUserRow(rows[0]) : null;
}

export async function findUserById(
  id: string
): Promise<ServerUserRecord | null> {
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);
  const rows = (await sql`
    SELECT id, email, display_name, password_salt, password_hash, created_at
    FROM sh_users
    WHERE id = ${id}
    LIMIT 1
  `) as UserRow[];
  return rows[0] ? mapUserRow(rows[0]) : null;
}

export async function registerUserAccount(params: {
  email: string;
  password: string;
  displayName: string;
}): Promise<PublicUserDto> {
  const email = params.email.trim().toLowerCase();
  const displayName = params.displayName.trim();

  const existing = await findUserByEmail(email);
  if (existing) {
    throw new DuplicateEmailError();
  }

  const id = `usr_${generateHexToken(12)}`;
  const salt = generateHexToken(16);
  const hash = await hashPasswordScrypt(params.password, salt);

  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);

  const rows = (await sql`
    INSERT INTO sh_users (id, email, display_name, password_salt, password_hash)
    VALUES (${id}, ${email}, ${displayName}, ${salt}, ${hash})
    RETURNING id, email, display_name, password_salt, password_hash, created_at
  `) as UserRow[];

  return toPublicUser(mapUserRow(rows[0]));
}

export async function authenticateUserAccount(params: {
  email: string;
  password: string;
}): Promise<PublicUserDto | null> {
  const email = params.email.trim().toLowerCase();
  const user = await findUserByEmail(email);
  if (!user) return null;

  const valid = await verifyPasswordScrypt(
    params.password,
    user.passwordSalt,
    user.passwordHash
  );
  if (!valid) return null;

  return toPublicUser(user);
}

export async function loadUserWorkspace(
  ownerId: string
): Promise<{ snapshot: WorkspacePayloadDto; version: number } | null> {
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);

  const rows = (await sql`
    SELECT payload, version, updated_at
    FROM sh_workspaces
    WHERE owner_id = ${ownerId}
    LIMIT 1
  `) as WorkspaceRow[];

  if (!rows[0] || !rows[0].payload) return null;

  const decrypted = decryptWorkspacePii(rows[0].payload, getPiiEncryptionKey());
  return {
    snapshot: { ...decrypted, ownerId },
    version: rows[0].version,
  };
}

export async function saveUserWorkspace(
  ownerId: string,
  snapshot: WorkspacePayloadDto
): Promise<{ version: number; updatedAt: string }> {
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);

  const bounded = boundWorkspacePayload(snapshot, ownerId);
  const encrypted = encryptWorkspacePii(bounded, getPiiEncryptionKey());
  const serialized = JSON.stringify(encrypted);

  const rows = (await sql`
    INSERT INTO sh_workspaces (owner_id, payload, version, updated_at)
    VALUES (${ownerId}, ${serialized}::jsonb, 1, NOW())
    ON CONFLICT (owner_id) DO UPDATE
      SET payload = EXCLUDED.payload,
          version = sh_workspaces.version + 1,
          updated_at = NOW()
    RETURNING version, updated_at
  `) as Array<{ version: number; updated_at: string | Date }>;

  const row = rows[0];
  return {
    version: row?.version ?? 1,
    updatedAt:
      row?.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : String(row?.updated_at ?? new Date().toISOString()),
  };
}

export async function deleteUserWorkspace(ownerId: string): Promise<void> {
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);
  await sql`DELETE FROM sh_workspaces WHERE owner_id = ${ownerId}`;
}

export class DuplicateEmailError extends Error {
  constructor() {
    super(
      'Bu e-posta adresiyle kayıtlı bir hesap zaten var. Giriş yapmayı deneyin.'
    );
    this.name = 'DuplicateEmailError';
  }
}
