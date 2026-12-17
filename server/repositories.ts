import {
  boundWorkspacePayload,
  decryptWorkspacePii,
  encryptWorkspacePii,
  generateHexToken,
  hashPasswordScrypt,
  reconcileWorkspaceSnapshots,
  sha256HexServer,
  verifyPasswordScrypt,
} from './crypto.js';
import { ensureDatabaseSchema, getSqlClient } from './db.js';
import { getPiiDecryptionKeys, getPiiEncryptionKey } from './env.js';
import {
  buildDeterministicPublicCode,
  PUBLIC_CODE_RE,
} from './public-scheduling.js';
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
  email_verified?: boolean;
  created_at: string | Date;
}

interface WorkspaceRow {
  owner_id?: string;
  payload: WorkspacePayloadDto;
  version: number;
  updated_at: string | Date;
}

export type AuthTokenPurpose = 'password_reset' | 'email_verify';

function mapUserRow(row: UserRow): ServerUserRecord {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    passwordSalt: row.password_salt,
    passwordHash: row.password_hash,
    emailVerified: Boolean(row.email_verified),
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
    emailVerified: record.emailVerified,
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
    SELECT id, email, display_name, password_salt, password_hash, email_verified, created_at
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
    SELECT id, email, display_name, password_salt, password_hash, email_verified, created_at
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
    INSERT INTO sh_users (id, email, display_name, password_salt, password_hash, email_verified)
    VALUES (${id}, ${email}, ${displayName}, ${salt}, ${hash}, FALSE)
    RETURNING id, email, display_name, password_salt, password_hash, email_verified, created_at
  `) as UserRow[];

  return toPublicUser(mapUserRow(rows[0]));
}

const DUMMY_SCRYPT_SALT = '00000000000000000000000000000000';

export async function authenticateUserAccount(params: {
  email: string;
  password: string;
}): Promise<PublicUserDto | null> {
  const email = params.email.trim().toLowerCase();
  const user = await findUserByEmail(email);
  if (!user) {
    // Constant-time scrypt execution prevents timing-based email enumeration
    await hashPasswordScrypt(params.password, DUMMY_SCRYPT_SALT);
    return null;
  }

  const valid = await verifyPasswordScrypt(
    params.password,
    user.passwordSalt,
    user.passwordHash
  );
  if (!valid) return null;

  return toPublicUser(user);
}

/**
 * Generates a single-use cryptographically random token and persists ONLY its SHA-256 hash.
 */
export async function issueAuthToken(params: {
  userId: string;
  purpose: AuthTokenPurpose;
  ttlMinutes: number;
}): Promise<string> {
  const rawToken = generateHexToken(24);
  const tokenHash = sha256HexServer(rawToken);
  const expiresAt = new Date(
    Date.now() + params.ttlMinutes * 60 * 1000
  ).toISOString();

  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);

  // Prune expired tokens for this user + globally expired stale tokens (>7 days)
  await sql`
    DELETE FROM sh_auth_tokens
    WHERE (user_id = ${params.userId} AND purpose = ${params.purpose} AND expires_at <= NOW())
       OR expires_at <= NOW() - INTERVAL '7 days'
  `;

  await sql`
    INSERT INTO sh_auth_tokens (token_hash, user_id, purpose, expires_at)
    VALUES (${tokenHash}, ${params.userId}, ${params.purpose}, ${expiresAt}::timestamptz)
  `;

  return rawToken;
}

export type VerifyEmailTokenResult =
  | { status: 'verified'; user: PublicUserDto | null }
  | { status: 'already_verified'; user: PublicUserDto | null }
  | { status: 'invalid' };

/**
 * Verifies an email token safely and idempotently:
 * - Succeeds for any unexpired verification email sent to the user
 * - If the link was already used (double-click / email scanner prefetch), returns already_verified instead of a false error
 */
export async function verifyEmailTokenIdempotent(
  rawToken: string
): Promise<VerifyEmailTokenResult> {
  const tokenHash = sha256HexServer(rawToken.trim());
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);

  const rows = (await sql`
    SELECT user_id, used_at, expires_at
    FROM sh_auth_tokens
    WHERE token_hash = ${tokenHash}
      AND purpose = 'email_verify'
    LIMIT 1
  `) as Array<{
    user_id: string;
    used_at: string | Date | null;
    expires_at: string | Date;
  }>;

  const row = rows[0];
  if (!row) {
    return { status: 'invalid' };
  }

  const expiresMs = new Date(row.expires_at).getTime();
  if (row.used_at !== null) {
    const existing = await findUserById(row.user_id);
    if (existing?.emailVerified) {
      return { status: 'already_verified', user: toPublicUser(existing) };
    }
    return { status: 'invalid' };
  }

  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    return { status: 'invalid' };
  }

  await sql`
    UPDATE sh_auth_tokens
    SET used_at = NOW()
    WHERE token_hash = ${tokenHash}
      AND purpose = 'email_verify'
  `;

  const updated = await markUserEmailVerified(row.user_id);
  return { status: 'verified', user: updated };
}

/**
 * Atomically consumes a valid, unused, unexpired token and returns its owning userId.
 */
export async function consumeAuthToken(params: {
  rawToken: string;
  purpose: AuthTokenPurpose;
}): Promise<string | null> {
  const tokenHash = sha256HexServer(params.rawToken.trim());
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);

  const rows = (await sql`
    UPDATE sh_auth_tokens
    SET used_at = NOW()
    WHERE token_hash = ${tokenHash}
      AND purpose = ${params.purpose}
      AND used_at IS NULL
      AND expires_at > NOW()
    RETURNING user_id
  `) as Array<{ user_id: string }>;

  return rows[0]?.user_id ?? null;
}

export async function updateUserPassword(
  userId: string,
  newPassword: string
): Promise<void> {
  const salt = generateHexToken(16);
  const hash = await hashPasswordScrypt(newPassword, salt);
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);

  await sql`
    UPDATE sh_users
    SET password_salt = ${salt},
        password_hash = ${hash},
        email_verified = TRUE
    WHERE id = ${userId}
  `;

  // Immediately revoke all remaining password reset tokens for this account
  await sql`
    DELETE FROM sh_auth_tokens
    WHERE user_id = ${userId} AND purpose = 'password_reset'
  `;
}

export async function markUserEmailVerified(
  userId: string
): Promise<PublicUserDto | null> {
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);

  const rows = (await sql`
    UPDATE sh_users
    SET email_verified = TRUE
    WHERE id = ${userId}
    RETURNING id, email, display_name, password_salt, password_hash, email_verified, created_at
  `) as UserRow[];

  return rows[0] ? toPublicUser(mapUserRow(rows[0])) : null;
}

interface PublicClinicRow {
  public_code: string;
  clinic_id: string;
}

async function syncPublicClinics(
  ownerId: string,
  clinics: Array<Record<string, unknown>>
): Promise<Array<Record<string, unknown>>> {
  const sql = getSqlClient();
  const existingRows = (await sql`
    SELECT public_code, clinic_id
    FROM sh_public_clinics
    WHERE owner_id = ${ownerId}
  `) as PublicClinicRow[];

  const existingByClinicId = new Map<string, string>();
  for (const row of existingRows) {
    existingByClinicId.set(row.clinic_id, row.public_code);
  }

  const activeClinicIds = new Set<string>();
  const hydrated: Array<Record<string, unknown>> = [];

  for (const clinic of clinics) {
    const clinicId =
      typeof clinic.id === 'string' && clinic.id.trim() ? clinic.id.trim() : '';
    if (!clinicId) {
      hydrated.push(clinic);
      continue;
    }
    activeClinicIds.add(clinicId);

    let resolvedCode = existingByClinicId.get(clinicId) || '';
    if (!resolvedCode) {
      const requested =
        typeof clinic.publicCode === 'string' ? clinic.publicCode.trim() : '';
      const candidate =
        requested &&
        !requested.startsWith('demo-') &&
        PUBLIC_CODE_RE.test(requested)
          ? requested
          : buildDeterministicPublicCode(
              ownerId,
              clinicId,
              typeof clinic.businessName === 'string'
                ? clinic.businessName
                : 'klinik'
            );

      const inserted = (await sql`
        INSERT INTO sh_public_clinics (public_code, owner_id, clinic_id, updated_at)
        VALUES (${candidate}, ${ownerId}, ${clinicId}, NOW())
        ON CONFLICT DO NOTHING
        RETURNING public_code
      `) as Array<{ public_code: string }>;

      if (inserted[0]?.public_code) {
        resolvedCode = inserted[0].public_code;
      } else {
        const fallbackCode = buildDeterministicPublicCode(
          ownerId,
          `${clinicId}:${generateHexToken(3)}`,
          typeof clinic.businessName === 'string' ? clinic.businessName : 'klinik'
        );
        const retry = (await sql`
          INSERT INTO sh_public_clinics (public_code, owner_id, clinic_id, updated_at)
          VALUES (${fallbackCode}, ${ownerId}, ${clinicId}, NOW())
          ON CONFLICT (owner_id, clinic_id) DO UPDATE SET updated_at = NOW()
          RETURNING public_code
        `) as Array<{ public_code: string }>;
        resolvedCode = retry[0]?.public_code || candidate;
      }
      existingByClinicId.set(clinicId, resolvedCode);
    }

    hydrated.push({
      ...clinic,
      publicCode: resolvedCode,
    });
  }

  // Unpublish clinics deleted by the owner
  for (const [staleClinicId] of existingByClinicId) {
    if (!activeClinicIds.has(staleClinicId)) {
      await sql`
        DELETE FROM sh_public_clinics
        WHERE owner_id = ${ownerId} AND clinic_id = ${staleClinicId}
      `;
    }
  }

  return hydrated;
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

  const decrypted = decryptWorkspacePii(rows[0].payload, getPiiDecryptionKeys());
  const hydratedClinics = await syncPublicClinics(
    ownerId,
    Array.isArray(decrypted.clinics) ? decrypted.clinics : []
  );

  return {
    snapshot: { ...decrypted, clinics: hydratedClinics, ownerId },
    version: rows[0].version,
  };
}

export interface SaveWorkspaceOptions {
  baseVersion?: number;
  knownBookingIds?: string[];
  knownSessionIds?: string[];
  knownReminderIds?: string[];
}

export async function saveUserWorkspace(
  ownerId: string,
  snapshot: WorkspacePayloadDto,
  options: SaveWorkspaceOptions = {}
): Promise<{
  version: number;
  updatedAt: string;
  publicCodes: Record<string, string>;
  merged: boolean;
  snapshot?: WorkspacePayloadDto;
}> {
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);

  const bounded = boundWorkspacePayload(snapshot, ownerId);
  const hydratedClinics = await syncPublicClinics(ownerId, bounded.clinics);
  const publicCodes: Record<string, string> = {};
  for (const c of hydratedClinics) {
    if (typeof c.id === 'string' && typeof c.publicCode === 'string') {
      publicCodes[c.id] = c.publicCode;
    }
  }

  const clientWithCodes: WorkspacePayloadDto = {
    ...bounded,
    clinics: hydratedClinics,
  };
  const knownBookings = options.knownBookingIds
    ? new Set(options.knownBookingIds)
    : undefined;
  const knownSessions = options.knownSessionIds
    ? new Set(options.knownSessionIds)
    : undefined;
  const knownReminders = options.knownReminderIds
    ? new Set(options.knownReminderIds)
    : undefined;

  // Fast path & optimistic-lock conflict reconciliation loop (prevents multi-IP lost updates)
  let expectedVersion =
    typeof options.baseVersion === 'number' &&
    Number.isInteger(options.baseVersion) &&
    options.baseVersion >= 1
      ? options.baseVersion
      : null;
  let workingPayload = clientWithCodes;
  let merged = false;

  for (let attempt = 0; attempt < 4; attempt++) {
    const encrypted = encryptWorkspacePii(workingPayload, getPiiEncryptionKey());
    const serialized = JSON.stringify(encrypted);

    if (expectedVersion !== null) {
      const updated = (await sql`
        UPDATE sh_workspaces
        SET payload = ${serialized}::jsonb,
            version = version + 1,
            updated_at = NOW()
        WHERE owner_id = ${ownerId}
          AND version = ${expectedVersion}
        RETURNING version, updated_at
      `) as Array<{ version: number; updated_at: string | Date }>;

      if (updated[0]) {
        return {
          version: updated[0].version,
          updatedAt:
            updated[0].updated_at instanceof Date
              ? updated[0].updated_at.toISOString()
              : String(updated[0].updated_at),
          publicCodes,
          merged,
          ...(merged ? { snapshot: workingPayload } : {}),
        };
      }
    } else {
      // First save or legacy client without baseVersion: try inserting only if row doesn't exist
      const inserted = (await sql`
        INSERT INTO sh_workspaces (owner_id, payload, version, updated_at)
        VALUES (${ownerId}, ${serialized}::jsonb, 1, NOW())
        ON CONFLICT (owner_id) DO NOTHING
        RETURNING version, updated_at
      `) as Array<{ version: number; updated_at: string | Date }>;

      if (inserted[0]) {
        return {
          version: inserted[0].version,
          updatedAt:
            inserted[0].updated_at instanceof Date
              ? inserted[0].updated_at.toISOString()
              : String(inserted[0].updated_at),
          publicCodes,
          merged: false,
        };
      }
    }

    // Row exists with a different version: load latest committed state & reconcile unseen concurrent records
    const currentRows = (await sql`
      SELECT payload, version
      FROM sh_workspaces
      WHERE owner_id = ${ownerId}
      LIMIT 1
    `) as Array<{ payload: WorkspacePayloadDto; version: number }>;

    const current = currentRows[0];
    if (!current || !current.payload) {
      // Row was deleted concurrently; re-insert cleanly on next iteration
      expectedVersion = null;
      continue;
    }

    const decryptedServer = decryptWorkspacePii(
      current.payload,
      getPiiDecryptionKeys()
    );
    const reconciled = reconcileWorkspaceSnapshots({
      clientSnapshot: clientWithCodes,
      serverSnapshot: decryptedServer,
      knownBookingIds: knownBookings,
      knownSessionIds: knownSessions,
      knownReminderIds: knownReminders,
    });
    workingPayload = reconciled.snapshot;
    if (reconciled.mergedExternalCount > 0) {
      merged = true;
    }
    expectedVersion = current.version;

    if (attempt < 3) {
      await new Promise((resolve) =>
        setTimeout(resolve, 20 * (attempt + 1) + Math.floor(Math.random() * 25))
      );
    }
  }

  // Final fallback upsert after retries so user action never fails silently
  const finalEncrypted = encryptWorkspacePii(workingPayload, getPiiEncryptionKey());
  const finalSerialized = JSON.stringify(finalEncrypted);
  const rows = (await sql`
    INSERT INTO sh_workspaces (owner_id, payload, version, updated_at)
    VALUES (${ownerId}, ${finalSerialized}::jsonb, 1, NOW())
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
    publicCodes,
    merged,
    ...(merged ? { snapshot: workingPayload } : {}),
  };
}

