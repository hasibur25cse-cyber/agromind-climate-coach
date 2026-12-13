import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, BellRing, ChevronDown, ClipboardList, MessageSquareQuote, RefreshCw, Sprout } from 'lucide-react';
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
  const [openList, setOpenList] = useState<'alerts' | 'advice' | 'feedback' | null>(null);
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

      {!hasAny ? (
        <MotivatingEmpty title={t('impact.nothingTitle')} description={t('impact.nothingBody')} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            {(
              [
                { key: 'alerts' as const, label: t('impact.alertsSent'), value: data?.totalAlertsSent ?? 0, icon: BellRing, tone: 'bg-warning-soft text-warning' },
                { key: 'advice' as const, label: t('impact.adviceGiven'), value: data?.adviceGivenCount ?? 0, icon: ClipboardList, tone: 'bg-primary-soft text-primary' },
                { key: 'feedback' as const, label: t('impact.feedbackCount'), value: data?.feedbackRecordedCount ?? 0, icon: MessageSquareQuote, tone: 'bg-accent-soft text-accent' },
              ]
            ).map((item) => {
              const Icon = item.icon;
              const isOpen = openList === item.key;
              return (
                <Card key={item.key} className={isOpen ? 'ring-2 ring-primary/40' : undefined}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-label={`${item.label} — ${t('impact.viewList')}`}
                    onClick={() => setOpenList(isOpen ? null : item.key)}
                    className="block min-h-11 w-full rounded-xl p-5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span>
                        <span className="block text-xs font-semibold text-muted-foreground">{item.label}</span>
                        <span className="mt-2 block text-3xl font-bold tabular-nums">
                          {formatNumber(item.value, i18n.language)}
                        </span>
                        <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-primary">
                          {t('impact.viewList')}
                          <ChevronDown
                            className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                            aria-hidden="true"
                          />
                        </span>
                      </span>
                      <span className={`grid h-10 w-10 place-items-center rounded-lg ${item.tone}`}>
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </span>
                  </button>
                </Card>
              );
            })}
          </div>

          {openList ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  {t(
                    openList === 'alerts'
                      ? 'impact.alertsListTitle'
                      : openList === 'advice'
                        ? 'impact.adviceListTitle'
                        : 'impact.feedbackListTitle',
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {openList === 'alerts' ? (
                  (data?.lists?.alerts ?? []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t('impact.listEmpty')}</p>
                  ) : (
                    <ol className="space-y-2.5">
                      {(data?.lists?.alerts ?? []).map((alert, index) => (
                        <li key={`${alert.at}-${index}`} className="text-sm">
                          <span className="font-semibold">{t('impact.alertIssued')}</span>
                          <span className="block text-xs text-muted-foreground">
                            {formatDateTime(alert.at, i18n.language)}
                          </span>
                        </li>
                      ))}
                    </ol>
                  )
                ) : openList === 'advice' ? (
                  (data?.lists?.advice ?? []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t('impact.listEmpty')}</p>
                  ) : (
                    <ol className="space-y-4">
                      {(data?.lists?.advice ?? []).map((advice) => (
                        <li key={advice.id} className="text-sm">
                          <p className="text-xs text-muted-foreground">
                            {formatDateTime(advice.at, i18n.language)} · {t('common.confidence')}:{' '}
                            {t(`confidence.${advice.confidence}`, { defaultValue: t('common.unknown') })}
                          </p>
                          <p className="mt-1 font-semibold">{t('impact.adviceActions')}</p>
                          <ul className="mt-0.5 list-disc space-y-0.5 ps-5 leading-6">
                            {advice.actions.map((action, index) => (
                              <li key={index}>{action}</li>
                            ))}
                          </ul>
                          {advice.whyThisAdvice ? (
                            <p className="mt-1 leading-6 text-muted-foreground">{advice.whyThisAdvice}</p>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  )
                ) : (data?.lists?.feedback ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t('impact.listEmpty')}</p>
                ) : (
                  <ol className="space-y-2.5">
                    {(data?.lists?.feedback ?? []).map((feedback) => (
                      <li key={feedback.id} className="text-sm">
                        <span className="font-semibold">
                          {t('impact.followedLabel')}:{' '}
                          {t(
                            feedback.followed === 'yes'
                              ? 'impact.followedYes'
                              : feedback.followed === 'partly'
                                ? 'impact.followedPartly'
                                : 'impact.followedNo',
                          )}
                        </span>
                        {feedback.note ? <span className="block leading-6">{feedback.note}</span> : null}
                        <span className="block text-xs text-muted-foreground">
                          {formatDateTime(feedback.at, i18n.language)}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>
          ) : null}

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
                            {formatDateTime(event.at, i18n.language)}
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
