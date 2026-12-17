import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Construction,
  Inbox,
  RefreshCw,
  Sprout,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Skeleton, SkeletonText } from '@/components/ui/skeleton';
import { ApiError, ERROR_CODE_MESSAGES } from '@/lib/api';
import { cn } from '@/lib/utils';

export function SectionHeading({
  eyebrow,
  title,
  description,
  align = 'start',
  className,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  align?: 'start' | 'center';
  className?: string;
  actions?: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-4',
        align === 'center' && 'items-center text-center',
        actions && 'sm:flex-row sm:items-end sm:justify-between',
        className,
      )}
    >
      <div className={cn('max-w-2xl', align === 'center' && 'mx-auto')}>
        {eyebrow ? (
          <p className={cn('eyebrow mb-3 flex items-center gap-2.5', align === 'center' && 'justify-center')}>
            <span className="h-px w-7 bg-accent/50" aria-hidden="true" />
            {eyebrow}
          </p>
        ) : null}
        <h2 className="text-title">{title}</h2>
        {description ? <p className="mt-3 max-w-xl text-[1.02rem] leading-8 text-muted-foreground">{description}</p> : null}
      </div>
      {actions}
    </div>
  );
}

/**
 * Page header shared by every signed-in page — farmer, officer and admin
 * alike. Deep-green portal banner with a large Bangla-first headline, as in
 * the approved inner-page look; flat colour, no gradient or glow.
 */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  icon: Icon,
  iconClassName,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  eyebrow?: string;
  icon?: LucideIcon;
  /** Optional soft tone for the icon tile, e.g. to tell two similar pages apart. */
  iconClassName?: string;
}) {
  return (
    <div className="relative mb-5 overflow-hidden rounded-2xl bg-banner text-banner-foreground shadow-sm sm:mb-6">
      {/* One quiet tonal shape, like a field edge — decoration stays restrained. */}
      <span
        className="pointer-events-none absolute -end-10 -top-16 h-40 w-40 rounded-full bg-banner-soft/10"
        aria-hidden="true"
      />
      <span
        className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-accent/70"
        aria-hidden="true"
      />
      <div className="relative flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5">
        <div className="min-w-0">
          {eyebrow ? (
            <p className="eyebrow mb-1 flex items-center gap-2.5 text-banner-soft">
              <span className="h-px w-7 bg-banner-soft/60" aria-hidden="true" />
              {eyebrow}
            </p>
          ) : null}
          <h1 className="flex items-center gap-3 text-title">
            {Icon ? (
              <span className={cn('icon-tile h-10 w-10 shrink-0 rounded-full bg-banner-foreground/10 text-banner-soft ring-1 ring-banner-foreground/20', iconClassName)}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
            ) : null}
            {title}
          </h1>
          {description ? (
            <p className="mt-1.5 max-w-2xl leading-6 text-banner-foreground/85">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
  compact = false,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  /** Smaller padding/icon for use inside a card rather than a whole page. */
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        'relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-line-strong/60 bg-muted/25 px-6 text-center',
        compact ? 'py-8' : 'py-14',
        className,
      )}
    >
      <div className={cn('relative', compact ? 'mb-3' : 'mb-5')}>
        <span
          className={cn(
            'icon-tile rounded-full bg-primary-soft/70 text-primary ring-1 ring-primary/15',
            compact ? 'h-11 w-11' : 'h-14 w-14',
          )}
        >
          <Icon className={compact ? 'h-5 w-5' : 'h-6 w-6'} aria-hidden="true" />
        </span>
      </div>
      <h3 className={compact ? 'text-base font-semibold' : 'text-lg'}>{title}</h3>
      {description ? <p className="mt-2 max-w-md text-sm leading-7 text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  error,
  title,
  description,
  onRetry,
  className,
  compact = false,
}: {
  error?: unknown;
  title?: string;
  description?: string;
  onRetry?: () => void;
  className?: string;
  compact?: boolean;
}) {
  const { t } = useTranslation();

  if (error instanceof ApiError && error.isNotImplemented) {
    return (
      <ActivationState
        title={title}
        description={description}
        className={className}
        compact={compact}
      />
    );
  }

  const apiError = error instanceof ApiError ? error : null;
  const messageKey = apiError ? ERROR_CODE_MESSAGES[apiError.code] : null;
  const fallback =
    apiError?.status === 0
      ? t('errors.network')
      : apiError?.status === 403
        ? t('errors.forbidden')
        : apiError?.status === 404
          ? t('errors.notFound')
          : t('errors.server');

  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border border-destructive/20 bg-gradient-to-b from-destructive-soft/70 to-card/40 px-6 py-12 text-center',
        className,
      )}
    >
      <div className="icon-tile mb-4 h-12 w-12 bg-card text-destructive ring-1 ring-destructive/15">
        {apiError?.isNetwork ? (
          <WifiOff className="h-6 w-6" aria-hidden="true" />
        ) : (
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        )}
      </div>
      <h3 className="text-lg">{title ?? t('errors.genericTitle')}</h3>
      <p className="mt-2 max-w-md text-sm leading-7 text-muted-foreground">
        {description ?? (messageKey ? t(messageKey) : fallback)}
      </p>
      {apiError?.requestId ? (
        <p className="mt-2 text-2xs text-muted-foreground">
          {t('errors.errorId')}: <code>{apiError.requestId}</code>
        </p>
      ) : null}
      {onRetry ? (
        <Button variant="outline" onClick={onRetry} className="mt-5">
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {t('common.retry')}
        </Button>
      ) : null}
    </div>
  );
}

