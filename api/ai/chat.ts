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
import { containsSensitiveMedicalTerms } from '../../server/public-scheduling.js';
import { extractClientIp, MemoryRateLimiter } from '../../server/rate-limit.js';

const MAX_AI_REQUEST_BYTES = 24 * 1024;
const aiRateLimiter = new MemoryRateLimiter(20, 60_000);

function validatePayload(raw: unknown): AiChatRequestPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (
    typeof p.businessName !== 'string' ||
    typeof p.userMessage !== 'string' ||
    !p.userMessage.trim()
  ) {
    return null;
  }

  const services: AiChatRequestPayload['services'] = Array.isArray(p.services)
    ? p.services
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .slice(0, 10)
        .map((s) => ({
          name: String(s.name ?? '').trim().slice(0, 80) || 'Görüşme',
          durationMinutes: Math.min(
            180,
            Math.max(10, Math.round(Number(s.durationMinutes) || 30))
          ),
          modes: Array.isArray(s.modes)
            ? s.modes
                .filter((m): m is string => typeof m === 'string')
                .slice(0, 3)
                .map((m) => m.slice(0, 20))
            : ['Online'],
        }))
    : [];

  const availableSlots: AiChatRequestPayload['availableSlots'] = Array.isArray(
    p.availableSlots
  )
    ? p.availableSlots
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .slice(0, 5)
        .map((s) => ({
          dateISO: String(s.dateISO ?? '').trim().slice(0, 16),
          dateLabel: String(s.dateLabel ?? '').trim().slice(0, 40),
          times: Array.isArray(s.times)
            ? s.times
                .filter((t): t is string => typeof t === 'string')
                .slice(0, 12)
                .map((t) => t.trim().slice(0, 10))
            : [],
        }))
    : [];

  const recentTranscript: AiChatRequestPayload['recentTranscript'] =
    Array.isArray(p.recentTranscript)
      ? p.recentTranscript
          .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
          .slice(-8)
          .map((t) => ({
            sender: t.sender === 'client' ? 'client' : 'ai',
            text: String(t.text ?? '').trim().slice(0, 320),
          }))
      : [];

  let pendingBooking: AiChatRequestPayload['pendingBooking'];
  if (p.pendingBooking && typeof p.pendingBooking === 'object') {
    const pb = p.pendingBooking as Record<string, unknown>;
    pendingBooking = {
      ...(typeof pb.serviceName === 'string'
        ? { serviceName: pb.serviceName.trim().slice(0, 80) }
        : {}),
      ...(typeof pb.mode === 'string'
        ? { mode: pb.mode.trim().slice(0, 24) }
        : {}),
      ...(typeof pb.dateISO === 'string'
        ? { dateISO: pb.dateISO.trim().slice(0, 16) }
        : {}),
      ...(typeof pb.startTime === 'string'
        ? { startTime: pb.startTime.trim().slice(0, 10) }
        : {}),
    };
  }

  return {
    businessName: p.businessName.trim().slice(0, 120),
    sector: typeof p.sector === 'string' ? p.sector.trim().slice(0, 40) : 'custom',
    practitionerName:
      typeof p.practitionerName === 'string'
        ? p.practitionerName.trim().slice(0, 120)
        : 'Uzman',
    workingHoursLabel:
      typeof p.workingHoursLabel === 'string'
        ? p.workingHoursLabel.trim().slice(0, 120)
        : '09:00 - 18:00',
    services,
    availableSlots,
    recentTranscript,
    userMessage: p.userMessage.trim().slice(0, 800),
    pendingBooking,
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

    // Mandatory server-side KVKK medical guardrail before any external AI call
    if (containsSensitiveMedicalTerms(payload.userMessage)) {
      return jsonResponse({
        fallback: true,
        reason: 'MEDICAL_GUARD',
      });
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
