import { useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Video,
  XCircle,
} from 'lucide-react';
import { appContainer } from '@/application/container';
import type {
  AuditLogEntry,
  BookingRecord,
  BusinessConfig,
  ChatSession,
} from '@/domain/entities';
import type { PractitionerMetrics } from '@/domain/ports';
import {
  buildGoogleCalendarTemplateUrl,
  computePractitionerMetrics,
} from '@/domain/services';
import { downloadBookingIcsFile } from '@/infrastructure/browser/file-download';
import { useCopyFeedback } from '@/presentation/hooks/useCopyFeedback';
import { useDebouncedValue } from '@/presentation/hooks/useDebouncedValue';
import { useWorkerDerived } from '@/presentation/hooks/useWorkerDerived';
import { cn, formatDateTR, formatTimeTR } from '@/presentation/utils/formatters';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { MetricsBar, type MetricItem } from '../common/MetricsBar';
import { SearchInput } from '../common/SearchInput';
import { CreateBookingModal } from './CreateBookingModal';

interface PractitionerDashboardTabProps {
  config: BusinessConfig;
  sessions: ChatSession[];
  activeSessionId: string;
  bookings: BookingRecord[];
  auditLogs: AuditLogEntry[];
  busy: boolean;
  onSelectSession: (sessionId: string) => Promise<void>;
  onToggleTakeover: (sessionId: string, enabled: boolean) => Promise<void>;
  onSendPractitionerReply: (sessionId: string, text: string) => Promise<void>;
  onUpdateBookingStatus: (
    bookingId: string,
    nextStatus: 'Onaylandı' | 'İptal Edildi'
  ) => Promise<void>;
  onCreateManualBooking: (input: {
    clientName: string;
    clientPhone?: string;
    clientEmail?: string;
    serviceId: string;
    mode: 'Online' | 'Yüz Yüze';
    date: string;
    startTime: string;
    note?: string;
  }) => Promise<BookingRecord | undefined>;
  onGoToSimulator: () => void;
  onOpenCalendarSettings?: () => void;
  onNotify?: (message: string) => void;
}

const HUMAN_AUDIT_TITLES: Record<AuditLogEntry['eventType'], string> = {
  KVKK_RIZASI_ISTENDI: 'Gizlilik onayı istendi',
  KVKK_RIZASI_ONAYLANDI: 'Gizlilik onayı alındı',
  PII_TOKENIZASYON: 'Telefon numarası gizlendi',
  TIBBI_SINIR_KORUMASI: 'Sağlık bilgisi engellendi',
  TAKVIM_SIFIR_PII: 'Takvime isimsiz eklendi',
  UNUTULMA_HAKKI: 'Oturum verileri silindi',
  UZMAN_DEVRALMA: 'Uzman sohbeti devraldı',
  INTENT_KANAL_GIRISI: 'Bağlantıdan giriş yapıldı',
  CONCIERGE_ARAC_CAGRISI: 'Uygun saat kontrol edildi',
  SMS_HATIRLATMA_GONDERILDI: '24 saatlik SMS hatırlatması gönderildi',
};

type ModeFilter = 'all' | 'Online' | 'Yüz Yüze';

