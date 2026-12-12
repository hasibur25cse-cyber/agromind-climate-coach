import dns from 'node:dns';
import { env } from '../config/env.js';
import { WeatherCache } from '../models/WeatherCache.js';
import { logger } from '../config/logger.js';
import { locationKey, roundCoordinate } from './locationKey.js';

// Re-exported for compatibility: these helpers now live in the
// dependency-free locationKey.ts so the MCP stdio entry point can use the
// forecast service without loading env config or Mongoose models.
export { locationKey, roundCoordinate };

dns.setDefaultResultOrder('ipv4first');

export const NASA_POWER_PARAMETERS = ['T2M_MAX', 'T2M_MIN', 'PRECTOTCORR', 'RH2M'] as const;
export type NasaPowerParameter = (typeof NASA_POWER_PARAMETERS)[number];

export const NASA_POWER_FIRST_DAY = '1981-01-01';
export const WEATHER_MAX_RANGE_DAYS = 90;
export const HISTORY_CHUNK_DAYS = 3652;
export const WEATHER_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export interface DailyWeather {
  date: string;
  tmax: number | null;
  tmin: number | null;
  precipitation: number | null;
  humidity: number | null;
  complete: boolean;
}

export interface WeatherDataset {
  locationKey: string;
  latitude: number;
  longitude: number;
  requestedStart: string;
  requestedEnd: string;
  days: DailyWeather[];
  missingDays: string[];
  firstValidDate: string | null;
  lastValidDate: string | null;
  completeness: number;
  source: 'NASA POWER';
  sourceUrl: string;
  retrievedAt: Date;
  cacheStatus: 'fresh' | 'stale' | 'miss';
}

export class WeatherServiceError extends Error {
  public statusCode: number;
  public code: string;

