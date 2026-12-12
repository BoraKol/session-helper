import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { appContainer } from '@/application/container';
import type { ToastTone } from '../components/common/Toast';
import type {
  AuditLogEntry,
  BookingRecord,
  BusinessConfig,
  ChatSession,
  EntryIntentCode,
  SectorKey,
  SmsDispatchMode,
  SmsQueueItem,
  SmsReminderRecord,
  StoredClinicProfile,
  UserAccount,
  VoiceNoteMeta,
  WorkspaceSnapshot,
} from '@/domain/entities';
import type { AiRuntimeStatus, StorageMode } from '@/domain/ports';
import { DEMO_SESSION_ID } from '@/application/workspace-initializer';
import { buildSmsReminderQueue, presetClinicId } from '@/domain/services';

export type WorkspaceTab =
  | 'simulator'
  | 'practitioner'
  | 'sms'
  | 'templates'
  | 'wizard';

interface WorkspaceContextValue {
  authReady: boolean;
  user: UserAccount | null;
  workspaceReady: boolean;
  busy: boolean;
  workerMode: 'worker' | 'main-fallback';
  storageMode: StorageMode;
  aiStatus: AiRuntimeStatus;
  emailEnabled: boolean;
  activeTab: WorkspaceTab;
  setActiveTab: (tab: WorkspaceTab) => void;
  createProfileSignal: number;
  openAddClinic: () => void;
  clinics: StoredClinicProfile[];
  savedProfiles: StoredClinicProfile[];
  activeClinic: StoredClinicProfile | null;
  sessions: ChatSession[];
  activeSessionId: string;
  activeSession: ChatSession | null;
  bookings: BookingRecord[];
  smsReminders: SmsReminderRecord[];
  auditLogs: AuditLogEntry[];
  errorBanner: string | null;
  clearError: () => void;
  toastMessage: string | null;
  toastTone: ToastTone;
  toastKey: number;
  clearToast: () => void;
  notify: (message: string, tone?: ToastTone) => void;
  activeBookingsCount: number;
  dueSmsCount: number;
  enterDemo: () => Promise<void>;
  logout: () => Promise<void>;
  switchSector: (sector: SectorKey) => Promise<void>;
  selectSavedProfile: (profile: BusinessConfig) => Promise<void>;
  deleteSavedProfile: (profileId: string) => Promise<void>;
  saveConfig: (nextConfig: BusinessConfig) => Promise<void>;
  selectSession: (sessionId: string) => Promise<void>;
  sendClientMessage: (text: string, voiceNote?: VoiceNoteMeta) => Promise<void>;
  resetDemoSession: () => Promise<void>;
  triggerEntry: (intentCode: EntryIntentCode) => Promise<void>;
  testIntentInSimulator: (
    intentCode: EntryIntentCode,
    preparedConfig: BusinessConfig
  ) => Promise<void>;
  purgeActiveSession: () => Promise<void>;
  toggleTakeover: (sessionId: string, enabled: boolean) => Promise<void>;
  sendPractitionerReply: (sessionId: string, text: string) => Promise<void>;
  dispatchSms: (
    entries: Array<{ item: SmsQueueItem; messageBody: string }>,
    mode: SmsDispatchMode
  ) => Promise<void>;
  updateSmsStatus: (
    item: SmsQueueItem,
    nextStatus: 'queued' | 'skipped',
    messageBody: string
  ) => Promise<void>;
  toggleAuto24hSms: (enabled: boolean) => Promise<void>;
  seedSample24hBookings: () => Promise<void>;
  markBookingsSynced: (bookingIds: string[]) => Promise<void>;
  updateBookingStatus: (
    bookingId: string,
    nextStatus: 'Onaylandı' | 'İptal Edildi'
  ) => Promise<void>;
  createManualBooking: (input: {
    clientName: string;
    clientPhone?: string;
    clientEmail?: string;
    serviceId: string;
    mode: 'Online' | 'Yüz Yüze';
    date: string;
    startTime: string;
    note?: string;
  }) => Promise<BookingRecord | undefined>;
  resendVerificationEmail: () => Promise<boolean>;
  refreshUserSession: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function parseInitialParams(): { autostart: boolean; initialTab: WorkspaceTab } {
  if (typeof window === 'undefined') {
    return { autostart: false, initialTab: 'simulator' };
  }
  const params = new URLSearchParams(window.location.search);
  const autostart = params.get('autostart') === '1';
  const rawTab = params.get('tab');
  const validTabs: readonly WorkspaceTab[] = [
    'simulator',
    'practitioner',
    'sms',
    'templates',
    'wizard',
  ];
  const initialTab = validTabs.includes(rawTab as WorkspaceTab)
    ? (rawTab as WorkspaceTab)
    : 'simulator';
  return { autostart, initialTab };
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const initialParams = useMemo(() => parseInitialParams(), []);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialParams.initialTab);
  const [createProfileSignal, setCreateProfileSignal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toastState, setToastState] = useState<{
    id: number;
    message: string;
    tone: ToastTone;
  } | null>(null);
  const toastSeqRef = useRef(0);