export async function deleteUserWorkspace(ownerId: string): Promise<void> {
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);
  await sql`DELETE FROM sh_reminder_dispatches WHERE owner_id = ${ownerId}`;
  await sql`DELETE FROM sh_public_clinics WHERE owner_id = ${ownerId}`;
  await sql`DELETE FROM sh_workspaces WHERE owner_id = ${ownerId}`;
}

export async function findWorkspaceByPublicCode(publicCode: string): Promise<{
  ownerId: string;
  clinicId: string;
  publicCode: string;
  version: number;
  snapshot: WorkspacePayloadDto;
} | null> {
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);

  const rows = (await sql`
    SELECT p.owner_id, p.clinic_id, p.public_code, w.payload, w.version
    FROM sh_public_clinics p
    INNER JOIN sh_workspaces w ON w.owner_id = p.owner_id
    WHERE p.public_code = ${publicCode}
    LIMIT 1
  `) as Array<{
    owner_id: string;
    clinic_id: string;
    public_code: string;
    payload: WorkspacePayloadDto;
    version: number;
  }>;

  const row = rows[0];
  if (!row || !row.payload) return null;

  return {
    ownerId: row.owner_id,
    clinicId: row.clinic_id,
    publicCode: row.public_code,
    version: row.version,
    snapshot: decryptWorkspacePii(row.payload, getPiiDecryptionKeys()),
  };
}

