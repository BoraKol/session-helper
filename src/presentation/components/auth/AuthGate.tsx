import { useEffect, useState } from 'react';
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
  initialResetToken?: string | null;
  selectedPlan?: string | null;
  storageMode?: StorageMode;
  onResetComplete?: () => void;
  onBackToLanding?: () => void;
  onNotify?: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

const EDITORIAL_PILLARS = [
  {
    index: '01',
    title: '7/24 Akıllı Karşılama',
    detail:
      'Yazılı ve sesli mesajlardan çalışma saatlerinize göre anında en uygun saat önerisi.',
  },
  {
    index: '02',
    title: 'İsimsiz Takvim ve KVKK Gizliliği',
    detail:
      'Danışan bilgileriniz şifreli alanda korunur; harici takvim davetlerinde yalnızca hizmet adı görünür.',
  },
  {
    index: '03',
    title: 'Anında Kalıcı Silme',
    detail:
      'Danışan talebiyle sohbet, randevu ve hatırlatma kayıtları tek tıkla tamamen temizlenir.',
  },
] as const;

export function AuthGate({
  initialMode = 'login',
  initialResetToken,
  selectedPlan,
  storageMode = 'local-browser',
  onResetComplete,
  onBackToLanding,
  onNotify,
}: AuthGateProps) {
  const isCloudDb = storageMode === 'neon-postgres';
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>(
    initialResetToken ? 'reset' : initialMode
  );
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [forgotCooldown, setForgotCooldown] = useState(0);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [infoText, setInfoText] = useState<string | null>(null);

  useEffect(() => {
    if (initialResetToken) {
      setMode('reset');
      setErrorText(null);
      setErrorCode(null);
      setInfoText(null);
    } else {
      setMode((prev) =>
        prev === 'forgot' || prev === 'reset' ? prev : initialMode
      );
    }
  }, [initialMode, initialResetToken]);

  useEffect(() => {
    if (forgotCooldown <= 0) return;
    const t = window.setTimeout(() => setForgotCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [forgotCooldown]);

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
    setErrorCode(null);
    setInfoText(null);
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = fullName.trim();
    const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);

    if (mode === 'forgot') {
      if (!isValidEmail) {
        setErrorText('Lütfen geçerli bir e-posta adresi girin.');
        return;
      }
    } else if (mode === 'reset') {
      if (!initialResetToken || initialResetToken.trim().length < 20) {
        setErrorText(
          'Şifre sıfırlama bağlantısı geçersiz veya süresi dolmuş. Yeni bağlantı isteyebilirsiniz.'
        );
        setErrorCode('INVALID_TOKEN');
        return;
      }
      if (password.length < 6) {
        setErrorText('Yeni şifreniz en az 6 karakter olmalıdır.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorText('Girdiğiniz şifreler eşleşmiyor. Lütfen kontrol edin.');
        return;
      }
    } else if (mode === 'register') {
      if (trimmedName.length < 2) {
        setErrorText('Lütfen adınızı ve soyadınızı girin.');
        return;
      }
      if (!isValidEmail) {
        setErrorText('Lütfen geçerli bir e-posta adresi girin.');
        return;
      }
      if (password.length < 6) {
        setErrorText('Şifreniz en az 6 karakter olmalıdır.');
        return;
      }
    } else {
      if (!isValidEmail) {
        setErrorText('Lütfen geçerli bir e-posta adresi girin.');
        return;
      }
      if (!password) {
        setErrorText('Lütfen şifrenizi girin.');
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'forgot') {
        const res = await appContainer.backendStatus.requestJson<{
          message?: string;
        }>('/api/auth/password-reset', {
          method: 'POST',
          body: JSON.stringify({ action: 'request', email: trimmedEmail }),
        });
        const msg =
          res.message ||
          'Bu e-posta adresine kayıtlı bir hesap varsa şifre sıfırlama bağlantısı gönderildi.';
        setInfoText(msg);
        setForgotCooldown(30);
        onNotify?.(msg, 'success');
      } else if (mode === 'reset') {
        const res = await appContainer.backendStatus.requestJson<{
          message?: string;
        }>('/api/auth/password-reset', {
          method: 'POST',
          body: JSON.stringify({
            action: 'confirm',
            token: initialResetToken || '',
            newPassword: password,
          }),
        });
        const msg =
          res.message ||
          'Şifreniz güncellendi. Yeni şifrenizle giriş yapabilirsiniz.';
        await appContainer.authRepository.logout().catch(() => {});
        setPassword('');
        setConfirmPassword('');
        setMode('login');
        setInfoText(msg);
        onNotify?.(msg, 'success');
        onResetComplete?.();
      } else if (mode === 'register') {
        await appContainer.authRepository.register({
          email: trimmedEmail,
          password,
          displayName: trimmedName,
        });
        onNotify?.(
          isCloudDb
            ? 'Hesabınız oluşturuldu! Hoş geldiniz.'
            : 'Yerel çalışma alanınız oluşturuldu! Hoş geldiniz.',
          'success'
        );
      } else {
        await appContainer.authRepository.login({
          email: trimmedEmail,
          password,
        });
        onNotify?.('Giriş yapıldı. Hoş geldiniz!', 'success');
      }
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
          ? err.code
          : null;
      setErrorCode(code);
      setErrorText(
        err instanceof Error ? err.message : 'İşlem tamamlanamadı.'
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
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight font-display text-white hover:opacity-90 transition-opacity cursor-pointer"
          >
            <BrandMark variant="glass" />
            Session Helper
          </button>
        </div>

        <div className="relative z-10 space-y-8 max-w-md my-auto py-10">
          <div className="space-y-3">
            <h1 className="text-3xl xl:text-[36px] font-extrabold tracking-[-0.03em] leading-[1.08] font-display text-white">
              Randevu trafiğiniz tek bir{' '}
              <span className="text-[#10B981]">sakin çalışma alanında.</span>
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Kliniğinizi birkaç dakikada ekleyin, WhatsApp randevu akışını canlı
              deneyin ve tüm danışan takviminizi tek panelden yönetin.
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
          <span>KVKK Uyumlu Klinik Asistanı</span>
        </div>
      </aside>

      {/* Right Interactive Auth Surface */}
      <main className="relative flex-1 bg-dot-grid flex flex-col items-center justify-center px-4 py-8 sm:px-8 sm:py-10">
        {onBackToLanding && (
          <div className="hidden lg:block absolute top-6 left-6 z-10">
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900/90 hover:bg-white dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white shadow-xs transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Ana sayfaya dön
            </button>
          </div>
        )}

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
            {(mode === 'login' || mode === 'register') && (
              <>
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
                  <span>veya e-posta hesabınız ile</span>
                  <span className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
                </div>
              </>
            )}

            {/* Segmented Mode Switcher */}
            <div className="space-y-3.5">
              {(mode === 'login' || mode === 'register') && (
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
                      setInfoText(null);
                      if (typeof window !== 'undefined') {
                        window.history.replaceState(
                          window.history.state,
                          '',
                          '/giris'
                        );
                      }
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
                      setInfoText(null);
                      if (typeof window !== 'undefined') {
                        window.history.replaceState(
                          window.history.state,
                          '',
                          '/kayit'
                        );
                      }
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
              )}

              <div className="space-y-1">
                <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[#0F172A] dark:text-slate-50 font-display">
                  {mode === 'login'
                    ? 'Çalışma alanınıza giriş yapın'
                    : mode === 'register'
                      ? 'Ücretsiz klinik hesabınızı oluşturun'
                      : mode === 'forgot'
                        ? 'Şifrenizi sıfırlayın'
                        : 'Yeni şifrenizi belirleyin'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {mode === 'login'
                    ? 'Klinik ayarlarınıza ve randevu takviminize kaldığınız yerden devam edin.'
                    : mode === 'register'
                      ? isCloudDb
                        ? 'Klinik ayarlarınız ve randevularınız güvenle saklanır; tüm cihazlarınızdan erişebilirsiniz.'
                        : 'Kredi kartı gerekmeden hemen başlayın; kliniğinizi birkaç dakikada kurun.'
                      : mode === 'forgot'
                        ? 'Kayıtlı e-posta adresinizi yazın; 30 dakika geçerli sıfırlama bağlantısını hemen gönderelim.'
                        : 'Hesabınız için en az 6 karakterlik yeni bir şifre girin.'}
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
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-sm sm:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 transition-colors"
                    />
                  </div>
                </div>
              )}

              {mode !== 'reset' && (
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
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-sm sm:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 transition-colors"
                    />
                  </div>
                </div>
              )}

              {mode !== 'forgot' && (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {mode === 'reset' ? 'Yeni Şifre' : 'Şifre'}
                    </label>
                    {mode === 'login' && isCloudDb && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('forgot');
                          setErrorText(null);
                          setInfoText(null);
                        }}
                        className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Şifremi unuttum
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={
                        mode === 'register' || mode === 'reset'
                          ? 'new-password'
                          : 'current-password'
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="En az 6 karakter"
                      className="w-full h-11 pl-10 pr-10 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-sm sm:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 transition-colors"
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

                  {(mode === 'register' || mode === 'reset') &&
                    password.length > 0 && (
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
              )}

              {mode === 'reset' && (
                <div>
                  <label
                    htmlFor="auth-password-confirm"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Yeni Şifre (Tekrar)
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-password-confirm"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Yeni şifrenizi tekrar girin"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-sm sm:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 transition-colors"
                    />
                  </div>
                </div>
              )}

              {errorText && (
                <div className="space-y-1.5">
                  <AlertBanner message={errorText} tone="error" />
                  {mode === 'register' &&
                    (errorCode === 'EMAIL_EXISTS' ||
                      errorText.toLocaleLowerCase('tr-TR').includes('zaten var')) && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('login');
                          setErrorText(null);
                          setErrorCode(null);
                        }}
                        className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Bu e-posta ile giriş yap →
                      </button>
                    )}
                  {mode === 'reset' && errorCode === 'INVALID_TOKEN' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setPassword('');
                        setConfirmPassword('');
                        setErrorText(null);
                        setErrorCode(null);
                        onResetComplete?.();
                      }}
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Yeni sıfırlama bağlantısı iste →
                    </button>
                  )}
                </div>
              )}
              {infoText && <AlertBanner message={infoText} tone="info" />}

              <button
                type="submit"
                disabled={busy || (mode === 'forgot' && forgotCooldown > 0)}
                className="w-full h-11 px-4 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border dark:border-slate-700 active:scale-[0.99] text-white text-xs font-semibold transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {busy
                  ? 'İşleniyor...'
                  : mode === 'login'
                    ? 'E-posta ile Giriş Yap'
                    : mode === 'register'
                      ? 'Ücretsiz Hesap Oluştur'
                      : mode === 'forgot'
                        ? forgotCooldown > 0
                          ? `Tekrar gönder (${forgotCooldown}s)`
                          : 'Sıfırlama Bağlantısı Gönder'
                        : 'Yeni Şifreyi Kaydet'}
              </button>

              {(mode === 'forgot' || mode === 'reset') && (
                <button
                  type="button"
                  onClick={() => {
                    const wasReset = mode === 'reset';
                    setMode('login');
                    setPassword('');
                    setConfirmPassword('');
                    setErrorText(null);
                    setInfoText(null);
                    if (wasReset) {
                      onResetComplete?.();
                    }
                  }}
                  className="w-full text-center text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                >
                  Giriş ekranına dön
                </button>
              )}
            </form>

            <div className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              <ShieldCheck
                className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Hesabınız ve danışan kayıtlarınız KVKK uyumlu şifreli alanda korunur;
                izniniz olmadan üçüncü taraflarla paylaşılmaz.
              </span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
