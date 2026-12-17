import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import test from 'node:test';
import { POST as loginPost } from '../api/auth/login.js';
import { POST as passwordResetPost } from '../api/auth/password-reset.js';
import { POST as registerPost } from '../api/auth/register.js';
import { POST as verifyEmailPost } from '../api/auth/verify-email.js';
import { GET as remindersCronGet } from '../api/cron/reminders.js';
import { GET as healthGet } from '../api/health.js';
import { POST as logoutPost } from '../api/auth/logout.js';
import { GET as meGet } from '../api/auth/me.js';
import { GET as publicGet, POST as publicPost } from '../api/public.js';
import {
  GET as whatsappWebhookGet,
  POST as whatsappWebhookPost,
} from '../api/webhooks/whatsapp.js';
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
  reconcileWorkspaceSnapshots,
  sha256HexServer,
  signSessionToken,
  verifyPasswordScrypt,
  verifySessionToken,
} from '../server/crypto.js';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  isAllowedOrigin,
  parseCookie,
  resolvePublicOrigin,
  sanitizeLogMessage,
  SESSION_COOKIE_NAME,
} from '../server/http.js';
import {
  buildDeterministicPublicCode,
  buildDeterministicPublicReply,
  buildPublicBookingRecords,
  computePublicSlotsForClinic,
  containsSensitiveMedicalTerms,
  extractPublicClinicDto,
  getIstanbulDateISO,
  PUBLIC_CODE_RE,
} from '../server/public-scheduling.js';
import { extractClientIp, MemoryRateLimiter } from '../server/rate-limit.js';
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
        intakeAnswers: {
          tercih: 'Akşam saatleri uygun, telefonum 0532 999 88 77',
        },
        messages: Array.from({ length: 140 }, (_, i) => ({
          id: `m-${i}`,
          text:
            i === 139
              ? 'Merhaba, gizli sohbet metni burada'
              : `Mesaj ${i}`,
          ...(i === 139
            ? {
                voiceNote: {
                  durationSeconds: 12,
                  transcript: 'Sesli not gizli dökümü',
                },
              }
            : {}),
        })),
      },
    ],
    bookings: [
      {
        id: 'b1',
        localClientName: 'Ayşe Kaya',
        localClientPhone: '+905551234567',
        localClientEmail: 'ayse@ornek.com',
        intakeAnswers: {
          not: 'Danışan özel randevu notu',
        },
      },
    ],
    smsReminders: [
      {
        id: 'r1',
        localClientName: 'Ayşe Kaya',
        messageBody: 'Sayın Ayşe Kaya yarınki seans hatırlatması',
      },
    ],
    auditLogs: Array.from({ length: 90 }, (_, i) => ({ id: i })),
  };

  // Inject forbidden prototype-pollution keys via JSON.parse to verify sanitization
  const polluted = JSON.parse(
    '{"__proto__":{"polluted":true},"constructor":{"bad":1},"id":"b-polluted","intakeAnswers":{"__proto__":"drop","safe":"ok"}}'
  ) as Record<string, unknown>;
  rawPayload.bookings.push(polluted);

  const bounded = boundWorkspacePayload(rawPayload, 'usr_real_owner');
  assert.equal(bounded.ownerId, 'usr_real_owner');
  assert.equal(bounded.sessions[0].messages?.length, 100);
  assert.equal(bounded.auditLogs.length, 60);
  const sanitizedBooking = bounded.bookings[1];
  assert.equal(Object.prototype.hasOwnProperty.call(sanitizedBooking, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitizedBooking, 'constructor'), false);
  assert.equal((sanitizedBooking.intakeAnswers as Record<string, string>).safe, 'ok');
  assert.equal(
    Object.prototype.hasOwnProperty.call(sanitizedBooking.intakeAnswers, '__proto__'),
    false
  );

  const encrypted = encryptWorkspacePii(bounded, key);
  const serializedEncrypted = JSON.stringify(encrypted);
  assert.equal(isServerEncryptedPii(encrypted.sessions[0].localClientName!), true);
  assert.equal(isServerEncryptedPii(encrypted.bookings[0].localClientName!), true);
  assert.equal(isServerEncryptedPii(encrypted.bookings[0].localClientPhone!), true);
  assert.equal(isServerEncryptedPii(encrypted.bookings[0].localClientEmail!), true);
  assert.equal(isServerEncryptedPii(encrypted.smsReminders[0].localClientName!), true);
  assert.equal(isServerEncryptedPii(encrypted.smsReminders[0].messageBody!), true);

  // Zero plaintext leakage of sensitive client text inside stored PostgreSQL JSONB
  assert.equal(serializedEncrypted.includes('Ayşe'), false);
  assert.equal(serializedEncrypted.includes('ayse@ornek.com'), false);
  assert.equal(serializedEncrypted.includes('+905551234567'), false);
  assert.equal(serializedEncrypted.includes('gizli sohbet metni'), false);
  assert.equal(serializedEncrypted.includes('Sesli not gizli dökümü'), false);
  assert.equal(serializedEncrypted.includes('0532 999 88 77'), false);
  assert.equal(serializedEncrypted.includes('özel randevu notu'), false);
  assert.equal(serializedEncrypted.includes('seans hatırlatması'), false);

  const decrypted = decryptWorkspacePii(encrypted, key);
  assert.equal(decrypted.sessions[0].localClientName, 'Ayşe Kaya');
  assert.equal(
    decrypted.sessions[0].intakeAnswers?.tercih,
    'Akşam saatleri uygun, telefonum 0532 999 88 77'
  );
  const lastMsg = decrypted.sessions[0].messages?.[99];
  assert.equal(lastMsg?.text, 'Merhaba, gizli sohbet metni burada');
  assert.equal(lastMsg?.voiceNote?.transcript, 'Sesli not gizli dökümü');
  assert.equal(decrypted.bookings[0].localClientName, 'Ayşe Kaya');
  assert.equal(decrypted.bookings[0].localClientPhone, '+905551234567');
  assert.equal(decrypted.bookings[0].localClientEmail, 'ayse@ornek.com');
  assert.equal(
    decrypted.bookings[0].intakeAnswers?.not,
    'Danışan özel randevu notu'
  );
  assert.equal(decrypted.smsReminders[0].localClientName, 'Ayşe Kaya');
  assert.equal(
    decrypted.smsReminders[0].messageBody,
    'Sayın Ayşe Kaya yarınki seans hatırlatması'
  );

  // Zero-downtime key rotation: decrypt with [newKey, oldKey] succeeds; wrong key fails closed
  const rotatedKey = createHash('sha256').update('rotated-new-key').digest();
  const rotatedDecrypted = decryptWorkspacePii(encrypted, [rotatedKey, key]);
  assert.equal(rotatedDecrypted.bookings[0].localClientName, 'Ayşe Kaya');
  assert.equal(
    rotatedDecrypted.smsReminders[0].messageBody,
    'Sayın Ayşe Kaya yarınki seans hatırlatması'
  );
  const wrongKeyDecrypted = decryptWorkspacePii(encrypted, [rotatedKey]);
  assert.equal(wrongKeyDecrypted.bookings[0].localClientName, 'Şifreli Kayıt');

  // Backward compatibility: legacy unencrypted records remain readable
  const legacyDecrypted = decryptWorkspacePii(bounded, key);
  assert.equal(legacyDecrypted.bookings[0].localClientName, 'Ayşe Kaya');
  assert.equal(
    legacyDecrypted.smsReminders[0].messageBody,
    'Sayın Ayşe Kaya yarınki seans hatırlatması'
  );

  const tokenHashA = sha256HexServer('single-use-reset-token');
  const tokenHashB = sha256HexServer('single-use-reset-token');
  assert.equal(tokenHashA.length, 64);
  assert.equal(tokenHashA, tokenHashB);
  assert.notEqual(tokenHashA, sha256HexServer('different-token'));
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

  const crossFetchSiteReq = new Request('https://app.example.com/api/workspace', {
    headers: { 'sec-fetch-site': 'cross-site' },
  });
  assert.equal(isAllowedOrigin(crossFetchSiteReq), false);

  const forwardedHostReq = new Request('https://internal.vercel.local/api/auth/verify-email', {
    headers: {
      origin: 'https://session-helper.vercel.app',
      'x-forwarded-host': 'session-helper.vercel.app',
    },
  });
  assert.equal(isAllowedOrigin(forwardedHostReq), true);

  const cleared = buildClearSessionCookie(true);
  assert.ok(cleared.includes('Max-Age=0'));

  const malformedCookieReq = new Request('https://app.example.com/api/auth/me', {
    headers: { cookie: `${SESSION_COOKIE_NAME}=%E0%A4%A` },
  });
  assert.equal(parseCookie(malformedCookieReq, SESSION_COOKIE_NAME), null);

  const multiProxyReq = new Request('http://internal/api/auth/password-reset', {
    headers: {
      'x-forwarded-proto': 'https, http',
      'x-forwarded-host': 'session-helper.vercel.app, proxy.internal',
    },
  });
  assert.equal(
    resolvePublicOrigin(multiProxyReq),
    'https://session-helper.vercel.app'
  );

  // Server log sanitizer must strip DB connection credentials, API keys, and PII
  const redacted = sanitizeLogMessage(
    'Neon error on postgresql://neondb_owner:SuperSecretPass@ep-x.neon.tech/neondb?sslmode=require key=AIzaSy1234567890123456789012 Bearer tok_abc123 user=ayse@klinik.com tel=0532 123 45 67'
  );
  assert.equal(redacted.includes('SuperSecretPass'), false);
  assert.equal(redacted.includes('AIzaSy'), false);
  assert.equal(redacted.includes('tok_abc123'), false);
  assert.equal(redacted.includes('ayse@klinik.com'), false);
  assert.equal(redacted.includes('0532 123 45 67'), false);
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
      email: { enabled: boolean };
      whatsappWebhook: { enabled: boolean };
    };
    assert.equal(healthBody.ok, true);
    assert.equal(healthBody.storage, 'local-only');
    assert.equal(healthBody.ready, false);
    assert.equal(typeof healthBody.email.enabled, 'boolean');
    assert.equal(typeof healthBody.whatsappWebhook.enabled, 'boolean');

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

