import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  calculateConfidence,
  evaluateLatestRisks,
  evaluateRisksAt,
  runBacktest,
  toBanglaNumber,
} from '../src/risk/engine.js';
import { getRiskRuleset } from '../src/risk/rules.js';
import type { DailyWeather, WeatherDataset } from '../src/services/nasaPower.js';

interface Fixture {
  location: { latitude: number; longitude: number; name: string };
  requestedStart: string;
  requestedEnd: string;
  source: 'NASA POWER';
  sourceUrls: string[];
  retrievedAt: string;
  days: DailyWeather[];
  completeness: number;
  missingDays: string[];
  firstValidDate: string;
  lastValidDate: string;
}

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/nasa-dhaka-2024.json', import.meta.url), 'utf8'),
) as Fixture;

const weather: WeatherDataset = {
  locationKey: `${fixture.location.latitude},${fixture.location.longitude}`,
  latitude: fixture.location.latitude,
  longitude: fixture.location.longitude,
  requestedStart: fixture.requestedStart,
  requestedEnd: fixture.requestedEnd,
  days: fixture.days,
  missingDays: fixture.missingDays,
  firstValidDate: fixture.firstValidDate,
  lastValidDate: fixture.lastValidDate,
  completeness: fixture.completeness,
  source: 'NASA POWER',
  sourceUrl: fixture.sourceUrls[0],
  retrievedAt: new Date(fixture.retrievedAt),
  cacheStatus: 'fresh',
};

function at(date: string, crop = 'rice', stage: 'sowing' | 'vegetative' | 'flowering' | 'ripening' | 'harvest' | null = 'flowering') {
  const index = weather.days.findIndex((day) => day.date === date);
  if (index < 0) throw new Error(`Fixture has no day ${date}`);
  return evaluateRisksAt(weather, { crop, stage }, index);
}

function risk(date: string, type: 'heat' | 'heavy_rain' | 'drought' | 'cold_wave') {
  const result = at(date).find((item) => item.riskType === type);
  if (!result) throw new Error(`No ${type} result`);
  return result;
}

describe('verified risk rules on real NASA POWER 2024 Dhaka data', () => {
  it('loads ruleset 1.0.0 with every rule verified and sourced', () => {
    const ruleset = getRiskRuleset();
    expect(ruleset.version).toBe('1.0.0');
    expect(ruleset.rules).toHaveLength(4);
    for (const rule of ruleset.rules) {
      expect(rule.verified).toBe(true);
      expect(rule.sources.length).toBeGreaterThan(0);
      expect(rule.sources.every((source) => source.url.startsWith('http'))).toBe(true);
    }
  });

  it('flags the 30 April 2024 heat at flowering as high', () => {
    const result = risk('2024-04-30', 'heat');
    expect(result.level).toBe('high');
    expect(result.score).toBe(85);
    expect(result.ruleId).toBe('rice-heat-flowering-33-7c');
    expect(result.inputs.observedValue).toBe(43.3);
    expect(result.inputs.threshold).toBe(33.7);
    expect(result.explanation).toContain('৪৩.৩');
  });

  it('flags the 28 May 2024 rainfall as high heavy rain', () => {
    const result = risk('2024-05-28', 'heavy_rain');
    expect(result.level).toBe('high');
    expect(result.score).toBe(85);
    expect(result.inputs.observedValue).toBe(130.7);
    expect(result.ruleId).toBe('rice-heavy-rain-bmd');
  });

  it('flags the 22 January 2024 cold wave as moderate using the three-day minimum', () => {
    const result = risk('2024-01-22', 'cold_wave');
    expect(result.level).toBe('moderate');
    expect(result.score).toBe(55);
    expect(result.inputs.observedValue).toBe(7.5);
    expect(result.ruleId).toBe('rice-cold-wave-bmd-3day');
  });

  it('flags the 19 January 2024 dry spell as moderate drought', () => {
    const result = risk('2024-01-19', 'drought');
    expect(result.level).toBe('moderate');
    expect(result.score).toBe(55);
    expect(result.inputs.observedValue).toBe(19);
    expect(result.ruleId).toBe('rice-dry-spell-wmo-15day');
  });

  it('returns unknown instead of forcing heat risk outside flowering', () => {
    const result = at('2024-04-30', 'rice', 'vegetative').find((item) => item.riskType === 'heat');
    expect(result?.level).toBe('unknown');
    expect(result?.score).toBeNull();
    expect(result?.inputs.reason).toContain('ধাপ');
  });

  it('returns unknown for a crop without verified rules', () => {
    const result = at('2024-04-30', 'wheat').find((item) => item.riskType === 'heat');
    expect(result?.level).toBe('unknown');
    expect(result?.score).toBeNull();
    expect(result?.explanation).toContain('ফসল');
  });

  it('returns a low categorical score below threshold', () => {
    const result = risk('2024-06-15', 'cold_wave');
    expect(result.level).toBe('low');
    expect(result.score).toBe(15);
  });

  it('back-tests every complete day and emits only moderate/high alerts', () => {
    const result = runBacktest({
      weather,
      farm: { crop: 'rice', stage: 'flowering' },
      startDate: '2024-01-01',
      endDate: '2024-12-31',
    });

    expect(result.daysEvaluated).toBe(366);
    expect(result.daysMissing).toBe(0);
    expect(result.alerts.length).toBeGreaterThan(0);
    expect(result.alerts.every((alert) => alert.level === 'moderate' || alert.level === 'high')).toBe(true);
    expect(result.alerts.some((alert) => alert.date === '2024-04-30' && alert.riskType === 'heat')).toBe(true);
    expect(result.alerts.some((alert) => alert.date === '2024-01-22' && alert.riskType === 'cold_wave')).toBe(true);
    expect(result.alerts.some((alert) => alert.date === '2024-05-28' && alert.riskType === 'heavy_rain')).toBe(true);
  });

  it('evaluates latest risk at the last complete NASA day', () => {
    const results = evaluateLatestRisks(weather, { crop: 'rice', stage: 'flowering' });
    expect(results).toHaveLength(4);
    expect(results.every((item) => item.inputs.dataThrough === '2024-12-31')).toBe(true);
  });
});

describe('confidence and locale helpers', () => {
  it('never reports high confidence for a stale cache', () => {
    const today = new Date().toISOString().slice(0, 10);
    expect(calculateConfidence(1, today, 'fresh')).toBe('high');
    expect(calculateConfidence(1, today, 'stale')).toBe('moderate');
    expect(calculateConfidence(0.2, '2020-01-01', 'fresh')).toBe('low');
  });

  it('renders Bangla digits', () => {
    expect(toBanglaNumber(33.7)).toBe('৩৩.৭');
    expect(toBanglaNumber(15)).toBe('১৫');
  });
});
