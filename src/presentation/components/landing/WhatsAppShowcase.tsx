import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Brain,
  CalendarCheck2,
  CheckCheck,
  Leaf,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Send,
  Square,
  X,
} from 'lucide-react';
import { appContainer } from '@/application/container';
import {
  buildShowcaseSession,
  formatCurrentTimeHHMM,
  generateShowcaseReply,
  SHOWCASE_PROFILES,
  SHOWCASE_SECTOR_ORDER,
  type ShowcaseBookingSummary,
  type ShowcaseClinicProfile,
  type ShowcaseMessage,
  type ShowcaseSectorId,
} from '@/domain/services';
import { cn, formatDateTR } from '@/presentation/utils/formatters';

interface WhatsAppShowcaseProps {
  onOpenAuth: (mode: 'login' | 'register', planName?: string) => void;
  externalFullscreenTrigger?: number;
}

function ClinicAvatar({ profile }: { profile: ShowcaseClinicProfile }) {
  if (profile.avatarKind === 'tooth') {
    return (
      <span
        aria-hidden="true"
        className="w-9 h-9 rounded-full bg-[#138D87] text-white flex items-center justify-center shrink-0 ring-1 ring-white/15"
      >
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M7.5 3.5C5 3.5 3.5 5.4 3.5 8.1c0 2.7 1.1 5.1 2 7.8.6 1.8 1.2 4.6 2.5 4.6 1 0 1.4-1.5 2-3.4.4-1.2 1-1.9 2-1.9s1.6.7 2 1.9c.6 1.9 1 3.4 2 3.4 1.3 0 1.9-2.8 2.5-4.6.9-2.7 2-5.1 2-7.8 0-2.7-1.5-4.6-4-4.6-1.7 0-3 .8-4.5 1.3-1.5-.5-2.8-1.3-4.5-1.3z" />
        </svg>
      </span>
    );
  }
  if (profile.avatarKind === 'mind') {
    return (
      <span
        aria-hidden="true"
        className="w-9 h-9 rounded-full bg-emerald-700 text-white flex items-center justify-center shrink-0 ring-1 ring-white/15"
      >
        <Brain className="w-4.5 h-4.5" />
      </span>
    );
  }
  if (profile.avatarKind === 'leaf') {
    return (
      <span
        aria-hidden="true"
        className="w-9 h-9 rounded-full bg-teal-700 text-white flex items-center justify-center shrink-0 ring-1 ring-white/15"
      >
        <Leaf className="w-4.5 h-4.5" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="w-9 h-9 rounded-full bg-sky-700 text-white flex items-center justify-center shrink-0 ring-1 ring-white/15"
    >
      <Activity className="w-4.5 h-4.5" />
    </span>
  );
}

let liveMessageCounter = 0;

function nextLiveMessageId(prefix: 'live-c' | 'live-a'): string {
  liveMessageCounter += 1;
  return `${prefix}-${liveMessageCounter}`;
}

function sanitizeShowcaseReply(text: string): string {
  return text
    .replace(/\*\*/g, '')
    .replace(/#?RNV-\d{4}/gi, '')
    .replace(/\.ics/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function WhatsAppShowcase({
  onOpenAuth,
  externalFullscreenTrigger = 0,
}: WhatsAppShowcaseProps) {
  const [sectorId, setSectorId] = useState<ShowcaseSectorId>('dental');
  const [messages, setMessages] = useState<ShowcaseMessage[]>(
    () => SHOWCASE_PROFILES.dental.scriptedMessages
  );
  const [confirmedSummary, setConfirmedSummary] =
    useState<ShowcaseBookingSummary | null>(
      () => SHOWCASE_PROFILES.dental.defaultConfirmedSummary
    );
  const [draft, setDraft] = useState('');
  const [isReplaying, setIsReplaying] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const timersRef = useRef<number[]>([]);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lastTriggerRef = useRef<number>(externalFullscreenTrigger);

  const profile = SHOWCASE_PROFILES[sectorId];

  const clearReplayTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => () => clearReplayTimers(), [clearReplayTimers]);

  useEffect(() => {
    if (externalFullscreenTrigger > lastTriggerRef.current) {
      lastTriggerRef.current = externalFullscreenTrigger;
      setIsFullscreen(true);
    }
  }, [externalFullscreenTrigger]);

  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages.length, isTyping, isFullscreen]);

  function handleSelectSector(nextId: ShowcaseSectorId) {
    clearReplayTimers();
    const nextProfile = SHOWCASE_PROFILES[nextId];
    setSectorId(nextId);
    setMessages(nextProfile.scriptedMessages);
    setConfirmedSummary(nextProfile.defaultConfirmedSummary);
    setIsReplaying(false);
    setIsTyping(false);
    setIsSending(false);
    setDraft('');
  }

  function handleResetTranscript() {
    clearReplayTimers();
    setMessages(profile.scriptedMessages);
    setConfirmedSummary(profile.defaultConfirmedSummary);
    setIsReplaying(false);
    setIsTyping(false);
    setDraft('');
  }

  function handleToggleReplay() {
    if (isReplaying) {
      handleResetTranscript();
      return;
    }

    clearReplayTimers();
    setIsReplaying(true);
    setIsTyping(false);
    setConfirmedSummary(null);
    setMessages([]);

    const script = profile.scriptedMessages;
    let elapsed = 180;

    script.forEach((msg, index) => {
      if (msg.sender === 'ai') {
        const typingStart = elapsed;
        timersRef.current.push(
          window.setTimeout(() => setIsTyping(true), typingStart)
        );
        elapsed += 600;
      }

      const deliverAt = elapsed;
      timersRef.current.push(
        window.setTimeout(() => {
          setIsTyping(false);
          setMessages((prev) => [...prev, msg]);
          if (msg.bookingSummary) setConfirmedSummary(msg.bookingSummary);
          if (index === script.length - 1) setIsReplaying(false);
        }, deliverAt)
      );

      elapsed += msg.sender === 'client' ? 500 : 580;
    });
  }

  async function handleSendLiveMessage(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || isSending) return;

    clearReplayTimers();
    setIsReplaying(false);
    setDraft('');
    setIsSending(true);

    const clientMsg: ShowcaseMessage = {
      id: nextLiveMessageId('live-c'),
      sender: 'client',
      text: trimmed,
      time: formatCurrentTimeHHMM(),
    };

    const nextHistory = [...messages, clientMsg];
    setMessages(nextHistory);
    setIsTyping(true);

    try {
      // Runs 100% free inside our dedicated Web Worker (zero external APIs!)
      const [workerResult] = await Promise.all([
        appContainer.computeEngine.processClientMessage({
          config: profile.apiConfig,
          session: buildShowcaseSession(profile, nextHistory),
          bookings: [],
          text: trimmed,
        }),
        new Promise((r) => window.setTimeout(r, 260)),
      ]);

      const aiMsg = [...workerResult.newMessages]
        .reverse()
        .find((m) => m.sender === 'ai');

      if (!aiMsg?.text) {
        const fallback = generateShowcaseReply(profile, trimmed);
        setMessages((prev) => [
          ...prev,
          {
            id: nextLiveMessageId('live-a'),
            sender: 'ai',
            text: fallback.replyText,
            time: formatCurrentTimeHHMM(),
            bookingSummary: fallback.bookingSummary,
          },
        ]);
        if (fallback.bookingSummary) setConfirmedSummary(fallback.bookingSummary);
      } else {
        const summary: ShowcaseBookingSummary | undefined = aiMsg.bookingCard
          ? {
              serviceName: aiMsg.bookingCard.serviceName,
              slotLabel: `${formatDateTR(aiMsg.bookingCard.date)} · ${aiMsg.bookingCard.startTime}`,
              mode: aiMsg.bookingCard.mode,
            }
          : generateShowcaseReply(profile, trimmed).bookingSummary;

        setMessages((prev) => [
          ...prev,
          {
            id: nextLiveMessageId('live-a'),
            sender: 'ai',
            text: sanitizeShowcaseReply(aiMsg.text),
            time: formatCurrentTimeHHMM(),
            bookingSummary: summary,
          },
        ]);
        if (summary) setConfirmedSummary(summary);
      }
    } catch {
      const fallback = generateShowcaseReply(profile, trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: nextLiveMessageId('live-a'),
          sender: 'ai',
          text: fallback.replyText,
          time: formatCurrentTimeHHMM(),
          bookingSummary: fallback.bookingSummary,
        },
      ]);
      if (fallback.bookingSummary) setConfirmedSummary(fallback.bookingSummary);
    } finally {
      setIsTyping(false);
      setIsSending(false);
    }
  }

  function renderWhatsAppWindow(expanded: boolean) {
    return (
      <div
        data-testid={expanded ? 'wa-showcase-fullscreen' : 'wa-showcase-card'}
        className={cn(
          'flex flex-col overflow-hidden bg-[#0B141A] text-[#E9EDEF] border border-slate-800/90 dark:border-slate-700/80',
          expanded
            ? 'w-full h-full rounded-2xl shadow-2xl shadow-black/60'
            : 'w-full rounded-2xl shadow-2xl shadow-slate-950/20 dark:shadow-black/50'
        )}
      >
        <div className="px-3.5 sm:px-4 py-3 bg-[#202C33] border-b border-white/[0.06] flex items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <ClinicAvatar profile={profile} />
            <div className="min-w-0">
              <p
                data-testid="wa-clinic-name"
                className="text-sm font-semibold text-[#E9EDEF] leading-tight truncate"
              >
                {profile.businessName}
              </p>
              <p className="text-[11px] leading-tight mt-0.5 truncate">
                {isTyping ? (
                  <span className="text-[#00A884] font-medium">yazıyor...</span>
                ) : (
                  <span className="text-[#8696A0]">{profile.accountLabel}</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleReplay}
              className={cn(
                'px-2.5 py-1.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap',
                isReplaying
                  ? 'bg-[#00A884]/20 text-[#00A884] hover:bg-[#00A884]/30'
                  : 'bg-[#2A3942] text-[#E9EDEF] hover:bg-[#364752]'
              )}
            >
              {isReplaying ? (
                <>
                  <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                  Durdur
                </>
              ) : (
                <>
                  <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                  <span className="hidden sm:inline">Canlı Oynat</span>
                  <span className="sm:hidden">Oynat</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleResetTranscript}
              aria-label="Sohbeti sıfırla"
              title="Varsayılan sohbete dön"
              className="hidden sm:inline-flex w-8 h-8 rounded-lg text-[#AEBAC1] hover:text-[#E9EDEF] hover:bg-white/[0.07] items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              aria-label={expanded ? 'Tam ekrandan çık' : 'Tam ekran sunum modu'}
              title={expanded ? 'Tam ekrandan çık (Esc)' : 'Tam ekran sunum modu'}
              className="w-8 h-8 rounded-lg text-[#AEBAC1] hover:text-[#E9EDEF] hover:bg-white/[0.07] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              {expanded ? (
                <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <div
          ref={
            expanded
              ? scrollContainerRef
              : !isFullscreen
                ? scrollContainerRef
                : undefined
          }
          className={cn(
            'wa-dark-canvas wa-dark-scroll overflow-y-auto px-3.5 sm:px-6 py-3.5 space-y-2.5 flex-1',
            expanded ? 'min-h-0' : 'h-[min(360px,56dvh)] sm:h-[375px]'
          )}
        >
          <div className="flex justify-center pb-1">
            <span className="px-3 py-1 rounded-md bg-[#182229] text-[11px] font-medium text-[#8696A0] shadow-xs">
              Bugün
            </span>
          </div>

          {messages.map((msg) => {
            const isClient = msg.sender === 'client';
            return (
              <div
                key={msg.id}
                className={cn(
                  'flex animate-enter',
                  isClient ? 'justify-end' : 'justify-start'
                )}
              >
                <div
                  className={cn(
                    'max-w-[88%] sm:max-w-[78%] rounded-lg px-3 py-2 text-[13px] leading-[1.45] shadow-xs break-words',
                    isClient
                      ? 'bg-[#005C4B] text-[#E9EDEF] rounded-tr-none'
                      : 'bg-[#202C33] text-[#E9EDEF] rounded-tl-none'
                  )}
                >
                  <span>{msg.text}</span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 ml-2.5 float-right translate-y-1 text-[10px] tabular-nums select-none',
                      isClient ? 'text-[#E9EDEF]/65' : 'text-[#8696A0]'
                    )}
                  >
                    <span>{msg.time}</span>
                    {isClient && (
                      <CheckCheck
                        className="w-3.5 h-3.5 text-[#53BDEB]"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                </div>
              </div>
            );
          })}

          {isTyping && (
            <div className="flex justify-start animate-enter">
              <div className="rounded-lg rounded-tl-none bg-[#202C33] px-3.5 py-2 text-xs text-[#8696A0]">
                yazıyor...
              </div>
            </div>
          )}
        </div>

        {confirmedSummary && (
          <div
            data-testid="wa-confirmed-strip"
            className="px-3.5 sm:px-4 py-2 bg-[#112420] border-t border-[#00A884]/25 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0"
          >
            <div className="flex items-center gap-2 min-w-0 text-[#D9FDD3]">
              <CalendarCheck2
                className="w-3.5 h-3.5 text-[#00A884] shrink-0"
                aria-hidden="true"
              />
              <span className="font-medium truncate">
                {confirmedSummary.serviceName}
              </span>
              <span className="text-[#8696A0]" aria-hidden="true">
                ·
              </span>
              <span className="tabular-nums text-[#E9EDEF] whitespace-nowrap">
                {confirmedSummary.slotLabel}
              </span>
            </div>
            <span className="text-[#00A884] font-medium whitespace-nowrap shrink-0">
              Takvime işlendi · {confirmedSummary.mode}
            </span>
          </div>
        )}

        <div className="px-3 sm:px-3.5 py-2.5 bg-[#202C33] border-t border-white/[0.06] space-y-2 shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {profile.quickReplies.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isSending}
                onClick={() => void handleSendLiveMessage(prompt)}
                className="px-2.5 py-1 rounded-md bg-[#182229] hover:bg-[#2A3942] border border-white/[0.08] text-[11px] text-[#AEBAC1] hover:text-[#E9EDEF] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendLiveMessage(draft);
            }}
            className="flex items-center gap-2"
          >
            <label
              htmlFor={expanded ? 'wa-live-input-full' : 'wa-live-input'}
              className="sr-only"
            >
              WhatsApp deneme mesajı yazın
            </label>
            <input
              id={expanded ? 'wa-live-input-full' : 'wa-live-input'}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={isSending}
              placeholder="Bir mesaj yazıp asistanı canlı deneyin..."
              className="flex-1 min-w-0 h-10 sm:h-9 px-3.5 rounded-lg bg-[#2A3942] text-sm sm:text-[13px] text-[#E9EDEF] placeholder:text-[#8696A0] border border-transparent focus:outline-none focus:border-[#00A884]/70 transition-colors"
            />
            <button
              type="submit"
              disabled={isSending || !draft.trim()}
              aria-label="Mesaj gönder"
              className="w-9 h-9 rounded-lg bg-[#00A884] hover:bg-[#06CF9C] text-[#0B141A] inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:opacity-40"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Klinik sektörü seçin"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/85 dark:border dark:border-slate-700/70 overflow-x-auto max-w-full no-scrollbar"
        >
          {SHOWCASE_SECTOR_ORDER.map((id) => {
            const item = SHOWCASE_PROFILES[id];
            const active = sectorId === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectSector(id)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-100 whitespace-nowrap shrink-0 cursor-pointer',
                  active
                    ? 'bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                )}
              >
                {item.tabLabel}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span
            title="Gerçek WhatsApp hattınıza mesaj göndermez; danışan akışını güvenle test etmeniz içindir."
            className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-500/30 text-[10px] font-semibold text-amber-800 dark:text-amber-300 whitespace-nowrap"
          >
            Simülasyon
          </span>
          <button
            type="button"
            onClick={() => setIsFullscreen(true)}
            className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Maximize2
              className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            Sunum Modu
          </button>
        </div>
      </div>

      {renderWhatsAppWindow(false)}

      <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center sm:text-left">
        Etkileşimli sohbet simülasyonudur — gerçek WhatsApp hattınıza mesaj göndermez.
      </p>

      {isFullscreen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="WhatsApp Business Canlı Sunum Modu"
          onClick={() => setIsFullscreen(false)}
          className="fixed inset-0 z-50 h-[100dvh] bg-[#070D12]/95 backdrop-blur-sm p-3 sm:p-6 flex flex-col items-center justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[1040px] h-full max-h-[820px] flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <div
                  role="tablist"
                  aria-label="Sunum sektörü seçin"
                  className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#182229] border border-white/10 overflow-x-auto max-w-full no-scrollbar"
                >
                  {SHOWCASE_SECTOR_ORDER.map((id) => {
                    const item = SHOWCASE_PROFILES[id];
                    const active = sectorId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => handleSelectSector(id)}
                        className={cn(
                          'px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-100 whitespace-nowrap shrink-0 cursor-pointer',
                          active
                            ? 'bg-[#00A884] text-[#0B141A]'
                            : 'text-[#AEBAC1] hover:text-white'
                        )}
                      >
                        {item.tabLabel}
                      </button>
                    );
                  })}
                </div>
                <span className="hidden lg:inline text-xs text-[#8696A0]">
                  {profile.scenarioCaption}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsFullscreen(false);
                    onOpenAuth('register');
                  }}
                  className="px-3 py-2 rounded-lg bg-[#00A884] hover:bg-[#06CF9C] text-[#0B141A] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Kliniğimde Dene
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsFullscreen(false)}
                  aria-label="Sunum modunu kapat"
                  className="px-3 py-2 rounded-lg bg-[#202C33] hover:bg-[#2A3942] text-[#E9EDEF] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  Kapat
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0">{renderWhatsAppWindow(true)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
