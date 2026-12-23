import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Satellite } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, InlineSkeleton } from '@/components/common/States';
import { useFarmNdvi } from '@/api/hooks';
import type { NdviObservation } from '@/api/types';
import { formatDate, formatNumber } from '@/lib/utils';

/**
 * Plain-language NDVI bands shown to farmers. NDVI runs 0–1: near 0 is
 * bare soil/water, healthy dense crops sit well above 0.55.
 */
export const NDVI_BANDS = [
  { key: 'low', min: 0, max: 0.35 },
  { key: 'medium', min: 0.35, max: 0.55 },
  { key: 'good', min: 0.55, max: 1 },
] as const;

export type NdviBandKey = (typeof NDVI_BANDS)[number]['key'];

export function ndviBand(value: number): NdviBandKey {
  if (value < 0.35) return 'low';
  if (value <= 0.55) return 'medium';
  return 'good';
}

interface NdviDatum {
  label: string;
  date: string;
  ndvi: number | null;
}

/**
 * Chart rows from real observations only. MODIS composites arrive every
 * 16 days; where a composite is missing (cloud), an explicit null row is
 * inserted so the line breaks — gaps stay gaps, never interpolated.
 */
export function ndviChartData(observations: NdviObservation[], language: string): NdviDatum[] {
  const rows: NdviDatum[] = [];
  observations.forEach((observation, index) => {
    if (index > 0) {
      const previous = new Date(`${observations[index - 1].date}T00:00:00Z`).getTime();
      const current = new Date(`${observation.date}T00:00:00Z`).getTime();
      const gapDays = (current - previous) / 86_400_000;
      if (gapDays > 24) {
        const mid = new Date(previous + (current - previous) / 2).toISOString().slice(0, 10);
        rows.push({
          label: formatDate(mid, language, { day: 'numeric', month: 'short', year: '2-digit' }),
          date: mid,
          ndvi: null,
        });
      }
    }
    rows.push({
      label: formatDate(observation.date, language, { day: 'numeric', month: 'short', year: '2-digit' }),
      date: observation.date,
      ndvi: observation.ndvi,
    });
  });
  return rows;
}

function NdviTooltip({
  active,
  payload,
  language,
}: {
  active?: boolean;
  payload?: Array<{ payload: NdviDatum }>;
  language: string;
}) {
  const { t } = useTranslation();
  const datum = payload?.[0]?.payload;
  if (!active || !datum || datum.ndvi === null) return null;
  const band = ndviBand(datum.ndvi);
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs leading-5 shadow-sm">
      <p className="font-semibold">{formatDate(datum.date, language)}</p>
      <p>
        {t('ndvi.seriesName')}: {formatNumber(datum.ndvi, language, { maximumFractionDigits: 2 })}
      </p>
      <p className="text-muted-foreground">
        {t(band === 'low' ? 'ndvi.bandLow' : band === 'medium' ? 'ndvi.bandMedium' : 'ndvi.bandGood')}
      </p>
    </div>
  );
}

const BAND_BADGE_CLASS: Record<NdviBandKey, string> = {
  low: 'border-warning/40 bg-warning-soft text-warning',
  medium: 'border-primary/30 bg-primary-soft text-primary',
  good: 'border-primary/40 bg-primary text-primary-foreground',
};

/**
 * Farm NDVI satellite card (farm-detail). Collapsed by default (A2 rule);
 * the MODIS series is fetched only when the farmer expands it.
 */
