import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FarmNdviCard, ndviBand, ndviChartData } from '@/pages/app/FarmNdviCard';
import { changeAppLanguage } from '@/i18n';
import type { FarmNdvi } from '@/api/types';

const mockState = vi.hoisted(() => ({
  current: null as unknown,
  calls: [] as Array<[string, boolean]>,
}));

vi.mock('@/api/hooks', () => ({
  useFarmNdvi: (farmId: string, enabled: boolean) => {
    mockState.calls.push([farmId, enabled]);
    return mockState.current;
  },
}));

const availableData: FarmNdvi = {
  farmId: 'farm-1',
  available: true,
  reason: null,
  locationSource: 'gps',
  coordinates: { latitude: 24.85, longitude: 89.37 },
  observations: [
    { date: '2026-10-01', ndvi: 0.42 },
    { date: '2026-10-17', ndvi: 0.51 },
    { date: '2026-11-15', ndvi: 0.62 },
  ],
  composites: 3,
  meanNdvi: 0.52,
  trend: 0.01,
  startDate: '2026-10-01',
  endDate: '2026-11-15',
  sourceName: 'MODIS MOD13Q1 NDVI (ORNL DAAC)',
  sourceUrl: 'https://modis.ornl.gov/rst/api/v1/MOD13Q1/subset?example',
  retrievedAt: '2026-12-11T00:00:00.000Z',
};

function queryState(data: FarmNdvi | undefined, extra: Record<string, unknown> = {}) {
  return { data, isPending: false, error: null, refetch: vi.fn(), ...extra };
}

describe('FarmNdviCard', () => {
  beforeEach(async () => {
    await changeAppLanguage('en');
    mockState.calls = [];
    mockState.current = queryState(availableData);
  });

  it('is collapsed by default and does not fetch until expanded', async () => {
    const user = userEvent.setup();
    render(<FarmNdviCard farmId="farm-1" />);

    expect(screen.getByText("Your farm's greenness from satellite")).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /NDVI greenness/ })).not.toBeInTheDocument();
    expect(mockState.calls).toContainEqual(['farm-1', false]);

    await user.click(screen.getByRole('button', { name: /greenness from satellite/ }));

    expect(mockState.calls).toContainEqual(['farm-1', true]);
    expect(screen.getByRole('img', { name: /NDVI greenness/ })).toBeInTheDocument();
  });

  it('shows the latest value, its band, the band legend and the source', async () => {
    const user = userEvent.setup();
    render(<FarmNdviCard farmId="farm-1" />);
    await user.click(screen.getByRole('button', { name: /greenness from satellite/ }));

    expect(screen.getByText(/Latest greenness/)).toBeInTheDocument();
    expect(screen.getByText('0.62')).toBeInTheDocument();
    // Latest value 0.62 is in the "good" band; all three bands are explained.
    expect(screen.getAllByText(/Good greenness/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Low greenness/)).toBeInTheDocument();
    expect(screen.getByText(/Moderate greenness/)).toBeInTheDocument();
    expect(screen.getByText(/MODIS MOD13Q1 NDVI \(ORNL DAAC\)/)).toBeInTheDocument();
    expect(screen.getByText(/gaps are never filled in/)).toBeInTheDocument();
    // GPS-located farm: no district-centre caveat.
    expect(screen.queryByText(/district centre point/)).not.toBeInTheDocument();
  });

  it('labels district-centre locations honestly', async () => {
    const user = userEvent.setup();
    mockState.current = queryState({ ...availableData, locationSource: 'district' });
    render(<FarmNdviCard farmId="farm-1" />);
    await user.click(screen.getByRole('button', { name: /greenness from satellite/ }));

    expect(screen.getByText(/district centre point/)).toBeInTheDocument();
  });

  it('shows an honest empty state with retry when MODIS is unavailable', async () => {
    const user = userEvent.setup();
    mockState.current = queryState({
      ...availableData,
      available: false,
      reason: 'upstream_unavailable',
      observations: [],
      composites: 0,
      meanNdvi: null,
    });
    render(<FarmNdviCard farmId="farm-1" />);
    await user.click(screen.getByRole('button', { name: /greenness from satellite/ }));

    expect(screen.getByText('No satellite measurement available')).toBeInTheDocument();
    expect(screen.getByText(/could not be fetched from the satellite data server/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /NDVI greenness/ })).not.toBeInTheDocument();
  });

  it('explains missing coordinates without a retry button', async () => {
    const user = userEvent.setup();
    mockState.current = queryState({
      ...availableData,
      available: false,
      reason: 'no_coordinates',
      coordinates: null,
      observations: [],
      composites: 0,
      meanNdvi: null,
    });
    render(<FarmNdviCard farmId="farm-1" />);
    await user.click(screen.getByRole('button', { name: /greenness from satellite/ }));

    expect(screen.getByText(/no location coordinates/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
  });
});

describe('ndviBand', () => {
  it('maps values to the plain-language bands', () => {
    expect(ndviBand(0)).toBe('low');
    expect(ndviBand(0.34)).toBe('low');
    expect(ndviBand(0.35)).toBe('medium');
    expect(ndviBand(0.55)).toBe('medium');
    expect(ndviBand(0.56)).toBe('good');
    expect(ndviBand(0.9)).toBe('good');
  });
});

describe('ndviChartData', () => {
  it('keeps 16-day composites connected and breaks the line over cloud gaps', () => {
    const rows = ndviChartData(
      [
        { date: '2026-10-01', ndvi: 0.42 },
        { date: '2026-10-17', ndvi: 0.51 },
        // 29-day gap: a composite is missing and must stay a gap.
        { date: '2026-11-15', ndvi: 0.62 },
      ],
      'en',
    );
    expect(rows.map((row) => row.ndvi)).toEqual([0.42, 0.51, null, 0.62]);
  });
});
