import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Globe,
  MessageCircle,
  Phone,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BookingRecord,
  BusinessConfig,
  EntryIntentCode,
  SectorKey,
  ServiceItem,
  ServiceMode,
} from '@/domain/entities';
import {
  buildGreetingForConfig,
  formatWorkingDaysLabelTR,
  isLegacyPlaceholderWhatsAppPhone,
  normalizeWhatsAppPhone,
  parseMinutes,
  PRESET_ORDER,
  SECTOR_SHORT_LABELS,
  SECTOR_TEMPLATES,
  WEEKDAY_ORDER_TR,
  WEEKDAY_SHORT_TR,
} from '@/domain/services';
import { useCopyFeedback } from '@/presentation/hooks/useCopyFeedback';
import { cn } from '@/presentation/utils/formatters';
import { AlertBanner } from '../common/AlertBanner';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { Switch } from '../common/Switch';
import { saveDemoPublicPreview } from '../public/public-demo-preview';
import { CalendarSyncSettingsPanel } from './CalendarSyncSettingsPanel';

interface SetupWizardTabProps {
  config: BusinessConfig;
  savedProfiles: BusinessConfig[];
  bookings: BookingRecord[];
  createProfileSignal: number;
  isCloudAccount?: boolean;
  busy: boolean;
  onSaveConfig: (nextConfig: BusinessConfig) => Promise<void>;
  onSwitchSector?: (sector: SectorKey) => void;
  onMarkBookingsSynced: (bookingIds: string[]) => Promise<void>;
  onSelectSavedProfile: (profile: BusinessConfig) => Promise<void>;
  onDeleteSavedProfile: (profileId: string) => void;
  onTestIntentInSimulator: (
    intentCode: EntryIntentCode,
    activeConfig: BusinessConfig
  ) => Promise<void>;
  onQrDownloaded?: () => void;
  onNotify: (message: string) => void;
}

