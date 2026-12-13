import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CloudRain, CloudSun, Sun } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useDistricts, useWeatherForecast } from '@/api/hooks';
import type { ForecastDay } from '@/api/types';
import { fetchOpenMeteoForecast } from '@/lib/forecastFallback';
import { cn, formatDate, formatNumber } from '@/lib/utils';
import { RiskTrajectoryStrip } from '@/components/domain/viz/InsightsCards';
import { WindImpactCard } from '@/components/domain/WindImpactCard';
import { Button } from '@/components/ui/button';

/**
 * Dashboard "আগামী ৭ দিনের আবহাওয়া" (next 7 days) forecast card.
 *
 * Honesty rules:
 * - this is an Open-Meteo FORECAST for the district centre, labelled as a
 *   forecast with its source — never presented as observed weather and
 *   never mixed with the NASA POWER historical pipeline;
 * - a value the source does not provide renders as "—", never filled in;
 * - if the server request fails (Open-Meteo blocks some datacenter IPs),
 *   the same forecast is fetched directly from the browser as a fallback;
 * - if that also fails, an honest unavailable state with a retry button
 *   is shown (fix 2026-12-13 — silently hiding left farmers thinking
 *   the weather feature did not exist).
 *
 * The heavy-rain action hint follows the FRG-consistent guidance already
 * used in the fertilizer rules: avoid urea/spraying when more than about
 * half an inch (≈13 mm) of rain is forecast.
 */
export const HEAVY_RAIN_HINT_MM = 13;

function dayIcon(day: ForecastDay) {
  if ((day.precipMm ?? 0) >= 1 || (day.precipProb ?? 0) >= 60) return CloudRain;
  if ((day.precipProb ?? 0) >= 30) return CloudSun;
  return Sun;
}

function ForecastDayCell({
  day,
  isToday,
  maxPrecip,
  language,
}: {
  day: ForecastDay;
  isToday: boolean;
  maxPrecip: number;
  language: string;
}) {
  const { t } = useTranslation();
  const Icon = dayIcon(day);
  // Parse at Dhaka midnight so the weekday never shifts with the viewer's tz.
  const date = new Date(`${day.date}T00:00:00+06:00`);
  const barHeight =
    day.precipMm === null ? 0 : Math.max(4, Math.round((day.precipMm / maxPrecip) * 100));

  return (
    <li
      className={cn(
        'flex min-w-[4.75rem] flex-1 flex-col items-center gap-1 rounded-xl px-1 py-2.5 text-center',
        isToday && 'bg-tab-risk-soft/50 ring-1 ring-tab-risk/20',
      )}
    >
      <span className="text-xs font-semibold">
        {isToday
          ? t('forecast.today')
          : formatDate(date, language, { weekday: 'short', timeZone: 'Asia/Dhaka' })}
      </span>
      <span className="text-2xs text-muted-foreground">
        {formatDate(date, language, { day: 'numeric', month: 'short', timeZone: 'Asia/Dhaka' })}
      </span>
      <Icon
        className={cn(
          'mt-0.5 h-5 w-5',
          (day.precipMm ?? 0) >= 1 ? 'text-tab-risk' : 'text-amber-600 dark:text-amber-400',
        )}
        aria-hidden="true"
      />
      <span className="text-xs font-bold">
        {day.tempMax === null ? '—' : `${formatNumber(Math.round(day.tempMax), language)}°`}
        <span className="font-medium text-muted-foreground">
          {' / '}
          {day.tempMin === null ? '—' : `${formatNumber(Math.round(day.tempMin), language)}°`}
        </span>
      </span>
      {/* Rain bar: height is relative to the wettest day of this forecast. */}
      <span
        className="flex h-10 w-2.5 items-end overflow-hidden rounded-full bg-muted"
        aria-hidden="true"
      >
        <span
          className="w-full rounded-full bg-tab-risk/70"
          style={{ height: `${barHeight}%` }}
        />
      </span>
      <span className="text-2xs font-medium">
        {day.precipMm === null
          ? '—'
          : t('forecast.rainMm', {
              value: formatNumber(day.precipMm, language, { maximumFractionDigits: 1 }),
            })}
      </span>
      <span className="text-2xs text-muted-foreground">
        {day.precipProb === null
          ? '—'
          : t('forecast.rainChance', { value: formatNumber(day.precipProb, language) })}
      </span>
    </li>
  );
}

