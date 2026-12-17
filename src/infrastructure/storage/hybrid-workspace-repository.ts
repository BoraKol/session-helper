import type { WorkspaceSnapshot } from '@/domain/entities';
import type { ILogger, IWorkspaceRepository } from '@/domain/ports';
import { type BackendClient, DEMO_OWNER_ID } from '../api/backend-client';
import type { LocalWorkspaceRepository } from './local-workspace-repository';

const WORKSPACE_CHANNEL_NAME = 'session-helper:workspace-sync:v1';

interface KnownEntityIds {
  bookings: string[];
  sessions: string[];
  reminders: string[];
}

interface PutWorkspaceResponse {
  ok?: boolean;
  version?: number;
  updatedAt?: string;
  publicCodes?: Record<string, string>;
  merged?: boolean;
  snapshot?: WorkspaceSnapshot;
}

function extractKnownIds(snapshot: WorkspaceSnapshot): KnownEntityIds {
  return {
    bookings: snapshot.bookings.map((b) => b.id).filter(Boolean),
    sessions: snapshot.sessions.map((s) => s.sessionId).filter(Boolean),
    reminders: snapshot.smsReminders.map((r) => r.id).filter(Boolean),
  };
}

function applyPublicCodes(
  snapshot: WorkspaceSnapshot,
  publicCodes?: Record<string, string>
): WorkspaceSnapshot {
  if (!publicCodes || Object.keys(publicCodes).length === 0) {
    return snapshot;
  }
  let changed = false;
  const clinics = snapshot.clinics.map((clinic) => {
    const serverCode = publicCodes[clinic.id];
    if (serverCode && clinic.publicCode !== serverCode) {
      changed = true;
      return { ...clinic, publicCode: serverCode };
    }
    return clinic;
  });
  return changed ? { ...snapshot, clinics } : snapshot;
}

/**
 * Strategy Workspace Repository:
 * - Demo users and local-only environments persist to AES-256-GCM encrypted LocalStorage.
 * - Authenticated cloud users persist to Neon PostgreSQL via Vercel Serverless (/api/workspace)
 *   with optimistic-lock version tracking, conflict-free server reconciliation, and a latest-wins
 *   serialized save queue to prevent lost updates across concurrent devices & public bookings.
 */
export class HybridWorkspaceRepository implements IWorkspaceRepository {
  private readonly backend: BackendClient;
  private readonly local: LocalWorkspaceRepository;
  private readonly logger: ILogger;
  private readonly channel: BroadcastChannel | null;
  private readonly pendingByOwner = new Map<string, WorkspaceSnapshot>();
  private readonly activeFlushByOwner = new Map<
    string,
    Promise<WorkspaceSnapshot | undefined>
  >();
  private readonly serverVersionByOwner = new Map<string, number>();
  private readonly knownIdsByOwner = new Map<string, KnownEntityIds>();

  constructor(
    backend: BackendClient,
    local: LocalWorkspaceRepository,
    logger: ILogger
  ) {
    this.backend = backend;
    this.local = local;
    this.logger = logger;
    this.channel =
      typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(WORKSPACE_CHANNEL_NAME)
        : null;
  }

  public async load(ownerId: string): Promise<WorkspaceSnapshot | null> {
    if (this.shouldUseLocal(ownerId)) {
      return this.local.load(ownerId);
    }

    const mode = await this.backend.resolveMode();
    if (mode !== 'neon-postgres') {
      return this.local.load(ownerId);
    }

    const res = await this.backend.requestJson<{
      snapshot: WorkspaceSnapshot | null;
      version?: number;
    }>('/api/workspace', { method: 'GET' });
    if (res.snapshot) {
      if (typeof res.version === 'number' && res.version >= 1) {
        this.serverVersionByOwner.set(ownerId, res.version);
      }
      this.knownIdsByOwner.set(ownerId, extractKnownIds(res.snapshot));
    }
    return res.snapshot ?? null;
  }

