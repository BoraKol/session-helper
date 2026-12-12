import { SECTOR_TEMPLATES } from './sector-templates';
import type { BusinessConfig, ChatSession } from '../entities';

export type ShowcaseSectorId =
  | 'dental'
  | 'psychology'
  | 'dietitian'
  | 'physiotherapy';

export interface ShowcaseBookingSummary {
  serviceName: string;
  slotLabel: string;
  mode: 'Online' | 'Yüz Yüze';
}

export interface ShowcaseMessage {
  id: string;
  sender: 'client' | 'ai';
  text: string;
  time: string;
  bookingSummary?: ShowcaseBookingSummary;
}

export interface ShowcaseClinicProfile {
  id: ShowcaseSectorId;
  tabLabel: string;
  businessName: string;
  accountLabel: string;
  avatarKind: 'tooth' | 'mind' | 'leaf' | 'activity';
  initials: string;
  scenarioCaption: string;
  defaultConfirmedSummary: ShowcaseBookingSummary;
  quickReplies: string[];
  morningSlotsText: string;
  afternoonSlotsText: string;
  eveningSlotsText: string;
  defaultServiceName: string;
  defaultMode: 'Online' | 'Yüz Yüze';
  scriptedMessages: ShowcaseMessage[];
  apiConfig: BusinessConfig;
}

const DENTAL_CONFIG: BusinessConfig = {
  id: 'showcase-dental',
  sector: 'custom',
  businessName: 'Pera Diş Kliniği',
  practitionerName: 'Dt. Selin Kaya',
  assistantName: 'Pera',
  assistantTitle: 'Pera Diş Kliniği',
  assistantInitials: 'PD',
  greetingMessage:
    'Aramanızı kaçırdığımız için kusura bakmayın. Size nasıl yardımcı olabilirim?',
  whatsappPhone: '905321004510',
  workStart: '09:00',
  workEnd: '19:00',
  bufferMinutes: 15,
  services: [
    {
      id: 'dental-checkup',
      name: 'Muayene ve Diş Taşı Temizliği',
      durationMinutes: 30,
      mode: 'Yüz Yüze',
      intentTag: 'DIS_MUAYENE',
    },
    {
      id: 'dental-whitening',
      name: 'Diş Beyazlatma Ön Değerlendirme',
      durationMinutes: 30,
      mode: 'Yüz Yüze',
      intentTag: 'BEYAZLATMA',
    },
    {
      id: 'dental-implant',
      name: 'İmplant & Protez Planlama',
      durationMinutes: 45,
      mode: 'Yüz Yüze',
      intentTag: 'IMPLANT_PLANLAMA',
    },
  ],
  intakeQuestions: [
    { id: 'dq1', prompt: 'En son diş temizliğinizi ne zaman yaptırmıştınız?' },
    {
      id: 'dq2',
      prompt: 'Genellikle sabah mı yoksa öğleden sonra saatleri mi size daha uygun olur?',
    },
  ],
};

