import type {
  AssessedRiskLevel,
  CropStage,
  IBacktestAlert,
  IRiskDataSource,
  RiskLevel,
  RiskType,
} from '@agromind/shared';
import type { DailyWeather, WeatherDataset } from '../services/nasaPower.js';
import {
  cropMatches,
  getRiskRuleset,
  stageMatches,
  type RiskRule,
  type RiskRuleLevel,
  type RiskRuleset,
} from './rules.js';

export const RISK_TYPES: RiskType[] = ['heat', 'heavy_rain', 'drought', 'cold_wave'];

const LEVEL_RANK: Record<AssessedRiskLevel, number> = { low: 0, moderate: 1, high: 2 };
const LOW_SCORE = 15;

export interface RiskAssessment {
  riskType: RiskType;
  level: RiskLevel;
  score: number | null;
  explanation: string;
  inputs: Record<string, unknown>;
  ruleVersion: string;
  ruleId?: string;
  confidence: RiskLevel;
  dataSources: IRiskDataSource[];
}

export interface EngineFarm {
  crop: string;
  stage: CropStage | null;
}

export interface BacktestAssessment {
  alerts: IBacktestAlert[];
  daysEvaluated: number;
  daysMissing: number;
  ruleVersion: string;
}

interface MetricWindow {
  value: number;
  windowStart: string;
  windowEnd: string;
}

interface LevelMatch {
  level: AssessedRiskLevel;
  score: number;
  threshold: number;
}

function compare(value: number, operator: RiskRuleLevel['operator'], threshold: number): boolean {
  switch (operator) {
    case '>=':
      return value >= threshold;
    case '<=':
      return value <= threshold;
    case '>':
      return value > threshold;
    case '<':
      return value < threshold;
  }
}

function describeWindow(days: DailyWeather[], index: number, windowDays: number): MetricWindow | null {
  const startIndex = index - windowDays + 1;
  if (startIndex < 0) return null;

  const window = days.slice(startIndex, index + 1);
  if (window.some((day) => !day.complete)) return null;

  return { value: 0, windowStart: window[0].date, windowEnd: window[window.length - 1].date };
}

function computeMetric(rule: RiskRule, days: DailyWeather[], index: number): MetricWindow | null {
  if (rule.metric === 'dryDays') {
    let dryDays = 0;
    for (let cursor = index; cursor >= 0; cursor -= 1) {
      const rain = days[cursor].precipitation;
      if (rain === null) break;
      if (rain >= 1) break;
      dryDays += 1;
    }
    const current = days[index];
    if (current.precipitation === null) return null;
    return { value: dryDays, windowStart: current.date, windowEnd: current.date };
  }

  const base = describeWindow(days, index, rule.windowDays);
  if (!base) return null;

  const window = days.slice(index - rule.windowDays + 1, index + 1);

  if (rule.metric === 'tmax') {
    const values = window.map((day) => day.tmax);
    if (values.some((value) => value === null)) return null;
    return { ...base, value: Math.max(...(values as number[])) };
  }

  if (rule.metric === 'tmin') {
    const values = window.map((day) => day.tmin);
    if (values.some((value) => value === null)) return null;
    return { ...base, value: Math.min(...(values as number[])) };
  }

  const values = window.map((day) => day.precipitation);
  if (values.some((value) => value === null)) return null;
  return { ...base, value: Math.max(...(values as number[])) };
}

function matchLevel(rule: RiskRule, value: number): LevelMatch | null {
  let best: LevelMatch | null = null;
  for (const level of rule.levels) {
    if (!compare(value, level.operator, level.threshold)) continue;
    if (!best || LEVEL_RANK[level.level] > LEVEL_RANK[best.level]) {
      best = { level: level.level, score: level.score, threshold: level.threshold };
    }
  }
  return best;
}

