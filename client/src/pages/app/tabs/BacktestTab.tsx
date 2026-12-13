import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarRange, History, PlayCircle, ShieldAlert, Database, Ruler } from 'lucide-react';
import type { Farm } from '@/api/types';
import { useBacktest } from '@/api/hooks';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label, FieldError, FieldHint } from '@/components/ui/label';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/common/States';
import { RiskBadge, RiskTypeIcon } from '@/components/common/RiskBadge';
import { SummaryBanner } from '@/components/common/SummaryBanner';
import { formatDate, formatDateTime } from '@/lib/utils';
import { getApiErrorMessage } from '@/lib/errors';

function isoDaysAgo(daysAgo: number): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

/**
 * Default period (fix 2026-12-13): the old default ended TODAY, but the
 * server requires a retrospective period ending before today — so
 * pressing "run" with the untouched defaults always errored. Default
 * to the last 365 days ending yesterday, which always validates.
 */
export function defaultBacktestPeriod(): { start: string; end: string } {
  return { start: isoDaysAgo(365), end: isoDaysAgo(1) };
}

export function BacktestTab({ farm }: { farm: Farm }) {
  const { t, i18n } = useTranslation();
  const [start, setStart] = useState(() => defaultBacktestPeriod().start);
  const [end, setEnd] = useState(() => defaultBacktestPeriod().end);
  const [errors, setErrors] = useState<{ start?: string; end?: string }>({});
  const backtest = useBacktest(farm.id);
  const today = isoDaysAgo(0);
  const yesterday = isoDaysAgo(1);

  const validate = (): boolean => {
    const next: { start?: string; end?: string } = {};
    if (!start) next.start = t('backtest.dateRequired');
    if (!end) next.end = t('backtest.dateRequired');
    if (start && end) {
      if (new Date(start) > new Date(end)) {
        next.end = t('backtest.dateOrder');
      } else if (end >= today) {
        next.end = t('backtest.dateFuture');
      } else {
        const days = (new Date(end).getTime() - new Date(start).getTime()) / 86_400_000;
        if (days > 366) next.end = t('backtest.rangeHint');
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const run = async () => {
    if (!validate()) return;
    try {
      await backtest.mutateAsync({ periodStart: start, periodEnd: end });
    } catch {
      /* surfaced below */
    }
  };

  const result = backtest.data;
  const backtestSummary = backtest.isPending
  ? t('summary.backtest.running')
    : result
  ? t('summary.backtest.result', { count: result.alertsCount, high: result.alerts.filter((alert) => alert.level === 'high').length })
    : t('summary.backtest.empty');

  return (
    <div className="space-y-5">
      <SummaryBanner tone="backtest">{backtestSummary}</SummaryBanner>
      <div>
        <h2 className="text-xl text-tab-backtest">{t('backtest.title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('backtest.subtitle')}</p>
      </div>

      <Alert variant="info" title={t('backtest.permanentLabel')}>
        {t('backtest.rangeHint')}
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarRange className="h-4 w-4 text-tab-backtest" aria-hidden="true" />
            {t('backtest.title')}
          </CardTitle>
          <CardDescription>{farm.name} · {farm.upazila}, {farm.district}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="backtest-start">{t('backtest.startLabel')}</Label>
              <Input
                id="backtest-start"
                type="date"
                className="mt-1.5"
                max={yesterday}
                value={start}
                onChange={(event) => setStart(event.target.value)}
                aria-invalid={Boolean(errors.start)}
              />
              {errors.start ? <FieldError>{errors.start}</FieldError> : <FieldHint>{t('backtest.rangeHint')}</FieldHint>}
            </div>
            <div>
              <Label htmlFor="backtest-end">{t('backtest.endLabel')}</Label>
              <Input
                id="backtest-end"
                type="date"
                className="mt-1.5"
                max={yesterday}
                min={start || undefined}
                value={end}
                onChange={(event) => setEnd(event.target.value)}
                aria-invalid={Boolean(errors.end)}
              />
              {errors.end ? <FieldError>{errors.end}</FieldError> : null}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button onClick={run} loading={backtest.isPending} loadingLabel={t('backtest.running')}>
              <PlayCircle className="h-4 w-4" aria-hidden="true" />
              {t('backtest.run')}
            </Button>
            <p className="text-xs text-muted-foreground">{t('backtest.permanentLabel')}</p>
          </div>
        </CardContent>
      </Card>

      {backtest.error ? (
        <Alert variant="danger" title={t('backtest.errorTitle')}>
          {getApiErrorMessage(backtest.error, t)}
        </Alert>
      ) : null}

      {result && result.status === 'no_data' ? (
        <EmptyState
          icon={History}
          title={t('backtest.noDataTitle')}
          description={t('backtest.noDataBody')}
        />
      ) : result ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: t('backtest.alertsTitle'), value: String(result.alertsCount), icon: ShieldAlert },
              { label: t('backtest.dataSource'), value: result.dataSource, icon: Database },
              { label: t('backtest.ruleVersion'), value: result.ruleVersion, icon: Ruler },
              { label: t('backtest.runAt'), value: formatDateTime(result.createdAt, i18n.language), icon: History },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="rounded-xl border border-border bg-card p-4">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {item.label}
                  </div>
                  <p className="mt-2 truncate text-lg font-bold" title={item.value}>
                    {item.value}
                  </p>
                </div>
              );
            })}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="h-4 w-4 text-accent" aria-hidden="true" />
                {t('backtest.timelineTitle')}
              </CardTitle>
              <CardDescription>
                {formatDate(result.periodStart, i18n.language)} — {formatDate(result.periodEnd, i18n.language)}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {result.alerts.length === 0 ? (
                <EmptyState
                  icon={ShieldAlert}
                  title={t('backtest.noAlerts')}
                  description={t('backtest.noAlertsBody')}
                  className="border-0 bg-muted/20 py-8"
                />
              ) : (
                <div className="flex flex-wrap items-center gap-2 pb-4">
                  <Badge variant="secondary">{t('backtest.alertsCount', { count: result.alertsCount })}</Badge>
                  <Badge variant="outline">{formatDate(result.periodStart, i18n.language)}</Badge>
                  <Badge variant="outline">{formatDate(result.periodEnd, i18n.language)}</Badge>
                </div>
              )}

              {result.alerts.length > 0 ? (
                <ol className="relative ms-3 space-y-4 border-s-2 border-border ps-5">
                  {result.alerts.map((alert, index) => (
                    <li key={`${alert.date}-${alert.ruleId}-${index}`} className="relative">
                      <span className="absolute -start-[1.65rem] top-2 h-3 w-3 rounded-full border-2 border-card bg-accent" aria-hidden="true" />
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-background/60 px-3 py-2.5">
                        <span className="grid h-7 w-7 place-items-center rounded-md bg-muted">
                          <RiskTypeIcon type={alert.riskType} className="h-4 w-4" />
                        </span>
                        <span className="text-sm font-semibold">{t(`riskType.${alert.riskType}`)}</span>
                        <RiskBadge level={alert.level} />
                        <span className="ms-auto text-xs text-muted-foreground">
                          {formatDate(alert.date, i18n.language)} · {t('backtest.ruleId')}: {alert.ruleId}
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : null}
            </CardContent>
          </Card>
        </>
      ) : !backtest.error ? (
        <EmptyState
          icon={History}
          title={t('backtest.emptyTitle')}
          description={t('backtest.emptyBody')}
        />
      ) : null}
    </div>
  );
}
