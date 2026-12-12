import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarCheck2,
  Download,
  ExternalLink,
  Save,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  BookingRecord,
  BusinessConfig,
  CalendarSyncSettings,
} from '@/domain/entities';
import {
  buildGoogleCalendarTemplateUrl,
  CALENDAR_REMINDER_OPTIONS,
  filterConfirmedUnsyncedBookings,
  sanitizeCalendarSyncSettings,
  TIMEZONE_OPTIONS,
  toLocalDateISO,
} from '@/domain/services';
import { downloadBatchBookingsIcsFile } from '@/infrastructure/browser/file-download';
import { formatDateTR } from '@/presentation/utils/formatters';
import { AlertBanner } from '../common/AlertBanner';
import { Switch } from '../common/Switch';

interface CalendarSyncSettingsPanelProps {
  config: BusinessConfig;
  bookings: BookingRecord[];
  busy: boolean;
  onSaveConfig: (nextConfig: BusinessConfig) => Promise<void>;
  onMarkBookingsSynced: (bookingIds: string[]) => Promise<void>;
  onNotify: (message: string) => void;
}

function settingsEqual(a: CalendarSyncSettings, b: CalendarSyncSettings): boolean {
  return (
    a.enabled === b.enabled &&
    a.calendarSummary === b.calendarSummary &&
    a.autoSyncConfirmed === b.autoSyncConfirmed &&
    a.includeMeetingLink === b.includeMeetingLink &&
    a.reminderMinutes === b.reminderMinutes &&
    a.timeZone === b.timeZone
  );
}

/**
 * 100% Free, Zero-API-Key Calendar Export & Google Calendar Deep-Link Panel.
 * Works seamlessly with Google Calendar, Apple Calendar, and Outlook via RFC 5545 .ics + URL templates.
 */
