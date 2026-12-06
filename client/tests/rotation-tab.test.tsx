import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Farm, RotationEvaluation, RotationPlan, RotationSuggestResponse } from '@/api/types';
import { changeAppLanguage } from '@/i18n';
import { RotationTab } from '@/pages/app/tabs/RotationTab';

const mockUseRotationPlans = vi.fn();
const mockUseRotationEvaluation = vi.fn();
const mockSuggest = vi.fn();
const mockCreate = vi.fn();
const mockEvaluate = vi.fn();
const mockExport = vi.fn();
const mockScenario = vi.fn();
const mockToast = vi.fn();

vi.mock('@/api/hooks', () => ({
  useRotationPlans: (...args: unknown[]) => mockUseRotationPlans(...args),
  useRotationEvaluation: (...args: unknown[]) => mockUseRotationEvaluation(...args),
  useSuggestRotation: () => ({ mutateAsync: mockSuggest, isPending: false }),
  useCreateRotationPlan: () => ({ mutateAsync: mockCreate, isPending: false }),
  useEvaluateRotation: () => ({ mutateAsync: mockEvaluate, isPending: false }),
  useRotationExport: () => ({ mutateAsync: mockExport, isPending: false }),
  useRotationScenario: () => ({
    mutate: async (variables: unknown, options?: { onSuccess?: (data: unknown) => void }) => {
      const data = await mockScenario(variables);
      options?.onSuccess?.(data);
    },
    mutateAsync: vi.fn(),
    isPending: false,
    isError: false,
  }),
}));

vi.mock('@/providers/ToastProvider', () => ({
  useToast: () => ({ toast: mockToast }),
}));