export const SHOWCASE_PROFILES: Record<ShowcaseSectorId, ShowcaseClinicProfile> = {
  dental: {
    id: 'dental',
    tabLabel: 'Diş Kliniği',
    businessName: 'Pera Diş Kliniği',
    accountLabel: 'İşletme Hesabı',
    avatarKind: 'tooth',
    initials: 'PD',
    scenarioCaption: 'Cevapsız aramadan 2 dakikada onaylı muayene randevusu',
    defaultConfirmedSummary: {
      serviceName: 'Muayene ve Diş Taşı Temizliği',
      slotLabel: 'Pazartesi · 09:30',
      mode: 'Yüz Yüze',
    },
    quickReplies: [
      'Öğleden sonra saatleriniz nedir?',
      'Salı 10:00 için ayıralım',
      'Fiyat bilgisi alabilir miyim?',
    ],
    morningSlotsText:
      'Cuma: 09:00, 10:00 · Pazartesi: 09:30, 11:00 · Salı: 10:00 saatlerimiz müsait. Hangisi sizin için uygun?',
    afternoonSlotsText:
      'Cuma: 14:00, 15:30 · Pazartesi: 13:30, 16:00 · Salı: 15:00 saatlerimiz müsait. Hangisini ayıralım?',
    eveningSlotsText:
      'Kliniğimiz 19:00’a kadar açıktır. Pazartesi 17:30 ve Salı 18:00 müsait. Hangisi size uyar?',
    defaultServiceName: 'Muayene ve Diş Taşı Temizliği',
    defaultMode: 'Yüz Yüze',
    scriptedMessages: [
      { id: 'd1', sender: 'client', text: 'Merhaba, az önce aradım ulaşamadım', time: '12:44' },
      {
        id: 'd2',
        sender: 'ai',
        text: 'Aramanızı kaçırdığımız için kusura bakmayın. Size nasıl yardımcı olabilirim?',
        time: '12:44',
      },
      {
        id: 'd3',
        sender: 'client',
        text: 'Muayene ve diş taşı temizliği için randevu almak istiyorum',
        time: '12:45',
      },
      {
        id: 'd4',
        sender: 'ai',
        text: 'Tabii, memnuniyetle yardımcı oluruz. En son diş temizliğinizi ne zaman yaptırmıştınız?',
        time: '12:45',
      },
      { id: 'd5', sender: 'client', text: 'Yaklaşık bir yıl önce', time: '12:46' },
      {
        id: 'd6',
        sender: 'ai',
        text: 'Teşekkürler, bu bilgi yeterli. Genellikle sabah mı yoksa öğleden sonra saatleri mi size daha uygun olur?',
        time: '12:46',
      },
      { id: 'd7', sender: 'client', text: 'Sabah saatleri', time: '12:46' },
      {
        id: 'd8',
        sender: 'ai',
        text: 'Cuma: 09:00, 10:00 · Pazartesi: 09:30, 11:00 · Salı: 10:00 saatlerimiz müsait. Hangisi sizin için uygun?',
        time: '12:46',
      },
      { id: 'd9', sender: 'client', text: 'Pazartesi 09:30', time: '12:47' },
      {
        id: 'd10',
        sender: 'ai',
        text: 'Harika, Pazartesi 09:30 için Muayene ve Diş Taşı Temizliği randevunuzu ayırdım. Takvim davetiniz ve hatırlatma mesajınız hazırlandı.',
        time: '12:47',
        bookingSummary: {
          serviceName: 'Muayene ve Diş Taşı Temizliği',
          slotLabel: 'Pazartesi · 09:30',
          mode: 'Yüz Yüze',
        },
      },
    ],
    apiConfig: DENTAL_CONFIG,
  },
  psychology: {
    id: 'psychology',
    tabLabel: 'Psikolog',
    businessName: 'Lumina Danışmanlık',
    accountLabel: 'İşletme Hesabı',
    avatarKind: 'mind',
    initials: 'LD',
    scenarioCaption: 'Seanstayken gelen mesaja gizlilik odaklı online randevu',
    defaultConfirmedSummary: {
      serviceName: 'Online Ön Görüşme',
      slotLabel: 'Yarın · 18:15',
      mode: 'Online',
    },
    quickReplies: [
      'Yüz yüze seans saatleri nedir?',
      'Yarın 19:15 uygun olur mu?',
      'Seans süresi ne kadar?',
    ],
    morningSlotsText:
      'Yarın sabah 10:00 ve 11:30, Perşembe 09:30 saatlerimiz müsait. Hangisini sizin için ayıralım?',
    afternoonSlotsText:
      'Yarın öğleden sonra 14:00 ve 16:00, Perşembe 15:00 müsait. Hangisi programınıza uyar?',
    eveningSlotsText:
      'Yarın akşam 18:15 ve 19:15, Perşembe 18:30 saatlerimiz müsait. Hangisi sizin için uygun?',
    defaultServiceName: 'Online Ön Görüşme',
    defaultMode: 'Online',
    scriptedMessages: [
      { id: 'p1', sender: 'client', text: 'Merhaba, az önce aradım ama seanstasınız sanırım', time: '17:38' },
      {
        id: 'p2',
        sender: 'ai',
        text: 'Aramanızı kaçırdığımız için kusura bakmayın. Size nasıl yardımcı olabilirim? (Gizliliğiniz için bu sohbette yalnızca randevu planlaması yapıyoruz.)',
        time: '17:38',
      },
      {
        id: 'p3',
        sender: 'client',
        text: 'İlk kez online ön görüşme için randevu almak istiyorum',
        time: '17:39',
      },
      {
        id: 'p4',
        sender: 'ai',
        text: 'Memnuniyetle. Görüşmeyi hafta içi gündüz mü yoksa mesai sonrası akşam saatlerinde mi tercih edersiniz?',
        time: '17:39',
      },
      { id: 'p5', sender: 'client', text: 'Çalıştığım için 18:00 sonrası daha uygun', time: '17:40' },
      {
        id: 'p6',
        sender: 'ai',
        text: 'Yarın 18:15 ve 19:15, Perşembe 18:30 saatlerimiz müsait. Hangisi sizin için uygun?',
        time: '17:40',
      },
      { id: 'p7', sender: 'client', text: 'Yarın 18:15 uygun', time: '17:41' },
      {
        id: 'p8',
        sender: 'ai',
        text: 'Yarın 18:15 için Online Ön Görüşme (20 dk) randevunuz onaylandı. Görüşme bağlantınız ve isimsiz takvim davetiniz hazırlandı.',
        time: '17:41',
        bookingSummary: {
          serviceName: 'Online Ön Görüşme',
          slotLabel: 'Yarın · 18:15',
          mode: 'Online',
        },
      },
    ],
    apiConfig: {
      ...SECTOR_TEMPLATES.psychology,
      businessName: 'Lumina Danışmanlık',
    },
  },
  dietitian: {
    id: 'dietitian',
    tabLabel: 'Diyetisyen',
    businessName: 'Ritim Beslenme Kliniği',
    accountLabel: 'İşletme Hesabı',
    avatarKind: 'leaf',
    initials: 'RB',
    scenarioCaption: 'Online veya yüz yüze vücut analizi için otomatik planlama',
    defaultConfirmedSummary: {
      serviceName: 'Klinik Vücut Analizi & Planlama',
      slotLabel: 'Yarın · 14:30',
      mode: 'Yüz Yüze',
    },
    quickReplies: [
      'Online görüşme saatleriniz nedir?',
      'Yarın 16:00 için ayıralım',
      'Vücut analizi ne kadar sürüyor?',
    ],
    morningSlotsText:
      'Yarın sabah 09:30 ve 11:00, Cuma 10:00 saatlerimiz müsait. Hangisini tercih edersiniz?',
    afternoonSlotsText:
      'Yarın öğleden sonra 14:30 ve 16:00, Cuma 15:00 saatlerimiz müsait. Hangisi sizin için uygun?',
    eveningSlotsText:
      'Yarın akşam 18:00 ve 19:30 online görüşme için müsait. Hangisini ayıralım?',
    defaultServiceName: 'Klinik Vücut Analizi & Planlama',
    defaultMode: 'Yüz Yüze',
    scriptedMessages: [
      { id: 'di1', sender: 'client', text: 'Merhaba, telefonla ulaşamadım bilgi alabilir miyim?', time: '11:12' },
      {
        id: 'di2',
        sender: 'ai',
        text: 'Aramanızı kaçırdığımız için kusura bakmayın. Beslenme danışmanlığı için nasıl yardımcı olabilirim?',
        time: '11:12',
      },
      {
        id: 'di3',
        sender: 'client',
        text: 'Klinikte vücut analizi ve beslenme planı için randevu istiyorum',
        time: '11:13',
      },
      {
        id: 'di4',
        sender: 'ai',
        text: 'Harika, ilk ölçüm ve planlama 45 dakika sürüyor. Sabah mı yoksa öğleden sonra saatleri mi size daha uygun?',
        time: '11:13',
      },
      { id: 'di5', sender: 'client', text: 'Öğleden sonra olursa süper olur', time: '11:14' },
      {
        id: 'di6',
        sender: 'ai',
        text: 'Yarın 14:30 ve 16:00, Cuma 15:00 saatlerimiz müsait. Hangisini sizin için ayıralım?',
        time: '11:14',
      },
      { id: 'di7', sender: 'client', text: 'Yarın 14:30 lütfen', time: '11:15' },
      {
        id: 'di8',
        sender: 'ai',
        text: 'Yarın 14:30 için Klinik Vücut Analizi & Planlama randevunuz oluşturuldu. Görüşmeden önce hatırlatma mesajı ileteceğiz.',
        time: '11:15',
        bookingSummary: {
          serviceName: 'Klinik Vücut Analizi & Planlama',
          slotLabel: 'Yarın · 14:30',
          mode: 'Yüz Yüze',
        },
      },
    ],
    apiConfig: {
      ...SECTOR_TEMPLATES.dietitian,
      businessName: 'Ritim Beslenme Kliniği',
    },
  },
  physiotherapy: {
    id: 'physiotherapy',
    tabLabel: 'Fizyoterapi',
    businessName: 'Kine Fizyoterapi',
    accountLabel: 'İşletme Hesabı',
    avatarKind: 'activity',
    initials: 'KF',
    scenarioCaption: 'İlk değerlendirme seansı için hızlı saat teyidi',
    defaultConfirmedSummary: {
      serviceName: 'İlk Değerlendirme & Seans Planı',
      slotLabel: 'Yarın · 15:00',
      mode: 'Yüz Yüze',
    },
    quickReplies: [
      'Sabah seansınız var mı?',
      'Yarın 17:15 için ayıralım',
      'Online postür değerlendirmesi var mı?',
    ],
    morningSlotsText:
      'Yarın sabah 09:30 ve 11:00, Perşembe 10:30 müsait. Hangisi sizin için uygun?',
    afternoonSlotsText:
      'Yarın 15:00 ve 17:15, Perşembe 16:00 saatlerimiz müsait. Hangisini ayıralım?',
    eveningSlotsText:
      'Son değerlendirme seansımız 18:15’te başlıyor. Yarın 18:15 veya Perşembe 18:00 sizin için uygun mu?',
    defaultServiceName: 'İlk Değerlendirme & Seans Planı',
    defaultMode: 'Yüz Yüze',
    scriptedMessages: [
      { id: 'f1', sender: 'client', text: 'Merhaba, az önce aradım randevu için', time: '14:20' },
      {
        id: 'f2',
        sender: 'ai',
        text: 'Aramanızı kaçırdığımız için kusura bakmayın. Size nasıl yardımcı olabilirim?',
        time: '14:20',
      },
      {
        id: 'f3',
        sender: 'client',
        text: 'İlk değerlendirme ve postür seansı için boş yeriniz var mı?',
        time: '14:21',
      },
      {
        id: 'f4',
        sender: 'ai',
        text: 'Tabii, ilk değerlendirme merkezimizde 45 dakika sürüyor. Daha önce kliniğimize gelmiş miydiniz?',
        time: '14:21',
      },
      { id: 'f5', sender: 'client', text: 'Hayır, ilk kez geleceğim', time: '14:22' },
      {
        id: 'f6',
        sender: 'ai',
        text: 'Hoş geldiniz. Yarın 15:00 ve 17:15, Perşembe 16:00 saatlerimiz müsait. Hangisi sizin için uygun?',
        time: '14:22',
      },
      { id: 'f7', sender: 'client', text: 'Yarın 15:00 olsun', time: '14:23' },
      {
        id: 'f8',
        sender: 'ai',
        text: 'Yarın 15:00 için İlk Değerlendirme & Seans Planı randevunuz ayrıldı. Konum ve takvim davetiniz hazırlandı.',
        time: '14:23',
        bookingSummary: {
          serviceName: 'İlk Değerlendirme & Seans Planı',
          slotLabel: 'Yarın · 15:00',
          mode: 'Yüz Yüze',
        },
      },
    ],
    apiConfig: {
      ...SECTOR_TEMPLATES.physiotherapy,
      businessName: 'Kine Fizyoterapi',
    },
  },
};

