import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertOctagon, Copy, Home, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from './ToastProvider';

function ErrorFallback({ error, onReset }: { error: Error | null; onReset: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const errorId = error?.message ? `${error.name}: ${error.message}` : 'unknown';

  return (
    <main className="grid min-h-screen place-items-center bg-background px-5 py-16">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-8 text-center shadow-md">
        <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-destructive-soft text-destructive">
          <AlertOctagon className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="text-2xl">{t('errors.genericTitle')}</h1>
        <p className="mt-3 text-muted-foreground">{t('errors.genericBody')}</p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button onClick={() => window.location.reload()}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {t('common.retry')}
          </Button>
          <Button variant="outline" onClick={() => (window.location.href = '/')}>
            <Home className="h-4 w-4" aria-hidden="true" />
            {t('errors.backHome')}
          </Button>
        </div>
        <details className="mt-8 text-start">
          <summary className="cursor-pointer text-sm text-muted-foreground">
            {t('errors.errorId')}
          </summary>
          <div className="mt-2 flex items-start gap-2 rounded-lg bg-muted p-3">
            <code className="min-w-0 flex-1 break-all text-xs text-muted-foreground">{errorId}</code>
            <button
              type="button"
              className="shrink-0 rounded p-1 text-muted-foreground hover:text-foreground"
              aria-label={t('common.copy')}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(errorId);
                  toast({ description: t('common.copied'), variant: 'success' });
                } catch {
                  toast({ description: t('errors.genericBody'), variant: 'error' });
                }
              }}
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </details>
        <button
          type="button"
          onClick={onReset}
          className="mt-6 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          {t('errors.chunkErrorBody')}
        </button>
      </div>
    </main>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error('Unhandled UI error', error, info.componentStack);
    }
  }

  reset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return <ErrorFallback error={this.state.error} onReset={this.reset} />;
    }
    return this.props.children;
  }
}
