import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';
import type { SessionTokenPayload, WorkspacePayloadDto } from './types.js';

const SCRYPT_KEY_LEN = 64;
const PII_PREFIX = 'enc:s1:';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

const MAX_CLINICS = 25;
const MAX_SESSIONS = 30;
const MAX_MESSAGES_PER_SESSION = 100;
const MAX_BOOKINGS = 100;
const MAX_SMS_REMINDERS = 100;
const MAX_AUDIT_LOGS = 60;
const MAX_SANITIZE_DEPTH = 12;
const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export function generateHexToken(byteLength = 16): string {
  return randomBytes(byteLength).toString('hex');
}

export function sha256HexServer(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

/**
 * Memory-hard OWASP-recommended password hashing via Node native scrypt.
 */
export function hashPasswordScrypt(
  password: string,
  saltHex: string
): Promise<string> {
  return new Promise((resolve, reject) => {
    scrypt(password, saltHex, SCRYPT_KEY_LEN, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(derivedKey.toString('hex'));
    });
  });
}

export async function verifyPasswordScrypt(
  password: string,
  saltHex: string,
  expectedHashHex: string
): Promise<boolean> {
  const actualHex = await hashPasswordScrypt(password, saltHex);
  const actualBuf = Buffer.from(actualHex, 'hex');
  const expectedBuf = Buffer.from(expectedHashHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

function toBase64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(input: string): string {
  const padded = input
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(input.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64').toString('utf8');
}

/**
 * Signs a compact stateless HMAC-SHA256 session token (zero external JWT dependency).
 */
export function signSessionToken(
  claims: { sub: string; email: string; name: string },
  secret: string,
  nowSec = Math.floor(Date.now() / 1000)
): string {
  const payload: SessionTokenPayload = {
    sub: claims.sub,
    email: claims.email,
    name: claims.name,
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signature = toBase64Url(
    createHmac('sha256', secret).update(encodedPayload).digest()
  );
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(
  token: string,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000)
): SessionTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, receivedSig] = parts;
  if (!encodedPayload || !receivedSig) return null;

  const expectedSig = toBase64Url(
    createHmac('sha256', secret).update(encodedPayload).digest()
  );
  const a = Buffer.from(receivedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encodedPayload)) as SessionTokenPayload;
    if (
      !parsed ||
      typeof parsed.sub !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp <= nowSec) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isServerEncryptedPii(value: string): boolean {
  return value.startsWith(PII_PREFIX);
}

/**
 * Server-side AES-256-GCM authenticated encryption for client PII at rest in PostgreSQL.
 */
export function encryptPiiServer(plaintext: string, key: Buffer): string {
  if (!plaintext) return '';
  if (isServerEncryptedPii(plaintext)) return plaintext;

  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${PII_PREFIX}${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptPiiServer(
  ciphertext: string,
  keyOrKeys: Buffer | ReadonlyArray<Buffer>
): string {
  if (!ciphertext) return '';
  if (!isServerEncryptedPii(ciphertext)) return ciphertext;

  const rest = ciphertext.slice(PII_PREFIX.length);
  const [ivHex, tagHex, dataHex] = rest.split(':');
  if (!ivHex || !tagHex || !dataHex) return 'Şifreli Kayıt';

  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');
  const data = Buffer.from(dataHex, 'hex');
  const keys = Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys];

  for (const key of keys) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
      return decrypted.toString('utf8');
    } catch {
      // Try next rotation key if configured
    }
  }

  return 'Şifreli Kayıt';
}

function stripDangerousKeys<T>(value: T, depth = 0): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (depth >= MAX_SANITIZE_DEPTH) {
    return (Array.isArray(value) ? [] : {}) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripDangerousKeys(item, depth + 1)) as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_OBJECT_KEYS.has(k)) continue;
    clean[k] = stripDangerousKeys(v, depth + 1);
  }
  return clean as T;
}

function transformStringMap(
  record: unknown,
  transform: (value: string) => string
): Record<string, string> | undefined {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return undefined;
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(record as Record<string, unknown>)) {
    if (FORBIDDEN_OBJECT_KEYS.has(k)) continue;
    if (typeof v === 'string') {
      out[k] = v ? transform(v) : v;
    }
  }
  return out;
}

