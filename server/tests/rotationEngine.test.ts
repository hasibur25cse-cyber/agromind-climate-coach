import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IRotationPlan, IRotationSequenceItem } from '@agromind/shared';
import { KnowledgeChunk } from '../src/models/KnowledgeChunk.js';
import {
  applyClimateScenario,
  buildRotationScorecard,
  buildWaterBudget,
  classifyOutcome,
  evaluateCropStress,
  evaluateRotation,
  evaluateRotationScenario,
  extraterrestrialRadiationMJ,
  hargreavesEtoMm,
  inferCropKey,
  kcAtFraction,
  monthRange,
  RotationError,
  SCENARIO_DATA_GAP,
} from '../src/risk/rotationEngine.js';
import { getRiskRuleset } from '../src/risk/rules.js';
import { buildMonthlyClimatology, type FieldMemory } from '../src/services/fieldMemory.js';
import { toIsoDate, type DailyWeather, type WeatherDataset } from '../src/services/nasaPower.js';

function makeDays(start: string, end: string, values: { tmax: number; tmin: number; rain: number }): DailyWeather[] {
  const days: DailyWeather[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);

  while (cursor <= last) {
    days.push({
      date: cursor.toISOString().slice(0, 10),
      tmax: values.tmax,
      tmin: values.tmin,
      precipitation: values.rain,
      humidity: 70,
      complete: true,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return days;
}

function makeDataset(values: { tmax: number; tmin: number; rain: number }, start = '2018-01-01', end = '2020-12-31'): WeatherDataset {
  const days = makeDays(start, end, values);
  return {
    locationKey: '23.8,90.4',
    latitude: 23.8,
    longitude: 90.4,
    requestedStart: start,
    requestedEnd: end,
    days,
    missingDays: [],
    firstValidDate: start,
    lastValidDate: end,
    completeness: 1,
    source: 'NASA POWER',
    sourceUrl: 'https://power.larc.nasa.gov/api/temporal/daily/point',
    retrievedAt: new Date('2026-10-23T00:00:00Z'),
    cacheStatus: 'fresh',
  };
}

function makeFieldMemory(values: { tmax: number; tmin: number; rain: number }): FieldMemory {
  const historyDataset = makeDataset(values);
  const { monthly } = buildMonthlyClimatology(historyDataset.days);
  return {
    locationKey: historyDataset.locationKey,
    latitude: historyDataset.latitude,
    longitude: historyDataset.longitude,
    historyStart: '2018-01-01',
    historyEnd: '2020-12-31',
    yearsWithData: 3,
    monthly,
    stressMonths: [],
    gapPeriods: [],
    ndvi: {
      available: false,
      composites: 0,
      meanNdvi: null,
      trend: null,
      sourceName: 'MODIS MOD13Q1 NDVI (ORNL DAAC)',
      sourceUrl: 'https://modis.ornl.gov/rst/api/v1',
      retrievedAt: new Date('2026-10-23T00:00:00Z'),
    },
    dataGaps: [
      'HISTORY_START_1981',
      'STRESS_MONTHS_FROM_CLIMATOLOGY',
      'GAP_THRESHOLD_MODELED',
      'NDVI_UNAVAILABLE',
    ],
    dataSources: [
      {
        name: 'NASA POWER daily weather',
        retrievedAt: new Date('2026-10-23T00:00:00Z'),
        url: historyDataset.sourceUrl,
        type: 'weather',
      },
    ],
    historyDataset,
  };
}

function makePlan(sequence: IRotationSequenceItem[]): IRotationPlan {
  return {
    id: '65f1a2b3c4d5e6f7a8b9c0e1',
    farm: '65f1a2b3c4d5e6f7a8b9c0d1',
    name: 'Test rotation',
    sequence,
    origin: 'farmer',
  };
}

function mockVerifiedWaterNeeds(keys: string[]): void {
  vi.spyOn(KnowledgeChunk, 'find').mockReturnValue({
    populate: vi.fn().mockReturnValue({
      lean: vi.fn().mockResolvedValue(
        keys.map((cropKey) => ({
          metadata: { cropKey, kcInitial: 1.05, kcMid: 1.2, kcEnd: 0.9 },
          source: {
            title: 'FAO-56 Table 12',
            url: 'https://www.fao.org/3/x0490e/x0490e0b.htm',
            retrievedAt: new Date('2026-10-23T00:00:00Z'),
          },
        })),
      ),
    }),
  } as never);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('rotation crop and season helpers', () => {
  it('infers English and Bangla crop keys', () => {
    expect(inferCropKey('Boro rice')).toBe('rice');
    expect(inferCropKey('ধান')).toBe('rice');
    expect(inferCropKey('মসুর')).toBe('lentil');
    expect(inferCropKey('mustard')).toBe('mustard');
    expect(inferCropKey('unknown crop')).toBeNull();
  });

  it('wraps month ranges across the year boundary', () => {
    expect(monthRange(11, 2)).toEqual([11, 12, 1, 2]);
    expect(monthRange(6, 6)).toEqual([6]);
  });

  it('moves Kc from initial to mid to end across the season', () => {
    expect(kcAtFraction(0.1, 1.05, 1.2, 0.9)).toBe(1.05);
    expect(kcAtFraction(0.3, 1.05, 1.2, 0.9)).toBeCloseTo(1.08, 3);
    expect(kcAtFraction(0.5, 1.05, 1.2, 0.9)).toBe(1.2);
    expect(kcAtFraction(0.9, 1.05, 1.2, 0.9)).toBeCloseTo(1.05, 3);
  });

  it('computes positive extraterrestrial radiation and Hargreaves ETo', () => {
    const ra = extraterrestrialRadiationMJ(23.8, 196);
    expect(ra).toBeGreaterThan(0);
    const eto = hargreavesEtoMm(ra, 32, 24);
    expect(eto).not.toBeNull();
    expect(eto as number).toBeGreaterThan(0);
    expect(hargreavesEtoMm(ra, Number.NaN, 24)).toBeNull();
  });

  it('classifies the worst alert as the crop-year outcome', () => {
    expect(classifyOutcome([])).toBe('held');
    expect(
      classifyOutcome([
        {
          date: '2020-07-01',
          riskType: 'drought',
          level: 'moderate',
          score: 55,
          ruleId: 'rice-dry-spell-wmo-15day',
          explanation: '',
          inputs: {},
        } as never,
      ]),
    ).toBe('at_risk');
    expect(
      classifyOutcome([
        {
          date: '2020-07-01',
          riskType: 'heat',
          level: 'high',
          score: 85,
          ruleId: 'rice-heat-flowering-33-7c',
          explanation: '',
          inputs: {},
        } as never,
      ]),
    ).toBe('failed');
  });
});

function makeLongFieldMemory(values: { tmax: number; tmin: number; rain: number }): FieldMemory {
  const base = makeFieldMemory(values);
  const historyDataset = makeDataset(values, '1981-01-01', '2025-12-31');
  const { monthly, yearsWithData } = buildMonthlyClimatology(historyDataset.days);
  return {
    ...base,
    historyStart: '1981-01-01',
    historyEnd: '2025-12-31',
    yearsWithData,
    monthly,
    historyDataset,
  };
}

describe('rotation water budget', () => {
  it('uses monthly rainfall and Kc x ETo, and reports the gap and coverage', () => {
    const monthly = [
      { month: 7, yearsWithData: 3, meanRainfallMm: 100, meanTmaxC: 32, meanTminC: 24, meanDryDays: 2, meanHeavyRainDays: 1, meanColdDays: 0, meanHeatDays: 4 },
      { month: 8, yearsWithData: 3, meanRainfallMm: 200, meanTmaxC: 32, meanTminC: 24, meanDryDays: 2, meanHeavyRainDays: 1, meanColdDays: 0, meanHeatDays: 4 },
    ];
    const budget = buildWaterBudget({
      item: { cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 8 },
      cropKey: 'rice',
      coefficients: {
        cropKey: 'rice',
        kcInitial: 1.05,
        kcMid: 1.2,
        kcEnd: 0.9,
        sourceName: 'FAO-56 Table 12',
        sourceUrl: 'https://www.fao.org/3/x0490e/x0490e0b.htm',
        retrievedAt: new Date('2026-10-23T00:00:00Z'),
      },
      monthly,
      latitude: 23.8,
    });

    expect(budget.growingMonths).toEqual([7, 8]);
    expect(budget.rainfallMm).toBe(300);
    expect(budget.etoMm).toBeGreaterThan(0);
    expect(budget.waterNeedMm).toBeGreaterThan(0);
    expect(budget.gapMm).toBeCloseTo(Math.max(0, budget.waterNeedMm - budget.rainfallMm), 1);
    expect(budget.coverageRatio).toBeGreaterThanOrEqual(0);
    expect(budget.coverageRatio).toBeLessThanOrEqual(1);
    expect(budget.monthlyBreakdown).toHaveLength(2);
    expect(budget.monthlyBreakdown[0].rainfallMm).toBe(100);
  });

  it('refuses to fabricate a budget when a growing month has no climate data', () => {
    const monthly = [
      {
        month: 7,
        yearsWithData: 0,
        meanRainfallMm: 0,
        meanTmaxC: 0,
        meanTminC: 0,
        meanDryDays: 0,
        meanHeavyRainDays: 0,
        meanColdDays: 0,
        meanHeatDays: 0,
        temperatureDays: 0,
      },
    ];

    let caught: unknown;
    try {
      buildWaterBudget({
        item: { cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 8 },
        cropKey: 'rice',
        coefficients: {
          cropKey: 'rice',
          kcInitial: 1.05,
          kcMid: 1.2,
          kcEnd: 0.9,
          sourceName: 'FAO-56 Table 12',
          sourceUrl: 'https://www.fao.org/3/x0490e/x0490e0b.htm',
          retrievedAt: new Date('2026-10-23T00:00:00Z'),
        },
        monthly,
        latitude: 23.8,
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(RotationError);
    expect((caught as RotationError).code).toBe('MONTHLY_CLIMATOLOGY_MISSING');
    expect((caught as RotationError).details).toEqual({ cropKey: 'rice', months: [7, 8] });
  });
});

describe('multi-year crop stress replay', () => {
  it('holds a normal rice season and fails a flowering heat season', () => {
    const normal = evaluateCropStress({
      item: { cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 10 },
      cropKey: 'rice',
      fieldMemory: makeFieldMemory({ tmax: 30, tmin: 20, rain: 5 }),
      ruleset: getRiskRuleset(),
    });

    expect(normal.yearsEvaluated).toBe(3);
    expect(normal.yearsFailed).toBe(0);
    expect(normal.yearsHeld).toBe(3);

    const hot = evaluateCropStress({
      item: { cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 10 },
      cropKey: 'rice',
      fieldMemory: makeFieldMemory({ tmax: 40, tmin: 25, rain: 5 }),
      ruleset: getRiskRuleset(),
    });

    expect(hot.yearsEvaluated).toBe(3);
    expect(hot.yearsFailed).toBeGreaterThan(0);
    expect(hot.years.some((year) => year.alertCount > 0)).toBe(true);
  });

  it('marks an incomplete final season as not evaluated', () => {
    const fieldMemory = makeFieldMemory({ tmax: 30, tmin: 20, rain: 5 });
    fieldMemory.historyEnd = '2020-09-30';
    const stress = evaluateCropStress({
      item: { cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 10 },
      cropKey: 'rice',
      fieldMemory,
      ruleset: getRiskRuleset(),
    });

    const lastYear = stress.years.find((year) => year.year === 2020);
    expect(lastYear?.evaluated).toBe(false);
    expect(lastYear?.reason).toBe('SEASON_NOT_COMPLETE');
  });
});

describe('evaluateRotation', () => {
  it('rejects a crop without a verified water-need coefficient', async () => {
    vi.spyOn(KnowledgeChunk, 'find').mockReturnValue({
      populate: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue([]) }),
    } as never);

    await expect(
      evaluateRotation({
        plan: makePlan([{ cropName: 'Mustard', cropKey: 'mustard', startMonth: 11, endMonth: 2 }]),
        fieldMemory: makeFieldMemory({ tmax: 30, tmin: 20, rain: 5 }),
      }),
    ).rejects.toMatchObject({ code: 'WATER_NEED_NOT_VERIFIED' });
  });

  it('rejects an unresolved crop key', async () => {
    await expect(
      evaluateRotation({
        plan: makePlan([{ cropName: 'Mystery crop', startMonth: 1, endMonth: 3 }]),
        fieldMemory: makeFieldMemory({ tmax: 30, tmin: 20, rain: 5 }),
      }),
    ).rejects.toBeInstanceOf(RotationError);
  });

  it('returns a sourced, retrospective evaluation with honest data gaps', async () => {
    mockVerifiedWaterNeeds(['rice']);
    const evaluation = await evaluateRotation({
      plan: makePlan([{ cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 10 }]),
      fieldMemory: makeFieldMemory({ tmax: 30, tmin: 20, rain: 5 }),
    });

    expect(evaluation.retrospective).toBe(true);
    expect(evaluation.ruleVersion).toBe(getRiskRuleset().version);
    expect(evaluation.yearsEvaluated).toBe(3);
    expect(evaluation.reliability).toBe('low');
    expect(evaluation.confidence).toBe('low');
    expect(evaluation.confidenceReason).toBe('INSUFFICIENT_HISTORY');
    expect(evaluation.dataGaps).toContain('INSUFFICIENT_HISTORY');
    expect(evaluation.dataGaps).toContain('IRRIGATION_EFFICIENCY_NOT_MODELED');
    expect(evaluation.dataGaps).toContain('GAP_THRESHOLD_MODELED');
    expect(evaluation.dataGaps).toContain('NDVI_UNAVAILABLE');
    expect(evaluation.evidenceCards.some((card) => card.label === 'research/extension source')).toBe(true);
    expect(evaluation.evidenceCards.some((card) => card.label === 'NASA-derived model')).toBe(true);
    expect(evaluation.dataSources.some((source) => source.name.includes('NASA POWER'))).toBe(true);
    expect(evaluation.dataSources.some((source) => source.url?.includes('fao.org'))).toBe(true);
    expect(evaluation.sensitivityNote.code).toBeTruthy();
    expect(evaluation.waterBudget).toHaveLength(1);
    expect(evaluation.waterBudget[0].sourceName).toBe('FAO-56 Table 12');
  });

  it('keeps the evaluated timestamp and plan reference', async () => {
    mockVerifiedWaterNeeds(['rice']);
    const plan = makePlan([{ cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 10 }]);
    const evaluation = await evaluateRotation({
      plan,
      fieldMemory: makeFieldMemory({ tmax: 30, tmin: 20, rain: 5 }),
    });

    expect(evaluation.rotationPlan).toBe(plan.id);
    expect(evaluation.farm).toBe(plan.farm);
    expect(evaluation.evaluatedAt).toBeInstanceOf(Date);
    expect(toIsoDate(evaluation.evaluatedAt as Date)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('rotation evidence integrity', () => {
  const allowedLabels = new Set([
    'NASA observation',
    'NASA-derived model',
    'research/extension source',
    'farmer-provided',
    'assumption',
  ]);

  it('uses only allowed evidence labels and sources every research card', async () => {
    mockVerifiedWaterNeeds(['rice']);
    const evaluation = await evaluateRotation({
      plan: makePlan([{ cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 10 }]),
      fieldMemory: makeFieldMemory({ tmax: 30, tmin: 20, rain: 5 }),
    });

    for (const card of evaluation.evidenceCards) {
      expect(allowedLabels.has(card.label)).toBe(true);
      expect(card.localVerificationRisk).toContain('not verified for your specific field');
      if (card.label === 'research/extension source') {
        expect(card.sourceName).toBeTruthy();
        expect(card.sourceUrl).toBeTruthy();
      }
    }
    expect(evaluation.evidenceCards.some((card) => card.label === 'assumption')).toBe(false);
  });

  it('adds an assumption card only when the plan came from a suggestion', async () => {
    mockVerifiedWaterNeeds(['rice']);
    const evaluation = await evaluateRotation({
      plan: {
        ...makePlan([{ cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 10 }]),
        origin: 'suggested',
      },
      fieldMemory: makeFieldMemory({ tmax: 30, tmin: 20, rain: 5 }),
    });

    const assumption = evaluation.evidenceCards.find((card) => card.label === 'assumption');
    expect(assumption).toBeDefined();
    expect(assumption?.title).toContain('suggested');
  });

  it('reports the worst crop water coverage, not a rainfall surplus from another crop', async () => {
    mockVerifiedWaterNeeds(['rice', 'lentil']);
    const fieldMemory = makeFieldMemory({ tmax: 30, tmin: 20, rain: 5 });
    fieldMemory.monthly = fieldMemory.monthly.map((month) => {
      if ([7, 8, 9, 10].includes(month.month)) return { ...month, meanRainfallMm: 400 };
      if ([11, 12, 1, 2].includes(month.month)) return { ...month, meanRainfallMm: 0 };
      return month;
    });

    const evaluation = await evaluateRotation({
      plan: makePlan([
        { cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 10 },
        { cropName: 'Lentil', cropKey: 'lentil', startMonth: 11, endMonth: 2 },
      ]),
      fieldMemory,
    });

    const rice = evaluation.waterBudget.find((budget) => budget.cropKey === 'rice');
    const lentil = evaluation.waterBudget.find((budget) => budget.cropKey === 'lentil');
    expect(rice?.coverageRatio).toBe(1);
    expect(lentil?.coverageRatio).toBe(0);
    expect(evaluation.waterCoverage).toBe(0);
    expect(evaluation.reliabilityScore).toBe(0.7);
    expect(evaluation.reliability).toBe('medium');
  });

  it('never assigns high confidence when NDVI is unavailable, even with 40+ crop-years', async () => {
    mockVerifiedWaterNeeds(['rice']);
    const evaluation = await evaluateRotation({
      plan: makePlan([{ cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 10 }]),
      fieldMemory: makeLongFieldMemory({ tmax: 30, tmin: 20, rain: 5 }),
    });

    expect(evaluation.yearsEvaluated).toBeGreaterThanOrEqual(40);
    expect(evaluation.ndvi?.available).toBe(false);
    expect(evaluation.confidence).not.toBe('high');
    expect(evaluation.dataGaps).toContain('NDVI_UNAVAILABLE');
  });
});

describe('rotation scorecard', () => {
  it('shows derived water and yield axes plus a relative cost-labour assumption', () => {
    const scorecard = buildRotationScorecard({
      plan: makePlan([
        { cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 10 },
        { cropName: 'Lentil', cropKey: 'lentil', startMonth: 11, endMonth: 2 },
      ]),
      waterCoverage: 0.64,
      yearsEvaluated: 10,
      yearsHeld: 7,
    });

    expect(scorecard.axes).toHaveLength(4);
    const water = scorecard.axes.find((axis) => axis.id === 'water_resilience');
    const yieldAxis = scorecard.axes.find((axis) => axis.id === 'yield_stability');
    const cost = scorecard.axes.find((axis) => axis.id === 'cost_labor');
    expect(water?.status).toBe('derived');
    expect(water?.value).toBe(0.64);
    expect(yieldAxis?.value).toBe(0.7);
    expect(cost?.status).toBe('assumption');
    expect(cost?.displayEn).toContain('not a money estimate');
  });

  it('uses a verified source for pulse soil fertility and says insufficient otherwise', () => {
    const pulse = buildRotationScorecard({
      plan: makePlan([{ cropName: 'Lentil', cropKey: 'lentil', startMonth: 11, endMonth: 2 }]),
      waterCoverage: 0.5,
      yearsEvaluated: 5,
      yearsHeld: 3,
    });
    const riceOnly = buildRotationScorecard({
      plan: makePlan([{ cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 10 }]),
      waterCoverage: 0.5,
      yearsEvaluated: 5,
      yearsHeld: 3,
    });

    const pulseSoil = pulse.axes.find((axis) => axis.id === 'soil_fertility');
    const riceSoil = riceOnly.axes.find((axis) => axis.id === 'soil_fertility');
    expect(pulseSoil?.status).toBe('source_backed');
    expect(pulseSoil?.value).toBeNull();
    expect(pulseSoil?.sourceUrl).toContain('baj.v21i1.39367');
    expect(riceSoil?.status).toBe('insufficient');
    expect(riceSoil?.value).toBeNull();
  });
});

describe('hypothetical climate scenarios', () => {
  it('returns the exact same field memory for a 0/0 change', () => {
    const fieldMemory = makeFieldMemory({ tmax: 30, tmin: 20, rain: 5 });

    const scenario = applyClimateScenario(fieldMemory, {
      rainfallChangePercent: 0,
      temperatureChangeC: 0,
    });

    expect(scenario).toBe(fieldMemory);
  });

  it('adjusts a cloned weather history without mutating the original', () => {
    const fieldMemory = makeFieldMemory({ tmax: 30, tmin: 20, rain: 10 });
    const originalFirst = { ...fieldMemory.historyDataset.days[0] };

    const scenario = applyClimateScenario(fieldMemory, {
      rainfallChangePercent: 20,
      temperatureChangeC: 2,
    });

    expect(scenario).not.toBe(fieldMemory);
    expect(scenario.historyDataset.days[0].precipitation).toBeCloseTo(12);
    expect(scenario.historyDataset.days[0].tmax).toBeCloseTo(32);
    expect(fieldMemory.historyDataset.days[0]).toEqual(originalFirst);
    expect(scenario.dataGaps).toContain(SCENARIO_DATA_GAP);
  });

  it('matches the real evaluation exactly at 0/0 and labels non-zero runs as not saved', async () => {
    mockVerifiedWaterNeeds(['rice']);
    const plan = makePlan([{ cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 10 }]);
    const fieldMemory = makeFieldMemory({ tmax: 30, tmin: 20, rain: 5 });

    const baseline = await evaluateRotation({ plan, fieldMemory });
    const unchanged = await evaluateRotationScenario({
      plan,
      fieldMemory,
      scenario: { rainfallChangePercent: 0, temperatureChangeC: 0 },
    });
    const changed = await evaluateRotationScenario({
      plan,
      fieldMemory,
      scenario: { rainfallChangePercent: 20, temperatureChangeC: 2 },
    });

    expect(unchanged.hypothetical).toBe(true);
    expect(unchanged.labelBn).toContain('কাল্পনিক');
    expect({ ...unchanged.evaluation, evaluatedAt: null }).toEqual({
      ...baseline,
      evaluatedAt: null,
    });
    expect(changed.evaluation.dataGaps).toContain(SCENARIO_DATA_GAP);
    expect(changed.evaluation.evidenceCards.some((card) => card.id === 'scenario')).toBe(true);
  });
});
