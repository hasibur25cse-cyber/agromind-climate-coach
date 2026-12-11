import { BANGLADESH_DISTRICTS } from '../data/districts.js';
import { resolveDistrict } from './districtScope.js';
import { locationKey } from './nasaPower.js';
import { logger } from '../config/logger.js';

/**
 * 7-day weather FORECAST from Open-Meteo (free, no API key).
 *
 * Honesty rules:
 * - This is a model forecast for the coming days, clearly labelled as such.
 *   It is NOT mixed with the NASA POWER historical/observed pipeline that
 *   powers risk analysis — the two answer different questions.
 * - Values come verbatim from Open-Meteo for the district centroid; a value
 *   Open-Meteo reports as null stays null (never filled in or invented).
 * - Any upstream failure throws; the route answers 502. There is no
 *   fallback forecast and no fabricated data, ever.
 */

export const OPEN_METEO_BASE_URL = 'https://api.open-meteo.com/v1/forecast';
export const FORECAST_SOURCE = 'Open-Meteo forecast';
export const FORECAST_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
export const FORECAST_DAYS = 7;

export interface ForecastDay {
  /** Calendar date in Asia/Dhaka, YYYY-MM-DD. */
  date: string;
  /** Total precipitation for the day, mm. Null when Open-Meteo has no value. */
  precipMm: number | null;
  /** Maximum precipitation probability for the day, %. */
  precipProb: number | null;
  /** Maximum temperature, °C. */
  tempMax: number | null;
  /** Minimum temperature, °C. */
  tempMin: number | null;
  /** Maximum wind speed at 10 m, km/h. */
  windMax: number | null;
}

export interface DistrictForecast {
  district: string;
  districtBn: string;
  latitude: number;
  longitude: number;
  days: ForecastDay[];
  retrievedAt: Date;
}

export class ForecastUpstreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ForecastUpstreamError';
  }
}

interface OpenMeteoDaily {
  time?: unknown;
  precipitation_sum?: unknown;
  precipitation_probability_max?: unknown;
  temperature_2m_max?: unknown;
  temperature_2m_min?: unknown;
  wind_speed_10m_max?: unknown;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Parse an Open-Meteo daily payload into forecast days. Pure and exported
 * for fixture-based tests. Throws ForecastUpstreamError when the payload
 * does not have the expected shape — a malformed upstream answer must never
 * be presented as a forecast.
 */
export function parseOpenMeteoDaily(payload: unknown): ForecastDay[] {
  const daily = (payload as { daily?: OpenMeteoDaily } | null)?.daily;
  if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) {
    throw new ForecastUpstreamError('Open-Meteo response had no daily forecast data');
  }
  const columns = [
    daily.precipitation_sum,
    daily.precipitation_probability_max,
    daily.temperature_2m_max,
    daily.temperature_2m_min,
    daily.wind_speed_10m_max,
  ];
  if (columns.some((column) => !Array.isArray(column))) {
    throw new ForecastUpstreamError('Open-Meteo response was missing forecast variables');
  }
  const [precip, precipProb, tempMax, tempMin, wind] = columns as unknown[][];

  return daily.time.map((date, index) => {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new ForecastUpstreamError('Open-Meteo response had an invalid forecast date');
    }
    return {
      date,
      precipMm: numberOrNull(precip[index]),
      precipProb: numberOrNull(precipProb[index]),
      tempMax: numberOrNull(tempMax[index]),
      tempMin: numberOrNull(tempMin[index]),
      windMax: numberOrNull(wind[index]),
    };
  });
}

interface CacheEntry {
  value: DistrictForecast;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

/** Test hook: drop cached forecasts so mocked-fetch tests start clean. */
export function clearForecastCache(): void {
  cache.clear();
}

export function buildOpenMeteoUrl(latitude: number, longitude: number): string {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    daily:
      'precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min,wind_speed_10m_max',
    timezone: 'Asia/Dhaka',
    forecast_days: String(FORECAST_DAYS),
  });
  return `${OPEN_METEO_BASE_URL}?${params.toString()}`;
}

/**
 * Resolve a district name (English or Bangla) to its centroid, or undefined
 * when the district is unknown.
 */
export function findDistrictCentroid(input?: string | null) {
  const resolved = resolveDistrict(input);
  if (!resolved || !resolved.matched) return undefined;
  return BANGLADESH_DISTRICTS.find((district) => district.district === resolved.canonical);
}

/**
 * Fetch the 7-day forecast for a known district. Returns undefined for an
 * unknown district (the route turns that into a 400) and throws
 * ForecastUpstreamError when Open-Meteo cannot be reached or answers
 * nonsense (the route turns that into a 502).
 */
export async function getDistrictForecast(
  input?: string | null,
): Promise<DistrictForecast | undefined> {
  const district = findDistrictCentroid(input);
  if (!district) return undefined;

  const { latitude, longitude } = district.coordinates;
  const key = `forecast:${locationKey(latitude, longitude)}`;
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  let payload: unknown;
  try {
    const response = await fetch(buildOpenMeteoUrl(latitude, longitude), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      throw new ForecastUpstreamError(`Open-Meteo responded with HTTP ${response.status}`);
    }
    payload = await response.json();
  } catch (error) {
    if (error instanceof ForecastUpstreamError) throw error;
    logger.warn(
      { err: error, district: district.district },
      'Open-Meteo forecast fetch failed',
    );
    throw new ForecastUpstreamError('Open-Meteo forecast could not be retrieved');
  }

  const forecast: DistrictForecast = {
    district: district.district,
    districtBn: district.districtBn,
    latitude,
    longitude,
    days: parseOpenMeteoDaily(payload),
    retrievedAt: new Date(),
  };
  cache.set(key, { value: forecast, expiresAt: Date.now() + FORECAST_CACHE_TTL_MS });
  return forecast;
}