function transformSessionMessages(
  messages: unknown,
  transform: (value: string) => string
): Array<Record<string, unknown>> {
  if (!Array.isArray(messages)) return [];
  return messages.map((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {};
    }
    const msg = raw as Record<string, unknown> & {
      text?: unknown;
      voiceNote?: unknown;
    };
    const next: Record<string, unknown> = { ...msg };
    if (typeof msg.text === 'string' && msg.text) {
      next.text = transform(msg.text);
    }
    if (
      msg.voiceNote &&
      typeof msg.voiceNote === 'object' &&
      !Array.isArray(msg.voiceNote)
    ) {
      const vn = msg.voiceNote as Record<string, unknown> & {
        transcript?: unknown;
      };
      next.voiceNote = {
        ...vn,
        ...(typeof vn.transcript === 'string' && vn.transcript
          ? { transcript: transform(vn.transcript) }
          : {}),
      };
    }
    return next;
  });
}

/**
 * Bounds collections & strips prototype-pollution keys to protect serverless memory,
 * PostgreSQL JSONB integrity, and Neon Free Tier storage limits.
 */
export function boundWorkspacePayload(
  input: WorkspacePayloadDto,
  ownerId: string
): WorkspacePayloadDto {
  const safeClinics = Array.isArray(input.clinics)
    ? input.clinics.slice(0, MAX_CLINICS).map((c) => stripDangerousKeys(c))
    : [];
  const safeSessions = Array.isArray(input.sessions)
    ? input.sessions.slice(0, MAX_SESSIONS).map((s) => {
        const clean = stripDangerousKeys(s);
        return {
          ...clean,
          messages: Array.isArray(clean.messages)
            ? clean.messages.slice(-MAX_MESSAGES_PER_SESSION)
            : [],
        };
      })
    : [];
  const safeBookings = Array.isArray(input.bookings)
    ? input.bookings.slice(0, MAX_BOOKINGS).map((b) => stripDangerousKeys(b))
    : [];
  const safeReminders = Array.isArray(input.smsReminders)
    ? input.smsReminders
        .slice(0, MAX_SMS_REMINDERS)
        .map((r) => stripDangerousKeys(r))
    : [];
  const safeLogs = Array.isArray(input.auditLogs)
    ? input.auditLogs.slice(0, MAX_AUDIT_LOGS).map((l) => stripDangerousKeys(l))
    : [];

  return {
    version: typeof input.version === 'number' ? input.version : 2,
    ownerId,
    updatedAt:
      typeof input.updatedAt === 'string' && input.updatedAt
        ? input.updatedAt
        : new Date().toISOString(),
    pointers: {
      activeClinicId: String(input.pointers?.activeClinicId ?? ''),
      activeSessionId: String(input.pointers?.activeSessionId ?? ''),
    },
    clinics: safeClinics,
    sessions: safeSessions,
    bookings: safeBookings,
    smsReminders: safeReminders,
    auditLogs: safeLogs,
  };
}

export function encryptWorkspacePii(
  payload: WorkspacePayloadDto,
  key: Buffer
): WorkspacePayloadDto {
  const enc = (val: string) => encryptPiiServer(val, key);

  return {
    ...payload,
    sessions: (payload.sessions ?? []).map((s) => {
      const intakeAnswers = transformStringMap(s.intakeAnswers, enc);
      return {
        ...s,
        localClientName:
          typeof s.localClientName === 'string'
            ? enc(s.localClientName)
            : s.localClientName,
        ...(intakeAnswers ? { intakeAnswers } : {}),
        ...(Array.isArray(s.messages)
          ? { messages: transformSessionMessages(s.messages, enc) }
          : {}),
      };
    }),
    bookings: (payload.bookings ?? []).map((b) => {
      const intakeAnswers = transformStringMap(b.intakeAnswers, enc);
      return {
        ...b,
        localClientName:
          typeof b.localClientName === 'string'
            ? enc(b.localClientName)
            : b.localClientName,
        ...(typeof b.localClientPhone === 'string' && b.localClientPhone
          ? { localClientPhone: enc(b.localClientPhone) }
          : {}),
        ...(typeof b.localClientEmail === 'string' && b.localClientEmail
          ? { localClientEmail: enc(b.localClientEmail) }
          : {}),
        ...(intakeAnswers ? { intakeAnswers } : {}),
      };
    }),
    smsReminders: (payload.smsReminders ?? []).map((r) => ({
      ...r,
      localClientName:
        typeof r.localClientName === 'string'
          ? enc(r.localClientName)
          : r.localClientName,
      ...(typeof r.messageBody === 'string' && r.messageBody
        ? { messageBody: enc(r.messageBody) }
        : {}),
    })),
  };
}

