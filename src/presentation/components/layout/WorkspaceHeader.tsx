import { memo } from 'react';
import { Cpu, Database, LogOut, Plus, RotateCcw, Sparkles } from 'lucide-react';
import type { SectorKey, StoredClinicProfile, UserAccount } from '@/domain/entities';
import type { AiRuntimeStatus, StorageMode } from '@/domain/ports';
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

const VIEW_TABS: ReadonlyArray<{ id: WorkspaceTab; label: string }> = [
  { id: 'simulator', label: 'Randevu Akışı' },
  { id: 'practitioner', label: 'Randevular' },
  { id: 'sms', label: 'SMS Kuyruğu' },
  { id: 'templates', label: 'Şablonlar' },
  { id: 'wizard', label: 'Kurulum & QR' },
];

interface WorkspaceHeaderProps {
  user: UserAccount;
  workerMode: 'worker' | 'main-fallback';
  storageMode: StorageMode;
  aiStatus: AiRuntimeStatus;
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  activeClinic: StoredClinicProfile | null;
  savedProfiles: StoredClinicProfile[];
  busy: boolean;
  onSwitchSector: (sector: SectorKey) => void;
  onSelectSavedProfile: (profile: StoredClinicProfile) => void;
  onOpenAddClinic: () => void;
  onResetDemo: () => void;
  onLogout: () => void;
}

interface ClinicSwitcherProps {
  compact?: boolean;
  activeClinicId?: string;
  savedProfiles: StoredClinicProfile[];
  busy: boolean;
  onSwitchSector: (sector: SectorKey) => void;
  onSelectSavedProfile: (profile: StoredClinicProfile) => void;
  onOpenAddClinic: () => void;
}

const ClinicSwitcher = memo(function ClinicSwitcher({
  compact = false,
  activeClinicId,
  savedProfiles,
  busy,
  onSwitchSector,
  onSelectSavedProfile,
  onOpenAddClinic,
}: ClinicSwitcherProps) {
  return (
    <>
      {savedProfiles.map((prof) => {
        const active = activeClinicId === prof.id;
        return (
          <button
            key={prof.id}
            type="button"
            disabled={busy}
            onClick={() => onSelectSavedProfile(prof)}
            className={cn(
              'px-2.5 py-1 rounded-full font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60',
              compact ? 'text-[11px] border' : 'text-xs',
              active
                ? 'bg-emerald-600 dark:bg-emerald-500 text-white dark:text-slate-950 border-emerald-600 dark:border-emerald-500 shadow-xs'
                : compact
                  ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                  : 'text-emerald-800 dark:text-emerald-400 hover:bg-white/80 dark:hover:bg-slate-800'
            )}
          >
            {prof.businessName}
          </button>
        );
      })}
      {HEADER_SECTORS.map((sec) => {
        const active = activeClinicId === presetClinicId(sec);
        return (
          <button
            key={sec}
            type="button"
            disabled={busy}
            onClick={() => onSwitchSector(sec)}
            className={cn(
              'px-2.5 py-1 rounded-full font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60',
              compact ? 'text-[11px] border' : 'text-xs',
              active
                ? compact
                  ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
                  : 'bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-50 shadow-xs ring-1 ring-slate-200/70 dark:ring-slate-700'
                : compact
                  ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            )}
          >
            {SECTOR_SHORT_LABELS[sec]}
          </button>
        );
      })}
      <button
        type="button"
        onClick={onOpenAddClinic}
        title="Kendi kliniğinizi veya uzmanınızı ekleyin"
        className={cn(
          'px-2.5 py-1 rounded-full font-medium inline-flex items-center gap-1 transition-all whitespace-nowrap shrink-0 cursor-pointer',
          compact
            ? 'text-[11px] border border-dashed border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-white dark:bg-slate-900'
            : 'text-xs text-emerald-700 dark:text-emerald-400 hover:bg-white dark:hover:bg-slate-800 hover:text-emerald-900 dark:hover:text-emerald-300'
        )}
      >
        <Plus className="w-3 h-3" aria-hidden="true" />
        Klinik Ekle
      </button>
    </>
  );
});

