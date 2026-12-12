/**
 * Round-3 track E — insights: forecasting, anomaly detection, clustering.
 *
 * Pure TypeScript implementations (no Python, no external ML service).
 * Honesty rules (project-critical):
 * - Forecasts are ESTIMATES: every result carries isEstimate, the method
 *   name, the number of real data points behind it, and a confidence
 *   interval that widens with horizon and with data sparsity.
 * - Sparse history NEVER produces invented points: below the minimum
 *   (3 points spanning at least 14 days) the forecast is an explicit
 *   `insufficient_history` state with no forecast values at all.
 * - Anomaly flags come only from real observations (MODIS NDVI, NASA
 *   POWER weather). Too few observations -> honest insufficient state.
 * - Clustering is a real k-means implementation in TS over farm features;
 *   district/crop/risk breakdowns are plain counts, labelled as such.
 */

import type { ForecastDay } from './weatherForecast.js';

/* ------------------------------------------------------------------ */
/* 1. Price forecasting — Holt linear-trend exponential smoothing      */
/* ------------------------------------------------------------------ */

export interface PricePoint {
  /** YYYY-MM-DD */
  date: string;
  /** Midpoint of the published low–high board band. */
  value: number;
}

export interface ForecastPoint {
  date: string;
  horizonDays: number;
  estimate: number;
  lower: number;
  upper: number;
}

export type PriceForecast =
  | {
      status: 'insufficient_history';
      isEstimate: true;
      method: 'holt_linear_trend';
      dataPoints: number;
      spanDays: number;
      minDataPoints: number;
      minSpanDays: number;
      points: [];
    }
  | {
      status: 'ok';
      isEstimate: true;
      method: 'holt_linear_trend';
      dataPoints: number;
      spanDays: number;
      /** One-step-ahead residual standard deviation of the fit. */
      residualStdDev: number;
      confidence: 'low' | 'medium';
      points: ForecastPoint[];
    };

export const FORECAST_MIN_POINTS = 3;
export const FORECAST_MIN_SPAN_DAYS = 14;
export const FORECAST_HORIZONS_DAYS = [7, 14, 21, 28] as const;

const HOLT_ALPHA = 0.6;
const HOLT_BETA = 0.3;

