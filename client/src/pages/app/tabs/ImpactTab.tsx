import { useTranslation } from 'react-i18next';
import { Activity, BellRing, ClipboardList, ExternalLink, MessageSquareQuote, RefreshCw, Sprout, TrendingUp } from 'lucide-react';
import type { Farm } from '@/api/types';
import { useImpact } from '@/api/hooks';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, MotivatingEmpty, StatsSkeleton } from '@/components/common/States';
import { SummaryBanner } from '@/components/common/SummaryBanner';
import { formatDateTime, formatNumber } from '@/lib/utils';

function eventKey(action: string): string {
  const normalized = action.toLowerCase();
  if (normalized.includes('alert')) return 'impact.eventAlert';
  if (normalized.includes('advice')) return 'impact.eventAdvice';
  if (normalized.includes('feedback')) return 'impact.eventFeedback';
  if (normalized.includes('export')) return 'impact.eventExport';
  return 'impact.eventOther';
}

export function ImpactTab({ farm }: { farm: Farm }) {
  const { t, i18n } = useTranslation();
  const impactQuery = useImpact(farm.id);
  const data = impactQuery.data;

  const totalFeedback =
    (data?.actionsFollowedSummary.yes ?? 0) +
    (data?.actionsFollowedSummary.partly ?? 0) +
    (data?.actionsFollowedSummary.no ?? 0);
  const hasAny = Boolean(
    data &&
      (data.totalAlertsSent > 0 ||
        data.adviceGivenCount > 0 ||
        data.feedbackRecordedCount > 0 ||
        data.recentAuditEvents.length > 0),
  );
  const followedPercent =
    totalFeedback > 0 ? Math.round(((data?.actionsFollowedSummary.yes ?? 0) / totalFeedback) * 100) : null;
  let impactSummary = t('summary.impact.empty');
  if (hasAny) {
    impactSummary = t('summary.impact.result', { alerts: data?.totalAlertsSent ?? 0, advice: data?.adviceGivenCount ?? 0 });
    if (followedPercent !== null) {
      impactSummary += ' ' + t('summary.impact.followed', { percent: followedPercent });
    }
  }

  if (impactQuery.isPending) {
    return (
      <div className="space-y-4">
        <SummaryBanner tone="impact">{t('summary.impact.loading')}</SummaryBanner>
        <StatsSkeleton cards={3} />
      </div>
    );
  }

  if (impactQuery.error) {
    return (
      <div className="space-y-4">
        <SummaryBanner tone="impact">{t('summary.impact.error')}</SummaryBanner>
        <ErrorState
          error={impactQuery.error}
          title={t('impact.activationTitle')}
          description={t('impact.activationBody')}
          onRetry={() => impactQuery.refetch()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SummaryBanner tone="impact">{impactSummary}</SummaryBanner>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl text-tab-impact">{t('impact.title')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t('impact.subtitle')}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => impactQuery.refetch()} loading={impactQuery.isFetching} loadingLabel={t('common.loading')}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          {t('common.refresh')}
        </Button>
      </div>

      <Alert variant="info">{t('impact.noEstimates')}</Alert>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />
            {t('market.title')}
          </CardTitle>
          <CardDescription>{t('market.subtitle')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Alert variant="warning" title={t('market.notIntegratedTitle')}>
            {t('market.notIntegratedBody')}
          </Alert>
          <p className="text-sm text-muted-foreground">{t('market.honestyNote')}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <a
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline"
              href="http://www.dam.gov.bd/"
              target="_blank"
              rel="noreferrer"
            >
              {t('market.damLink')}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <a
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline"
              href="https://bbs.gov.bd/"
              target="_blank"
              rel="noreferrer"
            >
              {t('market.bbsLink')}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </CardContent>
      </Card>

      {!hasAny ? (
        <MotivatingEmpty title={t('impact.nothingTitle')} description={t('impact.nothingBody')} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              { label: t('impact.alertsSent'), value: data?.totalAlertsSent ?? 0, icon: BellRing, tone: 'bg-warning-soft text-warning' },
              { label: t('impact.adviceGiven'), value: data?.adviceGivenCount ?? 0, icon: ClipboardList, tone: 'bg-primary-soft text-primary' },
              { label: t('impact.feedbackCount'), value: data?.feedbackRecordedCount ?? 0, icon: MessageSquareQuote, tone: 'bg-accent-soft text-accent' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.label}>
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-muted-foreground">{item.label}</p>
                        <p className="mt-2 text-3xl font-bold tabular-nums">
                          {formatNumber(item.value, i18n.language)}
                        </p>
                      </div>
                      <span className={`grid h-10 w-10 place-items-center rounded-lg ${item.tone}`}>
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Sprout className="h-4 w-4 text-primary" aria-hidden="true" />
                  {t('advice.feedbackTitle')}
                </CardTitle>
                <CardDescription>{t('advice.feedbackBody')}</CardDescription>
              </CardHeader>
              <CardContent>
                {totalFeedback === 0 ? (
                  <p className="text-sm text-muted-foreground">{t('common.notAvailable')}</p>
                ) : (
                  <div className="space-y-3">
                    {(
                      [
                        { key: 'yes' as const, label: t('impact.followedYes'), color: 'bg-risk-low' },
                        { key: 'partly' as const, label: t('impact.followedPartly'), color: 'bg-risk-moderate' },
                        { key: 'no' as const, label: t('impact.followedNo'), color: 'bg-risk-high' },
                      ]
                    ).map((row) => {
                      const value = data?.actionsFollowedSummary[row.key] ?? 0;
                      const percent = totalFeedback > 0 ? Math.round((value / totalFeedback) * 100) : 0;
                      return (
                        <div key={row.key}>
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold">{row.label}</span>
                            <span className="tabular-nums text-muted-foreground">
                              {formatNumber(value, i18n.language)} · {formatNumber(percent, i18n.language)}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                            <div className={`h-full rounded-full ${row.color}`} style={{ width: `${percent}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Activity className="h-4 w-4 text-accent" aria-hidden="true" />
                  {t('impact.ledgerTitle')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {!data?.recentAuditEvents.length ? (
                  <p className="text-sm text-muted-foreground">{t('impact.ledgerEmpty')}</p>
                ) : (
                  <ol className="space-y-3">
                    {data.recentAuditEvents.map((event, index) => (
                      <li key={`${event.at}-${index}`} className="flex items-start gap-2.5 text-sm">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="font-semibold">{t(eventKey(event.action))}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatDateTime(event.at, i18n.language)} · <span className="font-mono text-2xs">{event.action}</span>
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {impactQuery.data ? (
        <p className="text-2xs text-muted-foreground">
          {farm.name} · {t('impact.noEstimates')}
          {impactQuery.data.evaluatedAt
            ? ` · ${t('impact.evaluatedAt')}: ${formatDateTime(impactQuery.data.evaluatedAt, i18n.language)}`
            : ''}
        </p>
      ) : null}

      {impactQuery.isFetching && !impactQuery.isPending ? (
        <Skeleton className="h-1 w-full" />
      ) : null}
    </div>
  );
}
