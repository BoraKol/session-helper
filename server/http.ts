import { verifySessionToken } from './crypto.js';
import { getSessionSecret, isProductionRuntime } from './env.js';
import type { SessionTokenPayload } from './types.js';

export const SESSION_COOKIE_NAME = 'sh_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 days

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      ...extraHeaders,
    },
  });
}

export function errorResponse(
  message: string,
  status: number,
  code?: string
): Response {
  return jsonResponse({ error: message, ...(code ? { code } : {}) }, status);
}

export class PayloadTooLargeError extends Error {
  constructor() {
    super('İstek boyutu izin verilen sınırı aşıyor.');
    this.name = 'PayloadTooLargeError';
  }
}

export class InvalidJsonError extends Error {
  constructor() {
    super('Geçersiz JSON istek gövdesi.');
    this.name = 'InvalidJsonError';
  }
}

export async function readJsonBody<T>(
  request: Request,
  maxBytes = 32_768
): Promise<T> {
  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    throw new PayloadTooLargeError();
  }
  if (!raw.trim()) {
    throw new InvalidJsonError();
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new InvalidJsonError();
  }
}

export function parseCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  const pairs = header.split(';');
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function isSecureRequest(request: Request): boolean {
  if (isProductionRuntime()) return true;
  const proto = request.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();
  if (proto === 'https') return true;
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function resolvePublicOrigin(request: Request): string {
  const url = new URL(request.url);
  const proto =
    request.headers
      .get('x-forwarded-proto')
      ?.split(',')[0]
      ?.trim()
      .toLowerCase() || url.protocol.replace(':', '');
  const host =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host')?.split(',')[0]?.trim() ||
    url.host;
  return `${proto}://${host}`;
}

export function buildSessionCookie(token: string, secure: boolean): string {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
  ];
  if (secure) attrs.push('Secure');
  return attrs.join('; ');
}

export function buildClearSessionCookie(secure: boolean): string {
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (secure) attrs.push('Secure');
  return attrs.join('; ');
}

export function getRequestSession(request: Request): SessionTokenPayload | null {
  const token = parseCookie(request, SESSION_COOKIE_NAME);
  if (!token) return null;
  return verifySessionToken(token, getSessionSecret());
}

/**
 * Lightweight same-origin check for mutating cookie-authenticated requests.
 */
export function isAllowedOrigin(request: Request): boolean {
  const fetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (fetchSite === 'cross-site') {
    return false;
  }

  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    const parsedOrigin = new URL(origin);
    const parsedReq = new URL(request.url);
    if (parsedOrigin.origin === parsedReq.origin) return true;
    const forwardedHost = request.headers
      .get('x-forwarded-host')
      ?.split(',')[0]
      ?.trim();
    if (forwardedHost && parsedOrigin.host === forwardedHost) return true;
    const directHost = request.headers.get('host')?.split(',')[0]?.trim();
    if (directHost && parsedOrigin.host === directHost) return true;
    return false;
  } catch {
    return false;
  }
}

export function sanitizeLogMessage(raw: string): string {
  return raw
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, 'postgresql://[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/\bre_[A-Za-z0-9_]{12,}\b/g, 're_[REDACTED]')
    .replace(/\bAIza[A-Za-z0-9_-]{20,}\b/g, 'AIza[REDACTED]')
    .replace(/([?&](?:key|token|secret|password|verify_token)=)[^&\s"'`]+/gi, '$1[REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/(?:\+?90|0)?\s*5\d{2}[\s.-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}/g, '[REDACTED_PHONE]')
    .slice(0, 500);
}

export function logServerError(scope: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[SessionHelper:api:${scope}]`, sanitizeLogMessage(message));
}
