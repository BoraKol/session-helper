import { useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronDown } from 'lucide-react';
import { calculateClinicImpact, ROI_BOUNDS } from '@/domain/services';
import { cn } from '@/presentation/utils/formatters';

interface CommercialAuthProps {
  onOpenAuth: (mode: 'login' | 'register', planName?: string) => void;
}

interface EditionOption {
  id: string;
  badge: string;
  name: string;
  subtitle: string;
  priceLabel: string;
  priceUnit: string;
  priceNote: string;
  featured?: boolean;
  ctaLabel: string;
  features: readonly string[];
}

const EDITION_OPTIONS: readonly EditionOption[] = [
  {
    id: 'ucretsiz',
    badge: 'Şimdi Aktif · Ücretsiz',
    name: 'Ücretsiz Açık Kullanım',
    subtitle:
      'Bireysel uzmanlar ve tüm özellikleri hemen canlı deneyimlemek isteyenler için.',
    priceLabel: '₺0',
    priceUnit: '/ süresiz ücretsiz',
    priceNote: 'Kredi kartı gerekmez · Anında bulut veya demo kullanımı',
    ctaLabel: 'Ücretsiz Hesap Oluştur',
    features: [
      '7/24 herkese açık danışan bilgi ve randevu linki',
      'Yazdırılabilir yüksek çözünürlüklü Masa QR kartı ve web sitesi butonu',
      'Çakışmasız takvim, Google ve Apple Takvim (.ics) davetleri',
      'Anında randevu onayı ve 24 saat öncesi otomatik e-posta hatırlatma',
      'Çoklu klinik profili, özel şablonlar ve tek tıkla SMS/WhatsApp hazırlığı',
      'İsimsiz takvim ve şifreli veri korumasıyla tam gizlilik',
    ],
  },
  {
    id: 'ozel-kurulum',
    badge: 'Anahtar Teslim · İsteğe Bağlı',
    name: 'Kliniğe Özel Kurulum & Özelleştirme',
    subtitle:
      'Kendi alan adıyla kurumsal yayına geçmek veya ek entegrasyon isteyen klinikler için.',
    priceLabel: 'Özel Teklif',
    priceUnit: '/ kurulum veya yıllık bakım',
    priceNote: 'Kliniğinizin ihtiyaçlarına göre kapsam ve teslim planlanır',
    featured: true,
    ctaLabel: 'Kurulum İçin İncele',
    features: [
      'Kendi alan adınızdan (örn. randevu@kliniginiz.com) otomatik e-posta gönderimi',
      'Resmi Meta WhatsApp Business API kurulumu ve canlı otomasyon',
      'İki yönlü Google Takvim senkronizasyonu ve haftalık özel çalışma/mola günleri',
      'Kliniğe özel alan adı, marka renkleri ve kurumsal kimlik uyarlaması',
      'Birebir kurulum desteği, ekip eğitimi ve isteğe bağlı kaynak kod teslimi',
    ],
  },
];

