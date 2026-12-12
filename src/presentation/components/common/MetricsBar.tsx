import { memo } from 'react';
import { cn } from '@/presentation/utils/formatters';

export interface MetricItem {
  id: string;
  label: string;
  value: string | number;
  subtitle: string;
  accent?: 'default' | 'emerald' | 'amber';
  testId?: string;
}

interface MetricsBarProps {
  ariaLabel: string;
  testId?: string;
  items: readonly MetricItem[];
}

export const MetricsBar = memo(function MetricsBar({
  ariaLabel,
  testId,
  items,
}: MetricsBarProps) {
  return (
    <section
      aria-label={ariaLabel}
      data-testid={testId}
      className="bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-sm shadow-slate-900/[0.03] dark:shadow-black/30 grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-slate-100 dark:divide-slate-800 overflow-hidden"
    >
      {items.map((item) => (
        <div
          key={item.id}
          className="px-4 sm:px-5 py-3.5 sm:py-4 space-y-1 min-w-0 hover:bg-slate-50/75 dark:hover:bg-slate-900/45 transition-colors"
        >
          <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 truncate flex items-center gap-1.5">
            {item.accent === 'emerald' && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            )}
            {item.accent === 'amber' && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
            )}
            <span className="truncate">{item.label}</span>
          </p>
          <p
            data-testid={item.testId}
            className={cn(
              'text-xl sm:text-[26px] leading-tight font-bold tracking-tight font-display tabular-nums',
              item.accent === 'emerald'
                ? 'text-emerald-700 dark:text-emerald-400'
                : item.accent === 'amber'
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-[#0F172A] dark:text-slate-50'
            )}
          >
            {item.value}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums leading-snug">
            {item.subtitle}
          </p>
        </div>
      ))}
    </section>
  );
});
