import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Check,
  CheckCheck,
  Clock,
  Copy,
  ExternalLink,
  FileEdit,
  MessageSquareText,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  SkipForward,
  Undo2,
} from 'lucide-react';
import { appContainer } from '@/application/container';
import type {
  BookingRecord,
  BusinessConfig,
  ChatSession,
  SmsDispatchMode,
  SmsQueueItem,
  SmsQueueStage,
  SmsQueueSummary,
  SmsReminderRecord,
} from '@/domain/entities';
import {
  buildNativeSmsUri,
  buildSmsMessageForTrigger,
  buildSmsReminderQueue,
  buildWhatsAppReminderUrl,
  calculateSmsMetrics,
  formatCountdownTR,
  SMS_BODY_MAX_LENGTH,
  validateSmsMessageBody,
} from '@/domain/services';
import { useCopyFeedback } from '@/presentation/hooks/useCopyFeedback';
import { useDebouncedValue } from '@/presentation/hooks/useDebouncedValue';
import { useWorkerDerived } from '@/presentation/hooks/useWorkerDerived';
import { cn, formatDateTR, formatTimeTR } from '@/presentation/utils/formatters';
import { AlertBanner } from '../common/AlertBanner';
import { MetricsBar, type MetricItem } from '../common/MetricsBar';
import { SearchInput } from '../common/SearchInput';
import { Switch } from '../common/Switch';

interface SmsReminderQueueTabProps {
  config: BusinessConfig;
  sessions: ChatSession[];
  bookings: BookingRecord[];
  smsReminders: SmsReminderRecord[];
  busy: boolean;
  onDispatchSms: (
    items: Array<{ item: SmsQueueItem; messageBody: string }>,
    mode: SmsDispatchMode
  ) => Promise<void>;
  onUpdateSmsStatus: (
    item: SmsQueueItem,
    nextStatus: 'queued' | 'skipped',
    messageBody: string
  ) => Promise<void>;
  onToggleAuto24h: (enabled: boolean) => Promise<void>;
  onSeedSampleBookings: () => Promise<void>;
  onOpenTemplates: () => void;
  onGoToSimulator: () => void;
  onNotify?: (message: string) => void;
}

type StageFilter = 'all' | 'due_now' | 'upcoming' | 'dispatched' | 'skipped';

const STAGE_META: Record<
  SmsQueueStage,
  {
    label: string;
    textClass: string;
    icon: typeof Clock;
  }
> = {
  due_now: {
    label: '24s Hazır',
    textClass: 'text-amber-700 dark:text-amber-400',
    icon: BellRing,
  },
  upcoming: {
    label: 'Planlandı',
    textClass: 'text-slate-600 dark:text-slate-300',
    icon: Clock,
  },
  dispatched: {
    label: 'Gönderildi',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    icon: CheckCheck,
  },
  skipped: {
    label: 'Atlandı',
    textClass: 'text-slate-400 dark:text-slate-500',
    icon: SkipForward,
  },
  failed: {
    label: 'Hata',
    textClass: 'text-rose-600 dark:text-rose-400',
    icon: AlertCircle,
  },
};