export function DashboardForecastCard({
  initialDistrict,
  className,
}: {
  initialDistrict: string;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const [district, setDistrict] = useState(initialDistrict);

  // Follow the farm/profile district when it changes (e.g. farm switcher),
  // while still letting the farmer pick another district manually.
  useEffect(() => {
    setDistrict(initialDistrict);
  }, [initialDistrict]);

  const districtsQuery = useDistricts();
  const query = useWeatherForecast(district);

  // Browser fallback: only when the server forecast request has failed.
  // Uses the district centroid already present in the districts API.
  const centroid = districtsQuery.data?.districts.find(
    (option) => option.district === district,
  )?.coordinates;
  const [fallback, setFallback] = useState<{
    district: string;
    days: ForecastDay[] | null;
  } | null>(null);

  useEffect(() => {
    if (!query.error || !centroid) return;
    let cancelled = false;
    fetchOpenMeteoForecast(centroid.latitude, centroid.longitude)
      .then((days) => {
        if (!cancelled) setFallback({ district, days });
      })
      .catch(() => {
        if (!cancelled) setFallback({ district, days: null });
      });
    return () => {
      cancelled = true;
    };
    // centroid identity changes with districts data; its values are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.error, district, centroid?.latitude, centroid?.longitude]);

  const fallbackDays =
    query.error && fallback?.district === district ? fallback.days : undefined;
  const fallbackPending = Boolean(query.error && centroid && fallbackDays === undefined);

  if (query.isPending || fallbackPending) {
    return (
      <Card className={className} aria-busy="true">
        <CardHeader>
          <CardTitle>{t('forecast.title')}</CardTitle>
          <CardDescription>{t('forecast.subtitle')}</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="sr-only">{t('forecast.loading')}</p>
          <div className="flex gap-2" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5, 6].map((index) => (
              <div key={index} className="h-36 min-w-[4.75rem] flex-1 animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  const days = query.data?.days ?? fallbackDays ?? [];
  if (days.length === 0) {
    // Honest unavailable state (never fabricated weather) with retry.
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle>{t('forecast.title')}</CardTitle>
          <CardDescription>{t('forecast.subtitle')}</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm font-semibold">{t('forecast.unavailableTitle')}</p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            {t('forecast.unavailableBody')}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => {
              setFallback(null);
              void query.refetch();
            }}
          >
            {t('forecast.retry')}
          </Button>
          <WindImpactCard days={[]} />
        </CardContent>
      </Card>
    );
  }
  const maxPrecip = Math.max(10, ...days.map((day) => day.precipMm ?? 0));
  const heavyRainSoon = days
    .slice(0, 2)
    .some((day) => (day.precipMm ?? 0) >= HEAVY_RAIN_HINT_MM);
  const districtOptions = districtsQuery.data?.districts ?? [];

  return (
    <Card className={cn(className)}>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="icon-tile h-10 w-10 shrink-0 bg-tab-risk-soft text-tab-risk ring-1 ring-tab-risk/15">
            <CloudSun className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <CardTitle>{t('forecast.title')}</CardTitle>
            <CardDescription>{t('forecast.subtitle')}</CardDescription>
          </div>
        </div>
        {districtOptions.length > 0 ? (
          <div className="shrink-0">
            <label
              htmlFor="forecast-district"
              className="block text-2xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
            >
              {t('forecast.district')}
            </label>
            <select
              id="forecast-district"
              value={district}
              onChange={(event) => setDistrict(event.target.value)}
              className="mt-0.5 min-h-11 max-w-[9rem] rounded-lg border border-border bg-transparent px-2 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {districtOptions.map((option) => (
                <option key={option.district} value={option.district}>
                  {language === 'en' ? option.district : option.districtBn}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </CardHeader>
      <CardContent>
        <ul className="flex gap-1 overflow-x-auto pb-1">
          {days.map((day, index) => (
            <ForecastDayCell
              key={day.date}
              day={day}
              isToday={index === 0}
              maxPrecip={maxPrecip}
              language={language}
            />
          ))}
        </ul>
        {heavyRainSoon ? (
          <Alert variant="warning" className="mt-3">
            {t('forecast.heavyRainHint')}
          </Alert>
        ) : null}
        <WindImpactCard days={days} />
        {/* Trajectory is computed server-side from the same forecast;
            only fetch it when the server path worked, so a blocked
            server does not trigger a second doomed request chain. */}
        {query.data ? <RiskTrajectoryStrip district={district} /> : null}
        <p className="mt-3 text-2xs text-muted-foreground">{t('forecast.source')}</p>
      </CardContent>
    </Card>
  );
}
