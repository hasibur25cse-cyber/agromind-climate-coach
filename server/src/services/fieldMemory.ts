import type { IRiskDataSource, RiskType } from '@agromind/shared';
import { logger } from '../config/logger.js';
import { RISK_TYPES } from '../risk/engine.js';
import { getRuleForRiskType } from '../risk/rules.js';
import {
  NASA_POWER_FIRST_DAY,
  addDays,
  getDailyHistory,
  toIsoDate,
  type DailyWeather,
  type WeatherDataset,
} from './nasaPower.js';
import { getNdviSummary, type NdviSummary } from './modisNdvi.js';

export const GAP_RAINFALL_THRESHOLD_MM = 50;
export const GAP_THRESHOLD_NOTE = 'A gap month is a month whose long-term mean rainfall is below 50 mm.';

export interface MonthlyClimate {
  month: number;
  yearsWithData: number;
  meanRainfallMm: number;
  meanTmaxC: number;
  meanTminC: number;
  meanDryDays: number;
  meanHeavyRainDays: number;
  meanColdDays: number;
  meanHeatDays: number;
  /**
   * Days in this month with both Tmax and Tmin available. Optional for
   * backwards compatibility with test fixtures; when omitted, callers fall
   * back to checking the mean temperatures.
   */
  temperatureDays?: number;
}

export interface StressMonth {
  month: number;
  risks: RiskType[];
  meanRainfallMm: number;
  meanTmaxC: number;
  meanTminC: number;
  meanDryDays: number;
  meanHeavyRainDays: number;
  meanColdDays: number;
  meanHeatDays: number;
}

export interface GapPeriod {
  months: number[];
  reason: string;
  meanRainfallMm: number;
}

export interface FieldMemory {
  locationKey: string;
  latitude: number;
  longitude: number;
  historyStart: string;
  historyEnd: string;
  yearsWithData: number;
  monthly: MonthlyClimate[];
  stressMonths: StressMonth[];
  gapPeriods: GapPeriod[];
  ndvi: NdviSummary;
  dataGaps: string[];
  dataSources: IRiskDataSource[];
  historyDataset: WeatherDataset;
}

interface MonthAccumulator {
  rainfall: number;
  tmaxSum: number;
  tmaxDays: number;
  tminSum: number;
  tminDays: number;
  dryDays: number;
  heavyRainDays: number;
  coldDays: number;
  heatDays: number;
  rainDays: number;
}

function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function ruleThreshold(riskType: RiskType, preferredLevel: 'moderate' | 'high'): number | null {
  const rule = getRuleForRiskType(riskType);
  if (!rule) return null;
  const preferred = rule.levels.find((level) => level.level === preferredLevel);
  const fallback = rule.levels[0];
  return (preferred ?? fallback)?.threshold ?? null;
}

function emptyAccumulator(): MonthAccumulator {
  return {
    rainfall: 0,
    tmaxSum: 0,
    tmaxDays: 0,
    tminSum: 0,
    tminDays: 0,
    dryDays: 0,
    heavyRainDays: 0,
    coldDays: 0,
    heatDays: 0,
    rainDays: 0,
  };
}

