import { isGeminiConfigured } from '../../server/env.js';
import {
  generateAdaptiveConciergeReply,
  type AiChatRequestPayload,
} from '../../server/gemini-service.js';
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

const MAX_AI_REQUEST_BYTES = 32 * 1024;
const aiRateLimiter = new MemoryRateLimiter(25, 60_000);

function validatePayload(raw: unknown): AiChatRequestPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<AiChatRequestPayload>;
  if (
    typeof p.businessName !== 'string' ||
    typeof p.userMessage !== 'string' ||
    !p.userMessage.trim()
  ) {
    return null;
  }

  return {
    businessName: p.businessName.slice(0, 120),
    sector: typeof p.sector === 'string' ? p.sector.slice(0, 40) : 'custom',
    practitionerName:
      typeof p.practitionerName === 'string'
        ? p.practitionerName.slice(0, 120)
        : 'Uzman',
    workingHoursLabel:
      typeof p.workingHoursLabel === 'string'
        ? p.workingHoursLabel.slice(0, 120)
        : '09:00 - 18:00',
    services: Array.isArray(p.services) ? p.services.slice(0, 12) : [],
    availableSlots: Array.isArray(p.availableSlots)
      ? p.availableSlots.slice(0, 5)
      : [],
    recentTranscript: Array.isArray(p.recentTranscript)
      ? p.recentTranscript.slice(-8)
      : [],
    userMessage: p.userMessage.trim().slice(0, 1000),
    pendingBooking:
      p.pendingBooking && typeof p.pendingBooking === 'object'
        ? p.pendingBooking
        : undefined,
  };
}

export async function POST(request: Request): Promise<Response> {
  if (!isAllowedOrigin(request)) {
    return errorResponse('Geçersiz istek kaynağı.', 403);
  }

  if (!isGeminiConfigured()) {
    return jsonResponse({
      fallback: true,
      reason: 'AI_NOT_CONFIGURED',
    });
  }

  const clientIp = extractClientIp(request);
  const limit = aiRateLimiter.check(clientIp);
  if (!limit.allowed) {
    return jsonResponse(
      {
        fallback: true,
        reason: 'RATE_LIMITED',
        retryAfterSec: limit.retryAfterSec,
      },
      200,
      { 'Retry-After': String(limit.retryAfterSec) }
    );
  }

  try {
    const raw = await readJsonBody<unknown>(request, MAX_AI_REQUEST_BYTES);
    const payload = validatePayload(raw);
    if (!payload) {
      return errorResponse('Geçersiz yapay zeka sohbet isteği.', 400);
    }

    const result = await generateAdaptiveConciergeReply(payload);
    return jsonResponse({
      fallback: false,
      reply: result.reply,
      meta: {
        modelUsed: result.modelUsed,
        loadLevel: result.loadLevel,
        attemptedModels: result.attemptedModels,
        latencyMs: result.latencyMs,
      },
    });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return errorResponse(err.message, 413);
    }
    if (err instanceof InvalidJsonError) {
      return errorResponse(err.message, 400);
    }
    logServerError('ai/chat', err);
    return jsonResponse({
      fallback: true,
      reason: 'UPSTREAM_BUSY',
    });
  }
}
