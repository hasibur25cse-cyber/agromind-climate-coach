import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, BarChart3, Layers, TrendingUp } from 'lucide-react';
import { api } from '@/api/endpoints';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { formatDate, formatNumber } from '@/lib/utils';

/**
 * Round-3 track E — insights cards: price forecasting (Vega-Lite),
 * farm anomaly detection, officer farm segmentation (k-means), yield
 * comparison (Plotly), 7-day risk trajectory. Heavy viz libraries are
 * lazy chunks loaded only when a card renders; every figure is real
 * data or a labelled estimate with method + confidence, and sparse
 * data shows an honest insufficient state instead of invented values.
 */
const VegaPriceChart = lazy(() => import('./VegaPriceChart'));
const PlotlyYieldChart = lazy(() => import('./PlotlyYieldChart'));


/**
 * Local fetch (not react-query) so these additive cards never break a
 * host page/test that renders without a QueryClientProvider. Failures
 * hide the card silently — the host surface must never break.
 */
function useInsightsState<T>(
  load: () => Promise<T>,
  deps: unknown[],
): { data: T | null; loading: boolean; failed: boolean } {
  const [state, setState] = useState<{ data: T | null; loading: boolean; failed: boolean }>({
    data: null,
    loading: true,
    failed: false,
  });
  useEffect(() => {
    let cancelled = false;
    setState({ data: null, loading: true, failed: false });
    load()
      .then((result) => {
        if (!cancelled) setState({ data: result, loading: false, failed: false });
      })
      .catch(() => {
        if (!cancelled) setState({ data: null, loading: false, failed: true });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

/** Screen-reader-only state for cards that must not change the host
 * page layout while loading or after a failure. */
function CardStatus({ failed }: { failed: boolean }) {
  const { t } = useTranslation();
  return (
    <p className="sr-only" role="status">
      {failed ? t('errors.server') : t('common.loading')}
    </p>
  );
}

function ChartFallback() {
  const { t } = useTranslation();
  return (
    <div className="flex h-40 items-center justify-center text-sm text-muted-foreground" role="status">
      {t('r3e.chartLoading')}
    </div>
  );
}

/** Market detail: Holt price forecast + Vega-Lite chart. */
export function MarketForecastCard({ cropKey }: { cropKey: string }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { data, failed } = useInsightsState(() => api.market.forecast(cropKey), [cropKey]);
  if (!data) return <CardStatus failed={failed} />;
  const forecast = data.forecast;

  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <TrendingUp className="h-5 w-5 text-primary" aria-hidden="true" />
          {t('r3e.forecastTitle')}
        </CardTitle>
        <CardDescription>{t('r3e.forecastDesc')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Suspense fallback={<ChartFallback />}>
          <VegaPriceChart data={data} />
        </Suspense>
        {forecast.status === 'insufficient_history' ? (
          <Alert variant="info">
            <p className="text-sm leading-6">
              {t('r3e.forecastInsufficient', {
                n: formatNumber(forecast.dataPoints, language),
                min: formatNumber(forecast.minDataPoints, language),
                span: formatNumber(forecast.minSpanDays, language),
              })}
            </p>
          </Alert>
        ) : (
          <>
            <ul className="divide-y divide-border/60 text-sm">
              {forecast.points.map((point) => (
                <li key={point.horizonDays} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                  <span>
                    {t('r3e.horizonDays', { days: formatNumber(point.horizonDays, language) })} ·{' '}
                    {formatDate(point.date, language)}
                  </span>
                  <span className="font-semibold">
                    ৳{formatNumber(point.estimate, language)}
                    {data.unit ? `/${data.unit}` : ''}{' '}
                    <span className="font-normal text-muted-foreground">
                      ({t('r3e.forecastRange')}: ৳{formatNumber(point.lower, language)}–৳
                      {formatNumber(point.upper, language)})
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-xs leading-5 text-muted-foreground">
              {t('r3e.forecastMethod', {
                n: formatNumber(forecast.dataPoints, language),
                confidence: t(
                  forecast.confidence === 'medium' ? 'r3e.confidenceMedium' : 'r3e.confidenceLow',
                ),
              })}
            </p>
          </>
        )}
        <p className="text-xs leading-5 text-muted-foreground">{t('r3e.forecastDisclaimer')}</p>
      </CardContent>
    </Card>
  );
}

/**
 * Farm detail: crop condition check (fix 2026-12-13 — plain Bangla,
 * honest states). Satellite greenness + recent weather vs this farm's
 * typical values. Loading, unavailable, not-enough-data, all-fine and
 * worth-checking states are each stated plainly; raw NDVI/median
 * numbers are shown only as a small labelled measure, never as jargon
 * the farmer must decode.
 */
export function FarmAnomalyCard({ farmId }: { farmId: string }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { data, loading, failed } = useInsightsState(
    () => api.farms.anomalies(farmId),
    [farmId],
  );

  const shell = (body: ReactNode) => (
    <CollapsibleSection
      title={t('r3e.anomalyTitle')}
      description={t('r3e.anomalyDesc')}
      icon={<Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
      className="mb-4"
    >
      {body}
    </CollapsibleSection>
  );

  if (loading) {
    return shell(
      <p className="text-sm text-muted-foreground" role="status">
        {t('r3e.anomalyLoading')}
      </p>,
    );
  }
  if (failed || !data || !data.available) {
    return shell(
      <p className="text-sm leading-6 text-muted-foreground">{t('r3e.anomalyUnavailable')}</p>,
    );
  }

  const { ndvi, weather } = data;
  const hasBelow = Boolean(
    ndvi && ndvi.status === 'ok' && ndvi.anomalies.some((a) => a.direction === 'below_typical'),
  );

  return shell(
    <div className="space-y-4 text-sm leading-6">
      {ndvi ? (
        ndvi.status === 'insufficient_observations' ? (
          <p className="text-muted-foreground">
            {t('r3e.anomalyInsufficient', {
              n: formatNumber(ndvi.observations, language),
              min: formatNumber(ndvi.minObservations ?? 6, language),
            })}
          </p>
        ) : ndvi.anomalies.length === 0 ? (
          <div>
            <p className="font-semibold">{t('r3e.anomalyOkTitle')}</p>
            <p className="text-muted-foreground">
              {t('r3e.anomalyNone', { n: formatNumber(ndvi.observations, language) })}
            </p>
          </div>
        ) : (
          <div>
            {hasBelow ? <p className="mb-2 font-semibold">{t('r3e.anomalyCheckTitle')}</p> : null}
            <ul className="space-y-2">
              {ndvi.anomalies.map((anomaly) => (
                <li key={anomaly.date} className="flex flex-wrap items-baseline gap-2">
                  <Badge variant={anomaly.direction === 'below_typical' ? 'warning' : 'outline'}>
                    {formatDate(anomaly.date, language)}
                  </Badge>
                  <span>
                    {t(
                      anomaly.direction === 'below_typical'
                        ? 'r3e.anomalyBelow'
                        : 'r3e.anomalyAbove',
                    )}{' '}
                    <span className="text-xs text-muted-foreground">
                      (
                      {t('r3e.anomalyGreenness', {
                        value: formatNumber(anomaly.ndvi, language),
                        median: formatNumber(ndvi.median ?? 0, language),
                      })}
                      )
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )
      ) : (
        <p className="text-muted-foreground">{t('r3e.anomalyUnavailable')}</p>
      )}

      <div>
        <h3 className="font-semibold">{t('r3e.weatherDeviationTitle')}</h3>
        {weather && weather.status === 'ok' && weather.deviations.length > 0 ? (
          <ul className="mt-1 space-y-1 text-muted-foreground">
            {weather.deviations.map((deviation) => (
              <li key={deviation.variable}>
                {t(
                  deviation.variable === 'tempMax'
                    ? 'r3e.weatherTempSentence'
                    : 'r3e.weatherRainSentence',
                  {
                    recent: formatNumber(deviation.recentMean, language, {
                      maximumFractionDigits: 1,
                    }),
                    baseline: formatNumber(deviation.baselineMean, language, {
                      maximumFractionDigits: 1,
                    }),
                  },
                )}{' '}
                {t(deviation.flagged ? 'r3e.weatherFlaggedPlain' : 'r3e.weatherNormalPlain')}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-muted-foreground">{t('r3e.weatherUnavailable')}</p>
        )}
      </div>
    </div>,
  );
}

/** Officer dashboard: k-means farm segments + counts. */
export function OfficerSegmentsCard() {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { data, failed } = useInsightsState(() => api.officer.segments(), []);
  if (!data) return <CardStatus failed={failed} />;

  const countList = (title: string, rows: Array<{ label: string; count: number }>) => (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {rows.slice(0, 12).map((row) => (
          <li key={row.label}>
            {row.label}: {formatNumber(row.count, language)}
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <CollapsibleSection
      title={t('r3e.segmentsTitle')}
      description={t('r3e.segmentsDesc')}
      icon={<Layers className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
      className="mt-5"
    >
      <div className="space-y-4">
        {data.status === 'insufficient_farms' ? (
          <p className="text-sm leading-6 text-muted-foreground">
            {t('r3e.segmentsInsufficient', {
              n: formatNumber(data.farmCount, language),
              min: formatNumber(data.minFarms ?? 8, language),
            })}
          </p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {data.segments.map((segment, index) => (
              <li key={segment.cluster} className="rounded-xl border border-border/80 p-3.5 text-sm leading-6">
                <p className="font-semibold">
                  {t('r3e.segmentLabel', { n: formatNumber(index + 1, language) })} ·{' '}
                  {t('r3e.segmentFarms', { n: formatNumber(segment.farmCount, language) })}
                </p>
                <p className="text-muted-foreground">
                  {t('r3e.segmentAvgRisk', { value: formatNumber(segment.avgRiskRank, language) })}
                  {segment.avgSizeInDecimal !== null
                    ? ` · ${t('r3e.segmentAvgSize', { value: formatNumber(segment.avgSizeInDecimal, language) })}`
                    : ''}
                  {` · ${t('r3e.segmentAvgCrops', { value: formatNumber(segment.avgCropCount, language) })}`}
                </p>
                <p className="text-xs text-muted-foreground">
                  {segment.topDistricts.map((d) => `${d.district} (${formatNumber(d.count, language)})`).join(', ')}
                  {segment.topCrops.length > 0
                    ? ` · ${segment.topCrops.map((c) => `${c.crop} (${formatNumber(c.count, language)})`).join(', ')}`
                    : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
        {countList(t('r3e.byDistrict'), data.byDistrict.map((d) => ({ label: d.district, count: d.count })))}
        {countList(t('r3e.byCrop'), data.byCrop.map((c) => ({ label: c.crop, count: c.count })))}
        {countList(t('r3e.byRisk'), [
          { label: t('r3e.levelHigh'), count: data.byRiskLevel.high },
          { label: t('r3e.levelModerate'), count: data.byRiskLevel.moderate },
          { label: t('r3e.levelLow'), count: data.byRiskLevel.low },
          { label: t('r3e.levelUnknown'), count: data.byRiskLevel.unknown },
        ])}
      </div>
    </CollapsibleSection>
  );
}

/** About-AI: Plotly BBS yield comparison. */
export function YieldPlotlyCard() {
  const { t } = useTranslation();
  const { data, failed } = useInsightsState(() => api.yield.list(), []);
  if (!data) return <CardStatus failed={failed} />;
  return (
    <CollapsibleSection
      title={t('r3e.yieldChartTitle')}
      description={t('r3e.yieldChartDesc')}
      icon={<BarChart3 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
    >
      <Suspense fallback={<ChartFallback />}>
        <PlotlyYieldChart data={data} />
      </Suspense>
    </CollapsibleSection>
  );
}

/** Dashboard forecast card footer: 7-day heuristic risk trajectory. */
export function RiskTrajectoryStrip({ district }: { district: string }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { data, failed } = useInsightsState(() => api.weather.riskTrajectory(district), [district]);
  if (!data) return <CardStatus failed={failed} />;
  const levelKey = {
    low: 'r3e.levelLow',
    moderate: 'r3e.levelModerate',
    high: 'r3e.levelHigh',
    unknown: 'r3e.levelUnknown',
  } as const;
  return (
    <div className="mt-3 border-t border-border/60 pt-3">
      <p className="text-xs font-semibold">{t('r3e.riskTrajectoryTitle')}</p>
      <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {data.days.map((day) => (
          <li key={day.date}>
            {formatDate(day.date, language, { day: 'numeric', month: 'short' })}:{' '}
            <span className={day.overall === 'high' ? 'font-semibold text-destructive' : undefined}>
              {t(levelKey[day.overall])}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-muted-foreground">{t('r3e.riskTrajectoryNote')}</p>
    </div>
  );
}
