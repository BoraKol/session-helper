import { memo } from 'react';
import { Check, X } from 'lucide-react';
import type { WorkspaceTab } from '@/presentation/context/WorkspaceContext';
import { cn } from '@/presentation/utils/formatters';

interface QuickStartBannerProps {
  hasSavedProfile: boolean;
  hasBookings: boolean;
  hasDownloadedQr: boolean;
  onAddClinic: () => void;
  onSelectTab: (tab: WorkspaceTab) => void;
  onDismiss: () => void;
}

export const QuickStartBanner = memo(function QuickStartBanner({
  hasSavedProfile,
  hasBookings,
  hasDownloadedQr,
  onAddClinic,
  onSelectTab,
  onDismiss,
}: QuickStartBannerProps) {
  return (
    <section
      aria-label="Hızlı başlangıç adımları"
      className="bg-white dark:bg-[#0F172A] border border-slate-200/85 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
        <span className="font-semibold text-[#0F172A] dark:text-slate-100 whitespace-nowrap">
          Hızlı Başlangıç
        </span>

        <button
          type="button"
          onClick={onAddClinic}
          className={cn(
            'inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap font-medium',
            hasSavedProfile
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-slate-700 dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-slate-50'
          )}
        >
          <span
            className={cn(
              'w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px] font-bold shrink-0',
              hasSavedProfile
                ? 'bg-emerald-600 dark:bg-emerald-500 text-white dark:text-slate-950'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            )}
          >
            {hasSavedProfile ? <Check className="w-2.5 h-2.5" aria-hidden="true" /> : '1'}
          </span>
          <span className={hasSavedProfile ? 'line-through opacity-75' : ''}>
            Kliniğinizi ekleyin
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('simulator')}
          className={cn(
            'inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap font-medium',
            hasBookings
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-slate-700 dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-slate-50'
          )}
        >
          <span
            className={cn(
              'w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px] font-bold shrink-0',
              hasBookings
                ? 'bg-emerald-600 dark:bg-emerald-500 text-white dark:text-slate-950'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            )}
          >
            {hasBookings ? <Check className="w-2.5 h-2.5" aria-hidden="true" /> : '2'}
          </span>
          <span className={hasBookings ? 'line-through opacity-75' : ''}>
            İlk test randevusunu oluşturun
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('wizard')}
          className={cn(
            'inline-flex items-center gap-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap',
            hasDownloadedQr
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-slate-700 dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-slate-50'
          )}
        >
          <span
            className={cn(
              'w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px] font-bold shrink-0',
              hasDownloadedQr
                ? 'bg-emerald-600 dark:bg-emerald-500 text-white dark:text-slate-950'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            )}
          >
            {hasDownloadedQr ? (
              <Check className="w-2.5 h-2.5" aria-hidden="true" />
            ) : (
              '3'
            )}
          </span>
          <span className={hasDownloadedQr ? 'line-through opacity-75' : ''}>
            Masa QR kartını indirin
          </span>
        </button>
      </div>

      <button
        type="button"
        aria-label="Hızlı başlangıç çubuğunu kapat"
        onClick={onDismiss}
        className="self-end lg:self-auto p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </section>
  );
});
