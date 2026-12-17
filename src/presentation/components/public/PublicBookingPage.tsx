import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CalendarCheck2,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Mail,
  MessageCircle,
  Send,
  ShieldCheck,
  Sparkles,
  User,
  Video,
} from 'lucide-react';
import {
  buildGoogleCalendarTemplateUrl,
  formatSlotRange,
  formatWorkingDaysLabelTR,
  generateBookingCode,
  normalizeWhatsAppPhone,
} from '@/domain/services';
import { downloadBookingIcsFile } from '@/infrastructure/browser/file-download';
import { useCopyFeedback } from '@/presentation/hooks/useCopyFeedback';
import { cn } from '@/presentation/utils/formatters';
import { AlertBanner } from '../common/AlertBanner';
import { ThemeToggle } from '../common/ThemeToggle';
import { Toast } from '../common/Toast';
import {
  buildLocalDemoChatReply,
  loadDemoPublicPreview,
  type PublicClinicResponse,
} from './public-demo-preview';

interface PublicBookingPageProps {
  publicCode: string;
}

interface PublicChatMessage {
  id: string;
  sender: 'assistant' | 'client';
  text: string;
  suggestedDate?: string | null;
  suggestedTime?: string | null;
  medicalGuard?: boolean;
}

interface ConfirmedBookingSummary {
  bookingCode: string;
  serviceName: string;
  mode: 'Online' | 'Yüz Yüze';
  date: string;
  dateLabel: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  meetingLink?: string;
  businessName: string;
  practitionerName: string;
  whatsappPhone: string;
  emailConfirmationSent: boolean;
  isDemoPreview?: boolean;
}

const QUICK_PROMPTS = [
  'Müsait saatler hangileri?',
  'Hangi hizmetleriniz var?',
  'Çalışma saatleriniz nedir?',
  'Online görüşme yapabilir miyim?',
];

function stripMarkdownBold(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, '$1');
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12_000
): Promise<Response> {
  const controller = new AbortController();
  const ext = init.signal;
  const onExtAbort = () => controller.abort();
  if (ext) {
    if (ext.aborted) controller.abort();
    else ext.addEventListener('abort', onExtAbort, { once: true });
  }
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
    ext?.removeEventListener('abort', onExtAbort);
  }
}

