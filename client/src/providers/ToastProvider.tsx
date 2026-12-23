import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { setSlowRequestHandler } from '@/lib/api';

type ToastVariant = 'default' | 'success' | 'error' | 'warning' | 'info';

interface ToastOptions {
  title?: string;
  description?: string;
  variant?: ToastVariant;
  duration?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
}

interface ToastContextValue {
  toast: (options: ToastOptions) => number;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const icons = {
  default: Info,
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

const styles: Record<ToastVariant, string> = {
  default: 'border-border bg-card text-card-foreground',
  success: 'border-success/30 bg-success-soft text-foreground',
  error: 'border-destructive/30 bg-destructive-soft text-foreground',
  warning: 'border-warning/30 bg-warning-soft text-foreground',
  info: 'border-accent/30 bg-accent-soft text-foreground',
};

const iconStyles: Record<ToastVariant, string> = {
  default: 'text-muted-foreground',
  success: 'text-success',
  error: 'text-destructive',
  warning: 'text-warning',
  info: 'text-accent',
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);
  const { t } = useTranslation();

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((options: ToastOptions) => {
    counter.current += 1;
    const id = counter.current;
    setToasts((current) => [...current.slice(-3), { ...options, id }]);
    return id;
  }, []);

  // One timer per toast, set when it appears: a new toast must not restart
  // the countdown of the ones already on screen. Errors/warnings stay
  // longer so a long Bangla message can actually be read.
  const timersRef = useRef(new Map<number, number>());
  useEffect(() => {
    for (const item of toasts) {
      if (timersRef.current.has(item.id)) continue;
      const fallback = item.variant === 'error' || item.variant === 'warning' ? 10_000 : 6_000;
      const timer = window.setTimeout(() => {
        timersRef.current.delete(item.id);
        dismiss(item.id);
      }, item.duration ?? fallback);
      timersRef.current.set(item.id, timer);
    }
    for (const [id, timer] of timersRef.current) {
      if (!toasts.some((item) => item.id === id)) {
        window.clearTimeout(timer);
        timersRef.current.delete(id);
      }
    }
  }, [toasts, dismiss]);
  useEffect(() => {
    const timers = timersRef.current;
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []);

  // Cold-start notice: a request pending >6s (free-tier API waking)
  // shows one localized toast, throttled so parallel slow requests do
  // not stack repeats.
  const lastWakingNoticeAt = useRef(0);
  useEffect(() => {
    setSlowRequestHandler(() => {
      const now = Date.now();
      if (now - lastWakingNoticeAt.current < 30_000) return;
      lastWakingNoticeAt.current = now;
      toast({ description: t('errors.serverWaking'), variant: 'info', duration: 8_000 });
    });
    return () => setSlowRequestHandler(null);
  }, [toast, t]);

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[90] lg:bottom-4 flex flex-col items-center gap-2 px-4 pb-[env(safe-area-inset-bottom)] sm:inset-x-auto sm:right-6 sm:items-end"
        aria-live="polite"
        aria-atomic="false"
      >
        {toasts.map((item) => {
          const variant = item.variant ?? 'default';
          const Icon = icons[variant];
          return (
            <div
              key={item.id}
              role={variant === 'error' ? 'alert' : 'status'}
              className={cn(
                'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border p-4 shadow-lg animate-fade-up',
                styles[variant],
              )}
            >
              <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', iconStyles[variant])} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                {item.title ? <p className="font-semibold leading-6">{item.title}</p> : null}
                {item.description ? (
                  <p className={cn('text-sm leading-6 text-muted-foreground', !item.title && 'text-foreground')}>
                    {item.description}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="-me-1 -mt-1 rounded-md p-1.5 text-muted-foreground transition hover:bg-foreground/5 hover:text-foreground"
                aria-label={t('common.close')}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within ToastProvider');
  return context;
}

/** Non-throwing variant for leaf components (share/listen buttons)
 *  that may render outside the toast tree in tests or previews. */
export function useOptionalToast(): ToastContextValue | null {
  return useContext(ToastContext);
}