export default function SmsReminderQueueTab({
  config,
  sessions,
  bookings,
  smsReminders,
  busy,
  onDispatchSms,
  onUpdateSmsStatus,
  onToggleAuto24h,
  onSeedSampleBookings,
  onOpenTemplates,
  onGoToSimulator,
  onNotify,
}: SmsReminderQueueTabProps) {
  const [stageFilter, setStageFilter] = useState<StageFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [customDrafts, setCustomDrafts] = useState<Record<string, string>>({});
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const previewAsideRef = useRef<HTMLElement | null>(null);
  const debouncedSearch = useDebouncedValue(searchQuery, 120);
  const { copiedId, copy } = useCopyFeedback(onNotify);

  const initialQueue = useMemo<{ items: SmsQueueItem[]; summary: SmsQueueSummary }>(
    () =>
      buildSmsReminderQueue({
        bookings,
        sessions,
        config,
        persistedReminders: smsReminders,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // Offload SMS queue classification + GSM-7/UCS-2 encoding calculation to dedicated Web Worker
  const { items, summary } = useWorkerDerived(
    () =>
      appContainer.computeEngine.buildSmsQueue({
        bookings,
        sessions: sessions.map((s) => ({
          sessionId: s.sessionId,
          hashedPhone: s.hashedPhone,
          displayPhoneMasked: s.displayPhoneMasked,
        })),
        config,
        persistedReminders: smsReminders,
      }),
    [bookings, sessions, config, smsReminders],
    initialQueue
  );

  const filteredItems = useMemo(() => {
    const q = debouncedSearch.trim().toLocaleLowerCase('tr-TR');
    return items.filter((item) => {
      if (stageFilter !== 'all' && item.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        item.booking.localClientName.toLocaleLowerCase('tr-TR').includes(q) ||
        item.booking.serviceName.toLocaleLowerCase('tr-TR').includes(q) ||
        item.booking.bookingCode.toLocaleLowerCase('tr-TR').includes(q) ||
        item.recipientMasked.toLocaleLowerCase('tr-TR').includes(q)
      );
    });
  }, [items, stageFilter, debouncedSearch]);

  useEffect(() => {
    if (items.length === 0) {
      setSelectedId('');
      return;
    }
    setSelectedId((prev) =>
      items.some((i) => i.reminderId === prev) ? prev : items[0].reminderId
    );
  }, [items]);

  const selectedItem = useMemo(() => {
    if (filteredItems.length === 0) {
      return items.find((i) => i.reminderId === selectedId) ?? items[0] ?? null;
    }
    return (
      filteredItems.find((i) => i.reminderId === selectedId) ??
      items.find((i) => i.reminderId === selectedId) ??
      filteredItems[0]
    );
  }, [filteredItems, items, selectedId]);

  const activeMessageBody = selectedItem
    ? selectedItem.stage === 'dispatched'
      ? selectedItem.messageBody
      : (customDrafts[selectedItem.reminderId] ?? selectedItem.messageBody)
    : '';

  const activeMetrics = useMemo(
    () => calculateSmsMetrics(activeMessageBody),
    [activeMessageBody]
  );

  const activeValidation = useMemo(
    () =>
      selectedItem && selectedItem.stage !== 'dispatched'
        ? validateSmsMessageBody(activeMessageBody)
        : { valid: true },
    [selectedItem, activeMessageBody]
  );

  const dueItems = useMemo(
    () => items.filter((i) => i.stage === 'due_now'),
    [items]
  );

  const metricItems = useMemo<MetricItem[]>(
    () => [
      {
        id: 'due',
        label: `${summary.windowHours} Saat Penceresinde`,
        value: summary.dueNowCount,
        subtitle:
          summary.dueNowCount > 0
            ? `${summary.dueSegments} SMS parçası gönderime hazır`
            : 'Bekleyen acil hatırlatma yok',
        accent: summary.dueNowCount > 0 ? 'amber' : 'default',
        testId: 'sms-metric-due-now',
      },
      {
        id: 'upcoming',
        label: `Planlanan (${summary.windowHours}s+)`,
        value: summary.upcomingCount,
        subtitle:
          summary.upcomingCount > 0
            ? `Tahmini ${summary.upcomingSegments} SMS parçası`
            : 'Sırada bekleyen randevu yok',
        testId: 'sms-metric-upcoming',
      },
      {
        id: 'dispatched',
        label: 'Gönderilen Kayıt',
        value: summary.dispatchedCount,
        subtitle:
          summary.dispatchedSegments > 0
            ? `${summary.dispatchedSegments} parça SMS işaretlendi`
            : 'Henüz gönderim işaretlenmedi',
        accent: summary.dispatchedCount > 0 ? 'emerald' : 'default',
        testId: 'sms-metric-dispatched',
      },
      {
        id: 'skipped',
        label: 'Atlanan Kayıt',
        value: summary.skippedCount,
        subtitle: 'İstendiğinde tekrar kuyruğa alınabilir',
        testId: 'sms-metric-skipped',
      },
    ],
    [summary]
  );

  async function handleDispatchSingle(item: SmsQueueItem) {
    if (busy || item.stage === 'dispatched') return;
    const body = customDrafts[item.reminderId] ?? item.messageBody;
    const check = validateSmsMessageBody(body);
    if (!check.valid) {
      setDispatchError(check.error || 'SMS metni gönderim için uygun değil.');
      setSelectedId(item.reminderId);
      return;
    }
    setDispatchError(null);
    try {
      await onDispatchSms([{ item, messageBody: body.trim() }], 'manual');
    } catch (err) {
      setDispatchError(
        err instanceof Error ? err.message : 'SMS gönderilirken bir hata oluştu.'
      );
    }
  }

  async function handleDispatchAllDue() {
    if (busy || dueItems.length === 0) return;
    const payload: Array<{ item: SmsQueueItem; messageBody: string }> = [];
    for (const item of dueItems) {
      const body = (customDrafts[item.reminderId] ?? item.messageBody).trim();
      const check = validateSmsMessageBody(body);
      if (!check.valid) {
        setSelectedId(item.reminderId);
        setDispatchError(
          `${item.booking.localClientName}: ${check.error || 'Geçersiz SMS metni.'}`
        );
        return;
      }
      payload.push({ item, messageBody: body });
    }
    setDispatchError(null);
    try {
      await onDispatchSms(payload, 'auto_batch');
    } catch (err) {
      setDispatchError(
        err instanceof Error ? err.message : 'Toplu SMS gönderimi tamamlanamadı.'
      );
    }
  }

  const filterOptions: ReadonlyArray<{
    id: StageFilter;
    label: string;
    count: number;
  }> = [
    { id: 'all', label: 'Tümü', count: summary.total },
    { id: 'due_now', label: `${summary.windowHours}s Hazır`, count: summary.dueNowCount },
    { id: 'upcoming', label: 'Planlandı', count: summary.upcomingCount },
    { id: 'dispatched', label: 'Gönderildi', count: summary.dispatchedCount },
    { id: 'skipped', label: 'Atlandı', count: summary.skippedCount },
  ];

  const isCustomized = Boolean(
    selectedItem &&
      selectedItem.stage !== 'dispatched' &&
      customDrafts[selectedItem.reminderId] !== undefined &&
      customDrafts[selectedItem.reminderId] !== selectedItem.defaultMessageBody
  );

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-sm dark:shadow-black/30 px-4 sm:px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg font-bold tracking-tight text-[#0F172A] dark:text-slate-50 font-display">
              {summary.windowHours} Saatlik SMS Hatırlatma Kuyruğu
            </h1>
            <span
              title="Telefonla Gönder gerçek SMS uygulamanızı hazır metinle açar; panel içi toplu gönderim simülasyon kaydı oluşturur."
              className="px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 sm:whitespace-nowrap"
            >
              Telefonla Gerçek · Panelde Simülasyon
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {config.businessName}
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <span>Randevudan {summary.windowHours} saat önce hatırlatma</span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <span
              className={cn(
                'font-medium',
                summary.auto24hEnabled
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-400'
              )}
            >
              {summary.auto24hEnabled
                ? 'Otomasyon açık'
                : 'Otomasyon duraklatıldı (e-posta hatırlatma pasif)'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
              {summary.windowHours}s Otomatik Hatırlatma
            </span>
            <Switch
              size="sm"
              checked={summary.auto24hEnabled}
              disabled={busy}
              ariaLabel="24 saat öncesi otomatik SMS hatırlatması"
              onChange={(next) => void onToggleAuto24h(next)}
            />
          </div>

          <button
            type="button"
            onClick={onOpenTemplates}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileEdit className="w-3.5 h-3.5" aria-hidden="true" />
            Şablonu Düzenle
          </button>

          <button
            type="button"
            disabled={busy || dueItems.length === 0}
            onClick={() => void handleDispatchAllDue()}
            className="px-3.5 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 disabled:bg-slate-100 disabled:text-slate-500 disabled:border disabled:border-slate-200 dark:disabled:bg-slate-800/90 dark:disabled:text-slate-400 dark:disabled:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm disabled:shadow-none transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <Send
              className={cn(
                'w-3.5 h-3.5',
                dueItems.length > 0
                  ? 'text-[#10B981] dark:text-slate-950'
                  : 'text-slate-400 dark:text-slate-500'
              )}
              aria-hidden="true"
            />
            {dueItems.length > 0
              ? `Hazırları Test Et (${dueItems.length})`
              : 'Hazır Bildirim Yok'}
          </button>
        </div>
      </div>

      <MetricsBar
        ariaLabel="SMS kuyruğu özet metrikleri"
        testId="sms-queue-metrics-bar"
        items={metricItems}
      />

      {dispatchError && (
        <AlertBanner
          message={dispatchError}
          tone="error"
          onDismiss={() => setDispatchError(null)}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        <section
          aria-label="SMS hatırlatma kuyruğu listesi"
          className="lg:col-span-7 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-900/[0.04] dark:shadow-black/40 p-4 sm:p-6 space-y-4"
        >
          <div className="flex flex-col gap-3">
            <SearchInput
              id="sms-queue-search"
              label="SMS kuyruğunda ara"
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Danışan, hizmet, telefon veya kod ara..."
            />

            <div
              role="group"
              aria-label="SMS kuyruğu durum filtresi"
              className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 rounded-xl overflow-x-auto no-scrollbar"
            >
              {filterOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStageFilter(opt.id)}
                  className={cn(
                    'px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums inline-flex items-center gap-1.5',
                    stageFilter === opt.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  )}
                >
                  <span>{opt.label}</span>
                  <span
                    className={cn(
                      'text-[11px]',
                      stageFilter === opt.id
                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        : 'text-slate-400 dark:text-slate-500'
                    )}
                  >
                    {opt.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {items.length === 0 ? (
            <div className="py-12 px-4 text-center border border-dashed border-slate-200 dark:border-slate-700/80 rounded-xl space-y-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center mx-auto">
                <MessageSquareText className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                  Kuyrukta yaklaşan onaylı randevu bulunmuyor
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Onaylanan randevular otomatik olarak 24 saatlik SMS hatırlatma
                  kuyruğuna eklenir. Hemen test etmek için örnek randevular
                  ekleyebilirsiniz.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onSeedSampleBookings()}
                  className="px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Örnek 24s Test Randevusu Ekle
                </button>
                <button
                  type="button"
                  onClick={onGoToSimulator}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  Simülatörden Oluştur
                </button>
              </div>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-10 px-4 text-center border border-dashed border-slate-200 dark:border-slate-700/80 rounded-xl space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Seçili filtre veya aramayla eşleşen SMS bildirimi yok.
              </p>
              <button
                type="button"
                onClick={() => {
                  setStageFilter('all');
                  setSearchQuery('');
                }}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Tüm kuyruğu göster
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
              {filteredItems.map((item) => {
                const isSelected = selectedItem?.reminderId === item.reminderId;
                const meta = STAGE_META[item.stage];
                const StageIcon = meta.icon;
                const effectiveBody =
                  item.stage === 'dispatched'
                    ? item.messageBody
                    : (customDrafts[item.reminderId] ?? item.messageBody);
                const rowMetrics =
                  effectiveBody === item.messageBody
                    ? item.metrics
                    : calculateSmsMetrics(effectiveBody);

                return (
                  <article
                    key={item.reminderId}
                    data-testid={`sms-queue-row-${item.booking.bookingCode}`}
                    className={cn(
                      'py-3.5 px-3 -mx-3 rounded-xl transition-colors space-y-2',
                      isSelected
                        ? 'bg-emerald-50/50 dark:bg-emerald-500/10'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/45'
                    )}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(item.reminderId);
                          setDispatchError(null);
                          if (
                            typeof window !== 'undefined' &&
                            window.innerWidth < 1024
                          ) {
                            previewAsideRef.current?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'start',
                            });
                          }
                        }}
                        aria-label={`${item.booking.localClientName} SMS önizlemesini aç`}
                        className="text-left min-w-0 flex-1 space-y-1 cursor-pointer group"
                      >
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-slate-50 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                            {item.booking.localClientName} ·{' '}
                            {item.booking.serviceName}
                          </h2>
                          <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 tabular-nums">
                            #{item.booking.bookingCode}
                          </span>
                        </div>

                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>{formatDateTR(item.booking.date)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.booking.startTime}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.recipientMasked}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatCountdownTR(item.hoursUntilAppointment)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{rowMetrics.segmentCount} SMS</span>
                        </p>
                      </button>

                      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 sm:gap-3 shrink-0">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap',
                            meta.textClass
                          )}
                        >
                          <StageIcon
                            className="w-3.5 h-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          {item.stage === 'due_now'
                            ? `${summary.windowHours}s Hazır`
                            : meta.label}
                        </span>

                        {item.stage === 'dispatched' ? (
                          <div className="inline-flex items-center gap-2">
                            <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap">
                              {item.persisted?.dispatchedAt
                                ? formatTimeTR(item.persisted.dispatchedAt)
                                : 'İşaretli'}
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              title="Gönderildi işaretini geri al ve tekrar kuyruğa ekle"
                              onClick={() =>
                                void onUpdateSmsStatus(
                                  item,
                                  'queued',
                                  effectiveBody
                                )
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-slate-100 whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <Undo2 className="w-3 h-3" aria-hidden="true" />
                              Geri Al
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            {item.stage === 'skipped' ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void onUpdateSmsStatus(
                                    item,
                                    'queued',
                                    effectiveBody
                                  )
                                }
                                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 whitespace-nowrap cursor-pointer disabled:opacity-50"
                              >
                                <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                                Kuyruğa Al
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void onUpdateSmsStatus(
                                      item,
                                      'skipped',
                                      effectiveBody
                                    )
                                  }
                                  className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap cursor-pointer disabled:opacity-50"
                                >
                                  Atla
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  title="Panel içi takip için gönderildi olarak işaretler; gerçek gönderim için sağdaki SMS/WhatsApp butonlarını kullanın"
                                  onClick={() => void handleDispatchSingle(item)}
                                  className="px-2.5 py-1 rounded-lg bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-3 h-3" aria-hidden="true" />
                                  İşaretle
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                      {effectiveBody.replace(/\n+/g, ' ')}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Sticky SMS Preview & Free Dispatch Panel */}
        <aside
          ref={previewAsideRef}
          aria-label="SMS önizleme ve gönderim paneli"
          className="lg:col-span-5 lg:sticky lg:top-20 scroll-mt-20 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-900/[0.04] dark:shadow-black/40 overflow-hidden"
        >
          {!selectedItem ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                SMS Önizlemesi
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Önizlemek veya düzenleyip göndermek için soldaki kuyruktan bir
                randevu seçin.
              </p>
            </div>
          ) : (
            <div>
              <div className="bg-slate-900 dark:bg-[#070D19] px-5 py-4 border-b border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">
                      {config.businessName}
                    </p>
                    <p className="text-[11px] text-slate-300 tabular-nums truncate">
                      Alıcı: {selectedItem.booking.localClientName} ·{' '}
                      {selectedItem.recipientMasked}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-slate-300 tabular-nums shrink-0">
                    SMS · {summary.windowHours}s
                  </span>
                </div>

                <div className="pt-1 space-y-2">
                  <p className="text-[11px] text-slate-300 text-center tabular-nums">
                    {selectedItem.stage === 'dispatched' &&
                    selectedItem.persisted?.dispatchedAt
                      ? `Gönderildi İşaretli · ${formatTimeTR(selectedItem.persisted.dispatchedAt)}`
                      : `Planlanan hatırlatma · ${formatDateTR(selectedItem.booking.date)} randevusundan ${summary.windowHours} sa önce`}
                  </p>
                  <div
                    data-testid="sms-preview-bubble"
                    className="rounded-2xl rounded-tl-sm bg-slate-800 dark:bg-[#162235] border border-slate-700/70 px-3.5 py-3 text-[13px] leading-relaxed text-slate-100 whitespace-pre-wrap break-words"
                  >
                    {activeMessageBody || 'SMS içeriği burada önizlenir...'}
                  </div>
                  {selectedItem.stage === 'dispatched' && (
                    <div className="flex items-center justify-end gap-1.5 text-[11px] text-emerald-400 tabular-nums">
                      <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        Gönderildi işaretli ·{' '}
                        {selectedItem.persisted?.receiptId || 'Yerel Kayıt'}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="p-4 sm:p-5 space-y-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="sms-preview-editor"
                      className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      {selectedItem.stage === 'dispatched'
                        ? 'Kaydedilen Hatırlatma Metni (Salt Okunur)'
                        : 'Gönderim Öncesi Hatırlatma Metni'}
                    </label>
                    {isCustomized && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomDrafts((prev) => {
                            const next = { ...prev };
                            delete next[selectedItem.reminderId];
                            return next;
                          });
                          setDispatchError(null);
                        }}
                        className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        Şablondan Yenile
                      </button>
                    )}
                  </div>

                  {selectedItem.stage !== 'dispatched' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10.5px] font-medium text-slate-400 dark:text-slate-500 mr-0.5">
                        Şablon yükle:
                      </span>
                      {(
                        [
                          { id: 'reminder_24h', label: `${summary.windowHours}s Hatırlatma` },
                          { id: 'reminder_2h', label: 'Aynı Gün' },
                          { id: 'confirmation', label: 'Onay Mesajı' },
                        ] as const
                      ).map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            const nextBody = buildSmsMessageForTrigger(
                              selectedItem.booking,
                              config,
                              preset.id
                            );
                            setCustomDrafts((prev) => ({
                              ...prev,
                              [selectedItem.reminderId]: nextBody,
                            }));
                            setDispatchError(null);
                          }}
                          className="px-2 py-0.5 rounded-md border border-slate-200/90 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-900 hover:border-emerald-400 dark:hover:border-emerald-500/50 text-[10.5px] font-medium text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <textarea
                    id="sms-preview-editor"
                    rows={5}
                    maxLength={SMS_BODY_MAX_LENGTH}
                    readOnly={selectedItem.stage === 'dispatched'}
                    value={activeMessageBody}
                    onChange={(e) => {
                      setDispatchError(null);
                      setCustomDrafts((prev) => ({
                        ...prev,
                        [selectedItem.reminderId]: e.target.value,
                      }));
                    }}
                    className={cn(
                      'w-full p-3 rounded-xl border text-sm sm:text-xs leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors resize-y',
                      selectedItem.stage === 'dispatched'
                        ? 'bg-slate-100/80 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 cursor-default'
                        : activeValidation.valid
                          ? 'bg-slate-50/70 dark:bg-slate-900/90 border-slate-200 dark:border-slate-700/80 focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500'
                          : 'bg-rose-50/50 dark:bg-rose-500/10 border-rose-300 dark:border-rose-500/50 focus:border-rose-500'
                    )}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>
                      {activeMetrics.charCount} / {SMS_BODY_MAX_LENGTH} karakter ·{' '}
                      {activeMetrics.encoding === 'UCS-2'
                        ? 'Türkçe Karakter'
                        : 'Standart SMS'}
                    </span>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {activeMetrics.segmentCount} SMS parçası
                    </span>
                  </div>

                  {!activeValidation.valid && activeValidation.error && (
                    <AlertBanner message={activeValidation.error} tone="error" />
                  )}
                </div>

                <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2 pt-1">
                  <a
                    href={buildNativeSmsUri(
                      activeMessageBody,
                      selectedItem.booking.localClientPhone
                    )}
                    title="Telefonunuzun gerçek SMS uygulamasını bu hazır metinle açar"
                    className="h-10 px-3 sm:px-3.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors whitespace-nowrap"
                  >
                    Gerçek SMS Aç
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </a>

                  <a
                    href={buildWhatsAppReminderUrl(
                      selectedItem.booking.localClientPhone || '',
                      activeMessageBody
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="WhatsApp uygulamasını bu hatırlatma metniyle açar"
                    className="h-10 px-3 sm:px-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shrink-0 whitespace-nowrap"
                  >
                    WhatsApp’la Gönder
                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </a>

                  {selectedItem.stage === 'dispatched' ? (
                    <button
                      type="button"
                      disabled={busy}
                      title="Gönderildi işaretini geri alıp tekrar düzenlenebilir kuyruğa al"
                      onClick={() =>
                        void onUpdateSmsStatus(
                          selectedItem,
                          'queued',
                          activeMessageBody
                        )
                      }
                      className="h-10 px-3 sm:px-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 tabular-nums whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Undo2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      İşareti Geri Al
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        busy ||
                        !activeValidation.valid ||
                        selectedItem.stage === 'skipped'
                      }
                      onClick={() => void handleDispatchSingle(selectedItem)}
                      title="Gerçek operatör SMS'i göndermez; kuyruk akışını test etmek için gönderildi olarak işaretler"
                      className="h-10 px-3 sm:px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0 whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                      Gönderildi İşaretle
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      void copy(
                        selectedItem.reminderId,
                        activeMessageBody,
                        'SMS metni'
                      )
                    }
                    className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    {copiedId === selectedItem.reminderId ? (
                      <>
                        <Check
                          className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        Kopyalandı
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        Kopyala
                      </>
                    )}
                  </button>
                </div>

                {!selectedItem.booking.localClientPhone && (
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/25 rounded-lg px-3 py-2 leading-relaxed">
                    Bu test kaydında gerçek telefon numarası kayıtlı değil; SMS veya
                    WhatsApp açıldığında alıcıyı listeden seçebilirsiniz. 7/24 linkten
                    veya Yeni Randevu formundan alınan kayıtlarda numara otomatik dolar.
                  </p>
                )}

                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  <strong className="font-semibold text-slate-700 dark:text-slate-300">
                    Gerçek SMS Aç
                  </strong>{' '}
                  ve{' '}
                  <strong className="font-semibold text-slate-700 dark:text-slate-300">
                    WhatsApp’la Gönder
                  </strong>{' '}
                  doğrudan cihazınızdaki gerçek uygulamayı hazır metinle açar (danışan
                  telefonu kayıtlıysa alıcı otomatik dolar).{' '}
                  <strong className="font-semibold text-slate-700 dark:text-slate-300">
                    Gönderildi İşaretle
                  </strong>{' '}
                  yalnızca panel içi takip içindir.
                </p>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  <ShieldCheck
                    className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    KVKK koruması gereği SMS kayıtlarında yalnızca maskelenmiş
                    telefon numarası ve sağlık/tanı içermeyen idari randevu
                    bilgisi saklanır.
                  </span>
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