export default function PublicBookingPage({ publicCode }: PublicBookingPageProps) {
  const [data, setData] = useState<PublicClinicResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mobilePanel, setMobilePanel] = useState<'book' | 'chat'>('book');
  const [toast, setToast] = useState<string | null>(null);

  // Chat state
  const [messages, setMessages] = useState<PublicChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const dateScrollerRef = useRef<HTMLDivElement | null>(null);
  const msgSeqRef = useRef(0);

  function scrollDates(direction: -1 | 1) {
    dateScrollerRef.current?.scrollBy({
      left: direction * 220,
      behavior: 'smooth',
    });
  }

  function nextMsgId(prefix: string): string {
    msgSeqRef.current += 1;
    return `${prefix}-${msgSeqRef.current}`;
  }

  // Booking form state
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [selectedMode, setSelectedMode] = useState<'Online' | 'Yüz Yüze'>('Online');
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedTime, setSelectedTime] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [intakeAnswers, setIntakeAnswers] = useState<Record<string, string>>({});
  const [kvkkConsent, setKvkkConsent] = useState(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<ConfirmedBookingSummary | null>(null);

  const { copiedId, copy } = useCopyFeedback((msg) => setToast(msg));

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  async function fetchClinicData(
    code: string,
    opts: { signal?: AbortSignal; silent?: boolean } = {}
  ) {
    const { signal, silent = false } = opts;
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }

    if (code.startsWith('demo-')) {
      const preview = loadDemoPublicPreview(code);
      if (preview) {
        if (!signal?.aborted) hydrateFromResponse(preview, silent);
        if (!silent) setLoading(false);
        return;
      }
      if (!silent) {
        setLoadError(
          'Demo önizleme verisi bulunamadı. Lütfen Kurulum Sihirbazı ekranından tekrar "Yeni Sekmede Aç" butonuna tıklayın.'
        );
        setLoading(false);
      }
      return;
    }

    try {
      const res = await fetchWithTimeout(
        `/api/public?code=${encodeURIComponent(code)}`,
        {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal,
        }
      );
      const json = (await res.json().catch(() => ({}))) as Partial<
        PublicClinicResponse & { error?: string }
      >;
      if (signal?.aborted) return;
      if (!res.ok || !json.clinic) {
        if (silent) return;
        const localFallback = loadDemoPublicPreview(code);
        if (localFallback) {
          hydrateFromResponse(localFallback, false);
          setLoading(false);
          return;
        }
        setLoadError(
          json.error ||
            'Bu randevu sayfası bulunamadı veya geçici olarak erişilemiyor.'
        );
        setLoading(false);
        return;
      }
      hydrateFromResponse(
        {
          clinic: json.clinic,
          slotsByService: json.slotsByService ?? {},
          aiEnabled: Boolean(json.aiEnabled),
        },
        silent
      );
    } catch {
      if (!signal?.aborted && !silent) {
        setLoadError(
          'Bağlantı kurulurken bir sorun oluştu. Lütfen internet bağlantınızı kontrol edip tekrar deneyin.'
        );
      }
    } finally {
      if (!signal?.aborted && !silent) {
        setLoading(false);
      }
    }
  }

  function hydrateFromResponse(payload: PublicClinicResponse, preserveSelection = false) {
    setData(payload);
    const firstService = payload.clinic.services[0];
    if (firstService && !preserveSelection) {
      setSelectedServiceId(firstService.id);
      setSelectedMode(
        firstService.mode === 'Yüz Yüze' ? 'Yüz Yüze' : 'Online'
      );
      const firstDay = (payload.slotsByService[firstService.id] ?? [])[0];
      setSelectedDate(firstDay?.date ?? '');
      setSelectedTime(firstDay?.times[0] ?? '');
    }
    setMessages((prev) =>
      prev.length > 0
        ? prev
        : [
            {
              id: 'welcome',
              sender: 'assistant',
              text: payload.clinic.greetingMessage,
            },
          ]
    );
  }

  useEffect(() => {
    const controller = new AbortController();
    void fetchClinicData(publicCode, { signal: controller.signal });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publicCode]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, chatBusy]);

  const activeService = useMemo(() => {
    if (!data) return null;
    return (
      data.clinic.services.find((s) => s.id === selectedServiceId) ??
      data.clinic.services[0] ??
      null
    );
  }, [data, selectedServiceId]);

  const availableDays = useMemo(() => {
    if (!data || !activeService) return [];
    return data.slotsByService[activeService.id] ?? [];
  }, [data, activeService]);

  const activeDay = useMemo(
    () =>
      availableDays.find((d) => d.date === selectedDate) ??
      availableDays[0] ??
      null,
    [availableDays, selectedDate]
  );

  function handleSelectService(serviceId: string) {
    if (!data) return;
    setSelectedServiceId(serviceId);
    const srv = data.clinic.services.find((s) => s.id === serviceId);
    if (srv) {
      if (srv.mode === 'Online' || srv.mode === 'Yüz Yüze') {
        setSelectedMode(srv.mode);
      }
      const nextDays = data.slotsByService[srv.id] ?? [];
      const preservedDay =
        nextDays.find((d) => d.date === selectedDate) ?? nextDays[0];
      setSelectedDate(preservedDay?.date ?? '');
      setSelectedTime(
        preservedDay && preservedDay.times.includes(selectedTime)
          ? selectedTime
          : (preservedDay?.times[0] ?? '')
      );
    }
  }

  function handleSelectDay(dateISO: string) {
    setSelectedDate(dateISO);
    const day = availableDays.find((d) => d.date === dateISO);
    setSelectedTime(day?.times[0] ?? '');
  }

  function handleApplySuggestedSlot(dateISO: string, time: string) {
    const matchDay = availableDays.find((d) => d.date === dateISO);
    if (matchDay && matchDay.times.includes(time)) {
      setSelectedDate(dateISO);
      setSelectedTime(time);
      setMobilePanel('book');
      setToast(`${matchDay.dateLabel} saat ${time} seçildi.`);
    } else if (availableDays[0]) {
      setSelectedDate(availableDays[0].date);
      setSelectedTime(availableDays[0].times[0] ?? '');
      setMobilePanel('book');
      setToast('En yakın müsait saat seçildi.');
    }
  }

  async function handleSendChat(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || !data || chatBusy) return;

    const userMsg: PublicChatMessage = {
      id: nextMsgId('u'),
      sender: 'client',
      text: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setChatInput('');
    setChatBusy(true);

    try {
      if (data.isDemoPreview) {
        const reply = buildLocalDemoChatReply(data, trimmed);
        setMessages((prev) => [
          ...prev,
          {
            id: nextMsgId('a'),
            sender: 'assistant',
            text: reply.replyText,
            suggestedDate: reply.suggestedDate,
            suggestedTime: reply.suggestedTime,
            medicalGuard: reply.medicalGuardTriggered,
          },
        ]);
        return;
      }

      const res = await fetchWithTimeout('/api/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'chat',
          code: data.clinic.publicCode,
          message: trimmed,
          transcript: nextHistory.slice(-6).map((m) => ({
            sender: m.sender,
            text: m.text,
          })),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        reply?: {
          replyText?: string;
          suggestedDate?: string | null;
          suggestedTime?: string | null;
          medicalGuardTriggered?: boolean;
        };
      };

      if (!res.ok || !json.reply?.replyText) {
        setMessages((prev) => [
          ...prev,
          {
            id: nextMsgId('a-err'),
            sender: 'assistant',
            text:
              json.error ||
              'Şu an yanıt veremedim; yan taraftaki randevu formundan tüm güncel boş saatleri seçebilirsiniz.',
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: nextMsgId('a'),
          sender: 'assistant',
          text: json.reply!.replyText!,
          suggestedDate: json.reply?.suggestedDate ?? null,
          suggestedTime: json.reply?.suggestedTime ?? null,
          medicalGuard: Boolean(json.reply?.medicalGuardTriggered),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: nextMsgId('a-net'),
          sender: 'assistant',
          text: 'Bağlantı kesildi. Lütfen tekrar deneyin veya doğrudan randevu formundan saat seçin.',
        },
      ]);
    } finally {
      setChatBusy(false);
    }
  }

  async function handleSubmitBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!data || !activeService || !activeDay) return;
    setBookingError(null);

    const cleanedName = clientName.trim();
    const cleanedPhone = clientPhone.replace(/[^\d+]/g, '').trim();
    const cleanedEmail = clientEmail.trim().toLowerCase();

    if (cleanedName.length < 2) {
      setBookingError('Lütfen adınızı ve soyadınızı girin.');
      return;
    }
    if (cleanedPhone.replace(/\D/g, '').length < 10) {
      setBookingError('Lütfen geçerli bir telefon numarası girin (örn. 0532 123 45 67).');
      return;
    }
    if (cleanedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      setBookingError('Lütfen geçerli bir e-posta adresi girin.');
      return;
    }
    if (!selectedTime) {
      setBookingError('Lütfen müsait bir saat seçin.');
      return;
    }
    if (!kvkkConsent) {
      setBookingError('Devam etmek için gizlilik ve iletişim onay kutusunu işaretleyin.');
      return;
    }

    setBookingBusy(true);
    try {
      const effectiveMode: 'Online' | 'Yüz Yüze' =
        activeService.mode === 'Her İkisi' ? selectedMode : activeService.mode;

      if (data.isDemoPreview) {
        const range = formatSlotRange(selectedTime, activeService.durationMinutes);
        const endTime = range.split('–')[1] || selectedTime;
        setConfirmed({
          bookingCode: generateBookingCode(),
          serviceName: activeService.name,
          mode: effectiveMode,
          date: activeDay.date,
          dateLabel: activeDay.dateLabel,
          startTime: selectedTime,
          endTime,
          durationMinutes: activeService.durationMinutes,
          meetingLink:
            effectiveMode === 'Online' ? 'https://meet.google.com/new' : undefined,
          businessName: data.clinic.businessName,
          practitionerName: data.clinic.practitionerName,
          whatsappPhone: data.clinic.whatsappPhone,
          emailConfirmationSent: false,
          isDemoPreview: true,
        });
        return;
      }

      const res = await fetchWithTimeout('/api/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'book',
          code: data.clinic.publicCode,
          serviceId: activeService.id,
          mode: effectiveMode,
          date: activeDay.date,
          startTime: selectedTime,
          clientName: cleanedName,
          clientPhone: cleanedPhone,
          clientEmail: cleanedEmail || undefined,
          kvkkConsent: true,
          intakeAnswers,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        booking?: ConfirmedBookingSummary;
      };

      if (!res.ok || !json.booking) {
        setBookingError(
          json.error || 'Randevu oluşturulurken bir sorun oluştu.'
        );
        if (json.code === 'SLOT_UNAVAILABLE' || json.code === 'CONFLICT_RETRY') {
          void fetchClinicData(publicCode);
        }
        return;
      }

      setConfirmed(json.booking);
      // Remove the booked slot immediately and silently refresh ALL services' live slot maps
      setData((prev) => {
        if (!prev) return prev;
        const nextMap = { ...prev.slotsByService };
        const list = nextMap[activeService.id] ?? [];
        nextMap[activeService.id] = list
          .map((d) =>
            d.date === activeDay.date
              ? { ...d, times: d.times.filter((t) => t !== selectedTime) }
              : d
          )
          .filter((d) => d.times.length > 0);
        return { ...prev, slotsByService: nextMap };
      });
      void fetchClinicData(publicCode, { silent: true });
    } catch {
      setBookingError('Bağlantı hatası oluştu. Lütfen tekrar deneyin.');
    } finally {
      setBookingBusy(false);
    }
  }

  const sanitizedWaPhone = data
    ? normalizeWhatsAppPhone(data.clinic.whatsappPhone, '')
    : '';
  const directWaUrl = sanitizedWaPhone
    ? `https://wa.me/${sanitizedWaPhone}?text=${encodeURIComponent(
        `Merhaba ${data?.clinic.businessName || ''}, randevu hakkında bilgi almak istiyorum.`
      )}`
    : '';

  if (loading) {
    return (
      <div className="min-h-screen bg-dot-grid flex flex-col items-center justify-center p-6 gap-3">
        <div className="w-9 h-9 rounded-full border-2 border-slate-200 dark:border-slate-700 border-t-[#10B981] animate-spin" />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Klinik takvimi ve 7/24 asistan yükleniyor...
        </p>
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className="min-h-screen bg-dot-grid flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 flex items-center justify-center mx-auto">
            <Calendar className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-[#0F172A] dark:text-slate-50 font-display">
              Randevu Sayfasına Ulaşılamadı
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {loadError || 'Bu bağlantı geçersiz veya yayından kaldırılmış.'}
            </p>
          </div>
          <a
            href="/"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950 text-xs font-semibold"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Ana Sayfaya Dön
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-dot-grid text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Branded Clinic Header */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-[#0B1220]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0F172A] to-emerald-800 text-white flex items-center justify-center text-xs font-bold shrink-0 shadow-xs">
              {data.clinic.assistantInitials}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-slate-50 truncate font-display">
                  {data.clinic.businessName}
                </h1>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  7/24 Asistan Açık
                </span>
              </div>
              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
                {data.clinic.practitionerName
                  ? `${data.clinic.practitionerName} · `
                  : ''}
                {formatWorkingDaysLabelTR(data.clinic.workingDays)} ·{' '}
                {data.clinic.workStart} – {data.clinic.workEnd}
                {data.clinic.lunchBreak?.enabled &&
                data.clinic.lunchBreak.end > data.clinic.lunchBreak.start
                  ? ` (Öğle arası ${data.clinic.lunchBreak.start}–${data.clinic.lunchBreak.end})`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {directWaUrl && (
              <a
                href={directWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WhatsApp ile iletişime geç"
                className="inline-flex items-center justify-center gap-1.5 w-8 h-8 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
              >
                <MessageCircle
                  className="w-3.5 h-3.5 text-[#25D366] shrink-0"
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">WhatsApp</span>
              </a>
            )}
            <ThemeToggle variant="compact" />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1160px] w-full mx-auto px-3.5 sm:px-6 py-5 space-y-4">
        {data.isDemoPreview && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200/90 dark:border-amber-500/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
            <span>
              <strong>Demo Önizleme:</strong> Danışanlarınızın göreceği 7/24 bilgi ve
              randevu sayfasını inceliyorsunuz. Gerçek hesapta alınan randevular
              doğrudan uzman panelinize kaydedilir.
            </span>
          </div>
        )}

        {/* Mobile View Switcher */}
        {!confirmed && (
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 lg:hidden">
            <button
              type="button"
              onClick={() => setMobilePanel('book')}
              className={cn(
                'py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer',
                mobilePanel === 'book'
                  ? 'bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-50 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              )}
            >
              <CalendarCheck2 className="w-3.5 h-3.5 text-emerald-500" />
              Hızlı Randevu
            </button>
            <button
              type="button"
              onClick={() => setMobilePanel('chat')}
              className={cn(
                'py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer',
                mobilePanel === 'chat'
                  ? 'bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-50 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              )}
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
              7/24 Asistanla Sor
            </button>
          </div>
        )}

        {confirmed ? (
          /* Booking Confirmation Card */
          <section className="max-w-xl mx-auto bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-900/[0.04] dark:shadow-black/40 p-6 sm:p-8 space-y-6 animate-enter">
            <div className="text-center space-y-2.5">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <CalendarCheck2 className="w-7 h-7" aria-hidden="true" />
              </div>
              <h2 className="text-xl font-bold text-[#0F172A] dark:text-slate-50 font-display">
                Randevunuz Onaylandı
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {confirmed.isDemoPreview
                  ? 'Demo önizleme randevusu oluşturuldu. Gerçek yayında bu kayıt doğrudan klinik takvimine işlenir.'
                  : `${confirmed.businessName} takvimine kaydınız işlendi.${
                      confirmed.emailConfirmationSent
                        ? ' Onay e-postası gönderildi; randevudan 24 saat önce otomatik hatırlatma alacaksınız.'
                        : ''
                    }`}
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">
                  Randevu Kodu
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void copy('bk-code', confirmed.bookingCode, 'Randevu kodu')
                  }
                  className="inline-flex items-center gap-1.5 font-mono font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer"
                >
                  {confirmed.bookingCode}
                  {copiedId === 'bk-code' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Hizmet</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                  {confirmed.serviceName} ({confirmed.mode})
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  Tarih &amp; Saat
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {confirmed.dateLabel} · {confirmed.startTime}–{confirmed.endTime}
                </span>
              </div>
              {confirmed.practitionerName && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Uzman</span>
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {confirmed.practitionerName}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href={buildGoogleCalendarTemplateUrl(
                  {
                    bookingCode: confirmed.bookingCode,
                    date: confirmed.date,
                    startTime: confirmed.startTime,
                    endTime: confirmed.endTime,
                    mode: confirmed.mode,
                    serviceName: confirmed.serviceName,
                    meetingLink: confirmed.meetingLink,
                    zeroPiiCalendarTitle: `${confirmed.businessName} · ${confirmed.serviceName} (${confirmed.mode})`,
                  },
                  confirmed.businessName
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                Google Takvime Ekle
                <ExternalLink className="w-3 h-3 opacity-80" aria-hidden="true" />
              </a>

              <button
                type="button"
                onClick={() => {
                  downloadBookingIcsFile(
                    {
                      bookingCode: confirmed.bookingCode,
                      date: confirmed.date,
                      startTime: confirmed.startTime,
                      endTime: confirmed.endTime,
                      mode: confirmed.mode,
                      serviceName: confirmed.serviceName,
                      meetingLink: confirmed.meetingLink,
                      zeroPiiCalendarTitle: `${confirmed.businessName} · ${confirmed.serviceName} (${confirmed.mode})`,
                    },
                    confirmed.businessName
                  );
                  setToast('Takvim dosyası (.ics) indirildi.');
                }}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Takvim Dosyası (.ics)
              </button>

              {confirmed.mode === 'Online' && confirmed.meetingLink && (
                <a
                  href={confirmed.meetingLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Video className="w-3.5 h-3.5" aria-hidden="true" />
                  Online Görüşme Odası
                </a>
              )}

              {confirmed.whatsappPhone &&
                normalizeWhatsAppPhone(confirmed.whatsappPhone, '') && (
                <a
                  href={`https://wa.me/${normalizeWhatsAppPhone(confirmed.whatsappPhone, '')}?text=${encodeURIComponent(
                    `Merhaba ${confirmed.businessName}, ${confirmed.dateLabel} saat ${confirmed.startTime} (${confirmed.serviceName}) randevumu oluşturdum. Randevu kodum: ${confirmed.bookingCode}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2.5 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-white dark:bg-slate-900 hover:bg-emerald-50/50 text-emerald-800 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <MessageCircle
                    className="w-3.5 h-3.5 text-[#25D366]"
                    aria-hidden="true"
                  />
                  WhatsApp’tan Bildir
                </a>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-center">
              <button
                type="button"
                onClick={() => {
                  setConfirmed(null);
                  setBookingError(null);
                }}
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 underline underline-offset-2 cursor-pointer"
              >
                Yeni bir randevu daha planla
              </button>
            </div>
          </section>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT: 24/7 Live Information & Appointment Assistant Chat */}
            <section
              className={cn(
                'lg:col-span-5 lg:sticky lg:top-[76px] bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-900/[0.04] dark:shadow-black/40 overflow-hidden flex flex-col h-[min(560px,74dvh)] lg:h-[calc(100dvh-110px)] lg:max-h-[680px]',
                mobilePanel === 'chat' ? 'flex' : 'hidden lg:flex'
              )}
            >
              <div className="bg-gradient-to-r from-[#075E54] to-[#0A6A5E] text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-white/15 ring-1 ring-white/25 flex items-center justify-center text-[11px] font-bold shrink-0">
                    {data.clinic.assistantInitials}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">
                      {data.clinic.assistantTitle}
                    </p>
                    <p className="text-[10.5px] text-emerald-100/90 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#25D366]" />
                      7/24 Anında Yanıt · Çevrimiçi
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto slim-scroll p-3.5 space-y-3 bg-slate-50/70 dark:bg-slate-950/60">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={cn(
                      'flex flex-col max-w-[88%]',
                      msg.sender === 'client'
                        ? 'ml-auto items-end'
                        : 'mr-auto items-start'
                    )}
                  >
                    <div
                      className={cn(
                        'rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line shadow-xs',
                        msg.sender === 'client'
                          ? 'bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950 rounded-br-sm'
                          : msg.medicalGuard
                            ? 'bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 text-amber-950 dark:text-amber-100 rounded-bl-sm'
                            : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm'
                      )}
                    >
                      {stripMarkdownBold(msg.text)}
                    </div>
                    {msg.sender === 'assistant' &&
                      msg.suggestedDate &&
                      msg.suggestedTime && (
                        <button
                          type="button"
                          onClick={() =>
                            handleApplySuggestedSlot(
                              msg.suggestedDate!,
                              msg.suggestedTime!
                            )
                          }
                          className="mt-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-200/80 dark:border-emerald-500/30 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          Bu Saati Seç ({msg.suggestedTime})
                        </button>
                      )}
                  </div>
                ))}

                {chatBusy && (
                  <div className="mr-auto bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                    Yanıt hazırlanıyor...
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <div className="p-3 bg-white dark:bg-[#0F172A] border-t border-slate-100 dark:border-slate-800 space-y-2.5 shrink-0">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={chatBusy}
                      onClick={() => void handleSendChat(q)}
                      className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/90 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 hover:text-emerald-800 dark:hover:text-emerald-300 text-[11px] font-medium text-slate-600 dark:text-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendChat(chatInput);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Seans, saat veya randevu hakkında sorun..."
                    maxLength={400}
                    className="flex-1 h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={chatBusy || !chatInput.trim()}
                    aria-label="Mesaj gönder"
                    className="w-10 h-10 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white dark:text-slate-950 flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-45"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                  </button>
                </form>
              </div>
            </section>

            {/* RIGHT: Direct Live Appointment Booking Form */}
            <form
              onSubmit={handleSubmitBooking}
              className={cn(
                'lg:col-span-7 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-900/[0.04] dark:shadow-black/40 p-4 sm:p-6 space-y-5',
                mobilePanel === 'book' ? 'block' : 'hidden lg:block'
              )}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="text-base font-bold text-[#0F172A] dark:text-slate-50 font-display">
                    Anında Randevu Oluştur
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Uzman müsaitliğine göre gerçek zamanlı açık saatleri seçin.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Anında Onay
                </span>
              </div>

              {/* 1. Service Selection */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  1. Hizmet Seçimi
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {data.clinic.services.map((srv) => {
                    const active = srv.id === activeService?.id;
                    return (
                      <button
                        key={srv.id}
                        type="button"
                        onClick={() => handleSelectService(srv.id)}
                        className={cn(
                          'text-left p-3 rounded-xl border transition-all cursor-pointer',
                          active
                            ? 'bg-emerald-50/80 dark:bg-emerald-500/15 border-emerald-500 dark:border-emerald-400 shadow-xs'
                            : 'bg-slate-50/70 dark:bg-slate-900/70 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        )}
                      >
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {srv.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {srv.durationMinutes} dk · {srv.mode}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {activeService?.mode === 'Her İkisi' && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Görüşme şekli:
                    </span>
                    {(['Online', 'Yüz Yüze'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSelectedMode(m)}
                        className={cn(
                          'px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer',
                          selectedMode === m
                            ? 'bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        )}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 2. Date & Slot Selection */}
              <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  2. Gün ve Saat Seçimi
                </span>

                {availableDays.length === 0 ? (
                  <AlertBanner
                    message="Önümüzdeki 7 gün için açık saat kalmadı. WhatsApp üzerinden kliniğimizle iletişime geçebilirsiniz."
                    tone="info"
                  />
                ) : (
                  <>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Önceki günler"
                        onClick={() => scrollDates(-1)}
                        className="hidden sm:inline-flex w-7 h-11 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-300 items-center justify-center shrink-0 transition-colors cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                      </button>

                      <div
                        ref={dateScrollerRef}
                        className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 scroll-smooth"
                      >
                        {availableDays.map((d) => {
                          const isSelected = d.date === activeDay?.date;
                          return (
                            <button
                              key={d.date}
                              type="button"
                              onClick={() => handleSelectDay(d.date)}
                              className={cn(
                                'px-3.5 py-2 rounded-xl border text-left shrink-0 transition-all active:scale-[0.98] cursor-pointer',
                                isSelected
                                  ? 'bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950 border-[#0F172A] dark:border-emerald-500 shadow-xs'
                                  : 'bg-slate-50 dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
                              )}
                            >
                              <p className="text-xs font-semibold whitespace-nowrap">
                                {d.dateLabel}
                              </p>
                              <p
                                className={cn(
                                  'text-[10px] mt-0.5 tabular-nums',
                                  isSelected
                                    ? 'text-emerald-200 dark:text-slate-900'
                                    : 'text-slate-400'
                                )}
                              >
                                {d.times.length} uygun saat
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        aria-label="Sonraki günler"
                        onClick={() => scrollDates(1)}
                        className="hidden sm:inline-flex w-7 h-11 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-300 items-center justify-center shrink-0 transition-colors cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>

                    {activeDay && (
                      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                        {activeDay.times.map((t) => {
                          const isTimeSelected = t === selectedTime;
                          return (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setSelectedTime(t)}
                              className={cn(
                                'h-9 rounded-xl border text-xs font-semibold tabular-nums transition-all cursor-pointer',
                                isTimeSelected
                                  ? 'bg-[#10B981] text-white dark:text-slate-950 border-[#10B981] shadow-xs'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 hover:border-emerald-400'
                              )}
                            >
                              {t}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* 3. Contact Details */}
              <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  3. İletişim Bilgileriniz
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="pub-name"
                      className="block text-[11.5px] font-medium text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Ad Soyad *
                    </label>
                    <div className="relative">
                      <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="pub-name"
                        type="text"
                        required
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        placeholder="Örn. Ayşe Yılmaz"
                        className="w-full h-10 pl-8 pr-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="pub-phone"
                      className="block text-[11.5px] font-medium text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Telefon Numarası *
                    </label>
                    <input
                      id="pub-phone"
                      type="tel"
                      required
                      value={clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      placeholder="0532 123 45 67"
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="pub-email"
                    className="block text-[11.5px] font-medium text-slate-600 dark:text-slate-300 mb-1"
                  >
                    E-posta Adresi{' '}
                    <span className="text-slate-400 font-normal">
                      (opsiyonel — anında onay ve 24 saat öncesi otomatik hatırlatma için)
                    </span>
                  </label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="pub-email"
                      type="email"
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      placeholder="ornek@eposta.com"
                      className="w-full h-10 pl-8 pr-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
                    />
                  </div>
                </div>

                {data.clinic.intakeQuestions.map((q) => (
                  <div key={q.id}>
                    <label
                      htmlFor={`pub-q-${q.id}`}
                      className="block text-[11.5px] font-medium text-slate-600 dark:text-slate-300 mb-1"
                    >
                      {q.prompt}{' '}
                      <span className="text-slate-400 font-normal">(opsiyonel)</span>
                    </label>
                    <input
                      id={`pub-q-${q.id}`}
                      type="text"
                      maxLength={200}
                      value={intakeAnswers[q.prompt] || ''}
                      onChange={(e) =>
                        setIntakeAnswers((prev) => ({
                          ...prev,
                          [q.prompt]: e.target.value,
                        }))
                      }
                      placeholder="Kısa yanıtınız (sağlık detayı paylaşmayınız)"
                      className="w-full h-9 px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
                    />
                  </div>
                ))}

                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={kvkkConsent}
                    onChange={(e) => setKvkkConsent(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    <strong>Gizlilik ve İletişim Onayı:</strong> İletişim
                    bilgilerimin yalnızca randevu oluşturma ve hatırlatma amacıyla
                    kullanılmasını onaylıyorum; bu formda sağlık veya tanı detayı
                    paylaşmıyorum.
                  </span>
                </label>
              </div>

              {bookingError && <AlertBanner message={bookingError} tone="error" />}

              {activeService && activeDay && selectedTime && (
                <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <CalendarCheck2
                      className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-emerald-950 dark:text-emerald-100 truncate">
                      {activeService.name}
                    </span>
                    <span className="text-emerald-700/80 dark:text-emerald-300/80 text-[11px] whitespace-nowrap">
                      ({activeService.mode === 'Her İkisi' ? selectedMode : activeService.mode})
                    </span>
                  </div>
                  <span className="font-semibold text-emerald-800 dark:text-emerald-300 tabular-nums whitespace-nowrap">
                    {activeDay.dateLabel} ·{' '}
                    {formatSlotRange(selectedTime, activeService.durationMinutes)}
                  </span>
                </div>
              )}

              <button
                type="submit"
                disabled={bookingBusy || availableDays.length === 0 || !selectedTime}
                className="w-full min-h-11 py-2.5 px-4 rounded-xl bg-[#10B981] hover:bg-emerald-600 dark:hover:bg-emerald-400 active:scale-[0.99] text-white dark:text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-2 text-center transition-all cursor-pointer disabled:opacity-50 shadow-sm shadow-emerald-600/20"
              >
                <CalendarCheck2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                {bookingBusy
                  ? 'Randevunuz Onaylanıyor...'
                  : activeDay && selectedTime
                    ? `Randevuyu Onayla (${activeDay.dateLabel} · ${selectedTime})`
                    : 'Randevuyu Onayla'}
              </button>
            </form>
          </div>
        )}
      </main>

      <footer className="py-4 px-4 text-center text-[11px] text-slate-400 dark:text-slate-500">
        {data.clinic.businessName} · 7/24 Randevu ve Bilgi Asistanı · Session Helper
      </footer>

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
