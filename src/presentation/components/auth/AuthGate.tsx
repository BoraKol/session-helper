import { useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { appContainer } from '@/application/container';
import type { StorageMode } from '@/domain/ports';
import { cn } from '@/presentation/utils/formatters';
import { AlertBanner } from '../common/AlertBanner';
import { BrandMark } from '../common/BrandMark';
import { ThemeToggle } from '../common/ThemeToggle';

interface AuthGateProps {
  initialMode?: 'login' | 'register';
  selectedPlan?: string | null;
  storageMode?: StorageMode;
  onBackToLanding?: () => void;
}

const EDITORIAL_PILLARS = [
  {
    index: '01',
    title: '7/24 Akıllı Karşılama (Ücretsiz & Yerel)',
    detail:
      'Harici ücretli API gerekmeden yazılı ve sesli mesajlardan çalışma saatlerinize göre anında saat önerisi.',
  },
  {
    index: '02',
    title: 'İsimsiz Takvim ve AES-256-GCM Gizlilik',
    detail:
      'Danışan adları tarayıcınızda şifrelenir; harici takvim davetlerinde yalnızca hizmet adı görünür.',
  },
  {
    index: '03',
    title: 'Anında Kalıcı Silme (KVKK Madde 7)',
    detail:
      'Danışan talebiyle sohbet, randevu ve SMS kayıtları tek tıkla tamamen temizlenir.',
  },
] as const;

export function AuthGate({
  initialMode = 'login',
  selectedPlan,
  storageMode = 'local-browser',
  onBackToLanding,
}: AuthGateProps) {
  const isCloudDb = storageMode === 'neon-postgres';
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const passwordStrength =
    password.length === 0
      ? 0
      : password.length < 6
        ? 1
        : password.length >= 10 && /[0-9]/.test(password)
          ? 3
          : 2;

  async function handleDemoEntry() {
    setBusy(true);
    setErrorText(null);
    try {
      await appContainer.authRepository.loginAsDemo();
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : 'Demo oturumu başlatılamadı.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorText(null);
    setBusy(true);
    try {
      if (mode === 'register') {
        await appContainer.authRepository.register({
          email,
          password,
          displayName: fullName,
        });
      } else {
        await appContainer.authRepository.login({ email, password });
      }
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : 'Kimlik doğrulama başarısız oldu.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#070D19] flex flex-col lg:flex-row">
      {/* Left Editorial Studio Panel */}
      <aside className="hidden lg:flex lg:w-[46%] xl:w-[44%] relative bg-obsidian-grid text-white flex-col justify-between p-10 xl:p-14 overflow-hidden border-r border-slate-800/80">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-[#0B1120]/70 via-transparent to-emerald-950/35 pointer-events-none"
        />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight font-display">
            <BrandMark variant="glass" />
            Session Helper
          </div>

          {onBackToLanding && (
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Tanıtım sayfası
            </button>
          )}
        </div>

        <div className="relative z-10 space-y-8 max-w-md my-auto py-10">
          <div className="space-y-3">
            <h1 className="text-3xl xl:text-[36px] font-extrabold tracking-[-0.03em] leading-[1.08] font-display text-white">
              Randevu trafiğiniz tek bir{' '}
              <span className="text-[#10B981]">sakin çalışma alanında.</span>
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Kliniğinizi birkaç dakikada ekleyin, WhatsApp randevu akışını test
              edin ve tüm kayıtlarınızı ücretsiz yerel çalışma alanınızda yönetin.
            </p>
          </div>

          <div className="divide-y divide-white/10 border-t border-white/10">
            {EDITORIAL_PILLARS.map((item) => (
              <div key={item.index} className="py-4 flex items-start gap-4">
                <span className="font-mono text-xs font-semibold text-[#10B981] pt-0.5 tabular-nums">
                  {item.index}
                </span>
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-white">{item.title}</p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400 flex items-center gap-2">
          <span>Session Helper</span>
          <span aria-hidden="true">·</span>
          <span>%100 Ücretsiz & Sıfır Dış API</span>
        </div>
      </aside>

      {/* Right Interactive Auth Surface */}
      <main className="relative flex-1 bg-dot-grid flex flex-col items-center justify-center px-4 py-8 sm:px-8 sm:py-10">
        <div className="hidden lg:block absolute top-6 right-6 z-10">
          <ThemeToggle variant="segmented" />
        </div>

        <div className="w-full max-w-[430px] space-y-5 animate-enter">
          {/* Mobile Bar */}
          <div className="flex lg:hidden items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 text-base font-bold font-display text-[#0F172A] dark:text-slate-50">
              <BrandMark size="sm" />
              Session Helper
            </div>
            <div className="flex items-center gap-2">
              <ThemeToggle variant="compact" />
              {onBackToLanding && (
                <button
                  type="button"
                  onClick={onBackToLanding}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  Tanıtım
                </button>
              )}
            </div>
          </div>

          <div className="w-full bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-900/[0.05] dark:shadow-black/50 p-6 sm:p-8 space-y-5">
            {/* Instant Free Demo CTA */}
            <button
              type="button"
              disabled={busy}
              onClick={handleDemoEntry}
              className="w-full h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400 active:scale-[0.99] text-white dark:text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-2 transition-all shadow-sm cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              Anında Ücretsiz Demo Çalışma Alanını Aç
            </button>

            <div className="flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
              <span className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
              <span>
                {isCloudDb
                  ? 'veya bulut hesabınız ile (Neon DB)'
                  : 'veya kişisel hesabınız ile'}
              </span>
              <span className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
            </div>

            {/* Segmented Mode Switcher */}
            <div className="space-y-3.5">
              <div
                role="tablist"
                aria-label="Hesap modu"
                className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => {
                    setMode('login');
                    setErrorText(null);
                  }}
                  className={cn(
                    'py-2 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap',
                    mode === 'login'
                      ? 'bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-50 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  )}
                >
                  Giriş Yap
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
                  onClick={() => {
                    setMode('register');
                    setErrorText(null);
                  }}
                  className={cn(
                    'py-2 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap',
                    mode === 'register'
                      ? 'bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-50 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  )}
                >
                  Hesap Oluştur
                </button>
              </div>

              <div className="space-y-1">
                <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[#0F172A] dark:text-slate-50 font-display">
                  {mode === 'login'
                    ? 'Çalışma alanınıza giriş yapın'
                    : isCloudDb
                      ? 'Ücretsiz bulut hesabınızı oluşturun'
                      : 'Ücretsiz hesabınızı oluşturun'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {mode === 'login'
                    ? 'Klinik ayarlarınıza ve randevu takviminize kaldığınız yerden devam edin.'
                    : isCloudDb
                      ? 'Ücretsiz Neon PostgreSQL bulut veritabanında şifreli saklanır; tüm cihazlarınızda senkronize olur.'
                      : 'Verileriniz tarayıcınızda şifreli saklanır; Vercel üzerinde Neon DB bağlandığında otomatik buluta geçer.'}
                </p>
                {mode === 'register' && selectedPlan && (
                  <div
                    data-testid="auth-selected-plan"
                    className="pt-1 text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-50/80 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <span>
                      Seçili paket:{' '}
                      <strong className="font-semibold text-[#0F172A] dark:text-white">
                        {selectedPlan}
                      </strong>
                    </span>
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      Ücretsiz mod
                    </span>
                  </div>
                )}
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-fullname"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Ad Soyad
                  </label>
                  <div className="relative">
                    <UserIcon
                      className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-fullname"
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Adınız ve soyadınız"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 transition-colors"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  E-posta adresi
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ornek@klinik.com"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Şifre
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={
                      mode === 'register' ? 'new-password' : 'current-password'
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="En az 6 karakter"
                    className="w-full h-11 pl-10 pr-10 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 transition-colors"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {mode === 'register' && password.length > 0 && (
                  <div className="mt-2 space-y-1">
                    <div className="grid grid-cols-3 gap-1.5">
                      {[1, 2, 3].map((level) => (
                        <span
                          key={level}
                          className={cn(
                            'h-1 rounded-full transition-colors',
                            passwordStrength >= level
                              ? passwordStrength === 1
                                ? 'bg-amber-400'
                                : 'bg-[#10B981]'
                              : 'bg-slate-200 dark:bg-slate-700'
                          )}
                        />
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {passwordStrength === 1
                        ? 'En az 6 karakter girin'
                        : passwordStrength === 2
                          ? 'Uygun şifre uzunluğu'
                          : 'Güçlü şifre'}
                    </p>
                  </div>
                )}
              </div>

              {errorText && <AlertBanner message={errorText} tone="error" />}

              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 px-4 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border dark:border-slate-700 active:scale-[0.99] text-white text-xs font-semibold transition-all cursor-pointer disabled:opacity-60"
              >
                {busy
                  ? 'İşleniyor...'
                  : mode === 'login'
                    ? 'E-posta ile Giriş Yap'
                    : isCloudDb
                      ? 'Ücretsiz Bulut Hesabı Oluştur'
                      : 'Ücretsiz Hesap Oluştur'}
              </button>
            </form>

            <div className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              <ShieldCheck
                className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                {isCloudDb
                  ? 'Oturumunuz HttpOnly imzalı çerezle korunur; danışan adları Neon PostgreSQL veritabanına AES-256-GCM şifreli olarak yazılır.'
                  : 'Verileriniz AES-256-GCM şifreleme ile korunur; Vercel üzerinde Neon PostgreSQL bağlandığında tüm cihazlarınızda senkronize olur.'}
              </span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
