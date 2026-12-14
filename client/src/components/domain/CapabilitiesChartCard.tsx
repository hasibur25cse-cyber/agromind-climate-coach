import { Suspense, lazy } from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart3 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/common/States';
import { useCapabilities } from '@/api/hooks';

// Chart.js is lazy-loaded so it never enters the initial bundle.
const CapabilitiesChartJs = lazy(() => import('./viz/CapabilitiesChartJs'));

/**
 * Chart.js bar chart of the live capability registry
 * (GET /api/system/capabilities), grouped by category. Shows only what
 * the production API reports; loading/error states are honest.
 */
export function CapabilitiesChartCard({ className }: { className?: string }) {
  const { t } = useTranslation();
  const query = useCapabilities();
  const registry = query.data;

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
          {t('docs.live.chartTitle')}
          {registry ? (
            <span className="text-sm font-normal text-muted-foreground">
              ({registry.count})
            </span>
          ) : null}
        </CardTitle>
        <CardDescription>{t('docs.live.chartIntro')}</CardDescription>
      </CardHeader>
      <CardContent className="pt-0">
        {query.error ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} compact />
        ) : query.isPending || !registry ? (
          <div className="h-64 animate-pulse rounded-xl bg-muted" aria-label={t('common.loading')} />
        ) : (
          <Suspense
            fallback={
              <div className="h-64 animate-pulse rounded-xl bg-muted" aria-label={t('common.loading')} />
            }
          >
            <CapabilitiesChartJs capabilities={registry.capabilities} />
          </Suspense>
        )}
      </CardContent>
    </Card>
  );
}