function parseDate(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

function addDaysIso(date: string, days: number): string {
  return new Date(parseDate(date) + days * 86_400_000).toISOString().slice(0, 10);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Holt's linear-trend exponential smoothing over the real board-price
 * midpoints. Observations may be irregularly spaced (weekly refresh), so
 * the per-step trend is scaled by the median gap between observations.
 * The interval is ±1.96·σ·√(horizonSteps)·(1 + 1/√n): it widens with
 * horizon and with sparsity (small n). σ is floored at 1% of the level so
 * a perfectly straight history never yields a zero-width (falsely certain)
 * interval. Confidence is 'medium' only with ≥8 points; otherwise 'low'.
 */
export function forecastPrices(input: PricePoint[]): PriceForecast {
  const points = [...input]
    .filter((p) => Number.isFinite(p.value) && !Number.isNaN(parseDate(p.date)))
    .sort((a, b) => a.date.localeCompare(b.date));
  const n = points.length;
  const spanDays =
    n >= 2 ? Math.round((parseDate(points[n - 1].date) - parseDate(points[0].date)) / 86_400_000) : 0;

  if (n < FORECAST_MIN_POINTS || spanDays < FORECAST_MIN_SPAN_DAYS) {
    return {
      status: 'insufficient_history',
      isEstimate: true,
      method: 'holt_linear_trend',
      dataPoints: n,
      spanDays,
      minDataPoints: FORECAST_MIN_POINTS,
      minSpanDays: FORECAST_MIN_SPAN_DAYS,
      points: [],
    };
  }

  const gaps: number[] = [];
  for (let i = 1; i < n; i += 1) {
    gaps.push((parseDate(points[i].date) - parseDate(points[i - 1].date)) / 86_400_000);
  }
  const medianGapDays = Math.max(1, median(gaps));

  let level = points[0].value;
  let trendPerStep = (points[n - 1].value - points[0].value) / (n - 1);
  const residuals: number[] = [];
  for (let i = 1; i < n; i += 1) {
    const steps = Math.max(1, Math.round(gaps[i - 1] / medianGapDays));
    const predicted = level + steps * trendPerStep;
    residuals.push(points[i].value - predicted);
    const prevLevel = level;
    level = HOLT_ALPHA * points[i].value + (1 - HOLT_ALPHA) * predicted;
    trendPerStep =
      HOLT_BETA * ((level - prevLevel) / steps) + (1 - HOLT_BETA) * trendPerStep;
  }

  const residualStdDev =
    residuals.length > 0
      ? Math.sqrt(residuals.reduce((sum, r) => sum + r * r, 0) / residuals.length)
      : 0;
  const sigma = Math.max(residualStdDev, Math.abs(level) * 0.01);
  const sparsityFactor = 1 + 1 / Math.sqrt(n);
  const lastDate = points[n - 1].date;

  const forecastPoints: ForecastPoint[] = FORECAST_HORIZONS_DAYS.map((horizonDays) => {
    const steps = horizonDays / medianGapDays;
    const estimate = Math.max(0, level + steps * trendPerStep);
    const halfWidth = 1.96 * sigma * Math.sqrt(Math.max(1, steps)) * sparsityFactor;
    return {
      date: addDaysIso(lastDate, horizonDays),
      horizonDays,
      estimate: round2(estimate),
      lower: round2(Math.max(0, estimate - halfWidth)),
      upper: round2(estimate + halfWidth),
    };
  });

  return {
    status: 'ok',
    isEstimate: true,
    method: 'holt_linear_trend',
    dataPoints: n,
    spanDays,
    residualStdDev: round2(residualStdDev),
    confidence: n >= 8 ? 'medium' : 'low',
    points: forecastPoints,
  };
}

/* ------------------------------------------------------------------ */
/* 1b. Weather-derived 7-day risk trajectory                           */
/* ------------------------------------------------------------------ */

export type TrajectoryLevel = 'low' | 'moderate' | 'high' | 'unknown';

export interface RiskTrajectoryDay {
  date: string;
  heat: TrajectoryLevel;
  heavyRain: TrajectoryLevel;
  coldWave: TrajectoryLevel;
  overall: TrajectoryLevel;
}

const LEVEL_RANK: Record<TrajectoryLevel, number> = {
  unknown: 0,
  low: 1,
  moderate: 2,
  high: 3,
};

function levelFromScore(score: number | null): TrajectoryLevel {
  if (score === null) return 'unknown';
  if (score >= 0.66) return 'high';
  if (score >= 0.33) return 'moderate';
  return 'low';
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Heuristic risk trajectory from the real Open-Meteo 7-day forecast.
 * Thresholds are simple, documented heuristics (heat: tempMax 32→40 °C,
 * heavy rain: 0→50 mm/day blended with precipitation probability,
 * cold wave: tempMin 12→4 °C) — an estimate for planning, NOT an official
 * BMD warning. Null forecast values stay 'unknown', never filled in.
 */
export function riskTrajectory(days: ForecastDay[]): {
  isEstimate: true;
  method: 'heuristic_thresholds_on_open_meteo_forecast';
  days: RiskTrajectoryDay[];
} {
  return {
    isEstimate: true,
    method: 'heuristic_thresholds_on_open_meteo_forecast',
    days: days.map((day) => {
      const heat = levelFromScore(
        day.tempMax === null ? null : clamp01((day.tempMax - 32) / 8),
      );
      const heavyRain = levelFromScore(
        day.precipMm === null
          ? null
          : clamp01(
              0.7 * clamp01(day.precipMm / 50) +
                0.3 * clamp01((day.precipProb ?? 0) / 100),
            ),
      );
      const coldWave = levelFromScore(
        day.tempMin === null ? null : clamp01((12 - day.tempMin) / 8),
      );
      const overall = [heat, heavyRain, coldWave].reduce<TrajectoryLevel>(
        (worst, level) => (LEVEL_RANK[level] > LEVEL_RANK[worst] ? level : worst),
        'unknown',
      );
      return { date: day.date, heat, heavyRain, coldWave, overall };
    }),
  };
}

/* ------------------------------------------------------------------ */
/* 2. Anomaly detection — median / MAD modified z-score                */
/* ------------------------------------------------------------------ */

export interface NdviAnomaly {
  date: string;
  ndvi: number;
  direction: 'below_typical' | 'above_typical';
  /** Modified z-score; null when MAD is 0 (flagged on absolute deviation). */
  modifiedZ: number | null;
}

export type NdviAnomalyResult =
  | {
      status: 'insufficient_observations';
      method: 'median_mad_modified_z';
      observations: number;
      minObservations: number;
      anomalies: [];
    }
  | {
      status: 'ok';
      method: 'median_mad_modified_z';
      observations: number;
      median: number;
      mad: number;
      anomalies: NdviAnomaly[];
    };

export const ANOMALY_MIN_OBSERVATIONS = 6;
export const ANOMALY_Z_THRESHOLD = 3.5;
/** Absolute NDVI deviation used only when MAD = 0 (constant series). */
export const ANOMALY_ZERO_MAD_DEVIATION = 0.05;

/**
 * Flags NDVI composites that deviate strongly from the farm's OWN median
 * (modified z-score, Iglewicz–Hoaglin threshold 3.5). Fewer than 6 real
 * observations -> honest insufficient state, no flags.
 */
export function detectNdviAnomalies(
  observations: Array<{ date: string; ndvi: number }>,
): NdviAnomalyResult {
  const obs = observations.filter((o) => Number.isFinite(o.ndvi));
  if (obs.length < ANOMALY_MIN_OBSERVATIONS) {
    return {
      status: 'insufficient_observations',
      method: 'median_mad_modified_z',
      observations: obs.length,
      minObservations: ANOMALY_MIN_OBSERVATIONS,
      anomalies: [],
    };
  }
  const med = median(obs.map((o) => o.ndvi));
  const mad = median(obs.map((o) => Math.abs(o.ndvi - med)));
  const anomalies: NdviAnomaly[] = [];
  for (const o of obs) {
    const deviation = o.ndvi - med;
    if (mad === 0) {
      if (Math.abs(deviation) >= ANOMALY_ZERO_MAD_DEVIATION) {
        anomalies.push({
          date: o.date,
          ndvi: o.ndvi,
          direction: deviation < 0 ? 'below_typical' : 'above_typical',
          modifiedZ: null,
        });
      }
      continue;
    }
    const modifiedZ = (0.6745 * deviation) / mad;
    if (Math.abs(modifiedZ) > ANOMALY_Z_THRESHOLD) {
      anomalies.push({
        date: o.date,
        ndvi: o.ndvi,
        direction: deviation < 0 ? 'below_typical' : 'above_typical',
        modifiedZ: round2(modifiedZ),
      });
    }
  }
  anomalies.sort((a, b) => a.date.localeCompare(b.date));
  return {
    status: 'ok',
    method: 'median_mad_modified_z',
    observations: obs.length,
    median: Math.round(med * 1000) / 1000,
    mad: Math.round(mad * 1000) / 1000,
    anomalies,
  };
}

export interface WeatherDeviation {
  variable: 'tempMax' | 'precip';
  recentMean: number;
  baselineMean: number;
  baselineStdDev: number;
  /** (recentMean − baselineMean) / baselineStdDev, pooled daily baseline. */
  zScore: number;
  flagged: boolean;
  recentDays: number;
  baselineDays: number;
}

export const WEATHER_DEVIATION_Z_THRESHOLD = 1.5;

/**
 * Compares a recent window's mean against a climatology baseline (same
 * calendar window in previous years, NASA POWER daily values pooled).
 * Returns null when either side has too little real data.
 */
export function weatherDeviation(
  variable: WeatherDeviation['variable'],
  recent: number[],
  baseline: number[],
): WeatherDeviation | null {
  const cleanRecent = recent.filter(Number.isFinite);
  const cleanBaseline = baseline.filter(Number.isFinite);
  if (cleanRecent.length < 7 || cleanBaseline.length < 21) return null;
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const recentMean = mean(cleanRecent);
  const baselineMean = mean(cleanBaseline);
  const baselineStdDev = Math.sqrt(
    cleanBaseline.reduce((s, x) => s + (x - baselineMean) ** 2, 0) / cleanBaseline.length,
  );
  if (baselineStdDev === 0) return null;
  const zScore = (recentMean - baselineMean) / baselineStdDev;
  return {
    variable,
    recentMean: round2(recentMean),
    baselineMean: round2(baselineMean),
    baselineStdDev: round2(baselineStdDev),
    zScore: round2(zScore),
    flagged: Math.abs(zScore) >= WEATHER_DEVIATION_Z_THRESHOLD,
    recentDays: cleanRecent.length,
    baselineDays: cleanBaseline.length,
  };
}

/* ------------------------------------------------------------------ */
/* 3. Clustering — k-means over farm features (deterministic)          */
/* ------------------------------------------------------------------ */

export interface FarmFeatures {
  district: string;
  /** Primary crop name as recorded on the farm. */
  crop: string;
  /** Highest latest risk level rank: unknown 0, low 1, moderate 2, high 3. */
  riskRank: number;
  sizeInDecimal: number | null;
  cropCount: number;
}

export interface FarmSegment {
  cluster: number;
  farmCount: number;
  avgRiskRank: number;
  avgSizeInDecimal: number | null;
  avgCropCount: number;
  topDistricts: Array<{ district: string; count: number }>;
  topCrops: Array<{ crop: string; count: number }>;
  riskLevels: { unknown: number; low: number; moderate: number; high: number };
}

export type SegmentationResult =
  | {
      status: 'insufficient_farms';
      method: 'k_means';
      farmCount: number;
      minFarms: number;
      segments: [];
      byDistrict: Array<{ district: string; count: number }>;
      byCrop: Array<{ crop: string; count: number }>;
      byRiskLevel: { unknown: number; low: number; moderate: number; high: number };
    }
  | {
      status: 'ok';
      method: 'k_means';
      farmCount: number;
      k: number;
      features: string[];
      iterations: number;
      segments: FarmSegment[];
      byDistrict: Array<{ district: string; count: number }>;
      byCrop: Array<{ crop: string; count: number }>;
      byRiskLevel: { unknown: number; low: number; moderate: number; high: number };
    };

export const SEGMENT_MIN_FARMS = 8;

function countBy<T extends string>(values: T[]): Array<{ key: T; count: number }> {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

function riskLevelCounts(farms: FarmFeatures[]) {
  const counts = { unknown: 0, low: 0, moderate: 0, high: 0 };
  for (const farm of farms) {
    if (farm.riskRank >= 3) counts.high += 1;
    else if (farm.riskRank === 2) counts.moderate += 1;
    else if (farm.riskRank === 1) counts.low += 1;
    else counts.unknown += 1;
  }
  return counts;
}

/**
 * Genuine k-means (Lloyd's algorithm, deterministic farthest-point
 * initialisation — no RNG, same input always gives same segments) over
 * standardised numeric features: log farm size, crop count, risk rank.
 * District/crop/risk breakdowns are plain counts of the same farms.
 * No personal data: inputs are already-aggregated farm features.
 */
export function segmentFarms(farms: FarmFeatures[]): SegmentationResult {
  const byDistrict = countBy(farms.map((f) => f.district)).map(({ key, count }) => ({
    district: key,
    count,
  }));
  const byCrop = countBy(farms.map((f) => f.crop)).map(({ key, count }) => ({
    crop: key,
    count,
  }));
  const byRiskLevel = riskLevelCounts(farms);

  if (farms.length < SEGMENT_MIN_FARMS) {
    return {
      status: 'insufficient_farms',
      method: 'k_means',
      farmCount: farms.length,
      minFarms: SEGMENT_MIN_FARMS,
      segments: [],
      byDistrict,
      byCrop,
      byRiskLevel,
    };
  }

  const sizes = farms.map((f) => f.sizeInDecimal).filter((s): s is number => s !== null && s > 0);
  const medianSize = sizes.length > 0 ? median(sizes) : 100;
  const raw = farms.map((f) => [
    Math.log10(Math.max(1, f.sizeInDecimal ?? medianSize)),
    f.cropCount,
    f.riskRank,
  ]);
  const dims = 3;
  const means = Array.from({ length: dims }, (_, d) =>
    raw.reduce((s, row) => s + row[d], 0) / raw.length,
  );
  const stds = Array.from({ length: dims }, (_, d) => {
    const variance = raw.reduce((s, row) => s + (row[d] - means[d]) ** 2, 0) / raw.length;
    const std = Math.sqrt(variance);
    return std === 0 ? 1 : std;
  });
  const points = raw.map((row) => row.map((value, d) => (value - means[d]) / stds[d]));

  const k = Math.min(4, Math.max(2, Math.round(Math.sqrt(farms.length / 2))));
  const dist2 = (a: number[], b: number[]) =>
    a.reduce((s, value, d) => s + (value - b[d]) ** 2, 0);

  // Deterministic farthest-point initialisation.
  const centroids: number[][] = [points[0]];
  while (centroids.length < k) {
    let bestIndex = 0;
    let bestDistance = -1;
    points.forEach((point, index) => {
      const nearest = Math.min(...centroids.map((c) => dist2(point, c)));
      if (nearest > bestDistance) {
        bestDistance = nearest;
        bestIndex = index;
      }
    });
    centroids.push(points[bestIndex]);
  }

  let assignments = new Array<number>(points.length).fill(0);
  let iterations = 0;
  for (let iter = 0; iter < 100; iter += 1) {
    iterations = iter + 1;
    const next = points.map((point) => {
      let best = 0;
      let bestDistance = Infinity;
      centroids.forEach((centroid, index) => {
        const distance = dist2(point, centroid);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = index;
        }
      });
      return best;
    });
    const changed = next.some((value, index) => value !== assignments[index]);
    assignments = next;
    for (let c = 0; c < k; c += 1) {
      const members = points.filter((_, index) => assignments[index] === c);
      if (members.length === 0) continue;
      centroids[c] = Array.from({ length: dims }, (_, d) =>
        members.reduce((s, row) => s + row[d], 0) / members.length,
      );
    }
    if (!changed && iter > 0) break;
  }

  const segments: FarmSegment[] = [];
  for (let c = 0; c < k; c += 1) {
    const members = farms.filter((_, index) => assignments[index] === c);
    if (members.length === 0) continue;
    const memberSizes = members
      .map((f) => f.sizeInDecimal)
      .filter((s): s is number => s !== null);
    segments.push({
      cluster: c,
      farmCount: members.length,
      avgRiskRank: round2(members.reduce((s, f) => s + f.riskRank, 0) / members.length),
      avgSizeInDecimal:
        memberSizes.length > 0
          ? round2(memberSizes.reduce((s, v) => s + v, 0) / memberSizes.length)
          : null,
      avgCropCount: round2(members.reduce((s, f) => s + f.cropCount, 0) / members.length),
      topDistricts: countBy(members.map((f) => f.district))
        .slice(0, 3)
        .map(({ key, count }) => ({ district: key, count })),
      topCrops: countBy(members.map((f) => f.crop))
        .slice(0, 3)
        .map(({ key, count }) => ({ crop: key, count })),
      riskLevels: riskLevelCounts(members),
    });
  }
  segments.sort((a, b) => b.farmCount - a.farmCount);

  return {
    status: 'ok',
    method: 'k_means',
    farmCount: farms.length,
    k,
    features: ['log10(sizeInDecimal)', 'cropCount', 'riskRank'],
    iterations,
    segments,
    byDistrict,
    byCrop,
    byRiskLevel,
  };
}