  const {
    authRepository,
    backendStatus,
    workspaceRepository,
    workspaceUseCases,
    computeEngine,
  } = appContainer;
  const [storageMode, setStorageMode] = useState<StorageMode>(backendStatus.mode);
  const [aiStatus, setAiStatus] = useState<AiRuntimeStatus>(backendStatus.aiStatus);
  const [emailEnabled, setEmailEnabled] = useState<boolean>(
    backendStatus.emailEnabled
  );

  const notify = useCallback((message: string, tone: ToastTone = 'success') => {
    toastSeqRef.current += 1;
    setToastState({ id: toastSeqRef.current, message, tone });
  }, []);

  const clearError = useCallback(() => setErrorBanner(null), []);
  const clearToast = useCallback(() => setToastState(null), []);

  useEffect(() => {
    if (!toastState) return;
    const timer = window.setTimeout(() => setToastState(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toastState]);

  // 1. Bootstrap auth & backend storage mode (supports ?autostart=1 instant demo)
  useEffect(() => {
    let active = true;
    const unsubBackend = backendStatus.subscribe((nextMode) => {
      if (active) {
        setStorageMode(nextMode);
        setEmailEnabled(backendStatus.emailEnabled);
      }
    });
    const unsubAi = backendStatus.subscribeAi((nextAi) => {
      if (active) setAiStatus(nextAi);
    });

    void (async () => {
      const resolvedMode = await backendStatus.resolveMode();
      if (active) {
        setStorageMode(resolvedMode);
        setAiStatus(backendStatus.aiStatus);
        setEmailEnabled(backendStatus.emailEnabled);
      }

      const existing = await authRepository.getCurrentUser();
      if (!active) return;
      if (existing) {
        setUser(existing);
      } else if (initialParams.autostart) {
        const demo = await authRepository.loginAsDemo();
        if (active) setUser(demo);
      }
      if (active) setAuthReady(true);
    })();

    const unsubscribe = authRepository.subscribe((nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setSnapshot(null);
        setWorkspaceReady(false);
      }
    });
    return () => {
      active = false;
      unsubBackend();
      unsubAi();
      unsubscribe();
    };
  }, [authRepository, backendStatus, initialParams.autostart]);

  // 2. Load owner-isolated encrypted local workspace + cross-tab sync
  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    setWorkspaceReady(false);

    void workspaceUseCases
      .loadOrInitWorkspace(user.id)
      .then((loaded) => {
        if (!cancelled) {
          setSnapshot(loaded);
          setWorkspaceReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorBanner('Çalışma alanı yüklenirken beklenmeyen bir hata oluştu.');
          setWorkspaceReady(true);
        }
      });

    const unsubExternal = workspaceRepository.subscribeExternalChange(
      user.id,
      (externalSnap) => {
        if (!cancelled) {
          setSnapshot(externalSnap);
        }
      }
    );

    let lastFocusRefresh = Date.now();
    const onVisibilityChange = () => {
      if (
        document.visibilityState !== 'visible' ||
        user.isDemo ||
        backendStatus.mode !== 'neon-postgres'
      ) {
        return;
      }
      if (Date.now() - lastFocusRefresh < 25_000) return;
      lastFocusRefresh = Date.now();
      void workspaceRepository
        .load(user.id)
        .then((fresh) => {
          if (!cancelled && fresh && fresh.clinics.length > 0) {
            setSnapshot(fresh);
          }
        })
        .catch(() => {});
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    return () => {
      cancelled = true;
      unsubExternal();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, [authReady, user, backendStatus, workspaceRepository, workspaceUseCases]);

  const clinics = useMemo(() => snapshot?.clinics ?? [], [snapshot?.clinics]);
  const savedProfiles = useMemo(
    () => clinics.filter((c) => !c.isPreset),
    [clinics]
  );
  const activeClinic = useMemo(() => {
    if (!clinics.length) return null;
    return (
      clinics.find((c) => c.id === snapshot?.pointers.activeClinicId) ??
      clinics[0]
    );
  }, [clinics, snapshot?.pointers.activeClinicId]);

  const defaultClinicId = presetClinicId('psychology');
  const activeClinicId = activeClinic?.id ?? defaultClinicId;

  const sessions = useMemo(() => {
    const all = snapshot?.sessions ?? [];
    return all.filter(
      (s) =>
        s.sessionId === DEMO_SESSION_ID ||
        (s.clinicId || defaultClinicId) === activeClinicId
    );
  }, [snapshot?.sessions, activeClinicId, defaultClinicId]);

  const activeSessionId = useMemo(() => {
    const ptr = snapshot?.pointers.activeSessionId;
    if (ptr && sessions.some((s) => s.sessionId === ptr)) {
      return ptr;
    }
    return sessions[0]?.sessionId || '';
  }, [snapshot?.pointers.activeSessionId, sessions]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.sessionId === activeSessionId) ?? sessions[0] ?? null,
    [sessions, activeSessionId]
  );

  const bookings = useMemo(() => {
    const all = snapshot?.bookings ?? [];
    return all.filter((b) => (b.clinicId || defaultClinicId) === activeClinicId);
  }, [snapshot?.bookings, activeClinicId, defaultClinicId]);

  const smsReminders = useMemo(() => {
    const all = snapshot?.smsReminders ?? [];
    return all.filter((r) => (r.clinicId || defaultClinicId) === activeClinicId);
  }, [snapshot?.smsReminders, activeClinicId, defaultClinicId]);

  const auditLogs = useMemo(() => snapshot?.auditLogs ?? [], [snapshot?.auditLogs]);

  const activeBookingsCount = useMemo(
    () => bookings.filter((b) => b.status === 'Onaylandı').length,
    [bookings]
  );

  const dueSmsCount = useMemo(() => {
    if (!activeClinic || activeBookingsCount === 0) return 0;
    return buildSmsReminderQueue({
      bookings,
      sessions,
      config: activeClinic,
      persistedReminders: smsReminders,
    }).summary.dueNowCount;
  }, [activeClinic, activeBookingsCount, bookings, sessions, smsReminders]);

  const runAction = useCallback(
    async <T,>(
      fn: () => Promise<T>,
      fallbackError: string
    ): Promise<T | undefined> => {
      setBusy(true);
      setErrorBanner(null);
      try {
        return await fn();
      } catch (err) {
        const msg = err instanceof Error ? err.message : fallbackError;
        setErrorBanner(msg);
        throw err;
      } finally {
        setBusy(false);
      }
    },
    []
  );

  const enterDemo = useCallback(async () => {
    await authRepository.loginAsDemo();
  }, [authRepository]);

  const logout = useCallback(async () => {
    await authRepository.logout();
  }, [authRepository]);

  const openAddClinic = useCallback(() => {
    setActiveTab('wizard');
    setCreateProfileSignal((n) => n + 1);
  }, []);

  const switchSector = useCallback(
    async (sector: SectorKey) => {
      if (!snapshot || busy || activeClinic?.id === presetClinicId(sector)) return;
      await runAction(async () => {
        const res = await workspaceUseCases.selectSector(snapshot, sector);
        setSnapshot(res.snapshot);
        notify(`${res.clinicName} şablonuna geçildi.`);
      }, 'Sektör şablonu değiştirilemedi.').catch(() => {});
    },
    [snapshot, busy, activeClinic?.id, runAction, workspaceUseCases, notify]
  );

  const selectSavedProfile = useCallback(
    async (profile: BusinessConfig) => {
      if (!snapshot || busy || !profile.id || activeClinic?.id === profile.id) return;
      await runAction(async () => {
        const res = await workspaceUseCases.selectClinic(snapshot, profile.id!);
        setSnapshot(res.snapshot);
        notify(`${res.clinicName} profili etkinleştirildi.`);
      }, 'İşletme profili seçilemedi.').catch(() => {});
    },
    [snapshot, busy, activeClinic?.id, runAction, workspaceUseCases, notify]
  );

  const deleteSavedProfile = useCallback(
    async (profileId: string) => {
      if (!snapshot || busy) return;
      await runAction(async () => {
        const next = await workspaceUseCases.deleteClinic(snapshot, profileId);
        setSnapshot(next);
        notify('Kayıtlı işletme profili kaldırıldı.');
      }, 'İşletme profili silinemedi.').catch(() => {});
    },
    [snapshot, busy, runAction, workspaceUseCases, notify]
  );

  const saveConfig = useCallback(
    async (nextConfig: BusinessConfig) => {
      if (!snapshot) return;
      await runAction(async () => {
        const res = await workspaceUseCases.saveClinic(snapshot, nextConfig);
        setSnapshot(res.snapshot);
      }, 'Ayarlar kaydedilemedi.');
    },
    [snapshot, runAction, workspaceUseCases]
  );

  const selectSession = useCallback(
    async (sessionId: string) => {
      if (!snapshot) return;
      const next = await workspaceUseCases.selectSession(snapshot, sessionId);
      setSnapshot(next);
    },
    [snapshot, workspaceUseCases]
  );

  const sendClientMessage = useCallback(
    async (text: string, voiceNote?: VoiceNoteMeta) => {
      if (!snapshot || !activeClinic || !activeSession) return;
      await runAction(async () => {
        const res = await workspaceUseCases.sendClientMessage({
          snapshot,
          clinic: activeClinic,
          session: activeSession,
          text,
          voiceNote,
        });
        setSnapshot(res.snapshot);
        if (res.createdBooking) {
          notify(
            `Randevu onaylandı: ${res.createdBooking.serviceName} (${res.createdBooking.startTime})`
          );
        }
      }, 'Mesaj işlenirken bir hata oluştu.').catch(() => {});
    },
    [snapshot, activeClinic, activeSession, runAction, workspaceUseCases, notify]
  );

  const resetDemoSession = useCallback(async () => {
    if (!snapshot || !activeClinic) return;
    await runAction(async () => {
      const next = await workspaceUseCases.resetOrTriggerDemoSession({
        snapshot,
        clinic: activeClinic,
      });
      setSnapshot(next);
      setActiveTab('simulator');
      notify('Demo sohbeti sıfırlandı.');
    }, 'Sohbet sıfırlanırken bir hata oluştu.').catch(() => {});
  }, [snapshot, activeClinic, runAction, workspaceUseCases, notify]);

  const triggerEntry = useCallback(
    async (intentCode: EntryIntentCode) => {
      if (!snapshot || !activeClinic) return;
      await runAction(async () => {
        const next = await workspaceUseCases.resetOrTriggerDemoSession({
          snapshot,
          clinic: activeClinic,
          intentCode,
        });
        setSnapshot(next);
        notify('Senaryo WhatsApp simülatörüne yüklendi.');
      }, 'Senaryo başlatılırken bir hata oluştu.').catch(() => {});
    },
    [snapshot, activeClinic, runAction, workspaceUseCases, notify]
  );

  const testIntentInSimulator = useCallback(
    async (intentCode: EntryIntentCode, preparedConfig: BusinessConfig) => {
      if (!snapshot) return;
      await runAction(async () => {
        const saved = await workspaceUseCases.saveClinic(snapshot, preparedConfig);
        const next = await workspaceUseCases.resetOrTriggerDemoSession({
          snapshot: saved.snapshot,
          clinic: saved.savedClinic,
          intentCode,
        });
        setSnapshot(next);
        setActiveTab('simulator');
        notify(`${saved.savedClinic.businessName} için bağlantı canlı demoda açıldı.`);
      }, 'Bağlantı testi başlatılamadı.').catch(() => {});
    },
    [snapshot, runAction, workspaceUseCases, notify]
  );

  const purgeActiveSession = useCallback(async () => {
    if (!snapshot || !activeSession) return;
    await runAction(async () => {
      const next = await workspaceUseCases.purgeSession(
        snapshot,
        activeSession.sessionId
      );
      setSnapshot(next);
      notify('Oturum ve randevu verileri kalıcı olarak silindi.');
    }, 'Oturum verileri silinemedi.').catch(() => {});
  }, [snapshot, activeSession, runAction, workspaceUseCases, notify]);

  const toggleTakeover = useCallback(
    async (sessionId: string, enabled: boolean) => {
      if (!snapshot || !activeClinic) return;
      await runAction(async () => {
        const next = await workspaceUseCases.toggleHumanTakeover({
          snapshot,
          sessionId,
          enabled,
          practitionerLabel: activeClinic.practitionerName.trim() || 'Uzman',
        });
        setSnapshot(next);
        notify(
          enabled
            ? 'Sohbeti canlı olarak devraldınız.'
            : 'Asistan yeniden etkinleştirildi.'
        );
      }, 'Canlı devralma güncellenemedi.').catch(() => {});
    },
    [snapshot, activeClinic, runAction, workspaceUseCases, notify]
  );

  const sendPractitionerReply = useCallback(
    async (sessionId: string, text: string) => {
      if (!snapshot) return;
      await runAction(async () => {
        const next = await workspaceUseCases.sendPractitionerReply({
          snapshot,
          sessionId,
          text,
        });
        setSnapshot(next);
        notify('Yanıtınız danışana iletildi.');
      }, 'Yanıt gönderilemedi.').catch(() => {});
    },
    [snapshot, runAction, workspaceUseCases, notify]
  );

  const dispatchSms = useCallback(
    async (
      entries: Array<{ item: SmsQueueItem; messageBody: string }>,
      mode: SmsDispatchMode
    ) => {
      if (!snapshot || !activeClinic || entries.length === 0) return;
      await runAction(async () => {
        const next = await workspaceUseCases.dispatchSmsReminders({
          snapshot,
          clinicId: activeClinic.id,
          entries,
          mode,
        });
        setSnapshot(next);
        notify(
          entries.length === 1
            ? `${entries[0].item.booking.localClientName} hatırlatması gönderildi olarak işaretlendi.`
            : `${entries.length} hatırlatma gönderildi olarak işaretlendi.`
        );
      }, 'SMS gönderilirken bir hata oluştu.');
    },
    [snapshot, activeClinic, runAction, workspaceUseCases, notify]
  );

  const updateSmsStatus = useCallback(
    async (
      item: SmsQueueItem,
      nextStatus: 'queued' | 'skipped',
      messageBody: string
    ) => {
      if (!snapshot || !activeClinic) return;
      await runAction(async () => {
        const next = await workspaceUseCases.updateSmsStatus({
          snapshot,
          clinicId: activeClinic.id,
          item,
          nextStatus,
          messageBody,
        });
        setSnapshot(next);
        notify(
          nextStatus === 'skipped'
            ? `${item.booking.localClientName} SMS kuyruğundan atlandı.`
            : `${item.booking.localClientName} tekrar SMS kuyruğuna alındı.`
        );
      }, 'SMS kuyruk durumu güncellenemedi.').catch(() => {});
    },
    [snapshot, activeClinic, runAction, workspaceUseCases, notify]
  );

  const toggleAuto24hSms = useCallback(
    async (enabled: boolean) => {
      if (!snapshot || !activeClinic) return;
      await runAction(async () => {
        const next = await workspaceUseCases.toggleAuto24hSms(
          snapshot,
          activeClinic,
          enabled
        );
        setSnapshot(next);
        notify(
          enabled
            ? '24 saat öncesi otomatik SMS hatırlatması açıldı.'
            : '24 saat öncesi otomatik SMS hatırlatması duraklatıldı.'
        );
      }, 'Otomatik SMS ayarı güncellenemedi.').catch(() => {});
    },
    [snapshot, activeClinic, runAction, workspaceUseCases, notify]
  );

  const seedSample24hBookings = useCallback(async () => {
    if (!snapshot || !activeClinic) return;
    await runAction(async () => {
      const res = await workspaceUseCases.seedSample24hBookings(
        snapshot,
        activeClinic
      );
      setSnapshot(res.snapshot);
      notify(`${res.addedCount} örnek 24 saatlik randevu SMS kuyruğuna eklendi.`);
    }, 'Örnek randevular eklenemedi.').catch(() => {});
  }, [snapshot, activeClinic, runAction, workspaceUseCases, notify]);

  const markBookingsSynced = useCallback(
    async (bookingIds: string[]) => {
      if (!snapshot || bookingIds.length === 0) return;
      const next = await workspaceUseCases.markBookingsSynced(snapshot, bookingIds);
      setSnapshot(next);
    },
    [snapshot, workspaceUseCases]
  );

  const updateBookingStatus = useCallback(
    async (bookingId: string, nextStatus: 'Onaylandı' | 'İptal Edildi') => {
      if (!snapshot) return;
      await runAction(async () => {
        const next = await workspaceUseCases.updateBookingStatus(
          snapshot,
          bookingId,
          nextStatus
        );
        setSnapshot(next);
        notify(
          nextStatus === 'İptal Edildi'
            ? 'Randevu iptal edildi; saat takvimde yeniden açıldı.'
            : 'Randevu yeniden onaylandı.'
        );
      }, 'Randevu durumu güncellenemedi.').catch(() => {});
    },
    [snapshot, runAction, workspaceUseCases, notify]
  );

  const createManualBooking = useCallback(
    async (input: {
      clientName: string;
      clientPhone?: string;
      clientEmail?: string;
      serviceId: string;
      mode: 'Online' | 'Yüz Yüze';
      date: string;
      startTime: string;
      note?: string;
    }) => {
      if (!snapshot || !activeClinic) return undefined;
      return runAction(async () => {
        const res = await workspaceUseCases.createManualBooking({
          snapshot,
          clinic: activeClinic,
          ...input,
        });
        setSnapshot(res.snapshot);
        notify(
          `${res.createdBooking.localClientName} için ${res.createdBooking.startTime} randevusu eklendi.`
        );
        return res.createdBooking;
      }, 'Randevu oluşturulamadı.');
    },
    [snapshot, activeClinic, runAction, workspaceUseCases, notify]
  );

  const resendVerificationEmail = useCallback(async (): Promise<boolean> => {
    try {
      const res = await runAction(async () => {
        return backendStatus.requestJson<{
          message?: string;
          alreadyVerified?: boolean;
        }>('/api/auth/verify-email', {
          method: 'POST',
          body: JSON.stringify({ action: 'resend' }),
        });
      }, 'Doğrulama e-postası gönderilemedi.');

      if (res?.alreadyVerified) {
        notify('E-posta adresiniz zaten doğrulanmış.', 'success');
        const fresh = await authRepository.getCurrentUser();
        if (fresh) setUser(fresh);
        return true;
      }

      notify(
        res?.message ||
          'Doğrulama bağlantısı e-posta adresinize gönderildi. Lütfen gelen kutunuzu kontrol edin.',
        'success'
      );
      return true;
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Doğrulama e-postası gönderilemedi.',
        'error'
      );
      return false;
    }
  }, [authRepository, backendStatus, runAction, notify]);

