import { GoogleGenAI, Type, type Schema } from '@google/genai';
import { getGeminiApiKey, getGeminiModelPoolOverride } from './env.js';
import {
  AdaptiveGeminiRouter,
  type RoutedExecutionResult,
  type TrafficLoadLevel,
} from './gemini-router.js';

const PHONE_REGEX = /\b(?:\+?90|0)?5\d{9}\b/g;
const ATTEMPT_TIMEOUT_MS = 7_500;

export interface AiChatRequestPayload {
  businessName: string;
  sector: string;
  practitionerName: string;
  workingHoursLabel: string;
  services: Array<{
    name: string;
    durationMinutes: number;
    modes: string[];
  }>;
  availableSlots: Array<{
    dateISO: string;
    dateLabel: string;
    times: string[];
  }>;
  recentTranscript: Array<{
    sender: 'client' | 'ai';
    text: string;
  }>;
  userMessage: string;
  pendingBooking?: {
    serviceName?: string;
    mode?: string;
    dateISO?: string;
    startTime?: string;
  };
}

export interface GeminiStructuredConciergeReply {
  replyText: string;
  selectedServiceName?: string;
  selectedMode?: 'Online' | 'Yüz Yüze';
  selectedDateISO?: string;
  selectedTimeHHMM?: string;
  detectedClientName?: string;
  wantsBookingConfirmation?: boolean;
}

export interface AiChatSuccessResult {
  reply: GeminiStructuredConciergeReply;
  modelUsed: string;
  loadLevel: TrafficLoadLevel;
  attemptedModels: string[];
  latencyMs: number;
}

const CONCIERGE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    replyText: {
      type: Type.STRING,
      description:
        'Danışana gönderilecek nazik, kısa (en fazla 3-4 cümle), doğal Türkçe WhatsApp yanıtı.',
    },
    selectedServiceName: {
      type: Type.STRING,
      description:
        'Kullanıcının seçtiği veya kastettiği hizmetin tam adı (yalnızca klinik hizmet listesinden biri).',
      nullable: true,
    },
    selectedMode: {
      type: Type.STRING,
      enum: ['Online', 'Yüz Yüze'],
      description: 'Kullanıcı açıkça belirttiyse görüşme türü.',
      nullable: true,
    },
    selectedDateISO: {
      type: Type.STRING,
      description:
        'Kullanıcının seçtiği tarih YYYY-MM-DD biçiminde (yalnızca sağlanan müsait slotlardan biri).',
      nullable: true,
    },
    selectedTimeHHMM: {
      type: Type.STRING,
      description:
        'Kullanıcının seçtiği saat HH:MM biçiminde (yalnızca sağlanan müsait slotlardan biri).',
      nullable: true,
    },
    detectedClientName: {
      type: Type.STRING,
      description: 'Kullanıcı bu mesajda adını paylaştıysa Ad Soyad.',
      nullable: true,
    },
    wantsBookingConfirmation: {
      type: Type.BOOLEAN,
      description:
        'Kullanıcı net bir müsait gün+saat seçti ve randevuyu kesinleştirmek istiyor mu?',
    },
  },
  required: ['replyText', 'wantsBookingConfirmation'],
};

let cachedAiKey = '';
let cachedAiClient: GoogleGenAI | null = null;
let sharedRouter: AdaptiveGeminiRouter | null = null;

export function getSharedGeminiRouter(): AdaptiveGeminiRouter {
  if (!sharedRouter) {
    sharedRouter = new AdaptiveGeminiRouter(getGeminiModelPoolOverride());
  }
  return sharedRouter;
}

function getAiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY tanımlı değil.');
  }
  if (!cachedAiClient || cachedAiKey !== apiKey) {
    cachedAiKey = apiKey;
    cachedAiClient = new GoogleGenAI({ apiKey });
  }
  return cachedAiClient;
}

function redactPhones(text: string): string {
  return text.replace(PHONE_REGEX, '[GIZLI_TELEFON]');
}

