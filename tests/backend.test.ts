import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { GET as healthGet } from '../api/health.js';
import { POST as logoutPost } from '../api/auth/logout.js';
import { GET as meGet } from '../api/auth/me.js';
import {
  DELETE as workspaceDelete,
  GET as workspaceGet,
  PUT as workspacePut,
} from '../api/workspace.js';
import {
  boundWorkspacePayload,
  decryptPiiServer,
  decryptWorkspacePii,
  encryptPiiServer,
  encryptWorkspacePii,
  generateHexToken,
  hashPasswordScrypt,
  isServerEncryptedPii,
  signSessionToken,
  verifyPasswordScrypt,
  verifySessionToken,
} from '../server/crypto.js';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  isAllowedOrigin,
  parseCookie,
  SESSION_COOKIE_NAME,
} from '../server/http.js';
import type { WorkspacePayloadDto } from '../server/types.js';

test('server-crypto: scrypt password hashing & timing-safe verification', async () => {
  const salt = generateHexToken(16);
  const hash = await hashPasswordScrypt('KlinikSifre2026!', salt);
  assert.equal(hash.length, 128);
  assert.equal(
    await verifyPasswordScrypt('KlinikSifre2026!', salt, hash),
    true
  );
  assert.equal(
    await verifyPasswordScrypt('YanlisSifre2026!', salt, hash),
    false
  );
});

test('server-crypto: HMAC-SHA256 session token signing, tampering & expiry', () => {
  const secret = 'test-session-secret-with-sufficient-entropy-123456';
  const now = 1_750_000_000;
  const token = signSessionToken(
    { sub: 'usr_abc', email: 'uzman@klinik.com', name: 'Uzm. Elif' },
    secret,
    now
  );

  const verified = verifySessionToken(token, secret, now + 60);
  assert.equal(verified?.sub, 'usr_abc');
  assert.equal(verified?.email, 'uzman@klinik.com');

  // Tampered token must fail
  const tampered = `${token.slice(0, -2)}aa`;
  assert.equal(verifySessionToken(tampered, secret, now + 60), null);

  // Wrong secret must fail
  assert.equal(verifySessionToken(token, 'wrong-secret', now + 60), null);

  // Expired token (> 14 days) must fail
  assert.equal(
    verifySessionToken(token, secret, now + 60 * 60 * 24 * 15),
    null
  );
});

test('server-crypto: AES-256-GCM PII encryption at rest, bounding & tamper defense', () => {
  const key = createHash('sha256').update('test-encryption-key').digest();

  const enc1 = encryptPiiServer('Zeynep Demir', key);
  const enc2 = encryptPiiServer('Zeynep Demir', key);
  assert.equal(isServerEncryptedPii(enc1), true);
  assert.notEqual(enc1, enc2, 'Random IV must produce unique ciphertexts');
  assert.equal(enc1.includes('Zeynep'), false);
  assert.equal(decryptPiiServer(enc1, key), 'Zeynep Demir');
  assert.equal(encryptPiiServer(enc1, key), enc1, 'Must not double-encrypt');

  const tampered = `${enc1.slice(0, -2)}00`;
  assert.equal(decryptPiiServer(tampered, key), 'Şifreli Kayıt');

  const rawPayload: WorkspacePayloadDto = {
    version: 2,
    ownerId: 'spoofed-owner',
    updatedAt: '2026-12-12T10:00:00.000Z',
    pointers: { activeClinicId: 'c1', activeSessionId: 's1' },
    clinics: [{ id: 'c1' }],
    sessions: [
      {
        sessionId: 's1',
        localClientName: 'Ayşe Kaya',
        messages: Array.from({ length: 140 }, (_, i) => ({ id: i })),
      },
    ],
    bookings: [{ id: 'b1', localClientName: 'Ayşe Kaya' }],
    smsReminders: [{ id: 'r1', localClientName: 'Ayşe Kaya' }],
    auditLogs: Array.from({ length: 90 }, (_, i) => ({ id: i })),
  };

  const bounded = boundWorkspacePayload(rawPayload, 'usr_real_owner');
  assert.equal(bounded.ownerId, 'usr_real_owner');
  assert.equal(bounded.sessions[0].messages?.length, 100);
  assert.equal(bounded.auditLogs.length, 60);

  const encrypted = encryptWorkspacePii(bounded, key);
  assert.equal(isServerEncryptedPii(encrypted.sessions[0].localClientName!), true);
  assert.equal(isServerEncryptedPii(encrypted.bookings[0].localClientName!), true);
  assert.equal(isServerEncryptedPii(encrypted.smsReminders[0].localClientName!), true);

  const decrypted = decryptWorkspacePii(encrypted, key);
  assert.equal(decrypted.sessions[0].localClientName, 'Ayşe Kaya');
  assert.equal(decrypted.bookings[0].localClientName, 'Ayşe Kaya');
  assert.equal(decrypted.smsReminders[0].localClientName, 'Ayşe Kaya');
});

