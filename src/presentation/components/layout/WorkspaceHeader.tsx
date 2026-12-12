import { memo, useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Bell,
  Building2,
  CalendarCheck2,
  Check,
  ChevronsUpDown,
  FileText,
  Layers,
  LogOut,
  MessageSquare,
  Plus,
  QrCode,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type {
  SectorKey,
  StoredClinicProfile,
  UserAccount,
} from '@/domain/entities';
import { presetClinicId, SECTOR_SHORT_LABELS } from '@/domain/services';
import type { WorkspaceTab } from '@/presentation/context/WorkspaceContext';
import { cn } from '@/presentation/utils/formatters';
import { BrandMark } from '../common/BrandMark';
import { ThemeToggle } from '../common/ThemeToggle';

const HEADER_SECTORS: readonly SectorKey[] = [
  'psychology',
  'dietitian',
  'physiotherapy',
  'custom',
];

const VIEW_TABS: ReadonlyArray<{
  id: WorkspaceTab;
  label: string;
  icon: typeof MessageSquare;
}> = [
  { id: 'simulator', label: 'Randevu Akışı', icon: MessageSquare },
  { id: 'practitioner', label: 'Randevular', icon: CalendarCheck2 },
  { id: 'sms', label: 'SMS Kuyruğu', icon: Bell },
  { id: 'templates', label: 'Şablonlar', icon: FileText },
  { id: 'wizard', label: 'Kurulum & QR', icon: QrCode },
];

interface WorkspaceHeaderProps {
  user: UserAccount;
  activeTab: WorkspaceTab;
  activeBookingsCount: number;
  dueSmsCount: number;
  onSelectTab: (tab: WorkspaceTab) => void;
  activeClinic: StoredClinicProfile | null;
  savedProfiles: StoredClinicProfile[];
  busy: boolean;
  onSwitchSector: (sector: SectorKey) => void;
  onSelectSavedProfile: (profile: StoredClinicProfile) => void;
  onOpenAddClinic: () => void;
  onResetDemo: () => void;
  onUpgradeFromDemo?: () => void;
  onLogout: () => void;
}

interface ClinicSwitcherDropdownProps {
  activeClinic: StoredClinicProfile | null;
  savedProfiles: StoredClinicProfile[];
  busy: boolean;
  onSwitchSector: (sector: SectorKey) => void;
  onSelectSavedProfile: (profile: StoredClinicProfile) => void;
  onOpenAddClinic: () => void;
}

const ClinicSwitcherDropdown = memo(function ClinicSwitcherDropdown({
  activeClinic,
  savedProfiles,
  busy,
  onSwitchSector,
  onSelectSavedProfile,
  onOpenAddClinic,
}: ClinicSwitcherDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const isCustomActive = Boolean(activeClinic && !activeClinic.isPreset);
  const triggerLabel = activeClinic
    ? isCustomActive
      ? activeClinic.businessName
      : SECTOR_SHORT_LABELS[activeClinic.sector]
    : 'Klinik Seçin';

  return (
    <div ref={containerRef} className="relative min-w-0">
      <button
        type="button"
        disabled={busy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Aktif klinik veya şablon değiştir"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'h-9 pl-2 sm:pl-2.5 pr-2 rounded-xl border inline-flex items-center gap-1.5 sm:gap-2 text-xs font-semibold transition-all cursor-pointer disabled:opacity-60 max-w-[144px] min-[400px]:max-w-[180px] sm:max-w-[210px] xl:max-w-[224px]',
          open
            ? 'bg-white dark:bg-slate-800 border-emerald-500/70 dark:border-emerald-400/70 text-[#0F172A] dark:text-slate-50 shadow-sm ring-2 ring-emerald-500/15'
            : 'bg-slate-50/90 dark:bg-slate-900 border-slate-200/90 dark:border-slate-700/80 text-[#0F172A] dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800/90 hover:border-slate-300 dark:hover:border-slate-700'
        )}
      >
        <span
          className={cn(
            'w-5 h-5 rounded-md inline-flex items-center justify-center shrink-0',
            isCustomActive
              ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
              : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
          )}
        >
          {isCustomActive ? (
            <Building2 className="w-3 h-3" aria-hidden="true" />
          ) : (
            <Layers className="w-3 h-3" aria-hidden="true" />
          )}
        </span>
        <span className="truncate">{triggerLabel}</span>
        <ChevronsUpDown
          className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0 ml-auto"
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Klinikler ve sektör şablonları"
          className="fixed left-3 right-3 top-16 sm:absolute sm:left-0 sm:right-auto sm:top-auto sm:mt-2 sm:w-[290px] rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 shadow-2xl shadow-slate-950/15 dark:shadow-black/60 overflow-hidden z-50 animate-enter"
        >
          {savedProfiles.length > 0 && (
            <div className="p-2 border-b border-slate-100 dark:border-slate-800">
              <p className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Kayıtlı Klinikleriniz
              </p>
              <div className="space-y-0.5 mt-0.5 max-h-44 overflow-y-auto slim-scroll">
                {savedProfiles.map((prof) => {
                  const selected = activeClinic?.id === prof.id;
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        setOpen(false);
                        onSelectSavedProfile(prof);
                      }}
                      className={cn(
                        'w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition-colors cursor-pointer',
                        selected
                          ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-200'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={cn(
                            'w-6 h-6 rounded-lg inline-flex items-center justify-center shrink-0',
                            selected
                              ? 'bg-emerald-600 dark:bg-emerald-500 text-white dark:text-slate-950'
                              : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                          )}
                        >
                          <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">
                            {prof.businessName}
                          </p>
                          <p className="text-[10.5px] text-slate-400 dark:text-slate-500 tabular-nums truncate">
                            {prof.workStart}–{prof.workEnd}
                          </p>
                        </div>
                      </div>
                      {selected && (
                        <Check
                          className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="p-2">
            <p className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Sektör Şablonları
            </p>
            <div className="space-y-0.5 mt-0.5">
              {HEADER_SECTORS.map((sec) => {
                const selected = activeClinic?.id === presetClinicId(sec);
                return (
                  <button
                    key={sec}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      setOpen(false);
                      onSwitchSector(sec);
                    }}
                    className={cn(
                      'w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-medium transition-colors cursor-pointer',
                      selected
                        ? 'bg-slate-100 dark:bg-slate-800 text-[#0F172A] dark:text-slate-50 font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70 hover:text-[#0F172A] dark:hover:text-white'
                    )}
                  >
                    <span className="truncate">{SECTOR_SHORT_LABELS[sec]}</span>
                    {selected && (
                      <Check
                        className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenAddClinic();
              }}
              className="w-full px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-200/80 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Yeni Klinik Ekle
            </button>
          </div>
        </div>
      )}
    </div>
  );
});

export const WorkspaceHeader = memo(function WorkspaceHeader({
  user,
  activeTab,
  activeBookingsCount,
  dueSmsCount,
  onSelectTab,
  activeClinic,
  savedProfiles,
  busy,
  onSwitchSector,
  onSelectSavedProfile,
  onOpenAddClinic,
  onResetDemo,
  onUpgradeFromDemo,
  onLogout,
}: WorkspaceHeaderProps) {
  function getTabBadge(tabId: WorkspaceTab): {
    count: number;
    urgent?: boolean;
  } | null {
    if (tabId === 'practitioner' && activeBookingsCount > 0) {
      return { count: activeBookingsCount };
    }
    if (tabId === 'sms' && dueSmsCount > 0) {
      return { count: dueSmsCount, urgent: true };
    }
    return null;
  }

  const userInitial = (user.displayName || user.email || 'D')
    .trim()
    .slice(0, 1)
    .toLocaleUpperCase('tr-TR');

  return (
    <>
      <header className="sticky top-0 z-30 bg-white/85 dark:bg-[#0B1222]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-[1400px] mx-auto px-3.5 sm:px-6 h-15 flex items-center justify-between gap-2.5 sm:gap-3">
          {/* Left: Brand + Sleek Clinic Switcher Dropdown */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                onSelectTab('simulator');
              }}
              className="flex items-center gap-2.5 shrink-0 group min-w-0"
            >
              <BrandMark className="group-hover:bg-slate-800 dark:group-hover:border-emerald-500/50" />
              <div className="hidden sm:flex flex-col leading-none min-w-0">
                <span className="text-[15px] font-bold tracking-tight text-[#0F172A] dark:text-slate-50 font-display whitespace-nowrap">
                  Session Helper
                </span>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
                  <span>Randevu Asistanı</span>
                </span>
              </div>
            </a>

            <span
              aria-hidden="true"
              className="hidden sm:inline-block h-5 w-px bg-slate-200 dark:bg-slate-800 shrink-0"
            />

            <ClinicSwitcherDropdown
              activeClinic={activeClinic}
              savedProfiles={savedProfiles}
              busy={busy}
              onSwitchSector={onSwitchSector}
              onSelectSavedProfile={onSelectSavedProfile}
              onOpenAddClinic={onOpenAddClinic}
            />
          </div>

          {/* Right: View Tabs + Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <nav
              aria-label="Görünüm seçimi"
              role="tablist"
              className="hidden xl:inline-flex items-center p-1 rounded-xl bg-slate-100/90 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
            >
              {VIEW_TABS.map((tab) => {
                const selected = activeTab === tab.id;
                const badge = getTabBadge(tab.id);
                const TabIcon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => onSelectTab(tab.id)}
                    className={cn(
                      'px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-all active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer',
                      selected
                        ? 'bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/60'
                    )}
                  >
                    <TabIcon
                      className={cn(
                        'w-3.5 h-3.5 shrink-0',
                        selected
                          ? 'text-emerald-400 dark:text-slate-950'
                          : 'text-slate-400 dark:text-slate-500'
                      )}
                      aria-hidden="true"
                    />
                    <span>{tab.label}</span>
                    {badge && (
                      <span
                        className={cn(
                          'min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold tabular-nums inline-flex items-center justify-center',
                          badge.urgent
                            ? selected
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                            : selected
                              ? 'bg-white/20 dark:bg-slate-950/20 text-current'
                              : 'bg-slate-200/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        )}
                      >
                        {badge.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <ThemeToggle variant="compact" />

            <button
              type="button"
              disabled={busy || !activeClinic}
              aria-label="Sohbeti sıfırla"
              title="Yeni demo sohbeti başlat"
              onClick={onResetDemo}
              className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-50 inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            {user.isDemo && onUpgradeFromDemo && (
              <button
                type="button"
                onClick={onUpgradeFromDemo}
                title="Klinik ayarlarınızı kalıcı hesaba kaydetmek için ücretsiz hesap açın"
                className="hidden sm:inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-200/90 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                Hesap Aç
              </button>
            )}

            <div className="inline-flex items-center gap-1.5 pl-1 pr-1.5 py-1 rounded-lg border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900">
              <span
                title={user.displayName}
                className="w-6 h-6 rounded-md bg-emerald-600 dark:bg-emerald-500 text-white dark:text-slate-950 text-[11px] font-semibold inline-flex items-center justify-center shrink-0"
              >
                {userInitial}
              </span>
              <span className="hidden xl:inline-flex items-center gap-1 text-[11.5px] font-medium text-slate-700 dark:text-slate-200 max-w-[96px] truncate pr-0.5">
                <span className="truncate">
                  {user.displayName.split(' ')[0] || user.displayName}
                </span>
                {!user.isDemo && user.emailVerified && (
                  <BadgeCheck
                    className="w-3.5 h-3.5 text-emerald-500 shrink-0"
                    aria-label="Doğrulanmış hesap"
                  />
                )}
              </span>
              <button
                type="button"
                aria-label="Çıkış yap"
                title={`${user.email} — Çıkış Yap`}
                onClick={onLogout}
                className="p-1 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Compact Mobile & Tablet Navigation Bar */}
      <div className="xl:hidden bg-white/90 dark:bg-[#0B1222]/90 border-b border-slate-200/70 dark:border-slate-800 px-3.5 sm:px-6 py-2">
        <div
          role="tablist"
          aria-label="Mobil görünüm seçimi"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        >
          {VIEW_TABS.map((tab) => {
            const selected = activeTab === tab.id;
            const badge = getTabBadge(tab.id);
            const TabIcon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onSelectTab(tab.id)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors',
                  selected
                    ? 'bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-50'
                )}
              >
                <TabIcon
                  className={cn(
                    'w-3.5 h-3.5 shrink-0',
                    selected
                      ? 'text-emerald-400 dark:text-slate-950'
                      : 'text-slate-400 dark:text-slate-400'
                  )}
                  aria-hidden="true"
                />
                <span>{tab.label}</span>
                {badge && (
                  <span
                    className={cn(
                      'min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold tabular-nums inline-flex items-center justify-center',
                      badge.urgent
                        ? selected
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                        : selected
                          ? 'bg-white/20 dark:bg-slate-950/20 text-current'
                          : 'bg-slate-200/90 dark:bg-slate-700 text-slate-600 dark:text-slate-200'
                    )}
                  >
                    {badge.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
});
