import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RiskCards, EXPECTED_RISK_TYPES } from '@/components/domain/RiskCards';
import { WindImpactCard, windLevelFor, strongestWind } from '@/components/domain/WindImpactCard';
import { TodayActivitiesSection } from '@/pages/app/MyCropsSections';
import { BacktestTab, defaultBacktestPeriod } from '@/pages/app/tabs/BacktestTab';
import { nextUpcomingActivity, todayActivities } from '@/lib/crops';
import { changeAppLanguage } from '@/i18n';
import type { Farm, ForecastDay, RiskSnapshot } from '@/api/types';

/**
 * Fix track C (2026-12-13) regression tests:
 * - risk completeness: every risk type renders a state, heat included,
 *   and an unknown heat level still shows the real observed temperature;
 * - today's tasks are derived from stored crop data (planned task /
 *   expected harvest / stage), with the next upcoming task shown when
 *   nothing is due today;
 * - wind/cyclone impact card bands from real forecast gusts;
 * - back-test defaults validate (end before today) and the no-data
 *   state is a positive honest empty state, not an error.
 */

const mockState = vi.hoisted(() => ({ backtest: null as unknown }));
vi.mock('@/api/hooks', () => ({
  useBacktest: () => mockState.backtest,
}));

function makeFarm(crops: Farm['crops']): Farm {
  return {
    id: 'farm-1',
    owner: 'user-1',
    name: 'Test farm',
    location: { type: 'Point', coordinates: [90.41, 23.81] },
    district: 'Dhaka',
    upazila: 'Savar',
    crop: { name: 'rice', variety: null, plantingDate: null, stage: null },
    crops,
    sizeInDecimal: null,
    soilType: null,
    waterSource: null,
    notes: null,
    assignedOfficer: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  } as Farm;
}

const NOW = new Date(2026, 11, 13); // 13 Dec 2026 local

