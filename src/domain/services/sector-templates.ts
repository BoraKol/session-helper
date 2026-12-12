import type {
  BusinessConfig,
  EntryTriggerOption,
  SectorKey,
  ServiceItem,
  StoredClinicProfile,
  VoiceNoteSample,
} from '../entities';
import { sanitizeCalendarSyncSettings } from './calendar-sync-service';
import {
  normalizeWhatsAppPhone,
  validateIntakeQuestionNonMedical,
} from './privacy-guard';

const LEGACY_PLACEHOLDER_PHONES = new Set([
  '905321004500',
  '905332008800',
  '905353007700',
  '905364009900',
]);

export function isLegacyPlaceholderWhatsAppPhone(phone: string): boolean {
  const normalized = normalizeWhatsAppPhone(phone, '');
  return Boolean(normalized && LEGACY_PLACEHOLDER_PHONES.has(normalized));
}
import {
  getDefaultReminderTemplates,
  sanitizeReminderTemplates,
} from './reminder-service';

export const PRESET_ORDER: readonly SectorKey[] = [
  'psychology',
  'dietitian',
  'physiotherapy',
  'custom',
];

export function presetClinicId(sector: SectorKey): string {
  return `preset-${sector}`;
}

export const SECTOR_LABELS: Record<SectorKey, string> = {
  psychology: 'Psikolojik Danışmanlık',
  dietitian: 'Diyetisyen & Beslenme',
  physiotherapy: 'Fizyoterapi & Rehabilitasyon',
  custom: 'Özel İşletme',
};

export const SECTOR_SHORT_LABELS: Record<SectorKey, string> = {
  psychology: 'Psikolojik Danışmanlık',
  dietitian: 'Diyetisyen',
  physiotherapy: 'Fizyoterapi',
  custom: 'Özel İşletme',
};

export function buildGreetingForConfig(
  config: Pick<
    BusinessConfig,
    'sector' | 'businessName' | 'practitionerName' | 'assistantName'
  >
): string {
  const assistant = (config.assistantName || 'Mira').trim();
  const practitioner = config.practitionerName.trim();
  const business = config.businessName.trim();

  const rolePhrase =
    config.sector === 'dietitian'
      ? 'dijital beslenme asistanıyım'
      : config.sector === 'physiotherapy'
        ? 'dijital fizyoterapi asistanıyım'
        : 'dijital randevu asistanıyım';

  const genericNames = [
    'Psikolojik Danışmanlık',
    'Beslenme & Diyet',
    'Fizyoterapi & Rehabilitasyon',
    'Yeni İşletme',
  ];

  const ownerPrefix = practitioner
    ? `${practitioner} için ${rolePhrase}`
    : business && !genericNames.includes(business)
      ? `${business} ${rolePhrase}`
      : rolePhrase.replace(/asistanıyım$/, 'asistanınızım');

  const healthNote =
    config.sector === 'dietitian'
      ? 'tahlil veya sağlık detayı'
      : config.sector === 'physiotherapy'
        ? 'MR/rapor veya sağlık detayı'
        : 'sağlık/tanı detayı';

  const sessionWord =
    config.sector === 'dietitian' || config.sector === 'custom'
      ? 'görüşme saatini'
      : 'seans saatini';

  return `Merhaba! Ben **${assistant}**, ${ownerPrefix}. 🌿 Size en uygun ${sessionWord} planlamak için buradayım. Gizliliğiniz için sohbetimiz yalnızca randevu amaçlıdır; lütfen ${healthNote} paylaşmayın. Başlamak için **Onaylıyorum** yazabilir, dilediğiniz an **Verilerimi sil** diyerek kayıtlarınızı silebilirsiniz.`;
}

