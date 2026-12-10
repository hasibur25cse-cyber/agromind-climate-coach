import { describe, expect, it } from 'vitest';
import {
  buildCareSchedule,
  doseNutrientSummary,
  doseProductSummary,
  seasonKeyForDate,
  summarizeRisks,
} from '@/lib/assistant';
import type { FarmCropEntry, FertilizerDoseResponse, RiskSnapshot } from '@/api/types';
import bn from '@/i18n/bn.json';
import en from '@/i18n/en.json';

describe('seasonKeyForDate', () => {
  it('maps months to the same seasons as the archive rule', () => {
    expect(seasonKeyForDate(new Date(2026, 2, 15))).toBe('kharif1'); // March
    expect(seasonKeyForDate(new Date(2026, 5, 30))).toBe('kharif1'); // June
    expect(seasonKeyForDate(new Date(2026, 6, 1))).toBe('kharif2'); // July
    expect(seasonKeyForDate(new Date(2026, 9, 31))).toBe('kharif2'); // October
    expect(seasonKeyForDate(new Date(2026, 10, 1))).toBe('rabi'); // November
    expect(seasonKeyForDate(new Date(2026, 1, 1))).toBe('rabi'); // February
  });
});

describe('buildCareSchedule', () => {
  it('sorts upcoming tasks soonest first and skips crops without a next task', () => {
    const crops: FarmCropEntry[] = [
      { name: 'ধান', nextTask: { type: 'fertilizer', date: '2026-12-20' } },
      { name: 'টমেটো' },
      { name: 'বেগুন', nextTask: { type: 'irrigation', date: '2026-12-09' } },
    ];
    const schedule = buildCareSchedule(crops, new Date(2026, 11, 7));
    expect(schedule.map((item) => item.cropName)).toEqual(['বেগুন', 'ধান']);
    expect(schedule[0].daysUntil).toBe(2);
    expect(schedule[1].daysUntil).toBe(13);
  });
});

describe('direct fertilizer answers (Phase C)', () => {
  const dose: FertilizerDoseResponse = {
    available: true,
    cropKey: 'rice',
    soilLevel: 'optimum',
    nutrientTargets: {
      soilLevel: 'optimum',
      nutrients: { N: { min: 120, max: 140 }, P: { min: 20, max: 20 } },
    },
    productEquivalents: [
      {
        productId: 'urea',
        productName: 'Urea',
        productNameBn: 'ইউরিয়া',
        nutrient: 'N',
        fraction: 0.46,
        minKgPerHa: 261,
        maxKgPerHa: 304,
      },
    ],
    disclaimer: { en: '', bn: '' },
    ruleVersion: 'test',
  };

  it('states the dose numbers themselves instead of pointing at a tab', () => {
    expect(doseNutrientSummary(dose)).toBe('N 120–140, P 20');
    expect(doseProductSummary(dose, 'en')).toBe('Urea 261–304');
    expect(doseProductSummary(dose, 'bn')).toBe('ইউরিয়া 261–304');
  });

  it('returns null when no verified dose is available', () => {
    const unavailable: FertilizerDoseResponse = { available: false, disclaimer: { en: '', bn: '' }, ruleVersion: 'test' };
    expect(doseNutrientSummary(unavailable)).toBeNull();
    expect(doseProductSummary(unavailable, 'en')).toBeNull();
  });

  it('keeps the unavailable message a complete answer, not a tab redirect', () => {
    expect(en.assistant.fertilizerUnavailable).not.toContain('See the Fertilizer tab');
    expect(bn.assistant.fertilizerUnavailable).not.toContain('ট্যাবটি দেখুন');
    expect(en.assistant.fertilizerIntro).toContain('kg/ha');
  });
});

describe('summarizeRisks', () => {
  it('keeps only actionable risks, highest level first', () => {
    const snapshot: RiskSnapshot = {
      farmId: 'farm-1',
      computedAt: '2026-12-07T00:00:00.000Z',
      risks: [
        { riskType: 'drought', level: 'low', score: 0.1, explanation: 'ok', inputs: {}, ruleVersion: '1', confidence: 'low', dataSources: [] },
        { riskType: 'heat', level: 'moderate', score: 0.5, explanation: 'hot', inputs: {}, ruleVersion: '1', confidence: 'moderate', dataSources: [] },
        { riskType: 'heavy_rain', level: 'high', score: 0.9, explanation: 'rain', inputs: {}, ruleVersion: '1', confidence: 'high', dataSources: [] },
        { riskType: 'cold_wave', level: 'unknown', score: null, explanation: '', inputs: {}, ruleVersion: '1', confidence: 'unknown', dataSources: [] },
      ],
    };
    expect(summarizeRisks(snapshot).map((item) => item.riskType)).toEqual(['heavy_rain', 'heat']);
    expect(summarizeRisks(null)).toEqual([]);
  });
});