  const refreshUserSession = useCallback(async () => {
    const fresh = await authRepository.getCurrentUser();
    if (fresh) {
      setUser(fresh);
    }
  }, [authRepository]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      authReady,
      user,
      workspaceReady,
      busy,
      workerMode: computeEngine.mode,
      storageMode,
      aiStatus,
      emailEnabled,
      activeTab,
      setActiveTab,
      createProfileSignal,
      openAddClinic,
      clinics,
      savedProfiles,
      activeClinic,
      sessions,
      activeSessionId,
      activeSession,
      bookings,
      smsReminders,
      auditLogs,
      errorBanner,
      clearError,
      toastMessage: toastState?.message ?? null,
      toastTone: toastState?.tone ?? 'success',
      toastKey: toastState?.id ?? 0,
      clearToast,
      notify,
      activeBookingsCount,
      dueSmsCount,
      enterDemo,
      logout,
      switchSector,
      selectSavedProfile,
      deleteSavedProfile,
      saveConfig,
      selectSession,
      sendClientMessage,
      resetDemoSession,
      triggerEntry,
      testIntentInSimulator,
      purgeActiveSession,
      toggleTakeover,
      sendPractitionerReply,
      dispatchSms,
      updateSmsStatus,
      toggleAuto24hSms,
      seedSample24hBookings,
      markBookingsSynced,
      updateBookingStatus,
      createManualBooking,
      resendVerificationEmail,
      refreshUserSession,
    }),
    [
      authReady,
      user,
      workspaceReady,
      busy,
      computeEngine.mode,
      storageMode,
      aiStatus,
      emailEnabled,
      activeTab,
      createProfileSignal,
      openAddClinic,
      clinics,
      savedProfiles,
      activeClinic,
      sessions,
      activeSessionId,
      activeSession,
      bookings,
      smsReminders,
      auditLogs,
      errorBanner,
      clearError,
      toastState,
      clearToast,
      notify,
      activeBookingsCount,
      dueSmsCount,
      enterDemo,
      logout,
      switchSector,
      selectSavedProfile,
      deleteSavedProfile,
      saveConfig,
      selectSession,
      sendClientMessage,
      resetDemoSession,
      triggerEntry,
      testIntentInSimulator,
      purgeActiveSession,
      toggleTakeover,
      sendPractitionerReply,
      dispatchSms,
      updateSmsStatus,
      toggleAuto24hSms,
      seedSample24hBookings,
      markBookingsSynced,
      updateBookingStatus,
      createManualBooking,
      resendVerificationEmail,
      refreshUserSession,
    ]
  );

  return (
    <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}
