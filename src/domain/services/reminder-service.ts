import type {
  BusinessConfig,
  ReminderTemplate,
  ReminderTriggerType,
  SectorKey,
} from '../entities';
import { detectSensitiveMedicalContent } from './privacy-guard';

export interface TemplateVariableOption {
  token: string;
  label: string;
  description: string;
}

export interface ReminderPreviewContext {
  businessName: string;
  practitionerName: string;
  serviceName: string;
  dateLabel: string;
  timeLabel: string;
  mode: 'Online' | 'Yüz Yüze';
  meetingLink?: string;
}

export interface ReminderValidationResult {
  valid: boolean;
  error?: string;
}

export const REMINDER_TEMPLATE_MAX_COUNT = 6;
export const REMINDER_BODY_MIN_LENGTH = 10;
export const REMINDER_BODY_MAX_LENGTH = 600;
export const REMINDER_TITLE_MAX_LENGTH = 80;

export const TEMPLATE_VARIABLES: readonly TemplateVariableOption[] = [
  { token: '{klinik_adi}', label: 'Klinik Adı', description: 'İşletme veya klinik adı' },
  { token: '{uzman_adi}', label: 'Uzman Adı', description: 'Görüşmeyi yapacak uzman' },
  { token: '{hizmet_adi}', label: 'Hizmet', description: 'Seçilen randevu hizmeti' },
  { token: '{tarih}', label: 'Tarih', description: 'Randevu günü' },
  { token: '{saat}', label: 'Saat', description: 'Randevu başlangıç saati' },
  {
    token: '{gorusme_baglantisi}',
    label: 'Görüşme Bağlantısı',
    description: 'Online görüşme bağlantısı veya yüz yüze bilgisi',
  },
];

export const REMINDER_TIMING_OPTIONS: ReadonlyArray<{ hours: number; label: string }> = [
  { hours: 1, label: '1 saat önce' },
  { hours: 2, label: '2 saat önce' },
  { hours: 4, label: '4 saat önce' },
  { hours: 12, label: '12 saat önce' },
  { hours: 24, label: '24 saat önce' },
  { hours: 48, label: '48 saat önce' },
];

export const TRIGGER_META: Record<
  ReminderTriggerType,
  {
    shortLabel: string;
    scheduleSummary: (timingHours: number) => string;
    supportsTiming: boolean;
  }
> = {
  reminder_24h: {
    shortLabel: '1 Gün Önce',
    scheduleSummary: (hours) => `Randevudan ${hours} saat önce otomatik gönderilir`,
    supportsTiming: true,
  },
  reminder_2h: {
    shortLabel: 'Aynı Gün',
    scheduleSummary: (hours) => `Randevudan ${hours} saat önce otomatik gönderilir`,
    supportsTiming: true,
  },
  confirmation: {
    shortLabel: 'Randevu Onayı',
    scheduleSummary: () => 'Randevu oluşturulduğu anda otomatik gönderilir',
    supportsTiming: false,
  },
  missed_call: {
    shortLabel: 'Cevapsız Çağrı',
    scheduleSummary: () => 'Cevapsız çağrıdan sonra saniyeler içinde gönderilir',
    supportsTiming: false,
  },
};

const VALID_TRIGGERS: readonly ReminderTriggerType[] = [
  'reminder_24h',
  'reminder_2h',
  'confirmation',
  'missed_call',
];

/**
 * Strategy map for sector-specific care notes (Open/Closed Principle).
 */
const SECTOR_CARE_NOTES: Record<SectorKey, string> = {
  psychology: 'Görüşme öncesinde sessiz ve rahat bir ortamda olmanızı öneririz.',
  dietitian:
    'Görüşme öncesinde varsa son ölçüm notlarınızı yanınızda bulundurabilirsiniz.',
  physiotherapy:
    'Seansa rahat hareket edebileceğiniz kıyafetlerle katılmanızı öneririz.',
  custom:
    'Planınızda değişiklik olursa bu sohbetten bize kolayca yazabilirsiniz.',
};

export function getDefaultReminderTemplates(
  config: Pick<BusinessConfig, 'sector' | 'businessName' | 'practitionerName'>
): ReminderTemplate[] {
  const note = SECTOR_CARE_NOTES[config.sector] ?? SECTOR_CARE_NOTES.custom;
  return [
    {
      id: 'tpl-reminder-24h',
      trigger: 'reminder_24h',
      title: '24 Saat Öncesi Hatırlatma',
      timingHours: 24,
      enabled: true,
      body: `Merhaba, {klinik_adi} randevunuzu hatırlatmak isteriz.\n\n• Hizmet: {hizmet_adi}\n• Uzman: {uzman_adi}\n• Tarih ve Saat: {tarih}, {saat}\n\n${note} Saat değişikliği gerekirse buradan yanıtlayabilirsiniz.`,
    },
    {
      id: 'tpl-reminder-2h',
      trigger: 'reminder_2h',
      title: '2 Saat Öncesi Hatırlatma',
      timingHours: 2,
      enabled: true,
      body: `Merhaba, {klinik_adi} ile {hizmet_adi} görüşmenize kısa süre kaldı ({tarih} · {saat}).\n\nKatılım bilgisi: {gorusme_baglantisi}\n\nGörüşmek üzere.`,
    },
    {
      id: 'tpl-confirmation',
      trigger: 'confirmation',
      title: 'Randevu Onay Mesajı',
      timingHours: 0,
      enabled: true,
      body: `Randevunuz onaylandı. {klinik_adi} adına sizi bekliyoruz.\n\n• Hizmet: {hizmet_adi}\n• Tarih ve Saat: {tarih}, {saat}\n• Katılım: {gorusme_baglantisi}\n\nGizliliğiniz için bu sohbet yalnızca randevu planlaması içindir.`,
    },
    {
      id: 'tpl-missed-call',
      trigger: 'missed_call',
      title: 'Cevapsız Çağrı Dönüşü',
      timingHours: 0,
      enabled: true,
      body: `Merhaba, {klinik_adi} aramanızı şu an yanıtlayamadık. {uzman_adi} için uygun gün ve saatleri buradan hemen paylaşabilirim. Size nasıl yardımcı olabilirim?`,
    },
  ];
}

