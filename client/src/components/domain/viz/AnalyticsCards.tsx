import { Suspense, lazy, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart3, CloudRainWind } from 'lucide-react';
import { api } from '@/api/endpoints';
import type { OfficerAnalytics, WeatherIndex } from '@/api/types';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { formatDate, formatDateTime, formatNumber } from '@/lib/utils';

/**
 * Round-4 Track B — collapsed officer/admin cards:
 * (12) district + programme analytics, (3) weather-index illustration.
 * Both fetch their own officer/admin endpoint locally (same pattern as
 * InsightsCards) so a failure shows a small error notice instead of breaking
 * the host dashboard. Every figure is a real stored-data aggregate; empty
 * scopes show an honest empty state. ECharts loads lazily on expand.
 */
const AnalyticsEChart = lazy(() => import('./AnalyticsEChart'));

function useLocalData<T>(load: () => Promise<T>): { data: T | null; failed: boolean } {
  const [state, setState] = useState<{ data: T | null; failed: boolean }>({
    data: null,
    failed: false,
  });
  useEffect(() => {
    let cancelled = false;
    load()
      .then((result) => {
        if (!cancelled) setState({ data: result, failed: false });
      })
      .catch(() => {
        // Honest error state below instead of the card silently vanishing.
        if (!cancelled) setState({ data: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return state;
}

function LoadFailedNotice() {
  const { t } = useTranslation();
  return (
    <Alert variant="warning" className="mt-5">
      <p className="text-sm leading-6">{t('errors.server')}</p>
    </Alert>
  );
}

function LoadingStatus() {
  const { t } = useTranslation();
  return (
    <p className="sr-only" role="status">
      {t('common.loading')}
    </p>
  );
}

function ChartFallback() {
  const { t } = useTranslation();
  return (
    <div className="flex h-40 items-center justify-center text-sm text-muted-foreground" role="status">
      {t('viz.chartLoading')}
    </div>
  );
}

const PERILS = ['heavy_rain', 'heat', 'drought', 'cold_wave'] as const;

/** Officer + admin dashboard: district counts + programme monitoring. */
export function OfficerAnalyticsCard() {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { data, failed } = useLocalData<OfficerAnalytics>(() => api.officer.analytics());
  if (failed) return <LoadFailedNotice />;
  if (!data) return <LoadingStatus />;
  const top = data.districts.slice(0, 12);
  const programRows: Array<[string, number]> = [
    [t('bizb.adviceGiven'), data.program.adviceGiven],
    [t('bizb.adviceEscalated'), data.program.adviceEscalated],
    [t('bizb.communityPosts'), data.program.communityPosts],
    [t('bizb.officerAdvicePosts'), data.program.officerAdvicePosts],
    [t('bizb.communityComments'), data.program.communityComments],
    [t('bizb.officerReplies'), data.program.officerReplies],
    [t('bizb.farmerMessages'), data.program.farmerMessages],
  ];

  return (
    <CollapsibleSection
      className="mt-5"
      icon={<BarChart3 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
      title={t('bizb.analyticsTitle')}
      description={t('bizb.analyticsDesc', {
        scope: data.scopeDistrict ?? t('officer.allDistricts'),
      })}
    >
      {data.totals.farms === 0 ? (
        <p className="text-sm leading-6 text-muted-foreground">{t('bizb.analyticsEmpty')}</p>
      ) : (
        <div className="space-y-4">
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <li>{t('officer.farmCount')}: <strong>{formatNumber(data.totals.farms, language)}</strong></li>
            <li>{t('officer.farmerCount')}: <strong>{formatNumber(data.totals.farmers, language)}</strong></li>
            <li>{t('common.crop')}: <strong>{formatNumber(data.totals.crops, language)}</strong></li>
            <li>{t('officer.atRiskHigh')}: <strong>{formatNumber(data.totals.highRiskFarms, language)}</strong></li>
          </ul>
          <Suspense fallback={<ChartFallback />}>
            <AnalyticsEChart
              ariaLabel={t('bizb.analyticsTitle')}
              categories={top.map((d) => d.district)}
              series={[
                { name: t('officer.farmCount'), color: '#1d7a4f', values: top.map((d) => d.farms) },
                { name: t('officer.farmerCount'), color: '#7fb069', values: top.map((d) => d.farmers) },
                { name: t('officer.atRiskHigh'), color: '#a93226', values: top.map((d) => d.highRiskFarms) },
              ]}
            />
          </Suspense>
          <ul className="divide-y divide-border/60 text-sm">
            {top.map((d) => (
              <li key={d.district} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <span className="font-semibold">{d.district}</span>
                <span className="text-xs text-muted-foreground">
                  {t('bizb.districtLine', {
                    farms: formatNumber(d.farms, language),
                    farmers: formatNumber(d.farmers, language),
                    crops: formatNumber(d.crops, language),
                    high: formatNumber(d.highRiskFarms, language),
                  })}
                  {d.topCrops.length > 0
                    ? ` · ${d.topCrops.map((c) => `${c.crop} (${formatNumber(c.farms, language)})`).join(', ')}`
                    : ''}
                </span>
              </li>
            ))}
          </ul>
          <div>
            <h3 className="text-sm font-semibold">{t('bizb.programTitle')}</h3>
            <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {programRows.map(([label, value]) => (
                <li key={label}>{label}: {formatNumber(value, language)}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <p className="mt-3 text-2xs text-muted-foreground">
        {t('bizb.analyticsSource')} · {t('admin.dashboard.generatedAt')}:{' '}
        {formatDateTime(data.generatedAt, language)}
        {data.cached ? ` · ${t('bizb.cachedNote')}` : ''}
      </p>
    </CollapsibleSection>
  );
}

/** Officer + admin dashboard: weather-index illustration per district. */
export function WeatherIndexCard() {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { data, failed } = useLocalData<WeatherIndex>(() => api.officer.weatherIndex());
  if (failed) return <LoadFailedNotice />;
  if (!data) return <LoadingStatus />;
  const top = data.districts.slice(0, 12);

  return (
    <CollapsibleSection
      className="mt-5"
      icon={<CloudRainWind className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
      title={t('bizb.indexTitle')}
      description={t('bizb.indexDesc', {
        scope: data.scopeDistrict ?? t('officer.allDistricts'),
      })}
    >
      <Alert variant="warning" className="mb-4">
        <p className="text-sm leading-6">{t('bizb.indexDisclaimer')}</p>
      </Alert>
      {data.districts.length === 0 ? (
        <p className="text-sm leading-6 text-muted-foreground">{t('bizb.indexEmpty')}</p>
      ) : (
        <div className="space-y-4">
          <Suspense fallback={<ChartFallback />}>
            <AnalyticsEChart
              ariaLabel={t('bizb.indexTitle')}
              categories={top.map((d) => d.district)}
              maxValue={100}
              series={[
                {
                  name: t('bizb.indexScore'),
                  color: '#b7791f',
                  values: top.map((d) => d.indexScore),
                },
              ]}
            />
          </Suspense>
          <ul className="space-y-3">
            {top.map((d) => (
              <li key={d.district} className="rounded-xl border border-border/80 p-3.5 text-sm leading-6">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {d.district}
                  <Badge variant={d.indexScore === null ? 'outline' : d.indexScore >= 50 ? 'danger' : 'secondary'}>
                    {t('bizb.indexScore')}:{' '}
                    {d.indexScore === null ? t('common.dataUnavailable') : formatNumber(d.indexScore, language)}
                  </Badge>
                  <span className="text-xs font-normal text-muted-foreground">
                    {t('bizb.indexMeta', {
                      farms: formatNumber(d.farmCount, language),
                      observations: formatNumber(d.observations, language),
                    })}
                    {d.periodStart && d.periodEnd
                      ? ` · ${formatDate(d.periodStart, language)} – ${formatDate(d.periodEnd, language)}`
                      : ''}
                  </span>
                </p>
                <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {PERILS.map((peril) => {
                    const item = d.perils[peril];
                    return (
                      <li key={peril}>
                        {t(`riskType.${peril}`)}:{' '}
                        {item.triggerRatePct === null
                          ? t('bizb.noAssessed')
                          : t('bizb.triggerLine', {
                              rate: formatNumber(item.triggerRatePct, language),
                              triggers: formatNumber(item.triggers, language),
                              assessed: formatNumber(item.assessed, language),
                            })}
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-1 text-xs text-muted-foreground">
                  {d.avgRainfall7dMm !== null
                    ? t('bizb.rainfallLine', {
                        avg: formatNumber(d.avgRainfall7dMm, language),
                        max: formatNumber(d.maxRainfall7dMm ?? 0, language),
                      })
                    : t('bizb.rainfallUnavailable')}
                  {d.avgTmaxC !== null
                    ? ` · ${t('bizb.tmaxLine', { avg: formatNumber(d.avgTmaxC, language) })}`
                    : ''}
                  {d.maxConsecutiveDryDays !== null
                    ? ` · ${t('bizb.dryDaysLine', { days: formatNumber(d.maxConsecutiveDryDays, language) })}`
                    : ''}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-4 space-y-1.5 text-xs leading-5 text-muted-foreground">
        <p>
          {t('bizb.formulaLabel')}: {t('bizb.formulaText')}
        </p>
        <p>
          {t('bizb.thresholdsLine', {
            rain: formatNumber(data.thresholds.heavyRainMmPerDay, language),
            heat: formatNumber(data.thresholds.heatC, language),
            dry: formatNumber(data.thresholds.drySpellDays, language),
            cold: formatNumber(data.thresholds.coldWaveC, language),
          })}
        </p>
        <p>{t('bizb.methodology')}</p>
        <p>
          {t('bizb.indexSource')} · {t('admin.dashboard.generatedAt')}:{' '}
          {formatDateTime(data.generatedAt, language)}
          {data.cached ? ` · ${t('bizb.cachedNote')}` : ''}
          {data.truncated ? ` · ${t('bizb.truncatedNote')}` : ''}
        </p>
      </div>
    </CollapsibleSection>
  );
}
