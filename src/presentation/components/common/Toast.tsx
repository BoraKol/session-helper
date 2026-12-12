import { memo } from 'react';
import { Check, X } from 'lucide-react';

interface ToastProps {
  message: string | null;
  onDismiss?: () => void;
}

export const Toast = memo(function Toast({ message, onDismiss }: ToastProps) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 flex justify-center sm:justify-end pointer-events-none pb-[env(safe-area-inset-bottom)]"
    >
      <div className="pointer-events-auto max-w-md pl-3.5 pr-2.5 py-2.5 rounded-xl bg-[#0F172A] dark:bg-slate-800 text-white border border-slate-700/80 shadow-2xl text-xs font-medium inline-flex items-center gap-2.5 animate-enter">
        <span className="w-4 h-4 rounded-full bg-emerald-500 text-slate-950 inline-flex items-center justify-center shrink-0">
          <Check className="w-2.5 h-2.5 stroke-[3]" aria-hidden="true" />
        </span>
        <span className="leading-snug">{message}</span>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Bildirimi kapat"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
});
