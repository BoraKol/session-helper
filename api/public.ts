import { DatabaseNotConfiguredError } from '../server/db.js';
import { sendBookingConfirmationEmail } from '../server/email-service.js';
import {
  isDatabaseConfigured,
  isGeminiConfigured,
  isResendConfigured,
} from '../server/env.js';
import { generateAdaptiveConciergeReply } from '../server/gemini-service.js';
import {
  errorResponse,
  InvalidJsonError,
  isAllowedOrigin,
  jsonResponse,
  logServerError,
  PayloadTooLargeError,
  readJsonBody,
} from '../server/http.js';
import {
  buildDeterministicPublicReply,
  buildPublicBookingRecords,
  computePublicSlotsForClinic,
  containsSensitiveMedicalTerms,
  extractPublicClinicDto,
  formatIstanbulDateLabel,
  formatPublicWorkingScheduleLabel,
  PUBLIC_CODE_RE,
} from '../server/public-scheduling.js';
import { extractClientIp, MemoryRateLimiter } from '../server/rate-limit.js';
import {
  findWorkspaceByPublicCode,
  saveWorkspaceWithOptimisticLock,
} from '../server/repositories.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

const publicReadLimiter = new MemoryRateLimiter(45, 60_000);
const publicChatLimiter = new MemoryRateLimiter(15, 5 * 60_000);
const publicBookLimiter = new MemoryRateLimiter(5, 15 * 60_000);
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

interface PublicPostBody {
  action?: unknown;
  code?: unknown;
  message?: unknown;
  transcript?: unknown;
  serviceId?: unknown;
  mode?: unknown;
  date?: unknown;
  startTime?: unknown;
  clientName?: unknown;
  clientPhone?: unknown;
  clientEmail?: unknown;
  kvkkConsent?: unknown;
  intakeAnswers?: unknown;
}

function findRawClinic(
  clinics: Array<Record<string, unknown>>,
  clinicId: string
): Record<string, unknown> | null {
  return (
    clinics.find((c) => typeof c.id === 'string' && c.id === clinicId) ?? null
  );
}

/**
 * GET /api/public?code=<publicCode>
 * Returns strictly Zero-PII public clinic profile & live 7-day available slots.
 * Zero login required; never exposes any client names, phones, emails, or logs.
 */
export async function GET(request: Request): Promise<Response> {
  const ip = extractClientIp(request);
  const limit = publicReadLimiter.check(ip);
  if (!limit.allowed) {
    return errorResponse(
      `Çok fazla istek gönderildi. Lütfen ${limit.retryAfterSec} saniye sonra tekrar deneyin.`,
      429,
      'RATE_LIMITED'
    );
  }

  const url = new URL(request.url);
  const code = (url.searchParams.get('code') || '').trim().toLowerCase();

  if (!PUBLIC_CODE_RE.test(code)) {
    return errorResponse(
      'Geçersiz klinik bağlantısı.',
      400,
      'INVALID_PUBLIC_CODE'
    );
  }

  if (!isDatabaseConfigured()) {
    return errorResponse(
      'Canlı veritabanı henüz yapılandırılmamış.',
      503,
      'DB_NOT_CONFIGURED'
    );
  }

  try {
    const found = await findWorkspaceByPublicCode(code);
    if (!found) {
      return errorResponse(
        'Bu klinik sayfası bulunamadı veya yayından kaldırılmış.',
        404,
        'CLINIC_NOT_FOUND'
      );
    }

    const rawClinic = findRawClinic(found.snapshot.clinics ?? [], found.clinicId);
    if (!rawClinic) {
      return errorResponse(
        'Bu klinik sayfası bulunamadı veya yayından kaldırılmış.',
        404,
        'CLINIC_NOT_FOUND'
      );
    }

    const clinic = extractPublicClinicDto(rawClinic, found.publicCode);
    const slotsByService = computePublicSlotsForClinic({
      clinic,
      clinicId: found.clinicId,
      allBookings: found.snapshot.bookings ?? [],
      days: 10,
    });

    return jsonResponse({
      ok: true,
      clinic,
      slotsByService,
      aiEnabled: isGeminiConfigured(),
    });
  } catch (err) {
    if (err instanceof DatabaseNotConfiguredError) {
      return errorResponse(err.message, 503, 'DB_NOT_CONFIGURED');
    }
    logServerError('public/get', err);
    return errorResponse('Klinik bilgileri yüklenirken bir hata oluştu.', 500);
  }
}

