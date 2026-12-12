import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  PhoneMissed,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import type {
  BusinessConfig,
  ReminderTemplate,
  ReminderTriggerType,
} from '@/domain/entities';
import {
  buildWhatsAppReminderUrl,
  calculateSmsMetrics,
  getDefaultReminderTemplates,
  getTomorrowDateISO,
  REMINDER_BODY_MAX_LENGTH,
  REMINDER_TIMING_OPTIONS,
  renderReminderPreview,
  sanitizeReminderTemplates,
  SMS_BODY_MAX_LENGTH,
  TEMPLATE_VARIABLES,
  TRIGGER_META,
  validateReminderTemplate,
} from '@/domain/services';
import { useCopyFeedback } from '@/presentation/hooks/useCopyFeedback';
import { cn } from '@/presentation/utils/formatters';
import { AlertBanner } from '../common/AlertBanner';
import { Switch } from '../common/Switch';

interface MessageTemplatesTabProps {
  config: BusinessConfig;
  busy: boolean;
  onSaveConfig: (nextConfig: BusinessConfig) => Promise<void>;
  onOpenSmsQueue?: () => void;
  onOpenSimulator?: () => void;
  onNotify?: (message: string) => void;
}

const TEMPLATE_USAGE_INFO: Record<
  ReminderTriggerType,
  {
    whereUsed: string;
    actionLabel?: string;
    actionTarget?: 'sms' | 'simulator';
  }
> = {
  reminder_24h: {
    whereUsed:
      'SMS Kuyruğu zaman penceresini, hazır metinleri ve 24s otomatik e-posta hatırlatma durumunu yönetir.',
    actionLabel: 'SMS Kuyruğunda Gör',
    actionTarget: 'sms',
  },
  reminder_2h: {
    whereUsed:
      'Seansa kısa süre kaldığında SMS Kuyruğu içinde otomatik seçilir veya tek tıkla yüklenir.',
    actionLabel: 'SMS Kuyruğunda Gör',
    actionTarget: 'sms',
  },
  confirmation: {
    whereUsed:
      'Randevu Akışı sohbetinde yeni randevu onaylandığında ve SMS Kuyruğu şablon seçiminde kullanılır.',
    actionLabel: 'Randevu Akışında Dene',
    actionTarget: 'simulator',
  },
  missed_call: {
    whereUsed:
      'Randevu Akışı içindeki "Cevapsız Çağrı" senaryosunda ve tek tıkla WhatsApp paylaşımında kullanılır.',
    actionLabel: 'Cevapsız Çağrıyı Dene',
    actionTarget: 'simulator',
  },
};

function getTriggerIcon(trigger: ReminderTriggerType) {
  switch (trigger) {
    case 'reminder_24h':
      return BellRing;
    case 'reminder_2h':
      return Clock;
    case 'confirmation':
      return CheckCircle2;
    case 'missed_call':
      return PhoneMissed;
  }
}

function templatesEqual(a: ReminderTemplate[], b: ReminderTemplate[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].id !== b[i].id ||
      a[i].trigger !== b[i].trigger ||
      a[i].title !== b[i].title ||
      a[i].timingHours !== b[i].timingHours ||
      a[i].enabled !== b[i].enabled ||
      a[i].body !== b[i].body
    ) {
      return false;
    }
  }
  return true;
}

