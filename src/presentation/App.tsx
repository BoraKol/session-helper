import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Check, Loader2, MailCheck, RotateCcw, Trash2 } from 'lucide-react';
import { appContainer } from '@/application/container';
import { AuthGate } from './components/auth/AuthGate';
import { AlertBanner } from './components/common/AlertBanner';
import { Toast } from './components/common/Toast';
import { LandingPage } from './components/landing/LandingPage';
import { QuickStartBanner } from './components/layout/QuickStartBanner';
import { WorkspaceHeader } from './components/layout/WorkspaceHeader';
import { useWorkspace } from './context/WorkspaceContext';

// Route/Tab-level code splitting for minimal initial bundle & low memory usage
const ClientSimulatorTab = lazy(
  () => import('./components/workspace/ClientSimulatorTab')
);
const PractitionerDashboardTab = lazy(
  () => import('./components/workspace/PractitionerDashboardTab')
);
const SmsReminderQueueTab = lazy(
  () => import('./components/workspace/SmsReminderQueueTab')
);
const MessageTemplatesTab = lazy(
  () => import('./components/workspace/MessageTemplatesTab')
);
const SetupWizardTab = lazy(
  () => import('./components/workspace/SetupWizardTab')
);
const PublicBookingPage = lazy(
  () => import('./components/public/PublicBookingPage')
);

function TabSkeleton() {
  return (
    <div className="flex flex-col lg:flex-row gap-6">
      <div className="w-full lg:w-[42%] h-[540px] rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 animate-pulse" />
      <div className="w-full lg:w-[58%] h-[500px] rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 animate-pulse" />
    </div>
  );
}

export default function App() {
  const [publicClinicCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('randevu') || params.get('klinik');
    return raw ? raw.trim().toLowerCase() : null;
  });

  if (publicClinicCode) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-dot-grid flex items-center justify-center p-6">
            <div className="w-8 h-8 rounded-full border-2 border-slate-200 dark:border-slate-700 border-t-[#10B981] animate-spin" />
          </div>
        }
      >
        <PublicBookingPage publicCode={publicClinicCode} />
      </Suspense>
    );
  }

  return <AuthenticatedWorkspaceApp />;
}

function readAuthRouteFromLocation(): {
  view: 'landing' | 'auth';
  mode: 'login' | 'register';
} {
  if (typeof window === 'undefined') {
    return { view: 'landing', mode: 'login' };
  }
  const params = new URLSearchParams(window.location.search);
  if (params.get('resetToken')) {
    return { view: 'auth', mode: 'login' };
  }
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (path === '/kayit') {
    return { view: 'auth', mode: 'register' };
  }
  if (path === '/giris') {
    return { view: 'auth', mode: 'login' };
  }
  return { view: 'landing', mode: 'login' };
}

