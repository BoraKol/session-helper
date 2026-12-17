import type {
  BookingCardPayload,
  BookingRecord,
  BusinessConfig,
  ChatSession,
  ServiceItem,
  ServiceMode,
  SmsQueueItem,
  SmsQueueSummary,
  SmsReminderRecord,
  TimelineRow,
} from '@/domain/entities';
import type {
  AiLoadLevel,
  ConciergeProcessInput,
  ConciergeProcessResult,
  IComputeEngine,
  ILogger,
  PractitionerMetrics,
} from '@/domain/ports';
import {
  createZeroPiiBooking,
  detectSensitiveMedicalContent,
  formatWorkingDaysLabelTR,
  generateSafeId,
  getAvailableSlots,
  getLunchBreakRange,
  getUpcomingDates,
  isClinicOpenOnDate,
  isErasureCommand,
  isExplicitConsent,
  shortHashRef,
} from '@/domain/services';
import type { BackendClient } from '@/infrastructure/api/backend-client';

interface AiApiResponse {
  fallback: boolean;
  reason?: string;
  reply?: {
    replyText: string;
    selectedServiceName?: string;
    selectedMode?: 'Online' | 'Yüz Yüze';
    selectedDateISO?: string;
    selectedTimeHHMM?: string;
    detectedClientName?: string;
    wantsBookingConfirmation?: boolean;
  };
  meta?: {
    modelUsed: string;
    loadLevel: AiLoadLevel;
    attemptedModels: string[];
    latencyMs: number;
  };
}

function expandServiceModes(mode: ServiceMode): Array<'Online' | 'Yüz Yüze'> {
  if (mode === 'Her İkisi') return ['Online', 'Yüz Yüze'];
  return [mode];
}

function toBookingCard(booking: BookingRecord): BookingCardPayload {
  return {
    bookingCode: booking.bookingCode,
    serviceName: booking.serviceName,
    mode: booking.mode,
    date: booking.date,
    startTime: booking.startTime,
    endTime: booking.endTime,
    meetingLink: booking.meetingLink,
    zeroPiiCalendarTitle: booking.zeroPiiCalendarTitle,
  };
}

function formatDateLabelTR(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'long',
    weekday: 'short',
  });
}

function findMatchingService(
  config: BusinessConfig,
  requestedName?: string
): ServiceItem {
  if (requestedName) {
    const lower = requestedName.toLocaleLowerCase('tr-TR');
    const exact = config.services.find(
      (s) => s.name.toLocaleLowerCase('tr-TR') === lower
    );
    if (exact) return exact;
    const partial = config.services.find((s) =>
      s.name.toLocaleLowerCase('tr-TR').includes(lower)
    );
    if (partial) return partial;
  }
  return config.services[0];
}

function loadLabelTR(level: AiLoadLevel): string {
  if (level === 'high') return 'Yüksek Yoğunluk';
  if (level === 'medium') return 'Orta Yoğunluk';
  return 'Düşük Yoğunluk';
}

/**
 * Decorator / Strategy Facade over Dedicated Web Worker Compute Engine:
 * - Offloads metrics, SMS queue, timelines, and fallback NLP to the Web Worker (UI stays 60fps).
 * - When Vercel /api/ai/chat (Adaptive Gemini >= 3.5-flash) is active, enhances eligible
 *   consented non-medical turns with natural Turkish LLM responses grounded on deterministic slots.
 * - Falls back seamlessly to the Web Worker engine on quota limits, offline mode, or missing key.
 */
export class HybridComputeEngine implements IComputeEngine {
  private readonly worker: IComputeEngine;
  private readonly backend: BackendClient;
  private readonly logger: ILogger;

  constructor(
    worker: IComputeEngine,
    backend: BackendClient,
    logger: ILogger
  ) {
    this.worker = worker;
    this.backend = backend;
    this.logger = logger;
  }

  public get mode(): 'worker' | 'main-fallback' {
    return this.worker.mode;
  }