export const SECTOR_TEMPLATES: Record<SectorKey, BusinessConfig> = {
  psychology: {
    sector: 'psychology',
    businessName: 'Psikolojik Danışmanlık',
    practitionerName: '',
    assistantName: 'Lumina',
    assistantTitle: 'Lumina • Randevu Asistanı',
    assistantInitials: 'LM',
    greetingMessage:
      'Merhaba! Ben **Lumina**, dijital randevu asistanınızım. 🌿 Size en uygun seans saatini planlamak için buradayım. Gizliliğiniz için sohbetimiz yalnızca randevu amaçlıdır; lütfen sağlık veya tanı detayı paylaşmayın. Başlamak için **Onaylıyorum** yazabilir, dilediğiniz an **Verilerimi sil** diyerek kayıtlarınızı silebilirsiniz.',
    whatsappPhone: '',
    workStart: '09:30',
    workEnd: '20:30',
    bufferMinutes: 15,
    services: [
      {
        id: 'psy-intro',
        name: 'Online Ön Görüşme',
        durationMinutes: 20,
        mode: 'Online',
        intentTag: 'ONLINE_ON_GORUSME',
      },
      {
        id: 'psy-individual',
        name: 'Bireysel Danışmanlık Seansı',
        durationMinutes: 50,
        mode: 'Her İkisi',
        intentTag: 'BIREYSEL_SEANS',
      },
      {
        id: 'psy-couple',
        name: 'Çift & İlişki Danışmanlığı',
        durationMinutes: 60,
        mode: 'Yüz Yüze',
        intentTag: 'CIFT_DANISMANLIGI',
      },
    ],
    intakeQuestions: [
      { id: 'q1', prompt: 'Daha önce online görüşme deneyiminiz oldu mu?' },
      { id: 'q2', prompt: 'Hafta içi veya akşam hangi saat aralığı size daha uygun?' },
    ],
  },
  dietitian: {
    sector: 'dietitian',
    businessName: 'Beslenme & Diyet',
    practitionerName: '',
    assistantName: 'Ritim',
    assistantTitle: 'Ritim • Beslenme Asistanı',
    assistantInitials: 'RT',
    greetingMessage:
      'Merhaba! Ben **Ritim**, dijital beslenme asistanınızım. 🌿 Size en uygun görüşme saatini planlamak için buradayım. Gizliliğiniz için sohbetimiz yalnızca randevu amaçlıdır; lütfen tahlil veya sağlık detayı paylaşmayın. Başlamak için **Onaylıyorum** yazabilir, dilediğiniz an **Verilerimi sil** diyerek kayıtlarınızı silebilirsiniz.',
    whatsappPhone: '',
    workStart: '09:00',
    workEnd: '21:00',
    bufferMinutes: 15,
    services: [
      {
        id: 'diet-online',
        name: 'Online Diyet Ön Görüşmesi',
        durationMinutes: 30,
        mode: 'Online',
        intentTag: 'ONLINE_ON_GORUSME',
      },
      {
        id: 'diet-inbody',
        name: 'Klinik Vücut Analizi & Planlama',
        durationMinutes: 45,
        mode: 'Yüz Yüze',
        intentTag: 'KLINIK_ANALIZ',
      },
      {
        id: 'diet-followup',
        name: 'Haftalık Kontrol Görüşmesi',
        durationMinutes: 25,
        mode: 'Her İkisi',
        intentTag: 'HAFTALIK_KONTROL',
      },
    ],
    intakeQuestions: [
      {
        id: 'q1',
        prompt: 'Görüşmeyi online mı yoksa klinikte yüz yüze mi tercih edersiniz?',
      },
      {
        id: 'q2',
        prompt: 'Hangi gün ve saat aralığı iş/okul programınıza daha uygun?',
      },
    ],
  },
  physiotherapy: {
    sector: 'physiotherapy',
    businessName: 'Fizyoterapi & Rehabilitasyon',
    practitionerName: '',
    assistantName: 'Kine',
    assistantTitle: 'Kine • Fizyoterapi Asistanı',
    assistantInitials: 'KN',
    greetingMessage:
      'Merhaba! Ben **Kine**, dijital fizyoterapi asistanınızım. 🌿 Size en uygun seans saatini planlamak için buradayım. Gizliliğiniz için sohbetimiz yalnızca randevu amaçlıdır; lütfen MR/rapor veya sağlık detayı paylaşmayın. Başlamak için **Onaylıyorum** yazabilir, dilediğiniz an **Verilerimi sil** diyerek kayıtlarınızı silebilirsiniz.',
    whatsappPhone: '',
    workStart: '09:00',
    workEnd: '19:30',
    bufferMinutes: 15,
    services: [
      {
        id: 'physio-eval',
        name: 'İlk Değerlendirme & Seans Planı',
        durationMinutes: 45,
        mode: 'Yüz Yüze',
        intentTag: 'KLINIK_DEGERLENDIRME',
      },
      {
        id: 'physio-online',
        name: 'Online Egzersiz & Postür Danışmanlığı',
        durationMinutes: 30,
        mode: 'Online',
        intentTag: 'ONLINE_ON_GORUSME',
      },
      {
        id: 'physio-manual',
        name: 'Birebir Rehabilitasyon Seansı',
        durationMinutes: 50,
        mode: 'Yüz Yüze',
        intentTag: 'REHABILITASYON',
      },
    ],
    intakeQuestions: [
      {
        id: 'q1',
        prompt: 'İlk randevu için klinik lokasyonumuza ulaşım saat tercihiniz nedir?',
      },
      { id: 'q2', prompt: 'Daha önce merkezimizden randevu aldınız mı?' },
    ],
  },
  custom: {
    sector: 'custom',
    businessName: 'Yeni İşletme',
    practitionerName: '',
    assistantName: 'Mira',
    assistantTitle: 'Mira • Randevu Asistanı',
    assistantInitials: 'MR',
    greetingMessage:
      'Merhaba! Ben **Mira**, dijital randevu asistanınızım. 🌿 Size en uygun görüşme saatini planlamak için buradayım. Gizliliğiniz için sohbetimiz yalnızca randevu amaçlıdır; lütfen hassas sağlık detayı paylaşmayın. Başlamak için **Onaylıyorum** yazabilir, dilediğiniz an **Verilerimi sil** diyerek kayıtlarınızı silebilirsiniz.',
    whatsappPhone: '',
    workStart: '09:00',
    workEnd: '19:00',
    bufferMinutes: 15,
    services: [
      {
        id: 'cust-intro',
        name: 'Ücretsiz Tanışma Görüşmesi',
        durationMinutes: 20,
        mode: 'Online',
        intentTag: 'ONLINE_ON_GORUSME',
      },
      {
        id: 'cust-session',
        name: 'Birebir Danışmanlık Oturumu',
        durationMinutes: 60,
        mode: 'Her İkisi',
        intentTag: 'DANISMANLIK_OTURUMU',
      },
    ],
    intakeQuestions: [
      { id: 'q1', prompt: 'Görüşmeyi online mı yoksa yüz yüze mi planlayalım?' },
      { id: 'q2', prompt: 'Hangi gün ve saat aralığı size daha uygun?' },
    ],
  },
};

