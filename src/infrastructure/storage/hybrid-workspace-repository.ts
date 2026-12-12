import type { WorkspaceSnapshot } from '@/domain/entities';
import type { ILogger, IWorkspaceRepository } from '@/domain/ports';
import { type BackendClient, DEMO_OWNER_ID } from '../api/backend-client';
import type { LocalWorkspaceRepository } from './local-workspace-repository';

const WORKSPACE_CHANNEL_NAME = 'session-helper:workspace-sync:v1';

/**
 * Strategy Workspace Repository:
 * - Demo users and local-only environments persist to AES-256-GCM encrypted LocalStorage.
 * - Authenticated cloud users persist to Neon PostgreSQL via Vercel Serverless (/api/workspace)
 *   with a latest-wins serialized save queue to prevent out-of-order writes.
 */
export class HybridWorkspaceRepository implements IWorkspaceRepository {
  private readonly backend: BackendClient;
  private readonly local: LocalWorkspaceRepository;
  private readonly logger: ILogger;
  private readonly channel: BroadcastChannel | null;
  private readonly pendingByOwner = new Map<string, WorkspaceSnapshot>();
  private readonly activeFlushByOwner = new Map<string, Promise<void>>();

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
    }>('/api/workspace', { method: 'GET' });
    return res.snapshot ?? null;
  }

  public async save(snapshot: WorkspaceSnapshot): Promise<void> {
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
      await existingFlush;
      return;
    }

    const flushPromise = this.flushRemoteQueue(snapshot.ownerId);
    this.activeFlushByOwner.set(snapshot.ownerId, flushPromise);
    try {
      await flushPromise;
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

  private async flushRemoteQueue(ownerId: string): Promise<void> {
    while (this.pendingByOwner.has(ownerId)) {
      const nextSnapshot = this.pendingByOwner.get(ownerId)!;
      this.pendingByOwner.delete(ownerId);
      await this.backend.requestJson('/api/workspace', {
        method: 'PUT',
        body: JSON.stringify({ snapshot: nextSnapshot }),
      });
      this.broadcastSync(ownerId);
      this.logger.debug('storage', 'Synced workspace snapshot to Neon PostgreSQL', {
        ownerId,
      });
    }
  }

  private broadcastSync(ownerId: string): void {
    try {
      this.channel?.postMessage({ ownerId });
    } catch {
      // Ignore closed channel
    }
  }
}