  public async processClientMessage(
    input: ConciergeProcessInput
  ): Promise<ConciergeProcessResult> {
    // 1. Always run deterministic Worker pipeline first (fast, KVKK & slot authority)
    const workerResult = await this.worker.processClientMessage(input);

    // 2. Hard KVKK / clinical / takeover guardrails: NEVER forward protected turns to external LLM
    if (!this.isEligibleForGemini(input, workerResult)) {
      return workerResult;
    }

    await this.backend.resolveMode();
    if (!this.backend.aiStatus.enabled) {
      return workerResult;
    }

    // 3. Build strictly anonymized, slot-grounded context for adaptive Gemini router
    const baseDate = input.nowISO ? new Date(input.nowISO) : new Date();
    const upcomingDates = getUpcomingDates(7, baseDate)
      .filter((dateISO) => isClinicOpenOnDate(input.config, dateISO))
      .slice(0, 4);
    const defaultDuration = input.config.services[0]?.durationMinutes ?? 45;

    const availableSlots = upcomingDates.map((dateISO) => ({
      dateISO,
      dateLabel: formatDateLabelTR(dateISO),
      times: getAvailableSlots({
        config: input.config,
        date: dateISO,
        durationMinutes: defaultDuration,
        existingBookings: input.bookings,
      }).map((slot) => slot.startTime),
    }));

    const lunch = getLunchBreakRange(input.config);
    const workingHoursLabel = `${formatWorkingDaysLabelTR(input.config.workingDays)} · ${input.config.workStart} - ${input.config.workEnd}${
      lunch ? ` (Öğle arası ${lunch.startLabel}–${lunch.endLabel})` : ''
    }`;

    const recentTranscript = input.session.messages
      .filter((m) => m.sender === 'client' || m.sender === 'ai')
      .slice(-8)
      .map((m) => ({
        sender: m.sender === 'client' ? ('client' as const) : ('ai' as const),
        text: m.text,
      }));

    try {
      const aiRes = await this.backend.requestJson<AiApiResponse>(
        '/api/ai/chat',
        {
          method: 'POST',
          body: JSON.stringify({
            businessName: input.config.businessName,
            sector: input.config.sector,
            practitionerName: input.config.practitionerName,
            workingHoursLabel,
            services: input.config.services.map((s) => ({
              name: s.name,
              durationMinutes: s.durationMinutes,
              modes: expandServiceModes(s.mode),
            })),
            availableSlots,
            recentTranscript,
            userMessage: input.text,
          }),
        }
      );

      if (aiRes.fallback || !aiRes.reply?.replyText) {
        this.logger.debug(
          'ai',
          'Gemini returned fallback; using Web Worker reply',
          { reason: aiRes.reason }
        );
        return workerResult;
      }

      if (aiRes.meta) {
        this.backend.updateAiTelemetry({
          modelUsed: aiRes.meta.modelUsed,
          loadLevel: aiRes.meta.loadLevel,
        });
      }

      return this.mergeGeminiWithDeterministicResult(
        input,
        workerResult,
        aiRes.reply,
        aiRes.meta
      );
    } catch (err) {
      this.logger.warn(
        'ai',
        'Gemini request failed; seamlessly using Web Worker engine',
        { reason: err instanceof Error ? err.message : 'unknown' }
      );
      return workerResult;
    }
  }

  public computeMetrics(
    sessions: ChatSession[],
    bookings: BookingRecord[]
  ): Promise<PractitionerMetrics> {
    return this.worker.computeMetrics(sessions, bookings);
  }

  public buildSmsQueue(params: {
    bookings: BookingRecord[];
    sessions: Array<
      Pick<ChatSession, 'sessionId' | 'hashedPhone' | 'displayPhoneMasked'>
    >;
    config: BusinessConfig;
    persistedReminders: SmsReminderRecord[];
    nowISO?: string;
  }): Promise<{ items: SmsQueueItem[]; summary: SmsQueueSummary }> {
    return this.worker.buildSmsQueue(params);
  }

  public computeDayTimeline(params: {
    config: BusinessConfig;
    bookings: BookingRecord[];
    dateISO: string;
    maxRows?: number;
  }): Promise<TimelineRow[]> {
    return this.worker.computeDayTimeline(params);
  }

  public dispose(): void {
    this.worker.dispose();
  }

  private isEligibleForGemini(
    input: ConciergeProcessInput,
    workerResult: ConciergeProcessResult
  ): boolean {
    if (workerResult.purged) return false;
    if (input.session.humanTakeover) return false;
    if (isErasureCommand(input.text)) return false;
    if (detectSensitiveMedicalContent(input.text).detected) return false;
    if (
      input.session.consentStatus !== 'CONSENT_GRANTED' &&
      !isExplicitConsent(input.text)
    ) {
      return false;
    }
    return true;
  }