export default function MessageTemplatesTab({
  config,
  busy,
  onSaveConfig,
  onOpenSmsQueue,
  onOpenSimulator,
  onNotify,
}: MessageTemplatesTabProps) {
  const sectorDefaults = useMemo(
    () =>
      getDefaultReminderTemplates({
        sector: config.sector,
        businessName: config.businessName,
        practitionerName: config.practitionerName,
      }),
    [config.sector, config.businessName, config.practitionerName]
  );

  const persistedTemplates = useMemo(
    () => sanitizeReminderTemplates(config.reminderTemplates, sectorDefaults),
    [config.reminderTemplates, sectorDefaults]
  );

  const [drafts, setDrafts] = useState<ReminderTemplate[]>(persistedTemplates);
  const [selectedId, setSelectedId] = useState<string>(
    persistedTemplates[0]?.id ?? ''
  );
  const [previewMode, setPreviewMode] = useState<'Online' | 'Yüz Yüze'>('Online');
  const [saveError, setSaveError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const { copiedId, copy } = useCopyFeedback(onNotify);

  useEffect(() => {
    setDrafts(persistedTemplates);
    setSelectedId((prev) =>
      persistedTemplates.some((item) => item.id === prev)
        ? prev
        : (persistedTemplates[0]?.id ?? '')
    );
    setSaveError(null);
  }, [config.id, persistedTemplates]);

  const selectedTemplate = useMemo(
    () => drafts.find((t) => t.id === selectedId) ?? drafts[0],
    [drafts, selectedId]
  );

  const isDirty = useMemo(
    () => !templatesEqual(drafts, persistedTemplates),
    [drafts, persistedTemplates]
  );

  const validationById = useMemo(() => {
    const map: Record<string, { valid: boolean; error?: string }> = {};
    for (const tpl of drafts) {
      map[tpl.id] = validateReminderTemplate(tpl);
    }
    return map;
  }, [drafts]);

  const allValid = useMemo(
    () => drafts.every((tpl) => validationById[tpl.id]?.valid !== false),
    [drafts, validationById]
  );

  const activeCount = useMemo(
    () => drafts.filter((tpl) => tpl.enabled).length,
    [drafts]
  );

  const sampleServiceName = config.services[0]?.name || 'Online Ön Görüşme';

  const tomorrowDateLabel = useMemo(() => {
    const iso = getTomorrowDateISO();
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0);
    return dt.toLocaleDateString('tr-TR', {
      day: '2-digit',
      month: 'long',
      weekday: 'long',
    });
  }, []);

  const renderedPreview = useMemo(() => {
    if (!selectedTemplate) return '';
    return renderReminderPreview(selectedTemplate.body, {
      businessName: config.businessName,
      practitionerName: config.practitionerName,
      serviceName: sampleServiceName,
      dateLabel: tomorrowDateLabel,
      timeLabel: '18:15',
      mode: previewMode,
      meetingLink: 'https://meet.google.com/ornek-gorusme',
    });
  }, [
    selectedTemplate,
    config.businessName,
    config.practitionerName,
    sampleServiceName,
    tomorrowDateLabel,
    previewMode,
  ]);

  const previewSmsMetrics = useMemo(
    () => calculateSmsMetrics(renderedPreview),
    [renderedPreview]
  );

  function updateSelected(patch: Partial<ReminderTemplate>) {
    if (!selectedTemplate) return;
    setSaveError(null);
    setDrafts((prev) =>
      prev.map((item) =>
        item.id === selectedTemplate.id ? { ...item, ...patch } : item
      )
    );
  }

  function handleInsertVariable(token: string) {
    if (!selectedTemplate) return;
    const el = textareaRef.current;
    const currentBody = selectedTemplate.body;
    if (!el) {
      const next = `${currentBody}${currentBody.endsWith(' ') || currentBody.length === 0 ? '' : ' '}${token}`;
      if (next.length <= REMINDER_BODY_MAX_LENGTH) {
        updateSelected({ body: next });
      }
      return;
    }

    const start = el.selectionStart ?? currentBody.length;
    const end = el.selectionEnd ?? currentBody.length;
    const nextBody = `${currentBody.slice(0, start)}${token}${currentBody.slice(end)}`;
    if (nextBody.length > REMINDER_BODY_MAX_LENGTH) {
      onNotify?.(`Mesaj en fazla ${REMINDER_BODY_MAX_LENGTH} karakter olabilir.`);
      return;
    }
    updateSelected({ body: nextBody });
    window.requestAnimationFrame(() => {
      el.focus();
      const cursor = start + token.length;
      el.setSelectionRange(cursor, cursor);
    });
  }

  function handleResetSingle() {
    if (!selectedTemplate) return;
    const match =
      sectorDefaults.find((d) => d.trigger === selectedTemplate.trigger) ??
      sectorDefaults[0];
    if (!match) return;
    updateSelected({
      title: match.title,
      timingHours: match.timingHours,
      enabled: match.enabled,
      body: match.body,
    });
    onNotify?.('Seçili şablon varsayılan metne sıfırlandı.');
  }

  function handleResetAll() {
    setDrafts(sectorDefaults);
    setSelectedId(sectorDefaults[0]?.id ?? '');
    setSaveError(null);
    onNotify?.(
      'Tüm şablonlar sektör varsayılanlarına döndürüldü. Kaydetmeyi unutmayın.'
    );
  }

  async function handleSaveAll() {
    if (!allValid || busy) return;
    setSaveError(null);
    try {
      await onSaveConfig({ ...config, reminderTemplates: drafts });
      onNotify?.('WhatsApp hatırlatma şablonları kaydedildi.');
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Şablonlar kaydedilirken bir hata oluştu.'
      );
    }
  }

  if (!selectedTemplate) return null;

  const selectedValidation = validationById[selectedTemplate.id] ?? { valid: true };
  const triggerMeta = TRIGGER_META[selectedTemplate.trigger];
  const clinicInitials =
    config.assistantInitials ||
    config.businessName.slice(0, 2).toLocaleUpperCase('tr-TR') ||
    'KL';

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-sm dark:shadow-black/30 px-4 sm:px-5 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-lg font-bold tracking-tight text-[#0F172A] dark:text-slate-50">
              WhatsApp Hatırlatma Şablonları
            </h1>
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
              {activeCount}/{drafts.length} aktif
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
            <strong className="font-semibold text-slate-800 dark:text-slate-200">
              {config.businessName}
            </strong>{' '}
            için randevu öncesi otomatik gönderilen hatırlatma ve dönüş mesajlarını
            düzenleyin.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          <button
            type="button"
            disabled={busy}
            onClick={handleResetAll}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Varsayılanlara Dön
          </button>

          <button
            type="button"
            disabled={busy || !isDirty || !allValid}
            onClick={() => void handleSaveAll()}
            className="px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save
              className="w-3.5 h-3.5 text-[#10B981] dark:text-slate-950"
              aria-hidden="true"
            />
            {busy ? 'Kaydediliyor...' : isDirty ? 'Şablonları Kaydet' : 'Kaydedildi'}
          </button>
        </div>
      </div>

      {saveError && (
        <AlertBanner
          message={saveError}
          tone="error"
          onDismiss={() => setSaveError(null)}
        />
      )}

      <div
        role="tablist"
        aria-label="Otomatik mesaj şablonları"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
      >
        {drafts.map((tpl) => {
          const Icon = getTriggerIcon(tpl.trigger);
          const isSelected = tpl.id === selectedTemplate.id;
          const meta = TRIGGER_META[tpl.trigger];
          const hasError = validationById[tpl.id]?.valid === false;

          return (
            <button
              key={tpl.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setSelectedId(tpl.id)}
              className={cn(
                'text-left p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-2.5',
                isSelected
                  ? 'bg-white dark:bg-[#0F172A] border-emerald-500 ring-2 ring-emerald-500/15 dark:ring-emerald-500/25 shadow-sm'
                  : 'bg-white/90 dark:bg-[#0F172A]/80 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className={cn(
                    'w-8 h-8 rounded-xl flex items-center justify-center shrink-0',
                    isSelected
                      ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  )}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <span
                  className={cn(
                    'text-[11px] font-semibold',
                    hasError
                      ? 'text-rose-600 dark:text-rose-400'
                      : tpl.enabled
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-400 dark:text-slate-500'
                  )}
                >
                  {hasError ? 'Kontrol Et' : tpl.enabled ? 'Aktif' : 'Duraklatıldı'}
                </span>
              </div>

              <div>
                <div className="text-[13px] font-semibold text-[#0F172A] dark:text-slate-100 leading-snug line-clamp-1">
                  {tpl.title}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {meta.supportsTiming
                    ? `${tpl.timingHours} saat önce`
                    : meta.shortLabel}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section
          aria-label="Şablon düzenleyici"
          className="lg:col-span-7 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-sm dark:shadow-black/30 p-4 sm:p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex-1 space-y-1.5">
              <label
                htmlFor="reminder-template-title"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Şablon Adı
              </label>
              <input
                id="reminder-template-title"
                type="text"
                maxLength={80}
                value={selectedTemplate.title}
                onChange={(e) => updateSelected({ title: e.target.value })}
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-900/90 focus:bg-white dark:focus:bg-slate-900 text-sm font-medium text-[#0F172A] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors"
                placeholder="Örn. 24 Saat Öncesi Hatırlatma"
              />
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3 sm:pb-1">
              <div className="text-left sm:text-right">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Otomatik Gönderim
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {selectedTemplate.enabled ? 'Açık' : 'Kapalı'}
                </div>
              </div>
              <Switch
                checked={selectedTemplate.enabled}
                ariaLabel={`${selectedTemplate.title} otomatik gönderim`}
                onChange={(next) => updateSelected({ enabled: next })}
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 rounded-xl px-4 py-3">
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Gönderim Zamanlaması ve Kullanım Yeri
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                {triggerMeta.scheduleSummary(selectedTemplate.timingHours)}
              </p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 pt-0.5 leading-snug">
                {TEMPLATE_USAGE_INFO[selectedTemplate.trigger].whereUsed}
              </p>
            </div>

            {triggerMeta.supportsTiming && (
              <div className="shrink-0">
                <label htmlFor="reminder-timing-select" className="sr-only">
                  Gönderim zamanı
                </label>
                <select
                  id="reminder-timing-select"
                  value={selectedTemplate.timingHours}
                  onChange={(e) =>
                    updateSelected({ timingHours: Number(e.target.value) })
                  }
                  className="w-full sm:w-auto h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  {REMINDER_TIMING_OPTIONS.map((opt) => (
                    <option key={opt.hours} value={opt.hours}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Dinamik Alan Ekle
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Tıklayarak imleç konumuna ekleyin
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {TEMPLATE_VARIABLES.map((v) => (
                <button
                  key={v.token}
                  type="button"
                  title={v.description}
                  onClick={() => handleInsertVariable(v.token)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:border-emerald-400 dark:hover:border-emerald-500/60 hover:bg-emerald-50/60 dark:hover:bg-emerald-500/15 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-emerald-900 dark:hover:text-emerald-300 inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Plus
                    className="w-3 h-3 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="reminder-template-body"
                className="text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                WhatsApp / SMS Mesaj Metni
              </label>
              <span
                className={cn(
                  'text-[11px] font-medium tabular-nums',
                  selectedTemplate.body.length > SMS_BODY_MAX_LENGTH &&
                    (selectedTemplate.trigger === 'reminder_24h' ||
                      selectedTemplate.trigger === 'reminder_2h')
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-slate-500 dark:text-slate-400'
                )}
              >
                {selectedTemplate.body.length} / {REMINDER_BODY_MAX_LENGTH} ·{' '}
                {previewSmsMetrics.segmentCount} SMS
              </span>
            </div>

            <textarea
              ref={textareaRef}
              id="reminder-template-body"
              rows={8}
              maxLength={REMINDER_BODY_MAX_LENGTH}
              value={selectedTemplate.body}
              onChange={(e) => updateSelected({ body: e.target.value })}
              className={cn(
                'w-full p-3.5 rounded-xl border text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-slate-50/50 dark:bg-slate-900/90 focus:bg-white dark:focus:bg-slate-900 transition-colors resize-y slim-scroll',
                selectedValidation.valid
                  ? 'border-slate-200 dark:border-slate-700/80 focus:border-emerald-500'
                  : 'border-rose-300 dark:border-rose-500/50 bg-rose-50/40 dark:bg-rose-500/10 focus:border-rose-500'
              )}
              placeholder="Danışanınıza gönderilecek hatırlatma mesajını yazın..."
            />

            {selectedValidation.valid &&
              selectedTemplate.body.length > SMS_BODY_MAX_LENGTH &&
              (selectedTemplate.trigger === 'reminder_24h' ||
                selectedTemplate.trigger === 'reminder_2h') && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                  Not: SMS kuyruğunda metinler en fazla {SMS_BODY_MAX_LENGTH} karaktere
                  sığdırılır; WhatsApp paylaşımında tamamı gönderilir.
                </p>
              )}

            {!selectedValidation.valid && selectedValidation.error && (
              <AlertBanner message={selectedValidation.error} tone="error" />
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <ShieldCheck
                className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <span>
                Gizlilik standardı gereği şablonlarda sağlık veya tanı sorusu yer
                almaz.
              </span>
            </div>

            <button
              type="button"
              onClick={handleResetSingle}
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-slate-50 inline-flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Bu Şablonu Sıfırla
            </button>
          </div>
        </section>

        <aside
          aria-label="Canlı WhatsApp önizlemesi"
          className="lg:col-span-5 lg:sticky lg:top-20 rounded-2xl overflow-hidden border border-slate-800 dark:border-slate-700/80 bg-[#0b141a] shadow-lg dark:shadow-black/50"
        >
          <div className="bg-[#202C33] px-4 py-3 flex items-center justify-between gap-3 border-b border-white/5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                {clinicInitials}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#E9EDEF] truncate">
                  {config.businessName}
                </div>
                <div className="text-[11px] text-[#8696A0] truncate">
                  İşletme Hesabı · Canlı Önizleme
                </div>
              </div>
            </div>

            <div
              role="group"
              aria-label="Önizleme görüşme türü"
              className="inline-flex items-center rounded-lg bg-[#111B21] p-0.5 border border-white/10 shrink-0"
            >
              {(['Online', 'Yüz Yüze'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPreviewMode(mode)}
                  className={cn(
                    'px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer',
                    previewMode === mode
                      ? 'bg-emerald-600 text-white'
                      : 'text-[#8696A0] hover:text-[#E9EDEF]'
                  )}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="wa-dark-canvas px-4 py-5 min-h-[320px] flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex justify-center">
                <span className="px-3 py-1 rounded-lg bg-[#182229] text-[11px] font-medium text-[#8696A0] shadow-xs">
                  {triggerMeta.supportsTiming
                    ? `Randevudan ${selectedTemplate.timingHours} saat önce`
                    : triggerMeta.shortLabel}
                </span>
              </div>

              {!selectedTemplate.enabled && (
                <div className="mx-auto max-w-[92%] px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-400/30 text-[11px] text-amber-200 text-center">
                  Bu şablon duraklatıldı. Tekrar göndermek için otomatik gönderimi
                  açın.
                </div>
              )}

              <div
                className={cn(
                  'max-w-[90%] rounded-xl rounded-tl-xs bg-[#202C33] px-3.5 py-2.5 text-[13px] leading-relaxed text-[#E9EDEF] shadow-sm transition-opacity',
                  !selectedTemplate.enabled && 'opacity-60'
                )}
              >
                <div className="whitespace-pre-wrap break-words">
                  {renderedPreview || 'Mesaj içeriği burada görünecek...'}
                </div>
                <div className="mt-1.5 flex items-center justify-end gap-1 text-[10px] text-[#8696A0] tabular-nums">
                  <span>10:00</span>
                </div>
              </div>

              <div className="flex justify-end">
                <div className="max-w-[78%] rounded-xl rounded-tr-xs bg-[#005C4B] px-3.5 py-2 text-[13px] text-[#E9EDEF] shadow-sm">
                  <span>Teşekkür ederim, görüşmek üzere.</span>
                  <span className="inline-flex items-center gap-0.5 ml-2 text-[10px] text-[#8696A0] align-bottom tabular-nums">
                    10:02
                    <CheckCheck
                      className="w-3.5 h-3.5 text-[#53BDEB]"
                      aria-hidden="true"
                    />
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-[#111B21] border-t border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="text-[11px] text-[#8696A0] truncate min-w-0">
              Örnek: {sampleServiceName} · 18:15
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {TEMPLATE_USAGE_INFO[selectedTemplate.trigger].actionTarget === 'sms' &&
                onOpenSmsQueue && (
                  <button
                    type="button"
                    onClick={onOpenSmsQueue}
                    className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-emerald-400 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {TEMPLATE_USAGE_INFO[selectedTemplate.trigger].actionLabel}
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
              {TEMPLATE_USAGE_INFO[selectedTemplate.trigger].actionTarget ===
                'simulator' &&
                onOpenSimulator && (
                  <button
                    type="button"
                    onClick={onOpenSimulator}
                    className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-emerald-400 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {TEMPLATE_USAGE_INFO[selectedTemplate.trigger].actionLabel}
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
              <a
                href={buildWhatsAppReminderUrl('', renderedPreview)}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                WhatsApp’ta Aç
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() =>
                  void copy('tpl-preview', renderedPreview, 'Önizleme metni')
                }
                className="px-2.5 py-1.5 rounded-lg bg-[#202C33] hover:bg-[#2a3942] text-[#E9EDEF] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                {copiedId === 'tpl-preview' ? (
                  <>
                    <Check
                      className="w-3.5 h-3.5 text-emerald-400"
                      aria-hidden="true"
                    />
                    Kopyalandı
                  </>
                ) : (
                  <>
                    <Copy
                      className="w-3.5 h-3.5 text-[#8696A0]"
                      aria-hidden="true"
                    />
                    Kopyala
                  </>
                )}
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