test('api-auth-email: password-reset and verify-email guard CSRF, auth, unconfigured Resend & invalid tokens', async () => {
  const prevResend = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;

  try {
    const crossOriginReset = await passwordResetPost(
      new Request('https://app.example.com/api/auth/password-reset', {
        method: 'POST',
        headers: { origin: 'https://evil.example.net' },
        body: JSON.stringify({ action: 'request', email: 'test@klinik.com' }),
      })
    );
    assert.equal(crossOriginReset.status, 403);

    const unconfiguredReset = await passwordResetPost(
      new Request('https://app.example.com/api/auth/password-reset', {
        method: 'POST',
        headers: {
          origin: 'https://app.example.com',
          'x-forwarded-for': '198.51.100.11',
        },
        body: JSON.stringify({ action: 'request', email: 'test@klinik.com' }),
      })
    );
    assert.equal(unconfiguredReset.status, 503);

    const invalidTokenReset = await passwordResetPost(
      new Request('https://app.example.com/api/auth/password-reset', {
        method: 'POST',
        headers: {
          origin: 'https://app.example.com',
          'x-forwarded-for': '198.51.100.12',
        },
        body: JSON.stringify({
          action: 'confirm',
          token: 'short',
          newPassword: 'YeniSifre2026!',
        }),
      })
    );
    assert.equal(invalidTokenReset.status, 400);

    const unauthResendVerify = await verifyEmailPost(
      new Request('https://app.example.com/api/auth/verify-email', {
        method: 'POST',
        headers: {
          origin: 'https://app.example.com',
          'x-forwarded-for': '198.51.100.13',
        },
        body: JSON.stringify({ action: 'resend' }),
      })
    );
    assert.equal(unauthResendVerify.status, 401);

    const invalidTokenVerify = await verifyEmailPost(
      new Request('https://app.example.com/api/auth/verify-email', {
        method: 'POST',
        headers: {
          origin: 'https://app.example.com',
          'x-forwarded-for': '198.51.100.14',
        },
        body: JSON.stringify({ action: 'confirm', token: 'bad' }),
      })
    );
    assert.equal(invalidTokenVerify.status, 400);
  } finally {
    if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
  }
});