const farm: Farm = {
  id: 'farm-1',
  owner: 'user-1',
  name: 'Test farm',
  location: { type: 'Point', coordinates: [90.4, 23.8] },
  district: 'Dhaka',
  upazila: 'Savar',
  crop: { name: 'rice', variety: null, plantingDate: null, stage: null },
  soilType: null,
  waterSource: null,
  notes: null,
  assignedOfficer: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const plan: RotationPlan = {
  id: 'plan-1',
  farm: farm.id,
  name: 'Test rotation',
  sequence: [{ cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 10 }],
  origin: 'farmer',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  latestEvaluation: {
    id: 'eval-1',
    evaluatedAt: '2026-01-02T00:00:00.000Z',
    reliability: 'medium',
    reliabilityScore: 0.72,
    confidence: 'medium',
    yearsEvaluated: 30,
    yearsHeld: 20,
    yearsAtRisk: 8,
    yearsFailed: 2,
  },
};

const evaluation: RotationEvaluation = {
  id: 'eval-1',
  farm: farm.id,
  rotationPlan: plan.id,
  createdAt: '2026-01-02T00:00:00.000Z',
  evaluatedAt: '2026-01-02T00:00:00.000Z',
  reliability: 'medium',
  reliabilityScore: 0.72,
  confidence: 'medium',
  confidenceReason: 'CONFIDENCE_MODERATE',
  yearsEvaluated: 30,
  yearsHeld: 20,
  yearsAtRisk: 8,
  yearsFailed: 2,
  cropStress: [
    {
      cropKey: 'rice',
      cropName: 'Rice',
      yearsEvaluated: 30,
      yearsHeld: 20,
      yearsAtRisk: 8,
      yearsFailed: 2,
      heldRatio: 0.667,
      years: [],
    },
  ],
  waterBudget: [
    {
      cropKey: 'rice',
      cropName: 'Rice',
      startMonth: 7,
      endMonth: 10,
      growingMonths: [7, 8, 9, 10],
      kcInitial: 1.05,
      kcMid: 1.2,
      kcEnd: 0.9,
      rainfallMm: 800,
      etoMm: 600,
      waterNeedMm: 700,
      gapMm: 0,
      coverageRatio: 1,
      monthlyBreakdown: [],
      sourceName: 'FAO-56 Table 12',
      sourceUrl: 'https://www.fao.org/3/x0490e/x0490e0b.htm',
    },
  ],
  waterCoverage: 0.7,
  gapPeriods: [],
  ndvi: {
    available: true,
    composites: 2,
    meanNdvi: 0.48,
    trend: 0.02,
    startDate: '2026-01-01',
    endDate: '2026-02-01',
    observations: [
      { date: '2026-01-01', ndvi: 0.46 },
      { date: '2026-02-01', ndvi: 0.5 },
    ],
  },
  scorecard: {
    axes: [
      {
        id: 'water_resilience',
        status: 'derived',
        value: 0.7,
        displayEn: '70%',
        displayBn: '৭০%',
        detailEn: 'Rainfall meets 70% of crop water need.',
        detailBn: 'বৃষ্টি ফসলের পানির চাহিদার ৭০% পূরণ করে।',
      },
      {
        id: 'soil_fertility',
        status: 'insufficient',
        value: null,
        displayEn: 'Insufficient data',
        displayBn: 'অপর্যাপ্ত তথ্য',
        detailEn: 'No verified pulse crop in this plan.',
        detailBn: 'এই পরিকল্পনায় যাচাইকৃত ডাল ফসল নেই।',
      },
    ],
  },
  evidenceCards: [
    {
      id: 'kc-rice',
      label: 'research/extension source',
      title: 'Kc values for Rice',
      detail: 'FAO-56 Table 12',
      sourceName: 'FAO-56 Table 12',
      sourceUrl: 'https://www.fao.org/3/x0490e/x0490e0b.htm',
    },
  ],
  dataGaps: ['IRRIGATION_EFFICIENCY_NOT_MODELED'],
  sensitivityNote: {
    code: 'no_dominant',
    params: {},
    textEn: 'No single stressor dominates.',
    textBn: 'কোনো একটি চাপ প্রধান নয়।',
  },
  dataSources: [
    {
      name: 'NASA POWER',
      retrievedAt: '2026-01-02T00:00:00.000Z',
      url: 'https://power.larc.nasa.gov',
      type: 'weather',
    },
  ],
  ruleVersion: '1.0.0',
  retrospective: true,
};

const suggestion: RotationSuggestResponse = {
  baseline: {
    id: 'rotation-rice-fallow-rice',
    name: 'Rice-fallow-rice',
    nameBn: 'ধান-পতিত-ধান',
    sequence: [{ cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 10 }],
    baseline: true,
    cropsPerYear: 2,
    waterDemandScore: 1,
    soilBenefit: 0,
    irrigationDependence: 1,
    rationaleEn: 'Baseline rotation.',
    rationaleBn: 'ভিত্তি আবর্তন।',
    evidence: [],
    dataGaps: [],
  },
  alternatives: [],
  needsVerification: [],
  rankingBasis: 'max_yield',
  constraints: {},
  noteEn: 'Ranked with documented assumptions.',
  noteBn: 'ডকুমেন্টেড অনুমানের ভিত্তিতে সাজানো।',
};

function queryState(overrides: Record<string, unknown> = {}) {
  return {
    data: undefined,
    isPending: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
    ...overrides,
  };
}

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RotationTab farm={farm} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Rotation tab', () => {
  beforeEach(async () => {
    await act(async () => {
      await changeAppLanguage('en');
    });
    mockUseRotationPlans.mockReturnValue(queryState({ data: [] }));
    mockUseRotationEvaluation.mockReturnValue(queryState({ data: evaluation }));
    mockSuggest.mockResolvedValue(suggestion);
    mockCreate.mockResolvedValue(plan);
    mockEvaluate.mockResolvedValue(evaluation);
    mockExport.mockResolvedValue({});
    mockScenario.mockResolvedValue({
      hypothetical: true,
      labelEn: 'Hypothetical scenario — not a forecast',
      labelBn: 'কাল্পনিক দৃশ্যকল্প — পূর্বাভাস নয়',
      scenario: { rainfallChangePercent: 10, temperatureChangeC: 1 },
      evaluation: { ...evaluation, reliabilityScore: 0.5 },
    });
  });

  it('always shows the Bangla support-tool banner and the empty state', () => {
    renderTab();

    expect(screen.getByText('Crop rotation intelligence')).toBeInTheDocument();
    expect(
      screen.getByText('এটি একটি সহায়ক টুল। আপনার নিজের বিচার ও স্থানীয় কৃষি কর্মকর্তার পরামর্শের বিকল্প নয়।'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/This is a support tool\. It is not a substitute for your own judgement/),
    ).toBeInTheDocument();
    expect(screen.getByText('No rotation plans yet')).toBeInTheDocument();
    expect(screen.getByText('Regional modules coming soon')).toBeInTheDocument();
  });

  it('shows saved plans and opens the latest evaluation', async () => {
    mockUseRotationPlans.mockReturnValue(queryState({ data: [plan] }));
    renderTab();

    expect(screen.getByText('Test rotation')).toBeInTheDocument();
    expect(screen.getByText('Medium')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'View evaluation' }));

    expect(await screen.findByText('Water budget')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Evidence/ }));
    expect(await screen.findByText('Kc values for Rice')).toBeInTheDocument();
    expect(screen.getAllByText('FAO-56 Table 12').length).toBeGreaterThan(0);
    expect(screen.getByText('Four-axis scorecard')).toBeInTheDocument();
    expect(screen.getByText('Water resilience')).toBeInTheDocument();
    expect(screen.getAllByText('Insufficient data').length).toBeGreaterThan(0);
    expect(screen.getByText(/MODIS NDVI is a 250 m pixel average/)).toBeInTheDocument();
  });

  it('labels a hypothetical scenario and never presents it as a forecast', async () => {
    mockUseRotationPlans.mockReturnValue(queryState({ data: [plan] }));
    renderTab();

    fireEvent.click(screen.getByRole('button', { name: 'View evaluation' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Run hypothetical scenario' }));

    expect(await screen.findByText('Hypothetical scenario — not a forecast')).toBeInTheDocument();
    expect(mockScenario).toHaveBeenCalledWith({
      planId: plan.id,
      input: { rainfallChangePercent: 0, temperatureChangeC: 0 },
    });
  });

  it('requests and renders verified suggestions', async () => {
    renderTab();

    fireEvent.click(screen.getByRole('button', { name: 'Show suggestions' }));

    expect(await screen.findByText('Rice-fallow-rice')).toBeInTheDocument();
    expect(mockSuggest).toHaveBeenCalledWith({
      priority: 'max_yield',
      irrigationAccess: undefined,
      machinery: undefined,
    });
    expect(screen.getByText('Baseline')).toBeInTheDocument();
  });
});
