import { Monitor, Moon, Sun } from 'lucide-react';
import {
  THEME_OPTIONS,
  type ThemePreference,
} from '@/infrastructure/storage/theme-storage';
import { useTheme } from '@/presentation/context/ThemeContext';
import { cn } from '@/presentation/utils/formatters';

interface ThemeToggleProps {
  variant?: 'segmented' | 'compact';
  className?: string;
}

function ThemeOptionIcon({
  value,
  className,
}: {
  value: ThemePreference;
  className?: string;
}) {
  if (value === 'light') {
    return <Sun className={className} aria-hidden="true" />;
  }
  if (value === 'dark') {
    return <Moon className={className} aria-hidden="true" />;
  }
  return <Monitor className={className} aria-hidden="true" />;
}

export function ThemeToggle({
  variant = 'segmented',
  className,
}: ThemeToggleProps) {
  const { preference, resolvedTheme, setPreference, cycleTheme } = useTheme();

  if (variant === 'compact') {
    const activeLabel =
      THEME_OPTIONS.find((o) => o.value === preference)?.label ?? 'Sistem';
    return (
      <button
        type="button"
        onClick={cycleTheme}
        aria-label={`Tema: ${activeLabel} (değiştirmek için tıklayın)`}
        title={`Tema: ${activeLabel} (${resolvedTheme === 'dark' ? 'Koyu' : 'Açık'})`}
        className={cn(
          'h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer',
          className
        )}
      >
        <ThemeOptionIcon
          value={preference}
          className={cn(
            'w-3.5 h-3.5 shrink-0',
            preference === 'dark'
              ? 'text-emerald-400'
              : preference === 'light'
                ? 'text-amber-500'
                : 'text-slate-500 dark:text-slate-400'
          )}
        />
        <span className="hidden sm:inline">{activeLabel}</span>
      </button>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="Tema seçimi"
      className={cn(
        'inline-flex items-center p-0.5 rounded-xl bg-slate-100/95 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 shrink-0',
        className
      )}
    >
      {THEME_OPTIONS.map((opt) => {
        const selected = preference === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`${opt.label} tema`}
            title={opt.description}
            onClick={() => setPreference(opt.value)}
            className={cn(
              'h-7 px-2 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 transition-all whitespace-nowrap shrink-0 cursor-pointer',
              selected
                ? 'bg-white dark:bg-slate-950 text-[#0F172A] dark:text-slate-50 shadow-xs ring-1 ring-slate-200/80 dark:ring-emerald-500/35'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            )}
          >
            <ThemeOptionIcon
              value={opt.value}
              className={cn(
                'w-3.5 h-3.5 shrink-0',
                selected && opt.value === 'dark'
                  ? 'text-emerald-400'
                  : selected && opt.value === 'light'
                    ? 'text-amber-500'
                    : ''
              )}
            />
            <span className="hidden sm:inline">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
