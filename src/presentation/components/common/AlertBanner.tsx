import { memo } from 'react';
import { AlertCircle } from 'lucide-react';
import { cn } from '@/presentation/utils/formatters';

interface AlertBannerProps {
  message: string;
  tone?: 'error' | 'info' | 'success';
  onDismiss?: () => void;
  className?: string;
}

export const AlertBanner = memo(function AlertBanner({
  message,
  tone = 'error',
  onDismiss,
  className,
}: AlertBannerProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'px-4 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-3 leading-relaxed',
        tone === 'error'
          ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-200'
          : tone === 'success'
            ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
            : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200',
        className
      )}
    >
      <div className="flex items-start gap-2 min-w-0">
        {tone === 'error' && (
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        )}
        <span className="break-words">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="font-semibold underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          Kapat
        </button>
      )}
    </div>
  );
});
