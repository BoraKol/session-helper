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
import { extractClientIp, MemoryRateLimiter } from '../../server/rate-limit.js';
import { authenticateUserAccount } from '../../server/repositories.js';

interface LoginBody {
  email?: unknown;
  password?: unknown;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const loginRateLimiter = new MemoryRateLimiter(12, 5 * 60_000);

export async function POST(request: Request): Promise<Response> {
  if (!isAllowedOrigin(request)) {
    return errorResponse('Geçersiz istek kaynağı.', 403);
  }

  const ip = extractClientIp(request);
  const limit = loginRateLimiter.check(ip);
  if (!limit.allowed) {
    return errorResponse(
      `Çok fazla başarısız giriş denemesi yapıldı. Lütfen ${limit.retryAfterSec} saniye sonra tekrar deneyin.`,
      429,
      'RATE_LIMITED'
    );
  }

  try {
    const body = await readJsonBody<LoginBody>(request, 8_192);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!EMAIL_RE.test(email) || email.length > 160 || !password || password.length > 128) {
      return errorResponse('Geçerli bir e-posta adresi ve şifre gereklidir.', 400);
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
