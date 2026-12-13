import type { ForecastDay } from '@/api/types';

/**
 * Browser-side fallback for the 7-day forecast.
 *
 * Why: Open-Meteo's free tier rate-limits/blocks some datacenter egress IPs
 * (observed live: the Render API got 502s while the identical URL worked
 * from a browser). When the server forecast request fails, the dashboard
 * fetches the SAME Open-Meteo forecast directly from the farmer's browser
 * (Open-Meteo sends CORS headers) using the district centroid from the
 * districts API.
 *
 * Honesty rules are identical to the server path: same source, same
 * variables, same "পূর্বাভাস" labelling in the UI; nulls stay null; a
 * malformed payload throws and the card hides — never fabricated data.
 */

const OPEN_METEO_BASE_URL = 'https://api.open-meteo.com/v1/forecast';

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Parse an Open-Meteo daily payload; throws on unexpected shape. */
export function parseOpenMeteoDaily(payload: unknown): ForecastDay[] {
  const daily = (payload as { daily?: Record<string, unknown> } | null)?.daily;
  if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) {
    throw new Error('Open-Meteo response had no daily forecast data');
  }
  const columns = [
    daily.precipitation_sum,
    daily.precipitation_probability_max,
    daily.temperature_2m_max,
    daily.temperature_2m_min,
    daily.wind_speed_10m_max,
  ];
  if (columns.some((column) => !Array.isArray(column))) {
    throw new Error('Open-Meteo response was missing forecast variables');
  }
  const [precip, precipProb, tempMax, tempMin, wind] = columns as unknown[][];
  const gusts = Array.isArray(daily.wind_gusts_10m_max) ? daily.wind_gusts_10m_max : [];

  return daily.time.map((date, index) => {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new Error('Open-Meteo response had an invalid forecast date');
    }
    return {
      date,
      precipMm: numberOrNull(precip[index]),
      precipProb: numberOrNull(precipProb[index]),
      tempMax: numberOrNull(tempMax[index]),
      tempMin: numberOrNull(tempMin[index]),
      windMax: numberOrNull(wind[index]),
      windGustMax: numberOrNull(gusts[index]),
    };
  });
}

export async function fetchOpenMeteoForecast(
  latitude: number,
  longitude: number,
): Promise<ForecastDay[]> {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    daily:
      'precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,wind_gusts_10m_max',
    timezone: 'Asia/Dhaka',
    forecast_days: '7',
  });
  const response = await fetch(`${OPEN_METEO_BASE_URL}?${params.toString()}`, {
    headers: { Accept: 'application/json' },
    // Guarded: AbortSignal.timeout is missing on older phone browsers.
    signal:
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(8_000)
        : undefined,
  });
  if (!response.ok) {
    throw new Error(`Open-Meteo responded with HTTP ${response.status}`);
  }
  return parseOpenMeteoDaily(await response.json());
}
