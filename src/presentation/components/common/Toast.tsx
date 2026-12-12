import { memo } from 'react';
import { AlertCircle, Check, Info, X } from 'lucide-react';
import { cn } from '@/presentation/utils/formatters';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastProps {
  message: string | null;
  tone?: ToastTone;
  toastKey?: number | string;
  onDismiss?: () => void;
}

const TONE_STYLES: Record<
  ToastTone,
  {
    iconBg: string;
    border: string;
    bar: string;
    label: string;
  }
> = {
  success: {
    iconBg: 'bg-emerald-500 text-slate-950',
    border: 'border-emerald-500/35 dark:border-emerald-400/35',
    bar: 'bg-emerald-500',
    label: 'Başarılı',
  },
  error: {
    iconBg: 'bg-rose-500 text-white',
    border: 'border-rose-500/40 dark:border-rose-400/40',
    bar: 'bg-rose-500',
    label: 'Uyarı',
  },
  info: {
    iconBg: 'bg-sky-500 text-slate-950',
    border: 'border-sky-500/35 dark:border-sky-400/35',
    bar: 'bg-sky-500',
    label: 'Bilgi',
  },
};

export const Toast = memo(function Toast({
  message,
  tone = 'success',
  toastKey,
  onDismiss,
}: ToastProps) {
  if (!message) return null;
  const style = TONE_STYLES[tone];

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
      className="fixed bottom-4 right-4 left-4 sm:left-auto z-[70] flex justify-center sm:justify-end pointer-events-none pb-[env(safe-area-inset-bottom)]"
    >
      <div
        key={toastKey ?? message}
        className={cn(
          'pointer-events-auto relative overflow-hidden w-full sm:w-auto sm:min-w-[300px] max-w-md rounded-2xl bg-[#0F172A]/95 dark:bg-slate-900/95 backdrop-blur-md text-white border shadow-2xl shadow-slate-950/35 animate-toast-in',
          style.border
        )}
      >
        <div className="px-4 py-3.5 flex items-start gap-3">
          <span
            className={cn(
              'w-6 h-6 rounded-full inline-flex items-center justify-center shrink-0 mt-0.5 shadow-xs',
              style.iconBg
            )}
          >
            {tone === 'error' ? (
              <AlertCircle className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
            ) : tone === 'info' ? (
              <Info className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
            ) : (
              <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />
            )}
          </span>

          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300 leading-none mb-1">
              {style.label}
            </p>
            <p className="text-xs font-medium text-white leading-snug">
              {message}
            </p>
          </div>

          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Bildirimi kapat"
              className="p-1 -mr-1 -mt-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="h-[3px] w-full bg-white/10">
          <div className={cn('h-full w-full animate-toast-progress', style.bar)} />
        </div>
      </div>
    </div>
  );
});