function AuthenticatedWorkspaceApp() {
  const ws = useWorkspace();
  const [unauthView, setUnauthView] = useState<'landing' | 'auth'>(
    () => readAuthRouteFromLocation().view
  );
  const [authMode, setAuthMode] = useState<'login' | 'register'>(
    () => readAuthRouteFromLocation().mode
  );
  const [resetToken, setResetToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('resetToken');
  });
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [qrDownloaded, setQrDownloaded] = useState(false);
  const [resendSending, setResendSending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const verifyHandledRef = useRef(false);

  // Sync browser Back/Forward navigation between Landing (/) and Auth (/giris, /kayit)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const next = readAuthRouteFromLocation();
      setUnauthView(next.view);
      setAuthMode(next.mode);
      if (next.view === 'landing') {
        setSelectedPlan(null);
        setResetToken(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Keep URL clean at '/' once signed in to the workspace
  useEffect(() => {
    if (typeof window === 'undefined' || !ws.user || resetToken) return;
    const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
    if (path === '/giris' || path === '/kayit') {
      window.history.replaceState({}, '', '/');
    }
  }, [ws.user, resetToken]);

  function openAuthScreen(mode: 'login' | 'register', planName?: string) {
    setAuthMode(mode);
    setSelectedPlan(mode === 'register' ? (planName ?? null) : null);
    setUnauthView('auth');
    if (typeof window !== 'undefined') {
      const targetPath = mode === 'register' ? '/kayit' : '/giris';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ shView: 'auth', mode }, '', targetPath);
      }
      window.scrollTo({ top: 0 });
    }
  }

  function returnToLanding() {
    setSelectedPlan(null);
    setResetToken(null);
    setUnauthView('landing');
    if (typeof window !== 'undefined') {
      const state = window.history.state as { shView?: string } | null;
      if (state?.shView === 'auth') {
        window.history.back();
      } else if (window.location.pathname !== '/') {
        window.history.replaceState({}, '', '/');
      }
    }
  }

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  // Automatically confirm email verification link (?verifyToken=...) exactly once on load
  useEffect(() => {
    if (typeof window === 'undefined' || verifyHandledRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const verifyToken = params.get('verifyToken');
    const urlReset = params.get('resetToken');

    if (urlReset) {
      params.delete('resetToken');
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
      window.history.replaceState({}, '', nextUrl);
    }

    if (!verifyToken) return;
    verifyHandledRef.current = true;
    params.delete('verifyToken');
    const cleanedUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
    window.history.replaceState({}, '', cleanedUrl);

    void appContainer.backendStatus
      .requestJson<{ message?: string }>('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ action: 'confirm', token: verifyToken }),
      })
      .then((res) => {
        ws.notify(
          res.message || 'E-posta adresiniz başarıyla doğrulandı.',
          'success'
        );
        void ws.refreshUserSession();
      })
      .catch((err: unknown) => {
        ws.notify(
          err instanceof Error && err.message
            ? err.message
            : 'Doğrulama bağlantısı geçersiz veya süresi dolmuş.',
          'error'
        );
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!ws.authReady) {
    return (
      <>
        <div className="min-h-screen bg-dot-grid flex items-center justify-center p-6">
          <div className="w-8 h-8 rounded-full border-2 border-slate-200 dark:border-slate-700 border-t-[#10B981] animate-spin" />
        </div>
        <Toast
          message={ws.toastMessage}
          tone={ws.toastTone}
          toastKey={ws.toastKey}
          onDismiss={ws.clearToast}
        />
      </>
    );
  }

  if (!ws.user || Boolean(resetToken)) {
    if (unauthView === 'auth' || Boolean(resetToken)) {
      return (
        <>
          <AuthGate
            initialMode={authMode}
            initialResetToken={resetToken}
            selectedPlan={selectedPlan}
            storageMode={ws.storageMode}
            onResetComplete={() => setResetToken(null)}
            onBackToLanding={returnToLanding}
            onNotify={ws.notify}
          />
          <Toast
            message={ws.toastMessage}
            tone={ws.toastTone}
            toastKey={ws.toastKey}
            onDismiss={ws.clearToast}
          />
        </>
      );
    }
    return (
      <>
        <LandingPage
          onEnterDemo={() => void ws.enterDemo()}
          onOpenAuth={openAuthScreen}
        />
        <Toast
          message={ws.toastMessage}
          tone={ws.toastTone}
          toastKey={ws.toastKey}
          onDismiss={ws.clearToast}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-dot-grid text-slate-900 dark:text-slate-100">
      <a
        href="#top"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-3.5 focus:py-2 focus:rounded-xl focus:bg-[#0F172A] focus:text-white focus:text-xs focus:font-semibold focus:shadow-lg"
      >
        İçeriğe geç
      </a>
      <WorkspaceHeader
        user={ws.user}
        activeTab={ws.activeTab}
        activeBookingsCount={ws.activeBookingsCount}
        dueSmsCount={ws.dueSmsCount}
        onSelectTab={ws.setActiveTab}
        activeClinic={ws.activeClinic}
        savedProfiles={ws.savedProfiles}
        busy={ws.busy}
        onSwitchSector={(sector) => void ws.switchSector(sector)}
        onSelectSavedProfile={(profile) => void ws.selectSavedProfile(profile)}
        onOpenAddClinic={ws.openAddClinic}
        onResetDemo={() => void ws.resetDemoSession()}
        onUpgradeFromDemo={() => {
          void ws.logout();
          openAuthScreen('register');
        }}
        onLogout={() => {
          void ws.logout();
          setUnauthView('landing');
          if (typeof window !== 'undefined' && window.location.pathname !== '/') {
            window.history.replaceState({}, '', '/');
          }
        }}
      />

      <main
        id="top"
        className="flex-1 max-w-[1320px] w-full mx-auto px-3.5 sm:px-6 py-4 space-y-3"
      >
        {ws.errorBanner && (
          <AlertBanner
            message={ws.errorBanner}
            tone="error"
            onDismiss={ws.clearError}
          />
        )}

        {!ws.user.isDemo &&
          ws.emailEnabled &&
          ws.user.emailVerified === false && (
            <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200/90 dark:border-amber-500/30 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
                <MailCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Hesap güvenliği için <strong>{ws.user.email}</strong> adresinize
                  gönderilen doğrulama bağlantısına tıklayın.
                </span>
              </div>
              <button
                type="button"
                disabled={ws.busy || resendSending || resendCooldown > 0}
                onClick={() => {
                  setResendSending(true);
                  void ws.resendVerificationEmail().then((ok) => {
                    setResendSending(false);
                    if (ok) setResendCooldown(30);
                  });
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-900/10 dark:bg-amber-400/20 hover:bg-amber-900/15 dark:hover:bg-amber-400/30 text-amber-950 dark:text-amber-100 font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {resendSending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    Gönderiliyor...
                  </>
                ) : resendCooldown > 0 ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                    Gönderildi · Tekrar ({resendCooldown}s)
                  </>
                ) : (
                  'Doğrulama E-postasını Gönder'
                )}
              </button>
            </div>
          )}

        {ws.workspaceReady &&
          ws.activeClinic &&
          !onboardingDismissed &&
          (ws.savedProfiles.length === 0 ||
            ws.bookings.length === 0 ||
            !qrDownloaded) && (
            <QuickStartBanner
              hasSavedProfile={ws.savedProfiles.length > 0}
              hasBookings={ws.bookings.length > 0}
              hasDownloadedQr={qrDownloaded}
              onAddClinic={ws.openAddClinic}
              onSelectTab={ws.setActiveTab}
              onDismiss={() => setOnboardingDismissed(true)}
            />
          )}

        {!ws.workspaceReady || !ws.activeClinic ? (
          <TabSkeleton />
        ) : (
          <Suspense fallback={<TabSkeleton />}>
            <div key={ws.activeTab} className="animate-enter">
              {ws.activeTab === 'simulator' &&
                (ws.activeSession ? (
                  <ClientSimulatorTab
                    config={ws.activeClinic}
                    session={ws.activeSession}
                    bookings={ws.bookings}
                    busy={ws.busy}
                    onSendMessage={ws.sendClientMessage}
                    onTriggerEntry={ws.triggerEntry}
                    onPurgeSession={ws.purgeActiveSession}
                    onToggleTakeover={ws.toggleTakeover}
                    onSendPractitionerReply={ws.sendPractitionerReply}
                    onNotify={ws.notify}
                  />
                ) : (
                  <div className="max-w-xl mx-auto my-12 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl p-8 text-center space-y-5">
                    <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                      <Trash2 className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="text-base font-semibold text-[#0F172A] dark:text-slate-50">
                        Oturum ve randevu kayıtları kalıcı olarak silindi
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        KVKK veri silme talebi uygulandı. Sohbet geçmişi ve ilişkili
                        randevular kalıcı olarak kaldırıldı.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={ws.busy}
                      onClick={() => void ws.resetDemoSession()}
                      className="px-4 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      Yeni Sohbet Başlat
                    </button>
                  </div>
                ))}

              {ws.activeTab === 'practitioner' && (
                <PractitionerDashboardTab
                  config={ws.activeClinic}
                  sessions={ws.sessions}
                  activeSessionId={ws.activeSessionId}
                  bookings={ws.bookings}
                  auditLogs={ws.auditLogs}
                  busy={ws.busy}
                  onSelectSession={ws.selectSession}
                  onToggleTakeover={ws.toggleTakeover}
                  onSendPractitionerReply={ws.sendPractitionerReply}
                  onUpdateBookingStatus={ws.updateBookingStatus}
                  onCreateManualBooking={ws.createManualBooking}
                  onGoToSimulator={() => ws.setActiveTab('simulator')}
                  onOpenCalendarSettings={() => {
                    ws.setActiveTab('wizard');
                    window.setTimeout(() => {
                      document
                        .getElementById('calendar-sync-settings')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 120);
                  }}
                  onNotify={ws.notify}
                />
              )}

              {ws.activeTab === 'sms' && (
                <SmsReminderQueueTab
                  config={ws.activeClinic}
                  sessions={ws.sessions}
                  bookings={ws.bookings}
                  smsReminders={ws.smsReminders}
                  busy={ws.busy}
                  onDispatchSms={ws.dispatchSms}
                  onUpdateSmsStatus={ws.updateSmsStatus}
                  onToggleAuto24h={ws.toggleAuto24hSms}
                  onSeedSampleBookings={ws.seedSample24hBookings}
                  onOpenTemplates={() => ws.setActiveTab('templates')}
                  onGoToSimulator={() => ws.setActiveTab('simulator')}
                  onNotify={ws.notify}
                />
              )}

              {ws.activeTab === 'templates' && (
                <MessageTemplatesTab
                  config={ws.activeClinic}
                  busy={ws.busy}
                  onSaveConfig={ws.saveConfig}
                  onOpenSmsQueue={() => ws.setActiveTab('sms')}
                  onOpenSimulator={() => ws.setActiveTab('simulator')}
                  onNotify={ws.notify}
                />
              )}

              {ws.activeTab === 'wizard' && (
                <SetupWizardTab
                  config={ws.activeClinic}
                  savedProfiles={ws.savedProfiles}
                  bookings={ws.bookings}
                  createProfileSignal={ws.createProfileSignal}
                  isCloudAccount={
                    !ws.user.isDemo && ws.storageMode === 'neon-postgres'
                  }
                  busy={ws.busy}
                  onSaveConfig={ws.saveConfig}
                  onSwitchSector={(sector) => void ws.switchSector(sector)}
                  onMarkBookingsSynced={ws.markBookingsSynced}
                  onSelectSavedProfile={ws.selectSavedProfile}
                  onDeleteSavedProfile={(id) => void ws.deleteSavedProfile(id)}
                  onTestIntentInSimulator={ws.testIntentInSimulator}
                  onQrDownloaded={() => setQrDownloaded(true)}
                  onNotify={ws.notify}
                />
              )}
            </div>
          </Suspense>
        )}
      </main>

      <Toast
        message={ws.toastMessage}
        tone={ws.toastTone}
        toastKey={ws.toastKey}
        onDismiss={ws.clearToast}
      />
    </div>
  );
}
