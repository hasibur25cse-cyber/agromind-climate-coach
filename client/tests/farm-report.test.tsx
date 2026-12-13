import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FarmReportPage, { matchMarketCrop } from '@/pages/app/farm-report';
import { changeAppLanguage } from '@/i18n';
import type { Farm, MarketCropSummary } from '@/api/types';

const mockState = vi.hoisted(() => ({
  farm: null as unknown,
  risk: null as unknown,
  market: null as unknown,
  ndvi: null as unknown,
  officers: null as unknown,
  yieldInfo: null as unknown,
  credit: null as unknown,
}));

vi.mock('@/api/hooks', () => ({
  useFarm: () => mockState.farm,
  useRisk: () => mockState.risk,
  useMarketCrops: () => mockState.market,
  useFarmNdvi: () => mockState.ndvi,
  useOfficerContact: () => mockState.officers,
  useCropYield: () => mockState.yieldInfo,
  useCreditReadiness: () => mockState.credit,
}));

const q = (data: unknown) => ({ data, isPending: false, error: null, refetch: vi.fn() });

const farm: Farm = {
  id: 'farm-1',
  owner: 'user-1',
  ownerName: 'Karim Uddin',
  name: 'Karim Farm',
  location: { type: 'Point', coordinates: [89.37, 24.85] },
  district: 'Bogura',
  upazila: 'Shibganj',
  sizeInDecimal: 150,
  crop: { name: 'Rice', variety: 'BRRI dhan29', plantingDate: '2026-01-10', stage: 'vegetative' },
  crops: [
    {
      id: 'crop-1',
      name: 'Rice',
      variety: 'BRRI dhan29',
      areaValue: 100,
      areaUnit: 'decimal',
      plantingDate: '2026-01-10',
      stage: 'vegetative',
      expectedHarvestDate: '2026-05-01',
      nextTask: { type: 'fertilizer', date: '2026-12-20' },
    },
  ],
  soilType: 'Loam',
  soilTest: { ph: 6.5, testedAt: '2026-11-01', sourceNote: 'Upazila soil lab' },
  waterSource: 'Tube well',
  notes: null,
  assignedOfficer: 'officer-1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const marketSummary: MarketCropSummary = {
  key: 'rice',
  nameEn: 'Rice',
  nameBn: 'চাল',
  imageSlug: null,
  catalogKey: 'rice',
  latestPrice: {
    item: 'Rice (medium)',
    itemBn: 'চাল (মাঝারি)',
    low: 55,
    high: 60,
    currency: 'BDT',
    unit: 'kg',
    market: 'Dhaka',
    marketLevel: 'retail',
    priceDate: '2026-11-25',
    source: 'DAM',
    sourceUrl: 'https://example.com',
  },
  retailPrice: {
    item: 'Rice (medium)',
    itemBn: 'চাল (মাঝারি)',
    low: 55,
    high: 60,
    currency: 'BDT',
    unit: 'kg',
    market: 'Dhaka',
    marketLevel: 'retail',
    priceDate: '2026-11-25',
    source: 'DAM',
    sourceUrl: 'https://example.com',
  },
  wholesalePrice: {
    item: 'Rice (medium)',
    itemBn: 'চাল (মাঝারি)',
    low: 48,
    high: 54,
    currency: 'BDT',
    unit: 'kg',
    market: 'Dhaka',
    marketLevel: 'wholesale',
    priceDate: '2026-11-25',
    source: 'DAM',
    sourceUrl: 'https://example.com',
  },
  priceFormNote: null,
  demandNow: { level: 'high', note: { bn: '', en: '' } },
  hasEstimate: false,
};