test('api-auth-login-register: enforces CSRF, input validation, and brute-force rate limits', async () => {
  const crossLogin = await loginPost(
    new Request('https://app.example.com/api/auth/login', {
      method: 'POST',
      headers: { origin: 'https://evil.example.net' },
      body: JSON.stringify({ email: 'a@b.com', password: 'secret' }),
    })
  );
  assert.equal(crossLogin.status, 403);

  const badEmailLogin = await loginPost(
    new Request('https://app.example.com/api/auth/login', {
      method: 'POST',
      headers: {
        origin: 'https://app.example.com',
        'x-forwarded-for': '203.0.113.51',
      },
      body: JSON.stringify({ email: 'not-an-email', password: 'secret' }),
    })
  );
  assert.equal(badEmailLogin.status, 400);

  const hugePassLogin = await loginPost(
    new Request('https://app.example.com/api/auth/login', {
      method: 'POST',
      headers: {
        origin: 'https://app.example.com',
        'x-forwarded-for': '203.0.113.53',
      },
      body: JSON.stringify({
        email: 'valid@klinik.com',
        password: 'a'.repeat(200),
      }),
    })
  );
  assert.equal(hugePassLogin.status, 400);

  const crossReg = await registerPost(
    new Request('https://app.example.com/api/auth/register', {
      method: 'POST',
      headers: { origin: 'https://evil.example.net' },
      body: JSON.stringify({
        email: 'a@b.com',
        password: 'password123',
        displayName: 'Dr. Test',
      }),
    })
  );
  assert.equal(crossReg.status, 403);

  const shortPassReg = await registerPost(
    new Request('https://app.example.com/api/auth/register', {
      method: 'POST',
      headers: {
        origin: 'https://app.example.com',
        'x-forwarded-for': '203.0.113.52',
      },
      body: JSON.stringify({
        email: 'valid@klinik.com',
        password: '123',
        displayName: 'Dr. Test',
      }),
    })
  );
  assert.equal(shortPassReg.status, 400);

  // Trigger login rate limiter cleanly on isolated IP (12 allowed, 13th returns 429)
  let lastStatus = 0;
  for (let i = 0; i < 13; i++) {
    const res = await loginPost(
      new Request('https://app.example.com/api/auth/login', {
        method: 'POST',
        headers: {
          origin: 'https://app.example.com',
          'x-forwarded-for': '203.0.113.99',
        },
        body: JSON.stringify({ email: 'bad', password: '' }),
      })
    );
    lastStatus = res.status;
  }
  assert.equal(lastStatus, 429);
});