describe('risk completeness render', () => {
  beforeEach(async () => {
    await changeAppLanguage('bn');
  });

  it('renders all four risk types even when the snapshot is empty', () => {
    render(<RiskCards snapshot={undefined} />);
    for (const label of ['তাপদাহ', 'ভারী বৃষ্টি', 'খরা', 'ঠান্ডা প্রবাহ']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(EXPECTED_RISK_TYPES).toEqual(['heat', 'heavy_rain', 'drought', 'cold_wave']);
  });

  it('heat card shows the real observed temperature when its level is unknown', () => {
    const snapshot: RiskSnapshot = {
      farmId: 'farm-1',
      computedAt: '2026-12-13T00:00:00.000Z',
      missingRiskTypes: ['heavy_rain', 'drought', 'cold_wave'],
      risks: [
        {
          riskType: 'heat',
          level: 'unknown',
          score: null,
          explanation:
            'তাপদাহের যাচাইকৃত নিয়ম শুধু ধানের ফুল আসার ধাপের জন্য (সীমা ৩৩.৭°C)। ফসল এখন সেই ধাপে নেই, তাই মাত্রা নির্ধারণ করা হয়নি।',
          inputs: { tmax: 31.5, reason: 'stage' },
          ruleVersion: '1.0.0',
          confidence: 'moderate',
          dataSources: [],
        },
      ],
    } as RiskSnapshot;
    render(<RiskCards snapshot={snapshot} />);
    expect(screen.getByText('তাপদাহ')).toBeInTheDocument();
    // Observed temperature is visible, not an empty shell.
    expect(screen.getByText(/সর্বশেষ পাওয়া তথ্য/)).toBeInTheDocument();
    expect(screen.getAllByText(/৩১\.৫|31\.5/).length).toBeGreaterThan(0);
    // The other three types still render their honest unavailable state.
    expect(screen.getByText('ভারী বৃষ্টি')).toBeInTheDocument();
    expect(screen.getByText('খরা')).toBeInTheDocument();
    expect(screen.getByText('ঠান্ডা প্রবাহ')).toBeInTheDocument();
  });
});

describe("today's tasks derivation", () => {
  it('derives due tasks from planned task and expected harvest dates', () => {
    const farm = makeFarm([
      { id: 'c1', name: 'ধান', stage: 'vegetative', nextTask: { type: 'fertilizer', date: '2026-12-13' } },
      { id: 'c2', name: 'আলু', stage: 'ripening', expectedHarvestDate: '2026-12-10' },
      { id: 'c3', name: 'গম', stage: 'sowing', nextTask: { type: 'irrigation', date: '2026-12-20' } },
    ]);
    const activities = todayActivities([farm], NOW);
    expect(activities.map((a) => a.kind)).toEqual(['harvest', 'planned']);
    expect(activities[0].days).toBe(-3);
    expect(nextUpcomingActivity([farm], NOW)?.display.entry.name).toBe('গম');
  });

  it('falls back to a stage check today when no dated task is due', () => {
    const farm = makeFarm([
      { id: 'c1', name: 'ধান', stage: 'flowering', nextTask: { type: 'observation', date: '2026-12-25' } },
    ]);
    const activities = todayActivities([farm], NOW);
    expect(activities).toHaveLength(1);
    expect(activities[0].kind).toBe('stage-check');
    expect(nextUpcomingActivity([farm], NOW)?.days).toBe(12);
  });

  it('invents nothing when no task, harvest date or stage is saved', () => {
    const farm = makeFarm([{ id: 'c1', name: 'ধান' }]);
    expect(todayActivities([farm], NOW)).toEqual([]);
    expect(nextUpcomingActivity([farm], NOW)).toBeNull();
  });

  it('section shows the next upcoming task with an explanation', async () => {
    await changeAppLanguage('bn');
    const farm = makeFarm([
      { id: 'c1', name: 'ধান', stage: 'vegetative', nextTask: { type: 'fertilizer', date: '2099-01-01' } },
    ]);
    render(
      <MemoryRouter>
        <TodayActivitiesSection farms={[farm]} />
      </MemoryRouter>,
    );
    expect(screen.getByText('আজকের চাষাবাদ')).toBeInTheDocument();
    expect(screen.getByText(/পরের কাজটি হলো/)).toBeInTheDocument();
    expect(screen.getByText(/সার দেওয়া/)).toBeInTheDocument();
  });
});

describe('wind / cyclone impact card', () => {
  const day = (windGustMax: number | null, windMax: number | null = null): ForecastDay => ({
    date: '2026-12-14',
    precipMm: 0,
    precipProb: 0,
    tempMax: 28,
    tempMin: 16,
    windMax,
    windGustMax,
  });

  it('bands forecast gusts with labelled thresholds', () => {
    expect(windLevelFor(20)).toBe('low');
    expect(windLevelFor(40)).toBe('moderate');
    expect(windLevelFor(62)).toBe('high');
    expect(windLevelFor(89)).toBe('severe');
    expect(strongestWind([day(30), day(75)])?.kmh).toBe(75);
    expect(strongestWind([day(null, 55)])).toMatchObject({ kmh: 55, isGust: false });
    expect(strongestWind([day(null, null)])).toBeNull();
  });

  it('renders the honest unavailable state without wind data', async () => {
    await changeAppLanguage('bn');
    render(<WindImpactCard days={[]} />);
    expect(screen.getByText('ঝড়ো বাতাস / ঘূর্ণিঝড়ের প্রভাব')).toBeInTheDocument();
    expect(screen.getByText(/কোনো মাত্রা অনুমান করা হয় না/)).toBeInTheDocument();
  });

  it('warns plainly on strong forecast gusts and labels the bands', async () => {
    await changeAppLanguage('bn');
    render(<WindImpactCard days={[day(75)]} />);
    expect(screen.getByText(/জোরে ঝড়ো বাতাসের পূর্বাভাস/)).toBeInTheDocument();
    expect(screen.getByText(/BMD-এর ঘূর্ণিঝড় সতর্কবার্তা নয়/)).toBeInTheDocument();
  });
});

describe('back-test setup + empty state', () => {
  it('default period ends before today and spans at most a year', () => {
    const { start, end } = defaultBacktestPeriod();
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    expect(end < todayIso).toBe(true);
    const days = (new Date(end).getTime() - new Date(start).getTime()) / 86_400_000;
    expect(days).toBeLessThanOrEqual(366);
    expect(days).toBeGreaterThan(300);
  });

  it('no-data result renders a positive honest state, not an error', async () => {
    await changeAppLanguage('bn');
    mockState.backtest = {
      data: {
        status: 'no_data',
        runId: null,
        farmId: 'farm-1',
        periodStart: '2025-12-13',
        periodEnd: '2026-12-12',
        alertsCount: 0,
        alerts: [],
        dataSource: 'NASA POWER',
        ruleVersion: '1.0.0',
        daysEvaluated: 0,
        daysMissing: 365,
        createdAt: '2026-12-13T00:00:00.000Z',
      },
      error: null,
      isPending: false,
      mutateAsync: vi.fn(),
    };
    render(<BacktestTab farm={makeFarm([])} />);
    expect(screen.getByText('এখনো ডেটা নেই')).toBeInTheDocument();
    expect(screen.queryByText('ব্যাক-টেস্ট চালানো যায়নি')).toBeNull();
  });
});
