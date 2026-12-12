import { createHmac, timingSafeEqual } from 'node:crypto';
import { getWhatsAppCloudConfig, isGeminiConfigured } from '../../server/env.js';
import { generateAdaptiveConciergeReply } from '../../server/gemini-service.js';
import {
  errorResponse,
  jsonResponse,
  logServerError,
} from '../../server/http.js';
import { containsSensitiveMedicalTerms } from '../../server/public-scheduling.js';

const GRAPH_API_VERSION = 'v22.0';

interface MetaWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        messages?: Array<{
          from?: string;
          type?: string;
          text?: { body?: string };
        }>;
      };
    }>;
  }>;
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string
): boolean {
  // Fail-closed: never accept unsigned webhook POSTs when appSecret is missing
  if (!appSecret) return false;
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expected = `sha256=${createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex')}`;
  return safeEqualString(signatureHeader, expected);
}

async function sendWhatsAppTextReply(params: {
  accessToken: string;
  phoneNumberId: string;
  to: string;
  body: string;
}): Promise<void> {
  const endpoint = `https://graph.facebook.com/${GRAPH_API_VERSION}/${params.phoneNumberId}/messages`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: params.to,
      type: 'text',
      text: {
        preview_url: false,
        body: params.body.slice(0, 1000),
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `WhatsApp Cloud API yanıt hatası (HTTP ${res.status}): ${errText.slice(0, 140)}`
    );
  }
}

function buildDefaultFreeServiceReply(userText: string): string {
  if (containsSensitiveMedicalTerms(userText)) {
    return 'Gizliliğiniz gereği WhatsApp üzerinden sağlık, tanı, ilaç veya tahlil detayları işlenmemektedir. Bu konuları seans sırasında uzmanınızla paylaşabilirsiniz. Randevu planlamak için uygun gün ve saat tercihinizi yazabilirsiniz.';
  }
  return 'Merhaba! Mesajınız bize ulaştı. Randevu planlamak için tercih ettiğiniz gün, saat aralığı (sabah/öğleden sonra) ve görüşme türünü (Online / Yüz Yüze) yazabilirsiniz.';
}

/**
 * Meta WhatsApp Cloud API Webhook Verification (GET).
 * Customer-initiated 24h service replies are $0 (free) on Meta Cloud API.
 */
export async function GET(request: Request): Promise<Response> {
  const waConfig = getWhatsAppCloudConfig();
  if (!waConfig.verifyToken) {
    return errorResponse(
      'WhatsApp webhook yapılandırılmamış.',
      503,
      'WHATSAPP_NOT_CONFIGURED'
    );
  }

  const url = new URL(request.url);
  const mode = url.searchParams.get('hub.mode') || '';
  const token = url.searchParams.get('hub.verify_token') || '';
  const challenge = url.searchParams.get('hub.challenge') || '';

  if (mode === 'subscribe' && safeEqualString(token, waConfig.verifyToken)) {
    return new Response(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  return errorResponse('Webhook doğrulama anahtarı geçersiz.', 403);
}

/**
 * Meta WhatsApp Cloud API Incoming Message Handler (POST).
 * Automatically answers customer-initiated messages inside the free 24-hour service window
 * using KVKK guardrails + Adaptive Gemini (>= 3.5-flash).
 */
export async function POST(request: Request): Promise<Response> {
  const waConfig = getWhatsAppCloudConfig();
  if (!waConfig.enabled) {
    return jsonResponse({ ok: true, skipped: true, reason: 'WHATSAPP_NOT_CONFIGURED' });
  }

  try {
    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, 'utf8') > 64 * 1024) {
      return errorResponse('İstek gövdesi çok büyük.', 413);
    }

    if (
      !verifyMetaSignature(
        rawBody,
        request.headers.get('x-hub-signature-256'),
        waConfig.appSecret
      )
    ) {
      return errorResponse('Geçersiz webhook imzası.', 403, 'INVALID_SIGNATURE');
    }

    const payload = JSON.parse(rawBody) as MetaWebhookPayload;
    const incoming: Array<{ from: string; text: string }> = [];

    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        for (const msg of change.value?.messages ?? []) {
          const cleanFrom =
            typeof msg.from === 'string' ? msg.from.replace(/\D/g, '') : '';
          if (
            /^\d{10,15}$/.test(cleanFrom) &&
            msg.type === 'text' &&
            msg.text?.body?.trim()
          ) {
            incoming.push({
              from: cleanFrom,
              text: msg.text.body.trim().slice(0, 600),
            });
          }
        }
      }
    }

    let replied = 0;
    let failed = 0;
    for (const item of incoming.slice(0, 5)) {
      let replyText = buildDefaultFreeServiceReply(item.text);

      // Only send non-medical messages to Adaptive Gemini (>= 3.5-flash)
      if (!containsSensitiveMedicalTerms(item.text) && isGeminiConfigured()) {
        try {
          const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000)
            .toISOString()
            .slice(0, 10);
          const ai = await generateAdaptiveConciergeReply({
            businessName: 'Session Helper Klinik',
            sector: 'custom',
            practitionerName: 'Uzman',
            workingHoursLabel: '09:00 - 18:00',
            services: [
              {
                name: 'Ön Görüşme',
                durationMinutes: 30,
                modes: ['Online', 'Yüz Yüze'],
              },
            ],
            availableSlots: [
              {
                dateISO: tomorrow,
                dateLabel: 'Yarın',
                times: ['10:00', '14:00', '16:30'],
              },
            ],
            recentTranscript: [],
            userMessage: item.text,
          });
          if (ai.reply.replyText) {
            replyText = ai.reply.replyText;
          }
        } catch (aiErr) {
          logServerError('webhooks/whatsapp:gemini', aiErr);
        }
      }

      try {
        await sendWhatsAppTextReply({
          accessToken: waConfig.accessToken,
          phoneNumberId: waConfig.phoneNumberId,
          to: item.from,
          body: replyText,
        });
        replied += 1;
      } catch (sendErr) {
        failed += 1;
        logServerError('webhooks/whatsapp:send', sendErr);
      }
    }

    return jsonResponse({ ok: true, replied, failed });
  } catch (err) {
    logServerError('webhooks/whatsapp', err);
    return errorResponse('WhatsApp webhook işlenirken hata oluştu.', 500);
  }
}