const COMMERCIAL_FAQS = [
  {
    id: 'whatsapp-number',
    question: 'Hangi özellikler hemen gerçek olarak çalışır, hangileri demo amaçlıdır?',
    answer:
      '7/24 herkese açık danışan bilgi ve randevu sayfası, yazdırılabilir Masa QR kartı, web sitesi butonu, hazır WhatsApp bağlantıları, randevu ve şablon kayıtlarınız, Google/Apple Takvim davetleri, anında onay ve 24 saat öncesi otomatik e-posta hatırlatmaları hemen gerçek olarak çalışır. Panel içindeki sohbet ekranı ve toplu SMS önizlemesi ise akışı güvenle test edebilmeniz için interaktif simülatör olarak sunulur.',
  },
  {
    id: 'natural-assistant',
    question: 'Danışanlar mevcut klinik WhatsApp numaram üzerinden mi ulaşır?',
    answer:
      'Evet. Numaranızı değiştirmenize gerek kalmaz. Kurulum ekranından aldığınız Masa QR kartı, Instagram profil bağlantısı ve web sitesi butonu danışanlarınızı doğrudan kendi WhatsApp hattınıza hazır randevu mesajıyla yönlendirir.',
  },
  {
    id: 'privacy-health',
    question: 'Danışanların sağlık bilgileri veya özel seans notları güvende mi?',
    answer:
      'Kesinlikle. Session Helper yalnızca randevu planlaması için çalışır; danışan tanı, ilaç veya sağlık detayı paylaşırsa bunu kaydetmeden kibarca ön görüşme sınırını hatırlatır. Harici takvim davetlerinde danışan adı yerine yalnızca hizmet adı yer alır ve danışan dilerse tek mesajla tüm kaydını sildirebilir.',
  },
  {
    id: 'no-show-reduction',
    question: 'Randevuya gelmeyen (no-show) danışan sayısını azaltmaya yardımcı oluyor mu?',
    answer:
      'Evet. Onaylanan her randevu için takvim daveti ve görüşme bağlantısı anında paylaşılır; ayrıca randevudan 24 saat önce otomatik hazırlanan hatırlatma mesajlarıyla unutulan seansları ve son dakika boşluklarını belirgin biçimde azaltır.',
  },
  {
    id: 'human-takeover',
    question: 'Asistan yanıt verirken istediğim an sohbeti devralabilir miyim?',
    answer:
      'Evet. Özel bir soruda Randevular panelinden tek bir anahtarla asistanı duraklatıp sohbete doğrudan kendi adınızla katılabilirsiniz. Görüşmeniz bittiğinde kontrolü yeniden asistana devretmeniz tek tık sürer.',
  },
  {
    id: 'quick-setup',
    question: 'Kurulum için teknik bilgi veya uzun bir eğitim gerekiyor mu?',
    answer:
      'Hayır. Kliniğinizin adını, hizmetlerinizi ve çalışma saatlerinizi girmeniz ortalama 3 dakika sürer. Google Takvim ve Apple Takvim ile ek bir uğraş olmadan uyumlu çalışır; hiçbir taahhüt olmadan hemen ücretsiz deneyebilirsiniz.',
  },
] as const;