export function decryptWorkspacePii(
  payload: WorkspacePayloadDto,
  keyOrKeys: Buffer | ReadonlyArray<Buffer>
): WorkspacePayloadDto {
  const dec = (val: string) => decryptPiiServer(val, keyOrKeys);

  return {
    ...payload,
    sessions: (payload.sessions ?? []).map((s) => {
      const intakeAnswers = transformStringMap(s.intakeAnswers, dec);
      return {
        ...s,
        localClientName:
          typeof s.localClientName === 'string'
            ? dec(s.localClientName)
            : s.localClientName,
        ...(intakeAnswers ? { intakeAnswers } : {}),
        ...(Array.isArray(s.messages)
          ? { messages: transformSessionMessages(s.messages, dec) }
          : {}),
      };
    }),
    bookings: (payload.bookings ?? []).map((b) => {
      const intakeAnswers = transformStringMap(b.intakeAnswers, dec);
      return {
        ...b,
        localClientName:
          typeof b.localClientName === 'string'
            ? dec(b.localClientName)
            : b.localClientName,
        ...(typeof b.localClientPhone === 'string' && b.localClientPhone
          ? { localClientPhone: dec(b.localClientPhone) }
          : {}),
        ...(typeof b.localClientEmail === 'string' && b.localClientEmail
          ? { localClientEmail: dec(b.localClientEmail) }
          : {}),
        ...(intakeAnswers ? { intakeAnswers } : {}),
      };
    }),
    smsReminders: (payload.smsReminders ?? []).map((r) => ({
      ...r,
      localClientName:
        typeof r.localClientName === 'string'
          ? dec(r.localClientName)
          : r.localClientName,
      ...(typeof r.messageBody === 'string' && r.messageBody
        ? { messageBody: dec(r.messageBody) }
        : {}),
    })),
  };
}

function getRecordId(item: Record<string, unknown>, key = 'id'): string {
  const val = item[key];
  return typeof val === 'string' && val.trim() ? val.trim() : '';
}

/**
 * Conflict-free server-side reconciliation for concurrent multi-IP / multi-device writes.
 * Preserves bookings, sessions, reminders, and audit logs committed by another machine
 * (e.g. a 24/7 public client booking via /api/public or a second clinic device) that the
 * stale client had never seen, while still honoring explicit edits/deletions of known records.
 */