export function buildMonthlyClimatology(days: DailyWeather[]): {
  monthly: MonthlyClimate[];
  yearsWithData: number;
} {
  const heatThreshold = ruleThreshold('heat', 'high') ?? 33.7;
  const heavyRainThreshold = ruleThreshold('heavy_rain', 'moderate') ?? 23;
  const coldThreshold = ruleThreshold('cold_wave', 'moderate') ?? 10;

  const byMonthYear = new Map<string, MonthAccumulator>();
  const years = new Set<string>();

  for (const day of days) {
    const month = Number(day.date.slice(5, 7));
    const year = day.date.slice(0, 4);
    const key = `${year}-${String(month).padStart(2, '0')}`;
    let accumulator = byMonthYear.get(key);
    if (!accumulator) {
      accumulator = emptyAccumulator();
      byMonthYear.set(key, accumulator);
    }

    if (day.precipitation !== null) {
      accumulator.rainfall += day.precipitation;
      accumulator.rainDays += 1;
      if (day.precipitation < 1) accumulator.dryDays += 1;
      if (day.precipitation >= heavyRainThreshold) accumulator.heavyRainDays += 1;
    }
    if (day.tmax !== null) {
      accumulator.tmaxSum += day.tmax;
      accumulator.tmaxDays += 1;
      if (day.tmax >= heatThreshold) accumulator.heatDays += 1;
    }
    if (day.tmin !== null) {
      accumulator.tminSum += day.tmin;
      accumulator.tminDays += 1;
      if (day.tmin <= coldThreshold) accumulator.coldDays += 1;
    }
    if (day.complete) years.add(year);
  }

  const monthly: MonthlyClimate[] = [];

  for (let month = 1; month <= 12; month += 1) {
    const entries = [...byMonthYear.entries()].filter(([key]) => Number(key.slice(5, 7)) === month);
    const rainfallYears = entries.filter(([, value]) => value.rainDays > 0);
    const tmaxDays = entries.reduce((sum, [, value]) => sum + value.tmaxDays, 0);
    const tminDays = entries.reduce((sum, [, value]) => sum + value.tminDays, 0);
    const count = Math.max(rainfallYears.length, 1);

    monthly.push({
      month,
      yearsWithData: rainfallYears.length,
      meanRainfallMm: round(
        rainfallYears.reduce((sum, [, value]) => sum + value.rainfall, 0) / count,
      ),
      meanTmaxC: round(
        entries.reduce((sum, [, value]) => sum + value.tmaxSum, 0) / Math.max(tmaxDays, 1),
      ),
      meanTminC: round(
        entries.reduce((sum, [, value]) => sum + value.tminSum, 0) / Math.max(tminDays, 1),
      ),
      meanDryDays: round(
        rainfallYears.reduce((sum, [, value]) => sum + value.dryDays, 0) / count,
      ),
      meanHeavyRainDays: round(
        rainfallYears.reduce((sum, [, value]) => sum + value.heavyRainDays, 0) / count,
      ),
      meanColdDays: round(
        entries.reduce((sum, [, value]) => sum + value.coldDays, 0) / Math.max(tmaxDays, 1),
      ),
      meanHeatDays: round(
        entries.reduce((sum, [, value]) => sum + value.heatDays, 0) / Math.max(tmaxDays, 1),
      ),
      temperatureDays: Math.min(tmaxDays, tminDays),
    });
  }

  return { monthly, yearsWithData: years.size };
}

export function detectStressMonths(monthly: MonthlyClimate[]): StressMonth[] {
  const coldPersistence = 3;
  const droughtDryDays = ruleThreshold('drought', 'moderate') ?? 15;

  return monthly
    .map((item) => {
      const risks: RiskType[] = [];
      if (item.meanHeatDays >= 1) risks.push('heat');
      if (item.meanHeavyRainDays >= 1) risks.push('heavy_rain');
      if (item.meanDryDays >= droughtDryDays) risks.push('drought');
      if (item.meanColdDays >= coldPersistence) risks.push('cold_wave');
      risks.sort((a, b) => RISK_TYPES.indexOf(a) - RISK_TYPES.indexOf(b));

      return {
        month: item.month,
        risks,
        meanRainfallMm: item.meanRainfallMm,
        meanTmaxC: item.meanTmaxC,
        meanTminC: item.meanTminC,
        meanDryDays: item.meanDryDays,
        meanHeavyRainDays: item.meanHeavyRainDays,
        meanColdDays: item.meanColdDays,
        meanHeatDays: item.meanHeatDays,
      };
    })
    .filter((item) => item.risks.length > 0);
}