export function CalendarSyncSettingsPanel({
  config,
  bookings,
  busy,
  onSaveConfig,
  onMarkBookingsSynced,
  onNotify,
}: CalendarSyncSettingsPanelProps) {
  const persisted = useMemo(
    () => sanitizeCalendarSyncSettings(config.calendarSync),
    [config.calendarSync]
  );

  const [draft, setDraft] = useState<CalendarSyncSettings>(persisted);
  const [savingSettings, setSavingSettings] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [confirmBatchOpen, setConfirmBatchOpen] = useState(false);

  useEffect(() => {
    setDraft(persisted);
  }, [config.id, persisted]);

  useEffect(() => {
    if (!confirmBatchOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmBatchOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmBatchOpen]);

  const isDirty = useMemo(
    () => !settingsEqual(draft, persisted),
    [draft, persisted]
  );

  const confirmedBookings = useMemo(
    () =>
      bookings
        .filter((b) => b.status === 'Onaylandı')
        .sort((a, b) =>
          `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`)
        ),
    [bookings]
  );

  const unsyncedBookings = useMemo(
    () => filterConfirmedUnsyncedBookings(confirmedBookings),
    [confirmedBookings]
  );

  const syncedCount = confirmedBookings.length - unsyncedBookings.length;

  const batchTargets = useMemo(
    () => (unsyncedBookings.length > 0 ? unsyncedBookings : confirmedBookings),
    [unsyncedBookings, confirmedBookings]
  );

  const nextUpcoming = useMemo(() => {
    if (confirmedBookings.length === 0) return undefined;
    const todayISO = toLocalDateISO(new Date());
    return (
      confirmedBookings.find((b) => b.date >= todayISO) ??
      confirmedBookings[confirmedBookings.length - 1]
    );
  }, [confirmedBookings]);

  async function handleSaveSettings() {
    setSavingSettings(true);
    setErrorText(null);
    try {
      await onSaveConfig({ ...config, calendarSync: draft });
      onNotify('Takvim dışa aktarım ayarları kaydedildi.');
    } catch (err) {
      setErrorText(
        err instanceof Error
          ? err.message
          : 'Takvim ayarları kaydedilirken bir hata oluştu.'
      );
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleBatchExportConfirmed() {
    if (batchTargets.length === 0) return;

    if (isDirty) {
      await onSaveConfig({ ...config, calendarSync: draft });
    }
    downloadBatchBookingsIcsFile(batchTargets, config.businessName, draft);
    await onMarkBookingsSynced(batchTargets.map((b) => b.id));
    setConfirmBatchOpen(false);
    onNotify(
      `${batchTargets.length} onaylı randevu isimsiz .ics takvim dosyası olarak indirildi.`
    );
  }

  return (
    <section
      id="calendar-sync-settings"
      aria-label="Ücretsiz Takvim Entegrasyonu"
      className="bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-900/[0.04] dark:shadow-black/40 p-4 sm:p-6 space-y-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
            <Calendar className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-0.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-base font-bold tracking-tight text-[#0F172A] dark:text-slate-50 font-display">
                İsimsiz Takvim Entegrasyonu
              </h2>
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                Gerçek · Kullanıma Hazır
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
              Google Takvim, Apple Takvim ve Outlook ile uyumlu takvim davetleri
              hazırlayın. Harici takviminize danışan adı veya telefon numarası
              aktarılmaz.
            </p>
          </div>
        </div>

        {nextUpcoming && (
          <a
            href={buildGoogleCalendarTemplateUrl(
              nextUpcoming,
              config.businessName,
              draft
            )}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              if (nextUpcoming.calendarProvider !== 'Google Takvim (Bağlantı)') {
                void onMarkBookingsSynced([nextUpcoming.id]);
              }
            }}
            className="w-full sm:w-auto min-h-10 py-2 px-4 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition-colors sm:whitespace-nowrap shrink-0 self-start lg:self-auto text-center"
          >
            Sıradaki Randevuyu Google Takvim’de Aç
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        )}
      </div>

      {errorText && (
        <AlertBanner
          message={errorText}
          tone="error"
          onDismiss={() => setErrorText(null)}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="calendar-timezone-select"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Saat Dilimi
              </label>
              <select
                id="calendar-timezone-select"
                value={draft.timeZone}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, timeZone: e.target.value }))
                }
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/90 focus:bg-white dark:focus:bg-slate-900 text-xs font-medium text-slate-900 dark:text-slate-100 cursor-pointer"
              >
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="calendar-reminder-select"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Seans Öncesi Hatırlatma
              </label>
              <select
                id="calendar-reminder-select"
                value={draft.reminderMinutes}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    reminderMinutes: Number(e.target.value),
                  }))
                }
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/90 focus:bg-white dark:focus:bg-slate-900 text-xs font-medium text-slate-900 dark:text-slate-100 cursor-pointer"
              >
                {CALENDAR_REMINDER_OPTIONS.map((opt) => (
                  <option key={opt.minutes} value={opt.minutes}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/70">
            <div className="px-4 py-3 flex items-center justify-between gap-3 sm:gap-4">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Onaylı Randevular için Otomatik Davet Hazırla
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Yeni randevu onaylandığında .ics ve Google Takvim bağlantılarını
                  anında oluşturur.
                </p>
              </div>
              <Switch
                checked={draft.autoSyncConfirmed}
                ariaLabel="Otomatik takvim daveti hazırla"
                onChange={(next) =>
                  setDraft((prev) => ({ ...prev, autoSyncConfirmed: next }))
                }
              />
            </div>

            <div className="px-4 py-3 flex items-center justify-between gap-3 sm:gap-4">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Online Görüşme Bağlantısını Etkinliğe Ekle
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Online seanslarda görüşme bağlantısını takvim konumuna ekler.
                </p>
              </div>
              <Switch
                checked={draft.includeMeetingLink}
                ariaLabel="Online görüşme bağlantısını etkinliğe ekle"
                onChange={(next) =>
                  setDraft((prev) => ({ ...prev, includeMeetingLink: next }))
                }
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/75 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                Takvim Aktarım Özeti
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Google, Apple ve Outlook hazır davetleri
              </div>
            </div>
            <CalendarCheck2
              className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0"
              aria-hidden="true"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-white dark:bg-[#0F172A] border border-slate-200/70 dark:border-slate-800 px-3.5 py-2.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Aktarılan
              </div>
              <div className="text-lg font-bold text-[#0F172A] dark:text-slate-50 font-display tabular-nums">
                {syncedCount}
              </div>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#0F172A] border border-slate-200/70 dark:border-slate-800 px-3.5 py-2.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Bekleyen Onaylı
              </div>
              <div className="text-lg font-bold text-emerald-700 dark:text-emerald-400 font-display tabular-nums">
                {unsyncedBookings.length}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
            <ShieldCheck
              className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              Gizlilik koruması aktiftir: Dışa aktarılan etkinliklerde danışan adı,
              telefon numarası veya sağlık notu yer almaz.
            </span>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-stretch gap-2 pt-1">
            <button
              type="button"
              disabled={busy || savingSettings || !isDirty}
              onClick={() => void handleSaveSettings()}
              className="flex-1 h-10 px-4 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border dark:border-slate-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Save className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
              {savingSettings
                ? 'Kaydediliyor...'
                : isDirty
                  ? 'Ayarları Kaydet'
                  : 'Ayarlar Güncel'}
            </button>

            <button
              type="button"
              disabled={busy || batchTargets.length === 0}
              onClick={() => setConfirmBatchOpen(true)}
              className="flex-1 h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {unsyncedBookings.length > 0
                ? `Takvime Aktar (${batchTargets.length})`
                : `Tümünü Yeniden İndir (${batchTargets.length})`}
            </button>
          </div>
        </div>
      </div>

      {confirmBatchOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="presentation"
          onClick={() => setConfirmBatchOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cal-batch-title"
            className="w-full max-w-md bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4 animate-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h3
                  id="cal-batch-title"
                  className="text-base font-bold text-[#0F172A] dark:text-slate-50 font-display"
                >
                  Toplu Takvim Aktarımı
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {unsyncedBookings.length > 0
                    ? `Henüz aktarılmamış ${batchTargets.length} onaylı randevu tek bir isimsiz .ics takvim dosyasında toplanacaktır.`
                    : `Tüm ${batchTargets.length} onaylı randevu tek bir isimsiz .ics takvim dosyası olarak yeniden indirilecektir.`}{' '}
                  Google, Apple veya Outlook Takvim’e tek tıkla içe aktarabilirsiniz.
                </p>
              </div>
              <button
                type="button"
                aria-label="Kapat"
                onClick={() => setConfirmBatchOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <ul className="max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 text-xs">
              {batchTargets.slice(0, 5).map((bk) => (
                <li
                  key={bk.id}
                  className="px-3.5 py-2 flex items-center justify-between gap-2"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    {bk.serviceName} ({bk.mode})
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    {formatDateTR(bk.date)} · {bk.startTime}
                  </span>
                </li>
              ))}
              {batchTargets.length > 5 && (
                <li className="px-3.5 py-2 text-[11px] font-medium text-slate-500 dark:text-slate-400 text-center">
                  +{batchTargets.length - 5} randevu daha dosyaya eklenecek
                </li>
              )}
            </ul>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmBatchOpen(false)}
                className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                İptal
              </button>
              <button
                type="button"
                onClick={() => void handleBatchExportConfirmed()}
                className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
              >
                İndir ve İşaretle
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
