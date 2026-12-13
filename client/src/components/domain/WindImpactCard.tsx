import { useTranslation } from 'react-i18next';
import { Wind } from 'lucide-react';
import type { ForecastDay } from '@/api/types';
import { Alert } from '@/components/ui/alert';
import { formatDate, formatNumber } from '@/lib/utils';
import { cn } from '@/lib/utils';

/**
 * Cyclone / storm-wind impact card (fix 2026-12-13).
 *
 * Real data only: the strongest forecast wind gust (or, when gusts are
 * absent, the strongest forecast wind speed) from the same Open-Meteo
 * 7-day forecast shown above it. This deliberately does NOT extend the
 * shared risk-type union (`heat | heavy_rain | drought | cold_wave`) —
 * wind is a forecast-impact card, not a NASA POWER risk snapshot.
 *
 * Bands are a simple, labelled guide on forecast km/h, roughly aligned
 * with the Beaufort scale's strong-wind/gale/storm ranges. They are
 * shown to the farmer in the card and are explicitly NOT a BMD cyclone
 * warning or an official cyclone category (gusts are not sustained
 * cyclone wind speeds).
 */
export const WIND_BANDS = [
  { level: 'low', minKmh: 0 },
  { level: 'moderate', minKmh: 40 },
  { level: 'high', minKmh: 62 },
  { level: 'severe', minKmh: 89 },
] as const;

export type WindLevel = (typeof WIND_BANDS)[number]['level'];

export function windLevelFor(kmh: number): WindLevel {
  let level: WindLevel = 'low';
  for (const band of WIND_BANDS) {
    if (kmh >= band.minKmh) level = band.level;
  }
  return level;
}

/** Strongest gust (preferred) or wind speed across the forecast days. */
export function strongestWind(
  days: ForecastDay[],
): { kmh: number; date: string; isGust: boolean } | null {
  let best: { kmh: number; date: string; isGust: boolean } | null = null;
  for (const day of days) {
    const gust = typeof day.windGustMax === 'number' ? day.windGustMax : null;
    const kmh = gust ?? day.windMax;
    if (kmh === null || !Number.isFinite(kmh)) continue;
    if (!best || kmh > best.kmh) best = { kmh, date: day.date, isGust: gust !== null };
  }
  return best;
}

export function WindImpactCard({ days }: { days: ForecastDay[] }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const strongest = strongestWind(days);

  if (!strongest) {
    return (
      <div className="mt-3 rounded-xl border border-dashed border-border/80 bg-card/40 px-3 py-2.5">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Wind className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          {t('forecast.windTitle')}
        </p>
        <p className="mt-1 text-xs leading-6 text-muted-foreground">
          {t('forecast.windUnavailable')}
        </p>
      </div>
    );
  }

  const level = windLevelFor(strongest.kmh);
  const date = new Date(`${strongest.date}T00:00:00+06:00`);
  const value = formatNumber(Math.round(strongest.kmh), language);
  const dateText = formatDate(date, language, {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Dhaka',
  });

  return (
    <div
      className={cn(
        'mt-3 rounded-xl border px-3 py-2.5',
        level === 'severe' || level === 'high'
          ? 'border-warning/40 bg-warning-soft/40'
          : 'border-border/80 bg-card/40',
      )}
    >
      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        <Wind className="h-4 w-4 text-tab-risk" aria-hidden="true" />
        {t('forecast.windTitle')}
        <span className="rounded-lg bg-muted/70 px-2 py-0.5 text-xs font-bold tabular-nums">
          {t(strongest.isGust ? 'forecast.windGust' : 'forecast.windSpeed', {
            value,
            date: dateText,
          })}
        </span>
      </p>
      {level === 'low' ? (
        <p className="mt-1 text-xs leading-6 text-muted-foreground">{t('forecast.windLow')}</p>
      ) : (
        <Alert variant="warning" className="mt-2">
          {t(
            level === 'moderate'
              ? 'forecast.windModerate'
              : level === 'high'
                ? 'forecast.windHigh'
                : 'forecast.windSevere',
          )}
        </Alert>
      )}
      <p className="mt-1.5 text-2xs leading-5 text-muted-foreground">{t('forecast.windBands')}</p>
    </div>
  );
}
