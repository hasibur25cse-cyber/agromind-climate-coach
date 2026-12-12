import {
  MARKET_DATA_SOURCE,
  MARKET_SNAPSHOT_RETRIEVED_AT,
  getMarketCropDetail,
  listMarketCrops,
} from '../data/marketData.js';
import { YIELD_SOURCE, YIELD_SOURCE_YEAR, getCropYield } from '../data/yieldData.js';
import { FORECAST_SOURCE, getDistrictForecast } from '../services/weatherForecast.js';
import { logger } from '../config/logger.js';

/**
 * Shared in-process data functions behind the agent-framework tools
 * (Mastra market analyst, Google ADK advisor — Track 3, 2026-12-12).
 *
 * These call the SAME services/data the REST routes call — the dated
 * DAM/TCB market snapshot, BBS yield table and Open-Meteo district
 * forecast — so an agent can never quote a number the website itself
 * would not show. Every payload carries its source + date stamps, and
 * missing data is returned as an explicit null/available:false, never
 * invented.
 */

export function marketOverviewData() {
  return {
    source: MARKET_DATA_SOURCE,
    retrievedAt: MARKET_SNAPSHOT_RETRIEVED_AT,
    note: 'Latest published government-board snapshot, not a live price feed.',
    crops: listMarketCrops().map((crop) => ({
      key: crop.key,
      nameEn: crop.nameEn,
      nameBn: crop.nameBn,
      latestPrice: crop.latestPrice,
      priceFormNote: crop.priceFormNote,
      demandNow: crop.demandNow,
      hasEstimate: crop.hasEstimate,
    })),
  };
}

export function marketCropData(cropKey: string) {
  const detail = getMarketCropDetail(cropKey.trim().toLowerCase());
  if (!detail) {
    return {
      found: false as const,
      cropKey,
      availableCropKeys: listMarketCrops().map((crop) => crop.key),
    };
  }
  return {
    found: true as const,
    source: MARKET_DATA_SOURCE,
    retrievedAt: MARKET_SNAPSHOT_RETRIEVED_AT,
    note: 'Latest published government-board snapshot, not a live price feed. The 2-3 month band is an estimate (isEstimate: true), not a forecast guarantee.',
    key: detail.key,
    nameEn: detail.nameEn,
    nameBn: detail.nameBn,
    priceFormNote: detail.priceFormNote,
    latestPrice: detail.latestPrice,
    priceHistory: detail.priceHistory,
    priceEntries: detail.priceEntries,
    estimate: detail.estimate,
    seasonality: detail.seasonality,
    demandNow: detail.demandNow,
    availabilityNote: detail.availabilityNote,
    dataNotes: detail.dataNotes,
  };
}

export function yieldData(cropKey: string) {
  const cropYield = getCropYield(cropKey.trim().toLowerCase());
  if (!cropYield) {
    return { found: false as const, cropKey, source: YIELD_SOURCE, sourceYear: YIELD_SOURCE_YEAR };
  }
  return {
    found: true as const,
    source: YIELD_SOURCE,
    sourceYear: YIELD_SOURCE_YEAR,
    cropKey: cropYield.cropKey,
    variants: cropYield.variants,
    incomeFromBoardPrice: cropYield.incomeFromBoardPrice,
    formNote: cropYield.formNote,
  };
}

export async function districtForecastData(district: string) {
  try {
    const forecast = await getDistrictForecast(district);
    if (!forecast) {
      return { available: false as const, district, reason: 'UNKNOWN_DISTRICT', source: FORECAST_SOURCE };
    }
    return {
      available: true as const,
      source: FORECAST_SOURCE,
      district: forecast.district,
      districtBn: forecast.districtBn,
      retrievedAt: forecast.retrievedAt.toISOString(),
      days: forecast.days,
    };
  } catch (error) {
    logger.warn({ err: error, district }, 'Agent weather tool: forecast upstream unavailable');
    return { available: false as const, district, reason: 'FORECAST_UNAVAILABLE', source: FORECAST_SOURCE };
  }
}

/** Resolve a free-text crop mention to a market crop key, or null. */
export function inferMarketCropKey(text: string): string | null {
  const normalized = text.toLowerCase();
  for (const crop of listMarketCrops()) {
    if (
      normalized.includes(crop.key) ||
      normalized.includes(crop.nameEn.toLowerCase()) ||
      text.includes(crop.nameBn)
    ) {
      return crop.key;
    }
  }
  return null;
}
