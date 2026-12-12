import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  Check,
  CheckCheck,
  Clock,
  Copy,
  ExternalLink,
  HeartPulse,
  Mic,
  Send,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type {
  BookingRecord,
  BusinessConfig,
  ChatSession,
  EntryIntentCode,
  VoiceNoteMeta,
  VoiceNoteSample,
} from '@/domain/entities';
import { VOICE_NOTE_SAMPLES_BY_SECTOR } from '@/domain/services';
import { downloadBookingIcsFile } from '@/infrastructure/browser/file-download';
import { useCopyFeedback } from '@/presentation/hooks/useCopyFeedback';
import { cn, formatDateTR, formatTimeTR } from '@/presentation/utils/formatters';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { LiveCalendarPipeline } from './LiveCalendarPipeline';

interface ClientSimulatorTabProps {
  config: BusinessConfig;
  session: ChatSession;
  bookings: BookingRecord[];
  busy: boolean;
  onSendMessage: (text: string, voiceNote?: VoiceNoteMeta) => Promise<void>;
  onTriggerEntry: (intentCode: EntryIntentCode) => Promise<void>;
  onPurgeSession: () => Promise<void>;
  onToggleTakeover: (sessionId: string, enabled: boolean) => Promise<void>;
  onSendPractitionerReply: (sessionId: string, text: string) => Promise<void>;
  onNotify: (message: string) => void;
}

const SCENARIO_PILLS: ReadonlyArray<{
  intentCode: EntryIntentCode;
  label: string;
}> = [
  { intentCode: 'ONLINE_ON_GORUSME', label: 'Web Butonu' },
  { intentCode: 'CEVAPSIZ_CAGRI_DONUS', label: 'Cevapsız Çağrı' },
  { intentCode: 'KLINIK_QR_YUZ_YUZE', label: 'Klinik QR' },
];

function extractSuggestedSlots(text: string): string[] {
  const matches = text.match(/\b([01]?\d|2[0-3]):[0-5]\d\b/g);
  if (!matches) return [];
  return Array.from(new Set(matches)).slice(0, 3);
}

