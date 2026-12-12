import { memo } from 'react';
import { Check, ChevronRight, X } from 'lucide-react';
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
  const steps = [
    {
      index: 1,
      done: hasSavedProfile,
      label: 'Kliniğinizi ekleyin',
      onClick: onAddClinic,
    },
    {
      index: 2,
      done: hasBookings,
      label: 'İlk randevuyu test edin',
      onClick: () => onSelectTab('simulator'),
    },
    {
      index: 3,
      done: hasDownloadedQr,
      label: '7/24 Linki & QR kartını alın',
      onClick: () => onSelectTab('wizard'),
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const progressPct = Math.round((completedCount / steps.length) * 100);

  return (
    <section
      aria-label="Hızlı başlangıç adımları"
      className="bg-white/95 dark:bg-[#0F172A] border border-slate-200/85 dark:border-slate-800 rounded-2xl px-4 py-3 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
        <div className="inline-flex items-center gap-2 pr-1">
          <span className="font-bold text-[#0F172A] dark:text-slate-100 whitespace-nowrap font-display">
            Hızlı Başlangıç
          </span>
          <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-semibold tabular-nums">
            {completedCount}/{steps.length}
          </span>
          <span
            aria-hidden="true"
            className="hidden sm:inline-block w-12 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
          >
            <span
              className="block h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {steps.map((step) => (
            <button
              key={step.index}
              type="button"
              onClick={step.onClick}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap font-medium',
                step.done
                  ? 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200/70 dark:border-emerald-500/25 text-emerald-800 dark:text-emerald-300'
                  : 'bg-slate-50 dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-emerald-300 dark:hover:border-emerald-500/40 hover:text-[#0F172A] dark:hover:text-slate-50'
              )}
            >
              <span
                className={cn(
                  'w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px] font-bold shrink-0',
                  step.done
                    ? 'bg-emerald-600 dark:bg-emerald-500 text-white dark:text-slate-950'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                )}
              >
                {step.done ? (
                  <Check className="w-2.5 h-2.5" aria-hidden="true" />
                ) : (
                  step.index
                )}
              </span>
              <span className={step.done ? 'line-through opacity-75' : ''}>
                {step.label}
              </span>
              {!step.done && (
                <ChevronRight
                  className="w-3 h-3 text-slate-400"
                  aria-hidden="true"
                />
              )}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        aria-label="Hızlı başlangıç çubuğunu kapat"
        onClick={onDismiss}
        className="self-end lg:self-auto p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </section>
  );
});
