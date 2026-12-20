import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw, BarChart3, Database, Clock3, Ruler, CloudSun, BookOpenCheck } from 'lucide-react';
import type { Farm, FarmWeather } from '@/api/types';
import { useRefreshRisk, useRisk, useWeather } from '@/api/hooks';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { RiskCards } from '@/components/domain/RiskCards';
import { ErrorState } from '@/components/common/States';
import { SourceCitation } from '@/components/common/SourceCitation';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { SummaryBanner } from '@/components/common/SummaryBanner';
import { ListenButton } from '@/components/common/ListenButton';
import { FreshnessBadge } from '@/components/common/FreshnessBadge';
import { useToast } from '@/providers/ToastProvider';
import { formatDate, formatDateTime } from '@/lib/utils';

function WeatherChart({ weather }: { weather: FarmWeather }) {
  const { t, i18n } = useTranslation();
  const data = weather.days.map((day) => ({
    ...day,
    label: formatDate(day.date, i18n.language, { day: 'numeric', month: 'short' }),
  }));

  return (
    <div className="h-[280px] w-full" role="img" aria-label={t('risk.chartSubtitle')}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -12 }}>
          <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="label"
            minTickGap={24}
            tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
            stroke="hsl(var(--border))"
          />
          <YAxis
            yAxisId="temp"
            tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
            stroke="hsl(var(--border))"
            unit="°"
          />
          <YAxis
            yAxisId="rain"
            orientation="right"
            tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
            stroke="hsl(var(--border))"
            unit="mm"
          />
          <Tooltip
            contentStyle={{
              background: 'hsl(var(--card))',
              border: '1px solid hsl(var(--border))',
              borderRadius: 8,
              fontSize: 12,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Area
            yAxisId="rain"
            type="monotone"
            dataKey="precipitation"
            name={t('risk.rainfall')}
            stroke="hsl(var(--accent))"
            fill="hsl(var(--accent))"
            fillOpacity={0.18}
            connectNulls={false}
          />
          <Line
            yAxisId="temp"
            type="monotone"
            dataKey="tmax"
            name={t('risk.temperatureMax')}
            stroke="hsl(var(--risk-high))"
            strokeWidth={2}
            dot={false}
            connectNulls={false}
          />
          <Line
            yAxisId="temp"
            type="monotone"
            dataKey="tmin"
            name={t('risk.temperatureMin')}
            stroke="hsl(var(--primary))"
            strokeWidth={2}
            dot={false}
            connectNulls={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RiskTab({ farm }: { farm: Farm }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const riskQuery = useRisk(farm.id);
  const weatherQuery = useWeather(farm.id);
  const refresh = useRefreshRisk(farm.id);

  const sources = riskQuery.data?.risks.flatMap((risk) => risk.dataSources ?? []) ?? [];
  const weather = weatherQuery.data;
  const weatherSources = weather
    ? [
        {
          name: 'NASA POWER' as const,
          retrievedAt: weather.retrievedAt,
          locationKey: weather.locationKey,
          url: weather.sourceUrl,
          type: 'weather' as const,
        },
      ]
    : [];

  const handleRefresh = async () => {
    try {
      await refresh.mutateAsync();
      toast({ description: t('toast.riskRefreshed'), variant: 'success' });
    } catch {
      toast({ description: t('risk.refreshError'), variant: 'warning' });
    }
  };
  const riskLevels = riskQuery.data?.risks.map((risk) => risk.level) ?? [];
  const worstKnownLevel = (['high', 'moderate', 'low'] as const).find((level) => riskLevels.includes(level)) ?? null;
  let riskSummary = t('summary.risk.unknown');
  if (riskQuery.isPending) riskSummary = t('summary.risk.loading');
  else if (!riskQuery.data) riskSummary = t('summary.risk.empty');
  else if (worstKnownLevel) riskSummary = t(`summary.risk.${worstKnownLevel}`);

  return (
    <div className="space-y-5">
      <SummaryBanner tone="risk">{riskSummary}</SummaryBanner>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl text-tab-risk">{t('risk.title')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t('risk.evaluatedFor', { farm: farm.name })}</p>
          <Link
            to="/about-ai"
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            <BookOpenCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {t('nav.aboutAi')}
          </Link>
        </div>
        <div className="flex flex-wrap gap-2">
          {riskQuery.data ? (
            <ListenButton
              text={[
                riskSummary,
                ...riskQuery.data.risks.map(
                  (risk) => `${t(`riskType.${risk.riskType}`)}: ${t(`riskLevel.${risk.level}`)}. ${risk.explanation}`,
                ),
              ].join(' ')}
            />
          ) : null}
          <Button variant="outline" size="sm" onClick={handleRefresh} loading={refresh.isPending} loadingLabel={t('risk.refreshing')}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('risk.refresh')}
          </Button>
        </div>
      </div>

      {riskQuery.error ? (
        <ErrorState error={riskQuery.error} onRetry={() => riskQuery.refetch()} />
      ) : (
        <RiskCards
          snapshot={riskQuery.data}
          isLoading={riskQuery.isPending}
          error={riskQuery.error}
        />
      )}

      {riskQuery.data ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <BarChart3 className="h-4 w-4 text-accent" aria-hidden="true" />
                {t('risk.chartTitle')}
              </CardTitle>
              <CardDescription>
                {weather
                  ? t('risk.weatherRange', {
                      start: formatDate(weather.startDate, i18n.language, { day: 'numeric', month: 'short' }),
                      end: formatDate(weather.endDate, i18n.language, { day: 'numeric', month: 'short' }),
                    })
                  : t('risk.chartSubtitle')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {weatherQuery.isPending ? (
                <div className="space-y-3" aria-hidden="true">
                  <Skeleton className="h-[240px] w-full" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              ) : weatherQuery.error ? (
                <div className="rounded-lg border border-dashed border-border bg-muted/25 px-5 py-8 text-center">
                  <CloudSun className="mx-auto h-8 w-8 text-muted-foreground/60" aria-hidden="true" />
                  <h3 className="mt-2 text-sm font-semibold">{t('risk.weatherUnavailableTitle')}</h3>
                  <p className="mx-auto mt-1.5 max-w-md text-xs leading-6 text-muted-foreground">
                    {t('risk.weatherUnavailableBody')}
                  </p>
                  <Button variant="outline" size="sm" className="mt-3" onClick={() => weatherQuery.refetch()}>
                    {t('common.refresh')}
                  </Button>
                </div>
              ) : weather ? (
                <div className="space-y-3">
                  <WeatherChart weather={weather} />
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('risk.dataThrough')}: {formatDate(weather.lastValidDate, i18n.language)}
                    </span>
                    <FreshnessBadge fetchedAt={weather.retrievedAt} />
                    <span className="inline-flex items-center gap-1.5">
                      <Database className="h-3.5 w-3.5" aria-hidden="true" />
                      {weather.cacheStatus === 'stale'
                        ? t('risk.cacheStale')
                        : weather.cacheStatus === 'fresh'
                          ? t('risk.cacheFresh')
                          : t('risk.cacheMiss')}
                    </span>
                  </div>
                  <CollapsibleSection title={t('risk.sourcesTitle')}>
                    <SourceCitation sources={weatherSources} />
                  </CollapsibleSection>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t('risk.inputs')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-muted-foreground">
                  <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('risk.computedAt')}
                </span>
                <span className="text-end text-xs font-semibold">{formatDateTime(riskQuery.data.computedAt, i18n.language)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-muted-foreground">
                  <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('risk.ruleVersion')}
                </span>
                <span className="text-xs font-semibold">{riskQuery.data.risks[0]?.ruleVersion ?? '-'}</span>
              </div>
              <CollapsibleSection title={t('risk.sourcesTitle')}>
                <SourceCitation sources={sources} />
              </CollapsibleSection>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
