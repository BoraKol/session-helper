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
  const snapshotRef = useRef<WorkspaceSnapshot | null>(null);
  const busyCountRef = useRef(0);
  const mutationQueueRef = useRef<Promise<unknown>>(Promise.resolve());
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

  const commitSnapshot = useCallback((next: WorkspaceSnapshot | null) => {
    snapshotRef.current = next;
    setSnapshot(next);
  }, []);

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
        commitSnapshot(null);
        setWorkspaceReady(false);
      }
    });
    return () => {
      active = false;
      unsubBackend();
      unsubAi();
      unsubscribe();
    };
  }, [authRepository, backendStatus, initialParams.autostart, commitSnapshot]);

  // 2. Load owner-isolated encrypted local workspace + cross-tab sync
  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    setWorkspaceReady(false);

    void workspaceUseCases
      .loadOrInitWorkspace(user.id)
      .then((loaded) => {
        if (!cancelled) {
          commitSnapshot(loaded);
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
        if (!cancelled && busyCountRef.current === 0) {
          commitSnapshot(externalSnap);
        }
      }
    );

    let lastFocusRefresh = Date.now();
    const onVisibilityChange = () => {
      if (
        document.visibilityState !== 'visible' ||
        user.isDemo ||
        backendStatus.mode !== 'neon-postgres' ||
        busyCountRef.current > 0
      ) {
        return;
      }
      if (Date.now() - lastFocusRefresh < 25_000) return;
      lastFocusRefresh = Date.now();
      void workspaceRepository
        .load(user.id)
        .then((fresh) => {
          if (
            !cancelled &&
            busyCountRef.current === 0 &&
            fresh &&
            fresh.clinics.length > 0
          ) {
            commitSnapshot(fresh);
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
  }, [authReady, user, backendStatus, workspaceRepository, workspaceUseCases, commitSnapshot]);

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
    <T,>(
      fn: () => Promise<T>,
      fallbackError: string
    ): Promise<T | undefined> => {
      const execute = async (): Promise<T> => {
        busyCountRef.current += 1;
        setBusy(true);
        setErrorBanner(null);
        try {
          return await fn();
        } catch (err) {
          const msg = err instanceof Error ? err.message : fallbackError;
          setErrorBanner(msg);
          throw err;
        } finally {
          busyCountRef.current = Math.max(0, busyCountRef.current - 1);
          if (busyCountRef.current === 0) {
            setBusy(false);
          }
        }
      };

      // Serialize mutations in FIFO order so rapid clicks never clobber each other with stale snapshots
      const chained = mutationQueueRef.current.then(execute, execute);
      mutationQueueRef.current = chained.catch(() => undefined);
      return chained;
    },
    []
  );

  const resolveLatestClinic = useCallback(
    (snap: WorkspaceSnapshot): StoredClinicProfile | null => {
      if (!snap.clinics.length) return null;
      return (
        snap.clinics.find((c) => c.id === snap.pointers.activeClinicId) ??
        snap.clinics[0]
      );
    },
    []
  );

  const resolveLatestSession = useCallback(
    (snap: WorkspaceSnapshot, clinicId: string): ChatSession | null => {
      const scoped = snap.sessions.filter(
        (s) =>
          s.sessionId === DEMO_SESSION_ID ||
          (s.clinicId || defaultClinicId) === clinicId
      );
      const ptr = snap.pointers.activeSessionId;
      return (
        scoped.find((s) => s.sessionId === ptr) ??
        scoped[0] ??
        null
      );
    },
    [defaultClinicId]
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
      if (!snapshotRef.current || activeClinic?.id === presetClinicId(sector)) return;
      await runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return;
        const res = await workspaceUseCases.selectSector(cur, sector);
        commitSnapshot(res.snapshot);
        notify(`${res.clinicName} şablonuna geçildi.`);
      }, 'Sektör şablonu değiştirilemedi.').catch(() => {});
    },
    [activeClinic?.id, runAction, workspaceUseCases, commitSnapshot, notify]
  );

  const selectSavedProfile = useCallback(
    async (profile: BusinessConfig) => {
      if (!snapshotRef.current || !profile.id || activeClinic?.id === profile.id) return;
      await runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return;
        const res = await workspaceUseCases.selectClinic(cur, profile.id!);
        commitSnapshot(res.snapshot);
        notify(`${res.clinicName} profili etkinleştirildi.`);
      }, 'İşletme profili seçilemedi.').catch(() => {});
    },
    [activeClinic?.id, runAction, workspaceUseCases, commitSnapshot, notify]
  );

  const deleteSavedProfile = useCallback(
    async (profileId: string) => {
      if (!snapshotRef.current) return;
      await runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return;
        const next = await workspaceUseCases.deleteClinic(cur, profileId);
        commitSnapshot(next);
        notify('Kayıtlı işletme profili kaldırıldı.');
      }, 'İşletme profili silinemedi.').catch(() => {});
    },
    [runAction, workspaceUseCases, commitSnapshot, notify]
  );

  const saveConfig = useCallback(
    async (nextConfig: BusinessConfig) => {
      if (!snapshotRef.current) return;
      await runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return;
        const res = await workspaceUseCases.saveClinic(cur, nextConfig);
        commitSnapshot(res.snapshot);
      }, 'Ayarlar kaydedilemedi.');
    },
    [runAction, workspaceUseCases, commitSnapshot]
  );

  const selectSession = useCallback(
    async (sessionId: string) => {
      if (!snapshotRef.current) return;
      await runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return;
        const next = await workspaceUseCases.selectSession(cur, sessionId);
        commitSnapshot(next);
      }, 'Oturum seçilemedi.').catch(() => {});
    },
    [runAction, workspaceUseCases, commitSnapshot]
  );

  const sendClientMessage = useCallback(
    async (text: string, voiceNote?: VoiceNoteMeta) => {
      if (!snapshotRef.current) return;
      await runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return;
        const clinic = resolveLatestClinic(cur);
        if (!clinic) return;
        const session = resolveLatestSession(cur, clinic.id);
        if (!session) return;
        const res = await workspaceUseCases.sendClientMessage({
          snapshot: cur,
          clinic,
          session,
          text,
          voiceNote,
        });
        commitSnapshot(res.snapshot);
        if (res.createdBooking) {
          notify(
            `Randevu onaylandı: ${res.createdBooking.serviceName} (${res.createdBooking.startTime})`
          );
        }
      }, 'Mesaj işlenirken bir hata oluştu.').catch(() => {});
    },
    [
      runAction,
      resolveLatestClinic,
      resolveLatestSession,
      workspaceUseCases,
      commitSnapshot,
      notify,
    ]
  );

  const resetDemoSession = useCallback(async () => {
    if (!snapshotRef.current) return;
    await runAction(async () => {
      const cur = snapshotRef.current;
      if (!cur) return;
      const clinic = resolveLatestClinic(cur);
      if (!clinic) return;
      const next = await workspaceUseCases.resetOrTriggerDemoSession({
        snapshot: cur,
        clinic,
      });
      commitSnapshot(next);
      setActiveTab('simulator');
      notify('Demo sohbeti sıfırlandı.');
    }, 'Sohbet sıfırlanırken bir hata oluştu.').catch(() => {});
  }, [runAction, resolveLatestClinic, workspaceUseCases, commitSnapshot, notify]);

  const triggerEntry = useCallback(
    async (intentCode: EntryIntentCode) => {
      if (!snapshotRef.current) return;
      await runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return;
        const clinic = resolveLatestClinic(cur);
        if (!clinic) return;
        const next = await workspaceUseCases.resetOrTriggerDemoSession({
          snapshot: cur,
          clinic,
          intentCode,
        });
        commitSnapshot(next);
        notify('Senaryo WhatsApp simülatörüne yüklendi.');
      }, 'Senaryo başlatılırken bir hata oluştu.').catch(() => {});
    },
    [runAction, resolveLatestClinic, workspaceUseCases, commitSnapshot, notify]
  );

  const testIntentInSimulator = useCallback(
    async (intentCode: EntryIntentCode, preparedConfig: BusinessConfig) => {
      if (!snapshotRef.current) return;
      await runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return;
        const saved = await workspaceUseCases.saveClinic(cur, preparedConfig);
        const next = await workspaceUseCases.resetOrTriggerDemoSession({
          snapshot: saved.snapshot,
          clinic: saved.savedClinic,
          intentCode,
        });
        commitSnapshot(next);
        setActiveTab('simulator');
        notify(`${saved.savedClinic.businessName} için bağlantı canlı demoda açıldı.`);
      }, 'Bağlantı testi başlatılamadı.').catch(() => {});
    },
    [runAction, workspaceUseCases, commitSnapshot, notify]
  );

  const purgeActiveSession = useCallback(async () => {
    if (!snapshotRef.current) return;
    await runAction(async () => {
      const cur = snapshotRef.current;
      if (!cur) return;
      const clinic = resolveLatestClinic(cur);
      if (!clinic) return;
      const session = resolveLatestSession(cur, clinic.id);
      if (!session) return;
      const next = await workspaceUseCases.purgeSession(cur, session.sessionId);
      commitSnapshot(next);
      notify('Oturum ve randevu verileri kalıcı olarak silindi.');
    }, 'Oturum verileri silinemedi.').catch(() => {});
  }, [
    runAction,
    resolveLatestClinic,
    resolveLatestSession,
    workspaceUseCases,
    commitSnapshot,
    notify,
  ]);

  const toggleTakeover = useCallback(
    async (sessionId: string, enabled: boolean) => {
      if (!snapshotRef.current) return;
      await runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return;
        const clinic = resolveLatestClinic(cur);
        if (!clinic) return;
        const next = await workspaceUseCases.toggleHumanTakeover({
          snapshot: cur,
          sessionId,
          enabled,
          practitionerLabel: clinic.practitionerName.trim() || 'Uzman',
        });
        commitSnapshot(next);
        notify(
          enabled
            ? 'Sohbeti canlı olarak devraldınız.'
            : 'Asistan yeniden etkinleştirildi.'
        );
      }, 'Canlı devralma güncellenemedi.').catch(() => {});
    },
    [runAction, resolveLatestClinic, workspaceUseCases, commitSnapshot, notify]
  );

  const sendPractitionerReply = useCallback(
    async (sessionId: string, text: string) => {
      if (!snapshotRef.current) return;
      await runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return;
        const next = await workspaceUseCases.sendPractitionerReply({
          snapshot: cur,
          sessionId,
          text,
        });
        commitSnapshot(next);
        notify('Yanıtınız danışana iletildi.');
      }, 'Yanıt gönderilemedi.').catch(() => {});
    },
    [runAction, workspaceUseCases, commitSnapshot, notify]
  );

  const dispatchSms = useCallback(
    async (
      entries: Array<{ item: SmsQueueItem; messageBody: string }>,
      mode: SmsDispatchMode
    ) => {
      if (!snapshotRef.current || entries.length === 0) return;
      await runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return;
        const clinic = resolveLatestClinic(cur);
        if (!clinic) return;
        const next = await workspaceUseCases.dispatchSmsReminders({
          snapshot: cur,
          clinicId: clinic.id,
          entries,
          mode,
        });
        commitSnapshot(next);
        notify(
          entries.length === 1
            ? `${entries[0].item.booking.localClientName} hatırlatması gönderildi olarak işaretlendi.`
            : `${entries.length} hatırlatma gönderildi olarak işaretlendi.`
        );
      }, 'SMS gönderilirken bir hata oluştu.');
    },
    [runAction, resolveLatestClinic, workspaceUseCases, commitSnapshot, notify]
  );

  const updateSmsStatus = useCallback(
    async (
      item: SmsQueueItem,
      nextStatus: 'queued' | 'skipped',
      messageBody: string
    ) => {
      if (!snapshotRef.current) return;
      await runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return;
        const clinic = resolveLatestClinic(cur);
        if (!clinic) return;
        const next = await workspaceUseCases.updateSmsStatus({
          snapshot: cur,
          clinicId: clinic.id,
          item,
          nextStatus,
          messageBody,
        });
        commitSnapshot(next);
        notify(
          nextStatus === 'skipped'
            ? `${item.booking.localClientName} SMS kuyruğundan atlandı.`
            : `${item.booking.localClientName} tekrar SMS kuyruğuna alındı.`
        );
      }, 'SMS kuyruk durumu güncellenemedi.').catch(() => {});
    },
    [runAction, resolveLatestClinic, workspaceUseCases, commitSnapshot, notify]
  );

  const toggleAuto24hSms = useCallback(
    async (enabled: boolean) => {
      if (!snapshotRef.current) return;
      await runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return;
        const clinic = resolveLatestClinic(cur);
        if (!clinic) return;
        const next = await workspaceUseCases.toggleAuto24hSms(
          cur,
          clinic,
          enabled
        );
        commitSnapshot(next);
        notify(
          enabled
            ? '24 saat öncesi otomatik SMS hatırlatması açıldı.'
            : '24 saat öncesi otomatik SMS hatırlatması duraklatıldı.'
        );
      }, 'Otomatik SMS ayarı güncellenemedi.').catch(() => {});
    },
    [runAction, resolveLatestClinic, workspaceUseCases, commitSnapshot, notify]
  );

  const seedSample24hBookings = useCallback(async () => {
    if (!snapshotRef.current) return;
    await runAction(async () => {
      const cur = snapshotRef.current;
      if (!cur) return;
      const clinic = resolveLatestClinic(cur);
      if (!clinic) return;
      const res = await workspaceUseCases.seedSample24hBookings(cur, clinic);
      commitSnapshot(res.snapshot);
      notify(`${res.addedCount} örnek 24 saatlik randevu SMS kuyruğuna eklendi.`);
    }, 'Örnek randevular eklenemedi.').catch(() => {});
  }, [runAction, resolveLatestClinic, workspaceUseCases, commitSnapshot, notify]);

  const markBookingsSynced = useCallback(
    async (bookingIds: string[]) => {
      if (!snapshotRef.current || bookingIds.length === 0) return;
      await runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return;
        const next = await workspaceUseCases.markBookingsSynced(cur, bookingIds);
        commitSnapshot(next);
      }, 'Takvim aktarımı kaydedilemedi.').catch(() => {});
    },
    [runAction, workspaceUseCases, commitSnapshot]
  );

  const updateBookingStatus = useCallback(
    async (bookingId: string, nextStatus: 'Onaylandı' | 'İptal Edildi') => {
      if (!snapshotRef.current) return;
      await runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return;
        const next = await workspaceUseCases.updateBookingStatus(
          cur,
          bookingId,
          nextStatus
        );
        commitSnapshot(next);
        notify(
          nextStatus === 'İptal Edildi'
            ? 'Randevu iptal edildi; saat takvimde yeniden açıldı.'
            : 'Randevu yeniden onaylandı.'
        );
      }, 'Randevu durumu güncellenemedi.').catch(() => {});
    },
    [runAction, workspaceUseCases, commitSnapshot, notify]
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
      if (!snapshotRef.current) return undefined;
      return runAction(async () => {
        const cur = snapshotRef.current;
        if (!cur) return undefined;
        const clinic = resolveLatestClinic(cur);
        if (!clinic) return undefined;
        const res = await workspaceUseCases.createManualBooking({
          snapshot: cur,
          clinic,
          ...input,
        });
        commitSnapshot(res.snapshot);
        notify(
          `${res.createdBooking.localClientName} için ${res.createdBooking.startTime} randevusu eklendi.`
        );
        return res.createdBooking;
      }, 'Randevu oluşturulamadı.');
    },
    [runAction, resolveLatestClinic, workspaceUseCases, commitSnapshot, notify]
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
