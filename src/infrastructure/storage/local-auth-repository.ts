import type { UserAccount } from '@/domain/entities';
import type {
  AuthCredentials,
  IAuthRepository,
  ICryptoService,
  ILogger,
} from '@/domain/ports';

const ACCOUNTS_KEY = 'session-helper:auth:accounts:v2';
const ACTIVE_SESSION_KEY = 'session-helper:auth:active:v2';

interface StoredAccountRecord {
  id: string;
  email: string;
  displayName: string;
  saltHex: string;
  passwordHash: string;
  createdAt: string;
}

const DEMO_ACCOUNT: UserAccount = {
  id: 'demo-workspace-owner',
  email: 'uzman@klinik.local',
  displayName: 'Demo Uzman',
  isDemo: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Gracefully handle private browsing / storage quota
  }
}

/**
 * 100% Free browser-local Auth Repository using PBKDF2-SHA256 salted password hashes.
 * Supports full register/login per owner plus 1-click instant demo mode with zero paid backend.
 */
export class LocalAuthRepository implements IAuthRepository {
  private readonly listeners = new Set<(user: UserAccount | null) => void>();
  private readonly crypto: ICryptoService;
  private readonly logger: ILogger;

  constructor(crypto: ICryptoService, logger: ILogger) {
    this.crypto = crypto;
    this.logger = logger;
  }

  public async getCurrentUser(): Promise<UserAccount | null> {
    return readJson<UserAccount | null>(ACTIVE_SESSION_KEY, null);
  }

  public async register(credentials: AuthCredentials): Promise<UserAccount> {
    const email = credentials.email.trim().toLowerCase();
    const displayName = (credentials.displayName || '').trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Lütfen geçerli bir e-posta adresi girin.');
    }
    if (credentials.password.length < 6) {
      throw new Error('Şifreniz en az 6 karakter olmalıdır.');
    }
    if (displayName.length < 2) {
      throw new Error('Lütfen adınızı ve soyadınızı girin.');
    }

    const accounts = readJson<StoredAccountRecord[]>(ACCOUNTS_KEY, []);
    if (accounts.some((a) => a.email === email)) {
      throw new Error(
        'Bu e-posta adresiyle kayıtlı bir hesap zaten var. Giriş yapmayı deneyin.'
      );
    }

    const saltHex = this.crypto.generateRandomHex(16);
    const passwordHash = await this.crypto.hashPassword(credentials.password, saltHex);
    const emailHash = await this.crypto.sha256Hex(email);
    const nowISO = new Date().toISOString();

    const record: StoredAccountRecord = {
      id: `usr-${emailHash.slice(0, 16)}`,
      email,
      displayName,
      saltHex,
      passwordHash,
      createdAt: nowISO,
    };

    accounts.push(record);
    writeJson(ACCOUNTS_KEY, accounts);

    const user: UserAccount = {
      id: record.id,
      email: record.email,
      displayName: record.displayName,
      isDemo: false,
      createdAt: record.createdAt,
    };
    writeJson(ACTIVE_SESSION_KEY, user);
    this.notify(user);
    this.logger.info('auth', 'Local user account registered', { userId: user.id });
    return user;
  }

  public async login(
    credentials: Omit<AuthCredentials, 'displayName'>
  ): Promise<UserAccount> {
    const email = credentials.email.trim().toLowerCase();
    const accounts = readJson<StoredAccountRecord[]>(ACCOUNTS_KEY, []);
    const matched = accounts.find((a) => a.email === email);

    if (!matched) {
      throw new Error(
        'E-posta adresi veya şifre hatalı. Yeni bir yerel hesap oluşturabilir veya Demo ile hemen başlayabilirsiniz.'
      );
    }

    const candidateHash = await this.crypto.hashPassword(
      credentials.password,
      matched.saltHex
    );
    if (candidateHash !== matched.passwordHash) {
      throw new Error('E-posta adresi veya şifre hatalı. Lütfen bilgilerinizi kontrol edin.');
    }

    const user: UserAccount = {
      id: matched.id,
      email: matched.email,
      displayName: matched.displayName,
      isDemo: false,
      createdAt: matched.createdAt,
    };
    writeJson(ACTIVE_SESSION_KEY, user);
    this.notify(user);
    this.logger.info('auth', 'Local user signed in', { userId: user.id });
    return user;
  }

  public async loginAsDemo(): Promise<UserAccount> {
    writeJson(ACTIVE_SESSION_KEY, DEMO_ACCOUNT);
    this.notify(DEMO_ACCOUNT);
    this.logger.info('auth', 'Entered instant demo workspace');
    return DEMO_ACCOUNT;
  }

  public async logout(): Promise<void> {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(ACTIVE_SESSION_KEY);
      } catch {
        // Ignore storage error
      }
    }
    this.notify(null);
    this.logger.info('auth', 'Signed out of workspace');
  }

  public subscribe(listener: (user: UserAccount | null) => void): () => void {
    this.listeners.add(listener);

    const onStorage = (event: StorageEvent) => {
      if (event.key === ACTIVE_SESSION_KEY) {
        const next = readJson<UserAccount | null>(ACTIVE_SESSION_KEY, null);
        listener(next);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
    }

    return () => {
      this.listeners.delete(listener);
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
      }
    };
  }

  private notify(user: UserAccount | null): void {
    this.listeners.forEach((fn) => fn(user));
  }
}