export function ActivationState({
  title,
  description,
  className,
  compact = false,
}: {
  title?: string;
  description?: string;
  className?: string;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-xl border border-accent/25 bg-accent-soft/60 text-start',
        compact ? 'p-5' : 'p-6 sm:p-8',
        className,
      )}
      role="status"
      data-state="activation"
    >
      <div className="flex items-start gap-4">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-card text-accent shadow-xs">
          <Construction className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 className="text-base font-semibold">{title ?? t('errors.notImplemented')}</h3>
          <p className="mt-1.5 text-sm leading-7 text-muted-foreground">
            {description ?? t('errors.notImplemented')}
          </p>
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-card px-2.5 py-1 text-2xs font-semibold text-accent">
            <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-accent" aria-hidden="true" />
            {t('common.comingSoon')}
          </p>
        </div>
      </div>
    </div>
  );
}

export function DataQualityBanner({
  state,
  days,
  onRefresh,
  refreshing,
}: {
  state: 'good' | 'stale' | 'missing' | 'pending';
  days?: number | null;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const { t } = useTranslation();
  if (state === 'good') return null;

  const variant = state === 'missing' ? 'warning' : state === 'stale' ? 'warning' : 'info';
  const title = {
    missing: t('dashboard.dataQualityMissing'),
    stale: t('dashboard.dataQualityStale', { days: days ?? '—' }),
    pending: t('dashboard.dataQualityPending'),
    good: '',
  }[state];

  return (
    <Alert variant={variant} title={title} className="mb-5">
      {onRefresh ? (
        <button
          type="button"
          onClick={onRefresh}
          className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-accent underline underline-offset-4 disabled:opacity-60"
          disabled={refreshing}
        >
          <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} aria-hidden="true" />
          {t('common.refresh')}
        </button>
      ) : null}
    </Alert>
  );
}

export function StatsSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true">
      {Array.from({ length: cards }).map((_, index) => (
        <Card key={index} className="space-y-3 p-5">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-20" />
          <Skeleton className="h-3 w-36" />
        </Card>
      ))}
    </div>
  );
}

/**
 * Row-list loading placeholder (admin lists, officer inbox, message threads).
 * Replaces bare "loading…" text and blank pulsing blocks so every role's
 * lists load the same way.
 */
export function ListSkeleton({ rows = 5, className }: { rows?: number; className?: string }) {
  const { t } = useTranslation();
  return (
    <Card className={cn('divide-y divide-border/70', className)} aria-busy="true">
      <span className="sr-only" role="status">
        {t('common.loading')}
      </span>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-3.5 p-4 sm:px-5" aria-hidden="true">
          <Skeleton className="h-11 w-11 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className={cn('h-4', index % 3 === 0 ? 'w-2/5' : index % 3 === 1 ? 'w-1/3' : 'w-1/2')} />
            <Skeleton className="h-3.5 w-3/5" />
          </div>
          <Skeleton className="hidden h-8 w-20 shrink-0 rounded-full sm:block" />
        </div>
      ))}
    </Card>
  );
}

/** In-card loading lines, replacing bare "loading…" text inside a card. */
export function InlineSkeleton({ lines = 3, className }: { lines?: number; className?: string }) {
  const { t } = useTranslation();
  return (
    <div className={className} aria-busy="true">
      <span className="sr-only" role="status">
        {t('common.loading')}
      </span>
      <SkeletonText lines={lines} />
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <div className="space-y-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-9 w-64 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Card key={index} className="space-y-4 p-5">
            <div className="flex items-center gap-3">
              <Skeleton className="h-10 w-10 rounded-lg" />
              <Skeleton className="h-4 w-28" />
            </div>
            <Skeleton className="h-24 w-full rounded-lg" />
            <Skeleton className="h-4 w-2/3" />
          </Card>
        ))}
      </div>
    </div>
  );
}

export function MotivatingEmpty({
  title,
  description,
  className,
}: {
  title: string;
  description: string;
  className?: string;
}) {
  return (
    <div className={cn('rounded-2xl border border-primary/15 bg-primary-soft/40 p-8 text-center sm:p-12', className)}>
      <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-full bg-card text-primary shadow-sm">
        <Sprout className="h-7 w-7" aria-hidden="true" />
      </div>
      <h3 className="text-xl">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-muted-foreground">{description}</p>
    </div>
  );
}