/**
 * POST /api/public
 * action: 'chat' -> 24/7 KVKK-guarded assistant reply (Adaptive Gemini >= 3.5-flash + deterministic fallback)
 * action: 'book' -> Verified, conflict-free real booking written straight to owner's Neon workspace
 */
export async function POST(request: Request): Promise<Response> {
  if (!isAllowedOrigin(request)) {
    return errorResponse('Geçersiz istek kaynağı.', 403);
  }

  if (!isDatabaseConfigured()) {
    return errorResponse(
      'Canlı veritabanı henüz yapılandırılmamış.',
      503,
      'DB_NOT_CONFIGURED'
    );
  }

  try {
    const body = await readJsonBody<PublicPostBody>(request, 12_288);
    const action = typeof body.action === 'string' ? body.action : '';
    const code =
      typeof body.code === 'string' ? body.code.trim().toLowerCase() : '';

    if (!PUBLIC_CODE_RE.test(code)) {
      return errorResponse(
        'Geçersiz klinik bağlantısı.',
        400,
        'INVALID_PUBLIC_CODE'
      );
    }

    const ip = extractClientIp(request);

    if (action === 'chat') {
      const limit = publicChatLimiter.check(ip);
      if (!limit.allowed) {
        return errorResponse(
          `Çok fazla mesaj gönderildi. Lütfen ${limit.retryAfterSec} saniye sonra tekrar deneyin.`,
          429,
          'RATE_LIMITED'
        );
      }

      const message =
        typeof body.message === 'string' ? body.message.trim().slice(0, 600) : '';
      if (!message) {
        return errorResponse('Lütfen bir mesaj yazın.', 400);
      }

      const found = await findWorkspaceByPublicCode(code);
      if (!found) {
        return errorResponse('Klinik bulunamadı.', 404, 'CLINIC_NOT_FOUND');
      }
      const rawClinic = findRawClinic(
        found.snapshot.clinics ?? [],
        found.clinicId
      );
      if (!rawClinic) {
        return errorResponse('Klinik bulunamadı.', 404, 'CLINIC_NOT_FOUND');
      }

      const clinic = extractPublicClinicDto(rawClinic, found.publicCode);
      const slotsByService = computePublicSlotsForClinic({
        clinic,
        clinicId: found.clinicId,
        allBookings: found.snapshot.bookings ?? [],
        days: 7,
      });

      // Deterministic KVKK medical boundary BEFORE any AI call
      if (containsSensitiveMedicalTerms(message)) {
        const guarded = buildDeterministicPublicReply({
          clinic,
          slotsByService,
          userMessage: message,
        });
        return jsonResponse({
          ok: true,
          reply: guarded,
          source: 'kvkk-guard',
        });
      }

      if (isGeminiConfigured()) {
        try {
          const primaryService = clinic.services[0];
          const primarySlots = (slotsByService[primaryService.id] ?? []).slice(
            0,
            4
          );
          const rawTranscript: Array<{ sender: 'client' | 'ai'; text: string }> =
            Array.isArray(body.transcript)
              ? body.transcript
                  .filter(
                    (t): t is { sender?: string; text?: string } =>
                      Boolean(t && typeof t === 'object')
                  )
                  .slice(-6)
                  .map((t) => ({
                    sender: t.sender === 'client' ? 'client' : 'ai',
                    text: String(t.text ?? '').slice(0, 240),
                  }))
              : [];

          const ai = await generateAdaptiveConciergeReply({
            businessName: clinic.businessName,
            sector: clinic.sector,
            practitionerName: clinic.practitionerName || 'Uzman',
            workingHoursLabel: formatPublicWorkingScheduleLabel(clinic),
            services: clinic.services.map((s) => ({
              name: s.name,
              durationMinutes: s.durationMinutes,
              modes:
                s.mode === 'Her İkisi'
                  ? ['Online', 'Yüz Yüze']
                  : [s.mode],
            })),
            availableSlots: primarySlots.map((d) => ({
              dateISO: d.date,
              dateLabel: d.dateLabel,
              times: d.times.slice(0, 6),
            })),
            recentTranscript: rawTranscript,
            userMessage: message,
          });

          if (ai.reply.replyText) {
            return jsonResponse({
              ok: true,
              reply: {
                replyText: ai.reply.replyText,
                suggestedDate: ai.reply.selectedDateISO ?? null,
                suggestedTime: ai.reply.selectedTimeHHMM ?? null,
                suggestedService: ai.reply.selectedServiceName ?? null,
                medicalGuardTriggered: false,
              },
              source: 'ai',
            });
          }
        } catch (aiErr) {
          logServerError('public/chat:gemini', aiErr);
        }
      }

      const fallback = buildDeterministicPublicReply({
        clinic,
        slotsByService,
        userMessage: message,
      });
      return jsonResponse({
        ok: true,
        reply: fallback,
        source: 'rules',
      });
    }

    if (action === 'book') {
      const limit = publicBookLimiter.check(ip);
      if (!limit.allowed) {
        return errorResponse(
          `Kısa sürede çok fazla randevu talebi gönderildi. Lütfen ${limit.retryAfterSec} saniye sonra tekrar deneyin.`,
          429,
          'RATE_LIMITED'
        );
      }

      if (body.kvkkConsent !== true) {
        return errorResponse(
          'Randevu oluşturabilmek için gizlilik ve iletişim onayını işaretlemeniz gerekir.',
          400,
          'CONSENT_REQUIRED'
        );
      }

      const clientName =
        typeof body.clientName === 'string' ? body.clientName.trim() : '';
      const clientPhone =
        typeof body.clientPhone === 'string'
          ? body.clientPhone.replace(/[^\d+]/g, '').trim()
          : '';
      const clientEmail =
        typeof body.clientEmail === 'string'
          ? body.clientEmail.trim().toLowerCase()
          : '';
      const serviceId =
        typeof body.serviceId === 'string' ? body.serviceId.trim() : '';
      const date = typeof body.date === 'string' ? body.date.trim() : '';
      const startTime =
        typeof body.startTime === 'string' ? body.startTime.trim() : '';
      const requestedMode =
        body.mode === 'Online' || body.mode === 'Yüz Yüze' ? body.mode : null;

      if (clientName.length < 2 || clientName.length > 80) {
        return errorResponse('Lütfen adınızı ve soyadınızı girin.', 400);
      }
      if (clientPhone.replace(/\D/g, '').length < 10) {
        return errorResponse(
          'Lütfen size ulaşabileceğimiz geçerli bir telefon numarası girin.',
          400
        );
      }
      if (clientEmail && (!EMAIL_RE.test(clientEmail) || clientEmail.length > 160)) {
        return errorResponse('Lütfen geçerli bir e-posta adresi girin.', 400);
      }
      if (!DATE_RE.test(date) || !TIME_RE.test(startTime)) {
        return errorResponse('Lütfen geçerli bir tarih ve saat seçin.', 400);
      }

      const intakeAnswers: Record<string, string> = {};
      if (body.intakeAnswers && typeof body.intakeAnswers === 'object') {
        for (const [k, v] of Object.entries(
          body.intakeAnswers as Record<string, unknown>
        ).slice(0, 4)) {
          const cleanKey = k.trim().slice(0, 40);
          if (!cleanKey || FORBIDDEN_KEYS.has(cleanKey)) continue;
          if (typeof v === 'string' && v.trim()) {
            if (containsSensitiveMedicalTerms(v)) {
              return errorResponse(
                'Gizliliğiniz gereği ön görüşme notlarında tanı, ilaç veya tıbbi detay paylaşılmamalıdır.',
                400,
                'MEDICAL_GUARD'
              );
            }
            intakeAnswers[cleanKey] = v.trim().slice(0, 240);
          }
        }
      }

      // Retry up to 5 times with randomized jitter if concurrent multi-IP bookings bump version
      for (let attempt = 0; attempt < 5; attempt++) {
        if (attempt > 0) {
          await new Promise((resolve) =>
            setTimeout(resolve, 20 * attempt + Math.floor(Math.random() * 35))
          );
        }
        const found = await findWorkspaceByPublicCode(code);
        if (!found) {
          return errorResponse('Klinik bulunamadı.', 404, 'CLINIC_NOT_FOUND');
        }
        const rawClinic = findRawClinic(
          found.snapshot.clinics ?? [],
          found.clinicId
        );
        if (!rawClinic) {
          return errorResponse('Klinik bulunamadı.', 404, 'CLINIC_NOT_FOUND');
        }

        const clinic = extractPublicClinicDto(rawClinic, found.publicCode);
        const service =
          clinic.services.find((s) => s.id === serviceId) ?? clinic.services[0];
        const mode: 'Online' | 'Yüz Yüze' =
          service.mode === 'Her İkisi'
            ? (requestedMode ?? 'Online')
            : service.mode;

        const slotsByService = computePublicSlotsForClinic({
          clinic,
          clinicId: found.clinicId,
          allBookings: found.snapshot.bookings ?? [],
          days: 10,
        });

        const matchingDay = (slotsByService[service.id] ?? []).find(
          (d) => d.date === date
        );
        if (!matchingDay || !matchingDay.times.includes(startTime)) {
          return errorResponse(
            'Seçtiğiniz saat az önce doldu veya çalışma saatleri dışında. Lütfen başka bir müsait saat seçin.',
            409,
            'SLOT_UNAVAILABLE'
          );
        }

        const { booking, auditLog } = buildPublicBookingRecords({
          clinic,
          clinicId: found.clinicId,
          service,
          mode,
          date,
          startTime,
          clientName,
          clientPhone,
          clientEmail: clientEmail || undefined,
          intakeAnswers,
        });

        const nextSnapshot = {
          ...found.snapshot,
          bookings: [booking, ...(found.snapshot.bookings ?? [])],
          auditLogs: [auditLog, ...(found.snapshot.auditLogs ?? [])],
          updatedAt: new Date().toISOString(),
        };

        const committed = await saveWorkspaceWithOptimisticLock(
          found.ownerId,
          found.version,
          nextSnapshot
        );

        if (committed) {
          let emailConfirmationSent = false;
          if (clientEmail && isResendConfigured()) {
            try {
              const sent = await sendBookingConfirmationEmail({
                to: clientEmail,
                businessName: clinic.businessName,
                practitionerName: clinic.practitionerName || 'Uzman',
                serviceName: service.name,
                bookingCode: booking.bookingCode,
                dateLabel: formatIstanbulDateLabel(date),
                startTime,
                endTime: booking.endTime,
                mode,
                meetingLink: booking.meetingLink,
              });
              emailConfirmationSent = sent.sent;
            } catch (emailErr) {
              logServerError('public/book:confirmation-email', emailErr);
            }
          }

          return jsonResponse(
            {
              ok: true,
              booking: {
                bookingCode: booking.bookingCode,
                serviceName: booking.serviceName,
                mode: booking.mode,
                date: booking.date,
                dateLabel: formatIstanbulDateLabel(booking.date),
                startTime: booking.startTime,
                endTime: booking.endTime,
                durationMinutes: service.durationMinutes,
                meetingLink: booking.meetingLink,
                businessName: clinic.businessName,
                practitionerName: clinic.practitionerName,
                whatsappPhone: clinic.whatsappPhone,
                emailConfirmationSent,
              },
            },
            201
          );
        }
      }

      return errorResponse(
        'Takvim güncellenirken çakışma oluştu. Lütfen tekrar deneyin.',
        409,
        'CONFLICT_RETRY'
      );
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
    logServerError('public/post', err);
    return errorResponse('İşlem sırasında bir hata oluştu.', 500);
  }
}
