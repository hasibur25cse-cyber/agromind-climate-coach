import type {
  IBacktestAlert,
  IRiskDataSource,
  IRotationCropStress,
  IRotationEvaluation,
  IRotationEvidenceCard,
  IRotationPlan,
  IRotationScenarioInput,
  IRotationScenarioResult,
  IRotationScorecard,
  IRotationSequenceItem,
  IRotationStressYear,
  IRotationWaterBudget,
  ReliabilityLabel,
  RiskType,
  RotationOutcome,
} from '@agromind/shared';
import { KnowledgeChunk } from '../models/KnowledgeChunk.js';
import { addDays, daysBetween, type WeatherDataset } from '../services/nasaPower.js';
import {
  buildMonthlyClimatology,
  detectGapPeriods,
  detectStressMonths,
  type FieldMemory,
  type MonthlyClimate,
} from '../services/fieldMemory.js';
import { RISK_TYPES, runBacktest, type EngineFarm } from './engine.js';
import { getRiskRuleset, type RiskRuleset } from './rules.js';

export const KC_STAGE_PROPORTIONS = {
  initial: 0.25,
  development: 0.25,
  mid: 0.3,
  late: 0.2,
};

export const WARMUP_DAYS = 30;
export const REPRESENTATIVE_ALERTS_PER_YEAR = 5;
export const REFERENCE_YEAR = 2020;

export const LOCAL_VERIFICATION_RISK =
  'This source is general or regional research. It was not verified for your specific field, soil, variety or current season. Check with your local agriculture officer before acting.';
export const LOCAL_VERIFICATION_RISK_BN =
  'এই সূত্রটি সাধারণ বা আঞ্চলিক গবেষণা। আপনার নির্দিষ্ট জমি, মাটি, জাত বা চলতি মৌসুমের জন্য এটি যাচাই করা হয়নি। ব্যবস্থা নেওয়ার আগে স্থানীয় কৃষি কর্মকর্তার সাথে যাচাই করুন।';

export const SCENARIO_LABEL_EN = 'Hypothetical scenario — not a forecast';
export const SCENARIO_LABEL_BN = 'কাল্পনিক দৃশ্যকল্প — পূর্বাভাস নয়';

export const SCENARIO_DATA_GAP = 'SCENARIO_SYNTHETIC_NOT_A_FORECAST';
export const SCENARIO_NDVI_DATA_GAP = 'SCENARIO_NDVI_NOT_ADJUSTED';

const PULSE_CROPS = new Set(['lentil', 'mungbean']);
const SOIL_FERTILITY_SOURCE = {
  name: 'Bangladesh Agronomy Journal (BAJ)',
  url: 'https://doi.org/10.3329/baj.v21i1.39367',
};

export class RotationError extends Error {
  public statusCode: number;
  public code: string;
  public details?: unknown;

