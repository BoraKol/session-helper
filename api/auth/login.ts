import { signSessionToken } from '../../server/crypto.js';
import { DatabaseNotConfiguredError } from '../../server/db.js';
import { getSessionSecret } from '../../server/env.js';
import {
  buildSessionCookie,
  errorResponse,
  InvalidJsonError,
  isAllowedOrigin,
  isSecureRequest,
  jsonResponse,
  logServerError,
  PayloadTooLargeError,
  readJsonBody,
} from '../../server/http.js';
import { authenticateUserAccount } from '../../server/repositories.js';

interface LoginBody {
  email?: unknown;
  password?: unknown;
}

export async function POST(request: Request): Promise<Response> {
  if (!isAllowedOrigin(request)) {
    return errorResponse('Geçersiz istek kaynağı.', 403);
  }

  try {
    const body = await readJsonBody<LoginBody>(request, 8_192);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      return errorResponse('E-posta adresi ve şifre gereklidir.', 400);
    }

    const user = await authenticateUserAccount({ email, password });
    if (!user) {
      return errorResponse(
        'E-posta adresi veya şifre hatalı. Lütfen bilgilerinizi kontrol edin.',
        401,
        'INVALID_CREDENTIALS'
      );
    }

    const token = signSessionToken(
      { sub: user.id, email: user.email, name: user.displayName },
      getSessionSecret()
    );

    return jsonResponse({ user }, 200, {
      'Set-Cookie': buildSessionCookie(token, isSecureRequest(request)),
    });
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
    logServerError('auth/login', err);
    return errorResponse('Giriş yapılırken sunucu hatası oluştu.', 500);
  }
}