function nearestThreshold(rule: RiskRule): number {
  const ascending = [...rule.levels].sort((a, b) => a.threshold - b.threshold);
  const comparator = ascending[0].operator;
  if (comparator === '<=' || comparator === '<') {
    return ascending[ascending.length - 1].threshold;
  }
  return ascending[0].threshold;
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBanglaNumber(value: number): string {
  return String(value).replace(/\d/g, (digit) => BN_DIGITS[Number(digit)]);
}

function formatValue(value: number, metric: RiskRule['metric']): string {
  if (metric === 'dryDays') return toBanglaNumber(Math.round(value));
  return toBanglaNumber(Math.round(value * 10) / 10);
}

function fillTemplate(
  template: string,
  values: { value: number; threshold: number; metric: RiskRule['metric'] },
): string {
  return template
    .replaceAll('{{value}}', formatValue(values.value, values.metric))
    .replaceAll('{{threshold}}', formatValue(values.threshold, values.metric));
}

function confidenceRecency(lastValidDate: string | null): number {
  if (!lastValidDate) return 0;
  const ageDays = Math.max(0, Math.floor((Date.now() - Date.parse(`${lastValidDate}T00:00:00Z`)) / 86_400_000));
  if (ageDays <= 1) return 1;
  if (ageDays <= 2) return 0.9;
  if (ageDays <= 3) return 0.8;
  if (ageDays <= 7) return 0.6;
  if (ageDays <= 14) return 0.4;
  return 0.2;
}

export function calculateConfidence(
  completeness: number,
  lastValidDate: string | null,
  cacheStatus: WeatherDataset['cacheStatus'],
): RiskLevel {
  const spatial = 0.6;
  const stalePenalty = cacheStatus === 'stale' ? 0.1 : 0;
  const score =
    100 *
    Math.max(
      0,
      Math.min(1, 0.5 * completeness + 0.3 * confidenceRecency(lastValidDate) + 0.2 * spatial - stalePenalty),
    );

  if (cacheStatus === 'stale') return score >= 55 ? 'moderate' : 'low';
  if (score >= 80) return 'high';
  if (score >= 55) return 'moderate';
  return 'low';
}

function trailingRainfall(days: DailyWeather[], index: number, windowDays: number): number | null {
  const startIndex = index - windowDays + 1;
  if (startIndex < 0) return null;
  const window = days.slice(startIndex, index + 1);
  if (window.some((day) => day.precipitation === null)) return null;
  return window.reduce((sum, day) => sum + (day.precipitation ?? 0), 0);
}

function unknownAssessment(options: {
  riskType: RiskType;
  reason: string;
  rule: RiskRule | undefined;
  ruleVersion: string;
  days: DailyWeather[];
  index: number;
  stage: CropStage | null;
  weather: WeatherDataset;
  confidence: RiskLevel;
}): RiskAssessment {
  const { riskType, reason, rule, ruleVersion, days, index, stage, weather, confidence } = options;
  const today = days[index];
  const weatherSource: IRiskDataSource = {
    name: 'NASA POWER',
    url: weather.sourceUrl,
    type: 'weather',
    retrievedAt: weather.retrievedAt,
    locationKey: weather.locationKey,
  };
  const ruleSources: IRiskDataSource[] =
    rule?.sources.map((source) => ({
      name: source.name,
      url: source.url,
      type: 'rule' as const,
      retrievedAt: source.retrievedAt,
    })) ?? [];

  return {
    riskType,
    level: 'unknown',
    score: null,
    explanation: `এই ঝুঁকির মাত্রা নির্ধারণ করা যায়নি: ${reason}`,
    inputs: {
      status: 'unknown',
      reason,
      dataThrough: today?.date ?? null,
      stage,
      windowStart: null,
      windowEnd: null,
      observedValue: null,
      threshold: null,
      unit: rule?.unit ?? null,
      tmax: today?.tmax ?? null,
      tmin: today?.tmin ?? null,
      precipitation: today?.precipitation ?? null,
      rainfall7dMm: trailingRainfall(days, index, 7),
      consecutiveDryDays: null,
      dataCompletenessPct: Math.round(weather.completeness * 1000) / 10,
    },
    ruleVersion,
    ruleId: rule?.id,
    confidence,
    dataSources: [weatherSource, ...ruleSources],
  };
}

function assessRisk(options: {
  riskType: RiskType;
  weather: WeatherDataset;
  index: number;
  farm: EngineFarm;
  ruleset: RiskRuleset;
}): RiskAssessment {
  const { riskType, weather, index, farm, ruleset } = options;
  const days = weather.days;
  const today = days[index];
  const confidence = calculateConfidence(weather.completeness, weather.lastValidDate, weather.cacheStatus);
  const rule = ruleset.rules.find((item) => item.riskType === riskType);

  if (!rule) {
    return unknownAssessment({
      riskType,
      reason: 'এই ঝুঁকির জন্য কোনো নিয়ম নেই।',
      rule,
      ruleVersion: ruleset.version,
      days,
      index,
      stage: farm.stage,
      weather,
      confidence,
    });
  }

  if (rule.cropScope !== 'any' && !cropMatches(farm.crop)) {
    return unknownAssessment({
      riskType,
      // Plain, specific reason (fix 2026-12-13): heat in particular
      // looked "missing" behind a generic message. The only verified
      // heat rule is rice at flowering (33.7°C), so say exactly that.
      reason:
        riskType === 'heat'
          ? 'তাপদাহের যাচাইকৃত নিয়ম শুধু ধানের ফুল আসার ধাপের জন্য (সীমা ৩৩.৭°C)। এই ফসলের জন্য সেই নিয়ম প্রযোজ্য নয়, তাই মাত্রা নির্ধারণ করা হয়নি।'
          : 'এই ফসলের জন্য যাচাইকৃত নিয়ম নেই।',
      rule,
      ruleVersion: ruleset.version,
      days,
      index,
      stage: farm.stage,
      weather,
      confidence,
    });
  }

  if (!rule.verified) {
    return unknownAssessment({
      riskType,
      reason: 'নিয়মটি এখনো যাচাই করা হয়নি।',
      rule,
      ruleVersion: ruleset.version,
      days,
      index,
      stage: farm.stage,
      weather,
      confidence,
    });
  }

  if (!stageMatches(rule, farm.stage)) {
    return unknownAssessment({
      riskType,
      reason:
        riskType === 'heat'
          ? 'তাপদাহের যাচাইকৃত নিয়ম শুধু ধানের ফুল আসার ধাপের জন্য (সীমা ৩৩.৭°C)। ফসল এখন সেই ধাপে নেই, তাই মাত্রা নির্ধারণ করা হয়নি।'
          : 'ফসলের এই ধাপের জন্য যাচাইকৃত নিয়ম নেই।',
      rule,
      ruleVersion: ruleset.version,
      days,
      index,
      stage: farm.stage,
      weather,
      confidence,
    });
  }

  const metric = computeMetric(rule, days, index);
  if (!metric) {
    return unknownAssessment({
      riskType,
      reason: 'প্রয়োজনীয় আবহাওয়া তথ্য অসম্পূর্ণ।',
      rule,
      ruleVersion: ruleset.version,
      days,
      index,
      stage: farm.stage,
      weather,
      confidence,
    });
  }

  const matched = matchLevel(rule, metric.value);
  const level: AssessedRiskLevel = matched?.level ?? 'low';
  const threshold = matched?.threshold ?? nearestThreshold(rule);
  const score = matched?.score ?? LOW_SCORE;
  const template = rule.explanation[level] ?? rule.explanation.low ?? '';
  const explanation = fillTemplate(template, { value: metric.value, threshold, metric: rule.metric });
  const rainfall7dMm = trailingRainfall(days, index, 7);

  return {
    riskType,
    level,
    score,
    explanation,
    inputs: {
      status: 'assessed',
      dataThrough: today.date,
      stage: farm.stage,
      windowStart: metric.windowStart,
      windowEnd: metric.windowEnd,
      observedValue: Math.round(metric.value * 10) / 10,
      threshold,
      unit: rule.unit,
      tmax: today.tmax,
      tmin: today.tmin,
      precipitation: today.precipitation,
      rainfall7dMm: rainfall7dMm === null ? null : Math.round(rainfall7dMm * 10) / 10,
      consecutiveDryDays:
        rule.metric === 'dryDays'
          ? metric.value
          : countDryDays(days, index),
      dataCompletenessPct: Math.round(weather.completeness * 1000) / 10,
    },
    ruleVersion: ruleset.version,
    ruleId: rule.id,
    confidence,
    dataSources: [
      {
        name: 'NASA POWER',
        url: weather.sourceUrl,
        type: 'weather',
        retrievedAt: weather.retrievedAt,
        locationKey: weather.locationKey,
      },
      ...rule.sources.map((source) => ({
        name: source.name,
        url: source.url,
        type: 'rule' as const,
        retrievedAt: source.retrievedAt,
      })),
    ],
  };
}

function countDryDays(days: DailyWeather[], index: number): number | null {
  if (days[index]?.precipitation === null) return null;
  let count = 0;
  for (let cursor = index; cursor >= 0; cursor -= 1) {
    const rain = days[cursor].precipitation;
    if (rain === null || rain >= 1) break;
    count += 1;
  }
  return count;
}

export function evaluateRisksAt(
  weather: WeatherDataset,
  farm: EngineFarm,
  index: number,
  ruleset: RiskRuleset = getRiskRuleset(),
): RiskAssessment[] {
  return RISK_TYPES.map((riskType) => assessRisk({ riskType, weather, index, farm, ruleset }));
}

export function evaluateLatestRisks(
  weather: WeatherDataset,
  farm: EngineFarm,
  ruleset: RiskRuleset = getRiskRuleset(),
): RiskAssessment[] {
  let index = -1;
  for (let cursor = weather.days.length - 1; cursor >= 0; cursor -= 1) {
    if (weather.days[cursor].complete) {
      index = cursor;
      break;
    }
  }

  if (index < 0) {
    throw new Error('No complete weather days are available for risk evaluation');
  }

  return evaluateRisksAt(weather, farm, index, ruleset);
}

export function runBacktest(options: {
  weather: WeatherDataset;
  farm: EngineFarm;
  startDate: string;
  endDate: string;
  ruleset?: RiskRuleset;
}): BacktestAssessment {
  const { weather, farm, startDate, endDate } = options;
  const ruleset = options.ruleset ?? getRiskRuleset();
  const alerts: IBacktestAlert[] = [];
  let daysEvaluated = 0;
  let daysMissing = 0;

  weather.days.forEach((day, index) => {
    if (day.date < startDate || day.date > endDate) return;
    if (!day.complete) {
      daysMissing += 1;
      return;
    }

    daysEvaluated += 1;
    const assessments = evaluateRisksAt(weather, farm, index, ruleset);
    for (const assessment of assessments) {
      if (assessment.level === 'low' || assessment.level === 'unknown') continue;
      alerts.push({
        date: day.date,
        riskType: assessment.riskType,
        level: assessment.level,
        ruleId: assessment.ruleId ?? 'unknown',
      });
    }
  });

  return { alerts, daysEvaluated, daysMissing, ruleVersion: ruleset.version };
}
