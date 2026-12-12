import {
  buildClearSessionCookie,
  errorResponse,
  isAllowedOrigin,
  isSecureRequest,
  jsonResponse,
} from '../../server/http.js';

export async function POST(request: Request): Promise<Response> {
  if (!isAllowedOrigin(request)) {
    return errorResponse('Geçersiz istek kaynağı.', 403);
  }

  return jsonResponse({ ok: true }, 200, {
    'Set-Cookie': buildClearSessionCookie(isSecureRequest(request)),
  });
}