export function ValueCalculatorSection({ onOpenAuth }: CommercialAuthProps) {
  const [dailySessions, setDailySessions] = useState<number>(
    ROI_BOUNDS.dailySessions.defaultValue
  );
  const [weeklyMissedMessages, setWeeklyMissedMessages] = useState<number>(
    ROI_BOUNDS.weeklyMissedMessages.defaultValue
  );

  const impact = useMemo(
    () => calculateClinicImpact(dailySessions, weeklyMissedMessages),
    [dailySessions, weeklyMissedMessages]
  );

  return (
    <section
      id="kazanc"
      className="scroll-mt-20 max-w-[1200px] mx-auto px-4 sm:px-8 py-14 sm:py-18 lg:py-22 border-b border-slate-200/75 dark:border-slate-800/80"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              Zaman ve Kazanç Hesabı
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.025em] text-[#0F172A] dark:text-slate-50 font-display leading-tight text-balance">
              Kliniğinize her ay ne kadar zaman kazandırır?
            </h2>
            <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-400 leading-relaxed max-w-[54ch]">
              Seans aralarında telefonla saat teyidi yapmak ve cevapsız kalan mesajlara
              geç dönmek hem vaktinizi hem de yeni danışanları kaybettirir. Kendi
              temponuzu seçerek tahmini kazanımı görün.
            </p>
          </div>

          <div className="bg-white dark:bg-[#0F172A] border border-slate-200/85 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6 shadow-xs dark:shadow-slate-950/40">
            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <label
                  htmlFor="roi-daily-sessions"
                  className="text-sm font-semibold text-[#0F172A] dark:text-slate-100"
                >
                  Günlük ortalama seans sayınız
                </label>
                <span className="text-base font-bold font-display text-[#0F172A] dark:text-emerald-400 tabular-nums shrink-0">
                  {dailySessions} seans
                </span>
              </div>
              <input
                id="roi-daily-sessions"
                type="range"
                min={ROI_BOUNDS.dailySessions.min}
                max={ROI_BOUNDS.dailySessions.max}
                step={1}
                value={dailySessions}
                onChange={(e) => setDailySessions(Number(e.target.value))}
                className="clinic-range w-full cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>{ROI_BOUNDS.dailySessions.min} seans/gün</span>
                <span>{ROI_BOUNDS.dailySessions.max} seans/gün</span>
              </div>
            </div>

            <div className="h-px bg-slate-200/75 dark:bg-slate-800" />

            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <label
                  htmlFor="roi-weekly-messages"
                  className="text-sm font-semibold text-[#0F172A] dark:text-slate-100"
                >
                  Seanstayken gelen haftalık mesaj sayısı
                </label>
                <span className="text-base font-bold font-display text-[#0F172A] dark:text-emerald-400 tabular-nums shrink-0">
                  {weeklyMissedMessages} mesaj
                </span>
              </div>
              <input
                id="roi-weekly-messages"
                type="range"
                min={ROI_BOUNDS.weeklyMissedMessages.min}
                max={ROI_BOUNDS.weeklyMissedMessages.max}
                step={1}
                value={weeklyMissedMessages}
                onChange={(e) => setWeeklyMissedMessages(Number(e.target.value))}
                className="clinic-range w-full cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>{ROI_BOUNDS.weeklyMissedMessages.min} mesaj/hafta</span>
                <span>{ROI_BOUNDS.weeklyMissedMessages.max} mesaj/hafta</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 bg-obsidian-grid text-white border border-slate-800 dark:border-emerald-500/25 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-7">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#10B981]">Tahmini Aylık Etki</p>
            <p className="text-sm text-slate-300">
              Randevu yazışma süresi ortalama 5 dakika ve anında dönüşle kurtarılan talep
              oranı %22 baz alınarak hesaplanır.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 py-5 border-y border-white/10">
            <div className="space-y-1">
              <p className="text-xs text-slate-400">Geri kazanılan süre</p>
              <p
                data-testid="roi-monthly-hours"
                className="text-3xl sm:text-4xl font-extrabold font-display tracking-tight text-white tabular-nums"
              >
                {impact.monthlyHoursSaved} saat
                <span className="text-sm font-medium text-slate-400"> / ay</span>
              </p>
              <p className="text-xs text-slate-400 tabular-nums">
                Haftada yaklaşık {impact.weeklyHoursSaved} saat yazışma yükü azalır
              </p>
            </div>

            <div className="space-y-1">
              <p className="text-xs text-slate-400">Kaçırılmayan yeni randevu</p>
              <p
                data-testid="roi-recovered-bookings"
                className="text-3xl sm:text-4xl font-extrabold font-display tracking-tight text-[#10B981] tabular-nums"
              >
                +{impact.monthlyRecoveredBookings} randevu
                <span className="text-sm font-medium text-slate-400"> / ay</span>
              </p>
              <p className="text-xs text-slate-400">
                Seans sırasında beklemeden onaylanan talepler
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-slate-300 max-w-[34ch] leading-relaxed">
              Kendi kliniğinizde gerçek randevu akışını denemek için kredi kartı veya
              teknik kurulum gerekmez.
            </p>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="px-5 py-3 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Ücretsiz Deneyin
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

export function PricingSection({ onOpenAuth }: CommercialAuthProps) {
  return (
    <section
      id="fiyatlandirma"
      className="scroll-mt-20 bg-white dark:bg-[#0B1222] border-b border-slate-200/75 dark:border-slate-800/80"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-8 py-14 sm:py-18 lg:py-24 space-y-10">
        <div className="max-w-2xl space-y-2.5">
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            Kullanım ve Kurulum Seçenekleri
          </p>
          <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.025em] text-[#0F172A] dark:text-slate-50 font-display leading-tight text-balance">
            Hemen ücretsiz kullanın; dilerseniz kliniğinize özel canlıya alalım.
          </h2>
          <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-400 leading-relaxed">
            Tüm temel randevu, QR ve 7/24 danışan asistanı özellikleri kredi kartı
            gerekmeden açıktır. Kendi alan adıyla özel kurulum isteyen klinikler için
            anahtar teslim destek sağlanır.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch max-w-5xl">
          {EDITION_OPTIONS.map((option) => {
            const isDark = Boolean(option.featured);

            return (
              <article
                key={option.id}
                className={cn(
                  'rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-7 border transition-all duration-150',
                  isDark
                    ? 'bg-obsidian-grid text-white border-slate-800 dark:border-emerald-500/40 shadow-2xl shadow-slate-950/15 dark:shadow-black/50 hover:border-emerald-500/60'
                    : 'bg-[#F8FAFC] dark:bg-[#0F172A] text-[#0F172A] dark:text-slate-100 border-slate-200/85 dark:border-slate-800 hover:-translate-y-[2px] hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-md hover:shadow-slate-900/[0.04]'
                )}
              >
                <div className="space-y-6">
                  <div className="space-y-2">
                    <span
                      className={cn(
                        'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold',
                        isDark
                          ? 'bg-emerald-500/15 text-[#10B981] border border-emerald-500/30'
                          : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30'
                      )}
                    >
                      {option.badge}
                    </span>
                    <h3
                      className={cn(
                        'text-xl sm:text-2xl font-bold font-display tracking-tight pt-1',
                        isDark ? 'text-white' : 'text-[#0F172A] dark:text-slate-50'
                      )}
                    >
                      {option.name}
                    </h3>
                    <p
                      className={cn(
                        'text-xs sm:text-[13px] leading-relaxed',
                        isDark ? 'text-slate-300' : 'text-slate-600 dark:text-slate-400'
                      )}
                    >
                      {option.subtitle}
                    </p>
                  </div>

                  <div
                    className={cn(
                      'pb-6 border-b space-y-1.5',
                      isDark
                        ? 'border-white/10'
                        : 'border-slate-200/85 dark:border-slate-800'
                    )}
                  >
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span
                        data-testid={`price-${option.id}`}
                        className={cn(
                          'text-3xl sm:text-4xl font-extrabold font-display tracking-tight tabular-nums',
                          isDark ? 'text-white' : 'text-[#0F172A] dark:text-slate-50'
                        )}
                      >
                        {option.priceLabel}
                      </span>
                      <span
                        className={cn(
                          'text-xs font-medium',
                          isDark ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'
                        )}
                      >
                        {option.priceUnit}
                      </span>
                    </div>
                    <p
                      className={cn(
                        'text-[11.5px]',
                        isDark ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'
                      )}
                    >
                      {option.priceNote}
                    </p>
                  </div>

                  <ul className="space-y-3">
                    {option.features.map((feat) => (
                      <li
                        key={feat}
                        className={cn(
                          'flex items-start gap-2.5 text-xs sm:text-[13px] leading-relaxed',
                          isDark ? 'text-slate-200' : 'text-slate-700 dark:text-slate-300'
                        )}
                      >
                        <Check
                          className={cn(
                            'w-4 h-4 shrink-0 mt-0.5',
                            isDark
                              ? 'text-[#10B981]'
                              : 'text-emerald-600 dark:text-emerald-400'
                          )}
                          aria-hidden="true"
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenAuth('register', option.name)}
                  className={cn(
                    'w-full py-3 px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer whitespace-nowrap',
                    isDark
                      ? 'bg-[#10B981] hover:bg-emerald-400 text-slate-950 font-bold'
                      : 'bg-[#0F172A] hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border dark:border-slate-700 text-white'
                  )}
                >
                  {option.ctaLabel}
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </article>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400 pt-1">
          <span>Anında canlı demo</span>
          <span aria-hidden="true">·</span>
          <span>Kredi kartı gerekmez</span>
          <span aria-hidden="true">·</span>
          <span>Kurulum 3 dakika</span>
          <span aria-hidden="true">·</span>
          <span>Taahhütsüz kullanım</span>
        </div>
      </div>
    </section>
  );
}

export function FaqSection() {
  const [openId, setOpenId] = useState<string | null>(COMMERCIAL_FAQS[0].id);

  return (
    <section
      id="sss"
      className="scroll-mt-20 max-w-[1200px] mx-auto px-4 sm:px-8 py-14 sm:py-18 lg:py-22"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-4 space-y-3">
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            Sık Sorulan Sorular
          </p>
          <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.025em] text-[#0F172A] dark:text-slate-50 font-display leading-tight text-balance">
            Karar vermeden önce merak edilenler.
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Klinik sahipleri ve uzmanların geçiş sürecinde en sık sorduğu konuları açıkça
            yanıtladık.
          </p>
        </div>

        <div className="lg:col-span-8 divide-y divide-slate-200/85 dark:divide-slate-800 border-y border-slate-200/85 dark:border-slate-800">
          {COMMERCIAL_FAQS.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div key={item.id} className="py-1">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`faq-panel-${item.id}`}
                  onClick={() => setOpenId(isOpen ? null : item.id)}
                  className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer group"
                >
                  <span className="text-sm sm:text-base font-semibold text-[#0F172A] dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                    {item.question}
                  </span>
                  <ChevronDown
                    className={cn(
                      'w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 transition-transform duration-200',
                      isOpen && 'rotate-180 text-emerald-600 dark:text-emerald-400'
                    )}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div
                    id={`faq-panel-${item.id}`}
                    className="pb-5 pr-4 sm:pr-8 text-sm text-slate-600 dark:text-slate-300 leading-relaxed animate-enter"
                  >
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