test('api-cron-reminders: enforces CRON_SECRET timing-safe auth and skips cleanly when unconfigured', async () => {
  const prevCron = process.env.CRON_SECRET;
  const prevDb = process.env.DATABASE_URL;
  const prevPg = process.env.POSTGRES_URL;
  const prevResend = process.env.RESEND_API_KEY;

  delete process.env.CRON_SECRET;
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;
  delete process.env.RESEND_API_KEY;

  try {
    const unconfiguredRes = await remindersCronGet(
      new Request('https://app.example.com/api/cron/reminders')
    );
    assert.equal(unconfiguredRes.status, 200);
    const unconfiguredBody = (await unconfiguredRes.json()) as {
      ok: boolean;
      skipped: boolean;
      reason: string;
    };
    assert.equal(unconfiguredBody.ok, true);
    assert.equal(unconfiguredBody.skipped, true);
    assert.equal(unconfiguredBody.reason, 'CRON_SECRET_NOT_CONFIGURED');

    process.env.CRON_SECRET = 'super-secret-cron-token-123456';

    const wrongBearerRes = await remindersCronGet(
      new Request('https://app.example.com/api/cron/reminders', {
        headers: { authorization: 'Bearer wrong-token' },
      })
    );
    assert.equal(wrongBearerRes.status, 401);

    const validBearerNoDbRes = await remindersCronGet(
      new Request('https://app.example.com/api/cron/reminders', {
        headers: { authorization: 'Bearer super-secret-cron-token-123456' },
      })
    );
    assert.equal(validBearerNoDbRes.status, 200);
    const validBody = (await validBearerNoDbRes.json()) as {
      ok: boolean;
      skipped: boolean;
      reason: string;
    };
    assert.equal(validBody.skipped, true);
    assert.equal(validBody.reason, 'DB_NOT_CONFIGURED');
  } finally {
    if (prevCron !== undefined) process.env.CRON_SECRET = prevCron;
    else delete process.env.CRON_SECRET;
    if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
    if (prevPg !== undefined) process.env.POSTGRES_URL = prevPg;
    if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
  }
});