export const ENTRY_TRIGGERS: readonly EntryTriggerOption[] = [
  {
    intentCode: 'ONLINE_ON_GORUSME',
    label: 'Web Sitesi: Online Ön Görüşme Butonu',
    channel: 'Web Bağlantısı',
    prefilledMessage:
      'Merhaba, web sitenizden ulaşıyorum. Online ön görüşme için uygun saatleri öğrenebilir miyim?',
    description:
      'Kullanıcı web butonuna tıkladığında talep konusu otomatik iletilir; asistan tekrar hizmet sormadan uygun saatlere geçer.',
  },
  {
    intentCode: 'CEVAPSIZ_CAGRI_DONUS',
    label: 'Cevapsız Çağrı SMS Bağlantısı',
    channel: 'SMS Geri Dönüş',
    prefilledMessage:
      'Merhaba, az önce aradım fakat ulaşamadım. Uygun bir randevu planlamak istiyorum.',
    description:
      'Seanstayken kaçırılan telefon aramalarına giden otomatik SMS bağlantısından hızlı randevu akışını başlatır.',
  },
  {
    intentCode: 'KLINIK_QR_YUZ_YUZE',
    label: 'Klinik Masa QR Kodu',
    channel: 'Klinik QR',
    prefilledMessage:
      'Merhaba, klinikteki QR koddan yazıyorum. Yüz yüze bir sonraki randevumu ayarlamak istiyorum.',
    description:
      'Bekleme salonu veya kartvizit QR kodundan gelen danışanlara doğrudan yüz yüze takip saatleri önerir.',
  },
];

