import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarCheck2,
  CheckCheck,
  Clock,
  Lock,
  Menu,
  MessageSquare,
  QrCode,
  ShieldCheck,
  Trash2,
  UserCheck,
  Video,
  X,
} from 'lucide-react';
import type { SectorKey } from '@/domain/entities';
import {
  formatSlotRange,
  SECTOR_SHORT_LABELS,
  SECTOR_TEMPLATES,
} from '@/domain/services';
import { cn } from '@/presentation/utils/formatters';
import { BrandMark } from '../common/BrandMark';
import { ThemeToggle } from '../common/ThemeToggle';
import {
  FaqSection,
  PricingSection,
  ValueCalculatorSection,
} from './CommercialSections';
import { WhatsAppShowcase } from './WhatsAppShowcase';

interface LandingPageProps {
  onOpenAuth: (mode: 'login' | 'register', planName?: string) => void;
  onEnterDemo: () => void;
}

const SECTOR_KEYS: readonly SectorKey[] = [
  'psychology',
  'dietitian',
  'physiotherapy',
  'custom',
];

type PrivacyLens = 'calendar' | 'cloud' | 'erased';
type WalkthroughStage = 'welcome' | 'slots' | 'confirmed';
type ChannelTab = 'qr' | 'web' | 'sms';

const STAGE_TABS: ReadonlyArray<{
  id: WalkthroughStage;
  step: string;
  label: string;
}> = [
  { id: 'welcome', step: '01', label: 'Karşılama' },
  { id: 'slots', step: '02', label: 'Saat Önerisi' },
  { id: 'confirmed', step: '03', label: 'Onaylı Takvim' },
];

const BENTO_TIME_SLOTS = [
  {
    time: '09:30',
    state: 'open' as const,
    label: 'Müsait',
    detail: '09:30–09:50 · Müsait aralık · WhatsApp üzerinden anında önerilir.',
  },
  {
    time: '11:00',
    state: 'booked' as const,
    label: 'Ön Görüşme',
    detail:
      '11:00–11:20 · Online Ön Görüşme · Danışan adı harici takvimde gizli.',
  },
  {
    time: '14:00',
    state: 'open' as const,
    label: 'Müsait',
    detail: '14:00–14:20 · Müsait aralık · Çakışma ve mola kontrolünden geçti.',
  },
  {
    time: '16:00',
    state: 'buffer' as const,
    label: '15 dk Mola',
    detail: '16:00–16:15 · Otomatik seans arası mola · Yeni randevu alınmaz.',
  },
  {
    time: '18:15',
    state: 'booked' as const,
    label: 'Ön Görüşme',
    detail: '18:15–18:35 · Online Ön Görüşme · Takvim daveti hazır.',
  },
] as const;

const SECTOR_DEMO_SCENARIOS: Record<
  SectorKey,
  {
    clientPrompt: string;
    slotTime: string;
    altSlotTime: string;
  }
> = {
  psychology: {
    clientPrompt:
      'Onaylıyorum. Yarın akşam 18:00 sonrası online ön görüşme için müsaitlik var mı?',
    slotTime: '18:15–18:35',
    altSlotTime: '19:15–19:35',
  },
  dietitian: {
    clientPrompt:
      'Onaylıyorum. Yarın öğleden sonra online diyet ön görüşmesi planlayabilir miyim?',
    slotTime: '14:30–15:00',
    altSlotTime: '16:00–16:30',
  },
  physiotherapy: {
    clientPrompt:
      'Onaylıyorum. Yarın öğleden sonra yüz yüze değerlendirme randevusu almak istiyorum.',
    slotTime: '15:00–15:45',
    altSlotTime: '17:15–18:00',
  },
  custom: {
    clientPrompt:
      'Onaylıyorum. Yarın sabah veya öğleden sonra ilk görüşme için uygun saatiniz nedir?',
    slotTime: '11:00–11:30',
    altSlotTime: '14:00–14:30',
  },
};

const NAV_ITEMS = [
  { id: 'ozellikler', label: 'Özellikler' },
  { id: 'sektorler', label: 'Önizleme' },
  { id: 'fiyatlandirma', label: 'Planlar' },
  { id: 'sss', label: 'SSS' },
] as const;

