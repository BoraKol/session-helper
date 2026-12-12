import { DatabaseNotConfiguredError } from '../../server/db.js';
import {
  buildClearSessionCookie,
  errorResponse,
  getRequestSession,
  isSecureRequest,
  jsonResponse,
  logServerError,
} from '../../server/http.js';
import { findUserById, toPublicUser } from '../../server/repositories.js';

export async function GET(request: Request): Promise<Response> {
  const session = getRequestSession(request);
  if (!session) {
    return jsonResponse({ user: null });
  }

  try {
    const record = await findUserById(session.sub);
    if (!record) {
      return jsonResponse({ user: null }, 200, {
        'Set-Cookie': buildClearSessionCookie(isSecureRequest(request)),
      });
    }
    return jsonResponse({ user: toPublicUser(record) });
  } catch (err) {
    if (err instanceof DatabaseNotConfiguredError) {
      return errorResponse(err.message, 503, 'DB_NOT_CONFIGURED');
    }
    logServerError('auth/me', err);
    return errorResponse('Oturum doğrulanırken sunucu hatası oluştu.', 500);
  }
}
