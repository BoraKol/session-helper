import { signSessionToken } from '../../server/crypto.js';
import { DatabaseNotConfiguredError } from '../../server/db.js';
import { sendEmailVerificationEmail } from '../../server/email-service.js';
import { getSessionSecret, isResendConfigured } from '../../server/env.js';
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
  resolvePublicOrigin,
} from '../../server/http.js';
import { extractClientIp, MemoryRateLimiter } from '../../server/rate-limit.js';
import {
  DuplicateEmailError,
  issueAuthToken,
  registerUserAccount,
} from '../../server/repositories.js';

interface RegisterBody {
  email?: unknown;
  password?: unknown;
  displayName?: unknown;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const registerRateLimiter = new MemoryRateLimiter(8, 10 * 60_000);

export async function POST(request: Request): Promise<Response> {
  if (!isAllowedOrigin(request)) {
    return errorResponse('Geçersiz istek kaynağı.', 403);
  }

  const ip = extractClientIp(request);
  const limit = registerRateLimiter.check(ip);
  if (!limit.allowed) {
    return errorResponse(
      `Çok fazla kayıt denemesi yapıldı. Lütfen ${limit.retryAfterSec} saniye sonra tekrar deneyin.`,
      429,
      'RATE_LIMITED'
    );
  }

  try {
    const body = await readJsonBody<RegisterBody>(request, 8_192);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const displayName =
      typeof body.displayName === 'string' ? body.displayName.trim() : '';

    if (!EMAIL_RE.test(email) || email.length > 160) {
      return errorResponse('Lütfen geçerli bir e-posta adresi girin.', 400);
    }
    if (password.length < 6 || password.length > 128) {
      return errorResponse('Şifreniz en az 6, en fazla 128 karakter olmalıdır.', 400);
    }
    if (displayName.length < 2 || displayName.length > 80) {
      return errorResponse('Lütfen adınızı ve soyadınızı girin.', 400);
    }

    const user = await registerUserAccount({ email, password, displayName });
    const token = signSessionToken(
      { sub: user.id, email: user.email, name: user.displayName },
      getSessionSecret()
    );

    let verificationSent = false;
    if (isResendConfigured()) {
      try {
        const verifyToken = await issueAuthToken({
          userId: user.id,
          purpose: 'email_verify',
          ttlMinutes: 24 * 60,
        });
        const verifyUrl = `${resolvePublicOrigin(request)}/?verifyToken=${encodeURIComponent(verifyToken)}`;
        const sent = await sendEmailVerificationEmail({
          to: user.email,
          displayName: user.displayName,
          verifyUrl,
        });
        verificationSent = sent.sent;
      } catch (emailErr) {
        logServerError('auth/register:verify-email', emailErr);
      }
    }

    return jsonResponse({ user, verificationSent }, 201, {
      'Set-Cookie': buildSessionCookie(token, isSecureRequest(request)),
    });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return errorResponse(err.message, 413);
    }
    if (err instanceof InvalidJsonError) {
      return errorResponse(err.message, 400);
    }
    if (err instanceof DuplicateEmailError) {
      return errorResponse(err.message, 409, 'EMAIL_EXISTS');
    }
    if (err instanceof DatabaseNotConfiguredError) {
      return errorResponse(err.message, 503, 'DB_NOT_CONFIGURED');
    }
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '23505') {
      return errorResponse(
        'Bu e-posta adresiyle kayıtlı bir hesap zaten var.',
        409,
        'EMAIL_EXISTS'
      );
    }
    logServerError('auth/register', err);
    return errorResponse('Hesap oluşturulurken sunucu hatası oluştu.', 500);
  }
}
