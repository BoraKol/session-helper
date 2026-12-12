import { memo } from 'react';
import { cn } from '@/presentation/utils/formatters';

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
}

export const Switch = memo(function Switch({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
  size = 'md',
}: SwitchProps) {
  const isSm = size === 'sm';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
        isSm ? 'h-5 w-9' : 'h-6 w-11',
        checked
          ? 'bg-emerald-600 dark:bg-emerald-500'
          : 'bg-slate-300 dark:bg-slate-700'
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none inline-block rounded-full bg-white shadow-sm transform transition-transform',
          isSm ? 'h-4 w-4' : 'h-5 w-5',
          checked ? (isSm ? 'translate-x-4' : 'translate-x-5') : 'translate-x-0'
        )}
      />
    </button>
  );
});
