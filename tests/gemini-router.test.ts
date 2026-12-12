import assert from 'node:assert/strict';
import test from 'node:test';
import { POST as aiChatPost } from '../api/ai/chat.js';
import {
  AdaptiveGeminiRouter,
  buildSafeModelPool,
  isAtLeastGemini35Flash,
  MIN_REQUIRED_GEMINI_MODEL,
} from '../server/gemini-router.js';
import { MemoryRateLimiter } from '../server/rate-limit.js';

test('gemini-router: strictly enforces >= gemini-3.5-flash floor and rejects lite/older models', () => {
  assert.equal(isAtLeastGemini35Flash('gemini-3.5-flash'), true);
  assert.equal(isAtLeastGemini35Flash('gemini-3.6-flash'), true);
  assert.equal(isAtLeastGemini35Flash('gemini-3.8-flash'), true);
  assert.equal(isAtLeastGemini35Flash('gemini-4-neon'), true);
  assert.equal(isAtLeastGemini35Flash('gemini-4-carbon'), true);

  assert.equal(isAtLeastGemini35Flash('gemini-3.5-flash-lite'), false);
  assert.equal(isAtLeastGemini35Flash('gemini-3-flash-preview'), false);
  assert.equal(isAtLeastGemini35Flash('gemini-2.5-flash'), false);
  assert.equal(isAtLeastGemini35Flash('gemini-2.0-flash'), false);
  assert.equal(isAtLeastGemini35Flash('gemini-1.5-pro'), false);

  const sanitized = buildSafeModelPool([
    'gemini-2.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-4-neon',
    'gemini-3.8-flash',
  ]);
  assert.deepEqual(sanitized, [
    'gemini-4-neon',
    'gemini-3.8-flash',
    MIN_REQUIRED_GEMINI_MODEL,
  ]);
});

test('gemini-router: dynamically shifts model tier across low, medium, and high traffic load', async () => {
  const router = new AdaptiveGeminiRouter();
  let clock = 1_000_000;

  // Low load -> starts at top tier (gemini-4-neon)
  const lowSel = router.selectCandidates(clock);
  assert.equal(lowSel.loadLevel, 'low');
  assert.equal(lowSel.candidates[0], 'gemini-4-neon');

  // Medium load (elevated latency >= 2000ms) -> shifts to balanced Flash (gemini-3.8-flash)
  router.recordSuccess('gemini-4-neon', 2_400);
  const medSel = router.selectCandidates(clock + 100);
  assert.equal(medSel.loadLevel, 'medium');
  assert.equal(medSel.candidates[0], 'gemini-3.8-flash');

  // High load (high latency >= 4000ms) -> shifts to high-throughput floor tier (gemini-3.6-flash -> gemini-3.5-flash)
  for (let i = 0; i < 15; i++) {
    router.recordSuccess('gemini-3.8-flash', 4_500);
  }
  const highSel = router.selectCandidates(clock + 200);
  assert.equal(highSel.loadLevel, 'high');
  assert.deepEqual(highSel.candidates, ['gemini-3.6-flash', 'gemini-3.5-flash']);

  // Verify RPM pressure also drives high load without dropping below 3.5-flash
  const rpmRouter = new AdaptiveGeminiRouter();
  for (let i = 0; i < 19; i++) {
    clock += 100;
    await rpmRouter.execute(async (m) => m, () => clock);
  }
  const underRpm = rpmRouter.selectCandidates(clock + 50);
  assert.equal(underRpm.loadLevel, 'high');
  assert.equal(
    underRpm.candidates.every((m) => isAtLeastGemini35Flash(m)),
    true
  );
});

test('gemini-router: cascades automatically on 429/503/404 down to gemini-3.5-flash floor and cools down failed models', async () => {
  const router = new AdaptiveGeminiRouter();
  const clock = 2_000_000;

  const res = await router.execute(
    async (model) => {
      if (model === 'gemini-4-neon') {
        throw Object.assign(new Error('404 NOT_FOUND'), { status: 404 });
      }
      if (model === 'gemini-3.8-flash') {
        throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
      }
      if (model === 'gemini-3.6-flash') {
        throw Object.assign(new Error('503 UNAVAILABLE'), { status: 503 });
      }
      return `served-by:${model}`;
    },
    () => clock
  );

  assert.equal(res.modelUsed, 'gemini-3.5-flash');
  assert.equal(res.data, 'served-by:gemini-3.5-flash');
  assert.deepEqual(res.attemptedModels, [
    'gemini-4-neon',
    'gemini-3.8-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
  ]);

  // Next request immediately skips cooled-down models and routes straight to healthy floor
  const nextSel = router.selectCandidates(clock + 5_000);
  assert.deepEqual(nextSel.candidates, ['gemini-3.5-flash']);
});

test('rate-limit: enforces per-IP quota window and recovers cleanly after reset', () => {
  const limiter = new MemoryRateLimiter(2, 10_000);
  assert.equal(limiter.check('1.2.3.4', 1_000).allowed, true);
  assert.equal(limiter.check('1.2.3.4', 2_000).allowed, true);

  const blocked = limiter.check('1.2.3.4', 3_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);

  assert.equal(limiter.check('1.2.3.4', 12_000).allowed, true);
});

test('api/ai/chat: returns clean fallback when GEMINI_API_KEY is unset and blocks cross-origin CSRF', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  try {
    const res = await aiChatPost(
      new Request('https://app.example.com/api/ai/chat', {
        method: 'POST',
        headers: { origin: 'https://app.example.com' },
        body: JSON.stringify({
          businessName: 'Test Klinik',
          userMessage: 'Yarın randevu istiyorum',
        }),
      })
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as { fallback: boolean; reason: string };
    assert.equal(body.fallback, true);
    assert.equal(body.reason, 'AI_NOT_CONFIGURED');

    const csrfRes = await aiChatPost(
      new Request('https://app.example.com/api/ai/chat', {
        method: 'POST',
        headers: { origin: 'https://evil.example.net' },
        body: '{}',
      })
    );
    assert.equal(csrfRes.status, 403);

    // Server-side KVKK medical guardrail blocks health text even when GEMINI_API_KEY is configured
    process.env.GEMINI_API_KEY = 'fake-test-gemini-key-12345';
    const medicalRes = await aiChatPost(
      new Request('https://app.example.com/api/ai/chat', {
        method: 'POST',
        headers: {
          origin: 'https://app.example.com',
          'x-forwarded-for': '198.51.100.77',
        },
        body: JSON.stringify({
          businessName: 'Test Klinik',
          userMessage: 'Panik atak teşhisim ve antidepresan dozumu soracaktım',
        }),
      })
    );
    assert.equal(medicalRes.status, 200);
    const medBody = (await medicalRes.json()) as { fallback: boolean; reason: string };
    assert.equal(medBody.fallback, true);
    assert.equal(medBody.reason, 'MEDICAL_GUARD');
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    else delete process.env.GEMINI_API_KEY;
  }
});