export const WorkspaceHeader = memo(function WorkspaceHeader({
  user,
  workerMode,
  storageMode,
  aiStatus,
  activeTab,
  onSelectTab,
  activeClinic,
  savedProfiles,
  busy,
  onSwitchSector,
  onSelectSavedProfile,
  onOpenAddClinic,
  onResetDemo,
  onLogout,
}: WorkspaceHeaderProps) {
  const userInitial = (user.displayName || user.email || 'D')
    .trim()
    .slice(0, 1)
    .toLocaleUpperCase('tr-TR');

  return (
    <>
      <header className="sticky top-0 z-30 bg-white/85 dark:bg-[#0B1222]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-[1400px] mx-auto px-3.5 sm:px-6 h-15 flex items-center justify-between gap-2.5 sm:gap-3">
          {/* Brand */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              onSelectTab('simulator');
            }}
            className="flex items-center gap-2.5 shrink-0 group min-w-0"
          >
            <BrandMark className="group-hover:bg-slate-800 dark:group-hover:border-emerald-500/50" />
            <div className="flex flex-col leading-none min-w-0">
              <span className="text-[15px] font-bold tracking-tight text-[#0F172A] dark:text-slate-50 font-display whitespace-nowrap">
                Session Helper
              </span>
              <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
                <span>Randevu Asistanı</span>
                {workerMode === 'worker' && (
                  <span
                    title="Hesaplamalar ayrı Web Worker thread üzerinde çalışır; UI akıcı kalır"
                    className="hidden xl:inline-flex items-center gap-0.5 text-[10px] text-emerald-700 dark:text-emerald-400 font-medium"
                  >
                    <Cpu className="w-2.5 h-2.5" aria-hidden="true" />
                    Worker
                  </span>
                )}
                <span
                  title={
                    storageMode === 'neon-postgres' && !user.isDemo
                      ? 'Veriler Vercel Serverless API üzerinden Neon PostgreSQL bulut veritabanında şifreli saklanır'
                      : 'Demo/Yerel mod: veriler tarayıcınızda AES-256-GCM şifreli olarak tutulur'
                  }
                  className={cn(
                    'hidden xl:inline-flex items-center gap-0.5 text-[10px] font-medium',
                    storageMode === 'neon-postgres' && !user.isDemo
                      ? 'text-sky-700 dark:text-sky-400'
                      : 'text-slate-500 dark:text-slate-400'
                  )}
                >
                  <Database className="w-2.5 h-2.5" aria-hidden="true" />
                  {storageMode === 'neon-postgres' && !user.isDemo
                    ? 'Neon DB'
                    : 'Yerel'}
                </span>
                {aiStatus.enabled && (
                  <span
                    title={`Adaptif Gemini (${aiStatus.activeModel ?? aiStatus.minModel}) · Yoğunluk: ${aiStatus.loadLevel === 'high' ? 'Yüksek' : aiStatus.loadLevel === 'medium' ? 'Orta' : 'Düşük'} · Taban: ${aiStatus.minModel}`}
                    className="hidden xl:inline-flex items-center gap-0.5 text-[10px] text-violet-700 dark:text-violet-400 font-medium"
                  >
                    <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                    {(aiStatus.activeModel ?? aiStatus.minModel).replace('gemini-', 'G-')}
                  </span>
                )}
              </span>
            </div>
          </a>

          {/* Desktop Clinic Switcher */}
          <div
            role="group"
            aria-label="Sektör ve klinik seçimi"
            className="hidden min-[1380px]:inline-flex items-center gap-0.5 p-1 rounded-full bg-slate-100/90 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 max-w-[540px] overflow-x-auto no-scrollbar"
          >
            <ClinicSwitcher
              activeClinicId={activeClinic?.id}
              savedProfiles={savedProfiles}
              busy={busy}
              onSwitchSector={onSwitchSector}
              onSelectSavedProfile={onSelectSavedProfile}
              onOpenAddClinic={onOpenAddClinic}
            />
          </div>

          {/* View Tabs + Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <nav
              aria-label="Görünüm seçimi"
              role="tablist"
              className="hidden md:inline-flex items-center p-1 rounded-xl bg-slate-100/90 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
            >
              {VIEW_TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => onSelectTab(tab.id)}
                    className={cn(
                      'px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer',
                      selected
                        ? 'bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    )}
                  >
                    {tab.label}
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

            <div className="inline-flex items-center gap-1.5 pl-1 pr-1.5 py-1 rounded-lg border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900">
              <span
                title={user.displayName}
                className="w-6 h-6 rounded-md bg-emerald-600 dark:bg-emerald-500 text-white dark:text-slate-950 text-[11px] font-semibold inline-flex items-center justify-center shrink-0"
              >
                {userInitial}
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

      {/* Mobile & Medium Sub-Bar */}
      <div className="min-[1380px]:hidden bg-white/85 dark:bg-[#0B1222]/85 border-b border-slate-200/70 dark:border-slate-800 px-3.5 sm:px-6 py-2 space-y-2">
        <div
          role="tablist"
          aria-label="Mobil görünüm seçimi"
          className="md:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
        >
          {VIEW_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => onSelectTab(tab.id)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors',
                activeTab === tab.id
                  ? 'bg-[#0F172A] dark:bg-emerald-500 text-white dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-50'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div
          role="group"
          aria-label="Sektör ve klinik seçimi"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        >
          <ClinicSwitcher
            compact
            activeClinicId={activeClinic?.id}
            savedProfiles={savedProfiles}
            busy={busy}
            onSwitchSector={onSwitchSector}
            onSelectSavedProfile={onSelectSavedProfile}
            onOpenAddClinic={onOpenAddClinic}
          />
        </div>
      </div>
    </>
  );
});
