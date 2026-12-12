import assert from 'node:assert/strict';
import test from 'node:test';
import { WorkspaceUseCases } from '../src/application/use-cases/workspace-use-cases';
import { WorkerComputeEngine } from '../src/application/workers/worker-client';
import type { WorkspaceSnapshot } from '../src/domain/entities';
import type { IWorkspaceRepository } from '../src/domain/ports';
import { isEncryptedPii, SECTOR_TEMPLATES } from '../src/domain/services';
import { WebCryptoService } from '../src/infrastructure/crypto/web-crypto-service';
import { AppLogger } from '../src/infrastructure/logging/logger';
import {
  nextThemePreference,
  parseThemePreference,
  resolveTheme,
} from '../src/infrastructure/storage/theme-storage';

test('crypto: WebCryptoService SHA-256, AES-256-GCM unique IVs & tamper resistance, PBKDF2 password hash', async () => {
  const logger = new AppLogger('silent');
  const cryptoSvc = new WebCryptoService(logger);

  const h1 = await cryptoSvc.sha256Hex('905324198214');
  const h2 = await cryptoSvc.sha256Hex('905324198214');
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);

  const c1 = await cryptoSvc.encryptPii('Zeynep Demir');
  const c2 = await cryptoSvc.encryptPii('Zeynep Demir');
  assert.equal(isEncryptedPii(c1), true);
  assert.notEqual(c1, c2, 'Random IV must produce unique ciphertexts');
  assert.equal(c1.includes('Zeynep'), false);
  assert.equal(await cryptoSvc.decryptPii(c1), 'Zeynep Demir');
  assert.equal(await cryptoSvc.decryptPii(c2), 'Zeynep Demir');

  const tampered = `${c1.slice(0, -2)}ff`;
  assert.equal(await cryptoSvc.decryptPii(tampered), 'Şifreli Kayıt');

  const salt = cryptoSvc.generateRandomHex(16);
  const p1 = await cryptoSvc.hashPassword('GucluSifre123', salt);
  const p2 = await cryptoSvc.hashPassword('GucluSifre123', salt);
  const p3 = await cryptoSvc.hashPassword('YanlisSifre', salt);
  assert.equal(p1, p2);
  assert.notEqual(p1, p3);
});

test('logger: respects levels, bounds ring buffer memory, and redacts PII', () => {
  const log = new AppLogger('info', false);
  log.debug('test', 'should be filtered out');
  assert.equal(log.getRecentLogs().length, 0);

  log.info('test', 'client event', {
    note: 'Tel +905324198214',
    phone: '905324198214',
    token: 'enc:v1:abc:def',
  });
  const entries = log.getRecentLogs();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].meta?.phone, '[REDACTED]');
  assert.equal(entries[0].meta?.token, '[REDACTED]');
  assert.equal(
    String(entries[0].meta?.note).includes('5324198214'),
    false
  );

  // Bounded memory check (> 200 entries stays capped at 200)
  for (let i = 0; i < 240; i++) {
    log.info('stress', `entry ${i}`);
  }
  assert.equal(log.getRecentLogs().length, 200);
});

test('worker-engine: transparently executes in fallback mode under Node and disposes cleanly', async () => {
  const logger = new AppLogger('silent');
  const engine = new WorkerComputeEngine(logger);
  assert.equal(engine.mode, 'main-fallback');

  const metrics = await engine.computeMetrics([], []);
  assert.equal(metrics.activeAppointments, 0);

  const timeline = await engine.computeDayTimeline({
    config: SECTOR_TEMPLATES.psychology,
    bookings: [],
    dateISO: '2026-12-15',
  });
  assert.ok(timeline.length > 0);

  engine.dispose();
});

test('theme: parses, resolves, and cycles preferences predictably', () => {
  assert.equal(parseThemePreference('dark'), 'dark');
  assert.equal(parseThemePreference('invalid'), 'system');
  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');
  assert.equal(nextThemePreference('system', false), 'dark');
  assert.equal(nextThemePreference('dark', false), 'light');
});

test('use-cases: cancelling a booking frees the slot and restoring blocks conflicting times', async () => {
  const logger = new AppLogger('silent');
  const cryptoSvc = new WebCryptoService(logger);
  const engine = new WorkerComputeEngine(logger);
  let savedSnap: WorkspaceSnapshot | null = null;
  const memRepo: IWorkspaceRepository = {
    load: async () => savedSnap,
    save: async (snap) => {
      savedSnap = snap;
    },
    clear: async () => {
      savedSnap = null;
    },
    subscribeExternalChange: () => () => {},
  };

  const uc = new WorkspaceUseCases({
    repo: memRepo,
    compute: engine,
    crypto: cryptoSvc,
    logger,
  });

  const initial = await uc.loadOrInitWorkspace('test-owner');
  const firstBooking = initial.bookings[0];
  assert.ok(firstBooking, 'Initial workspace should include a confirmed booking');

  const cancelled = await uc.updateBookingStatus(
    initial,
    firstBooking.id,
    'İptal Edildi'
  );
  assert.equal(
    cancelled.bookings.find((b) => b.id === firstBooking.id)?.status,
    'İptal Edildi'
  );

  // Inject a conflicting booking at the same date & startTime, then verify restore rejects cleanly
  const withConflict: WorkspaceSnapshot = {
    ...cancelled,
    bookings: [
      ...cancelled.bookings,
      {
        ...firstBooking,
        id: 'bk-conflict-check',
        bookingCode: 'RNV-9999',
        status: 'Onaylandı',
      },
    ],
  };

  await assert.rejects(
    () => uc.updateBookingStatus(withConflict, firstBooking.id, 'Onaylandı'),
    /zaten başka bir onaylı randevu/i
  );

  // Without conflict, restore succeeds
  const restored = await uc.updateBookingStatus(
    cancelled,
    firstBooking.id,
    'Onaylandı'
  );
  assert.equal(
    restored.bookings.find((b) => b.id === firstBooking.id)?.status,
    'Onaylandı'
  );

  engine.dispose();
});