test('api-webhooks-whatsapp: verifies Meta challenge handshake and X-Hub-Signature-256 HMAC', async () => {
  const prevVerify = process.env.WHATSAPP_VERIFY_TOKEN;
  const prevToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const prevPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const prevSecret = process.env.WHATSAPP_APP_SECRET;

  delete process.env.WHATSAPP_VERIFY_TOKEN;
  delete process.env.WHATSAPP_ACCESS_TOKEN;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  delete process.env.WHATSAPP_APP_SECRET;

  try {
    const unconfiguredGet = await whatsappWebhookGet(
      new Request('https://app.example.com/api/webhooks/whatsapp')
    );
    assert.equal(unconfiguredGet.status, 503);

    const unconfiguredPost = await whatsappWebhookPost(
      new Request('https://app.example.com/api/webhooks/whatsapp', {
        method: 'POST',
        body: JSON.stringify({ entry: [] }),
      })
    );
    assert.equal(unconfiguredPost.status, 200);
    const skippedBody = (await unconfiguredPost.json()) as { skipped: boolean };
    assert.equal(skippedBody.skipped, true);

    process.env.WHATSAPP_VERIFY_TOKEN = 'verify-token-xyz';
    process.env.WHATSAPP_ACCESS_TOKEN = 'meta-access-token';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '1234567890';
    // Fail-closed: missing WHATSAPP_APP_SECRET must reject unsigned webhook POSTs with 403
    const unsignedNoSecretPost = await whatsappWebhookPost(
      new Request('https://app.example.com/api/webhooks/whatsapp', {
        method: 'POST',
        body: JSON.stringify({ entry: [] }),
      })
    );
    assert.equal(unsignedNoSecretPost.status, 403);

    process.env.WHATSAPP_APP_SECRET = 'meta-app-secret';

    const okChallenge = await whatsappWebhookGet(
      new Request(
        'https://app.example.com/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-token-xyz&hub.challenge=CHALLENGE_99'
      )
    );
    assert.equal(okChallenge.status, 200);
    assert.equal(await okChallenge.text(), 'CHALLENGE_99');

    const badChallenge = await whatsappWebhookGet(
      new Request(
        'https://app.example.com/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=CHALLENGE_99'
      )
    );
    assert.equal(badChallenge.status, 403);

    const payloadText = JSON.stringify({ entry: [] });
    const badSigPost = await whatsappWebhookPost(
      new Request('https://app.example.com/api/webhooks/whatsapp', {
        method: 'POST',
        headers: { 'x-hub-signature-256': 'sha256=deadbeef' },
        body: payloadText,
      })
    );
    assert.equal(badSigPost.status, 403);

    const validSig = `sha256=${createHmac('sha256', 'meta-app-secret').update(payloadText, 'utf8').digest('hex')}`;
    const okSigPost = await whatsappWebhookPost(
      new Request('https://app.example.com/api/webhooks/whatsapp', {
        method: 'POST',
        headers: { 'x-hub-signature-256': validSig },
        body: payloadText,
      })
    );
    assert.equal(okSigPost.status, 200);
    const okPostBody = (await okSigPost.json()) as {
      ok: boolean;
      replied: number;
      failed: number;
    };
    assert.equal(okPostBody.ok, true);
    assert.equal(okPostBody.replied, 0);
    assert.equal(okPostBody.failed, 0);
  } finally {
    if (prevVerify !== undefined) process.env.WHATSAPP_VERIFY_TOKEN = prevVerify;
    else delete process.env.WHATSAPP_VERIFY_TOKEN;
    if (prevToken !== undefined) process.env.WHATSAPP_ACCESS_TOKEN = prevToken;
    else delete process.env.WHATSAPP_ACCESS_TOKEN;
    if (prevPhoneId !== undefined)
      process.env.WHATSAPP_PHONE_NUMBER_ID = prevPhoneId;
    else delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    if (prevSecret !== undefined) process.env.WHATSAPP_APP_SECRET = prevSecret;
    else delete process.env.WHATSAPP_APP_SECRET;
  }
});