function renderReport() {
  return render(
    <MemoryRouter initialEntries={['/app/farms/farm-1/report']}>
      <Routes>
        <Route path="/app/farms/:farmId/report" element={<FarmReportPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('FarmReportPage', () => {
  beforeEach(async () => {
    await changeAppLanguage('en');
    mockState.farm = q(farm);
    mockState.risk = q({
      farmId: 'farm-1',
      computedAt: '2026-12-11T00:00:00.000Z',
      risks: [
        {
          riskType: 'heavy_rain',
          level: 'moderate',
          score: 0.5,
          explanation: '',
          inputs: {},
          ruleVersion: '1',
          confidence: 'moderate',
          dataSources: [],
        },
      ],
    });
    mockState.market = q({ source: 'snapshot', retrievedAt: '', crops: [marketSummary] });
    mockState.ndvi = q({
      farmId: 'farm-1',
      available: true,
      reason: null,
      locationSource: 'gps',
      coordinates: { latitude: 24.85, longitude: 89.37 },
      observations: [{ date: '2026-11-15', ndvi: 0.62 }],
      composites: 1,
      meanNdvi: 0.62,
      trend: null,
      startDate: '2026-11-15',
      endDate: '2026-11-15',
      sourceName: 'MODIS MOD13Q1 NDVI (ORNL DAAC)',
      sourceUrl: null,
      retrievedAt: '2026-12-11T00:00:00.000Z',
    });
    mockState.officers = q([
      { id: 'officer-1', name: 'Officer Rahman', phone: '01700000000', assigned: true },
    ]);
    mockState.credit = q({
      farmId: 'farm-1',
      score: 55,
      maxScore: 100,
      band: 'developing',
      components: [
        { key: 'ledgerRecords', points: 15, maxPoints: 30, detail: { entries: 10, months: 3 } },
        { key: 'incomeRecords', points: 10, maxPoints: 20, detail: { incomeEntries: 3, net: 20000 } },
      ],
      computedAt: '2026-12-11T00:00:00.000Z',
    });
    mockState.yieldInfo = q({
      cropKey: 'rice',
      available: true,
      sourceYear: '2024-25',
      bandPercent: 20,
      methodNote: '',
      variants: [{ variantKey: 'boro', nameEn: 'Boro rice', nameBn: 'বোরো ধান', kgPerAcre: 1765 }],
      formNote: null,
      incomePrice: null,
    });
  });

  it('renders all sections with real data, source labels and disclaimer', () => {
    renderReport();
    expect(screen.getByText(/Farm report — Karim Farm/)).toBeInTheDocument();
    expect(screen.getByText('Karim Uddin')).toBeInTheDocument();
    expect(screen.getByText('Shibganj, Bogura')).toBeInTheDocument();
    expect(screen.getByText(/Rice \(BRRI dhan29\)/)).toBeInTheDocument();
    expect(screen.getByText(/Market: Rice \(medium\)/)).toBeInTheDocument();
    expect(screen.getByText(/not live prices/)).toBeInTheDocument();
    expect(screen.getByText(/Average yield \(Boro rice\): 1,765 kg\/acre \(BBS, 2024-25\)/)).toBeInTheDocument();
    expect(screen.getByText(/not a real forecast|আনুমানিক/)).toBeInTheDocument();
    expect(screen.getByText('Heavy rain')).toBeInTheDocument();
    expect(screen.getByText(/Rice — fertilizer application/)).toBeInTheDocument();
    expect(screen.getByText(/MODIS MOD13Q1/)).toBeInTheDocument();
    expect(screen.getByText('Officer Rahman')).toBeInTheDocument();
    expect(screen.getByText('Upazila soil lab')).toBeInTheDocument();
    expect(screen.getByText(/Credit-readiness score/)).toBeInTheDocument();
    expect(screen.getByText(/55 \/ 100/)).toBeInTheDocument();
    expect(screen.getByText(/not a loan decision/)).toBeInTheDocument();
    expect(screen.getByText(/agromind-climate-coach\.vercel\.app/)).toBeInTheDocument();
  });

  it('print button calls window.print', async () => {
    const printSpy = vi.fn();
    window.print = printSpy;
    const user = userEvent.setup();
    renderReport();
    await user.click(screen.getByRole('button', { name: /Download PDF \/ Print/ }));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('shows honest no-data states when sections are empty', () => {
    mockState.farm = q({ ...farm, crops: [], crop: { name: '', variety: null, plantingDate: null, stage: null }, sizeInDecimal: null, soilType: null, waterSource: null });
    mockState.risk = q({ farmId: 'farm-1', computedAt: null, risks: [] });
    mockState.market = q({ source: '', retrievedAt: '', crops: [] });
    mockState.ndvi = q({ available: false, reason: 'no_coordinates', observations: [], sourceName: 'MODIS' });
    mockState.officers = q([]);
    mockState.credit = q(undefined);
    renderReport();
    expect(screen.getAllByText('No data').length).toBeGreaterThanOrEqual(5);
  });

  it('matchMarketCrop matches by name and returns null for unknown crops', () => {
    expect(matchMarketCrop('Rice', [marketSummary])?.key).toBe('rice');
    expect(matchMarketCrop('চাল', [marketSummary])?.key).toBe('rice');
    expect(matchMarketCrop('Unknown crop', [marketSummary])).toBeNull();
    expect(matchMarketCrop('', [marketSummary])).toBeNull();
  });
});