export async function saveWorkspaceWithOptimisticLock(
  ownerId: string,
  expectedVersion: number,
  snapshot: WorkspacePayloadDto
): Promise<boolean> {
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);

  const bounded = boundWorkspacePayload(snapshot, ownerId);
  const encrypted = encryptWorkspacePii(bounded, getPiiEncryptionKey());
  const serialized = JSON.stringify(encrypted);

  const rows = (await sql`
    UPDATE sh_workspaces
    SET payload = ${serialized}::jsonb,
        version = version + 1,
        updated_at = NOW()
    WHERE owner_id = ${ownerId}
      AND version = ${expectedVersion}
    RETURNING version
  `) as Array<{ version: number }>;

  return rows.length > 0;
}

export async function listWorkspacesForReminderCron(
  limit = 100
): Promise<Array<{ ownerId: string; snapshot: WorkspacePayloadDto }>> {
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);

  const rows = (await sql`
    SELECT owner_id, payload, version, updated_at
    FROM sh_workspaces
    ORDER BY updated_at DESC
    LIMIT ${limit}
  `) as WorkspaceRow[];

  const keys = getPiiDecryptionKeys();
  const out: Array<{ ownerId: string; snapshot: WorkspacePayloadDto }> = [];
  for (const row of rows) {
    if (!row.owner_id || !row.payload) continue;
    out.push({
      ownerId: row.owner_id,
      snapshot: decryptWorkspacePii(row.payload, keys),
    });
  }
  return out;
}

export async function claimReminderDispatch(
  bookingId: string,
  ownerId: string,
  channel: 'email'
): Promise<boolean> {
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);

  const rows = (await sql`
    INSERT INTO sh_reminder_dispatches (booking_id, owner_id, channel)
    VALUES (${bookingId}, ${ownerId}, ${channel})
    ON CONFLICT (booking_id) DO NOTHING
    RETURNING booking_id
  `) as Array<{ booking_id: string }>;

  return rows.length > 0;
}

export async function releaseReminderDispatch(bookingId: string): Promise<void> {
  const sql = getSqlClient();
  await ensureDatabaseSchema(sql);
  await sql`DELETE FROM sh_reminder_dispatches WHERE booking_id = ${bookingId}`;
}

export class DuplicateEmailError extends Error {
  constructor() {
    super(
      'Bu e-posta adresiyle kayıtlı bir hesap zaten var. Giriş yapmayı deneyin.'
    );
    this.name = 'DuplicateEmailError';
  }
}
