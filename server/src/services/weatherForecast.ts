import { BANGLADESH_DISTRICTS } from '../data/districts.js';
import { resolveDistrict } from './districtScope.js';
import { locationKey } from './locationKey.js';
import { logger } from '../config/logger.js';
import { cacheGetJson, cacheSetJson, clearMemoryCache } from './cache.js';

/**
 * 7-day weather FORECAST from Open-Meteo (free, no API key).
 *
 * Honesty rules:
 * - This is a model forecast for the coming days, clearly labelled as such.
 *   It is NOT mixed with the NASA POWER historical/observed pipeline that
 *   powers risk analysis — the two answer different questions.
 * - Values come verbatim from Open-Meteo for the district centroid; a value
 *   Open-Meteo reports as null stays null (never filled in or invented).
 * - Any upstream failure (after one retry) throws; the route answers 502.
 *   The client then falls back to fetching the same Open-Meteo forecast
 *   directly from the browser — same source, same labelling. There is no
 *   fabricated data, ever.
 */

export const OPEN_METEO_BASE_URL = 'https://api.open-meteo.com/v1/forecast';
export const FORECAST_SOURCE = 'Open-Meteo forecast';
export const FORECAST_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
export const FORECAST_DAYS = 7;
/**
 * Identify ourselves to Open-Meteo's free tier. Anonymous datacenter-IP
 * traffic (e.g. Render egress) is rate-limited/blocked far more readily
 * than identified application traffic.
 */
export const FORECAST_USER_AGENT =
  'AgroMind-Climate-Coach/1.0 (+https://agromind-climate-coach.vercel.app)';
/** One retry after this pause on transient upstream failure (429/5xx/network). */
export const FORECAST_RETRY_DELAY_MS = 300;
/**
 * Per-attempt upstream timeout. Kept short (fix 2026-12-13): the old
 * 15 s x 2 attempts, multiplied by client query retries, left the
 * dashboard skeleton spinning for ~30 s+ before the browser fallback
 * even started. 6 s is ample for Open-Meteo's small daily payload.
 */
export const FORECAST_TIMEOUT_MS = 6_000;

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
  /** Maximum wind gust at 10 m, km/h. Null when not provided. */
  windGustMax: number | null;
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
  wind_gusts_10m_max?: unknown;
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
  // Gusts are optional in the payload (older cached/upstream shapes may
  // omit them): missing gusts stay null, they never fail the forecast.
  const gusts = Array.isArray(daily.wind_gusts_10m_max) ? daily.wind_gusts_10m_max : [];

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
      windGustMax: numberOrNull(gusts[index]),
    };
  });
}

/** Cached shape: DistrictForecast with retrievedAt as an ISO string. */
interface CachedForecast extends Omit<DistrictForecast, 'retrievedAt'> {
  retrievedAt: string;
}

/**
 * Test hook: drop cached forecasts so mocked-fetch tests start clean.
 * Clears the in-memory layer; Redis entries (when REDIS_URL is set)
 * expire on their own TTL.
 */
export function clearForecastCache(): void {
  clearMemoryCache();
}

export function buildOpenMeteoUrl(latitude: number, longitude: number): string {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    daily:
      'precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,wind_gusts_10m_max',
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

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * Fetch the Open-Meteo payload with ONE retry (short backoff) on transient
 * failure: network error, HTTP 429 or 5xx. Other HTTP errors and malformed
 * payloads are not retried. Still throws ForecastUpstreamError when the
 * retry also fails — the route's honest 502 path is unchanged, and the
 * client additionally falls back to calling Open-Meteo from the browser.
 */
async function fetchOpenMeteoPayload(url: string, districtName: string): Promise<unknown> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, FORECAST_RETRY_DELAY_MS));
    }
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': FORECAST_USER_AGENT },
        signal: AbortSignal.timeout(FORECAST_TIMEOUT_MS),
      });
    } catch (error) {
      if (attempt === 0) {
        logger.warn(
          { err: error, district: districtName },
          'Open-Meteo forecast fetch failed; retrying once',
        );
        continue;
      }
      logger.warn(
        { err: error, district: districtName },
        'Open-Meteo forecast fetch failed',
      );
      throw new ForecastUpstreamError('Open-Meteo forecast could not be retrieved');
    }
    if (response.ok) {
      return response.json();
    }
    if (isRetryableStatus(response.status) && attempt === 0) {
      logger.warn(
        { status: response.status, district: districtName },
        'Open-Meteo forecast upstream error; retrying once',
      );
      continue;
    }
    throw new ForecastUpstreamError(`Open-Meteo responded with HTTP ${response.status}`);
  }
  // Unreachable: the loop always returns or throws.
  throw new ForecastUpstreamError('Open-Meteo forecast could not be retrieved');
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
  // Track 5: Redis when REDIS_URL is set, in-memory otherwise (the
  // previous behaviour). Cache failures never break the request.
  const cached = await cacheGetJson<CachedForecast>(key);
  if (cached && Array.isArray(cached.days) && typeof cached.retrievedAt === 'string') {
    return { ...cached, retrievedAt: new Date(cached.retrievedAt) };
  }

  const payload = await fetchOpenMeteoPayload(
    buildOpenMeteoUrl(latitude, longitude),
    district.district,
  );

  const forecast: DistrictForecast = {
    district: district.district,
    districtBn: district.districtBn,
    latitude,
    longitude,
    days: parseOpenMeteoDaily(payload),
    retrievedAt: new Date(),
  };
  await cacheSetJson(
    key,
    { ...forecast, retrievedAt: forecast.retrievedAt.toISOString() },
    Math.floor(FORECAST_CACHE_TTL_MS / 1000),
  );
  return forecast;
}
