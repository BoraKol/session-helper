import { memo } from 'react';
import { cn } from '@/presentation/utils/formatters';

interface BrandMarkProps {
  size?: 'sm' | 'md';
  variant?: 'default' | 'glass';
  className?: string;
}

export const BrandMark = memo(function BrandMark({
  size = 'md',
  variant = 'default',
  className,
}: BrandMarkProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'rounded-lg flex items-center justify-center shrink-0 transition-colors',
        size === 'sm' ? 'w-7 h-7' : 'w-8 h-8',
        variant === 'glass'
          ? 'bg-white/10 border border-white/15 text-white'
          : 'bg-[#0F172A] dark:bg-slate-900 dark:border dark:border-slate-700/80 text-white shadow-xs',
        className
      )}
    >
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none">
        <rect x="9.5" y="5" width="9.5" height="3.6" rx="1.8" fill="#10B981" />
        <rect x="6.5" y="10.2" width="11" height="3.6" rx="1.8" fill="#FFFFFF" />
        <rect
          x="5"
          y="15.4"
          width="9.5"
          height="3.6"
          rx="1.8"
          fill="#FFFFFF"
          fillOpacity="0.8"
        />
      </svg>
    </span>
  );
});
