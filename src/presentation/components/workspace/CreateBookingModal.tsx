import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarPlus, Clock, Mail, Phone, User as UserIcon, X } from 'lucide-react';
import type { BookingRecord, BusinessConfig } from '@/domain/entities';
import {
  detectSensitiveMedicalContent,
  getAvailableSlots,
  getTomorrowDateISO,
  isClinicOpenOnDate,
  toLocalDateISO,
} from '@/domain/services';
import { cn } from '@/presentation/utils/formatters';
import { AlertBanner } from '../common/AlertBanner';

interface CreateBookingModalProps {
  open: boolean;
  config: BusinessConfig;
  bookings: BookingRecord[];
  busy: boolean;
  onCreate: (input: {
    clientName: string;
    clientPhone?: string;
    clientEmail?: string;
    serviceId: string;
    mode: 'Online' | 'Yüz Yüze';
    date: string;
    startTime: string;
    note?: string;
  }) => Promise<BookingRecord | undefined>;
  onClose: () => void;
}

export function CreateBookingModal({
  open,
  config,
  bookings,
  busy,
  onCreate,
  onClose,
}: CreateBookingModalProps) {
  const defaultService = config.services[0];
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [serviceId, setServiceId] = useState(defaultService?.id ?? '');
  const [mode, setMode] = useState<'Online' | 'Yüz Yüze'>(
    defaultService?.mode === 'Yüz Yüze' ? 'Yüz Yüze' : 'Online'
  );
  const [date, setDate] = useState(() => getTomorrowDateISO());
  const [startTime, setStartTime] = useState('');
  const [note, setNote] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const selectedService = useMemo(
    () => config.services.find((s) => s.id === serviceId) ?? config.services[0],
    [config.services, serviceId]
  );

  const availableSlots = useMemo(() => {
    if (!selectedService || !date) return [];
    return getAvailableSlots({
      config,
      date,
      durationMinutes: selectedService.durationMinutes,
      existingBookings: bookings,
    });
  }, [config, date, selectedService, bookings]);

  useEffect(() => {
    if (!open) return;
    setClientName('');
    setClientPhone('');
    setClientEmail('');
    setNote('');
    setErrorText(null);
    const firstSrv = config.services[0];
    if (firstSrv) {
      setServiceId(firstSrv.id);
      setMode(firstSrv.mode === 'Yüz Yüze' ? 'Yüz Yüze' : 'Online');
    }
    setDate(getTomorrowDateISO());
    const timer = window.setTimeout(() => nameInputRef.current?.focus(), 60);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, config, busy, onClose]);

  useEffect(() => {
    if (availableSlots.length === 0) {
      setStartTime('');
    } else if (!availableSlots.some((s) => s.startTime === startTime)) {
      setStartTime(availableSlots[0].startTime);
    }
  }, [availableSlots, startTime]);

  if (!open || !selectedService) return null;

  const allowedModes: Array<'Online' | 'Yüz Yüze'> =
    selectedService.mode === 'Her İkisi'
      ? ['Online', 'Yüz Yüze']
      : [selectedService.mode];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorText(null);

    if (clientName.trim().length < 2) {
      setErrorText('Lütfen danışan adını ve soyadını girin.');
      nameInputRef.current?.focus();
      return;
    }
    if (!startTime) {
      setErrorText('Seçili tarihte müsait saat bulunmuyor. Lütfen başka bir gün seçin.');
      return;
    }
    if (note.trim() && detectSensitiveMedicalContent(note.trim()).detected) {
      setErrorText(
        'KVKK gereği randevu notuna tanı, ilaç veya tıbbi detay yazılamaz.'
      );
      return;
    }

    try {
      const created = await onCreate({
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim() || undefined,
        clientEmail: clientEmail.trim() || undefined,
        serviceId: selectedService.id,
        mode: allowedModes.includes(mode) ? mode : allowedModes[0],
        date,
        startTime,
        note: note.trim() || undefined,
      });
      if (created) {
        onClose();
      }
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : 'Randevu oluşturulamadı.'
      );
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 dark:bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="presentation"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-booking-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto slim-scroll bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-6 space-y-4 animate-enter"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CalendarPlus className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h3
                id="create-booking-title"
                className="text-base font-bold text-[#0F172A] dark:text-slate-50 font-display"
              >
                Yeni Randevu Ekle
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {config.businessName} · Çakışmasız gerçek takvim kaydı
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            aria-label="Kapat"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="manual-client-name"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Danışan Adı Soyadı
              </label>
              <div className="relative">
                <UserIcon
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={nameInputRef}
                  id="manual-client-name"
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Örn. Deniz Yılmaz"
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/80 text-sm sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="manual-client-phone"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Telefon{' '}
                <span className="text-slate-400 font-normal">
                  (SMS/WhatsApp için)
                </span>
              </label>
              <div className="relative">
                <Phone
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="manual-client-phone"
                  type="tel"
                  inputMode="tel"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="0532 123 45 67"
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/80 text-sm sm:text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="manual-client-email"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Danışan E-posta{' '}
              <span className="text-slate-400 font-normal">
                (opsiyonel — 24 saat öncesi otomatik e-posta hatırlatması için)
              </span>
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="manual-client-email"
                type="email"
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                placeholder="danisan@ornek.com"
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/80 text-sm sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="manual-service"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Hizmet
              </label>
              <select
                id="manual-service"
                value={selectedService.id}
                onChange={(e) => {
                  const nextSrv = config.services.find(
                    (s) => s.id === e.target.value
                  );
                  setServiceId(e.target.value);
                  if (nextSrv && nextSrv.mode !== 'Her İkisi') {
                    setMode(nextSrv.mode);
                  }
                }}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/80 text-sm sm:text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500 cursor-pointer"
              >
                {config.services.map((srv) => (
                  <option key={srv.id} value={srv.id}>
                    {srv.name} ({srv.durationMinutes} dk)
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="manual-date"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Tarih
              </label>
              <input
                id="manual-date"
                type="date"
                min={toLocalDateISO(new Date())}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/80 text-sm sm:text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {allowedModes.length > 1 && (
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Görüşme Türü
              </span>
              <div className="grid grid-cols-2 gap-2">
                {allowedModes.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={cn(
                      'h-9 rounded-xl border text-xs font-semibold transition-colors cursor-pointer',
                      mode === m
                        ? 'bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950 border-[#0F172A] dark:border-emerald-500'
                        : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                Müsait Saatler ({availableSlots.length})
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {config.workStart}–{config.workEnd} · {selectedService.durationMinutes} dk
              </span>
            </div>

            {availableSlots.length === 0 ? (
              <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/30 rounded-xl px-3 py-2.5">
                {!isClinicOpenOnDate(config, date)
                  ? 'Seçili gün kliniğinizin kapalı günü olarak ayarlı. Lütfen açık bir gün seçin.'
                  : 'Bu tarihte tüm saatler dolu. Lütfen başka bir tarih seçin.'}
              </p>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
                {availableSlots.map((slot) => {
                  const active = startTime === slot.startTime;
                  return (
                    <button
                      key={slot.startTime}
                      type="button"
                      onClick={() => setStartTime(slot.startTime)}
                      className={cn(
                        'py-2 px-2 rounded-lg border text-xs font-semibold tabular-nums transition-colors cursor-pointer',
                        active
                          ? 'bg-emerald-600 dark:bg-emerald-500 text-white dark:text-slate-950 border-emerald-600 dark:border-emerald-500'
                          : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                      )}
                    >
                      {slot.startTime}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="manual-note"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              İdari Not{' '}
              <span className="text-slate-400 font-normal">
                (opsiyonel — sağlık detayı yazmayın)
              </span>
            </label>
            <input
              id="manual-note"
              type="text"
              maxLength={120}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Örn. İlk görüşme, hatırlatma tercih ediyor"
              className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/80 text-sm sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
            />
          </div>

          {errorText && <AlertBanner message={errorText} tone="error" />}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={busy || availableSlots.length === 0}
              className="h-9 px-4 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
              {busy ? 'Kaydediliyor...' : 'Randevuyu Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
