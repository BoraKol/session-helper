import type { BookingRecord, BusinessConfig } from '@/domain/entities';
import {
  detectSensitiveMedicalContent,
  getAvailableSlots,
  getUpcomingDates,
  normalizeWhatsAppPhone,
} from '@/domain/services';

export const PUBLIC_DEMO_PREVIEW_KEY = 'sh_public_demo_preview_v1';

export interface PublicServiceItem {
  id: string;
  name: string;
  durationMinutes: number;
  mode: 'Online' | 'Yüz Yüze' | 'Her İkisi';
}

export interface PublicIntakeQuestionItem {
  id: string;
  prompt: string;
}

export interface PublicDaySlots {
  date: string;
  dateLabel: string;
  times: string[];
}

export interface PublicClinicProfile {
  publicCode: string;
  businessName: string;
  practitionerName: string;
  assistantName: string;
  assistantTitle: string;
  assistantInitials: string;
  sector: string;
  whatsappPhone: string;
  workStart: string;
  workEnd: string;
  bufferMinutes: number;
  workingDays?: number[];
  lunchBreak?: {
    enabled: boolean;
    start: string;
    end: string;
  };
  greetingMessage: string;
  services: PublicServiceItem[];
  intakeQuestions: PublicIntakeQuestionItem[];
}

export interface PublicClinicResponse {
  clinic: PublicClinicProfile;
  slotsByService: Record<string, PublicDaySlots[]>;
  aiEnabled: boolean;
  isDemoPreview?: boolean;
}

function formatDateLabelTR(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
  return dt.toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'long',
    weekday: 'short',
    timeZone: 'Europe/Istanbul',
  });
}

/**
 * Stores ONLY public, Zero-PII business settings & free time slots in LocalStorage
 * so prospective users in Demo mode can preview the 7/24 public client link in a new tab.
 */