export function FarmNdviCard({ farmId }: { farmId: string }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const [open, setOpen] = useState(false);
  const ndviQuery = useFarmNdvi(farmId, open);
  const data = ndviQuery.data;

  const chartData = useMemo(
    () => (data?.observations ? ndviChartData(data.observations, language) : []),
    [data?.observations, language],
  );
  const latest = data?.observations?.[data.observations.length - 1];
  const latestBand = latest ? ndviBand(latest.ndvi) : null;

  return (
    <Card className="mb-5 overflow-hidden border-primary/25">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center gap-3 bg-gradient-to-r from-primary-soft/60 to-card px-4 py-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="icon-tile h-9 w-9 shrink-0 bg-primary-soft text-primary ring-1 ring-primary/15">
          <Satellite className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{t('ndvi.title')}</span>
          <span className="block text-xs leading-5 text-muted-foreground">{t('ndvi.subtitle')}</span>
        </span>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <CardContent className="px-4 py-4">
          {ndviQuery.isPending ? (
            <InlineSkeleton lines={4} />
          ) : ndviQuery.error ? (
            <ErrorState
              compact
              error={ndviQuery.error}
              title={t('ndvi.errorTitle')}
              onRetry={() => ndviQuery.refetch()}
            />
          ) : !data || !data.available || data.observations.length === 0 ? (
            <EmptyState
              compact
              icon={Satellite}
              title={t('ndvi.emptyTitle')}
              description={t(
                data?.reason === 'no_coordinates' ? 'ndvi.emptyNoCoordinates' : 'ndvi.emptyUpstream',
              )}
              action={
                data?.reason === 'upstream_unavailable' ? (
                  <Button variant="outline" size="sm" onClick={() => ndviQuery.refetch()}>
                    {t('common.retry')}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              {latest && latestBand ? (
                <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <p className="text-sm">
                    <span className="text-muted-foreground">{t('ndvi.latestLabel')}: </span>
                    <span className="text-lg font-bold">
                      {formatNumber(latest.ndvi, language, { maximumFractionDigits: 2 })}
                    </span>{' '}
                    <span className="text-muted-foreground">
                      ({formatDate(latest.date, language)})
                    </span>
                  </p>
                  <Badge variant="outline" className={BAND_BADGE_CLASS[latestBand]}>
                    {t(
                      latestBand === 'low'
                        ? 'ndvi.bandLow'
                        : latestBand === 'medium'
                          ? 'ndvi.bandMedium'
                          : 'ndvi.bandGood',
                    )}
                  </Badge>
                </div>
              ) : null}

              <div className="h-[220px] w-full" role="img" aria-label={t('ndvi.chartLabel')}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                    <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" vertical={false} />
                    <ReferenceArea y1={0} y2={0.35} fill="hsl(var(--warning))" fillOpacity={0.08} />
                    <ReferenceArea y1={0.35} y2={0.55} fill="hsl(var(--primary))" fillOpacity={0.05} />
                    <ReferenceArea y1={0.55} y2={1} fill="hsl(var(--primary))" fillOpacity={0.13} />
                    <XAxis
                      dataKey="label"
                      minTickGap={28}
                      tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                      stroke="hsl(var(--border))"
                    />
                    <YAxis
                      domain={[0, 1]}
                      ticks={[0, 0.25, 0.5, 0.75, 1]}
                      tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                      stroke="hsl(var(--border))"
                      tickFormatter={(value: number) =>
                        formatNumber(value, language, { maximumFractionDigits: 2 })
                      }
                    />
                    <Tooltip content={<NdviTooltip language={language} />} />
                    <Line
                      dataKey="ndvi"
                      name={t('ndvi.seriesName')}
                      type="monotone"
                      stroke="hsl(var(--primary))"
                      strokeWidth={2}
                      dot={{ r: 3, fill: 'hsl(var(--primary))' }}
                      activeDot={{ r: 5 }}
                      connectNulls={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <li>
                  <span className="me-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-warning/30 align-middle" aria-hidden="true" />
                  {t('ndvi.bandLow')} (&lt;{formatNumber(0.35, language, { maximumFractionDigits: 2 })})
                </li>
                <li>
                  <span className="me-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-primary/20 align-middle" aria-hidden="true" />
                  {t('ndvi.bandMedium')} ({formatNumber(0.35, language, { maximumFractionDigits: 2 })}–
                  {formatNumber(0.55, language, { maximumFractionDigits: 2 })})
                </li>
                <li>
                  <span className="me-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-primary/45 align-middle" aria-hidden="true" />
                  {t('ndvi.bandGood')} (&gt;{formatNumber(0.55, language, { maximumFractionDigits: 2 })})
                </li>
              </ul>

              <p className="mt-3 text-xs leading-6 text-muted-foreground">{t('ndvi.bandExplain')}</p>
              <p className="mt-1 text-xs leading-6 text-muted-foreground">{t('ndvi.compositeNote')}</p>
              <p className="mt-1 text-xs font-semibold leading-6 text-muted-foreground">
                {t('ndvi.limitationNote')}
              </p>
              <p className="mt-1 text-xs leading-6 text-muted-foreground">{t('remoteSensing.body')}</p>
              {data.locationSource === 'district' ? (
                <p className="mt-1 text-xs leading-6 text-muted-foreground">{t('ndvi.districtNote')}</p>
              ) : null}
              <p className="mt-2 text-xs text-muted-foreground">
                {t('common.source')}: {data.sourceName} · {t('ndvi.retrievedAt')}:{' '}
                {formatDate(data.retrievedAt, language)}
              </p>
            </>
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