test('public-scheduling: Zero-PII DTO extraction, conflict-free 7-day slots, KVKK medical guard & booking builder', () => {
  const code = buildDeterministicPublicCode(
    'usr_owner1',
    'clinic-1',
    'Denge Psikoloji & Şifa'
  );
  assert.equal(PUBLIC_CODE_RE.test(code), true);
  assert.equal(code.startsWith('denge-psikoloji-sifa-'), true);

  const clinic = extractPublicClinicDto(
    {
      id: 'clinic-1',
      businessName: 'Denge Psikoloji',
      practitionerName: 'Uzm. Elif Aydın',
      workStart: '09:00',
      workEnd: '12:00',
      bufferMinutes: 15,
      whatsappPhone: '0532 111 22 33',
      services: [
        {
          id: 'srv-1',
          name: 'Online Ön Görüşme',
          durationMinutes: 45,
          mode: 'Online',
        },
      ],
      secretOwnerNote: 'MUST_NOT_LEAK',
    },
    code
  );

  // Strict Zero-PII check: unknown fields are stripped
  assert.equal('secretOwnerNote' in clinic, false);
  assert.equal(clinic.services.length, 1);

  const tomorrowISO = getIstanbulDateISO(1);
  const slotsBefore = computePublicSlotsForClinic({
    clinic,
    clinicId: 'clinic-1',
    allBookings: [],
    days: 3,
  });
  const tomorrowSlotsBefore =
    slotsBefore['srv-1'].find((d) => d.date === tomorrowISO)?.times ?? [];
  assert.ok(tomorrowSlotsBefore.includes('09:00'));
  assert.ok(tomorrowSlotsBefore.includes('10:00'));

  // Confirmed booking at 09:00 must block 09:00 (and buffer) while leaving 10:00 open
  const slotsAfter = computePublicSlotsForClinic({
    clinic,
    clinicId: 'clinic-1',
    allBookings: [
      {
        id: 'bk-1',
        clinicId: 'clinic-1',
        date: tomorrowISO,
        startTime: '09:00',
        endTime: '09:45',
        status: 'Onaylandı',
      },
    ],
    days: 3,
  });
  const tomorrowSlotsAfter =
    slotsAfter['srv-1'].find((d) => d.date === tomorrowISO)?.times ?? [];
  assert.equal(tomorrowSlotsAfter.includes('09:00'), false);
  assert.equal(tomorrowSlotsAfter.includes('10:00'), true);

  // Medical boundary must catch Turkish Unicode diagnosis/medication queries deterministically
  assert.equal(containsSensitiveMedicalTerms('tanı koyar mısınız'), true);
  assert.equal(containsSensitiveMedicalTerms('İlaç kullanıyorum'), true);
  assert.equal(containsSensitiveMedicalTerms('şizofreni tedavisi'), true);
  assert.equal(containsSensitiveMedicalTerms('İnsülin direnci için'), true);
  assert.equal(containsSensitiveMedicalTerms('Yarın saat 14 uygun mu?'), false);

  const medicalReply = buildDeterministicPublicReply({
    clinic,
    slotsByService: slotsAfter,
    userMessage: 'Antidepresan dozumu artırdım, tanı koyabilir misiniz?',
  });
  assert.equal(medicalReply.medicalGuardTriggered, true);
  assert.equal(medicalReply.suggestedTime, null);

  const infoReply = buildDeterministicPublicReply({
    clinic,
    slotsByService: slotsAfter,
    userMessage: 'Yarın müsait saatler hangileri?',
  });
  assert.equal(infoReply.medicalGuardTriggered, false);
  assert.ok(infoReply.suggestedTime);

  const { booking, auditLog } = buildPublicBookingRecords({
    clinic,
    clinicId: 'clinic-1',
    service: clinic.services[0],
    mode: 'Online',
    date: tomorrowISO,
    startTime: '10:00',
    clientName: 'Ayşe Yılmaz',
    clientPhone: '05321234567',
    clientEmail: 'AYSE@ORNEK.COM',
    intakeAnswers: {},
  });
  assert.equal(booking.endTime, '10:45');
  assert.equal(booking.localClientEmail, 'ayse@ornek.com');
  assert.equal(booking.meetingLink, 'https://meet.google.com/new');
  assert.equal(auditLog.eventType, 'TAKVIM_SIFIR_PII');

  // Verify public slot computation respects workingDays (Mon-Fri) & lunchBreak (12:30-13:30)
  const restrictedClinic = extractPublicClinicDto(
    {
      id: 'clinic-weekday',
      businessName: 'Hafta İçi Kliniği',
      workStart: '09:00',
      workEnd: '16:00',
      bufferMinutes: 15,
      workingDays: [1, 2, 3, 4, 5],
      lunchBreak: { enabled: true, start: '12:30', end: '13:30' },
      services: [
        { id: 'srv-w', name: 'Seans', durationMinutes: 45, mode: 'Online' },
      ],
    },
    'hafta-ici-12345678'
  );
  // Fixed base: Saturday 2026-12-12 08:00 UTC -> Sunday 2026-12-13 must be skipped, Monday 2026-12-14 open
  const restrictedSlots = computePublicSlotsForClinic({
    clinic: restrictedClinic,
    clinicId: 'clinic-weekday',
    allBookings: [],
    days: 10,
    nowMs: Date.UTC(2026, 11, 12, 8, 0, 0),
  })['srv-w'];

  assert.equal(
    restrictedSlots.some((d) => d.date === '2026-12-12' || d.date === '2026-12-13'),
    false,
    'Closed weekend days must be omitted from public slots'
  );
  const mondayPublic = restrictedSlots.find((d) => d.date === '2026-12-14');
  assert.ok(mondayPublic);
  assert.equal(mondayPublic.times.includes('12:00'), false);
  assert.equal(mondayPublic.times.includes('12:30'), false);
  assert.ok(mondayPublic.times.includes('13:30'));
});

