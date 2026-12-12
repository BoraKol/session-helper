import { DatabaseNotConfiguredError } from '../../server/db.js';
import { sendPasswordResetEmail } from '../../server/email-service.js';
import { isResendConfigured } from '../../server/env.js';
import {
  errorResponse,
  InvalidJsonError,
  isAllowedOrigin,
  jsonResponse,
  logServerError,
  PayloadTooLargeError,
  readJsonBody,
} from '../../server/http.js';
import { extractClientIp, MemoryRateLimiter } from '../../server/rate-limit.js';
import {
  consumeAuthToken,
  findUserByEmail,
  issueAuthToken,
  updateUserPassword,
} from '../../server/repositories.js';

interface PasswordResetBody {
  action?: unknown;
  email?: unknown;
  token?: unknown;
  newPassword?: unknown;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const resetRateLimiter = new MemoryRateLimiter(6, 5 * 60_000);

function getPublicOrigin(request: Request): string {
  const url = new URL(request.url);
  const proto =
    request.headers.get('x-forwarded-proto') || url.protocol.replace(':', '');
  const host = request.headers.get('x-forwarded-host') || url.host;
  return `${proto}://${host}`;
}

export async function POST(request: Request): Promise<Response> {
  if (!isAllowedOrigin(request)) {
    return errorResponse('Geçersiz istek kaynağı.', 403);
  }

  const ip = extractClientIp(request);
  const limit = resetRateLimiter.check(ip);
  if (!limit.allowed) {
    return errorResponse(
      `Çok fazla deneme yapıldı. Lütfen ${limit.retryAfterSec} saniye sonra tekrar deneyin.`,
      429,
      'RATE_LIMITED'
    );
  }

  try {
    const body = await readJsonBody<PasswordResetBody>(request, 8_192);
    const action = typeof body.action === 'string' ? body.action : '';

    if (action === 'request') {
      if (!isResendConfigured()) {
        return errorResponse(
          'E-posta gönderim servisi henüz yapılandırılmamış. Lütfen yöneticiyle iletişime geçin.',
          503,
          'EMAIL_NOT_CONFIGURED'
        );
      }

      const email =
        typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!EMAIL_RE.test(email) || email.length > 160) {
        return errorResponse('Lütfen geçerli bir e-posta adresi girin.', 400);
      }

      const user = await findUserByEmail(email);
      if (user) {
        const rawToken = await issueAuthToken({
          userId: user.id,
          purpose: 'password_reset',
          ttlMinutes: 30,
        });
        const resetUrl = `${getPublicOrigin(request)}/?resetToken=${encodeURIComponent(rawToken)}`;
        await sendPasswordResetEmail({
          to: user.email,
          displayName: user.displayName,
          resetUrl,
        });
      }

      // Generic response prevents account enumeration
      return jsonResponse({
        ok: true,
        message:
          'Bu e-posta adresine kayıtlı bir hesap varsa şifre sıfırlama bağlantısı gönderildi.',
      });
    }

    if (action === 'confirm') {
      const token = typeof body.token === 'string' ? body.token.trim() : '';
      const newPassword =
        typeof body.newPassword === 'string' ? body.newPassword : '';

      if (token.length < 20 || token.length > 128) {
        return errorResponse(
          'Şifre sıfırlama bağlantısı geçersiz veya süresi dolmuş.',
          400,
          'INVALID_TOKEN'
        );
      }
      if (newPassword.length < 6 || newPassword.length > 128) {
        return errorResponse(
          'Yeni şifreniz en az 6, en fazla 128 karakter olmalıdır.',
          400
        );
      }

      const userId = await consumeAuthToken({
        rawToken: token,
        purpose: 'password_reset',
      });
      if (!userId) {
        return errorResponse(
          'Şifre sıfırlama bağlantısının süresi dolmuş veya daha önce kullanılmış.',
          400,
          'INVALID_TOKEN'
        );
      }

      await updateUserPassword(userId, newPassword);
      return jsonResponse({
        ok: true,
        message: 'Şifreniz başarıyla güncellendi. Yeni şifrenizle giriş yapabilirsiniz.',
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
    logServerError('auth/password-reset', err);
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
    return errorResponse(
      'Şifre sıfırlama işlemi sırasında bir hata oluştu.',
      500
    );
  }
}