export default function SetupWizardTab({
  config,
  savedProfiles,
  bookings,
  createProfileSignal,
  isCloudAccount = false,
  busy,
  onSaveConfig,
  onSwitchSector,
  onMarkBookingsSynced,
  onSelectSavedProfile,
  onDeleteSavedProfile,
  onTestIntentInSimulator,
  onQrDownloaded,
  onNotify,
}: SetupWizardTabProps) {
  const cleanConfigForDraft = (src: BusinessConfig): BusinessConfig => {
    const cloned = structuredClone(src);
    const isPresetProfile =
      Boolean((src as { isPreset?: boolean }).isPreset) ||
      Boolean(src.id?.startsWith('preset-'));
    if (isPresetProfile && isLegacyPlaceholderWhatsAppPhone(cloned.whatsappPhone)) {
      cloned.whatsappPhone = '';
    }
    return cloned;
  };

  const [draft, setDraft] = useState<BusinessConfig>(() =>
    cleanConfigForDraft(config)
  );
  const [creatingNew, setCreatingNew] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [showWidgetCode, setShowWidgetCode] = useState(false);
  const [qrTarget, setQrTarget] = useState<'public' | 'whatsapp'>('public');
  const [deleteProfileTarget, setDeleteProfileTarget] =
    useState<BusinessConfig | null>(null);
  const qrContainerRef = useRef<HTMLDivElement | null>(null);
  const businessInputRef = useRef<HTMLInputElement | null>(null);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const focusTimerRef = useRef<number | null>(null);
  const { copiedId, copy } = useCopyFeedback(onNotify);

  useEffect(() => {
    setDraft(cleanConfigForDraft(config));
    setCreatingNew(false);
  }, [config]);

  useEffect(() => {
    return () => {
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (createProfileSignal > 0) {
      handleStartNewProfile(config.sector);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createProfileSignal]);

  const hasUnsavedChanges = useMemo(
    () =>
      creatingNew ||
      JSON.stringify(draft) !== JSON.stringify(cleanConfigForDraft(config)),
    [creatingNew, draft, config]
  );

  function handleStartNewProfile(baseSector: SectorKey = draft.sector) {
    setLocalError(null);
    const base = structuredClone(SECTOR_TEMPLATES[baseSector]);
    setCreatingNew(true);
    setDraft({
      ...base,
      id: `clinic-${Date.now()}`,
      businessName: '',
      practitionerName: '',
    });
    if (focusTimerRef.current !== null) {
      window.clearTimeout(focusTimerRef.current);
    }
    focusTimerRef.current = window.setTimeout(() => {
      businessInputRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      businessInputRef.current?.focus();
    }, 80);
  }

  function handleSelectTemplate(sector: SectorKey) {
    setLocalError(null);
    const base = structuredClone(SECTOR_TEMPLATES[sector]);
    if (creatingNew) {
      setDraft({
        ...base,
        id: draft.id || `clinic-${Date.now()}`,
        businessName: draft.businessName,
        practitionerName: draft.practitionerName,
        whatsappPhone: draft.whatsappPhone,
      });
      return;
    }

    const isPresetProfile =
      Boolean((config as { isPreset?: boolean }).isPreset) ||
      Boolean(config.id?.startsWith('preset-'));
    if (isPresetProfile && onSwitchSector) {
      if (config.sector !== sector) {
        onSwitchSector(sector);
      }
      return;
    }

    // Custom saved clinic: keep identity, phone, schedule, calendar & templates intact
    setDraft((prev) => ({
      ...prev,
      sector: base.sector,
      services: base.services,
      intakeQuestions: base.intakeQuestions,
    }));
    onNotify(
      `${SECTOR_SHORT_LABELS[sector]} hizmet şablonu yüklendi; işletme bilgileriniz korundu.`
    );
  }

  function updateService(index: number, patch: Partial<ServiceItem>) {
    setDraft((prev) => ({
      ...prev,
      services: prev.services.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    }));
  }

  function addService() {
    if (draft.services.length >= 8) return;
    setDraft((prev) => ({
      ...prev,
      services: [
        ...prev.services,
        {
          id: `srv-${Date.now()}`,
          name: 'Yeni Hizmet',
          durationMinutes: 30,
          mode: 'Online',
          intentTag: 'ONLINE_ON_GORUSME',
        },
      ],
    }));
  }

  function removeService(index: number) {
    if (draft.services.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      services: prev.services.filter((_, i) => i !== index),
    }));
  }

  function updateIntakeQuestion(index: number, prompt: string) {
    setDraft((prev) => ({
      ...prev,
      intakeQuestions: prev.intakeQuestions.map((q, i) =>
        i === index ? { ...q, prompt } : q
      ),
    }));
  }

  function addIntakeQuestion() {
    if (draft.intakeQuestions.length >= 2) return;
    setDraft((prev) => ({
      ...prev,
      intakeQuestions: [
        ...prev.intakeQuestions,
        {
          id: `q-${Date.now()}`,
          prompt: 'Hangi gün ve saat aralığı size daha uygun?',
        },
      ],
    }));
  }

  function removeIntakeQuestion(index: number) {
    setDraft((prev) => ({
      ...prev,
      intakeQuestions: prev.intakeQuestions.filter((_, i) => i !== index),
    }));
  }

  function handleAssistantNameChange(rawName: string) {
    const trimmed = rawName.trim();
    const roleSuffix = draft.assistantTitle?.includes('•')
      ? draft.assistantTitle.split('•').slice(1).join('•').trim()
      : 'Randevu Asistanı';
    const initials = trimmed
      ? trimmed
          .split(/\s+/)
          .map((w) => w[0])
          .join('')
          .slice(0, 2)
          .toLocaleUpperCase('tr-TR')
      : 'AS';
    const fallbackInitials =
      initials.length >= 2
        ? initials
        : trimmed.slice(0, 2).toLocaleUpperCase('tr-TR') || 'AS';

    setDraft((prev) => ({
      ...prev,
      assistantName: rawName,
      assistantTitle: trimmed ? `${trimmed} • ${roleSuffix}` : roleSuffix,
      assistantInitials: fallbackInitials,
    }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);

    const cleanedBusiness = draft.businessName.trim();
    const cleanedPractitioner = draft.practitionerName.trim();
    const cleanedAssistant = draft.assistantName?.trim() || 'Mira';
    const rawDigits = draft.whatsappPhone.replace(/\D/g, '');
    const normalizedPhone = rawDigits ? normalizeWhatsAppPhone(rawDigits, '') : '';

    if (cleanedBusiness.length < 2) {
      setLocalError('Lütfen en az 2 karakterlik bir klinik veya işletme adı girin.');
      businessInputRef.current?.focus();
      return;
    }
    if (rawDigits.length > 0 && !normalizedPhone) {
      setLocalError(
        'Lütfen geçerli bir WhatsApp telefon numarası girin (örn. 0532 000 00 00) veya boş bırakın.'
      );
      phoneInputRef.current?.focus();
      return;
    }
    if (parseMinutes(draft.workEnd, 18 * 60) <= parseMinutes(draft.workStart, 9 * 60)) {
      setLocalError('Kapanış saati açılış saatinden sonra olmalıdır.');
      return;
    }
    if (draft.lunchBreak?.enabled) {
      const lStart = parseMinutes(draft.lunchBreak.start || '12:30', 12 * 60 + 30);
      const lEnd = parseMinutes(draft.lunchBreak.end || '13:30', 13 * 60 + 30);
      const wStart = parseMinutes(draft.workStart, 9 * 60);
      const wEnd = parseMinutes(draft.workEnd, 18 * 60);
      if (lEnd <= lStart) {
        setLocalError('Öğle arası bitiş saati başlangıç saatinden sonra olmalıdır.');
        return;
      }
      if (lStart < wStart || lEnd > wEnd) {
        setLocalError(
          'Öğle arası kliniğin açılış ve kapanış saatleri içinde olmalıdır.'
        );
        return;
      }
    }
    if (draft.services.some((s) => s.name.trim().length < 2)) {
      setLocalError('Lütfen her hizmet için en az 2 karakterlik bir ad girin.');
      return;
    }
    if (draft.intakeQuestions.some((q) => q.prompt.trim().length < 5)) {
      setLocalError(
        'Ön görüşme soruları en az 5 karakter olmalıdır (boş soruları çöp ikonuyla silebilirsiniz).'
      );
      return;
    }

    try {
      const nextProfile: BusinessConfig = {
        ...draft,
        id: draft.id || `clinic-${Date.now()}`,
        businessName: cleanedBusiness,
        practitionerName: cleanedPractitioner,
        assistantName: cleanedAssistant,
        greetingMessage: buildGreetingForConfig({
          sector: draft.sector,
          businessName: cleanedBusiness,
          practitionerName: cleanedPractitioner,
          assistantName: cleanedAssistant,
        }),
        whatsappPhone: normalizedPhone,
      };
      await onSaveConfig(nextProfile);
      setCreatingNew(false);
      onNotify(
        creatingNew
          ? `${cleanedBusiness} kliniği kaydedildi ve etkinleştirildi.`
          : 'İşletme ayarları kaydedildi.'
      );
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Ayarlar kaydedilirken hata oluştu.'
      );
    }
  }

  function buildPreparedDraftForTest(): BusinessConfig {
    const cleanedBusiness =
      draft.businessName.trim() || SECTOR_TEMPLATES[draft.sector].businessName;
    const cleanedPractitioner = draft.practitionerName.trim();
    const cleanedAssistant = draft.assistantName?.trim() || 'Mira';
    const cleanedPhone = normalizeWhatsAppPhone(draft.whatsappPhone, '');

    return {
      ...draft,
      businessName: cleanedBusiness,
      practitionerName: cleanedPractitioner,
      assistantName: cleanedAssistant,
      whatsappPhone: cleanedPhone,
      greetingMessage: buildGreetingForConfig({
        sector: draft.sector,
        businessName: cleanedBusiness,
        practitionerName: cleanedPractitioner,
        assistantName: cleanedAssistant,
      }),
    };
  }

  function handleDownloadQrPng() {
    if (!livePublicCode && qrTarget === 'public') {
      saveDemoPublicPreview(draft, bookings, effectivePublicCode);
    }
    const qrCanvas = qrContainerRef.current?.querySelector('canvas');
    if (!qrCanvas) return;

    const card = document.createElement('canvas');
    const width = 560;
    const height = 700;
    card.width = width;
    card.height = height;
    const ctx = card.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 4;
    ctx.strokeRect(16, 16, width - 32, height - 32);

    ctx.fillStyle = '#0F172A';
    ctx.fillRect(16, 16, width - 32, 92);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 22px "Manrope", "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      (draft.businessName.trim() || 'Randevu Merkezi').slice(0, 34),
      width / 2,
      58,
      width - 64
    );
    ctx.fillStyle = '#6EE7B7';
    ctx.font = '500 14px "Inter", sans-serif';
    ctx.fillText(
      (
        draft.practitionerName.trim() ||
        draft.assistantTitle ||
        'Randevu Asistanı'
      ).slice(0, 42),
      width / 2,
      86,
      width - 64
    );

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 18px "Manrope", "Inter", sans-serif';
    ctx.fillText(
      qrTarget === 'public'
        ? '7/24 Hızlı Randevu & Bilgi'
        : 'WhatsApp ile Hızlı Randevu Alın',
      width / 2,
      152,
      width - 64
    );

    const qrSize = 320;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qrCanvas, (width - qrSize) / 2, 182, qrSize, qrSize);
    ctx.imageSmoothingEnabled = true;

    ctx.fillStyle = '#334155';
    ctx.font = '500 15px "Inter", sans-serif';
    ctx.fillText(
      qrTarget === 'public' ? '7/24 Çevrimiçi Randevu Asistanı' : `+${sanitizedPhone}`,
      width / 2,
      548,
      width - 64
    );
    ctx.fillStyle = '#64748B';
    ctx.font = '400 13px "Inter", sans-serif';
    ctx.fillText(
      qrTarget === 'public'
        ? 'Kameranızla okutup müsait saatleri görün ve anında randevu alın'
        : 'Kameranızla okutup tek mesajla uygun saatleri görün',
      width / 2,
      584,
      width - 64
    );

    const safeFileSlug = (draft.businessName.trim() || draft.sector)
      .toLocaleLowerCase('tr-TR')
      .replace(/[çğıöşü]/g, (ch) =>
        ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[ch] || ch
      )
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36);
    const filename = `${safeFileSlug || draft.sector}-masa-karti.png`;
    const triggerDownload = (href: string, revokeAfter: boolean) => {
      const a = document.createElement('a');
      a.href = href;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (revokeAfter) {
        window.setTimeout(() => URL.revokeObjectURL(href), 250);
      }
      onQrDownloaded?.();
      onNotify('Klinik masa kartı indirildi.');
    };

    if (typeof card.toBlob === 'function') {
      card.toBlob((blob) => {
        if (blob) {
          triggerDownload(URL.createObjectURL(blob), true);
        } else {
          triggerDownload(card.toDataURL('image/png'), false);
        }
      }, 'image/png');
    } else {
      triggerDownload(card.toDataURL('image/png'), false);
    }
  }

  const activeWorkingDays = useMemo(
    () =>
      Array.isArray(draft.workingDays) && draft.workingDays.length > 0
        ? draft.workingDays
        : [...WEEKDAY_ORDER_TR],
    [draft.workingDays]
  );

  function toggleWorkingDay(dayNum: number) {
    setDraft((prev) => {
      const current =
        Array.isArray(prev.workingDays) && prev.workingDays.length > 0
          ? prev.workingDays
          : [...WEEKDAY_ORDER_TR];
      if (current.includes(dayNum)) {
        if (current.length <= 1) return prev; // Keep at least 1 active working day
        return {
          ...prev,
          workingDays: current.filter((d) => d !== dayNum),
        };
      }
      return {
        ...prev,
        workingDays: [...current, dayNum],
      };
    });
  }

  function applyWorkingDaysPreset(days: number[]) {
    setDraft((prev) => ({
      ...prev,
      workingDays: days,
    }));
  }

  function toggleLunchBreak(enabled: boolean) {
    setDraft((prev) => ({
      ...prev,
      lunchBreak: {
        enabled,
        start: prev.lunchBreak?.start || '12:30',
        end: prev.lunchBreak?.end || '13:30',
      },
    }));
  }

  const sanitizedPhone = normalizeWhatsAppPhone(draft.whatsappPhone, '');
  const hasWhatsAppPhone = Boolean(sanitizedPhone);
  const clinicDisplayName = draft.businessName.trim() || 'Kliniğiniz';

  function focusWhatsAppPhoneInput() {
    phoneInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => phoneInputRef.current?.focus(), 180);
  }

  const qrDeepLink = hasWhatsAppPhone
    ? `https://wa.me/${sanitizedPhone}?text=${encodeURIComponent(
        `Merhaba ${clinicDisplayName}, klinik QR kodundan randevu planlamak istiyorum.`
      )}`
    : '';
  const onlineDeepLink = hasWhatsAppPhone
    ? `https://wa.me/${sanitizedPhone}?text=${encodeURIComponent(
        `Merhaba ${clinicDisplayName}, web sitenizden yazıyorum. Online ön görüşme için müsait saatleri öğrenebilir miyim?`
      )}`
    : '';
  const missedCallDeepLink = hasWhatsAppPhone
    ? `https://wa.me/${sanitizedPhone}?text=${encodeURIComponent(
        `Merhaba ${clinicDisplayName}, cevapsız çağrı SMS bağlantısından ulaşıyorum. Uygun randevu saatlerini görebilir miyim?`
      )}`
    : '';

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://session-helper.vercel.app';
  const livePublicCode =
    isCloudAccount && !creatingNew && config.publicCode ? config.publicCode : '';
  const effectivePublicCode =
    livePublicCode || `demo-${((creatingNew ? draft.id : config.id || draft.id) || 'klinik').replace(/[^a-z0-9-]/gi, '').toLowerCase()}`;
  const publicAssistantUrl = `${origin}/?randevu=${encodeURIComponent(effectivePublicCode)}`;
  const activeQrValue = qrTarget === 'public' ? publicAssistantUrl : qrDeepLink;

  const whatsappAwayText = `Merhaba! Şu an seanstayım veya mesai dışındayım. ${clinicDisplayName} hizmet bilgileri, müsait saatler ve anında randevu oluşturmak için 7/24 açık asistanımıza buradan ulaşabilirsiniz:\n${publicAssistantUrl}`;

  function handleOpenPublicPreview() {
    if (!livePublicCode) {
      saveDemoPublicPreview(draft, bookings, effectivePublicCode);
    }
    window.open(publicAssistantUrl, '_blank', 'noopener,noreferrer');
  }

  const safeAttrBusiness = clinicDisplayName
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const waAttr = hasWhatsAppPhone ? ` data-wa="${sanitizedPhone}"` : '';
  const isWidgetReady = Boolean(livePublicCode || hasWhatsAppPhone);
  const widgetSnippet = livePublicCode
    ? `<script src="${origin}/widget.js" data-business="${safeAttrBusiness}" data-url="${publicAssistantUrl}"${waAttr} async></script>`
    : `<script src="${origin}/widget.js" data-business="${safeAttrBusiness}"${waAttr} async></script>`;

  return (
    <div className="space-y-6">
      <CalendarSyncSettingsPanel
        config={config}
        bookings={bookings}
        busy={busy}
        onSaveConfig={onSaveConfig}
        onMarkBookingsSynced={onMarkBookingsSynced}
        onNotify={onNotify}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-900/[0.04] dark:shadow-black/40 p-4 sm:p-6 space-y-6"
        >
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="text-lg font-bold tracking-tight text-[#0F172A] dark:text-slate-50 font-display">
                  İşletme & Uzman Kurulumu
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Gerçek klinik, uzman ve hizmet bilgilerinizi ekleyip anında
                  kullanmaya başlayın.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleStartNewProfile(draft.sector)}
                className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-200/90 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Yeni Klinik Ekle
              </button>
            </div>

            {savedProfiles.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Eklediğiniz İşletmeler ({savedProfiles.length})
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {savedProfiles.map((prof) => {
                    const isActive =
                      !creatingNew && config.id && prof.id === config.id;
                    return (
                      <div
                        key={prof.id}
                        className={cn(
                          'inline-flex items-center rounded-full border text-xs font-medium transition-colors',
                          isActive
                            ? 'bg-emerald-600 dark:bg-emerald-500 text-white dark:text-slate-950 border-emerald-600 dark:border-emerald-500'
                            : 'bg-emerald-50/70 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => void onSelectSavedProfile(prof)}
                          className="pl-2.5 pr-1.5 py-1 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Building2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>{prof.businessName}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`${prof.businessName} profilini sil`}
                          onClick={() => prof.id && setDeleteProfileTarget(prof)}
                          className={cn(
                            'pr-2 pl-0.5 py-1 cursor-pointer transition-colors',
                            isActive
                              ? 'text-emerald-100 dark:text-slate-900 hover:text-white'
                              : 'text-emerald-700/70 dark:text-emerald-400/80 hover:text-rose-600'
                          )}
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {creatingNew ? 'Başlangıç şablonu seçin' : 'Sektör şablonları'}
              </p>
              <div
                role="group"
                aria-label="Sektör şablonları"
                className="inline-flex flex-wrap items-center gap-1.5"
              >
                {PRESET_ORDER.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleSelectTemplate(key)}
                    className={cn(
                      'px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap cursor-pointer',
                      draft.sector === key
                        ? 'bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                    )}
                  >
                    {SECTOR_SHORT_LABELS[key]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                {creatingNew
                  ? 'Yeni işletme ve uzman bilgileri'
                  : 'İşletme bilgileri ve saatler'}
              </h2>
              {creatingNew && (
                <div className="inline-flex items-center gap-2.5">
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    Yeni kayıt oluşturuluyor
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(structuredClone(config));
                      setCreatingNew(false);
                      setLocalError(null);
                    }}
                    className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 underline underline-offset-2 cursor-pointer"
                  >
                    Vazgeç
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
              <div className="sm:col-span-5">
                <label
                  htmlFor="wiz-business-name"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Klinik / İşletme adı
                </label>
                <input
                  ref={businessInputRef}
                  id="wiz-business-name"
                  type="text"
                  value={draft.businessName}
                  placeholder="Örn. Klinik veya İşletme Adı"
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, businessName: e.target.value }))
                  }
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 transition-colors"
                />
              </div>
              <div className="sm:col-span-4">
                <label
                  htmlFor="wiz-practitioner-name"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Uzman adı{' '}
                  <span className="text-slate-400 font-normal">(opsiyonel)</span>
                </label>
                <input
                  id="wiz-practitioner-name"
                  type="text"
                  value={draft.practitionerName}
                  placeholder="Gerçek uzman adını ekleyin"
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, practitionerName: e.target.value }))
                  }
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 transition-colors"
                />
              </div>
              <div className="sm:col-span-3">
                <label
                  htmlFor="wiz-assistant-name"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Asistan adı
                </label>
                <input
                  id="wiz-assistant-name"
                  type="text"
                  value={draft.assistantName || ''}
                  placeholder="Lumina"
                  onChange={(e) => handleAssistantNameChange(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 transition-colors"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="wiz-wa-phone"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  WhatsApp numarası{' '}
                  <span className="text-slate-400 font-normal">(opsiyonel)</span>
                </label>
                <input
                  ref={phoneInputRef}
                  id="wiz-wa-phone"
                  type="text"
                  inputMode="numeric"
                  placeholder="Örn. 0532 000 00 00"
                  value={draft.whatsappPhone}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      whatsappPhone: e.target.value.replace(/\D/g, ''),
                    }))
                  }
                  className="w-full h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
                />
              </div>
              <div>
                <label
                  htmlFor="wiz-work-start"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Açılış
                </label>
                <input
                  id="wiz-work-start"
                  type="time"
                  value={draft.workStart}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, workStart: e.target.value }))
                  }
                  className="w-full h-10 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
                />
              </div>
              <div>
                <label
                  htmlFor="wiz-work-end"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Kapanış
                </label>
                <input
                  id="wiz-work-end"
                  type="time"
                  value={draft.workEnd}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, workEnd: e.target.value }))
                  }
                  className="w-full h-10 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="max-w-[200px]">
              <label
                htmlFor="wiz-buffer"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Seans arası mola
              </label>
              <select
                id="wiz-buffer"
                value={draft.bufferMinutes}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    bufferMinutes: Number(e.target.value),
                  }))
                }
                className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
              >
                <option value={0}>Mola yok</option>
                <option value={10}>10 dakika</option>
                <option value={15}>15 dakika</option>
                <option value={20}>20 dakika</option>
                <option value={30}>30 dakika</option>
              </select>
            </div>

            {/* Weekly Working Days */}
            <div className="rounded-xl bg-slate-50/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="block text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                    Haftalık Çalışma Günleri
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {formatWorkingDaysLabelTR(activeWorkingDays)} · Kapalı günler 7/24
                    asistanda otomatik gizlenir
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { label: 'Hafta İçi', days: [1, 2, 3, 4, 5] },
                    { label: 'Pzt–Cmt', days: [1, 2, 3, 4, 5, 6] },
                    { label: '7 Gün', days: [1, 2, 3, 4, 5, 6, 0] },
                  ].map((preset) => {
                    const isPresetActive =
                      activeWorkingDays.length === preset.days.length &&
                      preset.days.every((d) => activeWorkingDays.includes(d));
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => applyWorkingDaysPreset(preset.days)}
                        className={cn(
                          'px-2 py-1 rounded-lg text-[10.5px] font-medium border transition-colors cursor-pointer whitespace-nowrap',
                          isPresetActive
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-400 dark:border-emerald-500/45 text-emerald-800 dark:text-emerald-300 font-semibold'
                            : 'bg-white dark:bg-slate-800 border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300'
                        )}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                role="group"
                aria-label="Haftalık çalışma günleri"
                className="grid grid-cols-4 sm:grid-cols-7 gap-1.5"
              >
                {WEEKDAY_ORDER_TR.map((dayNum) => {
                  const isOpen = activeWorkingDays.includes(dayNum);
                  return (
                    <button
                      key={dayNum}
                      type="button"
                      aria-pressed={isOpen}
                      onClick={() => toggleWorkingDay(dayNum)}
                      className={cn(
                        'h-9 rounded-xl text-xs font-semibold border transition-all active:scale-[0.97] cursor-pointer',
                        isOpen
                          ? 'bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950 border-[#0F172A] dark:border-emerald-500 shadow-xs'
                          : 'bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 border-slate-200/80 dark:border-slate-800 line-through hover:border-slate-300'
                      )}
                    >
                      {WEEKDAY_SHORT_TR[dayNum]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Daily Lunch / Midday Break */}
            <div className="rounded-xl bg-slate-50/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="block text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                    Öğle Arası / Gün İçi Mola
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Açık olduğunda bu saat aralığına randevu alınmaz.
                  </span>
                </div>
                <Switch
                  checked={Boolean(draft.lunchBreak?.enabled)}
                  onChange={toggleLunchBreak}
                  ariaLabel="Öğle arasını aç veya kapat"
                />
              </div>

              {draft.lunchBreak?.enabled && (
                <div className="grid grid-cols-2 gap-3 pt-1 animate-enter">
                  <div>
                    <label
                      htmlFor="wiz-lunch-start"
                      className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Mola Başlangıcı
                    </label>
                    <input
                      id="wiz-lunch-start"
                      type="time"
                      value={draft.lunchBreak.start || '12:30'}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          lunchBreak: {
                            enabled: true,
                            start: e.target.value,
                            end: p.lunchBreak?.end || '13:30',
                          },
                        }))
                      }
                      className="w-full h-9 px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="wiz-lunch-end"
                      className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Mola Bitişi
                    </label>
                    <input
                      id="wiz-lunch-end"
                      type="time"
                      value={draft.lunchBreak.end || '13:30'}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          lunchBreak: {
                            enabled: true,
                            start: p.lunchBreak?.start || '12:30',
                            end: e.target.value,
                          },
                        }))
                      }
                      className="w-full h-9 px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                Hizmetler
              </h2>
              <button
                type="button"
                onClick={addService}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Hizmet ekle
              </button>
            </div>

            <div className="space-y-2.5">
              {draft.services.map((srv, idx) => (
                <div
                  key={srv.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                >
                  <div className="sm:col-span-5">
                    <label htmlFor={`srv-name-${idx}`} className="sr-only">
                      Hizmet adı
                    </label>
                    <input
                      id={`srv-name-${idx}`}
                      type="text"
                      value={srv.name}
                      onChange={(e) => updateService(idx, { name: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:contents gap-2">
                    <div className="sm:col-span-3">
                      <label htmlFor={`srv-dur-${idx}`} className="sr-only">
                        Süre
                      </label>
                      <div className="relative">
                        <input
                          id={`srv-dur-${idx}`}
                          type="number"
                          min={10}
                          max={180}
                          step={5}
                          value={srv.durationMinutes}
                          onChange={(e) =>
                            updateService(idx, {
                              durationMinutes: Math.max(
                                10,
                                Number(e.target.value) || 20
                              ),
                            })
                          }
                          className="w-full h-9 pl-3 pr-8 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
                        />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                          dk
                        </span>
                      </div>
                    </div>
                    <div className="sm:col-span-3">
                      <label htmlFor={`srv-mode-${idx}`} className="sr-only">
                        Görüşme şekli
                      </label>
                      <select
                        id={`srv-mode-${idx}`}
                        value={srv.mode}
                        onChange={(e) =>
                          updateService(idx, {
                            mode: e.target.value as ServiceMode,
                          })
                        }
                        className="w-full h-9 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
                      >
                        <option value="Online">Online</option>
                        <option value="Yüz Yüze">Yüz Yüze</option>
                        <option value="Her İkisi">Her İkisi</option>
                      </select>
                    </div>
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      disabled={draft.services.length <= 1}
                      aria-label={`${srv.name} hizmetini sil`}
                      onClick={() => removeService(idx)}
                      className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                  Ön görüşme soruları (en fazla 2)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Gizlilik gereği yalnızca randevu düzenine dair sorular eklenebilir.
                </p>
              </div>
              {draft.intakeQuestions.length < 2 && (
                <button
                  type="button"
                  onClick={addIntakeQuestion}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Soru ekle
                </button>
              )}
            </div>

            <div className="space-y-2">
              {draft.intakeQuestions.map((q, idx) => (
                <div key={q.id} className="flex items-center gap-2">
                  <label htmlFor={`intake-q-${idx}`} className="sr-only">
                    Ön görüşme sorusu {idx + 1}
                  </label>
                  <input
                    id={`intake-q-${idx}`}
                    type="text"
                    value={q.prompt}
                    onChange={(e) => updateIntakeQuestion(idx, e.target.value)}
                    className="flex-1 h-9 px-3 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    aria-label={`Soru ${idx + 1} sil`}
                    onClick={() => removeIntakeQuestion(idx)}
                    className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {localError && <AlertBanner message={localError} tone="error" />}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="text-xs text-slate-400 dark:text-slate-500">
                {creatingNew
                  ? 'Yeni işletme kaydı hazır'
                  : hasUnsavedChanges
                    ? 'Kaydedilmemiş değişiklikler var'
                    : 'Ayarlar güncel'}
              </span>
              {hasUnsavedChanges && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft(structuredClone(config));
                    setCreatingNew(false);
                    setLocalError(null);
                  }}
                  className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 underline underline-offset-2 cursor-pointer"
                >
                  Geri Al
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={busy || (!creatingNew && !hasUnsavedChanges)}
              className="px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-emerald-600 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-xs"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              {busy
                ? 'Kaydediliyor...'
                : creatingNew
                  ? 'Kaydet ve Listeye Ekle'
                  : hasUnsavedChanges
                    ? 'Değişiklikleri Kaydet'
                    : 'Kaydedildi'}
            </button>
          </div>
        </form>

        <aside className="lg:col-span-5 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-900/[0.04] dark:shadow-black/40 p-4 sm:p-6 divide-y divide-slate-100 dark:divide-slate-800 space-y-6">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                Canlı WhatsApp Başlık Önizlemesi
              </h2>
              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                Anlık
              </span>
            </div>
            <div className="rounded-xl overflow-hidden border border-slate-200/80 dark:border-slate-700/80 shadow-xs">
              <div className="bg-gradient-to-r from-[#075E54] to-[#0A6A5E] text-white px-3.5 py-2.5 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-white/15 ring-1 ring-white/25 flex items-center justify-center text-[11px] font-bold shrink-0">
                  {draft.assistantInitials || 'LM'}
                </div>
                <div className="min-w-0">
                  <p className="text-[12.5px] font-semibold leading-tight truncate">
                    {draft.assistantTitle ||
                      `${draft.assistantName || 'Lumina'} • Randevu Asistanı`}
                  </p>
                  <p className="text-[10.5px] text-emerald-100/90 flex items-center gap-1 mt-0.5 truncate">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#25D366] shrink-0" />
                    <span className="truncate">
                      {draft.businessName.trim() || 'İşletme Adı'} • Çevrimiçi
                    </span>
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-5 space-y-3.5">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100 inline-flex items-center gap-1.5">
                  <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  7/24 Herkese Açık Danışan Asistan Linki
                </h2>
                <span
                  className={cn(
                    'px-1.5 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap',
                    livePublicCode
                      ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200/80 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                      : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200/80 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
                  )}
                >
                  {livePublicCode ? 'Gerçek · 7/24 Aktif' : 'Demo Önizleme'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Meta WhatsApp Business hesabı gerekmeden danışanlarınız bu
                linkten 7/24 bilgi alıp doğrudan gerçek randevu oluşturabilir.
              </p>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
              <p className="text-[11px] font-mono text-slate-700 dark:text-slate-300 break-all select-all">
                {publicAssistantUrl}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!livePublicCode) {
                      saveDemoPublicPreview(draft, bookings, effectivePublicCode);
                    }
                    void copy(
                      'public-link',
                      publicAssistantUrl,
                      '7/24 danışan asistan linki'
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedId === 'public-link' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedId === 'public-link' ? 'Kopyalandı' : 'Linki Kopyala'}
                </button>
                <button
                  type="button"
                  onClick={handleOpenPublicPreview}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  Yeni Sekmede Aç
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
              {(creatingNew || (isCloudAccount && hasUnsavedChanges)) && (
                <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed pt-0.5">
                  {creatingNew
                    ? 'Yeni kliniği kaydettiğinizde kalıcı 7/24 linkiniz otomatik oluşur; şimdilik önizleyebilirsiniz.'
                    : 'Kaydedilmemiş değişiklikleriniz var — yeni saat ve hizmetlerin 7/24 linke yansıması için soldan kaydedin.'}
                </p>
              )}
            </div>

            <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/25 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11.5px] font-semibold text-emerald-950 dark:text-emerald-200">
                  WhatsApp Business Hazır Karşılama / Dışarıda Mesajı
                </p>
                <button
                  type="button"
                  onClick={() =>
                    void copy(
                      'wa-away',
                      whatsappAwayText,
                      'WhatsApp Business karşılama mesajı'
                    )
                  }
                  className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedId === 'wa-away' ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  {copiedId === 'wa-away' ? 'Kopyalandı' : 'Mesajı Kopyala'}
                </button>
              </div>
              <p className="text-[11px] text-emerald-900/90 dark:text-emerald-100/85 whitespace-pre-line leading-relaxed bg-white/80 dark:bg-slate-950/60 rounded-lg p-2.5 border border-emerald-200/50 dark:border-emerald-500/20">
                {whatsappAwayText}
              </p>
              <p className="text-[10.5px] text-emerald-800/80 dark:text-emerald-300/80">
                Telefonunuzdaki ücretsiz WhatsApp Business uygulamasında{' '}
                <strong>İşletme Araçları → Dışarıda Mesajı</strong> alanına
                yapıştırmanız yeterlidir; ulaşamayan danışanlar 7/24 asistanınıza
                yönlenir.
              </p>
            </div>
          </div>

          <div className="pt-5 space-y-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                  Klinik Masa QR Kartı
                </h2>
                <span
                  title="İndirdiğiniz QR kartı telefon kamerasıyla okutulduğunda seçtiğiniz hedefi açar."
                  className="px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap"
                >
                  Gerçek · Kullanıma Hazır
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Bekleme alanına koyun; danışanlar okutup hemen müsait saatleri
                görsün ve randevu alsın.
              </p>

              <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto items-center gap-1 p-1 mt-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setQrTarget('public')}
                  className={cn(
                    'px-2.5 py-1.5 sm:py-1 rounded-lg text-[11px] font-semibold text-center leading-tight transition-colors cursor-pointer',
                    qrTarget === 'public'
                      ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                  )}
                >
                  7/24 Canlı Asistan (Önerilen)
                </button>
                <button
                  type="button"
                  onClick={() => setQrTarget('whatsapp')}
                  className={cn(
                    'px-2.5 py-1.5 sm:py-1 rounded-lg text-[11px] font-semibold text-center leading-tight transition-colors cursor-pointer',
                    qrTarget === 'whatsapp'
                      ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                  )}
                >
                  WhatsApp Sohbeti
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-5">
              <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden bg-white shrink-0 w-[156px] shadow-xs">
                <div className="bg-[#0F172A] px-2.5 py-1.5 text-center">
                  <p className="text-[10px] font-semibold text-white truncate">
                    {draft.businessName.trim() || 'Kliniğiniz'}
                  </p>
                </div>
                {qrTarget === 'whatsapp' && !hasWhatsAppPhone ? (
                  <div className="p-3 h-[144px] flex flex-col items-center justify-center text-center gap-1.5 bg-slate-50">
                    <div className="w-9 h-9 rounded-xl bg-slate-200/80 text-slate-500 flex items-center justify-center">
                      <Phone className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <p className="text-[10.5px] font-semibold text-slate-700 leading-tight">
                      Numara Bekleniyor
                    </p>
                    <p className="text-[9.5px] text-slate-500 leading-snug">
                      WhatsApp hattınızı girince QR otomatik oluşur
                    </p>
                  </div>
                ) : (
                  <div
                    ref={qrContainerRef}
                    className="p-2.5 flex justify-center bg-white"
                  >
                    <QRCodeCanvas
                      value={activeQrValue}
                      size={256}
                      style={{ width: 124, height: 124 }}
                      level="M"
                      fgColor="#0F172A"
                      bgColor="#FFFFFF"
                    />
                  </div>
                )}
                <div className="px-2 pb-1.5 text-center text-[9px] text-slate-400">
                  {qrTarget === 'public' ? '7/24 Hızlı Randevu' : 'WhatsApp ile Randevu'}
                </div>
              </div>

              <div className="space-y-2.5 text-center sm:text-left">
                <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-50">
                  {draft.businessName.trim() || 'İşletme Adı'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {qrTarget === 'public'
                    ? '7/24 Asistan Sayfası'
                    : hasWhatsAppPhone
                      ? `+${sanitizedPhone}`
                      : 'WhatsApp numarası henüz tanımlanmadı'}
                </p>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  {qrTarget === 'whatsapp' && !hasWhatsAppPhone ? (
                    <button
                      type="button"
                      onClick={focusWhatsAppPhoneInput}
                      className="px-3.5 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      WhatsApp Numarası Ekle
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={handleDownloadQrPng}
                        className="px-3.5 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        Masa Kartını İndir
                      </button>
                      {qrTarget === 'public' ? (
                        <button
                          type="button"
                          onClick={handleOpenPublicPreview}
                          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          Asistanı Aç
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </button>
                      ) : (
                        <a
                          href={qrDeepLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="QR kodunun açacağı gerçek WhatsApp bağlantısını yeni sekmede test edin"
                          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1 transition-colors"
                        >
                          WhatsApp’ta Aç
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onTestIntentInSimulator(
                        'KLINIK_QR_YUZ_YUZE',
                        buildPreparedDraftForTest()
                      )
                    }
                    className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-200/80 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-300 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Simülatörde Dene
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-5 space-y-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                  Hazır WhatsApp Bağlantıları
                </h2>
                <span
                  className={cn(
                    'px-1.5 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap',
                    hasWhatsAppPhone
                      ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200/80 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                      : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200/80 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
                  )}
                >
                  {hasWhatsAppPhone ? 'Gerçek Bağlantı' : 'Numara Bekleniyor'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {hasWhatsAppPhone
                  ? 'Web sitenizde, Instagram profilinizde veya SMS mesajlarında paylaşın.'
                  : 'Soldan WhatsApp numaranızı eklediğinizde tüm bağlantılar kliniğinize özel üretilir.'}
              </p>
            </div>

            <div className="space-y-2">
              {[
                {
                  id: 'dl-online',
                  title: 'Web Sitesi Online Ön Görüşme',
                  intent: 'ONLINE_ON_GORUSME' as EntryIntentCode,
                  url: onlineDeepLink,
                },
                {
                  id: 'dl-sms',
                  title: 'Cevapsız Çağrı Geri Dönüş SMS',
                  intent: 'CEVAPSIZ_CAGRI_DONUS' as EntryIntentCode,
                  url: missedCallDeepLink,
                },
                {
                  id: 'dl-qr',
                  title: 'Klinik QR Takip Bağlantısı',
                  intent: 'KLINIK_QR_YUZ_YUZE' as EntryIntentCode,
                  url: qrDeepLink,
                },
              ].map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-1.5 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/60 dark:border-slate-800"
                >
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate min-w-0">
                    {item.title}
                  </span>
                  <div className="flex items-center gap-3 shrink-0">
                    {hasWhatsAppPhone ? (
                      <button
                        type="button"
                        onClick={() => void copy(item.id, item.url, item.title)}
                        className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedId === item.id ? 'Kopyalandı' : 'Kopyala'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={focusWhatsAppPhoneInput}
                        className="text-xs text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        Numara Ekle
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onTestIntentInSimulator(
                          item.intent,
                          buildPreparedDraftForTest()
                        )
                      }
                      className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 cursor-pointer disabled:opacity-50"
                    >
                      Dene
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-5 space-y-3">
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                    Web Sitesi Butonu
                  </h2>
                  <span
                    className={cn(
                      'px-1.5 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap',
                      isWidgetReady
                        ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200/80 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                        : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200/80 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
                    )}
                  >
                    {isWidgetReady
                      ? 'Gerçek · Kullanıma Hazır'
                      : 'Numara veya Hesap Gerekli'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isWidgetReady
                    ? livePublicCode
                      ? 'Sitenizin sağ alt köşesine ekleyin; tıklayanlar 7/24 asistanınıza açılır.'
                      : 'Sitenizin sağ alt köşesine ekleyin; tıklayanlar WhatsApp hattınıza yönlenir.'
                    : 'Ücretsiz hesapla 7/24 asistana, ya da soldan WhatsApp numaranızı ekleyerek doğrudan hattınıza bağlayın.'}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void onTestIntentInSimulator(
                    'ONLINE_ON_GORUSME',
                    buildPreparedDraftForTest()
                  )
                }
                className="px-3 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border dark:border-slate-700 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <MessageCircle
                  className="w-3.5 h-3.5 text-[#10B981]"
                  aria-hidden="true"
                />
                Önizle
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowWidgetCode((v) => !v)}
                aria-expanded={showWidgetCode}
                className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
              >
                {showWidgetCode
                  ? 'Geliştirici kodunu gizle'
                  : 'Geliştirici kodunu göster'}
                {showWidgetCode ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  void copy(
                    'widget-code',
                    widgetSnippet,
                    'Web sitesi widget kodu'
                  )
                }
                className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedId === 'widget-code' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedId === 'widget-code' ? 'Kopyalandı' : 'Web Ekibine Kopyala'}
              </button>
            </div>

            {showWidgetCode && (
              <pre className="p-3 rounded-xl bg-[#0F172A] dark:bg-slate-950 dark:border dark:border-slate-800 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed animate-enter">
                <code>{widgetSnippet}</code>
              </pre>
            )}
          </div>
        </aside>
      </div>
      <ConfirmDialog
        open={Boolean(deleteProfileTarget)}
        title="İşletme profili silinsin mi?"
        description={
          deleteProfileTarget
            ? `"${deleteProfileTarget.businessName}" profili ve özel ayarları listeden kaldırılacaktır.`
            : ''
        }
        confirmLabel="Profili Sil"
        tone="danger"
        busy={busy}
        onCancel={() => setDeleteProfileTarget(null)}
        onConfirm={() => {
          const targetId = deleteProfileTarget?.id;
          setDeleteProfileTarget(null);
          if (targetId) onDeleteSavedProfile(targetId);
        }}
      />
    </div>
  );
}
