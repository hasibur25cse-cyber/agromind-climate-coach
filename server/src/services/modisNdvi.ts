import { logger } from '../config/logger.js';
import { locationKey } from './nasaPower.js';

export const MODIS_BASE_URL = 'https://modis.ornl.gov/rst/api/v1';
export const MODIS_PRODUCT = 'MOD13Q1';
export const MODIS_NDVI_BAND = '250m_16_days_NDVI';
export const MODIS_NDVI_FILL_VALUE = -3000;
export const MODIS_MAX_COMPOSITES_PER_REQUEST = 10;
export const MODIS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export interface NdviObservation {
  date: string;
  ndvi: number;
}

export interface NdviSummary {
  available: boolean;
  composites: number;
  meanNdvi: number | null;
  trend: number | null;
  startDate?: string;
  endDate?: string;
  observations?: NdviObservation[];
  sourceName: string;
  sourceUrl: string;
  retrievedAt: Date;
}

interface ModisDate {
  modis_date: string;
  calendar_date: string;
}

interface ModisDatesResponse {
  dates?: ModisDate[];
}

interface ModisSubsetItem {
  modis_date: string;
  calendar_date: string;
  data?: Array<number | string>;
}

interface ModisSubsetResponse {
  scale?: string;
  subset?: ModisSubsetItem[];
}

interface CacheEntry {
  value: NdviSummary;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

function unavailableSummary(sourceUrl: string): NdviSummary {
  return {
    available: false,
    composites: 0,
    meanNdvi: null,
    trend: null,
    observations: [],
    sourceName: 'MODIS MOD13Q1 NDVI (ORNL DAAC)',
    sourceUrl,
    retrievedAt: new Date(),
  };
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function linearTrend(values: Array<{ ndvi: number }>): number | null {
  const n = values.length;
  if (n < 3) return null;
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((sum, item) => sum + item.ndvi, 0) / n;
  let numerator = 0;
  let denominator = 0;
  for (let index = 0; index < n; index += 1) {
    const dx = index - meanX;
    numerator += dx * (values[index].ndvi - meanY);
    denominator += dx * dx;
  }
  if (denominator === 0) return null;
  const slopePerComposite = numerator / denominator;
  const compositesPerYear = 365 / 16;
  return round(slopePerComposite * compositesPerYear, 4);
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`MODIS ORNL responded with HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

/**
 * Fetch recent real NDVI composites from MODIS MOD13Q1 via the ORNL DAAC REST
 * API. The API accepts at most 10 composites per subset request, so requests
 * are chunked. Any failure degrades gracefully to `available: false`; no NDVI
 * value is ever fabricated.
 */
export async function getNdviSummary(
  latitude: number,
  longitude: number,
  options: { years?: number; forceRefresh?: boolean } = {},
): Promise<NdviSummary> {
  const years = options.years ?? 3;
  const end = new Date();
  const start = new Date(Date.UTC(end.getUTCFullYear() - years, end.getUTCMonth(), end.getUTCDate()));
  const startDate = start.toISOString().slice(0, 10);
  const endDate = end.toISOString().slice(0, 10);
  const key = `ndvi:${locationKey(latitude, longitude)}:${startDate}:${endDate}`;

  const cached = cache.get(key);
  if (cached && !options.forceRefresh && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const datesUrl = `${MODIS_BASE_URL}/${MODIS_PRODUCT}/dates?${new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    product: MODIS_PRODUCT,
  }).toString()}`;

  try {
    const datesBody = await fetchJson<ModisDatesResponse>(datesUrl);
    const selected = (datesBody.dates ?? []).filter(
      (item) => item.calendar_date >= startDate && item.calendar_date <= endDate,
    );

    if (selected.length < 2) {
      const value = unavailableSummary(datesUrl);
      cache.set(key, { value, expiresAt: Date.now() + MODIS_CACHE_TTL_MS });
      return value;
    }

    const observations: Array<{ date: string; ndvi: number }> = [];
    let firstSubsetUrl = datesUrl;

    for (let index = 0; index < selected.length; index += MODIS_MAX_COMPOSITES_PER_REQUEST) {
      const chunk = selected.slice(index, index + MODIS_MAX_COMPOSITES_PER_REQUEST);
      const subsetUrl = `${MODIS_BASE_URL}/${MODIS_PRODUCT}/subset?${new URLSearchParams({
        latitude: String(latitude),
        longitude: String(longitude),
        band: MODIS_NDVI_BAND,
        startDate: chunk[0].modis_date,
        endDate: chunk[chunk.length - 1].modis_date,
        kmAboveBelow: '0',
        kmLeftRight: '0',
        product: MODIS_PRODUCT,
      }).toString()}`;
      if (index === 0) firstSubsetUrl = subsetUrl;

      const subsetBody = await fetchJson<ModisSubsetResponse>(subsetUrl);
      const scale = Number(subsetBody.scale ?? 0.0001);
      const effectiveScale = Number.isFinite(scale) && scale > 0 ? scale : 0.0001;

      for (const item of subsetBody.subset ?? []) {
        const raw = item.data?.[0];
        const numeric = typeof raw === 'string' ? Number(raw) : raw;
        if (
          typeof numeric === 'number' &&
          Number.isFinite(numeric) &&
          numeric !== MODIS_NDVI_FILL_VALUE &&
          numeric > -2000
        ) {
          observations.push({
            date: item.calendar_date,
            ndvi: round(numeric * effectiveScale, 4),
          });
        }
      }
    }

    if (observations.length < 2) {
      const value = unavailableSummary(firstSubsetUrl);
      cache.set(key, { value, expiresAt: Date.now() + MODIS_CACHE_TTL_MS });
      return value;
    }

    observations.sort((a, b) => a.date.localeCompare(b.date));
    const meanNdvi = round(
      observations.reduce((sum, item) => sum + item.ndvi, 0) / observations.length,
      4,
    );

    const value: NdviSummary = {
      available: true,
      composites: observations.length,
      meanNdvi,
      trend: linearTrend(observations),
      startDate: observations[0].date,
      endDate: observations[observations.length - 1].date,
      observations,
      sourceName: 'MODIS MOD13Q1 NDVI (ORNL DAAC)',
      sourceUrl: firstSubsetUrl,
      retrievedAt: new Date(),
    };

    cache.set(key, { value, expiresAt: Date.now() + MODIS_CACHE_TTL_MS });
    return value;
  } catch (error) {
    logger.warn({ err: error, latitude, longitude }, 'MODIS NDVI unavailable; continuing without NDVI');
    const value = unavailableSummary(datesUrl);
    cache.set(key, { value, expiresAt: Date.now() + MODIS_CACHE_TTL_MS });
    return value;
  }
}
