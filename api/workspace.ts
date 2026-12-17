import { DatabaseNotConfiguredError } from '../server/db.js';
import {
  errorResponse,
  getRequestSession,
  InvalidJsonError,
  isAllowedOrigin,
  jsonResponse,
  logServerError,
  PayloadTooLargeError,
  readJsonBody,
} from '../server/http.js';
import { MemoryRateLimiter } from '../server/rate-limit.js';
import {
  deleteUserWorkspace,
  loadUserWorkspace,
  saveUserWorkspace,
} from '../server/repositories.js';
import type { WorkspacePayloadDto } from '../server/types.js';

const MAX_WORKSPACE_BYTES = 512 * 1024; // 512 KB cap protects free tier storage
const workspaceWriteLimiter = new MemoryRateLimiter(60, 60_000);

function isValidSnapshot(value: unknown): value is WorkspacePayloadDto {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Partial<WorkspacePayloadDto>;
  return (
    Array.isArray(obj.clinics) &&
    Boolean(obj.pointers) &&
    typeof obj.pointers === 'object' &&
    !Array.isArray(obj.pointers)
  );
}

export async function GET(request: Request): Promise<Response> {
  const session = getRequestSession(request);
  if (!session) {
    return errorResponse('Bu işlem için oturum açmanız gerekiyor.', 401, 'UNAUTHORIZED');
  }

  const limit = workspaceWriteLimiter.check(session.sub);
  if (!limit.allowed) {
    return errorResponse(
      `Çok sık istek gönderildi. Lütfen ${limit.retryAfterSec} saniye bekleyin.`,
      429,
      'RATE_LIMITED'
    );
  }

  try {
    const result = await loadUserWorkspace(session.sub);
    return jsonResponse({
      snapshot: result?.snapshot ?? null,
      version: result?.version ?? 0,
    });
  } catch (err) {
    if (err instanceof DatabaseNotConfiguredError) {
      return errorResponse(err.message, 503, 'DB_NOT_CONFIGURED');
    }
    logServerError('workspace/get', err);
    return errorResponse('Çalışma alanı verileri yüklenemedi.', 500);
  }
}

export async function PUT(request: Request): Promise<Response> {
  if (!isAllowedOrigin(request)) {
    return errorResponse('Geçersiz istek kaynağı.', 403);
  }

  const session = getRequestSession(request);
  if (!session) {
    return errorResponse('Bu işlem için oturum açmanız gerekiyor.', 401, 'UNAUTHORIZED');
  }

  const limit = workspaceWriteLimiter.check(session.sub);
  if (!limit.allowed) {
    return errorResponse(
      `Çok sık kaydetme isteği gönderildi. Lütfen ${limit.retryAfterSec} saniye bekleyin.`,
      429,
      'RATE_LIMITED'
    );
  }

  try {
    const body = await readJsonBody<{
      snapshot?: unknown;
      baseVersion?: unknown;
      knownBookingIds?: unknown;
      knownSessionIds?: unknown;
      knownReminderIds?: unknown;
    }>(request, MAX_WORKSPACE_BYTES);

    if (!isValidSnapshot(body.snapshot)) {
      return errorResponse('Geçersiz çalışma alanı veri formatı.', 400);
    }

    const toStringIds = (val: unknown, max: number): string[] | undefined => {
      if (!Array.isArray(val)) return undefined;
      return val
        .filter((item): item is string => typeof item === 'string' && item.length <= 80)
        .slice(0, max);
    };

    const baseVersion =
      typeof body.baseVersion === 'number' &&
      Number.isInteger(body.baseVersion) &&
      body.baseVersion >= 1
        ? body.baseVersion
        : undefined;

    // Strict owner isolation: always bind ownerId from verified HttpOnly session
    const saved = await saveUserWorkspace(session.sub, body.snapshot, {
      baseVersion,
      knownBookingIds: toStringIds(body.knownBookingIds, 150),
      knownSessionIds: toStringIds(body.knownSessionIds, 60),
      knownReminderIds: toStringIds(body.knownReminderIds, 150),
    });
    return jsonResponse({ ok: true, ...saved });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return errorResponse(err.message, 413);
    }
    if (err instanceof InvalidJsonError) {
      return errorResponse(err.message, 400);
    }
    if (err instanceof DatabaseNotConfiguredError) {
      return errorResponse(err.message, 503, 'DB_NOT_CONFIGURED');
    }
    logServerError('workspace/put', err);
    return errorResponse('Çalışma alanı verileri kaydedilemedi.', 500);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  if (!isAllowedOrigin(request)) {
    return errorResponse('Geçersiz istek kaynağı.', 403);
  }

  const session = getRequestSession(request);
  if (!session) {
    return errorResponse('Bu işlem için oturum açmanız gerekiyor.', 401, 'UNAUTHORIZED');
  }

  const limit = workspaceWriteLimiter.check(session.sub);
  if (!limit.allowed) {
    return errorResponse(
      `Çok sık kaydetme isteği gönderildi. Lütfen ${limit.retryAfterSec} saniye bekleyin.`,
      429,
      'RATE_LIMITED'
    );
  }

  try {
    await deleteUserWorkspace(session.sub);
    return jsonResponse({ ok: true });
  } catch (err) {
    if (err instanceof DatabaseNotConfiguredError) {
      return errorResponse(err.message, 503, 'DB_NOT_CONFIGURED');
    }
    logServerError('workspace/delete', err);
    return errorResponse('Çalışma alanı verileri silinemedi.', 500);
  }
}