export const VOICE_NOTE_SAMPLES_BY_SECTOR: Record<SectorKey, readonly VoiceNoteSample[]> = {
  psychology: [
    {
      id: 'vn-psy-1',
      label: 'Akşam 18:00 sonrası online istek',
      durationSeconds: 14,
      transcript:
        'Merhaba, ben çalıştığım için sadece akşam 6 dan sonra online ön görüşme yapabilirim, yarın uygun yer var mı? Adım Zeynep Demir, daha önce online görüşme yaptım.',
      badgeHint: 'Akşam',
    },
    {
      id: 'vn-psy-2',
      label: 'Yüz yüze bireysel seans talebi',
      durationSeconds: 11,
      transcript:
        'İyi günler, adım Kerem Arslan. Hafta içi öğleden sonra klinikte yüz yüze bireysel danışmanlık seansı için boş saatleri görebilir miyim?',
      badgeHint: 'Yüz Yüze',
    },
    {
      id: 'vn-psy-3',
      label: 'Sağlık bilgisi gizlilik sınırı örneği',
      durationSeconds: 16,
      transcript:
        'Merhaba, son 6 aydır şiddetli panik atak ve depresyon yaşıyorum, doktorumun yazdığı antidepresan ilaç dozunu değiştirdik, travma geçmişimi buradan yazsam olur mu?',
      badgeHint: 'Gizlilik Sınırı',
    },
  ],
  dietitian: [
    {
      id: 'vn-diet-1',
      label: 'Akşam 18:00 sonrası online diyet talebi',
      durationSeconds: 13,
      transcript:
        'Merhaba, ben çalıştığım için sadece akşam 6 dan sonra online diyet görüşmesi yapabilirim, yarın yer var mı? Adım Elif Kaya.',
      badgeHint: 'Akşam',
    },
    {
      id: 'vn-diet-2',
      label: 'Klinikte vücut analizi talebi',
      durationSeconds: 10,
      transcript:
        'Selam, adım Burak Çetin. Yarın sabah veya öğle arası klinikte yüz yüze vücut analizi ve planlama randevusu almak istiyorum.',
      badgeHint: 'Yüz Yüze',
    },
    {
      id: 'vn-diet-3',
      label: 'Tahlil paylaşımı gizlilik sınırı örneği',
      durationSeconds: 15,
      transcript:
        'Merhaba, kan tahlilimde insülin direnci ve hipotiroidi çıktı, kullandığım tiroid ilacı ve semptomlarımı buradan paylaşabilir miyim?',
      badgeHint: 'Gizlilik Sınırı',
    },
  ],
  physiotherapy: [
    {
      id: 'vn-phys-1',
      label: 'Akşam online postür danışmanlığı',
      durationSeconds: 12,
      transcript:
        'Merhaba, çalıştığım için akşam 18:00 sonrası online egzersiz ve postür danışmanlığı alabilir miyim, yarın müsaitlik var mı? Adım Deniz Koç.',
      badgeHint: 'Akşam',
    },
    {
      id: 'vn-phys-2',
      label: 'Yüz yüze ilk değerlendirme talebi',
      durationSeconds: 11,
      transcript:
        'İyi günler, adım Ahmet Şahin. İlk değerlendirme için yarın öğleden sonra merkezde yüz yüze hangi saatler uygun?',
      badgeHint: 'Yüz Yüze',
    },
    {
      id: 'vn-phys-3',
      label: 'MR raporu gizlilik sınırı örneği',
      durationSeconds: 14,
      transcript:
        'Merhaba, bel fıtığı MR raporumu ve kullandığım ağrı kesici ilaçları buradan göndersem tanı koyabilir misiniz?',
      badgeHint: 'Gizlilik Sınırı',
    },
  ],
  custom: [
    {
      id: 'vn-cust-1',
      label: 'Akşam 18:00 sonrası online görüşme',
      durationSeconds: 12,
      transcript:
        'Merhaba, mesai sonrası akşam 6 dan sonra ücretsiz online tanışma görüşmesi için yarın yeriniz var mı? Adım Caner Öz.',
      badgeHint: 'Akşam',
    },
    {
      id: 'vn-cust-2',
      label: 'Yüz yüze danışmanlık oturumu',
      durationSeconds: 10,
      transcript:
        'Selam, adım Melis Akın. Yarın öğleden sonra ofiste yüz yüze birebir danışmanlık oturumu planlamak istiyorum.',
      badgeHint: 'Yüz Yüze',
    },
    {
      id: 'vn-cust-3',
      label: 'Hassas veri gizlilik sınırı örneği',
      durationSeconds: 13,
      transcript:
        'Merhaba, tıbbi teşhisim ve reçeteli ilaç geçmişimle ilgili detayları bu sohbette paylaşmak istiyorum.',
      badgeHint: 'Gizlilik Sınırı',
    },
  ],
};