export function reconcileWorkspaceSnapshots(params: {
  clientSnapshot: WorkspacePayloadDto;
  serverSnapshot: WorkspacePayloadDto;
  knownBookingIds?: ReadonlySet<string>;
  knownSessionIds?: ReadonlySet<string>;
  knownReminderIds?: ReadonlySet<string>;
}): { snapshot: WorkspacePayloadDto; mergedExternalCount: number } {
  const {
    clientSnapshot,
    serverSnapshot,
    knownBookingIds,
    knownSessionIds,
    knownReminderIds,
  } = params;

  const activeClinicIds = new Set(
    (clientSnapshot.clinics ?? [])
      .map((c) => getRecordId(c, 'id'))
      .filter(Boolean)
  );
  const clinicStillExists = (item: Record<string, unknown>): boolean => {
    const cid = getRecordId(item, 'clinicId');
    return !cid || activeClinicIds.size === 0 || activeClinicIds.has(cid);
  };

  let mergedExternalCount = 0;

  // 1. Merge unseen bookings from server (e.g., concurrent 7/24 public bookings)
  const clientBookingIds = new Set(
    (clientSnapshot.bookings ?? []).map((b) => getRecordId(b, 'id')).filter(Boolean)
  );
  const unseenServerBookings = (serverSnapshot.bookings ?? []).filter((b) => {
    const id = getRecordId(b, 'id');
    if (!id || clientBookingIds.has(id)) return false;
    if (knownBookingIds && knownBookingIds.has(id)) return false;
    return clinicStillExists(b);
  });
  mergedExternalCount += unseenServerBookings.length;

  // 2. Merge unseen non-demo sessions from server
  const clientSessionIds = new Set(
    (clientSnapshot.sessions ?? [])
      .map((s) => getRecordId(s, 'sessionId'))
      .filter(Boolean)
  );
  const unseenServerSessions = (serverSnapshot.sessions ?? []).filter((s) => {
    const sid = getRecordId(s, 'sessionId');
    if (!sid || sid === 'demo-session-1' || clientSessionIds.has(sid)) return false;
    if (knownSessionIds && knownSessionIds.has(sid)) return false;
    return clinicStillExists(s);
  });
  mergedExternalCount += unseenServerSessions.length;

  // 3. Merge unseen SMS reminder records from server
  const clientReminderIds = new Set(
    (clientSnapshot.smsReminders ?? []).map((r) => getRecordId(r, 'id')).filter(Boolean)
  );
  const unseenServerReminders = (serverSnapshot.smsReminders ?? []).filter((r) => {
    const rid = getRecordId(r, 'id');
    if (!rid || clientReminderIds.has(rid)) return false;
    if (knownReminderIds && knownReminderIds.has(rid)) return false;
    return clinicStillExists(r);
  });
  mergedExternalCount += unseenServerReminders.length;

  // 4. Union audit logs deduplicated by id, newest first
  const seenAuditIds = new Set<string>();
  const mergedAuditLogs: Array<Record<string, unknown>> = [];
  for (const entry of [
    ...(clientSnapshot.auditLogs ?? []),
    ...(serverSnapshot.auditLogs ?? []),
  ]) {
    const aid = getRecordId(entry, 'id');
    if (aid && seenAuditIds.has(aid)) continue;
    if (aid) seenAuditIds.add(aid);
    mergedAuditLogs.push(entry);
  }
  mergedAuditLogs.sort((a, b) =>
    String(b.timestamp ?? '').localeCompare(String(a.timestamp ?? ''))
  );

  // Preserve server-assigned publicCodes on clinics if client payload lacked them
  const serverPublicCodes = new Map<string, string>();
  for (const sc of serverSnapshot.clinics ?? []) {
    const cid = getRecordId(sc, 'id');
    const code = typeof sc.publicCode === 'string' ? sc.publicCode.trim() : '';
    if (cid && code) serverPublicCodes.set(cid, code);
  }
  const mergedClinics = (clientSnapshot.clinics ?? []).map((c) => {
    const cid = getRecordId(c, 'id');
    const hasCode = typeof c.publicCode === 'string' && c.publicCode.trim();
    if (!hasCode && cid && serverPublicCodes.has(cid)) {
      return { ...c, publicCode: serverPublicCodes.get(cid) };
    }
    return c;
  });

  const merged: WorkspacePayloadDto = {
    ...clientSnapshot,
    clinics: mergedClinics,
    bookings: [...unseenServerBookings, ...(clientSnapshot.bookings ?? [])].slice(
      0,
      MAX_BOOKINGS
    ),
    sessions: [...(clientSnapshot.sessions ?? []), ...unseenServerSessions].slice(
      0,
      MAX_SESSIONS
    ),
    smsReminders: [
      ...(clientSnapshot.smsReminders ?? []),
      ...unseenServerReminders,
    ].slice(0, MAX_SMS_REMINDERS),
    auditLogs: mergedAuditLogs.slice(0, MAX_AUDIT_LOGS),
    updatedAt: new Date().toISOString(),
  };

  return { snapshot: merged, mergedExternalCount };
}
