import type { ICryptoService, ILogger } from '@/domain/ports';
import { PII_CIPHER_PREFIX, isEncryptedPii } from '@/domain/services';

const DEVICE_KEY_STORAGE = 'session-helper:aes-key:v1';

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const buffer = new ArrayBuffer(clean.length / 2);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function fallbackHashHex(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const part =
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (h1 >>> 0).toString(16).padStart(8, '0');
  return part.repeat(4);
}

/**
 * Browser-native Web Crypto API implementation (AES-256-GCM, SHA-256, PBKDF2).
 * 100% free, zero external KMS/server dependency, safe fallback in restricted contexts.
 */
export class WebCryptoService implements ICryptoService {
  private cachedAesKeyPromise: Promise<CryptoKey | null> | null = null;
  private readonly logger?: ILogger;

  constructor(logger?: ILogger) {
    this.logger = logger;
  }

  public generateRandomHex(byteLength: number): string {
    const bytes = new Uint8Array(byteLength);
    if (typeof globalThis.crypto?.getRandomValues === 'function') {
      globalThis.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    return bytesToHex(bytes);
  }

  public async sha256Hex(input: string): Promise<string> {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
      return fallbackHashHex(input);
    }
    const encoded = new TextEncoder().encode(input);
    const digest = await subtle.digest('SHA-256', encoded);
    return bytesToHex(new Uint8Array(digest));
  }

  public async hashPassword(password: string, saltHex: string): Promise<string> {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
      return fallbackHashHex(`pbkdf2:${saltHex}:${password}`);
    }
    const baseKey = await subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const derived = await subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: hexToBytes(saltHex),
        iterations: 100_000,
        hash: 'SHA-256',
      },
      baseKey,
      256
    );
    return bytesToHex(new Uint8Array(derived));
  }

  public async encryptPii(plaintext: string): Promise<string> {
    const cleaned = plaintext.trim();
    if (!cleaned) return '';
    if (isEncryptedPii(cleaned)) return cleaned;

    const key = await this.getOrCreateAesKey();
    const subtle = globalThis.crypto?.subtle;
    if (!key || !subtle) {
      return cleaned;
    }

    try {
      const ivBuffer = new ArrayBuffer(12);
      const iv = new Uint8Array(ivBuffer);
      globalThis.crypto.getRandomValues(iv);
      const encrypted = await subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        new TextEncoder().encode(cleaned)
      );
      return `${PII_CIPHER_PREFIX}${bytesToHex(iv)}:${bytesToHex(new Uint8Array(encrypted))}`;
    } catch (err) {
      this.logger?.warn('crypto', 'AES-GCM encryption failed; storing fallback', {
        reason: err instanceof Error ? err.message : 'unknown',
      });
      return cleaned;
    }
  }

  public async decryptPii(ciphertext: string): Promise<string> {
    if (!ciphertext || !isEncryptedPii(ciphertext)) {
      return ciphertext;
    }

    const key = await this.getOrCreateAesKey();
    const subtle = globalThis.crypto?.subtle;
    if (!key || !subtle) {
      return 'Şifreli Kayıt';
    }

    const parts = ciphertext.slice(PII_CIPHER_PREFIX.length).split(':');
    if (parts.length !== 2) {
      return 'Şifreli Kayıt';
    }

    try {
      const [ivHex, payloadHex] = parts;
      const decrypted = await subtle.decrypt(
        { name: 'AES-GCM', iv: hexToBytes(ivHex) },
        key,
        hexToBytes(payloadHex)
      );
      return new TextDecoder().decode(decrypted);
    } catch {
      return 'Şifreli Kayıt';
    }
  }

  private getOrCreateAesKey(): Promise<CryptoKey | null> {
    if (!this.cachedAesKeyPromise) {
      this.cachedAesKeyPromise = this.loadOrGenerateAesKey();
    }
    return this.cachedAesKeyPromise;
  }

  private async loadOrGenerateAesKey(): Promise<CryptoKey | null> {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return null;

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const storedHex = window.localStorage.getItem(DEVICE_KEY_STORAGE);
        if (storedHex && /^[0-9a-f]{64}$/i.test(storedHex)) {
          return await subtle.importKey(
            'raw',
            hexToBytes(storedHex),
            { name: 'AES-GCM' },
            false,
            ['encrypt', 'decrypt']
          );
        }

        const rawHex = this.generateRandomHex(32);
        window.localStorage.setItem(DEVICE_KEY_STORAGE, rawHex);
        return await subtle.importKey(
          'raw',
          hexToBytes(rawHex),
          { name: 'AES-GCM' },
          false,
          ['encrypt', 'decrypt']
        );
      }

      const ephemeralHex = this.generateRandomHex(32);
      return await subtle.importKey(
        'raw',
        hexToBytes(ephemeralHex),
        { name: 'AES-GCM' },
        false,
        ['encrypt', 'decrypt']
      );
    } catch (err) {
      this.logger?.warn('crypto', 'Web Crypto key initialization fallback', {
        reason: err instanceof Error ? err.message : 'unknown',
      });
      return null;
    }
  }
}