test('api-public: validates public codes, blocks cross-origin CSRF, and handles unconfigured DB cleanly', async () => {
  const prevDb = process.env.DATABASE_URL;
  const prevPg = process.env.POSTGRES_URL;
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;

  try {
    const badCodeGet = await publicGet(
      new Request('https://app.example.com/api/public?code=!!invalid')
    );
    assert.equal(badCodeGet.status, 400);

    const noDbGet = await publicGet(
      new Request(
        'https://app.example.com/api/public?code=denge-psikoloji-12345678'
      )
    );
    assert.equal(noDbGet.status, 503);

    const csrfPost = await publicPost(
      new Request('https://app.example.com/api/public', {
        method: 'POST',
        headers: { origin: 'https://evil.example.net' },
        body: JSON.stringify({
          action: 'chat',
          code: 'denge-psikoloji-12345678',
          message: 'Merhaba',
        }),
      })
    );
    assert.equal(csrfPost.status, 403);

    const noDbPost = await publicPost(
      new Request('https://app.example.com/api/public', {
        method: 'POST',
        headers: { origin: 'https://app.example.com' },
        body: JSON.stringify({
          action: 'book',
          code: 'denge-psikoloji-12345678',
        }),
      })
    );
    assert.equal(noDbPost.status, 503);
  } finally {
    if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
    if (prevPg !== undefined) process.env.POSTGRES_URL = prevPg;
  }
});

