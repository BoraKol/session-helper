import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { logger } from '@/infrastructure/logging/logger';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  friendlyMessage: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = {
    hasError: false,
    friendlyMessage: '',
  };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return {
      hasError: true,
      friendlyMessage:
        'Arayüz işlenirken beklenmeyen bir sorun oluştu. Sayfayı yenileyerek kaldığınız yerden güvenle devam edebilirsiniz.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    logger.error('error-boundary', error.message, {
      stack: info.componentStack?.slice(0, 400),
    });
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-dot-grid flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl dark:shadow-slate-950/60 p-6 text-center space-y-4">
            <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 mx-auto flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-base font-semibold text-[#0F172A] dark:text-slate-50">
                Bir sorun oluştu
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {this.state.friendlyMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Sayfayı Yenile
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
