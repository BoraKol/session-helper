import type { WorkspaceSnapshot } from '@/domain/entities';
import type {
  ICryptoService,
  ILogger,
  IWorkspaceRepository,
} from '@/domain/ports';

const STORAGE_PREFIX = 'session-helper:workspace:v2:';
const MAX_MESSAGES_PER_SESSION = 100;
const MAX_AUDIT_LOGS = 60;

function storageKey(ownerId: string): string {
  const safeOwner = ownerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'default';
  return `${STORAGE_PREFIX}${safeOwner}`;
}

/**
 * Owner-isolated local persistence with AES-256-GCM PII encryption at rest
 * and cross-tab live synchronization via the browser Storage API.
 */
export class LocalWorkspaceRepository implements IWorkspaceRepository {
  private readonly crypto: ICryptoService;
  private readonly logger: ILogger;

  constructor(crypto: ICryptoService, logger: ILogger) {
    this.crypto = crypto;
    this.logger = logger;
  }

  public async load(ownerId: string): Promise<WorkspaceSnapshot | null> {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(storageKey(ownerId));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as WorkspaceSnapshot;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.clinics)) {
        return null;
      }
      return await this.decryptSnapshot(parsed);
    } catch (err) {
      this.logger.warn('storage', 'Failed to load workspace snapshot; re-initializing', {
        reason: err instanceof Error ? err.message : 'unknown',
      });
      return null;
    }
  }

  public async save(snapshot: WorkspaceSnapshot): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const bounded = this.boundSnapshot(snapshot);
      const encrypted = await this.encryptSnapshot(bounded);
      window.localStorage.setItem(
        storageKey(snapshot.ownerId),
        JSON.stringify(encrypted)
      );
    } catch (err) {
      this.logger.error('storage', 'Failed to persist workspace snapshot', {
        reason: err instanceof Error ? err.message : 'quota-or-blocked',
      });
    }
  }

  public async clear(ownerId: string): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(storageKey(ownerId));
      this.logger.info('storage', 'Cleared local workspace snapshot', { ownerId });
    } catch {
      // Ignore storage restrictions
    }
  }

  public subscribeExternalChange(
    ownerId: string,
    listener: (snapshot: WorkspaceSnapshot) => void
  ): () => void {
    if (typeof window === 'undefined') return () => {};
    const expectedKey = storageKey(ownerId);

    const onStorage = (event: StorageEvent) => {
      if (event.key !== expectedKey || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue) as WorkspaceSnapshot;
        void this.decryptSnapshot(parsed).then(listener);
      } catch {
        // Ignore malformed external write
      }
    };

    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }

  private boundSnapshot(snapshot: WorkspaceSnapshot): WorkspaceSnapshot {
    return {
      ...snapshot,
      sessions: snapshot.sessions.slice(0, 30).map((s) => ({
        ...s,
        messages: s.messages.slice(-MAX_MESSAGES_PER_SESSION),
      })),
      bookings: snapshot.bookings.slice(0, 100),
      smsReminders: snapshot.smsReminders.slice(0, 100),
      auditLogs: snapshot.auditLogs.slice(0, MAX_AUDIT_LOGS),
    };
  }

  private async encryptSnapshot(
    snapshot: WorkspaceSnapshot
  ): Promise<WorkspaceSnapshot> {
    const encryptedSessions = await Promise.all(
      snapshot.sessions.map(async (s) => ({
        ...s,
        localClientName: await this.crypto.encryptPii(s.localClientName),
      }))
    );
    const encryptedBookings = await Promise.all(
      snapshot.bookings.map(async (b) => ({
        ...b,
        localClientName: await this.crypto.encryptPii(b.localClientName),
        ...(b.localClientPhone
          ? { localClientPhone: await this.crypto.encryptPii(b.localClientPhone) }
          : {}),
        ...(b.localClientEmail
          ? { localClientEmail: await this.crypto.encryptPii(b.localClientEmail) }
          : {}),
      }))
    );
    const encryptedReminders = await Promise.all(
      snapshot.smsReminders.map(async (r) => ({
        ...r,
        localClientName: await this.crypto.encryptPii(r.localClientName),
      }))
    );

    return {
      ...snapshot,
      sessions: encryptedSessions,
      bookings: encryptedBookings,
      smsReminders: encryptedReminders,
    };
  }

  private async decryptSnapshot(
    snapshot: WorkspaceSnapshot
  ): Promise<WorkspaceSnapshot> {
    const decryptedSessions = await Promise.all(
      snapshot.sessions.map(async (s) => ({
        ...s,
        localClientName: await this.crypto.decryptPii(s.localClientName),
      }))
    );
    const decryptedBookings = await Promise.all(
      snapshot.bookings.map(async (b) => ({
        ...b,
        localClientName: await this.crypto.decryptPii(b.localClientName),
        ...(b.localClientPhone
          ? { localClientPhone: await this.crypto.decryptPii(b.localClientPhone) }
          : {}),
        ...(b.localClientEmail
          ? { localClientEmail: await this.crypto.decryptPii(b.localClientEmail) }
          : {}),
      }))
    );
    const decryptedReminders = await Promise.all(
      (snapshot.smsReminders ?? []).map(async (r) => ({
        ...r,
        localClientName: await this.crypto.decryptPii(r.localClientName),
      }))
    );

    return {
      ...snapshot,
      sessions: decryptedSessions,
      bookings: decryptedBookings,
      smsReminders: decryptedReminders,
    };
  }
}
