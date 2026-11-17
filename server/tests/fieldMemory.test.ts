import { describe, expect, it } from 'vitest';
import {
  buildMonthlyClimatology,
  detectGapPeriods,
  detectStressMonths,
  type MonthlyClimate,
} from '../src/services/fieldMemory.js';
import type { DailyWeather } from '../src/services/nasaPower.js';

function day(date: string, values: Partial<DailyWeather> = {}): DailyWeather {
  return {
    date,
    tmax: 30,
    tmin: 20,
    precipitation: 5,
    humidity: 70,
    complete: true,
    ...values,
  };
}

function climate(month: number, overrides: Partial<MonthlyClimate> = {}): MonthlyClimate {
  return {
    month,
    yearsWithData: 3,
    meanRainfallMm: 100,
    meanTmaxC: 30,
    meanTminC: 20,
    meanDryDays: 2,
    meanHeavyRainDays: 0,
    meanColdDays: 0,
    meanHeatDays: 0,
    ...overrides,
  };
}

describe('field memory climatology', () => {
  it('averages rainfall per year with data and keeps all 12 months', () => {
    const days = [
      day('2020-01-01', { precipitation: 10 }),
      day('2020-01-02', { precipitation: 20 }),
      day('2021-01-01', { precipitation: 30 }),
      day('2021-01-02', { precipitation: 40 }),
      day('2020-07-01', { precipitation: 5 }),
    ];

    const { monthly, yearsWithData } = buildMonthlyClimatology(days);
    const january = monthly.find((item) => item.month === 1);
    const july = monthly.find((item) => item.month === 7);

    expect(monthly).toHaveLength(12);
    expect(yearsWithData).toBe(2);
    expect(january?.yearsWithData).toBe(2);
    expect(january?.meanRainfallMm).toBe(50);
    expect(july?.meanRainfallMm).toBe(5);
  });

  it('detects stress months from the verified rule thresholds', () => {
    const stress = detectStressMonths([
      climate(1, { meanColdDays: 3 }),
      climate(4, { meanHeatDays: 2 }),
      climate(6, { meanHeavyRainDays: 1 }),
      climate(11, { meanDryDays: 15 }),
      climate(12, { meanDryDays: 2, meanHeatDays: 0 }),
    ]);

    expect(stress.map((item) => item.month)).toEqual([1, 4, 6, 11]);
    expect(stress.find((item) => item.month === 1)?.risks).toContain('cold_wave');
    expect(stress.find((item) => item.month === 4)?.risks).toContain('heat');
    expect(stress.find((item) => item.month === 6)?.risks).toContain('heavy_rain');
    expect(stress.find((item) => item.month === 11)?.risks).toContain('drought');
  });

  it('groups consecutive low-rainfall months and joins December to January', () => {
    const monthly = Array.from({ length: 12 }, (_, index) =>
      climate(index + 1, { meanRainfallMm: index + 1 === 11 || index + 1 === 12 || index + 1 === 1 ? 20 : 100 }),
    );

    const gaps = detectGapPeriods(monthly);
    expect(gaps).toHaveLength(1);
    expect(gaps[0].months).toEqual([11, 12, 1]);
    expect(gaps[0].reason).toBe('MEAN_MONTHLY_RAINFALL_BELOW_50MM');
  });

  it('returns no gap when every month is above the threshold', () => {
    const monthly = Array.from({ length: 12 }, (_, index) => climate(index + 1, { meanRainfallMm: 80 }));
    expect(detectGapPeriods(monthly)).toEqual([]);
  });
});