function renderFormattedMessage(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export default function ClientSimulatorTab({
  config,
  session,
  bookings,
  busy,
  onSendMessage,
  onTriggerEntry,
  onPurgeSession,
  onToggleTakeover,
  onSendPractitionerReply,
  onNotify,
}: ClientSimulatorTabProps) {
  const [draft, setDraft] = useState('');
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const [pendingSlotHint, setPendingSlotHint] = useState<string | null>(null);
  const [queuedSlot, setQueuedSlot] = useState<{
    date: string;
    startTime: string;
  } | null>(null);
  const [confirmPurgeOpen, setConfirmPurgeOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { copiedId, copy } = useCopyFeedback(onNotify);

  const voiceSamples = VOICE_NOTE_SAMPLES_BY_SECTOR[config.sector];

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [session.messages.length, busy]);

  useEffect(() => {
    if (session.consentStatus === 'CONSENT_GRANTED') {
      setPendingSlotHint(null);
    }
  }, [session.consentStatus]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && voiceMenuOpen) setVoiceMenuOpen(false);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [voiceMenuOpen]);

  const suggestedSlots = useMemo(() => {
    if (
      busy ||
      session.humanTakeover ||
      session.consentStatus !== 'CONSENT_GRANTED'
    ) {
      return [];
    }
    const lastMsg = session.messages[session.messages.length - 1];
    if (lastMsg?.sender === 'ai' && !lastMsg.bookingCard) {
      return extractSuggestedSlots(lastMsg.text);
    }
    return [];
  }, [busy, session]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    await onSendMessage(text);
  }

  async function handleVoiceSend(sample: VoiceNoteSample) {
    setVoiceMenuOpen(false);
    await onSendMessage(sample.transcript, {
      durationSeconds: sample.durationSeconds,
      transcript: sample.transcript,
    });
  }

  function handleSelectOpenSlot(date: string, startTime: string) {
    const formattedDate = formatDateTR(date);
    if (session.consentStatus === 'PENDING_CONSENT') {
      setDraft('Onaylıyorum');
      setQueuedSlot({ date, startTime });
      setPendingSlotHint(
        `${formattedDate} ${startTime} seçildi — devam için sohbetten onay verin`
      );
      inputRef.current?.focus();
      onNotify(`${formattedDate} ${startTime} için önce onay vererek devam edin.`);
      return;
    }
    setQueuedSlot(null);
    const name = session.localClientName || 'Zeynep Demir';
    void onSendMessage(
      `${date} saat ${startTime} için randevu oluşturabilir misiniz? Adım ${name}.`
    );
  }

  const fallbackInitials = config.businessName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  const avatarInitials = config.assistantInitials || fallbackInitials;
  const headerTitle = config.assistantTitle || config.businessName;
  const assistantShortName = config.assistantName || 'Asistan';
  const practitionerLabel = config.practitionerName.trim() || 'Uzman';

  return (
    <div className="flex flex-col lg:flex-row items-stretch gap-5 lg:gap-7">
      {/* LEFT COLUMN: Scenario Pills + Responsive WhatsApp Simulator */}
      <div className="w-full lg:w-[42%] flex flex-col items-center shrink-0">
        <div className="w-full max-w-[396px] flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1.5 px-0.5">
          <div className="inline-flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-semibold text-[#0F172A] dark:text-slate-100 truncate">
              WhatsApp Sohbet Simülatörü
            </span>
            <span
              title="Gerçek WhatsApp hattınıza mesaj göndermez; danışan akışını uygulama içinde test etmenizi sağlar."
              className="px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-500/30 text-[10px] font-semibold text-amber-800 dark:text-amber-300 whitespace-nowrap shrink-0"
            >
              Simülasyon
            </span>
          </div>
          <span className="text-[10px] text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
            Takvime gerçek işlenir
          </span>
        </div>

        <div
          role="group"
          aria-label="Hızlı senaryo seçimi"
          className="w-full max-w-[396px] grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/90 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 shadow-2xs mb-2.5"
        >
          {SCENARIO_PILLS.map((pill) => {
            const active = session.activeIntent === pill.intentCode;
            return (
              <button
                key={pill.intentCode}
                type="button"
                disabled={busy}
                onClick={() => void onTriggerEntry(pill.intentCode)}
                className={cn(
                  'px-2 py-1.5 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap truncate cursor-pointer disabled:opacity-50',
                  active
                    ? 'bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                )}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        {/* Responsive Device Frame: slim card on <sm mobile screens, Titanium bezel on sm+ */}
        <div className="relative w-full max-w-[396px]">
          <div
            aria-hidden="true"
            className="hidden sm:block absolute -left-[3px] top-24 w-[3px] h-7 rounded-l bg-slate-700"
          />
          <div
            aria-hidden="true"
            className="hidden sm:block absolute -left-[3px] top-36 w-[3px] h-11 rounded-l bg-slate-700"
          />
          <div
            aria-hidden="true"
            className="hidden sm:block absolute -right-[3px] top-32 w-[3px] h-14 rounded-r bg-slate-700"
          />

          <section
            aria-label="WhatsApp Simülatörü"
            className="rounded-2xl sm:rounded-[44px] sm:bg-gradient-to-b sm:from-slate-800 sm:via-[#0F172A] sm:to-slate-900 sm:p-[9px] shadow-xl sm:shadow-[0_24px_60px_-15px_rgba(15,23,42,0.3)] dark:sm:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.65)] ring-1 ring-slate-200 dark:ring-slate-700/80"
          >
            <div className="rounded-2xl sm:rounded-[35px] overflow-hidden bg-white dark:bg-[#0B141A] flex flex-col h-[min(520px,72dvh)] sm:h-[550px] lg:h-[572px] ring-1 ring-white/10">
              {/* iOS Status Bar (visible sm+) */}
              <div className="hidden sm:flex bg-[#075E54] text-white px-5 pt-2.5 pb-1.5 items-center justify-between text-[11px] font-semibold select-none shrink-0">
                <span className="tabular-nums tracking-tight w-12">09:41</span>
                <div
                  aria-hidden="true"
                  className="w-[88px] h-[22px] rounded-full bg-[#090D16] flex items-center justify-end pr-2 shadow-inner"
                >
                  <span className="w-2 h-2 rounded-full bg-slate-800 ring-1 ring-teal-900/60" />
                </div>
                <div
                  className="flex items-center justify-end gap-1.5 w-12"
                  aria-hidden="true"
                >
                  <svg className="w-3.5 h-2.5 fill-current" viewBox="0 0 16 12">
                    <rect x="0" y="7" width="3" height="5" rx="0.8" />
                    <rect x="4.5" y="5" width="3" height="7" rx="0.8" />
                    <rect x="9" y="2.5" width="3" height="9.5" rx="0.8" />
                    <rect x="13.5" y="0" width="2.5" height="12" rx="0.8" opacity="0.4" />
                  </svg>
                  <div className="w-4 h-2.5 rounded-[3px] border border-white/75 p-[1.5px] flex items-center">
                    <div className="w-full h-full rounded-[1px] bg-white" />
                  </div>
                </div>
              </div>

              {/* WhatsApp Contact Header */}
              <div className="bg-gradient-to-b from-[#075E54] to-[#0A6A5E] text-white px-4 py-2.5 sm:pb-3 sm:pt-1 flex items-center justify-between gap-2.5 shrink-0 shadow-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative shrink-0">
                    <div
                      aria-hidden="true"
                      className="w-9 h-9 rounded-full bg-gradient-to-br from-emerald-400/30 to-teal-300/15 border border-white/25 flex items-center justify-center text-xs font-display font-bold text-white"
                    >
                      {avatarInitials}
                    </div>
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#10B981] ring-2 ring-[#09665B]"
                    />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[13px] font-semibold leading-tight truncate">
                      {headerTitle}
                    </h2>
                    <p className="text-[11px] text-emerald-100/90 flex items-center gap-1.5 truncate mt-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" />
                      <span className="truncate">
                        {busy
                          ? `${assistantShortName} yazıyor...`
                          : session.humanTakeover
                            ? `${practitionerLabel} • Canlı`
                            : `${config.businessName} • Çevrimiçi`}
                      </span>
                    </p>
                  </div>
                </div>
              </div>

              {session.humanTakeover && (
                <div className="px-3.5 py-1.5 bg-amber-50 dark:bg-amber-950/70 border-b border-amber-200/80 dark:border-amber-500/30 text-[11px] text-amber-900 dark:text-amber-200 text-center shrink-0">
                  {practitionerLabel} sohbeti devraldı · {assistantShortName}{' '}
                  duraklatıldı
                </div>
              )}

              {/* Messages Stream */}
              <div
                ref={scrollRef}
                className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-2.5 wa-chat-surface"
              >
                {session.messages.map((msg) => {
                  if (msg.sender === 'system') {
                    return (
                      <div key={msg.id} className="flex justify-center animate-enter">
                        <div className="max-w-[90%] px-3 py-1.5 rounded-lg bg-white/95 dark:bg-[#182229] border border-slate-200/80 dark:border-white/10 text-[11px] text-slate-600 dark:text-[#AEBAC1] text-center leading-relaxed shadow-2xs">
                          {msg.text}
                        </div>
                      </div>
                    );
                  }

                  const isClient = msg.sender === 'client';
                  const isPractitioner = msg.sender === 'practitioner';

                  return (
                    <div
                      key={msg.id}
                      className={cn(
                        'flex flex-col animate-enter',
                        isClient ? 'items-end' : 'items-start'
                      )}
                    >
                      <div
                        className={cn(
                          'max-w-[86%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed shadow-[0_1px_1.5px_rgba(15,23,42,0.06)] dark:shadow-black/25 break-words',
                          isClient
                            ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-slate-900 dark:text-[#E9EDEF] rounded-tr-xs'
                            : isPractitioner
                              ? 'bg-emerald-50 dark:bg-[#112420] border border-emerald-200 dark:border-emerald-500/35 text-slate-900 dark:text-[#E9EDEF] rounded-tl-xs'
                              : 'bg-white dark:bg-[#202C33] text-slate-800 dark:text-[#E9EDEF] rounded-tl-xs'
                        )}
                      >
                        {isPractitioner && (
                          <div className="mb-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                            {practitionerLabel}
                          </div>
                        )}

                        {msg.voiceNote && (
                          <div className="mb-1.5 pb-1.5 border-b border-emerald-900/10 dark:border-white/10 flex items-center gap-2">
                            <Mic
                              className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0"
                              aria-hidden="true"
                            />
                            <div
                              className="flex items-center gap-0.5 h-3"
                              aria-hidden="true"
                            >
                              {[4, 10, 7, 12, 5, 11, 8, 10, 6, 9].map((h, i) => (
                                <span
                                  key={i}
                                  className="w-[3px] bg-emerald-700/70 dark:bg-emerald-300/80 rounded-full"
                                  style={{ height: `${h}px` }}
                                />
                              ))}
                            </div>
                            <span className="text-[10px] text-emerald-900/80 dark:text-emerald-200/80 tabular-nums">
                              0:{String(msg.voiceNote.durationSeconds).padStart(2, '0')}
                            </span>
                          </div>
                        )}

                        <p className="whitespace-pre-line">
                          {renderFormattedMessage(msg.text)}
                        </p>

                        {msg.bookingCard && (
                          <div className="mt-2.5 pt-2.5 border-t border-slate-200/80 dark:border-white/10 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-semibold text-slate-900 dark:text-white truncate">
                                {msg.bookingCard.serviceName}
                              </span>
                              <span className="text-emerald-700 dark:text-emerald-400 font-semibold shrink-0 whitespace-nowrap">
                                Onaylı
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-[#AEBAC1] tabular-nums">
                              {formatDateTR(msg.bookingCard.date)} ·{' '}
                              {msg.bookingCard.startTime}–{msg.bookingCard.endTime} ·{' '}
                              {msg.bookingCard.mode}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  downloadBookingIcsFile(
                                    msg.bookingCard!,
                                    config.businessName,
                                    config.calendarSync
                                  );
                                  onNotify('Takvim daveti indirildi.');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-slate-900 dark:bg-slate-800 text-white rounded-md hover:bg-slate-800 dark:hover:bg-slate-700 dark:border dark:border-white/10 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <CalendarPlus className="w-3 h-3" aria-hidden="true" />
                                Takvime Ekle
                              </button>
                              {msg.bookingCard.meetingLink && (
                                <>
                                  <a
                                    href={msg.bookingCard.meetingLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-emerald-600 dark:bg-emerald-500 text-white dark:text-slate-950 rounded-md hover:bg-emerald-700 dark:hover:bg-emerald-400 transition-colors whitespace-nowrap"
                                  >
                                    <Video className="w-3 h-3" aria-hidden="true" />
                                    Katıl
                                    <ExternalLink
                                      className="w-2.5 h-2.5"
                                      aria-hidden="true"
                                    />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void copy(
                                        msg.bookingCard!.bookingCode,
                                        msg.bookingCard!.meetingLink!,
                                        'Görüşme bağlantısı'
                                      )
                                    }
                                    aria-label="Görüşme bağlantısını kopyala"
                                    className="p-1 text-slate-500 dark:text-[#AEBAC1] hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                  >
                                    {copiedId === msg.bookingCard.bookingCode ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-400 dark:text-[#8696A0] tabular-nums">
                          <span>{formatTimeTR(msg.timestamp)}</span>
                          {isClient && (
                            <CheckCheck
                              className="w-3 h-3 text-sky-500 dark:text-[#53BDEB]"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {busy && (
                  <div className="flex items-start animate-enter">
                    <div className="px-3.5 py-2 rounded-2xl rounded-tl-xs bg-white dark:bg-[#202C33] text-xs text-slate-500 dark:text-[#AEBAC1] shadow-2xs flex items-center gap-2">
                      <span
                        className="inline-flex items-center gap-1"
                        aria-hidden="true"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:-0.25s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:-0.12s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" />
                      </span>
                      <span className="text-[11px] font-medium">
                        {assistantShortName} yazıyor...
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Voice Note Drawer */}
              {voiceMenuOpen && (
                <div className="px-3 py-2.5 bg-slate-50 dark:bg-[#111B21] border-t border-slate-200 dark:border-white/10 space-y-1.5 shrink-0 animate-enter">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-800 dark:text-[#E9EDEF]">
                      Örnek sesli mesaj gönder
                    </span>
                    <button
                      type="button"
                      aria-label="Sesli mesaj listesini kapat"
                      onClick={() => setVoiceMenuOpen(false)}
                      className="p-0.5 text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {voiceSamples.map((sample) => (
                      <button
                        key={sample.id}
                        type="button"
                        disabled={busy}
                        onClick={() => void handleVoiceSend(sample)}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#202C33] border border-slate-200 dark:border-white/10 hover:border-emerald-500 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-medium text-slate-900 dark:text-[#E9EDEF] truncate">
                            {sample.label}
                          </span>
                          <span className="text-[10px] text-slate-400 dark:text-[#8696A0] tabular-nums shrink-0">
                            0:{String(sample.durationSeconds).padStart(2, '0')}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-500 dark:text-[#AEBAC1] truncate mt-0.5">
                          “{sample.transcript}”
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Chips */}
              {!voiceMenuOpen && (
                <div
                  aria-label="Hızlı işlemler"
                  className="px-2.5 py-2 bg-[#F7F5F2] dark:bg-[#111B21] border-t border-slate-200/70 dark:border-white/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0"
                >
                  {session.consentStatus === 'PENDING_CONSENT' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onSendMessage('Onaylıyorum')}
                      className={cn(
                        'px-2.5 py-1 rounded-full bg-emerald-600 dark:bg-emerald-500 hover:bg-emerald-700 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-[11px] font-medium inline-flex items-center gap-1 transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 shadow-2xs',
                        pendingSlotHint && 'ring-2 ring-emerald-400/60'
                      )}
                    >
                      <Check className="w-3 h-3" aria-hidden="true" />
                      Onaylıyorum
                    </button>
                  )}

                  {session.consentStatus === 'CONSENT_GRANTED' &&
                    queuedSlot &&
                    !session.humanTakeover && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          const target = queuedSlot;
                          setQueuedSlot(null);
                          const name = session.localClientName || 'Zeynep Demir';
                          void onSendMessage(
                            `${target.date} saat ${target.startTime} için randevu oluşturabilir misiniz? Adım ${name}.`
                          );
                        }}
                        className="px-2.5 py-1 rounded-full bg-emerald-600 dark:bg-emerald-500 hover:bg-emerald-700 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-[11px] font-semibold inline-flex items-center gap-1 transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 shadow-2xs tabular-nums"
                      >
                        <CalendarPlus className="w-3 h-3" aria-hidden="true" />
                        {formatDateTR(queuedSlot.date).split(' ').slice(0, 2).join(' ')}{' '}
                        {queuedSlot.startTime} Ayırt
                      </button>
                    )}

                  {suggestedSlots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onSendMessage(
                          `${slot} saati benim için uygun, adım ${session.localClientName || 'Zeynep Demir'}, randevuyu onaylıyorum.`
                        )
                      }
                      className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-500/40 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-900 dark:text-emerald-200 text-[11px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 tabular-nums"
                    >
                      <Clock
                        className="w-3 h-3 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      {slot} Uygun
                    </button>
                  ))}

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setVoiceMenuOpen(true)}
                    className="px-2.5 py-1 rounded-full bg-white dark:bg-[#202C33] border border-slate-200/90 dark:border-white/10 hover:border-emerald-400 text-slate-700 dark:text-[#E9EDEF] text-[11px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <Mic
                      className="w-3 h-3 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    Sesli Mesaj
                  </button>

                  {session.consentStatus === 'CONSENT_GRANTED' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onSendMessage(
                          'Panik atak teşhisim ve kullandığım antidepresan dozunu buradan paylaşabilir miyim?'
                        )
                      }
                      className="px-2.5 py-1 rounded-full bg-white dark:bg-[#202C33] border border-slate-200/90 dark:border-white/10 hover:border-amber-400 text-slate-600 dark:text-[#AEBAC1] text-[11px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <HeartPulse
                        className="w-3 h-3 text-amber-600 dark:text-amber-400"
                        aria-hidden="true"
                      />
                      Sağlık Sınırı
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmPurgeOpen(true)}
                    className="px-2.5 py-1 rounded-full bg-white dark:bg-[#202C33] border border-slate-200/90 dark:border-white/10 hover:border-rose-400 hover:text-rose-700 dark:hover:text-rose-300 text-slate-600 dark:text-[#AEBAC1] text-[11px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2
                      className="w-3 h-3 text-slate-400 dark:text-[#8696A0]"
                      aria-hidden="true"
                    />
                    Verilerimi Sil
                  </button>
                </div>
              )}

              {/* Composer */}
              <form
                onSubmit={handleSubmit}
                className="px-3 py-2 bg-[#F0F2F5] dark:bg-[#202C33] flex items-center gap-1.5 shrink-0"
              >
                <button
                  type="button"
                  onClick={() => setVoiceMenuOpen((v) => !v)}
                  aria-label="Sesli mesaj örneği seç"
                  aria-expanded={voiceMenuOpen}
                  className={cn(
                    'w-8 h-8 rounded-full flex items-center justify-center transition-colors shrink-0 cursor-pointer',
                    voiceMenuOpen
                      ? 'bg-emerald-600 dark:bg-emerald-500 text-white dark:text-slate-950'
                      : 'bg-white dark:bg-[#2A3942] text-slate-600 dark:text-[#AEBAC1] border border-slate-200/80 dark:border-white/10 hover:text-emerald-700 dark:hover:text-emerald-400'
                  )}
                >
                  <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                <label htmlFor="wa-message-input" className="sr-only">
                  Mesaj yazın
                </label>
                <input
                  ref={inputRef}
                  id="wa-message-input"
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={
                    session.consentStatus === 'PENDING_CONSENT'
                      ? 'Devam için "Onaylıyorum" yazın...'
                      : 'Mesaj yazın... (Ctrl+K)'
                  }
                  className="flex-1 min-w-0 h-10 sm:h-8 px-3.5 sm:px-3 rounded-full bg-white dark:bg-[#2A3942] border border-slate-200/80 dark:border-white/10 text-sm sm:text-xs text-slate-900 dark:text-[#E9EDEF] placeholder:text-slate-400 dark:placeholder:text-[#8696A0] focus:outline-none focus:border-emerald-500"
                />

                <button
                  type="submit"
                  disabled={busy || !draft.trim()}
                  aria-label="Mesaj gönder"
                  className="w-8 h-8 rounded-full bg-[#10B981] hover:bg-emerald-600 dark:hover:bg-emerald-400 text-white dark:text-slate-950 flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </form>

              <div
                className="hidden sm:flex bg-[#F0F2F5] dark:bg-[#202C33] pb-2 pt-0.5 justify-center shrink-0"
                aria-hidden="true"
              >
                <div className="w-28 h-1 rounded-full bg-slate-900/20 dark:bg-white/25" />
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* RIGHT COLUMN: Live Calendar Pipeline */}
      <div className="w-full lg:w-[58%] min-w-0 flex flex-col justify-center">
        <LiveCalendarPipeline
          config={config}
          session={session}
          bookings={bookings}
          busy={busy}
          pendingSlotHint={pendingSlotHint}
          onSelectOpenSlot={handleSelectOpenSlot}
          onToggleTakeover={onToggleTakeover}
          onSendPractitionerReply={onSendPractitionerReply}
          onNotify={onNotify}
        />
      </div>
      <ConfirmDialog
        open={confirmPurgeOpen}
        title="Oturum ve randevu verileri silinsin mi?"
        description="Bu danışana ait sohbet geçmişi, aktif randevular ve planlı hatırlatmalar kalıcı olarak silinecektir. Bu işlem geri alınamaz."
        confirmLabel="Evet, Kalıcı Olarak Sil"
        tone="danger"
        busy={busy}
        onCancel={() => setConfirmPurgeOpen(false)}
        onConfirm={() => {
          setConfirmPurgeOpen(false);
          setQueuedSlot(null);
          void onPurgeSession();
        }}
      />
    </div>
  );
}