  public async save(
    snapshot: WorkspaceSnapshot
  ): Promise<WorkspaceSnapshot | void> {
    if (this.shouldUseLocal(snapshot.ownerId)) {
      return this.local.save(snapshot);
    }

    const mode = await this.backend.resolveMode();
    if (mode !== 'neon-postgres') {
      return this.local.save(snapshot);
    }

    // Latest-wins serialized queue guarantees in-order persistence under rapid UI actions
    this.pendingByOwner.set(snapshot.ownerId, snapshot);
    const existingFlush = this.activeFlushByOwner.get(snapshot.ownerId);
    if (existingFlush) {
      return await existingFlush;
    }

    const flushPromise = this.flushRemoteQueue(snapshot.ownerId);
    this.activeFlushByOwner.set(snapshot.ownerId, flushPromise);
    try {
      return await flushPromise;
    } finally {
      this.activeFlushByOwner.delete(snapshot.ownerId);
    }
  }

  public async clear(ownerId: string): Promise<void> {
    if (this.shouldUseLocal(ownerId)) {
      return this.local.clear(ownerId);
    }

    const mode = await this.backend.resolveMode();
    if (mode !== 'neon-postgres') {
      return this.local.clear(ownerId);
    }

    this.pendingByOwner.delete(ownerId);
    this.serverVersionByOwner.delete(ownerId);
    this.knownIdsByOwner.delete(ownerId);
    await this.backend.requestJson('/api/workspace', { method: 'DELETE' });
    this.broadcastSync(ownerId);
  }

  public subscribeExternalChange(
    ownerId: string,
    listener: (snapshot: WorkspaceSnapshot) => void
  ): () => void {
    const unsubLocal = this.local.subscribeExternalChange(ownerId, (snap) => {
      if (this.shouldUseLocal(ownerId) || this.backend.mode !== 'neon-postgres') {
        listener(snap);
      }
    });

    if (!this.channel) return unsubLocal;

    const onMessage = (event: MessageEvent<{ ownerId?: string }>) => {
      if (event.data?.ownerId !== ownerId) return;
      if (this.shouldUseLocal(ownerId) || this.backend.mode !== 'neon-postgres') {
        return;
      }
      void this.load(ownerId)
        .then((fresh) => {
          if (fresh) listener(fresh);
        })
        .catch(() => {});
    };

    this.channel.addEventListener('message', onMessage);
    return () => {
      unsubLocal();
      this.channel?.removeEventListener('message', onMessage);
    };
  }

  private shouldUseLocal(ownerId: string): boolean {
    return ownerId === DEMO_OWNER_ID;
  }

  private async flushRemoteQueue(
    ownerId: string
  ): Promise<WorkspaceSnapshot | undefined> {
    let latestReconciled: WorkspaceSnapshot | undefined;

    while (this.pendingByOwner.has(ownerId)) {
      const nextSnapshot = this.pendingByOwner.get(ownerId)!;
      this.pendingByOwner.delete(ownerId);

      const baseVersion = this.serverVersionByOwner.get(ownerId);
      const known = this.knownIdsByOwner.get(ownerId);

      const res = await this.backend.requestJson<PutWorkspaceResponse>(
        '/api/workspace',
        {
          method: 'PUT',
          body: JSON.stringify({
            snapshot: nextSnapshot,
            ...(baseVersion ? { baseVersion } : {}),
            ...(known
              ? {
                  knownBookingIds: known.bookings,
                  knownSessionIds: known.sessions,
                  knownReminderIds: known.reminders,
                }
              : {}),
          }),
        }
      );

      if (typeof res.version === 'number' && res.version >= 1) {
        this.serverVersionByOwner.set(ownerId, res.version);
      }

      const reconciled = applyPublicCodes(
        res.merged && res.snapshot ? res.snapshot : nextSnapshot,
        res.publicCodes
      );
      this.knownIdsByOwner.set(ownerId, extractKnownIds(reconciled));
      latestReconciled = reconciled;

      this.broadcastSync(ownerId);
      this.logger.debug('storage', 'Synced workspace snapshot to Neon PostgreSQL', {
        ownerId,
        version: res.version,
        merged: Boolean(res.merged),
      });
    }

    return latestReconciled;
  }

  private broadcastSync(ownerId: string): void {
    try {
      this.channel?.postMessage({ ownerId });
    } catch {
      // Ignore closed channel
    }
  }
}