  constructor(message: string, statusCode = 503, code = 'WEATHER_UNAVAILABLE') {
    super(message);
    this.name = 'WeatherServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

interface NasaPowerResponse {
  header?: {
    fill_value?: number;
    start?: string;
    end?: string;
  };
  parameters?: Record<string, { units?: string; longname?: string }>;
  geometry?: { coordinates?: number[] };
  properties?: {
    parameter?: Record<string, Record<string, number>>;
  };
}

interface CachedWeatherPayload {
  days: DailyWeather[];
  latitude: number;
  longitude: number;
  sourceUrl: string;
  requestedStart: string;
  requestedEnd: string;
  lastValidDate: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function toNasaDate(date: string): string {
  return date.replaceAll('-', '');
}

export function fromNasaDate(value: string): string {
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
}

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return toIsoDate(value);
}

export function daysBetween(start: string, end: string): number {
  const a = Date.parse(`${start}T00:00:00.000Z`);
  const b = Date.parse(`${end}T00:00:00.000Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.floor((b - a) / 86_400_000);
}

export function isValidIsoDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && toIsoDate(parsed) === value;
}

function buildSourceUrl(latitude: number, longitude: number, start: string, end: string): string {
  const base = env.NASA_POWER_BASE_URL.replace(/\/$/, '');
  const params = new URLSearchParams({
    parameters: NASA_POWER_PARAMETERS.join(','),
    community: 'AG',
    longitude: String(roundCoordinate(longitude)),
    latitude: String(roundCoordinate(latitude)),
    start: toNasaDate(start),
    end: toNasaDate(end),
    format: 'JSON',
  });
  return `${base}/temporal/daily/point?${params.toString()}`;
}

function isUsable(value: number | undefined, fillValue: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value !== fillValue &&
    value > -900
  );
}

function normalizeResponse(
  response: NasaPowerResponse,
  latitude: number,
  longitude: number,
  start: string,
  end: string,
  sourceUrl: string,
): CachedWeatherPayload {
  const parameters = response.properties?.parameter;
  if (!parameters) {
    throw new WeatherServiceError('NASA POWER returned no weather parameters', 502, 'NASA_BAD_RESPONSE');
  }

  const fillValue = typeof response.header?.fill_value === 'number' ? response.header.fill_value : -999;
  const tmax = parameters.T2M_MAX ?? {};
  const tmin = parameters.T2M_MIN ?? {};
  const precipitation = parameters.PRECTOTCORR ?? {};
  const humidity = parameters.RH2M ?? {};

  const totalDays = daysBetween(start, end) + 1;
  const days: DailyWeather[] = [];

  for (let index = 0; index < totalDays; index += 1) {
    const date = addDays(start, index);
    const nasaDate = toNasaDate(date);
    const maxValue = tmax[nasaDate];
    const minValue = tmin[nasaDate];
    const rainValue = precipitation[nasaDate];
    const humidityValue = humidity[nasaDate];

    const complete = isUsable(maxValue, fillValue) && isUsable(minValue, fillValue) && isUsable(rainValue, fillValue);

    days.push({
      date,
      tmax: isUsable(maxValue, fillValue) ? maxValue : null,
      tmin: isUsable(minValue, fillValue) ? minValue : null,
      precipitation: isUsable(rainValue, fillValue) ? rainValue : null,
      humidity: isUsable(humidityValue, fillValue) ? humidityValue : null,
      complete,
    });
  }

  const completeDays = days.filter((day) => day.complete);
  const lastValidDate = completeDays.length > 0 ? completeDays[completeDays.length - 1].date : null;

  return {
    days,
    latitude,
    longitude,
    sourceUrl,
    requestedStart: start,
    requestedEnd: end,
    lastValidDate,
  };
}

async function fetchWithRetry(url: string): Promise<NasaPowerResponse> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(45_000),
      });

      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`NASA POWER responded with HTTP ${response.status}`);
        await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
        continue;
      }

      if (!response.ok) {
        throw new WeatherServiceError(
          `NASA POWER rejected the weather request (HTTP ${response.status})`,
          502,
          'NASA_REQUEST_REJECTED',
        );
      }

      return (await response.json()) as NasaPowerResponse;
    } catch (error) {
      if (error instanceof WeatherServiceError) throw error;
      lastError = error;
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
      }
    }
  }

  const message = lastError instanceof Error ? lastError.message : 'Unknown network failure';
  throw new WeatherServiceError(
    `NASA POWER could not be reached: ${message}. No weather data was fabricated.`,
    503,
    'NASA_UNREACHABLE',
  );
}

function datasetFromCache(
  payload: CachedWeatherPayload,
  retrievedAt: Date,
  cacheStatus: 'fresh' | 'stale' | 'miss',
): WeatherDataset {
  const days = payload.days.map((day) => ({ ...day }));
  const completeDays = days.filter((day) => day.complete);
  const missingDays = days.filter((day) => !day.complete).map((day) => day.date);

  return {
    locationKey: locationKey(payload.latitude, payload.longitude),
    latitude: payload.latitude,
    longitude: payload.longitude,
    requestedStart: payload.requestedStart,
    requestedEnd: payload.requestedEnd,
    days,
    missingDays,
    firstValidDate: completeDays.length > 0 ? completeDays[0].date : null,
    lastValidDate: payload.lastValidDate,
    completeness: days.length > 0 ? completeDays.length / days.length : 0,
    source: 'NASA POWER',
    sourceUrl: payload.sourceUrl,
    retrievedAt,
    cacheStatus,
  };
}

export async function getWeatherRange(options: {
  latitude: number;
  longitude: number;
  startDate: string;
  endDate: string;
  forceRefresh?: boolean;
  allowStale?: boolean;
}): Promise<WeatherDataset> {
  const { latitude, longitude, startDate, endDate, forceRefresh = false, allowStale = true } = options;

  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
    throw new WeatherServiceError('Weather dates must use YYYY-MM-DD format', 400, 'INVALID_DATE');
  }
  if (startDate > endDate) {
    throw new WeatherServiceError('Weather start date must be on or before the end date', 400, 'INVALID_DATE_RANGE');
  }
  if (startDate < NASA_POWER_FIRST_DAY) {
    throw new WeatherServiceError(
      `NASA POWER daily data starts on ${NASA_POWER_FIRST_DAY}`,
      400,
      'DATE_BEFORE_NASA_POWER_START',
    );
  }

  const rangeDays = daysBetween(startDate, endDate) + 1;
  if (rangeDays > WEATHER_MAX_RANGE_DAYS) {
    throw new WeatherServiceError(
      `A single NASA POWER request is limited to ${WEATHER_MAX_RANGE_DAYS} days`,
      400,
      'WEATHER_RANGE_TOO_LONG',
    );
  }

  const key = locationKey(latitude, longitude);
  const existing = await WeatherCache.findOne({
    locationKey: key,
    startDate,
    endDate,
    source: 'NASA POWER',
  });

  if (existing && !forceRefresh) {
    const age = Date.now() - new Date(existing.fetchedAt).getTime();
    if (age >= 0 && age < WEATHER_CACHE_TTL_MS) {
      return datasetFromCache(existing.data as unknown as CachedWeatherPayload, new Date(existing.fetchedAt), 'fresh');
    }
  }

  const sourceUrl = buildSourceUrl(latitude, longitude, startDate, endDate);

  try {
    const response = await fetchWithRetry(sourceUrl);
    const payload = normalizeResponse(response, latitude, longitude, startDate, endDate, sourceUrl);
    if (!payload.lastValidDate) {
      throw new WeatherServiceError(
        'NASA POWER returned no complete weather days for this location and period',
        503,
        'NO_VALID_WEATHER_DAYS',
      );
    }

    const fetchedAt = new Date();
    await WeatherCache.updateOne(
      { locationKey: key, startDate, endDate },
      {
        $set: {
          parameters: [...NASA_POWER_PARAMETERS],
          data: payload,
          fetchedAt,
          source: 'NASA POWER',
        },
      },
      { upsert: true },
    ).catch((error) => {
      logger.warn({ err: error }, 'Could not persist NASA POWER weather cache entry');
    });

    return datasetFromCache(payload, fetchedAt, 'miss');
  } catch (error) {
    if (allowStale && existing) {
      logger.warn(
        { err: error, locationKey: key, startDate, endDate },
        'NASA POWER unavailable; using previously cached real weather data',
      );
      return datasetFromCache(existing.data as unknown as CachedWeatherPayload, new Date(existing.fetchedAt), 'stale');
    }
    throw error;
  }
}

export async function getWeatherChunked(options: {
  latitude: number;
  longitude: number;
  startDate: string;
  endDate: string;
  forceRefresh?: boolean;
  allowStale?: boolean;
}): Promise<WeatherDataset> {
  const { latitude, longitude, startDate, endDate, forceRefresh = false, allowStale = true } = options;

  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
    throw new WeatherServiceError('Weather dates must use YYYY-MM-DD format', 400, 'INVALID_DATE');
  }
  if (startDate > endDate) {
    throw new WeatherServiceError('Weather start date must be on or before the end date', 400, 'INVALID_DATE_RANGE');
  }
  if (startDate < NASA_POWER_FIRST_DAY) {
    throw new WeatherServiceError(
      `NASA POWER daily data starts on ${NASA_POWER_FIRST_DAY}`,
      400,
      'DATE_BEFORE_NASA_POWER_START',
    );
  }

  const days: DailyWeather[] = [];
  let cursor = startDate;
  let retrievedAt = new Date(0);
  let cacheStatus: WeatherDataset['cacheStatus'] = 'miss';

  while (cursor <= endDate) {
    const chunkEnd = addDays(cursor, WEATHER_MAX_RANGE_DAYS - 1) > endDate
      ? endDate
      : addDays(cursor, WEATHER_MAX_RANGE_DAYS - 1);

    const chunk = await getWeatherRange({
      latitude,
      longitude,
      startDate: cursor,
      endDate: chunkEnd,
      forceRefresh,
      allowStale,
    });

    days.push(...chunk.days);
    if (chunk.retrievedAt > retrievedAt) retrievedAt = chunk.retrievedAt;
    if (chunk.cacheStatus === 'stale') cacheStatus = 'stale';
    else if (chunk.cacheStatus === 'miss' && cacheStatus !== 'stale') cacheStatus = 'miss';

    cursor = addDays(chunkEnd, 1);
  }

  const completeDays = days.filter((day) => day.complete);
  const missingDays = days.filter((day) => !day.complete).map((day) => day.date);

  return {
    locationKey: locationKey(latitude, longitude),
    latitude,
    longitude,
    requestedStart: startDate,
    requestedEnd: endDate,
    days,
    missingDays,
    firstValidDate: completeDays.length > 0 ? completeDays[0].date : null,
    lastValidDate: completeDays.length > 0 ? completeDays[completeDays.length - 1].date : null,
    completeness: days.length > 0 ? completeDays.length / days.length : 0,
    source: 'NASA POWER',
    sourceUrl: buildSourceUrl(latitude, longitude, startDate, endDate),
    retrievedAt,
    cacheStatus,
  };
}

/**
 * Fetch a long daily history (e.g. 1981 -> today) using ~10-year NASA POWER
 * requests. NASA POWER accepts multi-year daily ranges; the 90-day limit only
 * applies to the interactive getWeatherRange helper. Data is cached under the
 * full requested range so a rotation evaluation only hits the network once per
 * cache window.
 */
export async function getDailyHistory(options: {
  latitude: number;
  longitude: number;
  startDate: string;
  endDate: string;
  forceRefresh?: boolean;
  allowStale?: boolean;
}): Promise<WeatherDataset> {
  const { latitude, longitude, startDate, endDate, forceRefresh = false, allowStale = true } = options;

  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
    throw new WeatherServiceError('Weather dates must use YYYY-MM-DD format', 400, 'INVALID_DATE');
  }
  if (startDate > endDate) {
    throw new WeatherServiceError('Weather start date must be on or before the end date', 400, 'INVALID_DATE_RANGE');
  }
  if (startDate < NASA_POWER_FIRST_DAY) {
    throw new WeatherServiceError(
      `NASA POWER daily data starts on ${NASA_POWER_FIRST_DAY}`,
      400,
      'DATE_BEFORE_NASA_POWER_START',
    );
  }

  const key = locationKey(latitude, longitude);
  const existing = await WeatherCache.findOne({
    locationKey: key,
    startDate,
    endDate,
    source: 'NASA POWER',
  });

  if (existing && !forceRefresh) {
    const age = Date.now() - new Date(existing.fetchedAt).getTime();
    if (age >= 0 && age < WEATHER_CACHE_TTL_MS) {
      return datasetFromCache(existing.data as unknown as CachedWeatherPayload, new Date(existing.fetchedAt), 'fresh');
    }
  }

  try {
    const days: DailyWeather[] = [];
    let cursor = startDate;

    while (cursor <= endDate) {
      const candidateEnd = addDays(cursor, HISTORY_CHUNK_DAYS - 1);
      const chunkEnd = candidateEnd > endDate ? endDate : candidateEnd;
      const sourceUrl = buildSourceUrl(latitude, longitude, cursor, chunkEnd);
      const response = await fetchWithRetry(sourceUrl);
      const payload = normalizeResponse(response, latitude, longitude, cursor, chunkEnd, sourceUrl);
      days.push(...payload.days);
      cursor = addDays(chunkEnd, 1);
    }

    const completeDays = days.filter((day) => day.complete);
    if (completeDays.length === 0) {
      throw new WeatherServiceError(
        'NASA POWER returned no complete weather days for this location and period',
        503,
        'NO_VALID_WEATHER_DAYS',
      );
    }

    const payload: CachedWeatherPayload = {
      days,
      latitude,
      longitude,
      sourceUrl: buildSourceUrl(latitude, longitude, startDate, endDate),
      requestedStart: startDate,
      requestedEnd: endDate,
      lastValidDate: completeDays[completeDays.length - 1].date,
    };

    const fetchedAt = new Date();
    await WeatherCache.updateOne(
      { locationKey: key, startDate, endDate },
      {
        $set: {
          parameters: [...NASA_POWER_PARAMETERS],
          data: payload,
          fetchedAt,
          source: 'NASA POWER',
        },
      },
      { upsert: true },
    ).catch((error) => {
      logger.warn({ err: error }, 'Could not persist NASA POWER history cache entry');
    });

    return datasetFromCache(payload, fetchedAt, 'miss');
  } catch (error) {
    if (allowStale && existing) {
      logger.warn(
        { err: error, locationKey: key, startDate, endDate },
        'NASA POWER history unavailable; using previously cached real weather data',
      );
      return datasetFromCache(existing.data as unknown as CachedWeatherPayload, new Date(existing.fetchedAt), 'stale');
    }
    throw error;
  }
}