export function saveDemoPublicPreview(
  config: BusinessConfig,
  bookings: BookingRecord[],
  demoCode: string
): void {
  if (typeof window === 'undefined') return;
  try {
    const clinic: PublicClinicProfile = {
      publicCode: demoCode,
      businessName: config.businessName.trim() || 'Örnek Klinik',
      practitionerName: config.practitionerName.trim(),
      assistantName: config.assistantName?.trim() || 'Mira',
      assistantTitle:
        config.assistantTitle?.trim() ||
        `${config.assistantName?.trim() || 'Mira'} • Randevu Asistanı`,
      assistantInitials:
        config.assistantInitials?.trim() ||
        (config.assistantName?.trim() || 'MR').slice(0, 2).toLocaleUpperCase('tr-TR'),
      sector: config.sector,
      whatsappPhone: normalizeWhatsAppPhone(config.whatsappPhone, ''),
      workStart: config.workStart || '09:00',
      workEnd: config.workEnd || '18:00',
      bufferMinutes: config.bufferMinutes ?? 15,
      ...(config.workingDays ? { workingDays: config.workingDays } : {}),
      ...(config.lunchBreak ? { lunchBreak: config.lunchBreak } : {}),
      greetingMessage: `Merhaba! Ben ${config.assistantName || 'Mira'}, ${config.businessName.trim() || 'Kliniğimiz'} 7/24 Randevu ve Bilgi Asistanıyım. Hizmetlerimiz, çalışma saatlerimiz veya müsait randevular hakkında sorabilir, sağdaki formdan saniyeler içinde yerinizi ayırtabilirsiniz.`,
      services: config.services.map((s) => ({
        id: s.id,
        name: s.name,
        durationMinutes: s.durationMinutes,
        mode: s.mode,
      })),
      intakeQuestions: config.intakeQuestions.slice(0, 2).map((q) => ({
        id: q.id,
        prompt: q.prompt,
      })),
    };

    const upcomingDates = getUpcomingDates(10);
    const slotsByService: Record<string, PublicDaySlots[]> = {};
    for (const srv of config.services) {
      const days: PublicDaySlots[] = [];
      for (const dateISO of upcomingDates) {
        const free = getAvailableSlots({
          config,
          date: dateISO,
          durationMinutes: srv.durationMinutes,
          existingBookings: bookings,
        });
        if (free.length > 0) {
          days.push({
            date: dateISO,
            dateLabel: formatDateLabelTR(dateISO),
            times: free.map((f) => f.startTime),
          });
        }
      }
      slotsByService[srv.id] = days;
    }

    const payload: PublicClinicResponse = {
      clinic,
      slotsByService,
      aiEnabled: false,
      isDemoPreview: true,
    };
    window.localStorage.setItem(PUBLIC_DEMO_PREVIEW_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

export function loadDemoPublicPreview(code: string): PublicClinicResponse | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PUBLIC_DEMO_PREVIEW_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PublicClinicResponse;
    if (parsed?.clinic?.publicCode === code) {
      return { ...parsed, isDemoPreview: true };
    }
    return null;
  } catch {
    return null;
  }
}

export function buildLocalDemoChatReply(
  data: PublicClinicResponse,
  userMessage: string
): {
  replyText: string;
  suggestedDate: string | null;
  suggestedTime: string | null;
  medicalGuardTriggered: boolean;
} {
  if (detectSensitiveMedicalContent(userMessage).detected) {
    return {
      replyText:
        'Gizliliğiniz gereği sohbet üzerinden sağlık durumu, tanı, ilaç veya tahlil bilgisi paylaşılmamaktadır. Bu detayları görüşmeniz sırasında uzmanınızla paylaşabilirsiniz. Randevu planlamak için uygun gün ve saat seçebilirsiniz.',
      suggestedDate: null,
      suggestedTime: null,
      medicalGuardTriggered: true,
    };
  }

  const lower = userMessage.toLocaleLowerCase('tr-TR');
  const firstService = data.clinic.services[0];
  const firstDays = data.slotsByService[firstService.id] ?? [];
  const nextDay = firstDays[0];
  const nextTime = nextDay?.times[0] ?? null;

  if (/(hizmet|seans|süre|dakika|online|yüz yüze)/.test(lower)) {
    const list = data.clinic.services
      .map((s) => `• ${s.name} (${s.durationMinutes} dk · ${s.mode})`)
      .join('\n');
    return {
      replyText: `${data.clinic.businessName} hizmetlerimiz:\n${list}\n\nÇalışma saatlerimiz ${data.clinic.workStart} – ${data.clinic.workEnd} arasındadır. Sağdaki formdan hemen randevu oluşturabilirsiniz.`,
      suggestedDate: nextDay?.date ?? null,
      suggestedTime: nextTime,
      medicalGuardTriggered: false,
    };
  }

  if (/(çalışma|saat kaç|açık|mesai)/.test(lower)) {
    return {
      replyText: `${data.clinic.businessName} çalışma saatleri ${data.clinic.workStart} – ${data.clinic.workEnd} arasındadır.${
        nextDay && nextTime
          ? ` En yakın boş saatimiz ${nextDay.dateLabel} ${nextTime}.`
          : ''
      }`,
      suggestedDate: nextDay?.date ?? null,
      suggestedTime: nextTime,
      medicalGuardTriggered: false,
    };
  }

  const summaryDays = firstDays
    .slice(0, 2)
    .map((d) => `• ${d.dateLabel}: ${d.times.slice(0, 4).join(', ')}`)
    .join('\n');

  return {
    replyText: nextDay && nextTime
      ? `${firstService.name} (${firstService.durationMinutes} dk) için en yakın müsait saatlerimiz:\n${summaryDays}\n\nAşağıdaki "Bu Saati Seç" butonuyla veya randevu formundan hemen yerinizi ayırtabilirsiniz.`
      : `Merhaba! ${data.clinic.businessName} çalışma saatleri ${data.clinic.workStart} – ${data.clinic.workEnd} arasındadır. Randevu formundan uygun gün ve saat seçebilirsiniz.`,
    suggestedDate: nextDay?.date ?? null,
    suggestedTime: nextTime,
    medicalGuardTriggered: false,
  };
}