  constructor(message: string, statusCode = 422, code = 'ROTATION_ERROR', details?: unknown) {
    super(message);
    this.name = 'RotationError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export interface WaterNeedCoefficients {
  cropKey: string;
  kcInitial: number;
  kcMid: number;
  kcEnd: number;
  sourceName: string;
  sourceUrl: string;
  retrievedAt: Date | string;
}

interface PopulatedChunk {
  metadata?: Record<string, unknown>;
  source?: {
    title?: string;
    publisher?: string;
    url?: string;
    retrievedAt?: Date | string;
  } | string;
}

const CROP_KEYWORDS: Array<{ key: string; words: string[] }> = [
  { key: 'rice', words: ['rice', 'paddy', 'boro', 'aman', 'aus', 'ধান'] },
  { key: 'wheat', words: ['wheat', 'গম'] },
  { key: 'lentil', words: ['lentil', 'masur', 'মসুর'] },
  { key: 'mungbean', words: ['mungbean', 'mung', 'moong', 'মুগ'] },
  { key: 'potato', words: ['potato', 'alu', 'আলু'] },
  { key: 'mustard', words: ['mustard', 'sarisha', 'সরিষা'] },
];

function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function inferCropKey(cropName: string): string | null {
  const normalized = cropName.trim().toLowerCase();
  if (!normalized) return null;
  for (const entry of CROP_KEYWORDS) {
    if (entry.words.some((word) => normalized.includes(word.toLowerCase()))) return entry.key;
  }
  return null;
}

export function resolveCropKey(item: IRotationSequenceItem): string | null {
  return item.cropKey?.trim() || inferCropKey(item.cropName);
}

export function monthRange(startMonth: number, endMonth: number): number[] {
  const months: number[] = [];
  let month = startMonth;
  for (let index = 0; index < 12; index += 1) {
    months.push(month);
    if (month === endMonth) break;
    month = month === 12 ? 1 : month + 1;
  }
  return months;
}

export function dayOfYearForMonth(month: number): number {
  const date = Date.UTC(REFERENCE_YEAR, month - 1, 15);
  const start = Date.UTC(REFERENCE_YEAR, 0, 0);
  return Math.floor((date - start) / 86_400_000);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Extraterrestrial radiation Ra (MJ m-2 day-1) from FAO-56 Chapter 3.
 */
export function extraterrestrialRadiationMJ(latitudeDegrees: number, dayOfYear: number): number {
  const phi = (latitudeDegrees * Math.PI) / 180;
  const dr = 1 + 0.033 * Math.cos((2 * Math.PI * dayOfYear) / 365);
  const delta = 0.409 * Math.sin((2 * Math.PI * dayOfYear) / 365 - 1.39);
  const x = Math.min(1, Math.max(-1, -Math.tan(phi) * Math.tan(delta)));
  const omega = Math.acos(x);
  const gsc = 0.082;
  return (
    ((24 * 60) / Math.PI) *
    gsc *
    dr *
    (omega * Math.sin(phi) * Math.sin(delta) +
      Math.cos(phi) * Math.cos(delta) * Math.sin(omega))
  );
}

/**
 * Hargreaves-Samani reference evapotranspiration (FAO-56, Hargreaves & Samani
 * 1985). Ra is converted from MJ m-2 day-1 to mm day-1 with 0.408.
 */
export function hargreavesEtoMm(raMj: number, tmaxC: number, tminC: number): number | null {
  if (![raMj, tmaxC, tminC].every((value) => Number.isFinite(value))) return null;
  const tmean = (tmaxC + tminC) / 2;
  const range = Math.max(0, tmaxC - tminC);
  return 0.0023 * (raMj * 0.408) * (tmean + 17.8) * Math.sqrt(range);
}

export function kcAtFraction(
  fraction: number,
  kcInitial: number,
  kcMid: number,
  kcEnd: number,
): number {
  const clamped = Math.min(0.999, Math.max(0, fraction));
  if (clamped < KC_STAGE_PROPORTIONS.initial) return kcInitial;
  if (clamped < KC_STAGE_PROPORTIONS.initial + KC_STAGE_PROPORTIONS.development) {
    const start = KC_STAGE_PROPORTIONS.initial;
    const span = KC_STAGE_PROPORTIONS.development;
    const progress = (clamped - start) / span;
    return kcInitial + progress * (kcMid - kcInitial);
  }
  if (clamped < 1 - KC_STAGE_PROPORTIONS.late) return kcMid;
  const start = 1 - KC_STAGE_PROPORTIONS.late;
  const progress = (clamped - start) / KC_STAGE_PROPORTIONS.late;
  return kcMid + progress * (kcEnd - kcMid);
}

export async function loadWaterNeeds(
  cropKeys: string[],
): Promise<Map<string, WaterNeedCoefficients>> {
  const result = new Map<string, WaterNeedCoefficients>();
  if (cropKeys.length === 0) return result;

  const chunks = await KnowledgeChunk.find({ topic: 'water-need', status: 'verified' })
    .populate('source')
    .lean();

  for (const raw of chunks as unknown as PopulatedChunk[]) {
    const metadata = raw.metadata;
    if (!metadata) continue;
    const cropKey = typeof metadata.cropKey === 'string' ? metadata.cropKey : null;
    if (!cropKey || !cropKeys.includes(cropKey)) continue;

    const kcInitial = Number(metadata.kcInitial);
    const kcMid = Number(metadata.kcMid);
    const kcEnd = Number(metadata.kcEnd);
    if (![kcInitial, kcMid, kcEnd].every((value) => Number.isFinite(value))) continue;

    const source = typeof raw.source === 'object' && raw.source !== null ? raw.source : null;
    result.set(cropKey, {
      cropKey,
      kcInitial,
      kcMid,
      kcEnd,
      sourceName:
        source?.title ??
        (typeof metadata.kcSource === 'string' ? metadata.kcSource : 'FAO-56 Table 12'),
      sourceUrl:
        source?.url ?? (typeof metadata.sourceUrl === 'string' ? metadata.sourceUrl : ''),
      retrievedAt: source?.retrievedAt ?? new Date(),
    });
  }

  return result;
}

export function buildWaterBudget(options: {
  item: IRotationSequenceItem;
  cropKey: string;
  coefficients: WaterNeedCoefficients;
  monthly: MonthlyClimate[];
  latitude: number;
}): IRotationWaterBudget {
  const { item, cropKey, coefficients, monthly, latitude } = options;
  const months = monthRange(item.startMonth, item.endMonth);
  const count = months.length;

  let etoMm = 0;
  let rainfallMm = 0;
  let waterNeedMm = 0;
  const missingMonths: number[] = [];
  const monthlyBreakdown: IRotationWaterBudget['monthlyBreakdown'] = [];

  months.forEach((month, index) => {
    const climate = monthly.find((entry) => entry.month === month);
    const hasRainfall = Boolean(climate && climate.yearsWithData > 0);
    const hasTemperature = Boolean(
      climate &&
        (climate.temperatureDays === undefined
          ? Number.isFinite(climate.meanTmaxC) && Number.isFinite(climate.meanTminC)
          : climate.temperatureDays > 0),
    );
    if (!climate || !hasRainfall || !hasTemperature) {
      missingMonths.push(month);
      return;
    }

    const raMj = extraterrestrialRadiationMJ(latitude, dayOfYearForMonth(month));
    const etoDaily = hargreavesEtoMm(raMj, climate.meanTmaxC, climate.meanTminC) ?? 0;
    const etoMonth = etoDaily * daysInMonth(REFERENCE_YEAR, month);
    const fraction = (index + 0.5) / count;
    const kc = kcAtFraction(fraction, coefficients.kcInitial, coefficients.kcMid, coefficients.kcEnd);
    const rain = climate.meanRainfallMm;

    etoMm += etoMonth;
    rainfallMm += rain;
    waterNeedMm += kc * etoMonth;

    monthlyBreakdown.push({
      month,
      kc: round(kc, 2),
      etoMm: round(etoMonth, 1),
      rainfallMm: round(rain, 1),
    });
  });

  if (missingMonths.length > 0) {
    throw new RotationError(
      'Monthly climate data is incomplete for one or more growing months',
      422,
      'MONTHLY_CLIMATOLOGY_MISSING',
      { cropKey, months: missingMonths },
    );
  }

  const gapMm = Math.max(0, waterNeedMm - rainfallMm);
  const coverageRatio = waterNeedMm > 0 ? Math.min(1, rainfallMm / waterNeedMm) : 0;

  return {
    cropKey,
    cropName: item.cropName,
    startMonth: item.startMonth,
    endMonth: item.endMonth,
    growingMonths: months,
    kcInitial: coefficients.kcInitial,
    kcMid: coefficients.kcMid,
    kcEnd: coefficients.kcEnd,
    rainfallMm: round(rainfallMm),
    etoMm: round(etoMm),
    waterNeedMm: round(waterNeedMm),
    gapMm: round(gapMm),
    coverageRatio: round(coverageRatio, 3),
    monthlyBreakdown,
    sourceName: coefficients.sourceName,
    sourceUrl: coefficients.sourceUrl,
  };
}

function monthStart(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

function monthEnd(year: number, month: number): string {
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function cropWindow(
  year: number,
  startMonth: number,
  endMonth: number,
): { start: string; end: string } {
  const endYear = endMonth < startMonth ? year + 1 : year;
  return { start: monthStart(year, startMonth), end: monthEnd(endYear, endMonth) };
}

function floweringWindow(start: string, end: string): { start: string; end: string } {
  const totalDays = daysBetween(start, end) + 1;
  const startOffset = Math.floor(totalDays * 0.5);
  const endOffset = Math.max(startOffset, Math.floor(totalDays * 0.7));
  return { start: addDays(start, startOffset), end: addDays(start, endOffset) };
}

function sliceWeather(dataset: WeatherDataset, start: string, end: string): WeatherDataset {
  const from = addDays(start, -WARMUP_DAYS);
  const days = dataset.days.filter((day) => day.date >= from && day.date <= end);
  const completeDays = days.filter((day) => day.complete);
  return {
    ...dataset,
    requestedStart: from,
    requestedEnd: end,
    days,
    missingDays: days.filter((day) => !day.complete).map((day) => day.date),
    firstValidDate: completeDays.length > 0 ? completeDays[0].date : null,
    lastValidDate: completeDays.length > 0 ? completeDays[completeDays.length - 1].date : null,
    completeness: days.length > 0 ? completeDays.length / days.length : 0,
  };
}

const LEVEL_RANK: Record<'moderate' | 'high', number> = { moderate: 1, high: 2 };

export function classifyOutcome(alerts: IBacktestAlert[]): RotationOutcome {
  if (alerts.some((alert) => alert.level === 'high')) return 'failed';
  if (alerts.some((alert) => alert.level === 'moderate')) return 'at_risk';
  return 'held';
}

function representativeAlerts(alerts: IBacktestAlert[]): IBacktestAlert[] {
  return [...alerts]
    .sort((a, b) => {
      const rankA = a.level === 'high' || a.level === 'moderate' ? LEVEL_RANK[a.level] : 0;
      const rankB = b.level === 'high' || b.level === 'moderate' ? LEVEL_RANK[b.level] : 0;
      if (rankA !== rankB) return rankB - rankA;
      return a.date.localeCompare(b.date);
    })
    .slice(0, REPRESENTATIVE_ALERTS_PER_YEAR);
}

export function evaluateCropStress(options: {
  item: IRotationSequenceItem;
  cropKey: string;
  fieldMemory: FieldMemory;
  ruleset: RiskRuleset;
}): IRotationCropStress {
  const { item, cropKey, fieldMemory, ruleset } = options;
  const dataset = fieldMemory.historyDataset;
  const startYear = Number(fieldMemory.historyStart.slice(0, 4));
  const endYear = Number(fieldMemory.historyEnd.slice(0, 4));
  const years: IRotationStressYear[] = [];

  for (let year = startYear; year <= endYear; year += 1) {
    const window = cropWindow(year, item.startMonth, item.endMonth);
    if (window.end > fieldMemory.historyEnd) {
      years.push({
        year,
        outcome: 'held',
        evaluated: false,
        alertCount: 0,
        alerts: [],
        reason: 'SEASON_NOT_COMPLETE',
      });
      continue;
    }

    const sliced = sliceWeather(dataset, window.start, window.end);
    const farm: EngineFarm = { crop: item.cropName, stage: null };
    const main = runBacktest({
      weather: sliced,
      farm,
      startDate: window.start,
      endDate: window.end,
      ruleset,
    });

    let alerts = [...main.alerts];
    let daysEvaluated = main.daysEvaluated;

    if (cropKey === 'rice') {
      const flowering = floweringWindow(window.start, window.end);
      const floweringSliced = sliceWeather(dataset, flowering.start, flowering.end);
      const heatRun = runBacktest({
        weather: floweringSliced,
        farm: { crop: item.cropName, stage: 'flowering' },
        startDate: flowering.start,
        endDate: flowering.end,
        ruleset,
      });
      alerts = [...alerts, ...heatRun.alerts.filter((alert) => alert.riskType === 'heat')];
      daysEvaluated += heatRun.daysEvaluated;
    }

    if (daysEvaluated === 0) {
      years.push({
        year,
        outcome: 'held',
        evaluated: false,
        alertCount: 0,
        alerts: [],
        reason: 'INSUFFICIENT_DATA',
      });
      continue;
    }

    years.push({
      year,
      outcome: classifyOutcome(alerts),
      evaluated: true,
      alertCount: alerts.length,
      alerts: representativeAlerts(alerts),
    });
  }

  const evaluatedYears = years.filter((year) => year.evaluated);
  const yearsHeld = evaluatedYears.filter((year) => year.outcome === 'held').length;
  const yearsAtRisk = evaluatedYears.filter((year) => year.outcome === 'at_risk').length;
  const yearsFailed = evaluatedYears.filter((year) => year.outcome === 'failed').length;

  return {
    cropKey,
    cropName: item.cropName,
    yearsEvaluated: evaluatedYears.length,
    yearsHeld,
    yearsAtRisk,
    yearsFailed,
    heldRatio: evaluatedYears.length > 0 ? round(yearsHeld / evaluatedYears.length, 3) : 0,
    years,
  };
}

function reliabilityLabel(score: number): ReliabilityLabel {
  if (score >= 0.8) return 'high';
  if (score >= 0.6) return 'medium';
  return 'low';
}

function sensitivityFor(options: {
  waterCoverage: number;
  cropStress: IRotationCropStress[];
  totalEvaluated: number;
}): IRotationEvaluation['sensitivityNote'] {
  const { waterCoverage, cropStress, totalEvaluated } = options;
  const alertTypes = new Set(
    cropStress.flatMap((crop) => crop.years.flatMap((year) => year.alerts.map((alert) => alert.riskType))),
  );

  if (waterCoverage < 0.6) {
    const coveragePercent = Math.round(waterCoverage * 100);
    return {
      code: 'water_gap',
      params: { coveragePercent },
      textEn: `Rainfall covers about ${coveragePercent}% of the modeled crop water need. Irrigation efficiency, soil water storage and actual field losses are not modeled, so the real gap may differ.`,
      textBn: `বৃষ্টি মডেল করা ফসলের পানির চাহিদার প্রায় ${coveragePercent}% পূরণ করে। সেচের দক্ষতা, মাটির পানি ধারণক্ষমতা ও বাস্তব ক্ষতি মডেল করা হয়নি, তাই প্রকৃত ঘাটতি ভিন্ন হতে পারে।`,
    };
  }

  const order: RiskType[] = ['heat', 'heavy_rain', 'drought', 'cold_wave'];
  const dominant = order.find((riskType) => alertTypes.has(riskType));

  if (dominant === 'heat') {
    return {
      code: 'heat_frequency',
      params: { cropYears: totalEvaluated },
      textEn:
        'The result is most sensitive to flowering-stage heat. The heat rule is applied only to rice and only to the middle 20% of the modeled season; exact flowering dates were not provided by the farmer.',
      textBn:
        'ফলাফল সবচেয়ে বেশি নির্ভর করে ফুল আসার সময়ের তাপের উপর। তাপের নিয়ম শুধু ধানে এবং মডেল করা মৌসুমের মধ্য ২০% সময়ে প্রয়োগ করা হয়েছে; ফুল আসার প্রকৃত তারিখ কৃষক দেননি।',
    };
  }

  if (dominant === 'heavy_rain') {
    return {
      code: 'heavy_rain_frequency',
      params: { cropYears: totalEvaluated },
      textEn:
        'The result is most sensitive to heavy-rain days. The rule uses daily rainfall classes and does not model field drainage or standing water.',
      textBn:
        'ফলাফল সবচেয়ে বেশি নির্ভর করে অতিবৃষ্টির দিনের উপর। নিয়মটি দৈনিক বৃষ্টির শ্রেণি ব্যবহার করে; জমির নিষ্কাশন বা জমে থাকা পানি মডেল করা হয়নি।',
    };
  }

  if (dominant === 'drought') {
    return {
      code: 'drought_frequency',
      params: { cropYears: totalEvaluated },
      textEn:
        'The result is most sensitive to dry spells. The drought rule uses a 15-day dry-day window and does not model soil water storage.',
      textBn:
        'ফলাফল সবচেয়ে বেশি নির্ভর করে খরার সময়ের উপর। খরার নিয়ম ১৫ দিনের শুকনো দিনের জানালা ব্যবহার করে; মাটির পানি ধারণক্ষমতা মডেল করা হয়নি।',
    };
  }

  if (dominant === 'cold_wave') {
    return {
      code: 'cold_wave_frequency',
      params: { cropYears: totalEvaluated },
      textEn:
        'The result is most sensitive to cold waves. The rule uses a 3-day minimum-temperature window and does not model canopy temperature.',
      textBn:
        'ফলাফল সবচেয়ে বেশি নির্ভর করে শৈত্যপ্রবাহের উপর। নিয়মটি ৩ দিনের সর্বনিম্ন তাপমাত্রার জানালা ব্যবহার করে; গাছের ক্যানোপি তাপমাত্রা মডেল করা হয়নি।',
    };
  }

  return {
    code: 'no_dominant',
    params: { cropYears: totalEvaluated },
    textEn:
      'No single stressor dominates. Results still depend on modeled season dates, monthly water budgets and unmodeled soil and irrigation factors.',
    textBn:
      'কোনো একটি চাপ প্রধান নয়। ফলাফল এখনো মডেল করা মৌসুমের তারিখ, মাসিক পানির হিসাব এবং মডেল না করা মাটি ও সেচের বিষয়ের উপর নির্ভর করে।',
  };
}

export function buildRotationScorecard(options: {
  plan: IRotationPlan;
  waterCoverage: number;
  yearsEvaluated: number;
  yearsHeld: number;
}): IRotationScorecard {
  const { plan, waterCoverage, yearsEvaluated, yearsHeld } = options;
  const sequence = plan.sequence ?? [];
  const cropKeys = sequence.map((item) => resolveCropKey(item)).filter(Boolean) as string[];
  const heldRatio = yearsEvaluated > 0 ? yearsHeld / yearsEvaluated : null;
  const waterPercent = Math.round(waterCoverage * 100);
  const cropsPerYear = sequence.length;
  const riceShare =
    cropKeys.length > 0
      ? cropKeys.filter((cropKey) => cropKey === 'rice').length / cropKeys.length
      : 0;
  const relativeCostLabor = cropsPerYear + riceShare;
  const hasPulse = cropKeys.some((cropKey) => PULSE_CROPS.has(cropKey));

  return {
    axes: [
      {
        id: 'water_resilience',
        status: waterCoverage > 0 || yearsEvaluated > 0 ? 'derived' : 'insufficient',
        value: waterCoverage,
        displayEn: `${waterPercent}% of the most water-stressed crop's modeled need is covered by rainfall.`,
        displayBn: `সবচেয়ে বেশি পানি-চাহিদাসম্পন্ন ফসলের মডেল করা চাহিদার ${waterPercent}% বৃষ্টিতে পূরণ হয়।`,
        detailEn:
          'Derived from the monthly NASA POWER water budget. Irrigation, soil water storage and field losses are not modeled.',
        detailBn:
          'NASA POWER মাসিক পানি বাজেট থেকে নির্ণয় করা। সেচ, মাটির পানি ধারণক্ষমতা ও জমির ক্ষতি মডেল করা হয়নি।',
        sourceName: 'NASA POWER',
        sourceUrl: 'https://power.larc.nasa.gov/',
      },
      {
        id: 'yield_stability',
        status: heldRatio === null ? 'insufficient' : 'derived',
        value: heldRatio,
        displayEn:
          heldRatio === null
            ? 'No complete crop-years could be evaluated.'
            : `${yearsHeld} of ${yearsEvaluated} crop-years held without a high-severity stress alert.`,
        displayBn:
          heldRatio === null
            ? 'কোনো সম্পূর্ণ ফসল-বছর মূল্যায়ন করা যায়নি।'
            : `${yearsEvaluated}টি ফসল-বছরের মধ্যে ${yearsHeld}টি উচ্চ-তীব্রতার চাপ সতর্কতা ছাড়া টিকে আছে।`,
        detailEn:
          'Derived from the historical stress replay. It is not a yield forecast and does not predict this season.',
        detailBn:
          'ঐতিহাসিক চাপ পুনরাবৃত্তি থেকে নির্ণয় করা। এটি ফলনের পূর্বাভাস নয় এবং চলতি মৌসুম অনুমান করে না।',
        sourceName: 'NASA POWER',
        sourceUrl: 'https://power.larc.nasa.gov/',
      },
      hasPulse
        ? {
            id: 'soil_fertility',
            status: 'source_backed',
            value: null,
            displayEn:
              'Includes a pulse crop; the BAJ study reports higher soil organic matter for the lentil-mungbean pattern.',
            displayBn:
              'ডাল জাতীয় ফসল রয়েছে; BAJ গবেষণায় মসুর-মুগ প্যাটার্নে মাটির জৈব পদার্থ বেশি পাওয়া গেছে।',
            detailEn:
              'This is a source-backed statement for the study pattern, not a field-specific soil test or a numeric score.',
            detailBn:
              'এটি গবেষণার প্যাটার্নের জন্য সূত্রভিত্তিক বিবৃতি; আপনার জমির মাটি পরীক্ষা বা সংখ্যাগত স্কোর নয়।',
            sourceName: SOIL_FERTILITY_SOURCE.name,
            sourceUrl: SOIL_FERTILITY_SOURCE.url,
          }
        : {
            id: 'soil_fertility',
            status: 'insufficient',
            value: null,
            displayEn: 'Insufficient data: no verified soil-fertility source applies to this crop sequence.',
            displayBn: 'তথ্য যথেষ্ট নয়: এই ফসলের ক্রমে প্রযোজ্য যাচাইকৃত মাটি-উর্বরতার সূত্র নেই।',
            detailEn:
              'No soil test was used for this evaluation and no verified source links this exact sequence to a soil-fertility outcome.',
            detailBn:
              'এই মূল্যায়নে কোনো মাটি পরীক্ষা ব্যবহার করা হয়নি এবং এই নির্দিষ্ট ক্রমের সাথে মাটি-উর্বরতার সম্পর্কযুক্ত যাচাইকৃত সূত্র নেই।',
          },
      {
        id: 'cost_labor',
        status: sequence.length > 0 ? 'assumption' : 'insufficient',
        value: sequence.length > 0 ? round(relativeCostLabor, 2) : null,
        displayEn:
          sequence.length > 0
            ? `Relative index ${round(relativeCostLabor, 2)} = ${cropsPerYear} crops/year + ${round(riceShare, 2)} rice share. This is not a money estimate.`
            : 'Insufficient data: the plan has no crops.',
        displayBn:
          sequence.length > 0
            ? `আপেক্ষিক সূচক ${round(relativeCostLabor, 2)} = বছরে ${cropsPerYear}টি ফসল + ধানের অনুপাত ${round(riceShare, 2)}। এটি টাকার হিসাব নয়।`
            : 'তথ্য যথেষ্ট নয়: পরিকল্পনায় কোনো ফসল নেই।',
        detailEn:
          'A documented assumption based only on crop count per year and rice share. It does not model wages, fuel, seed, fertilizer or machinery costs.',
        detailBn:
          'শুধু বছরে ফসলের সংখ্যা ও ধানের অনুপাতের উপর ভিত্তি করে একটি নথিভুক্ত অনুমান। শ্রমিক মজুরি, জ্বালানি, বীজ, সার বা যন্ত্রপাতির খরচ মডেল করা হয়নি।',
      },
    ],
  };
}

export function applyClimateScenario(
  fieldMemory: FieldMemory,
  scenario: IRotationScenarioInput,
): FieldMemory {
  if (scenario.rainfallChangePercent === 0 && scenario.temperatureChangeC === 0) {
    return fieldMemory;
  }

  const rainfallFactor = 1 + scenario.rainfallChangePercent / 100;
  const days = fieldMemory.historyDataset.days.map((day) => ({
    ...day,
    precipitation:
      day.precipitation === null
        ? null
        : round(Math.max(0, day.precipitation * rainfallFactor), 2),
    tmax: day.tmax === null ? null : round(day.tmax + scenario.temperatureChangeC, 2),
    tmin: day.tmin === null ? null : round(day.tmin + scenario.temperatureChangeC, 2),
  }));
  const { monthly, yearsWithData } = buildMonthlyClimatology(days);

  return {
    ...fieldMemory,
    yearsWithData,
    monthly,
    stressMonths: detectStressMonths(monthly),
    gapPeriods: detectGapPeriods(monthly),
    historyDataset: { ...fieldMemory.historyDataset, days },
    dataGaps: [
      ...new Set([
        ...fieldMemory.dataGaps,
        SCENARIO_DATA_GAP,
        'SCENARIO_NDVI_NOT_ADJUSTED',
      ]),
    ],
  };
}

export async function evaluateRotationScenario(options: {
  plan: IRotationPlan;
  fieldMemory: FieldMemory;
  scenario: IRotationScenarioInput;
}): Promise<IRotationScenarioResult> {
  const { plan, fieldMemory, scenario } = options;
  const hypotheticalMemory = applyClimateScenario(fieldMemory, scenario);
  const evaluation = await evaluateRotation({ plan, fieldMemory: hypotheticalMemory });
  const isBaseline =
    scenario.rainfallChangePercent === 0 && scenario.temperatureChangeC === 0;

  const resultEvaluation = isBaseline
    ? evaluation
    : {
        ...evaluation,
        dataGaps: [...new Set([...evaluation.dataGaps, SCENARIO_DATA_GAP, SCENARIO_NDVI_DATA_GAP])],
        evidenceCards: [
          ...evaluation.evidenceCards,
          {
            id: 'scenario',
            label: 'assumption' as const,
            title: 'Hypothetical climate scenario',
            detail: `Rainfall ${scenario.rainfallChangePercent >= 0 ? '+' : ''}${scenario.rainfallChangePercent}% and temperature ${scenario.temperatureChangeC >= 0 ? '+' : ''}${scenario.temperatureChangeC}°C were applied to the historical daily weather before replaying the same rules. NDVI was not adjusted. This result is not a forecast and is not saved.`,
            localVerificationRisk: `${LOCAL_VERIFICATION_RISK} ${LOCAL_VERIFICATION_RISK_BN}`,
          },
        ],
      };

  return {
    hypothetical: true,
    labelEn: SCENARIO_LABEL_EN,
    labelBn: SCENARIO_LABEL_BN,
    scenario,
    evaluation: resultEvaluation,
  };
}

function buildEvidenceCards(options: {
  plan: IRotationPlan;
  waterBudget: IRotationWaterBudget[];
  cropStress: IRotationCropStress[];
  fieldMemory: FieldMemory;
  reliability: ReliabilityLabel;
  reliabilityScore: number;
  confidence: ReliabilityLabel;
  confidenceReason: string;
  sensitivityNote: IRotationEvaluation['sensitivityNote'];
  totalEvaluated: number;
  totalHeld: number;
  waterCoverage: number;
}): IRotationEvidenceCard[] {
  const {
    plan,
    waterBudget,
    cropStress,
    fieldMemory,
    reliability,
    reliabilityScore,
    confidence,
    confidenceReason,
    sensitivityNote,
    totalEvaluated,
    totalHeld,
    waterCoverage,
  } = options;

  const cards: IRotationEvidenceCard[] = waterBudget.map((budget) => ({
    id: `kc-${budget.cropKey}`,
    label: 'research/extension source',
    title: `Kc values for ${budget.cropName}`,
    detail: `Initial ${budget.kcInitial}, mid-season ${budget.kcMid}, end-season ${budget.kcEnd}. Stage proportions (25% initial, 25% development, 30% mid-season, 20% late) are modeled.`,
    sourceName: budget.sourceName,
    sourceUrl: budget.sourceUrl,
  }));

  cards.push({
    id: 'water-budget',
    label: 'NASA-derived model',
    title: 'Monthly water budget',
    detail:
      'Rainfall is the NASA POWER monthly climatology. ETo is Hargreaves-Samani from NASA POWER Tmax/Tmin and latitude. Crop water need is Kc x ETo; gap = max(0, need - rainfall). Irrigation efficiency and soil water storage are not modeled.',
    sourceName: 'NASA POWER',
    sourceUrl: fieldMemory.historyDataset.sourceUrl,
    retrievedAt: fieldMemory.historyDataset.retrievedAt,
  });

  cards.push({
    id: 'stress-test',
    label: 'NASA-derived model',
    title: 'Historical stress test',
    detail: `Replays the verified risk rules over ${totalEvaluated} crop-years of NASA POWER daily history (${fieldMemory.historyStart} to ${fieldMemory.historyEnd}). Rice flowering heat uses the middle 20% of the modeled season; exact flowering dates were not farmer-provided.`,
    sourceName: 'NASA POWER',
    sourceUrl: fieldMemory.historyDataset.sourceUrl,
    retrievedAt: fieldMemory.historyDataset.retrievedAt,
  });

  cards.push({
    id: 'ndvi',
    label: 'NASA observation',
    title: 'MODIS NDVI',
    detail: fieldMemory.ndvi.available
      ? `${fieldMemory.ndvi.composites} MOD13Q1 composites from ${fieldMemory.ndvi.startDate} to ${fieldMemory.ndvi.endDate}. Mean NDVI ${fieldMemory.ndvi.meanNdvi}; linear trend ${fieldMemory.ndvi.trend} per year (the trend is a NASA-derived model).`
      : 'NDVI was unavailable for this location; the evaluation did not use it.',
    sourceName: fieldMemory.ndvi.sourceName,
    sourceUrl: fieldMemory.ndvi.sourceUrl,
    retrievedAt: fieldMemory.ndvi.retrievedAt,
  });

  cards.push({
    id: 'gap-periods',
    label: 'NASA-derived model',
    title: 'Low-rainfall months',
    detail:
      fieldMemory.gapPeriods.length > 0
        ? `Months with long-term mean rainfall below 50 mm: ${fieldMemory.gapPeriods
            .map((gap) => gap.months.join(', '))
            .join('; ')}.`
        : 'No months fell below the 50 mm long-term mean rainfall threshold.',
    sourceName: 'NASA POWER',
    sourceUrl: fieldMemory.historyDataset.sourceUrl,
    retrievedAt: fieldMemory.historyDataset.retrievedAt,
  });

  cards.push({
    id: 'reliability',
    label: 'NASA-derived model',
    title: 'Reliability and confidence',
    detail: `Reliability score ${(reliabilityScore * 100).toFixed(0)}% = 70% crop-year held ratio (${totalHeld}/${totalEvaluated}) + 30% worst-crop water coverage (${(waterCoverage * 100).toFixed(0)}%). Reliability: ${reliability}. Confidence: ${confidence} (${confidenceReason}).`,
  });

  cards.push({
    id: 'sensitivity',
    label: 'NASA-derived model',
    title: 'What could change this result',
    detail: sensitivityNote.textEn,
  });

  if (plan.origin === 'suggested') {
    cards.push({
      id: 'ranking',
      label: 'assumption',
      title: 'Why this rotation was suggested',
      detail:
        'Suggestion ranking uses crop count, modeled water demand, pulse share and irrigation dependence. These weights are documented assumptions, not verified agronomy.',
    });
  }

  return cards.map((card) => ({
    ...card,
    localVerificationRisk: `${LOCAL_VERIFICATION_RISK} ${LOCAL_VERIFICATION_RISK_BN}`,
  }));
}

export async function evaluateRotation(options: {
  plan: IRotationPlan;
  fieldMemory: FieldMemory;
}): Promise<IRotationEvaluation> {
  const { plan, fieldMemory } = options;
  const sequence = plan.sequence ?? [];
  if (sequence.length === 0) {
    throw new RotationError('A rotation plan needs at least one crop', 422, 'EMPTY_SEQUENCE');
  }

  const resolved = sequence.map((item) => ({ item, cropKey: resolveCropKey(item) }));
  const unresolved = resolved.filter((entry) => !entry.cropKey);
  if (unresolved.length > 0) {
    throw new RotationError(
      'One or more crops could not be resolved to a verified crop key',
      422,
      'CROP_KEY_UNRESOLVED',
      { cropNames: unresolved.map((entry) => entry.item.cropName) },
    );
  }

  const cropKeys = [...new Set(resolved.map((entry) => entry.cropKey as string))];
  const waterNeeds = await loadWaterNeeds(cropKeys);
  const missing = cropKeys.filter((key) => !waterNeeds.has(key));
  if (missing.length > 0) {
    throw new RotationError(
      'A verified water-need coefficient is not available for one or more crops',
      422,
      'WATER_NEED_NOT_VERIFIED',
      { cropKeys: missing },
    );
  }

  const waterBudget = resolved.map((entry) =>
    buildWaterBudget({
      item: entry.item,
      cropKey: entry.cropKey as string,
      coefficients: waterNeeds.get(entry.cropKey as string) as WaterNeedCoefficients,
      monthly: fieldMemory.monthly,
      latitude: fieldMemory.latitude,
    }),
  );

  const ruleset = getRiskRuleset();
  const cropStress = resolved.map((entry) =>
    evaluateCropStress({
      item: entry.item,
      cropKey: entry.cropKey as string,
      fieldMemory,
      ruleset,
    }),
  );

  const totalEvaluated = cropStress.reduce((sum, crop) => sum + crop.yearsEvaluated, 0);
  const totalHeld = cropStress.reduce((sum, crop) => sum + crop.yearsHeld, 0);
  const totalAtRisk = cropStress.reduce((sum, crop) => sum + crop.yearsAtRisk, 0);
  const totalFailed = cropStress.reduce((sum, crop) => sum + crop.yearsFailed, 0);
  const heldRatio = totalEvaluated > 0 ? totalHeld / totalEvaluated : 0;

  // A rotation is only as water-secure as its most water-stressed crop. Using
  // an aggregate rainfall/need ratio would let a monsoon crop hide a large
  // deficit in a dry-season crop (for example rice masking lentil).
  const waterCoverage =
    waterBudget.length > 0 ? Math.min(...waterBudget.map((budget) => budget.coverageRatio)) : 0;

  const reliabilityScore = 0.7 * heldRatio + 0.3 * waterCoverage;
  let reliability = reliabilityLabel(reliabilityScore);

  const dataGaps = new Set<string>([
    ...fieldMemory.dataGaps,
    'EXACT_FLOWERING_DATES_MODELED',
    'IRRIGATION_EFFICIENCY_NOT_MODELED',
    'SOIL_WATER_STORAGE_NOT_MODELED',
    'SOIL_SALINITY_NOT_ASSESSED',
    'DISTRICT_ROTATION_FIT_NOT_VERIFIED',
    'MACHINERY_CONSTRAINT_NOT_MODELED',
    'KC_STAGE_PROPORTIONS_MODELED',
  ]);
  if (totalEvaluated < 5) {
    reliability = 'low';
    dataGaps.add('INSUFFICIENT_HISTORY');
  }
  if (resolved.some((entry) => entry.cropKey === 'mustard')) {
    dataGaps.add('MUSTARD_WATER_NEED_NOT_VERIFIED');
  }

  const allBudgetsComplete = waterBudget.every((budget) => budget.waterNeedMm > 0);
  let confidence: ReliabilityLabel;
  let confidenceReason: string;
  if (totalEvaluated >= 40 && fieldMemory.ndvi.available && allBudgetsComplete) {
    confidence = 'high';
    confidenceReason = 'CONFIDENCE_HIGH';
  } else if (totalEvaluated >= 20) {
    confidence = 'medium';
    confidenceReason = 'CONFIDENCE_MODERATE';
  } else {
    confidence = 'low';
    confidenceReason = totalEvaluated < 5 ? 'INSUFFICIENT_HISTORY' : 'CONFIDENCE_LOW';
  }

  const gapPeriods: IRotationEvaluation['gapPeriods'] = [];
  for (const budget of waterBudget) {
    const months = monthRange(budget.startMonth, budget.endMonth);
    const intersection = [
      ...new Set(
        fieldMemory.gapPeriods
          .flatMap((gap) => gap.months)
          .filter((month) => months.includes(month)),
      ),
    ].sort((a, b) => a - b);
    if (intersection.length > 0) {
      gapPeriods.push({
        cropKey: budget.cropKey,
        cropName: budget.cropName,
        months: intersection,
        gapMm: budget.gapMm,
      });
    }
  }

  const sensitivityNote = sensitivityFor({ waterCoverage, cropStress, totalEvaluated });

  const evidenceCards = buildEvidenceCards({
    plan,
    waterBudget,
    cropStress,
    fieldMemory,
    reliability,
    reliabilityScore,
    confidence,
    confidenceReason,
    sensitivityNote,
    totalEvaluated,
    totalHeld,
    waterCoverage,
  });

  const dataSources: IRiskDataSource[] = [...fieldMemory.dataSources];
  const seenSources = new Set(dataSources.map((source) => source.url ?? source.name));

  for (const budget of waterBudget) {
    const key = budget.sourceUrl || budget.sourceName;
    if (key && !seenSources.has(key)) {
      seenSources.add(key);
      dataSources.push({
        name: budget.sourceName,
        retrievedAt: waterNeeds.get(budget.cropKey)?.retrievedAt ?? new Date(),
        url: budget.sourceUrl,
        type: 'rule',
      });
    }
  }

  for (const riskType of RISK_TYPES) {
    const rule = ruleset.rules.find((item) => item.riskType === riskType);
    for (const source of rule?.sources ?? []) {
      const key = source.url || source.name;
      if (seenSources.has(key)) continue;
      seenSources.add(key);
      dataSources.push({
        name: source.name,
        retrievedAt: source.retrievedAt,
        url: source.url,
        type: 'rule',
      });
    }
  }

  const scorecard = buildRotationScorecard({
    plan,
    waterCoverage,
    yearsEvaluated: totalEvaluated,
    yearsHeld: totalHeld,
  });

  return {
    farm: plan.farm,
    rotationPlan: plan.id ?? plan._id ?? '',
    evaluatedAt: new Date(),
    reliability,
    reliabilityScore: round(reliabilityScore, 3),
    confidence,
    confidenceReason,
    yearsEvaluated: totalEvaluated,
    yearsHeld: totalHeld,
    yearsAtRisk: totalAtRisk,
    yearsFailed: totalFailed,
    cropStress,
    waterBudget,
    waterCoverage: round(waterCoverage, 3),
    gapPeriods,
    ndvi: {
      available: fieldMemory.ndvi.available,
      composites: fieldMemory.ndvi.composites,
      meanNdvi: fieldMemory.ndvi.meanNdvi,
      trend: fieldMemory.ndvi.trend,
      startDate: fieldMemory.ndvi.startDate,
      endDate: fieldMemory.ndvi.endDate,
      observations: fieldMemory.ndvi.observations ?? [],
    },
    scorecard,
    evidenceCards,
    dataGaps: [...dataGaps],
    sensitivityNote,
    dataSources,
    ruleVersion: ruleset.version,
    retrospective: true,
  };
}