export function createPresetClinics(): StoredClinicProfile[] {
  return PRESET_ORDER.map((sector) => {
    const base = structuredClone(SECTOR_TEMPLATES[sector]);
    return {
      ...base,
      id: presetClinicId(sector),
      reminderTemplates: getDefaultReminderTemplates(base),
      calendarSync: sanitizeCalendarSyncSettings(undefined),
      isPreset: true,
    };
  });
}

function clampString(value: string | undefined, maxLen: number, fallback = ''): string {
  return (value ?? fallback).trim().slice(0, maxLen);
}

function sanitizeId(raw: string, maxLen = 64): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, maxLen);
  return cleaned || `id-${Date.now()}`;
}

export function validateBusinessConfig(config: BusinessConfig): {
  valid: boolean;
  error?: string;
} {
  if (config.businessName.trim().length < 2) {
    return { valid: false, error: 'İşletme adı en az 2 karakter olmalıdır.' };
  }
  const phoneDigits = config.whatsappPhone.replace(/\D/g, '');
  if (phoneDigits.length > 0 && !normalizeWhatsAppPhone(phoneDigits, '')) {
    return {
      valid: false,
      error: 'Geçerli bir WhatsApp numarası girin (örn. 0532 000 00 00) veya boş bırakın.',
    };
  }
  if (!/^\d{2}:\d{2}$/.test(config.workStart) || !/^\d{2}:\d{2}$/.test(config.workEnd)) {
    return { valid: false, error: 'Çalışma saatleri HH:mm biçiminde olmalıdır.' };
  }
  if (Array.isArray(config.workingDays) && config.workingDays.length === 0) {
    return { valid: false, error: 'En az bir çalışma günü seçmelisiniz.' };
  }
  if (config.lunchBreak?.enabled) {
    if (
      !/^\d{2}:\d{2}$/.test(config.lunchBreak.start || '') ||
      !/^\d{2}:\d{2}$/.test(config.lunchBreak.end || '')
    ) {
      return { valid: false, error: 'Öğle arası saatleri HH:mm biçiminde olmalıdır.' };
    }
    if (config.lunchBreak.end <= config.lunchBreak.start) {
      return { valid: false, error: 'Öğle arası bitiş saati başlangıç saatinden sonra olmalıdır.' };
    }
  }
  if (!Array.isArray(config.services) || config.services.length === 0) {
    return { valid: false, error: 'En az bir hizmet tanımlamalısınız.' };
  }
  for (const srv of config.services) {
    if (!srv.name || srv.name.trim().length < 2) {
      return {
        valid: false,
        error: 'Her hizmet adı en az 2 karakter olmalıdır.',
      };
    }
  }
  for (const q of config.intakeQuestions) {
    if (!q.prompt || q.prompt.trim().length < 5) {
      return {
        valid: false,
        error: 'Ön görüşme soruları en az 5 karakter olmalıdır (kullanmıyorsanız silebilirsiniz).',
      };
    }
    const check = validateIntakeQuestionNonMedical(q.prompt);
    if (!check.valid) {
      return { valid: false, error: check.reason };
    }
  }
  return { valid: true };
}

function slugifyClinicName(raw: string): string {
  const trMap: Record<string, string> = {
    ç: 'c',
    Ç: 'c',
    ğ: 'g',
    Ğ: 'g',
    ı: 'i',
    İ: 'i',
    I: 'i',
    ö: 'o',
    Ö: 'o',
    ş: 's',
    Ş: 's',
    ü: 'u',
    Ü: 'u',
  };
  return raw
    .split('')
    .map((ch) => trMap[ch] ?? ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 22);
}

function randomSlugSuffix(): string {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(4);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.floor(0x10000000 + Math.random() * 0xefffffff).toString(16);
}

export function generatePublicClinicCode(businessName: string): string {
  const base = slugifyClinicName(businessName) || 'klinik';
  return `${base}-${randomSlugSuffix()}`;
}