test('concurrency: server-side snapshot reconciliation preserves unseen multi-IP bookings and respects deletions', () => {
  const clientSnap: WorkspacePayloadDto = {
    version: 2,
    ownerId: 'usr_owner1',
    updatedAt: '2026-12-12T10:05:00.000Z',
    pointers: { activeClinicId: 'c1', activeSessionId: 'demo-session-1' },
    clinics: [{ id: 'c1', businessName: 'Klinik A' }],
    sessions: [{ sessionId: 'demo-session-1', localClientName: 'Demo' }],
    bookings: [
      { id: 'bk-kept', clinicId: 'c1', localClientName: 'Mevcut Danışan' },
    ],
    smsReminders: [],
    auditLogs: [{ id: 'aud-client', timestamp: '2026-12-12T10:05:00.000Z' }],
  };

  const serverSnap: WorkspacePayloadDto = {
    version: 3,
    ownerId: 'usr_owner1',
    updatedAt: '2026-12-12T10:04:50.000Z',
    pointers: { activeClinicId: 'c1', activeSessionId: 'demo-session-1' },
    clinics: [
      { id: 'c1', businessName: 'Klinik A', publicCode: 'klinik-a-12345678' },
      { id: 'c-deleted', businessName: 'Silinen Klinik' },
    ],
    sessions: [
      { sessionId: 'demo-session-1', localClientName: 'Old Demo' },
      { sessionId: 'sess-other-device', clinicId: 'c1', localClientName: 'IP2 Danışan' },
    ],
    bookings: [
      { id: 'bk-kept', clinicId: 'c1', localClientName: 'Mevcut Danışan' },
      { id: 'bk-deleted-by-client', clinicId: 'c1', localClientName: 'Silinen' },
      { id: 'bk-public-ip2', clinicId: 'c1', localClientName: '7/24 Yeni Danışan' },
      { id: 'bk-of-deleted-clinic', clinicId: 'c-deleted', localClientName: 'Eski' },
    ],
    smsReminders: [],
    auditLogs: [{ id: 'aud-public', timestamp: '2026-12-12T10:04:50.000Z' }],
  };

  const { snapshot: merged, mergedExternalCount } = reconcileWorkspaceSnapshots({
    clientSnapshot: clientSnap,
    serverSnapshot: serverSnap,
    knownBookingIds: new Set(['bk-kept', 'bk-deleted-by-client']),
    knownSessionIds: new Set(['demo-session-1']),
    knownReminderIds: new Set(),
  });

  // Unseen concurrent public booking + other-device session preserved (zero lost updates!)
  assert.equal(mergedExternalCount, 2);
  assert.equal(
    merged.bookings.some((b) => b.id === 'bk-public-ip2'),
    true,
    'Concurrent 7/24 booking from another IP must survive stale client PUT'
  );
  assert.equal(
    merged.sessions.some((s) => s.sessionId === 'sess-other-device'),
    true
  );
  // Intentional client deletions honored
  assert.equal(
    merged.bookings.some((b) => b.id === 'bk-deleted-by-client'),
    false
  );
  assert.equal(
    merged.bookings.some((b) => b.id === 'bk-of-deleted-clinic'),
    false
  );
  // Server-assigned publicCode preserved & audit logs unioned
  assert.equal(merged.clinics[0].publicCode, 'klinik-a-12345678');
  assert.equal(merged.auditLogs.length, 2);
});

test('multi-ip-resilience: rate limiter handles 2500 distinct IPs cleanly and trusts edge IP header first', () => {
  const limiter = new MemoryRateLimiter(5, 60_000);
  const now = 1_750_000_000_000;
  for (let i = 0; i < 2_500; i++) {
    const res = limiter.check(`198.51.${Math.floor(i / 255)}.${i % 255}`, now + i);
    assert.equal(res.allowed, true);
  }

  // Same IP hitting > limit still blocked
  for (let i = 0; i < 5; i++) {
    assert.equal(limiter.check('203.0.113.7', now + 3_000).allowed, true);
  }
  assert.equal(limiter.check('203.0.113.7', now + 3_000).allowed, false);

  // Tamper-resistant edge header prioritized over generic x-forwarded-for
  const req = new Request('https://app.example.com/api/public', {
    headers: {
      'x-forwarded-for': '1.2.3.4',
      'x-vercel-forwarded-for': '198.51.100.42, 10.0.0.1',
    },
  });
  assert.equal(extractClientIp(req), '198.51.100.42');
});
