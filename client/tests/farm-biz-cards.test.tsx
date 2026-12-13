import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FarmCreditCard,
  FarmSoilCard,
  FarmSustainabilityCard,
  soilPhHintKey,
} from '@/pages/app/FarmBizCards';
import { ToastProvider } from '@/providers/ToastProvider';
import { changeAppLanguage } from '@/i18n';
import type { CreditReadiness, Farm, SustainabilityScore } from '@/api/types';

const mockState = vi.hoisted(() => ({
  credit: null as unknown,
  sustainability: null as unknown,
  creditCalls: [] as Array<[string, boolean]>,
  sustainabilityCalls: [] as Array<[string, boolean]>,
  savedPractices: [] as unknown[],
}));

vi.mock('@/api/hooks', () => ({
  useCreditReadiness: (farmId: string, enabled: boolean) => {
    mockState.creditCalls.push([farmId, enabled]);
    return mockState.credit;
  },
  useSustainability: (farmId: string, enabled: boolean) => {
    mockState.sustainabilityCalls.push([farmId, enabled]);
    return mockState.sustainability;
  },
  useUpdateSustainabilityPractices: () => ({
    mutateAsync: async (practices: unknown) => {
      mockState.savedPractices.push(practices);
      return { farmId: 'farm-1', practices };
    },
    isPending: false,
  }),
}));

const q = (data: unknown) => ({ data, isPending: false, error: null, refetch: vi.fn() });

const creditData: CreditReadiness = {
  farmId: 'farm-1',
  score: 40,
  maxScore: 100,
  band: 'developing',
  components: [
    { key: 'ledgerRecords', points: 15, maxPoints: 30, detail: { entries: 10, months: 3 } },
    { key: 'incomeRecords', points: 0, maxPoints: 20, detail: { incomeEntries: 0, net: -5000 } },
    { key: 'farmingHistory', points: 11, maxPoints: 25, detail: { seasons: 2, crops: 1 } },
    { key: 'riskHistory', points: 8, maxPoints: 15, detail: { snapshots: 6 } },
    { key: 'farmProfile', points: 6, maxPoints: 10, detail: { fields: 3 } },
  ],
  computedAt: '2026-12-11T00:00:00.000Z',
};

const sustainabilityData: SustainabilityScore = {
  farmId: 'farm-1',
  score: 20,
  maxScore: 60,
  band: 'growing',
  components: [
    { key: 'practices', points: 20, maxPoints: 60, detail: { ticked: 2, total: 6 } },
  ],
  practices: ['organic_manure', 'crop_rotation'],
  ndvi: {
    available: false,
    meanNdvi: null,
    trend: null,
    observations: 0,
    sourceName: 'MODIS MOD13Q1 NDVI (ORNL DAAC)',
    retrievedAt: '2026-12-11T00:00:00.000Z',
  },
  computedAt: '2026-12-11T00:00:00.000Z',
};

const farm: Farm = {
  id: 'farm-1',
  owner: 'user-1',
  name: 'Karim Farm',
  location: { type: 'Point', coordinates: [89.37, 24.85] },
  district: 'Bogura',
  upazila: 'Shibganj',
  sizeInDecimal: 150,
  crop: { name: 'Rice', variety: null, plantingDate: null, stage: null },
  soilType: 'Loam',
  soilTest: {
    ph: 5.8,
    organicMatterPercent: 1.8,
    nitrogenPpm: 42,
    testedAt: '2026-11-01',
    sourceNote: 'Upazila soil lab',
  },
  waterSource: 'Tube well',
  notes: null,
  assignedOfficer: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('farm biz cards', () => {
  beforeEach(async () => {
    await changeAppLanguage('en');
    mockState.credit = q(creditData);
    mockState.sustainability = q(sustainabilityData);
    mockState.creditCalls = [];
    mockState.sustainabilityCalls = [];
    mockState.savedPractices = [];
  });

  it('credit card is collapsed, fetches on expand, shows breakdown and disclaimer', async () => {
    const user = userEvent.setup();
    render(<FarmCreditCard farmId="farm-1" />);

    expect(screen.getByText('Credit-readiness score')).toBeInTheDocument();
    expect(screen.queryByText('Ledger records')).not.toBeInTheDocument();
    expect(mockState.creditCalls).toContainEqual(['farm-1', false]);

    await user.click(screen.getByRole('button', { name: /Credit-readiness score/ }));
    expect(mockState.creditCalls).toContainEqual(['farm-1', true]);
    expect(screen.getByText('Ledger records')).toBeInTheDocument();
    expect(screen.getByText(/10 entries written over 3 months/)).toBeInTheDocument();
    expect(screen.getByText('Developing')).toBeInTheDocument();
    expect(screen.getByText(/not a loan decision/)).toBeInTheDocument();
  });

  it('soil card shows values, lab note and FRG-labelled general hints', async () => {
    const user = userEvent.setup();
    render(<FarmSoilCard farm={farm} />);

    await user.click(screen.getByRole('button', { name: /Soil health/ }));
    expect(screen.getByText('5.8')).toBeInTheDocument();
    expect(screen.getByText(/Lab\/source: Upazila soil lab/)).toBeInTheDocument();
    expect(screen.getByText(/soil is acidic/)).toBeInTheDocument();
    expect(screen.getByText(/BARC Fertilizer Recommendation Guide \(FRG\) 2024/)).toBeInTheDocument();
    // Phosphorus/potassium missing -> honest missing-values hint.
    expect(screen.getByText(/Some values are still missing/)).toBeInTheDocument();
  });

  it('soil card shows an honest empty state without a soil test', async () => {
    const user = userEvent.setup();
    render(<FarmSoilCard farm={{ ...farm, soilTest: null }} />);

    await user.click(screen.getByRole('button', { name: /Soil health/ }));
    expect(screen.getByText(/No soil test result has been added yet/)).toBeInTheDocument();
  });

  it('soilPhHintKey is definitional', () => {
    expect(soilPhHintKey(5.8)).toBe('phAcidic');
    expect(soilPhHintKey(7)).toBe('phNeutral');
    expect(soilPhHintKey(7.6)).toBe('phAlkaline');
  });

  it('sustainability card: partial max without NDVI, owner ticks and saves', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <FarmSustainabilityCard farmId="farm-1" canWrite />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: /Carbon & sustainability score/ }));
    expect(mockState.sustainabilityCalls).toContainEqual(['farm-1', true]);
    expect(screen.getByText(/score covers practices only \(maximum 60\)/)).toBeInTheDocument();
    expect(screen.getByText(/no carbon credits/)).toBeInTheDocument();

    const manure = screen.getByLabelText(/Organic manure/);
    expect(manure).toBeChecked();
    await user.click(screen.getByLabelText(/Trees on bunds/));
    await user.click(screen.getByRole('button', { name: /Save practices/ }));
    expect(mockState.savedPractices).toEqual([
      ['organic_manure', 'crop_rotation', 'tree_planting'],
    ]);
  });

  it('sustainability card is read-only for officers/admins', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <FarmSustainabilityCard farmId="farm-1" canWrite={false} />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: /Carbon & sustainability score/ }));
    expect(screen.getByLabelText(/Organic manure/)).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Save practices/ })).not.toBeInTheDocument();
    expect(screen.getByText(/reported by the farm owner/)).toBeInTheDocument();
  });
});