export function LandingPage({ onOpenAuth, onEnterDemo }: LandingPageProps) {
  const [selectedSector, setSelectedSector] = useState<SectorKey>('psychology');
  const [selectedServiceIdx, setSelectedServiceIdx] = useState<number>(0);
  const [walkthroughStage, setWalkthroughStage] =
    useState<WalkthroughStage>('slots');
  const [chosenWalkthroughSlot, setChosenWalkthroughSlot] = useState<
    'primary' | 'alt'
  >('primary');
  const [fullscreenDemoTrigger, setFullscreenDemoTrigger] = useState(0);
  const [channelTab, setChannelTab] = useState<ChannelTab>('qr');
  const [privacyLens, setPrivacyLens] = useState<PrivacyLens>('calendar');
  const [demoTakeover, setDemoTakeover] = useState(false);
  const [hoveredSlot, setHoveredSlot] = useState<string>('18:15');
  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeTemplate = SECTOR_TEMPLATES[selectedSector];
  const activeScenario = SECTOR_DEMO_SCENARIOS[selectedSector];
  const primaryService =
    activeTemplate.services[selectedServiceIdx] ?? activeTemplate.services[0];
  const activeBentoSlot =
    BENTO_TIME_SLOTS.find((s) => s.time === hoveredSlot) ?? BENTO_TIME_SLOTS[4];

  const primaryStart = activeScenario.slotTime.split('–')[0];
  const altStart = activeScenario.altSlotTime.split('–')[0];
  const dynamicPrimaryRange = formatSlotRange(
    primaryStart,
    primaryService.durationMinutes
  );
  const dynamicAltRange = formatSlotRange(
    altStart,
    primaryService.durationMinutes
  );
  const activeWalkthroughTime =
    chosenWalkthroughSlot === 'alt' ? dynamicAltRange : dynamicPrimaryRange;
  const activeWalkthroughReply = `Yarın için ${primaryService.name} (${primaryService.durationMinutes} dk · ${primaryService.mode}) uygun saatlerimiz: ${primaryStart} ve ${altStart}. Hangisini ayıralım?`;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const elements = NAV_ITEMS.map((i) => document.getElementById(i.id)).filter(
      (el): el is HTMLElement => Boolean(el)
    );
    if (elements.length === 0 || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: '-25% 0px -55% 0px', threshold: [0.1, 0.35, 0.6] }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#070D19] text-[#0F172A] dark:text-slate-100 flex flex-col">
      <a
        href="#top"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-3.5 focus:py-2 focus:rounded-xl focus:bg-[#0F172A] focus:text-white focus:text-xs focus:font-semibold focus:shadow-lg"
      >
        İçeriğe geç
      </a>
      {/* Top Navigation Bar */}
      <header
        className={cn(
          'sticky top-0 z-30 backdrop-blur-md transition-all duration-200 border-b',
          scrolled
            ? 'bg-white/95 dark:bg-[#0B1222]/95 border-slate-200/90 dark:border-slate-800/90 shadow-xs shadow-slate-900/[0.04] dark:shadow-black/30'
            : 'bg-white/80 dark:bg-[#070D19]/85 border-slate-200/60 dark:border-slate-800/70'
        )}
      >
        <div className="max-w-[1200px] mx-auto px-3 sm:px-8 h-16 flex items-center justify-between gap-2 sm:gap-8">
          <a
            href="#top"
            className="inline-flex items-center gap-2 sm:gap-2.5 text-[15px] sm:text-lg font-bold tracking-tight text-[#0F172A] dark:text-slate-50 font-display whitespace-nowrap shrink-0"
          >
            <BrandMark size="sm" />
            Session Helper
          </a>

          <nav
            aria-label="Ana gezinme"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            {NAV_ITEMS.map((item) => {
              const isCurrent = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  aria-current={isCurrent ? 'location' : undefined}
                  className={cn(
                    'transition-colors whitespace-nowrap shrink-0 py-1 border-b-2',
                    isCurrent
                      ? 'text-[#0F172A] dark:text-slate-50 border-emerald-500 font-semibold'
                      : 'border-transparent hover:text-[#0F172A] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600'
                  )}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span className="hidden min-[380px]:inline-flex">
              <ThemeToggle variant="compact" />
            </span>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hidden sm:inline-flex px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Giriş Yap
            </button>
            <button
              type="button"
              onClick={onEnterDemo}
              className="px-3 sm:px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ücretsiz Dene
            </button>
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Menüyü kapat' : 'Menüyü aç'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Menu className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            aria-label="Mobil gezinme"
            className="md:hidden bg-white dark:bg-[#0B1222] border-t border-slate-200/80 dark:border-slate-800 px-4 py-3 flex flex-col gap-1 animate-enter"
          >
            {NAV_ITEMS.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={() => setMobileMenuOpen(false)}
                className="py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-[#0F172A] dark:hover:text-white border-b border-slate-100 dark:border-slate-800/80"
              >
                {item.label}
              </a>
            ))}
            <div className="mt-2 flex items-center justify-between gap-2 pt-1 min-[380px]:hidden">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Görünüm teması
              </span>
              <ThemeToggle variant="segmented" />
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAuth('login');
              }}
              className="mt-2 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-semibold text-slate-800 dark:text-slate-100 text-center cursor-pointer"
            >
              Giriş Yap / Hesap Oluştur
            </button>
          </nav>
        )}
      </header>

      <main id="top" className="flex-1">
        {/* SECTION 1: HERO + WHATSAPP SHOWCASE */}
        <section className="bg-dot-grid border-b border-slate-200/75 dark:border-slate-800/80">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-8 py-8 lg:py-11">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
              <div className="lg:col-span-5 flex flex-col justify-center space-y-6">
                <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-emerald-50/90 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 text-[11.5px] font-semibold text-emerald-800 dark:text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  7/24 Danışan Asistan Linki &amp; Masa QR Kartı
                </div>

                <h1 className="font-display font-extrabold tracking-[-0.03em] text-[#0F172A] dark:text-slate-50 leading-[1.05] text-[2.1rem] sm:text-[2.85rem] xl:text-[3.2rem] text-balance">
                  Seanstayken gelen her mesaj,{' '}
                  <span className="text-emerald-600 dark:text-emerald-400">
                    onaylı randevuya
                  </span>{' '}
                  dönüşsün.
                </h1>

                <p className="text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed max-w-[46ch]">
                  Kaçırdığınız aramaları ve WhatsApp mesajlarını gerçek bir klinik
                  sekreteri gibi yanıtlar; kısa ön soruları sorar, müsait saatleri sunar
                  ve randevuyu takviminize işler.
                </p>

                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                    <button
                      type="button"
                      onClick={onEnterDemo}
                      className="px-5 sm:px-6 py-3.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 active:scale-[0.99] text-white dark:text-slate-950 text-sm font-semibold inline-flex items-center gap-2 transition-all duration-150 shadow-lg shadow-slate-900/15 dark:shadow-emerald-950/40 cursor-pointer whitespace-nowrap"
                    >
                      Anında Ücretsiz Dene
                      <ArrowRight
                        className="w-4 h-4 text-[#10B981] dark:text-slate-950"
                        aria-hidden="true"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFullscreenDemoTrigger((n) => n + 1)}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-[#0F172A] dark:hover:text-white transition-colors whitespace-nowrap group cursor-pointer"
                    >
                      Tam ekran sunum
                      <ArrowUpRight
                        className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>Kredi kartı gerekmez</span>
                    <span aria-hidden="true">·</span>
                    <span>Kurulum 3 dakika</span>
                    <span aria-hidden="true">·</span>
                    <span>Taahhütsüz</span>
                  </p>
                </div>

                <div className="pt-5 border-t border-slate-200/80 dark:border-slate-800 grid grid-cols-3 gap-4 sm:gap-5 max-w-md">
                  <div>
                    <p className="text-lg sm:text-xl font-bold tracking-tight text-[#0F172A] dark:text-slate-50 font-display tabular-nums">
                      7/24
                    </p>
                    <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Kesintisiz karşılama
                    </p>
                  </div>
                  <div>
                    <p className="text-lg sm:text-xl font-bold tracking-tight text-[#0F172A] dark:text-slate-50 font-display tabular-nums">
                      &lt; 1 sn
                    </p>
                    <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Anında yanıt süresi
                    </p>
                  </div>
                  <div>
                    <p className="text-lg sm:text-xl font-bold tracking-tight text-[#0F172A] dark:text-slate-50 font-display tabular-nums">
                      0 veri
                    </p>
                    <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Harici takvimde isim
                    </p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 flex items-center min-w-0">
                <WhatsAppShowcase
                  onOpenAuth={onOpenAuth}
                  externalFullscreenTrigger={fullscreenDemoTrigger}
                />
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: BENTO FEATURES */}
        <section
          id="ozellikler"
          className="scroll-mt-20 max-w-[1200px] mx-auto px-4 sm:px-8 py-14 sm:py-18 lg:py-24"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 sm:mb-12">
            <div className="max-w-2xl space-y-2.5">
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                Özellikler
              </p>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.025em] text-[#0F172A] dark:text-slate-50 font-display text-balance">
                Kliniğinizin temposuna göre çalışan sade bir randevu sistemi.
              </h2>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-xs">
              Her bileşeni doğrudan aşağıda etkileşimli olarak deneyebilirsiniz.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Bento 01 */}
            <article className="lg:col-span-8 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-2xl p-5 sm:p-8 flex flex-col justify-between gap-6 transition-all duration-200">
              <div className="space-y-2.5 max-w-xl">
                <h3 className="text-lg sm:text-xl font-bold tracking-tight text-[#0F172A] dark:text-slate-50 font-display">
                  01. Çakışmasız Takvim ve Doğal Sohbet Akışı
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Danışanlar uzun formlar yerine WhatsApp’tan doğal cümlelerle veya sesli
                  mesajla yazar. Asistan çalışma saatlerinize, hizmet süresine ve seans
                  arası molalara göre yalnızca gerçekten boş saatleri sunar.
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-medium">Gün planı önizlemesi</span>
                  <span className="tabular-nums">Seçili saat: {hoveredSlot}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {BENTO_TIME_SLOTS.map((slot) => {
                    const active = hoveredSlot === slot.time;
                    return (
                      <button
                        key={slot.time}
                        type="button"
                        onMouseEnter={() => setHoveredSlot(slot.time)}
                        onClick={() => setHoveredSlot(slot.time)}
                        className={cn(
                          'text-left rounded-xl border p-3 transition-all duration-150 cursor-pointer last:col-span-2 sm:last:col-span-1',
                          slot.state === 'booked'
                            ? active
                              ? 'bg-emerald-50 dark:bg-emerald-500/20 border-emerald-400 shadow-xs'
                              : 'bg-emerald-50/55 dark:bg-emerald-500/10 border-emerald-200/80 dark:border-emerald-500/25'
                            : slot.state === 'buffer'
                              ? active
                                ? 'bg-slate-100 dark:bg-slate-800 border-slate-400 dark:border-slate-500 text-slate-700 dark:text-slate-200'
                                : 'bg-slate-100/80 dark:bg-slate-900/70 border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                              : active
                                ? 'bg-white dark:bg-slate-800 border-[#0F172A] dark:border-emerald-400 shadow-xs'
                                : 'bg-slate-50/60 dark:bg-slate-900/40 border-dashed border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
                        )}
                      >
                        <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums">
                          {slot.time}
                        </p>
                        <p
                          className={cn(
                            'text-[11px] mt-1 truncate',
                            slot.state === 'booked'
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : 'text-slate-500 dark:text-slate-400'
                          )}
                        >
                          {slot.label}
                        </p>
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums pt-0.5">
                  {activeBentoSlot.detail}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-5 border-t border-slate-100 dark:border-slate-800">
                <div className="space-y-1">
                  <MessageSquare
                    className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                    Doğal Türkçe Sohbet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Yazılı ve sesli mesajlardan gün/saat niyetini anında çözer.
                  </p>
                </div>
                <div className="space-y-1">
                  <Clock
                    className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                    Mola ve Süre Koruması
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Çift randevuyu engeller, seans aralarını otomatik korur.
                  </p>
                </div>
                <div className="space-y-1">
                  <CalendarCheck2
                    className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                    Anında Takvim Daveti
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Onaylanan randevu için otomatik takvim daveti ve görüşme bağlantısı
                    hazırlar.
                  </p>
                </div>
              </div>
            </article>

            {/* Bento 02 */}
            <article className="lg:col-span-4 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5 transition-all duration-200">
              <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0B1222] border border-slate-200/80 dark:border-slate-800 p-4 space-y-3.5">
                <div
                  role="tablist"
                  aria-label="Kanal önizlemesi"
                  className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-900"
                >
                  {(
                    [
                      { id: 'qr', label: 'Masa QR' },
                      { id: 'web', label: 'Web' },
                      { id: 'sms', label: 'SMS' },
                    ] as const
                  ).map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      role="tab"
                      aria-selected={channelTab === ch.id}
                      onClick={() => setChannelTab(ch.id)}
                      className={cn(
                        'py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                        channelTab === ch.id
                          ? 'bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-50 shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      )}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>

                <div
                  key={channelTab}
                  className="min-h-[138px] flex items-center justify-center animate-enter"
                >
                  {channelTab === 'qr' && (
                    <div className="w-full max-w-[180px] rounded-xl bg-white border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden text-center">
                      <div className="bg-[#0F172A] text-white py-2 px-3 text-[10px] font-semibold tracking-tight">
                        Session Helper
                      </div>
                      <div className="p-3 flex flex-col items-center gap-1.5">
                        <QrCode
                          className="w-14 h-14 text-[#0F172A]"
                          strokeWidth={1.6}
                          aria-hidden="true"
                        />
                        <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                          WhatsApp ile Randevu
                        </span>
                      </div>
                    </div>
                  )}

                  {channelTab === 'web' && (
                    <div className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 p-3.5 space-y-3">
                      <div className="flex items-center gap-1.5 pb-2 border-b border-slate-100 dark:border-slate-800">
                        <span
                          className="w-2 h-2 rounded-full bg-slate-200 dark:bg-slate-700"
                          aria-hidden="true"
                        />
                        <span
                          className="w-2 h-2 rounded-full bg-slate-200 dark:bg-slate-700"
                          aria-hidden="true"
                        />
                        <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 ml-1 truncate">
                          kliniginiz.com
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        <div className="h-2 w-2/3 rounded bg-slate-100 dark:bg-slate-800" />
                        <div className="h-2 w-1/2 rounded bg-slate-100 dark:bg-slate-800" />
                      </div>
                      <div className="flex justify-end pt-1">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950 text-[11px] font-semibold">
                          <MessageSquare
                            className="w-3 h-3 text-[#10B981] dark:text-slate-950"
                            aria-hidden="true"
                          />
                          WhatsApp Randevu
                        </span>
                      </div>
                    </div>
                  )}

                  {channelTab === 'sms' && (
                    <div className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                          Cevapsız Çağrı SMS
                        </span>
                        <span className="tabular-nums">Şimdi</span>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        Şu an seanstayız. Müsait saatleri görmek ve randevu almak için
                        bağlantıya dokunabilirsiniz.
                      </p>
                      <span className="inline-block text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        WhatsApp ile Randevu Al →
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2.5 flex-1 flex flex-col justify-between">
                <div className="space-y-2">
                  <h3 className="text-lg font-bold tracking-tight text-[#0F172A] dark:text-slate-50 font-display">
                    02. Masa QR Kartı ve Hazır Kanallar
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Bekleme alanınız için baskıya hazır masa QR kartı, Instagram profil
                    bağlantısı ve web sitenize kolayca eklenen WhatsApp randevu butonu hazır.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-300 inline-flex items-center gap-1 pt-1 cursor-pointer self-start"
                >
                  QR kartını oluştur
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </article>

            {/* Bento 03 */}
            <article className="lg:col-span-4 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-2xl p-5 sm:p-7 flex flex-col justify-between gap-6 transition-all duration-200">
              <div className="space-y-3">
                <UserCheck
                  className="w-5 h-5 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <h3 className="text-lg font-bold tracking-tight text-[#0F172A] dark:text-slate-50 font-display">
                  03. İstediğiniz An Canlı Devralma
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Özel bir soruda tek tuşla asistanı duraklatıp sohbete doğrudan uzman
                  olarak katılın; işiniz bittiğinde kontrolü yeniden asistana bırakın.
                </p>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-[#0B1222] border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                    {demoTakeover ? 'Uzman Devraldı' : 'Asistan Aktif'}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={demoTakeover}
                    onClick={() => setDemoTakeover((v) => !v)}
                    className={cn(
                      'px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                      demoTakeover
                        ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 hover:bg-amber-200/80'
                        : 'bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-emerald-400'
                    )}
                  >
                    {demoTakeover ? 'Asistana Devret' : 'Devralmayı Dene'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {demoTakeover
                    ? 'Asistan duraklatıldı. Danışandan gelen mesajlar doğrudan uzman paneline yönlendiriliyor.'
                    : 'Asistan müsaitlik kontrolü ve randevu planlamasını otomatik sürdürüyor.'}
                </p>
              </div>
            </article>

            {/* Bento 04 */}
            <article
              id="guvenlik"
              className="scroll-mt-24 lg:col-span-8 bg-obsidian-grid text-white rounded-2xl p-5 sm:p-8 flex flex-col justify-between gap-6 border border-slate-800 dark:border-emerald-500/25"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-2 max-w-lg">
                  <h3 className="text-lg sm:text-xl font-bold tracking-tight text-white font-display">
                    04. Gizlilik ve Anında Silme
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Hassas sağlık detayları sohbet dışına alınır, harici takvimde yalnızca
                    hizmet adı görünür ve danışan dilediğinde kaydını silebilir.
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="Gizlilik görünümü"
                  className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/10 border border-white/10 self-start shrink-0 max-w-full overflow-x-auto no-scrollbar"
                >
                  {(
                    [
                      { id: 'calendar', label: 'Takvim' },
                      { id: 'cloud', label: 'Gizlilik' },
                      { id: 'erased', label: 'Silme Talebi' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={privacyLens === item.id}
                      onClick={() => setPrivacyLens(item.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                        privacyLens === item.id
                          ? 'bg-[#10B981] text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div
                key={privacyLens}
                className="rounded-xl bg-slate-950/65 border border-white/10 p-4 text-xs animate-enter"
              >
                {privacyLens === 'calendar' && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="font-medium text-emerald-400 tabular-nums">
                      Online Ön Görüşme (18:15–18:35) · İsim Gizli
                    </span>
                    <span className="text-slate-400 text-[11px]">
                      Ad veya telefon harici takvime gönderilmez
                    </span>
                  </div>
                )}
                {privacyLens === 'cloud' && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-emerald-400 font-medium">
                      Danışan bilgileri uçtan uca şifreli özel alanda korunur
                    </span>
                    <span className="text-slate-400 text-[11px] shrink-0">
                      Yalnızca yetkili klinik uzmanınız tarafından görüntülenir
                    </span>
                  </div>
                )}
                {privacyLens === 'erased' && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="font-medium text-rose-400">
                      Sohbet ve randevu kayıtları tamamen temizlendi
                    </span>
                    <span className="text-slate-400 text-[11px]">
                      Silme talebiyle tüm kayıtlar kalıcı olarak kaldırıldı
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-4 border-t border-white/10">
                <div className="space-y-1">
                  <Lock className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                  <p className="text-xs font-semibold text-white">Özel Kayıt Alanı</p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Danışan bilgileri yalnızca yetkili uzman panelinde görüntülenir.
                  </p>
                </div>
                <div className="space-y-1">
                  <ShieldCheck className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                  <p className="text-xs font-semibold text-white">Sağlık Sınırı</p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Tanı, ilaç veya tahlil detayları sohbet dışı bırakılır.
                  </p>
                </div>
                <div className="space-y-1">
                  <Trash2 className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                  <p className="text-xs font-semibold text-white">Anında Silme</p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Tek mesajla tüm sohbet ve randevu kayıtları kalıcı olarak kaldırılır.
                  </p>
                </div>
              </div>
            </article>
          </div>
        </section>

        {/* SECTION 3: INTERACTIVE SECTOR WALKTHROUGH */}
        <section
          id="sektorler"
          className="scroll-mt-20 bg-white dark:bg-[#0B1222] border-y border-slate-200/80 dark:border-slate-800/80 py-14 sm:py-18 lg:py-24"
        >
          <div className="max-w-[1200px] mx-auto px-4 sm:px-8 space-y-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
              <div className="space-y-2 max-w-xl">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  Ürün Önizlemesi
                </p>
                <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.025em] text-[#0F172A] dark:text-slate-50 font-display">
                  Kendi kliniğinizi birkaç dakikada tanımlayın.
                </h2>
              </div>

              <div
                role="tablist"
                aria-label="Sektör önizleme seçimi"
                className="inline-flex items-center flex-wrap gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 self-start"
              >
                {SECTOR_KEYS.map((key) => {
                  const active = selectedSector === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setSelectedSector(key);
                        setSelectedServiceIdx(0);
                        setChosenWalkthroughSlot('primary');
                      }}
                      className={cn(
                        'px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 whitespace-nowrap cursor-pointer',
                        active
                          ? 'bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-50 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-slate-100'
                      )}
                    >
                      {SECTOR_SHORT_LABELS[key]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-6 bg-[#F8FAFC] dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <span className="w-9 h-9 rounded-full bg-[#0F172A] dark:bg-emerald-500/20 dark:border dark:border-emerald-500/30 text-white dark:text-emerald-300 text-xs font-bold flex items-center justify-center shrink-0">
                      {activeTemplate.assistantInitials}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-100 leading-tight">
                        {activeTemplate.assistantTitle}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {activeTemplate.businessName} · {activeTemplate.workStart}–
                        {activeTemplate.workEnd}
                      </p>
                    </div>
                  </div>

                  <div
                    role="tablist"
                    aria-label="Sohbet adımı"
                    className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-x-auto max-w-full no-scrollbar"
                  >
                    {STAGE_TABS.map((stage) => {
                      const active = walkthroughStage === stage.id;
                      return (
                        <button
                          key={stage.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setWalkthroughStage(stage.id)}
                          className={cn(
                            'px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer',
                            active
                              ? 'bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950 font-semibold'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          )}
                        >
                          {stage.step}. {stage.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div
                  key={`${selectedSector}-${walkthroughStage}`}
                  className="wa-chat-surface rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3 min-h-[260px] flex flex-col justify-center animate-enter"
                >
                  <div className="flex justify-start">
                    <div className="max-w-[88%] rounded-xl rounded-tl-sm bg-white dark:bg-[#202C33] border border-slate-200/60 dark:border-white/5 px-3.5 py-2.5 shadow-2xs space-y-1">
                      <p className="text-xs text-slate-700 dark:text-[#E9EDEF] leading-relaxed">
                        {(activeTemplate.greetingMessage || '').replace(/\*\*/g, '')}
                      </p>
                      <div className="text-[10px] text-slate-400 dark:text-[#8696A0] text-right tabular-nums">
                        09:40
                      </div>
                    </div>
                  </div>

                  {(walkthroughStage === 'slots' ||
                    walkthroughStage === 'confirmed') && (
                    <>
                      <div className="flex justify-end">
                        <div className="max-w-[85%] rounded-xl rounded-tr-sm bg-[#D9FDD3] dark:bg-[#005C4B] px-3.5 py-2 shadow-2xs">
                          <p className="text-xs text-slate-900 dark:text-[#E9EDEF] leading-relaxed">
                            {activeScenario.clientPrompt}
                          </p>
                          <div className="flex items-center justify-end gap-1 text-[10px] text-slate-500 dark:text-[#E9EDEF]/70 mt-0.5 tabular-nums">
                            <span>09:41</span>
                            <CheckCheck
                              className="w-3 h-3 text-sky-500 dark:text-[#53BDEB]"
                              aria-hidden="true"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-start">
                        <div className="max-w-[88%] rounded-xl rounded-tl-sm bg-white dark:bg-[#202C33] border border-slate-200/60 dark:border-white/5 px-3.5 py-2.5 shadow-2xs">
                          <p className="text-xs text-slate-800 dark:text-[#E9EDEF] leading-relaxed tabular-nums">
                            {activeWalkthroughReply}
                          </p>
                          <div className="text-[10px] text-slate-400 dark:text-[#8696A0] text-right mt-0.5 tabular-nums">
                            09:41
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {walkthroughStage === 'confirmed' && (
                    <div className="flex justify-start">
                      <div className="w-full max-w-[88%] rounded-xl bg-emerald-50 dark:bg-[#112420] border border-emerald-200/90 dark:border-emerald-500/35 px-3.5 py-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-emerald-950 dark:text-emerald-200">
                            Randevunuz Onaylandı
                          </span>
                          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            Onaylı
                          </span>
                        </div>
                        <p className="text-[11px] text-emerald-900/90 dark:text-emerald-100/85 tabular-nums">
                          {primaryService.name} · Yarın {activeWalkthroughTime}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {walkthroughStage === 'welcome'
                      ? 'Sonraki adım: Danışan onayı ve saat talebi'
                      : walkthroughStage === 'slots'
                        ? 'Sonraki adım: Saati seçip takvime işle'
                        : 'Randevu tamamlandı — baştan izleyebilirsiniz'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setWalkthroughStage((prev) =>
                        prev === 'welcome'
                          ? 'slots'
                          : prev === 'slots'
                            ? 'confirmed'
                            : 'welcome'
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 text-xs font-semibold text-[#0F172A] dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {walkthroughStage === 'welcome'
                      ? 'Onayla ve Devam Et →'
                      : walkthroughStage === 'slots'
                        ? `${primaryStart} Seç →`
                        : 'Baştan İzle'}
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6 bg-[#F8FAFC] dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Tanımlı hizmetler (seçerek inceleyin)
                    </p>
                    <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                      Mola: {activeTemplate.bufferMinutes} dk
                    </span>
                  </div>

                  <div className="divide-y divide-slate-200/70 dark:divide-slate-800 border-y border-slate-200/70 dark:border-slate-800">
                    {activeTemplate.services.map((srv, idx) => {
                      const active = idx === selectedServiceIdx;
                      return (
                        <button
                          key={srv.id}
                          type="button"
                          onClick={() => setSelectedServiceIdx(idx)}
                          className={cn(
                            'w-full py-3 px-2.5 -mx-2.5 rounded-lg flex items-center justify-between gap-3 text-sm text-left transition-colors cursor-pointer',
                            active
                              ? 'bg-white dark:bg-slate-800/90 shadow-2xs'
                              : 'hover:bg-white/60 dark:hover:bg-slate-800/40'
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={cn(
                                'font-mono text-[11px] tabular-nums',
                                active
                                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                  : 'text-slate-400 dark:text-slate-500'
                              )}
                            >
                              0{idx + 1}
                            </span>
                            <span className="font-semibold text-[#0F172A] dark:text-slate-100 truncate">
                              {srv.name}
                            </span>
                          </div>
                          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                            {srv.durationMinutes} dk · {srv.mode}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-2">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Önerilen saatlerden birini seçin
                    </p>
                    <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2.5">
                      {(
                        [
                          { id: 'primary', range: dynamicPrimaryRange },
                          { id: 'alt', range: dynamicAltRange },
                        ] as const
                      ).map((opt) => {
                        const isChosen =
                          chosenWalkthroughSlot === opt.id &&
                          walkthroughStage === 'confirmed';
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setChosenWalkthroughSlot(opt.id);
                              setWalkthroughStage('confirmed');
                            }}
                            className={cn(
                              'rounded-xl border px-3 sm:px-3.5 py-2.5 text-left transition-all duration-150 hover:-translate-y-[1px] active:scale-[0.99] cursor-pointer',
                              isChosen
                                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-400 shadow-2xs'
                                : 'bg-white dark:bg-slate-900/80 border-slate-200/80 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                data-testid={`walkthrough-slot-${opt.id}`}
                                className="text-xs font-semibold text-[#0F172A] dark:text-slate-100 tabular-nums"
                              >
                                {opt.range}
                              </span>
                              <span
                                className={cn(
                                  'text-[11px] font-medium',
                                  isChosen
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-slate-400 dark:text-slate-500'
                                )}
                              >
                                {isChosen ? 'Onaylandı' : 'Seç'}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div
                    className={cn(
                      'rounded-xl border p-4 transition-all duration-200 space-y-2',
                      walkthroughStage === 'confirmed'
                        ? 'bg-emerald-50/85 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/35'
                        : 'bg-white dark:bg-slate-900/80 border-slate-200/80 dark:border-slate-800'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#0F172A] dark:text-slate-100 inline-flex items-center gap-1.5">
                        {primaryService.mode === 'Online' ? (
                          <Video
                            className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                        ) : (
                          <CalendarCheck2
                            className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                        )}
                        {walkthroughStage === 'confirmed'
                          ? 'Takvime İşlendi'
                          : 'Takvim Önizlemesi'}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {activeWalkthroughTime}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {walkthroughStage === 'confirmed'
                        ? `${primaryService.name} · İsim Gizli — Harici takvime yalnızca hizmet adı eklendi, danışan kaydı uzman panelinde açıldı.`
                        : `Danışan onayı alındığında ${primaryService.name} (${primaryService.durationMinutes} dk) için seçilen saat ayrılır ve takvim daveti hazırlanır.`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200/70 dark:border-slate-800">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Tüm hizmet adları, saatler ve uzman bilgileri panelden
                    özelleştirilebilir.
                  </span>
                  <button
                    type="button"
                    onClick={onEnterDemo}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    Bu şablonla başla
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <ValueCalculatorSection onOpenAuth={onOpenAuth} />
        <PricingSection onOpenAuth={onOpenAuth} />

        {/* HOW IT WORKS */}
        <section
          id="nasil-calisir"
          className="scroll-mt-20 max-w-[1200px] mx-auto px-4 sm:px-8 py-14 sm:py-18 lg:py-22 border-b border-slate-200/75 dark:border-slate-800/80"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-4 space-y-3">
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                Kurulum Süreci
              </p>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.025em] text-[#0F172A] dark:text-slate-50 font-display">
                Üç adımda canlıya geçin.
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Teknik ekip gerekmeden işletmenizi ekleyin, QR kartınızı indirin ve ilk
                randevuyu anında test edin.
              </p>
            </div>

            <ol className="lg:col-span-8 divide-y divide-slate-200/80 dark:divide-slate-800 border-t border-slate-200/80 dark:border-slate-800">
              {[
                {
                  step: '01',
                  title: 'Çalışma alanınızı açın ve kliniğinizi tanımlayın',
                  desc: 'Ücretsiz hesabınızı açın; hizmetlerinizi, seans sürelerinizi, mola aralıklarınızı ve asistan adını birkaç dakikada belirleyin.',
                },
                {
                  step: '02',
                  title: 'QR kartı ve WhatsApp bağlantılarını paylaşın',
                  desc: 'Masa QR kartını indirin, web sitenize WhatsApp randevu butonunu ekleyin veya cevapsız çağrı SMS bağlantısını paylaşın.',
                },
                {
                  step: '03',
                  title: 'Randevuları tek panelden yönetin',
                  desc: 'Onaylanan randevuları takviminizde takip edin, gerektiğinde sohbeti devralın ve 24 saat öncesi hatırlatmaları tek tıkla gönderin.',
                },
              ].map((item) => (
                <li
                  key={item.step}
                  className="py-6 sm:py-7 flex items-start gap-5 sm:gap-6"
                >
                  <span className="font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-400 pt-0.5 tabular-nums">
                    {item.step}
                  </span>
                  <div className="space-y-1.5">
                    <h3 className="text-base sm:text-lg font-bold tracking-tight text-[#0F172A] dark:text-slate-100 font-display">
                      {item.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <FaqSection />

        {/* FINALE CTA */}
        <section className="max-w-[1200px] mx-auto px-4 sm:px-8 pb-14 sm:pb-18 lg:pb-24">
          <div className="bg-obsidian-grid text-white border border-slate-800 dark:border-emerald-500/30 rounded-3xl p-7 sm:p-12 lg:p-14 flex flex-col lg:flex-row lg:items-center justify-between gap-8 shadow-2xl shadow-slate-950/15 dark:shadow-black/60">
            <div className="space-y-3 max-w-xl">
              <p className="text-xs font-semibold text-[#10B981]">
                3 Dakikada Hazır · Kredi Kartı Gerekmez
              </p>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.025em] text-white font-display leading-tight">
                Randevu trafiğinizi düzenli ve güvenli hale getirin.
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Seanslarınız bölünmeden her danışan mesajına anında dönün. Çalışma
                alanınızı hemen açıp kendi kliniğinizin WhatsApp randevu akışını canlı
                deneyin.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={onEnterDemo}
                className="px-6 py-3.5 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-slate-950 text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                Anında Ücretsiz Dene
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-5 py-3.5 rounded-xl border border-white/15 hover:border-white/30 bg-white/5 hover:bg-white/10 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Giriş Yap
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white dark:bg-[#0B1222] border-t border-slate-200/80 dark:border-slate-800/80">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#0F172A] dark:text-slate-100 font-display">
              Session Helper
            </span>
            <span aria-hidden="true">·</span>
            <span>Randevu Asistanı</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                {item.label}
              </a>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
