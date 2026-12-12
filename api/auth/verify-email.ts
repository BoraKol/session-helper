import { DatabaseNotConfiguredError } from '../../server/db.js';
import { sendEmailVerificationEmail } from '../../server/email-service.js';
import { isResendConfigured } from '../../server/env.js';
import {
  errorResponse,
  getRequestSession,
  InvalidJsonError,
  isAllowedOrigin,
  jsonResponse,
  logServerError,
  PayloadTooLargeError,
  readJsonBody,
  resolvePublicOrigin,
} from '../../server/http.js';
import { extractClientIp, MemoryRateLimiter } from '../../server/rate-limit.js';
import {
  findUserById,
  issueAuthToken,
  verifyEmailTokenIdempotent,
} from '../../server/repositories.js';

interface VerifyEmailBody {
  action?: unknown;
  token?: unknown;
}

const verifyRateLimiter = new MemoryRateLimiter(6, 5 * 60_000);

export async function POST(request: Request): Promise<Response> {
  if (!isAllowedOrigin(request)) {
    return errorResponse('Geçersiz istek kaynağı.', 403);
  }

  const ip = extractClientIp(request);
  const limit = verifyRateLimiter.check(ip);
  if (!limit.allowed) {
    return errorResponse(
      `Çok fazla deneme yapıldı. Lütfen ${limit.retryAfterSec} saniye sonra tekrar deneyin.`,
      429,
      'RATE_LIMITED'
    );
  }

  try {
    const body = await readJsonBody<VerifyEmailBody>(request, 8_192);
    const action = typeof body.action === 'string' ? body.action : '';

    if (action === 'resend') {
      const session = getRequestSession(request);
      if (!session) {
        return errorResponse('Oturum açmanız gerekiyor.', 401, 'UNAUTHORIZED');
      }
      if (!isResendConfigured()) {
        return errorResponse(
          'E-posta doğrulama servisi henüz etkinleştirilmemiş.',
          503,
          'EMAIL_NOT_CONFIGURED'
        );
      }

      const user = await findUserById(session.sub);
      if (!user) {
        return errorResponse('Kullanıcı bulunamadı.', 404);
      }
      if (user.emailVerified) {
        return jsonResponse({
          ok: true,
          alreadyVerified: true,
          message: 'E-posta adresiniz zaten doğrulanmış.',
        });
      }

      const rawToken = await issueAuthToken({
        userId: user.id,
        purpose: 'email_verify',
        ttlMinutes: 24 * 60,
      });
      const verifyUrl = `${resolvePublicOrigin(request)}/?verifyToken=${encodeURIComponent(rawToken)}`;
      await sendEmailVerificationEmail({
        to: user.email,
        displayName: user.displayName,
        verifyUrl,
      });

      return jsonResponse({
        ok: true,
        message: 'Doğrulama bağlantısı e-posta adresinize gönderildi.',
      });
    }

    if (action === 'confirm') {
      const token = typeof body.token === 'string' ? body.token.trim() : '';
      if (token.length < 20 || token.length > 128) {
        return errorResponse(
          'E-posta doğrulama bağlantısı geçersiz.',
          400,
          'INVALID_TOKEN'
        );
      }

      const result = await verifyEmailTokenIdempotent(token);
      if (result.status === 'invalid') {
        return errorResponse(
          'Doğrulama bağlantısının süresi dolmuş veya geçersiz. Panelden yeni bir doğrulama e-postası isteyebilirsiniz.',
          400,
          'INVALID_TOKEN'
        );
      }

      return jsonResponse({
        ok: true,
        alreadyVerified: result.status === 'already_verified',
        user: result.user,
        message:
          result.status === 'already_verified'
            ? 'E-posta adresiniz zaten doğrulanmış.'
            : 'E-posta adresiniz başarıyla doğrulandı.',
      });
    }

    return errorResponse('Geçersiz işlem türü.', 400);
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
    logServerError('auth/verify-email', err);
    if (
      err instanceof Error &&
      /HTTP 403/i.test(err.message) &&
      /resend/i.test(err.message)
    ) {
      return errorResponse(
        'E-posta gönderim servisi şu an test modunda olduğu için yalnızca doğrulanmış yönetici e-postasına gönderim yapabiliyor. Tüm kullanıcılara gönderim için alan adı doğrulaması gerekir.',
        503,
        'EMAIL_SANDBOX_RESTRICTED'
      );
    }
    return errorResponse('E-posta doğrulama sırasında bir hata oluştu.', 500);
  }
}
