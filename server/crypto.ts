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

export function decryptPiiServer(ciphertext: string, key: Buffer): string {
  if (!ciphertext) return '';
  if (!isServerEncryptedPii(ciphertext)) return ciphertext;

  const rest = ciphertext.slice(PII_PREFIX.length);
  const [ivHex, tagHex, dataHex] = rest.split(':');
  if (!ivHex || !tagHex || !dataHex) return 'Şifreli Kayıt';

  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return 'Şifreli Kayıt';
  }
}

/**
 * Bounds collections to protect serverless memory and Neon Free Tier storage limits.
 */
export function boundWorkspacePayload(
  input: WorkspacePayloadDto,
  ownerId: string
): WorkspacePayloadDto {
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
    clinics: Array.isArray(input.clinics)
      ? input.clinics.slice(0, MAX_CLINICS)
      : [],
    sessions: Array.isArray(input.sessions)
      ? input.sessions.slice(0, MAX_SESSIONS).map((s) => ({
          ...s,
          messages: Array.isArray(s.messages)
            ? s.messages.slice(-MAX_MESSAGES_PER_SESSION)
            : [],
        }))
      : [],
    bookings: Array.isArray(input.bookings)
      ? input.bookings.slice(0, MAX_BOOKINGS)
      : [],
    smsReminders: Array.isArray(input.smsReminders)
      ? input.smsReminders.slice(0, MAX_SMS_REMINDERS)
      : [],
    auditLogs: Array.isArray(input.auditLogs)
      ? input.auditLogs.slice(0, MAX_AUDIT_LOGS)
      : [],
  };
}

export function encryptWorkspacePii(
  payload: WorkspacePayloadDto,
  key: Buffer
): WorkspacePayloadDto {
  return {
    ...payload,
    sessions: payload.sessions.map((s) => ({
      ...s,
      localClientName:
        typeof s.localClientName === 'string'
          ? encryptPiiServer(s.localClientName, key)
          : s.localClientName,
    })),
    bookings: payload.bookings.map((b) => ({
      ...b,
      localClientName:
        typeof b.localClientName === 'string'
          ? encryptPiiServer(b.localClientName, key)
          : b.localClientName,
      ...(typeof b.localClientPhone === 'string' && b.localClientPhone
        ? { localClientPhone: encryptPiiServer(b.localClientPhone, key) }
        : {}),
      ...(typeof b.localClientEmail === 'string' && b.localClientEmail
        ? { localClientEmail: encryptPiiServer(b.localClientEmail, key) }
        : {}),
    })),
    smsReminders: payload.smsReminders.map((r) => ({
      ...r,
      localClientName:
        typeof r.localClientName === 'string'
          ? encryptPiiServer(r.localClientName, key)
          : r.localClientName,
    })),
  };
}

export function decryptWorkspacePii(
  payload: WorkspacePayloadDto,
  key: Buffer
): WorkspacePayloadDto {
  return {
    ...payload,
    sessions: (payload.sessions ?? []).map((s) => ({
      ...s,
      localClientName:
        typeof s.localClientName === 'string'
          ? decryptPiiServer(s.localClientName, key)
          : s.localClientName,
    })),
    bookings: (payload.bookings ?? []).map((b) => ({
      ...b,
      localClientName:
        typeof b.localClientName === 'string'
          ? decryptPiiServer(b.localClientName, key)
          : b.localClientName,
      ...(typeof b.localClientPhone === 'string' && b.localClientPhone
        ? { localClientPhone: decryptPiiServer(b.localClientPhone, key) }
        : {}),
      ...(typeof b.localClientEmail === 'string' && b.localClientEmail
        ? { localClientEmail: decryptPiiServer(b.localClientEmail, key) }
        : {}),
    })),
    smsReminders: (payload.smsReminders ?? []).map((r) => ({
      ...r,
      localClientName:
        typeof r.localClientName === 'string'
          ? decryptPiiServer(r.localClientName, key)
          : r.localClientName,
    })),
  };
}
