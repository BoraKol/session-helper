import type { EntryIntentCode } from '../entities';

export const PII_CIPHER_PREFIX = 'enc:v1:';

/**
 * Single source of truth for sensitive medical/health keywords (DRY).
 * Used across chat guardrails, intake question validation, reminder templates, and SMS queues.
 */
export const SENSITIVE_MEDICAL_KEYWORDS: readonly string[] = [
  'tanı',
  'teşhis',
  'semptom',
  'ilaç',
  'antidepresan',
  'doz',
  'reçete',
  'travma',
  'panik atak',
  'depresyon',
  'anksiyete',
  'kan tahlil',
  'tahlil sonucu',
  'insülin direnci',
  'hipotiroidi',
  'tiroid',
  'mr raporu',
  'bel fıtığı',
  'ağrı kesici',
  'intihar',
  'kendime zarar',
  'ameliyat geçmişi',
  'hastalık geçmişi',
];

const CONSENT_PATTERNS: readonly RegExp[] = [
  /^onay$/i,
  /^onaylıyorum$/i,
  /^onayliyorum$/i,
  /^1$/,
  /^evet,?\s*onay/i,
  /^kabul(\s+ediyorum)?$/i,
];

const ERASURE_PATTERNS: readonly RegExp[] = [
  /^iptal$/i,
  /^stop$/i,
  /^verilerimi\s*sil$/i,
  /^sil$/i,
  /^iptal\s*et$/i,
  /^unutulma/i,
];

export interface MedicalBoundaryCheck {
  detected: boolean;
  matchedTerms: string[];
}

export function isEncryptedPii(value: string): boolean {
  return typeof value === 'string' && value.startsWith(PII_CIPHER_PREFIX);
}

export function shortHashRef(hashedPhone: string): string {
  const safe = hashedPhone.trim() || '0000000000';
  return `usr_${safe.slice(0, 10)}`;
}

export function maskPhoneForDisplay(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 6) return '***';
  return `+${digits.slice(0, 2)} ${digits.slice(2, 5)} *** ** ${digits.slice(-2)}`;
}

export function buildKvkkConsentMessage(
  businessName: string,
  _intentLabel?: string,
  customGreeting?: string
): string {
  if (customGreeting && customGreeting.trim().length > 0) {
    return customGreeting.trim();
  }
  return [
    `Merhaba! ${businessName} randevu asistanına hoş geldiniz.`,
    'Gizliliğiniz için bu sohbet yalnızca randevu planlaması içindir; lütfen sağlık veya tanı detayı paylaşmayın.',
    'Devam için "Onaylıyorum" yazabilir, dilediğiniz an "Verilerimi sil" diyerek kayıtlarınızı kaldırabilirsiniz.',
  ].join('\n');
}

export function isExplicitConsent(text: string): boolean {
  const cleaned = text.trim();
  return CONSENT_PATTERNS.some((pattern) => pattern.test(cleaned));
}

export function isErasureCommand(text: string): boolean {
  const cleaned = text.trim();
  return ERASURE_PATTERNS.some((pattern) => pattern.test(cleaned));
}

export function detectSensitiveMedicalContent(text: string): MedicalBoundaryCheck {
  const normalized = text.toLocaleLowerCase('tr-TR');
  const matchedTerms = SENSITIVE_MEDICAL_KEYWORDS.filter((kw) =>
    normalized.includes(kw)
  );
  return {
    detected: matchedTerms.length > 0,
    matchedTerms,
  };
}

export function buildMedicalBoundaryReminder(businessName: string): string {
  return [
    'Gizliliğiniz gereği tıbbi tanı, semptom, tahlil, ilaç veya klinik geçmiş detaylarını sohbet üzerinden kayıt altına almıyoruz.',
    '',
    `Bu bilgileri doğrudan uzmanınızla yüz yüze veya online görüşmenizde paylaşabilirsiniz. ${businessName} için yalnızca randevu günü, saati ve görüşme türünü (Online / Yüz Yüze) planlamanıza yardımcı olabilirim.`,
    '',
    'Hangi gün ve saat aralığı için müsaitlik kontrol edelim?',
  ].join('\n');
}

/**
 * Zero-PII Calendar Title formatter: NEVER includes client name, phone, booking code, or health details.
 */
export function formatZeroPiiCalendarTitle(
  _bookingCode: string,
  serviceName: string,
  mode: 'Online' | 'Yüz Yüze'
): string {
  const safeService = serviceName.trim().slice(0, 60) || 'Görüşme';
  return `${safeService} (${mode}) · İsim Gizli`;
}

export function extractIntentFromMessage(text: string): {
  intentCode?: EntryIntentCode;
  cleanText: string;
} {
  const match = text.match(/\[INTENT:([A-Z0-9_]+)\]/i);
  if (match) {
    const rawCode = match[1].toUpperCase();
    const validCodes: readonly EntryIntentCode[] = [
      'ONLINE_ON_GORUSME',
      'CEVAPSIZ_CAGRI_DONUS',
      'KLINIK_QR_YUZ_YUZE',
      'DIRECT_MESSAGE',
    ];
    const intentCode = validCodes.includes(rawCode as EntryIntentCode)
      ? (rawCode as EntryIntentCode)
      : 'DIRECT_MESSAGE';

    return {
      intentCode,
      cleanText: text.replace(match[0], '').trim(),
    };
  }

  const trimmed = text.trim();
  const normalized = trimmed.toLocaleLowerCase('tr-TR');
  if (normalized.includes('qr kod')) {
    return { intentCode: 'KLINIK_QR_YUZ_YUZE', cleanText: trimmed };
  }
  if (normalized.includes('cevapsız çağrı') || normalized.includes('aradım fakat')) {
    return { intentCode: 'CEVAPSIZ_CAGRI_DONUS', cleanText: trimmed };
  }
  if (normalized.includes('web sitenizden')) {
    return { intentCode: 'ONLINE_ON_GORUSME', cleanText: trimmed };
  }
  return { cleanText: trimmed };
}

export function validateIntakeQuestionNonMedical(prompt: string): {
  valid: boolean;
  reason?: string;
} {
  const check = detectSensitiveMedicalContent(prompt);
  if (check.detected) {
    return {
      valid: false,
      reason: `Ön görüşme sorusu sağlık veya tanı terimi içeremez (${check.matchedTerms.join(', ')}). Yalnızca randevu düzenine dair sorular ekleyebilirsiniz.`,
    };
  }
  return { valid: true };
}

/**
 * Normalizes Turkish & international phone numbers to valid WhatsApp wa.me E.164 digits (no leading + or 0).
 * e.g. "0532 123 45 67" -> "905321234567", "5321234567" -> "905321234567".
 */
export function normalizeWhatsAppPhone(
  raw: string,
  fallback = '905321004500'
): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('05')) {
    return `9${digits}`;
  }
  if (digits.length === 10 && digits.startsWith('5')) {
    return `90${digits}`;
  }
  if (digits.length >= 10 && digits.length <= 15 && !digits.startsWith('0')) {
    return digits;
  }
  return fallback;
}