export function sanitizeBusinessConfig(
  config: BusinessConfig,
  isPreset: boolean
): StoredClinicProfile {
  const sector: SectorKey = PRESET_ORDER.includes(config.sector)
    ? config.sector
    : 'custom';
  const fallback = SECTOR_TEMPLATES[sector];
  const businessName =
    clampString(config.businessName, 100) || fallback.businessName;
  const practitionerName = clampString(config.practitionerName, 100);
  const assistantName =
    clampString(config.assistantName, 40) || fallback.assistantName || 'Mira';
  const assistantTitle =
    clampString(config.assistantTitle, 100) || `${assistantName} • Randevu Asistanı`;
  const assistantInitials =
    clampString(config.assistantInitials, 4) ||
    assistantName.slice(0, 2).toLocaleUpperCase('tr-TR') ||
    'MR';
  const greetingMessage =
    clampString(config.greetingMessage, 600) ||
    buildGreetingForConfig({
      sector,
      businessName,
      practitionerName,
      assistantName,
    });
  const normalizedPhone = normalizeWhatsAppPhone(config.whatsappPhone || '', '');
  const whatsappPhone =
    isPreset && LEGACY_PLACEHOLDER_PHONES.has(normalizedPhone)
      ? ''
      : normalizedPhone;
  const workStart = /^\d{2}:\d{2}$/.test(config.workStart || '')
    ? config.workStart
    : fallback.workStart;
  const workEnd = /^\d{2}:\d{2}$/.test(config.workEnd || '')
    ? config.workEnd
    : fallback.workEnd;
  const bufferMinutes = Math.min(
    60,
    Math.max(0, Math.round(Number(config.bufferMinutes) || 0))
  );

  const rawServices =
    Array.isArray(config.services) && config.services.length > 0
      ? config.services
      : fallback.services;
  const services: ServiceItem[] = rawServices.slice(0, 10).map((s, idx) => ({
    id: sanitizeId(s.id || `srv-${idx + 1}`, 64),
    name: clampString(s.name, 80) || 'Görüşme',
    durationMinutes: Math.min(
      180,
      Math.max(10, Math.round(Number(s.durationMinutes) || 30))
    ),
    mode:
      s.mode === 'Online' || s.mode === 'Yüz Yüze' || s.mode === 'Her İkisi'
        ? s.mode
        : 'Online',
    intentTag: clampString(s.intentTag, 48) || 'ONLINE_ON_GORUSME',
  }));

  const intakeQuestions = (
    Array.isArray(config.intakeQuestions) ? config.intakeQuestions : []
  )
    .slice(0, 2)
    .map((q, idx) => ({
      id: sanitizeId(q.id || `q-${idx + 1}`, 64),
      prompt:
        clampString(q.prompt, 180) ||
        'Hangi gün ve saat aralığı size daha uygun?',
    }));

  const defaults = getDefaultReminderTemplates({
    sector,
    businessName,
    practitionerName,
  });

  const cleanPublicCode =
    typeof config.publicCode === 'string' &&
    /^[a-z0-9][a-z0-9-]{4,46}[a-z0-9]$/.test(config.publicCode.trim())
      ? config.publicCode.trim()
      : generatePublicClinicCode(businessName);

  const cleanWorkingDays = Array.isArray(config.workingDays)
    ? Array.from(
        new Set(
          config.workingDays.filter(
            (d): d is number => Number.isInteger(d) && d >= 0 && d <= 6
          )
        )
      )
    : undefined;
  const cleanLunchBreak =
    config.lunchBreak && typeof config.lunchBreak === 'object'
      ? {
          enabled: Boolean(config.lunchBreak.enabled),
          start: /^\d{2}:\d{2}$/.test(config.lunchBreak.start || '')
            ? config.lunchBreak.start
            : '12:30',
          end: /^\d{2}:\d{2}$/.test(config.lunchBreak.end || '')
            ? config.lunchBreak.end
            : '13:30',
        }
      : undefined;

  return {
    id: sanitizeId(
      config.id || (isPreset ? presetClinicId(sector) : `clinic-${Date.now()}`),
      64
    ),
    publicCode: cleanPublicCode,
    sector,
    businessName: businessName.length >= 2 ? businessName : fallback.businessName,
    practitionerName,
    assistantName,
    assistantTitle,
    assistantInitials,
    greetingMessage:
      greetingMessage.length >= 10
        ? greetingMessage
        : fallback.greetingMessage || 'Merhaba! Randevu planlamak için buradayım.',
    whatsappPhone,
    workStart,
    workEnd,
    bufferMinutes,
    ...(cleanWorkingDays && cleanWorkingDays.length > 0
      ? { workingDays: cleanWorkingDays }
      : {}),
    ...(cleanLunchBreak ? { lunchBreak: cleanLunchBreak } : {}),
    services,
    intakeQuestions,
    reminderTemplates: sanitizeReminderTemplates(config.reminderTemplates, defaults),
    calendarSync: sanitizeCalendarSyncSettings(config.calendarSync),
    isPreset,
  };
}
