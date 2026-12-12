import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck2,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  ExternalLink,
  UserCheck,
  Video,
} from 'lucide-react';
import { appContainer } from '@/application/container';
import type {
  BookingRecord,
  BusinessConfig,
  ChatSession,
  TimelineRow,
} from '@/domain/entities';
import {
  buildDayTimelineRows,
  buildGoogleCalendarTemplateUrl,
  getUpcomingDates,
} from '@/domain/services';
import { downloadBookingIcsFile } from '@/infrastructure/browser/file-download';
import { useCopyFeedback } from '@/presentation/hooks/useCopyFeedback';
import { useWorkerDerived } from '@/presentation/hooks/useWorkerDerived';
import { cn, formatDateTR } from '@/presentation/utils/formatters';

interface LiveCalendarPipelineProps {
  config: BusinessConfig;
  session: ChatSession;
  bookings: BookingRecord[];
  busy: boolean;
  pendingSlotHint: string | null;
  onSelectOpenSlot: (date: string, startTime: string) => void;
  onToggleTakeover: (sessionId: string, enabled: boolean) => Promise<void>;
  onSendPractitionerReply: (sessionId: string, text: string) => Promise<void>;
  onNotify: (message: string) => void;
}

export const LiveCalendarPipeline = memo(function LiveCalendarPipeline({
  config,
  session,
  bookings,
  busy,
  pendingSlotHint,
  onSelectOpenSlot,
  onToggleTakeover,
  onSendPractitionerReply,
  onNotify,
}: LiveCalendarPipelineProps) {
  const upcomingDates = useMemo(() => getUpcomingDates(3), []);
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [selectedDate, setSelectedDate] = useState<string>(upcomingDates[0]);
  const [newlyBookedId, setNewlyBookedId] = useState<string | null>(null);
  const [practitionerDraft, setPractitionerDraft] = useState('');
  const knownBookingIdsRef = useRef<Set<string>>(
    new Set(bookings.map((b) => b.id))
  );
  const { copiedId, copy } = useCopyFeedback(onNotify);

  useEffect(() => {
    const fresh = bookings.find((b) => !knownBookingIdsRef.current.has(b.id));
    if (fresh) {
      knownBookingIdsRef.current.add(fresh.id);
      setNewlyBookedId(fresh.id);
      if (upcomingDates.includes(fresh.date)) {
        setSelectedDate(fresh.date);
        setViewMode('day');
      }
      const timer = window.setTimeout(() => setNewlyBookedId(null), 4500);
      return () => window.clearTimeout(timer);
    }
    bookings.forEach((b) => knownBookingIdsRef.current.add(b.id));
  }, [bookings, upcomingDates]);

  // Offload selected day timeline computation to dedicated Web Worker
  const initialDayRows = useMemo<TimelineRow[]>(
    () =>
      buildDayTimelineRows({
        config,
        bookings,
        dateISO: selectedDate,
        maxRows: 6,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const dayRows = useWorkerDerived<TimelineRow[]>(
    () =>
      appContainer.computeEngine.computeDayTimeline({
        config,
        bookings,
        dateISO: selectedDate,
        maxRows: 6,
      }),
    [config, bookings, selectedDate],
    initialDayRows
  );

  // Offload 3-day week view slots to dedicated Web Worker when in week mode
  const weekRowsByDate = useWorkerDerived<Record<string, TimelineRow[]>>(
    async () => {
      if (viewMode !== 'week') return {};
      const entries = await Promise.all(
        upcomingDates.map(async (d) => [
          d,
          await appContainer.computeEngine.computeDayTimeline({
            config,
            bookings,
            dateISO: d,
            maxRows: 4,
          }),
        ])
      );
      return Object.fromEntries(entries) as Record<string, TimelineRow[]>;
    },
    [viewMode, upcomingDates, config, bookings],
    {}
  );

  const slotDuration = config.services[0]?.durationMinutes ?? 30;
  const openCount = useMemo(
    () => dayRows.filter((r) => !r.booking).length,
    [dayRows]
  );
  const bookedCount = useMemo(
    () => dayRows.filter((r) => Boolean(r.booking)).length,
    [dayRows]
  );

  const practitionerLabel = config.practitionerName.trim() || 'Uzman';

  async function handleTakeoverReply(e: React.FormEvent) {
    e.preventDefault();
    const text = practitionerDraft.trim();
    if (!text || busy) return;
    setPractitionerDraft('');
    await onSendPractitionerReply(session.sessionId, text);
  }

  return (
    <div className="flex flex-col h-full justify-center">
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-900/[0.04] dark:shadow-slate-950/60 overflow-hidden flex flex-col">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                Randevu Takvimi
              </h2>
              <span
                title="Randevular hesabınıza gerçek olarak kaydedilir ve Google / Apple Takvim'e tek tıkla aktarılabilir."
                className="px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap"
              >
                Gerçek Kayıt
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums truncate">
              {config.businessName}
              {config.practitionerName.trim()
                ? ` · ${config.practitionerName.trim()}`
                : ''}
              {config.assistantName ? ` · ${config.assistantName}` : ''} ·{' '}
              {config.workStart}–{config.workEnd} · {bookings.length} aktif kayıt
            </p>
          </div>

          <div
            role="group"
            aria-label="Takvim görünümü"
            className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200/60 dark:border-slate-800 shrink-0 max-w-full overflow-x-auto no-scrollbar"
          >
            {upcomingDates.slice(0, 2).map((d, idx) => {
              const countForDay = bookings.filter(
                (b) => b.date === d && b.status === 'Onaylandı'
              ).length;
              const isSelected = viewMode === 'day' && selectedDate === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setSelectedDate(d);
                    setViewMode('day');
                  }}
                  className={cn(
                    'px-2.5 py-1 text-xs font-medium rounded-md transition-all whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5',
                    isSelected
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  )}
                >
                  <span>
                    {idx === 0
                      ? 'Yarın'
                      : formatDateTR(d).split(' ').slice(0, 2).join(' ')}
                  </span>
                  {countForDay > 0 && (
                    <span
                      className={cn(
                        'text-[10px] font-semibold tabular-nums',
                        isSelected
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-400 dark:text-slate-500'
                      )}
                    >
                      {countForDay}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setViewMode('week')}
              className={cn(
                'px-2.5 py-1 text-xs font-medium rounded-md transition-all whitespace-nowrap cursor-pointer',
                viewMode === 'week'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              )}
            >
              3 Günlük
            </button>
          </div>
        </div>

        <div
          key={viewMode === 'day' ? selectedDate : 'week'}
          className="p-3.5 sm:p-4 flex-1 animate-enter"
        >
          {viewMode === 'day' ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pb-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {formatDateTR(selectedDate)}
                  </span>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    {openCount} müsait · {bookedCount} dolu
                  </span>
                </div>
                <span className="text-slate-400 dark:text-slate-500">
                  {pendingSlotHint ||
                    'Müsait saate tıklayarak WhatsApp’tan talep oluşturun'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {dayRows.map((row) => {
                  if (row.booking) {
                    const b = row.booking;
                    const isFresh = b.id === newlyBookedId;
                    return (
                      <div
                        key={row.key}
                        className={cn(
                          'group relative rounded-xl border p-3 transition-all duration-150 hover:-translate-y-[1px]',
                          isFresh
                            ? 'animate-slot-pop bg-emerald-50/90 dark:bg-emerald-500/20 border-emerald-400 ring-2 ring-emerald-500/20 shadow-sm'
                            : 'bg-emerald-50/50 dark:bg-emerald-500/10 border-emerald-200/80 dark:border-emerald-500/25 hover:border-emerald-300 dark:hover:border-emerald-400/50 hover:shadow-xs'
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-950 dark:text-emerald-200 tabular-nums">
                            <CalendarCheck2
                              className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                              aria-hidden="true"
                            />
                            {b.startTime}–{b.endTime}
                          </span>
                          <div className="inline-flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                downloadBookingIcsFile(
                                  b,
                                  config.businessName,
                                  config.calendarSync
                                );
                                onNotify('Takvim daveti indirildi.');
                              }}
                              title="Takvim davetini indir"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 hover:border-emerald-500 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <CalendarPlus className="w-3 h-3" aria-hidden="true" />
                              Takvim
                            </button>
                            <a
                              href={buildGoogleCalendarTemplateUrl(
                                b,
                                config.businessName,
                                config.calendarSync
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Google Takvim'de isimsiz etkinlik oluştur"
                              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 hover:border-emerald-500 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors whitespace-nowrap"
                            >
                              Google
                              <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                            </a>
                          </div>
                        </div>

                        <div className="mt-2 flex items-baseline gap-1.5 min-w-0">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {b.serviceName}
                          </span>
                        </div>

                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            {b.mode === 'Online' ? (
                              <Video
                                className="w-3 h-3 text-emerald-600 dark:text-emerald-400"
                                aria-hidden="true"
                              />
                            ) : (
                              <Clock
                                className="w-3 h-3 text-emerald-600 dark:text-emerald-400"
                                aria-hidden="true"
                              />
                            )}
                            {b.mode} · İsim gizli
                          </span>
                          {b.meetingLink && (
                            <div className="inline-flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  void copy(
                                    b.bookingCode,
                                    b.meetingLink!,
                                    'Görüşme bağlantısı'
                                  )
                                }
                                aria-label="Meet bağlantısını kopyala"
                                className="text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                              >
                                {copiedId === b.bookingCode ? (
                                  <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                              <a
                                href={b.meetingLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-300 whitespace-nowrap"
                              >
                                Meet
                                <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                              </a>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={row.key}
                      type="button"
                      disabled={busy}
                      onClick={() => onSelectOpenSlot(row.date, row.startTime)}
                      className="text-left rounded-xl border border-dashed border-slate-200/90 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-900/50 hover:bg-emerald-50/30 dark:hover:bg-emerald-500/10 hover:border-emerald-400 dark:hover:border-emerald-500/60 hover:shadow-xs hover:-translate-y-[1px] px-3 py-2.5 transition-all duration-150 flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50 group"
                    >
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 group-hover:text-slate-900 dark:group-hover:text-white tabular-nums">
                          <Clock
                            className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors"
                            aria-hidden="true"
                          />
                          {row.startTime}–{row.endTime}
                        </div>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                          Müsait · {slotDuration} dk
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-400 dark:text-slate-500 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors whitespace-nowrap">
                        Seç
                        <ArrowRight
                          className="w-3 h-3 transition-transform group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {upcomingDates.map((d) => {
                const slots = weekRowsByDate[d] ?? [];
                return (
                  <div
                    key={d}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/60 p-2.5 space-y-2"
                  >
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 pb-1 border-b border-slate-200/70 dark:border-slate-800">
                      {formatDateTR(d)}
                    </div>
                    <div className="space-y-1.5">
                      {slots.map((slot) =>
                        slot.booking ? (
                          <div
                            key={slot.key}
                            className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 space-y-1"
                          >
                            <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-900 dark:text-emerald-200 tabular-nums">
                              <span>{slot.booking.startTime}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  downloadBookingIcsFile(
                                    slot.booking!,
                                    config.businessName,
                                    config.calendarSync
                                  );
                                  onNotify('Takvim daveti indirildi.');
                                }}
                                className="text-[10px] text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                              >
                                Takvime Ekle
                              </button>
                            </div>
                            <div className="text-[10px] font-medium text-emerald-800 dark:text-emerald-300/90 truncate">
                              {slot.booking.serviceName} · {slot.booking.mode}
                            </div>
                          </div>
                        ) : (
                          <button
                            key={slot.key}
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              onSelectOpenSlot(slot.date, slot.startTime)
                            }
                            className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/80 hover:border-emerald-400 dark:hover:border-emerald-500/60 hover:bg-emerald-50/30 dark:hover:bg-emerald-500/10 text-[11px] text-slate-600 dark:text-slate-300 hover:text-emerald-800 dark:hover:text-emerald-300 flex items-center justify-between tabular-nums transition-colors cursor-pointer"
                          >
                            <span>{slot.startTime}</span>
                            <span className="text-[10px] text-slate-400 dark:text-slate-500">
                              Müsait
                            </span>
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Practitioner Takeover Footer */}
        <div className="px-4 sm:px-5 py-2.5 bg-slate-50/70 dark:bg-[#0B1222]/80 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2">
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 min-w-0">
              <UserCheck
                className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
                aria-hidden="true"
              />
              <span className="truncate">
                {session.humanTakeover
                  ? `${practitionerLabel} şu an sohbeti canlı devraldı`
                  : 'İstediğiniz an asistanı durdurup sohbete doğrudan katılabilirsiniz'}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={session.humanTakeover}
              disabled={busy}
              onClick={() =>
                onToggleTakeover(session.sessionId, !session.humanTakeover)
              }
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50',
                session.humanTakeover
                  ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 hover:bg-amber-200/80'
                  : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 shadow-2xs'
              )}
            >
              {session.humanTakeover ? 'Asistana Devret' : 'Sohbeti Devral'}
            </button>
          </div>

          {session.humanTakeover && (
            <form
              onSubmit={handleTakeoverReply}
              className="flex items-center gap-2 animate-enter"
            >
              <label htmlFor="quick-takeover-input" className="sr-only">
                Uzman olarak yanıt yazın
              </label>
              <input
                id="quick-takeover-input"
                type="text"
                value={practitionerDraft}
                onChange={(e) => setPractitionerDraft(e.target.value)}
                placeholder={`${practitionerLabel} olarak doğrudan yazın...`}
                className="flex-1 min-w-0 h-9 sm:h-8 px-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm sm:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={busy || !practitionerDraft.trim()}
                className="h-9 sm:h-8 px-3 rounded-lg bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
              >
                Gönder
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
});