export function detectGapPeriods(monthly: MonthlyClimate[]): GapPeriod[] {
  const gapMonths = monthly
    .filter((item) => item.yearsWithData > 0 && item.meanRainfallMm < GAP_RAINFALL_THRESHOLD_MM)
    .map((item) => item.month)
    .sort((a, b) => a - b);

  if (gapMonths.length === 0) return [];

  const groups: number[][] = [];
  let current: number[] = [gapMonths[0]];

  for (let index = 1; index < gapMonths.length; index += 1) {
    if (gapMonths[index] === gapMonths[index - 1] + 1) {
      current.push(gapMonths[index]);
    } else {
      groups.push(current);
      current = [gapMonths[index]];
    }
  }
  groups.push(current);

  if (groups.length > 1 && groups[0][0] === 1 && groups[groups.length - 1].includes(12)) {
    const last = groups.pop() as number[];
    groups[0] = [...last, ...groups[0]];
  }

  return groups.map((months) => {
    const values = months
      .map((month) => monthly.find((item) => item.month === month)?.meanRainfallMm ?? 0)
      .filter((value) => value > 0);
    const mean = values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
    return {
      months,
      reason: 'MEAN_MONTHLY_RAINFALL_BELOW_50MM',
      meanRainfallMm: round(mean),
    };
  });
}

/**
 * Build field memory from real NASA POWER daily history (1981 -> yesterday) and
 * real MODIS MOD13Q1 NDVI. Stress months and gap periods are month-level
 * climatology proxies, not daily event detections; that limitation is carried
 * in dataGaps.
 */
export async function fetchFieldMemory(options: {
  latitude: number;
  longitude: number;
  forceRefresh?: boolean;
}): Promise<FieldMemory> {
  const { latitude, longitude, forceRefresh = false } = options;
  const historyStart = NASA_POWER_FIRST_DAY;
  const historyEnd = addDays(toIsoDate(new Date()), -1);

  const historyDataset = await getDailyHistory({
    latitude,
    longitude,
    startDate: historyStart,
    endDate: historyEnd,
    forceRefresh,
  });

  const { monthly, yearsWithData } = buildMonthlyClimatology(historyDataset.days);
  const stressMonths = detectStressMonths(monthly);
  const gapPeriods = detectGapPeriods(monthly);

  let ndvi: NdviSummary;
  try {
    ndvi = await getNdviSummary(latitude, longitude, { years: 3, forceRefresh });
  } catch (error) {
    logger.warn({ err: error, latitude, longitude }, 'NDVI summary failed; continuing without it');
    ndvi = {
      available: false,
      composites: 0,
      meanNdvi: null,
      trend: null,
      observations: [],
      sourceName: 'MODIS MOD13Q1 NDVI (ORNL DAAC)',
      sourceUrl: 'https://modis.ornl.gov/rst/api/v1',
      retrievedAt: new Date(),
    };
  }

  const dataGaps = ['HISTORY_START_1981', 'STRESS_MONTHS_FROM_CLIMATOLOGY', 'GAP_THRESHOLD_MODELED'];
  if (ndvi.available) {
    dataGaps.push('NDVI_WINDOW_LIMITED');
  } else {
    dataGaps.push('NDVI_UNAVAILABLE');
  }

  const dataSources: IRiskDataSource[] = [
    {
      name: 'NASA POWER daily weather (1981 to yesterday)',
      retrievedAt: historyDataset.retrievedAt,
      locationKey: historyDataset.locationKey,
      url: historyDataset.sourceUrl,
      type: 'weather',
    },
  ];
  if (ndvi.available) {
    dataSources.push({
      name: ndvi.sourceName,
      retrievedAt: ndvi.retrievedAt,
      locationKey: historyDataset.locationKey,
      url: ndvi.sourceUrl,
      type: 'weather',
    });
  }

  return {
    locationKey: historyDataset.locationKey,
    latitude,
    longitude,
    historyStart,
    historyEnd,
    yearsWithData,
    monthly,
    stressMonths,
    gapPeriods,
    ndvi,
    dataGaps,
    dataSources,
    historyDataset,
  };
}