function buildSystemInstruction(payload: AiChatRequestPayload): string {
  const serviceLines = payload.services
    .slice(0, 10)
    .map((s) => `- ${s.name} (${s.durationMinutes} dk, tür: ${s.modes.join('/')})`)
    .join('\n');

  const slotLines = payload.availableSlots
    .slice(0, 4)
    .map((d) => `- ${d.dateISO} (${d.dateLabel}): ${d.times.slice(0, 8).join(', ')}`)
    .join('\n');

  return [
    `Sen ${payload.businessName} (${payload.practitionerName}) için çalışan KVKK uyumlu Türkçe WhatsApp randevu asistanısın.`,
    `Sektör: ${payload.sector}. Çalışma saatleri: ${payload.workingHoursLabel}.`,
    'KRİTİK KURALLAR:',
    '1. ASLA tıbbi/klinik teşhis, ilaç, tahlil veya tedavi yorumu yapma; sağlık detayı paylaşılırsa kibarca bu konunun yalnızca seans sırasında uzmanla konuşulacağını belirt.',
    '2. ASLA listede olmayan bir saat veya hizmet uydurma. Yalnızca aşağıda verilen MÜSAİT SLOTLAR içinden öneri yap.',
    '3. Yanıtın kısa, samimi, net Türkçe olsun (en fazla 3-4 cümle, gereksiz yıldız/markdown kullanma).',
    '4. Kullanıcı müsait bir tarih ve saat seçtiyse wantsBookingConfirmation=true yap ve selectedDateISO + selectedTimeHHMM alanlarını tam doldur.',
    '5. Eksik bilgi varsa (gün, saat veya online/yüz yüze) en uygun 2-3 müsait saati önererek net tek soru sor.',
    '',
    'KLİNİK HİZMETLERİ:',
    serviceLines || '- Standart Görüşme (50 dk)',
    '',
    'GERÇEK MÜSAİT SLOTLAR:',
    slotLines || '- Şu an boş slot yok',
    payload.pendingBooking
      ? `\nMEVCUT TASLAK: ${JSON.stringify(payload.pendingBooking)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function buildConversationPrompt(payload: AiChatRequestPayload): string {
  const history = payload.recentTranscript
    .slice(-8)
    .map(
      (m) =>
        `${m.sender === 'client' ? 'Danışan' : 'Asistan'}: ${redactPhones(m.text).slice(0, 400)}`
    )
    .join('\n');

  return [
    history ? `SON SOHBET GEÇMİŞİ:\n${history}\n` : '',
    `YENİ DANIŞAN MESAJI:\n${redactPhones(payload.userMessage).slice(0, 800)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export async function generateAdaptiveConciergeReply(
  payload: AiChatRequestPayload
): Promise<AiChatSuccessResult> {
  const ai = getAiClient();
  const router = getSharedGeminiRouter();
  const systemInstruction = buildSystemInstruction(payload);
  const contents = buildConversationPrompt(payload);

  const routed: RoutedExecutionResult<GeminiStructuredConciergeReply> =
    await router.execute(async (model) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
      try {
        const response = await ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: CONCIERGE_RESPONSE_SCHEMA,
            temperature: 0.35,
            maxOutputTokens: 420,
            abortSignal: controller.signal,
          },
        });

        const rawText = response.text?.trim();
        if (!rawText) {
          throw new Error('Boş Gemini yanıtı.');
        }
        const parsed = JSON.parse(rawText) as Partial<GeminiStructuredConciergeReply>;
        const replyText =
          typeof parsed.replyText === 'string' ? parsed.replyText.trim() : '';
        if (!replyText) {
          throw new Error('Gemini yanıtında replyText eksik.');
        }

        return {
          replyText,
          selectedServiceName:
            typeof parsed.selectedServiceName === 'string' &&
            parsed.selectedServiceName.trim()
              ? parsed.selectedServiceName.trim()
              : undefined,
          selectedMode:
            parsed.selectedMode === 'Online' || parsed.selectedMode === 'Yüz Yüze'
              ? parsed.selectedMode
              : undefined,
          selectedDateISO:
            typeof parsed.selectedDateISO === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(parsed.selectedDateISO)
              ? parsed.selectedDateISO
              : undefined,
          selectedTimeHHMM:
            typeof parsed.selectedTimeHHMM === 'string' &&
            /^\d{2}:\d{2}$/.test(parsed.selectedTimeHHMM)
              ? parsed.selectedTimeHHMM
              : undefined,
          detectedClientName:
            typeof parsed.detectedClientName === 'string' &&
            parsed.detectedClientName.trim().length >= 2
              ? parsed.detectedClientName.trim().slice(0, 60)
              : undefined,
          wantsBookingConfirmation: Boolean(parsed.wantsBookingConfirmation),
        };
      } finally {
        clearTimeout(timer);
      }
    });

  return {
    reply: routed.data,
    modelUsed: routed.modelUsed,
    loadLevel: routed.loadLevel,
    attemptedModels: routed.attemptedModels,
    latencyMs: routed.latencyMs,
  };
}