export const SHOWCASE_SECTOR_ORDER: readonly ShowcaseSectorId[] = [
  'dental',
  'psychology',
  'dietitian',
  'physiotherapy',
];

export function formatCurrentTimeHHMM(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function buildShowcaseSession(
  profile: ShowcaseClinicProfile,
  messages: ShowcaseMessage[]
): ChatSession {
  const nowIso = new Date().toISOString();
  return {
    sessionId: `showcase-${profile.id}`,
    hashedPhone: 'a'.repeat(64),
    displayPhoneMasked: '+90 5** *** ** 00',
    localClientName: 'Ziyaretçi',
    consentStatus: 'CONSENT_GRANTED',
    consentTimestamp: nowIso,
    humanTakeover: false,
    messages: messages.slice(-8).map((m) => ({
      id: m.id,
      sender: m.sender,
      text: m.text,
      timestamp: nowIso,
    })),
    intakeAnswers: {},
    updatedAt: nowIso,
  };
}

export function generateShowcaseReply(
  profile: ShowcaseClinicProfile,
  userText: string
): { replyText: string; bookingSummary?: ShowcaseBookingSummary } {
  const lower = userText.trim().toLocaleLowerCase('tr-TR');

  const timeMatch = userText.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
  if (timeMatch) {
    const normalizedTime = `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}`;
    const dayMatch = userText.match(
      /(pazartesi|salı|çarşamba|perşembe|cuma|cumartesi|yarın|bugün)/i
    );
    const dayLabel = dayMatch
      ? dayMatch[1].charAt(0).toLocaleUpperCase('tr-TR') +
        dayMatch[1].slice(1).toLocaleLowerCase('tr-TR')
      : 'Yarın';
    const isOnline = lower.includes('online') || profile.defaultMode === 'Online';
    const mode: 'Online' | 'Yüz Yüze' = isOnline ? 'Online' : 'Yüz Yüze';

    return {
      replyText: `Harika, ${dayLabel} ${normalizedTime} için ${profile.defaultServiceName} randevunuzu ayırdım. Takvim davetiniz ve hatırlatma mesajınız hazırlandı.`,
      bookingSummary: {
        serviceName: profile.defaultServiceName,
        slotLabel: `${dayLabel} · ${normalizedTime}`,
        mode,
      },
    };
  }

  if (
    lower.includes('fiyat') ||
    lower.includes('ücret') ||
    lower.includes('ne kadar') ||
    lower.includes('süre')
  ) {
    const primary = profile.apiConfig.services[0];
    return {
      replyText: `${primary.name} görüşmemiz ortalama ${primary.durationMinutes} dakika sürüyor. Güncel seans ve ücret bilgisi ilk randevu teyidinde paylaşılır. Sabah mı yoksa öğleden sonra saatlerine bakalım?`,
    };
  }

  if (lower.includes('sabah')) return { replyText: profile.morningSlotsText };
  if (lower.includes('akşam') || lower.includes('18') || lower.includes('mesai')) {
    return { replyText: profile.eveningSlotsText };
  }
  if (lower.includes('öğle') || lower.includes('öğleden')) {
    return { replyText: profile.afternoonSlotsText };
  }
  if (lower.includes('online')) {
    return { replyText: `Online görüşme için ${profile.eveningSlotsText}` };
  }
  if (lower.includes('yüz yüze') || lower.includes('klinik')) {
    return { replyText: `Klinikte yüz yüze görüşme için ${profile.afternoonSlotsText}` };
  }
  if (lower.includes('aradım') || lower.includes('ulaşamadım')) {
    return {
      replyText:
        'Aramanızı kaçırdığımız için kusura bakmayın. Hangi işlem için randevu planlamak istersiniz? Sabah ya da öğleden sonra uygun saatlerimizi hemen paylaşabilirim.',
    };
  }

  return { replyText: `Memnuniyetle yardımcı olurum. ${profile.afternoonSlotsText}` };
}