export function renderReminderPreview(
  body: string,
  context: ReminderPreviewContext
): string {
  const safePractitioner = context.practitionerName.trim() || 'Uzmanımız';
  const safeLink =
    context.mode === 'Online'
      ? context.meetingLink || 'https://meet.google.com/ornek-seans'
      : `${context.businessName} (Yüz yüze görüşme)`;

  const replacements: Record<string, string> = {
    '{klinik_adi}': context.businessName.trim() || 'Klinik',
    '{uzman_adi}': safePractitioner,
    '{hizmet_adi}': context.serviceName.trim() || 'Ön Görüşme',
    '{tarih}': context.dateLabel,
    '{saat}': context.timeLabel,
    '{gorusme_baglantisi}': safeLink,
  };

  let rendered = body;
  for (const [token, value] of Object.entries(replacements)) {
    rendered = rendered.split(token).join(value);
  }
  return rendered.trim();
}

export function validateReminderTemplate(
  template: ReminderTemplate
): ReminderValidationResult {
  const title = template.title.trim();
  const body = template.body.trim();

  if (title.length < 2 || title.length > REMINDER_TITLE_MAX_LENGTH) {
    return {
      valid: false,
      error: `Şablon başlığı 2 ile ${REMINDER_TITLE_MAX_LENGTH} karakter arasında olmalıdır.`,
    };
  }

  if (body.length < REMINDER_BODY_MIN_LENGTH) {
    return {
      valid: false,
      error: `Mesaj metni en az ${REMINDER_BODY_MIN_LENGTH} karakter olmalıdır.`,
    };
  }

  if (body.length > REMINDER_BODY_MAX_LENGTH) {
    return {
      valid: false,
      error: `Mesaj metni en fazla ${REMINDER_BODY_MAX_LENGTH} karakter olabilir.`,
    };
  }

  if (
    !Number.isInteger(template.timingHours) ||
    template.timingHours < 0 ||
    template.timingHours > 72
  ) {
    return {
      valid: false,
      error: 'Gönderim zamanı 0 ile 72 saat arasında olmalıdır.',
    };
  }

  // DRY: delegates medical/health screening to single domain privacy guard
  const medicalCheck = detectSensitiveMedicalContent(`${title} ${body}`);
  if (medicalCheck.detected) {
    return {
      valid: false,
      error: `Hatırlatma şablonu gizlilik gereği sağlık veya tanı ifadesi içeremez (${medicalCheck.matchedTerms.join(', ')}).`,
    };
  }

  return { valid: true };
}

export function sanitizeReminderTemplates(
  templates: ReminderTemplate[] | undefined,
  fallback: ReminderTemplate[]
): ReminderTemplate[] {
  if (!Array.isArray(templates) || templates.length === 0) {
    return fallback;
  }

  const sanitized: ReminderTemplate[] = [];
  const cap = Math.min(templates.length, REMINDER_TEMPLATE_MAX_COUNT);

  for (let i = 0; i < cap; i++) {
    const raw = templates[i];
    if (!raw || typeof raw !== 'object') continue;
    const trigger: ReminderTriggerType = VALID_TRIGGERS.includes(raw.trigger)
      ? raw.trigger
      : 'reminder_24h';
    const cleanId =
      String(raw.id || `tpl-${i + 1}`)
        .replace(/[^a-zA-Z0-9_-]/g, '-')
        .slice(0, 64) || `tpl-${i + 1}`;
    const cleanTitle =
      String(raw.title || '').trim().slice(0, REMINDER_TITLE_MAX_LENGTH) ||
      `Hatırlatma ${i + 1}`;
    const cleanBody =
      String(raw.body || '').trim().slice(0, REMINDER_BODY_MAX_LENGTH) ||
      fallback[i]?.body ||
      'Merhaba, randevunuzu hatırlatmak isteriz.';
    const supportsTiming = TRIGGER_META[trigger].supportsTiming;
    const rawHours = Math.round(Number(raw.timingHours));
    const timingHours = supportsTiming
      ? Math.min(72, Math.max(1, Number.isFinite(rawHours) ? rawHours : 24))
      : 0;

    sanitized.push({
      id: cleanId,
      trigger,
      title: cleanTitle,
      timingHours,
      enabled: Boolean(raw.enabled),
      body:
        cleanBody.length >= REMINDER_BODY_MIN_LENGTH
          ? cleanBody
          : fallback[i]?.body || 'Merhaba, randevunuzu hatırlatmak isteriz.',
    });
  }

  return sanitized.length > 0 ? sanitized : fallback;
}