  private mergeGeminiWithDeterministicResult(
    input: ConciergeProcessInput,
    workerResult: ConciergeProcessResult,
    reply: NonNullable<AiApiResponse['reply']>,
    meta?: AiApiResponse['meta']
  ): ConciergeProcessResult {
    const nowISO = input.nowISO ?? new Date().toISOString();
    let createdBooking = workerResult.createdBooking;
    const sessionPatch = { ...workerResult.sessionPatch };
    const auditLogs = [...workerResult.auditLogs];

    if (
      reply.detectedClientName &&
      (!input.session.localClientName ||
        input.session.localClientName === 'Yeni Danışan')
    ) {
      sessionPatch.localClientName = reply.detectedClientName;
    }

    // If deterministic rule engine didn't create a booking yet, verify Gemini's structured slot choice
    if (
      !createdBooking &&
      reply.wantsBookingConfirmation &&
      reply.selectedDateISO &&
      reply.selectedTimeHHMM
    ) {
      const matchedService = findMatchingService(
        input.config,
        reply.selectedServiceName
      );
      const freeSlots = getAvailableSlots({
        config: input.config,
        date: reply.selectedDateISO,
        durationMinutes: matchedService.durationMinutes,
        existingBookings: input.bookings,
      });

      const verifiedSlot = freeSlots.find(
        (s) => s.startTime === reply.selectedTimeHHMM
      );

      if (verifiedSlot) {
        const supportedModes = expandServiceModes(matchedService.mode);
        const chosenMode: 'Online' | 'Yüz Yüze' =
          reply.selectedMode && supportedModes.includes(reply.selectedMode)
            ? reply.selectedMode
            : supportedModes[0];

        createdBooking = createZeroPiiBooking({
          config: input.config,
          service: matchedService,
          mode: chosenMode,
          date: verifiedSlot.date,
          startTime: verifiedSlot.startTime,
          sessionId: input.session.sessionId,
          hashedPhone: input.session.hashedPhone,
          localClientName:
            sessionPatch.localClientName ||
            input.session.localClientName ||
            'Danışan',
          intakeAnswers: {
            ...input.session.intakeAnswers,
            hizmet: matchedService.name,
            tur: chosenMode,
          },
          nowISO,
        });

        auditLogs.push({
          id: generateSafeId('log'),
          timestamp: nowISO,
          eventType: 'TAKVIM_SIFIR_PII',
          hashedSessionRef: shortHashRef(input.session.hashedPhone),
          summary: `İsimsiz takvim randevusu oluşturuldu (${createdBooking.zeroPiiCalendarTitle})`,
          detail: `${createdBooking.date} ${createdBooking.startTime} · Çakışma ve mola kontrolünden geçti`,
          severity: 'success',
        });
      }
    }

    if (meta) {
      this.logger.info('ai', 'Adaptive Gemini turn completed', {
        modelUsed: meta.modelUsed,
        loadLevel: meta.loadLevel,
        latencyMs: meta.latencyMs,
      });
      sessionPatch.lastToolCall = `adaptive_gemini:${meta.modelUsed}`;
      auditLogs.push({
        id: generateSafeId('log'),
        timestamp: nowISO,
        eventType: 'CONCIERGE_ARAC_CAGRISI',
        hashedSessionRef: shortHashRef(input.session.hashedPhone),
        summary: 'Akıllı asistan yanıtı oluşturuldu',
        detail: `Çalışma saatleri ve müsait slotlar kontrol edildi (${loadLabelTR(meta.loadLevel)})`,
        severity: 'info',
      });
    }

    // Replace only the AI response bubble text with Gemini's natural Turkish reply
    const nextMessages = workerResult.newMessages.map((msg) => ({ ...msg }));
    const lastAiIdx = [...nextMessages]
      .reverse()
      .findIndex((m) => m.sender === 'ai');

    const bookingCard = createdBooking
      ? toBookingCard(createdBooking)
      : undefined;

    if (lastAiIdx !== -1) {
      const actualIdx = nextMessages.length - 1 - lastAiIdx;
      nextMessages[actualIdx] = {
        ...nextMessages[actualIdx],
        text: reply.replyText,
        bookingCard: bookingCard ?? nextMessages[actualIdx].bookingCard,
      };
    } else {
      nextMessages.push({
        id: generateSafeId('msg'),
        sender: 'ai',
        text: reply.replyText,
        timestamp: nowISO,
        bookingCard,
      });
    }

    return {
      ...workerResult,
      sessionPatch,
      newMessages: nextMessages,
      createdBooking,
      auditLogs,
    };
  }
}
