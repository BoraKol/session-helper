import type { UserAccount } from '@/domain/entities';
import type {
  AuthCredentials,
  IAuthRepository,
  ILogger,
} from '@/domain/ports';
import type { BackendClient } from '../api/backend-client';
import type { LocalAuthRepository } from './local-auth-repository';

const AUTH_CHANNEL_NAME = 'session-helper:auth-sync:v1';

/**
 * Strategy / Facade Auth Repository:
 * - Instant Demo Mode stays 100% browser-local (zero DB pollution).
 * - Real accounts authenticate via Vercel Serverless (/api/auth/*) + Neon PostgreSQL
 *   with HttpOnly signed cookies when configured, or fall back cleanly to LocalAuthRepository.
 */
export class HybridAuthRepository implements IAuthRepository {
  private readonly backend: BackendClient;
  private readonly local: LocalAuthRepository;
  private readonly logger: ILogger;
  private readonly listeners = new Set<(user: UserAccount | null) => void>();
  private readonly channel: BroadcastChannel | null;
  private currentUser: UserAccount | null = null;

  constructor(
    backend: BackendClient,
    local: LocalAuthRepository,
    logger: ILogger
  ) {
    this.backend = backend;
    this.local = local;
    this.logger = logger;
    this.channel =
      typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(AUTH_CHANNEL_NAME)
        : null;

    if (this.channel) {
      this.channel.onmessage = (event: MessageEvent<{ user: UserAccount | null }>) => {
        this.currentUser = event.data?.user ?? null;
        this.notifyLocalListeners(this.currentUser);
      };
    }
  }

  public async getCurrentUser(): Promise<UserAccount | null> {
    const localExisting = await this.local.getCurrentUser();
    if (localExisting?.isDemo) {
      // Keep backend capability probe warm in background so Demo -> Register/Reset knows cloud mode
      void this.backend.resolveMode();
      this.currentUser = localExisting;
      return localExisting;
    }

    const mode = await this.backend.resolveMode();
    if (mode === 'neon-postgres') {
      try {
        const res = await this.backend.requestJson<{ user: UserAccount | null }>(
          '/api/auth/me',
          { method: 'GET' }
        );
        this.currentUser = res.user ?? null;
        return this.currentUser;
      } catch (err) {
        this.logger.warn('auth', 'Failed to verify remote session cookie', {
          reason: err instanceof Error ? err.message : 'unknown',
        });
        this.currentUser = null;
        return null;
      }
    }

    this.currentUser = localExisting;
    return localExisting;
  }

  public async register(credentials: AuthCredentials): Promise<UserAccount> {
    const mode = await this.backend.resolveMode();
    if (mode === 'neon-postgres') {
      const res = await this.backend.requestJson<{ user: UserAccount }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify(credentials),
        }
      );
      await this.local.logout();
      this.publishUser(res.user);
      this.logger.info('auth', 'Registered cloud account in Neon PostgreSQL', {
        userId: res.user.id,
      });
      return res.user;
    }

    const user = await this.local.register(credentials);
    this.publishUser(user);
    return user;
  }

  public async login(
    credentials: Omit<AuthCredentials, 'displayName'>
  ): Promise<UserAccount> {
    const mode = await this.backend.resolveMode();
    if (mode === 'neon-postgres') {
      const res = await this.backend.requestJson<{ user: UserAccount }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify(credentials),
        }
      );
      await this.local.logout();
      this.publishUser(res.user);
      this.logger.info('auth', 'Signed in via Neon PostgreSQL', {
        userId: res.user.id,
      });
      return res.user;
    }

    const user = await this.local.login(credentials);
    this.publishUser(user);
    return user;
  }

  public async loginAsDemo(): Promise<UserAccount> {
    const demoUser = await this.local.loginAsDemo();
    this.publishUser(demoUser);
    return demoUser;
  }

  public async logout(): Promise<void> {
    await this.local.logout();
    const mode =
      this.backend.mode === 'neon-postgres'
        ? 'neon-postgres'
        : await this.backend.resolveMode().catch(() => 'local-browser' as const);
    if (mode === 'neon-postgres') {
      try {
        await this.backend.requestJson('/api/auth/logout', { method: 'POST' });
      } catch {
        // Always complete local logout even if network fails
      }
    }
    this.publishUser(null);
  }

  public subscribe(listener: (user: UserAccount | null) => void): () => void {
    this.listeners.add(listener);
    const unsubLocal = this.local.subscribe((localUser) => {
      if (this.backend.mode === 'local-browser' || localUser?.isDemo) {
        this.currentUser = localUser;
        listener(localUser);
      }
    });
    return () => {
      this.listeners.delete(listener);
      unsubLocal();
    };
  }

  private publishUser(user: UserAccount | null): void {
    this.currentUser = user;
    this.notifyLocalListeners(user);
    try {
      this.channel?.postMessage({ user });
    } catch {
      // Ignore closed channel
    }
  }

  private notifyLocalListeners(user: UserAccount | null): void {
    this.listeners.forEach((fn) => fn(user));
  }
}