test('server-http: HttpOnly cookie serialization, parsing, and origin CSRF guard', () => {
  const cookieHeader = buildSessionCookie('tok.sig', true);
  assert.ok(cookieHeader.includes(`${SESSION_COOKIE_NAME}=tok.sig`));
  assert.ok(cookieHeader.includes('HttpOnly'));
  assert.ok(cookieHeader.includes('SameSite=Lax'));
  assert.ok(cookieHeader.includes('Secure'));

  const req = new Request('https://app.example.com/api/workspace', {
    headers: {
      cookie: `theme=dark; ${SESSION_COOKIE_NAME}=tok.sig`,
      origin: 'https://app.example.com',
    },
  });
  assert.equal(parseCookie(req, SESSION_COOKIE_NAME), 'tok.sig');
  assert.equal(isAllowedOrigin(req), true);

  const crossOriginReq = new Request('https://app.example.com/api/workspace', {
    headers: { origin: 'https://evil.example.net' },
  });
  assert.equal(isAllowedOrigin(crossOriginReq), false);

  const cleared = buildClearSessionCookie(true);
  assert.ok(cleared.includes('Max-Age=0'));
});

test('api-routes: health, logout, me, and workspace auth/CSRF guards work with Web Standard Request/Response', async () => {
  const prevDbUrl = process.env.DATABASE_URL;
  const prevPgUrl = process.env.POSTGRES_URL;
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;

  try {
    const healthRes = await healthGet();
    assert.equal(healthRes.status, 200);
    const healthBody = (await healthRes.json()) as {
      ok: boolean;
      storage: string;
      ready: boolean;
    };
    assert.equal(healthBody.ok, true);
    assert.equal(healthBody.storage, 'local-only');
    assert.equal(healthBody.ready, false);

    const meRes = await meGet(new Request('http://localhost/api/auth/me'));
    assert.equal(meRes.status, 200);
    const meBody = (await meRes.json()) as { user: unknown };
    assert.equal(meBody.user, null);

    const wsGetRes = await workspaceGet(
      new Request('http://localhost/api/workspace')
    );
    assert.equal(wsGetRes.status, 401);

    const wsPutRes = await workspacePut(
      new Request('http://localhost/api/workspace', {
        method: 'PUT',
        body: JSON.stringify({ snapshot: {} }),
      })
    );
    assert.equal(wsPutRes.status, 401);

    const wsCrossOriginDelete = await workspaceDelete(
      new Request('https://app.example.com/api/workspace', {
        method: 'DELETE',
        headers: { origin: 'https://evil.example.net' },
      })
    );
    assert.equal(wsCrossOriginDelete.status, 403);

    const logoutRes = await logoutPost(
      new Request('https://app.example.com/api/auth/logout', { method: 'POST' })
    );
    assert.equal(logoutRes.status, 200);
    assert.ok(logoutRes.headers.get('set-cookie')?.includes('Max-Age=0'));
  } finally {
    if (prevDbUrl !== undefined) process.env.DATABASE_URL = prevDbUrl;
    if (prevPgUrl !== undefined) process.env.POSTGRES_URL = prevPgUrl;
  }
});