export default function PractitionerDashboardTab({
  config,
  sessions,
  activeSessionId,
  bookings,
  auditLogs,
  busy,
  onSelectSession,
  onToggleTakeover,
  onSendPractitionerReply,
  onUpdateBookingStatus,
  onCreateManualBooking,
  onGoToSimulator,
  onOpenCalendarSettings,
  onNotify,
}: PractitionerDashboardTabProps) {
  const [calendarView, setCalendarView] = useState<'local' | 'anonymous'>('local');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [practitionerReply, setPractitionerReply] = useState('');
  const [cancelTarget, setCancelTarget] = useState<BookingRecord | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const takeoverAsideRef = useRef<HTMLElement | null>(null);
  const replyInputRef = useRef<HTMLInputElement | null>(null);
  const debouncedQuery = useDebouncedValue(searchQuery, 120);
  const { copiedId, copy } = useCopyFeedback(onNotify);

  function handleSelectSessionWithScroll(sessionId: string) {
    void onSelectSession(sessionId);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      takeoverAsideRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
    window.setTimeout(() => replyInputRef.current?.focus(), 180);
  }

  const selectedSession =
    sessions.find((s) => s.sessionId === activeSessionId) ?? sessions[0];

  const initialMetrics = useMemo<PractitionerMetrics>(
    () => computePractitionerMetrics(sessions, bookings),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // Offload practitioner KPI aggregation to dedicated Web Worker
  const metrics = useWorkerDerived<PractitionerMetrics>(
    () => appContainer.computeEngine.computeMetrics(sessions, bookings),
    [sessions, bookings],
    initialMetrics
  );

  const metricItems = useMemo<MetricItem[]>(
    () => [
      {
        id: 'active',
        label: 'Aktif Randevu',
        value: metrics.activeAppointments,
        subtitle: `${metrics.onlineAppointments} online · ${metrics.inPersonAppointments} yüz yüze`,
        testId: 'metric-active-appointments',
      },
      {
        id: 'conversion',
        label: 'Dönüşüm Oranı',
        value: `%${metrics.conversionRate}`,
        subtitle:
          metrics.sessionBase > 0
            ? `${metrics.convertedSessions} / ${metrics.sessionBase} sohbet randevuya döndü`
            : 'Henüz tamamlanan sohbet yok',
        accent: metrics.conversionRate > 0 ? 'emerald' : 'default',
        testId: 'metric-conversion-rate',
      },
      {
        id: 'automation',
        label: 'Otomatik Planlama',
        value: `%${metrics.automationRate}`,
        subtitle:
          metrics.activeAppointments > 0
            ? `${metrics.autonomousBookings} randevu asistanla tamamlandı`
            : 'Henüz onaylı randevu yok',
        testId: 'metric-automation-rate',
      },
      {
        id: 'sessions',
        label: 'Aktif Sohbet',
        value: metrics.totalSessions,
        subtitle:
          metrics.humanTakeoverSessions > 0
            ? `${metrics.humanTakeoverSessions} sohbet uzman kontrolünde`
            : 'Tümü asistan takibinde',
        testId: 'metric-active-sessions',
      },
    ],
    [metrics]
  );

  const filteredBookings = useMemo(() => {
    const q = debouncedQuery.trim().toLocaleLowerCase('tr-TR');
    return bookings.filter((b) => {
      if (modeFilter !== 'all' && b.mode !== modeFilter) return false;
      if (!q) return true;
      return (
        b.serviceName.toLocaleLowerCase('tr-TR').includes(q) ||
        b.localClientName.toLocaleLowerCase('tr-TR').includes(q)
      );
    });
  }, [bookings, debouncedQuery, modeFilter]);

  async function handleReplySubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = practitionerReply.trim();
    if (!text || !selectedSession || busy) return;
    setPractitionerReply('');
    await onSendPractitionerReply(selectedSession.sessionId, text);
  }

  const practitionerLabel = config.practitionerName.trim() || 'Uzman';
  const recentMessages = selectedSession
    ? selectedSession.messages.slice(-3)
    : [];
  const quickReplies = [
    config.practitionerName.trim()
      ? `Merhaba, ben ${config.practitionerName.trim()}. Sohbeti devraldım, nasıl yardımcı olabilirim?`
      : 'Merhaba, sohbeti devraldım. Size nasıl yardımcı olabilirim?',
    'Görüşme bağlantınız ve takvim davetiniz hazırlandı, seans saatinde görüşmek üzere.',
  ];

  return (
    <div className="space-y-5">
      <MetricsBar
        ariaLabel="Özet metrikler"
        testId="practitioner-metrics-bar"
        items={metricItems}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Left: Upcoming Appointments */}
        <section className="lg:col-span-7 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-900/[0.04] dark:shadow-black/40 p-4 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg font-bold tracking-tight text-[#0F172A] dark:text-slate-50 font-display">
                  Yaklaşan Randevular
                </h1>
                <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  Gerçek Kayıtlar
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {config.businessName} · {config.assistantTitle || 'Randevu Asistanı'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-semibold text-[#0F172A] dark:text-slate-100">
                  {metrics.activeAppointments} onaylı kayıt
                </span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span>{metrics.onlineAppointments} online</span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span>{metrics.inPersonAppointments} yüz yüze</span>
                {onOpenCalendarSettings && (
                  <>
                    <span
                      className="text-slate-300 dark:text-slate-700"
                      aria-hidden="true"
                    >
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={onOpenCalendarSettings}
                      className="text-slate-700 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 font-semibold underline decoration-slate-300 dark:decoration-slate-600 underline-offset-2 cursor-pointer"
                    >
                      Takvim Ayarları
                    </button>
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
              <button
                type="button"
                disabled={busy}
                onClick={() => setCreateModalOpen(true)}
                className="h-9 px-3.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Yeni Randevu
              </button>
              <div
                role="group"
                aria-label="Görünüm seçimi"
                className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 rounded-xl shrink-0"
              >
              <button
                type="button"
                onClick={() => setCalendarView('local')}
                className={cn(
                  'px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer',
                  calendarView === 'local'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                )}
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                Uzman
              </button>
              <button
                type="button"
                onClick={() => setCalendarView('anonymous')}
                className={cn(
                  'px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer',
                  calendarView === 'anonymous'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                )}
              >
                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                İsimsiz
              </button>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <SearchInput
              id="booking-search"
              label="Randevu ara"
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Danışan veya hizmet ara..."
            />

            <div
              role="group"
              aria-label="Görüşme türü"
              className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 rounded-xl shrink-0 self-start sm:self-auto max-w-full overflow-x-auto no-scrollbar"
            >
              {(
                [
                  { id: 'all', label: 'Tümü' },
                  { id: 'Online', label: 'Online' },
                  { id: 'Yüz Yüze', label: 'Yüz Yüze' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModeFilter(m.id)}
                  className={cn(
                    'px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer',
                    modeFilter === m.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {filteredBookings.length === 0 ? (
            <div className="py-12 px-4 text-center border border-dashed border-slate-200 dark:border-slate-700/80 rounded-xl space-y-2.5">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {bookings.length > 0
                  ? 'Arama veya filtreyle eşleşen bir randevu bulunamadı.'
                  : 'Henüz kayıtlı bir randevu bulunmuyor.'}
              </p>
              {bookings.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setModeFilter('all');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 rounded-xl cursor-pointer transition-colors"
                >
                  Filtreleri Temizle
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onGoToSimulator}
                  className="px-4 py-2 text-xs font-medium bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950 rounded-xl hover:bg-slate-800 dark:hover:bg-emerald-400 cursor-pointer transition-colors"
                >
                  Randevu Akışından Oluştur
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
              {filteredBookings.map((booking) => {
                const intakeEntries = Object.entries(booking.intakeAnswers);
                const isSelected =
                  booking.sessionId === selectedSession?.sessionId;
                const isCancelled = booking.status === 'İptal Edildi';
                return (
                  <article
                    key={booking.id}
                    className={cn(
                      'py-3.5 px-2.5 -mx-2.5 rounded-xl transition-colors space-y-2',
                      isCancelled && 'opacity-70',
                      isSelected
                        ? 'bg-emerald-50/45 dark:bg-emerald-500/10'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'
                    )}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <h2
                          className={cn(
                            'text-sm font-semibold text-[#0F172A] dark:text-slate-50 truncate',
                            isCancelled && 'line-through decoration-slate-400'
                          )}
                        >
                          {calendarView === 'local'
                            ? `${booking.localClientName} · ${booking.serviceName}`
                            : `${booking.serviceName} · İsim Gizli`}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {formatDateTR(booking.date)} · {booking.startTime}–
                          {booking.endTime} · {booking.mode} ·{' '}
                          <span
                            className={cn(
                              'font-medium',
                              isCancelled
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            )}
                          >
                            {booking.status}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            handleSelectSessionWithScroll(booking.sessionId)
                          }
                          className={cn(
                            'inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors',
                            isSelected
                              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          )}
                        >
                          <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                          {isSelected ? 'Seçili' : 'Mesaj Yaz'}
                        </button>
                        {!isCancelled && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                downloadBookingIcsFile(
                                  booking,
                                  config.businessName,
                                  config.calendarSync
                                );
                                onNotify?.('Takvim daveti indirildi.');
                              }}
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-50 whitespace-nowrap transition-colors cursor-pointer"
                            >
                              <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                              Takvim
                            </button>
                            <a
                              href={buildGoogleCalendarTemplateUrl(
                                booking,
                                config.businessName,
                                config.calendarSync
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 whitespace-nowrap transition-colors"
                            >
                              Google Takvim
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          </>
                        )}
                        {booking.meetingLink && !isCancelled && (
                          <div className="inline-flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                void copy(
                                  booking.id,
                                  booking.meetingLink!,
                                  'Görüşme bağlantısı'
                                )
                              }
                              aria-label="Görüşme bağlantısını kopyala"
                              className="p-1 rounded-md text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 transition-colors cursor-pointer"
                            >
                              {copiedId === booking.id ? (
                                <Check
                                  className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                            </button>
                            <a
                              href={booking.meetingLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-300 whitespace-nowrap transition-colors"
                            >
                              <Video className="w-3.5 h-3.5" aria-hidden="true" />
                              Meet
                            </a>
                          </div>
                        )}
                        {isCancelled ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onUpdateBookingStatus(booking.id, 'Onaylandı')
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            Yeniden Onayla
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setCancelTarget(booking)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            İptal Et
                          </button>
                        )}
                      </div>
                    </div>

                    {calendarView === 'local' ? (
                      intakeEntries.length > 0 && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
                          {intakeEntries.map(([k, v]) => (
                            <div key={k}>
                              <span className="text-slate-700 dark:text-slate-300 font-medium">
                                {k}:
                              </span>{' '}
                              {v}
                            </div>
                          ))}
                        </div>
                      )
                    ) : (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Kişisel ad, telefon ve ön görüşme notları harici takvimde
                        gizlenir.
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Takeover + Privacy Audit */}
        <aside
          ref={takeoverAsideRef}
          className="lg:col-span-5 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-900/[0.04] dark:shadow-black/40 p-4 sm:p-6 divide-y divide-slate-100 dark:divide-slate-800 space-y-6 scroll-mt-20"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-semibold tracking-tight text-[#0F172A] dark:text-slate-50">
                  Canlı Sohbet Devralma
                </h2>
                <span
                  title="Bu bölümdeki mesajlaşma uygulama içi sohbet simülasyonu üzerinden çalışır."
                  className="px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-500/30 text-[10px] font-semibold text-amber-800 dark:text-amber-300 whitespace-nowrap"
                >
                  Simülasyon
                </span>
              </div>
              <button
                type="button"
                onClick={onGoToSimulator}
                className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-300 cursor-pointer"
              >
                Demoya dön →
              </button>
            </div>

            <div
              role="group"
              aria-label="Aktif danışan sohbetleri"
              className="flex flex-wrap gap-1.5"
            >
              {sessions.map((s) => {
                const active = s.sessionId === selectedSession?.sessionId;
                return (
                  <button
                    key={s.sessionId}
                    type="button"
                    onClick={() => void onSelectSession(s.sessionId)}
                    className={cn(
                      'px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-all inline-flex items-center gap-1.5 cursor-pointer',
                      active
                        ? 'bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950 border-[#0F172A] dark:border-emerald-500 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/80 hover:bg-white dark:hover:bg-slate-800'
                    )}
                  >
                    <span
                      className={cn(
                        'w-1.5 h-1.5 rounded-full shrink-0',
                        s.humanTakeover
                          ? 'bg-amber-400'
                          : active
                            ? 'bg-emerald-400 dark:bg-slate-950'
                            : 'bg-slate-300 dark:bg-slate-600'
                      )}
                      aria-hidden="true"
                    />
                    <span>{s.localClientName}</span>
                    {s.humanTakeover && (
                      <span
                        className={cn(
                          'text-[10px] font-semibold',
                          active
                            ? 'text-amber-300 dark:text-slate-950'
                            : 'text-amber-600 dark:text-amber-400'
                        )}
                      >
                        · Uzman
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {selectedSession && (
              <div className="space-y-3">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/60 dark:border-slate-800 p-3.5 space-y-2 max-h-40 overflow-y-auto">
                  <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500 pb-1.5 border-b border-slate-200/60 dark:border-slate-800 tabular-nums">
                    <span>{selectedSession.displayPhoneMasked}</span>
                    <span>
                      {selectedSession.humanTakeover
                        ? 'Uzman devrede'
                        : `${config.assistantName || 'Asistan'} aktif`}
                    </span>
                  </div>
                  {recentMessages.length === 0 ? (
                    <p className="text-xs text-slate-400 dark:text-slate-500">
                      Henüz mesaj kaydı bulunmuyor.
                    </p>
                  ) : (
                    recentMessages.map((m) => (
                      <div key={m.id} className="text-xs leading-relaxed">
                        <span className="font-semibold text-slate-800 dark:text-slate-200 mr-1.5">
                          {m.sender === 'client'
                            ? `${selectedSession.localClientName}:`
                            : m.sender === 'practitioner'
                              ? `${practitionerLabel}:`
                              : `${config.assistantName || 'Asistan'}:`}
                        </span>
                        <span className="text-slate-600 dark:text-slate-400 line-clamp-2">
                          {m.text.replace(/\*\*/g, '')}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void onToggleTakeover(
                      selectedSession.sessionId,
                      !selectedSession.humanTakeover
                    )
                  }
                  className={cn(
                    'w-full py-2.5 px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50',
                    selectedSession.humanTakeover
                      ? 'bg-[#10B981] hover:bg-emerald-600 dark:hover:bg-emerald-400 text-white dark:text-slate-950'
                      : 'bg-[#0F172A] hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border dark:border-slate-700 text-white'
                  )}
                >
                  {selectedSession.humanTakeover
                    ? 'Asistanı Yeniden Başlat'
                    : 'Sohbeti Devral (Asistanı Durdur)'}
                </button>

                <div className="flex flex-wrap gap-1.5">
                  {quickReplies.map((replyText, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onSendPractitionerReply(
                          selectedSession.sessionId,
                          replyText
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 border border-slate-200/80 dark:border-slate-700/80 hover:border-emerald-300 dark:hover:border-emerald-500/40 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-emerald-800 dark:hover:text-emerald-300 transition-colors cursor-pointer disabled:opacity-40"
                    >
                      {idx === 0
                        ? '“Sohbeti devraldım”'
                        : '“Görüşme bağlantısı hazır”'}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleReplySubmit} className="flex gap-2">
                  <label htmlFor="practitioner-direct-reply" className="sr-only">
                    Doğrudan mesaj yazın
                  </label>
                  <input
                    ref={replyInputRef}
                    id="practitioner-direct-reply"
                    type="text"
                    value={practitionerReply}
                    onChange={(e) => setPractitionerReply(e.target.value)}
                    placeholder="Danışana doğrudan yanıt yazın..."
                    className="flex-1 min-w-0 h-10 sm:h-9 px-3 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-sm sm:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={busy || !practitionerReply.trim()}
                    aria-label="Yanıt gönder"
                    className="h-9 px-3.5 rounded-xl bg-[#10B981] text-white dark:text-slate-950 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-emerald-600 dark:hover:bg-emerald-400 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    Gönder
                  </button>
                </form>
              </div>
            )}
          </div>

          <div className="pt-5 space-y-3">
            <div className="flex items-center gap-1.5">
              <ShieldCheck
                className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                Son Gizlilik İşlemleri
              </h2>
            </div>
            <div className="space-y-2.5 max-h-[240px] overflow-y-auto pr-1">
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  Henüz kayıtlı bir işlem bulunmuyor.
                </p>
              ) : (
                auditLogs.slice(0, 8).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800 dark:text-slate-200">
                        {HUMAN_AUDIT_TITLES[log.eventType]}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {log.summary}
                      </p>
                    </div>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                      {formatTimeTR(log.timestamp)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>

      <CreateBookingModal
        open={createModalOpen}
        config={config}
        bookings={bookings}
        busy={busy}
        onCreate={onCreateManualBooking}
        onClose={() => setCreateModalOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Randevu iptal edilsin mi?"
        description={
          cancelTarget
            ? `${cancelTarget.localClientName} için ${formatDateTR(cancelTarget.date)} ${cancelTarget.startTime} (${cancelTarget.serviceName}) randevusu iptal edilecek ve saat takvimde yeniden müsait hale gelecektir.`
            : ''
        }
        confirmLabel="Randevuyu İptal Et"
        tone="danger"
        busy={busy}
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => {
          const target = cancelTarget;
          setCancelTarget(null);
          if (target) {
            void onUpdateBookingStatus(target.id, 'İptal Edildi');
          }
        }}
      />
    </div>
  );
}
