import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardForecastCard } from '@/pages/app/DashboardForecastCard';
import { changeAppLanguage } from '@/i18n';
import type { DistrictForecast } from '@/api/types';

const mockState = vi.hoisted(() => ({
  forecast: null as unknown,
  districts: null as unknown,
}));

vi.mock('@/api/hooks', () => ({
  useWeatherForecast: () => mockState.forecast,
  useDistricts: () => mockState.districts,
}));

const FORECAST: DistrictForecast = {
  source: 'Open-Meteo forecast',
  retrievedAt: '2026-12-11T17:00:00.000Z',
  district: 'Dhaka',
  districtBn: 'ঢাকা',
  days: [
    { date: '2026-12-12', precipMm: 0, precipProb: 5, tempMax: 28.1, tempMin: 16.2, windMax: 11.2 },
    { date: '2026-12-13', precipMm: 0.2, precipProb: 20, tempMax: 27.6, tempMin: 16.8, windMax: 12.6 },
    { date: '2026-12-14', precipMm: 18.4, precipProb: 80, tempMax: 26.2, tempMin: 18.1, windMax: 18.9 },
    { date: '2026-12-15', precipMm: 42.1, precipProb: 95, tempMax: 25.4, tempMin: 18.9, windMax: 24.3 },
    { date: '2026-12-16', precipMm: 3, precipProb: 60, tempMax: 26.8, tempMin: 17.5, windMax: 15.1 },
    { date: '2026-12-17', precipMm: 0, precipProb: 10, tempMax: 28.3, tempMin: 16.4, windMax: 10.4 },
    { date: '2026-12-18', precipMm: null, precipProb: null, tempMax: 28.9, tempMin: 15.9, windMax: 9.8 },
  ],
};

const DISTRICTS = {
  data: {
    source: 'test',
    retrievedAt: '2026-12-11',
    districts: [
      { division: 'Dhaka', district: 'Dhaka', districtBn: 'ঢাকা', coordinates: { latitude: 23.81, longitude: 90.41 }, upazilas: [] },
      { division: 'Khulna', district: 'Khulna', districtBn: 'খুলনা', coordinates: { latitude: 22.85, longitude: 89.55 }, upazilas: [] },
    ],
  },
  isPending: false,
  error: null,
};

describe('DashboardForecastCard (আগামী ৭ দিনের আবহাওয়া)', () => {
  beforeEach(async () => {
    await changeAppLanguage('en');
    mockState.forecast = { data: FORECAST, isPending: false, error: null };
    mockState.districts = DISTRICTS;
  });

  it('shows 7 labelled forecast days with rain, chance, temperatures and source', () => {
    render(<DashboardForecastCard initialDistrict="Dhaka" />);

    expect(screen.getByText('Weather for the next 7 days')).toBeInTheDocument();
    expect(screen.getByText(/Forecast — for planning/)).toBeInTheDocument();
    expect(screen.getByText('Today')).toBeInTheDocument();
    expect(screen.getByText('18.4 mm')).toBeInTheDocument();
    expect(screen.getByText('80% chance of rain')).toBeInTheDocument();
    expect(screen.getAllByText(/28°/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Source: Open-Meteo forecast/)).toBeInTheDocument();
    // District picker offers the districts for switching.
    expect(screen.getByLabelText('District')).toHaveValue('Dhaka');
    expect(screen.getByRole('option', { name: 'Khulna' })).toBeInTheDocument();
  });

  it('does not show the heavy-rain hint when heavy rain is beyond two days', () => {
    render(<DashboardForecastCard initialDistrict="Dhaka" />);
    // 18.4mm is on day 3 — outside the two-day action window.
    expect(screen.queryByText(/Delay fertilizer and spraying/)).toBeNull();
  });

  it('shows the FRG-consistent hint when heavy rain is due within two days', () => {
    mockState.forecast = {
      data: {
        ...FORECAST,
        days: FORECAST.days.map((day, index) =>
          index === 1 ? { ...day, precipMm: 25, precipProb: 90 } : day,
        ),
      },
      isPending: false,
      error: null,
    };
    render(<DashboardForecastCard initialDistrict="Dhaka" />);
    expect(screen.getByText(/Delay fertilizer and spraying/)).toBeInTheDocument();
  });

  it('renders in Bangla when the UI language is Bangla', async () => {
    await changeAppLanguage('bn');
    render(<DashboardForecastCard initialDistrict="Dhaka" />);

    expect(screen.getByText('আগামী ৭ দিনের আবহাওয়া')).toBeInTheDocument();
    expect(screen.getByText('আজ')).toBeInTheDocument();
    expect(screen.getByText(/সূত্র: Open-Meteo পূর্বাভাস/)).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'খুলনা' })).toBeInTheDocument();
  });

  it('shows a skeleton while loading', () => {
    mockState.forecast = { data: undefined, isPending: true, error: null };
    render(<DashboardForecastCard initialDistrict="Dhaka" />);
    expect(screen.getByText('Loading the weather forecast…')).toBeInTheDocument();
  });

  it('falls back to fetching Open-Meteo directly when the server request fails', async () => {
    mockState.forecast = { data: undefined, isPending: false, error: new Error('502') };
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({
        daily: {
          time: FORECAST.days.map((day) => day.date),
          precipitation_sum: FORECAST.days.map((day) => day.precipMm),
          precipitation_probability_max: FORECAST.days.map((day) => day.precipProb),
          temperature_2m_max: FORECAST.days.map((day) => day.tempMax),
          temperature_2m_min: FORECAST.days.map((day) => day.tempMin),
          wind_speed_10m_max: FORECAST.days.map((day) => day.windMax),
          wind_gusts_10m_max: FORECAST.days.map((day) => (day.windMax ?? 0) + 20),
        },
      }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    render(<DashboardForecastCard initialDistrict="Dhaka" />);

    // '18.4 mm' only exists in the loaded card (the skeleton shares the title).
    expect(await screen.findByText('18.4 mm')).toBeInTheDocument();
    expect(screen.getByText('Weather for the next 7 days')).toBeInTheDocument();
    // Same source label — the fallback is the same Open-Meteo forecast.
    expect(screen.getByText(/Source: Open-Meteo forecast/)).toBeInTheDocument();
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('api.open-meteo.com');
    expect(url).toContain('latitude=23.81');
    expect(url).toContain('longitude=90.41');
  });

  it('shows an honest unavailable state with retry when server and browser fallback both fail', async () => {
    mockState.forecast = { data: undefined, isPending: false, error: new Error('502') };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      }),
    );
    render(<DashboardForecastCard initialDistrict="Dhaka" />);
    // Fix 2026-12-13: no silent hide — honest unavailable + retry, and
    // the wind card renders its own unavailable state.
    expect(await screen.findByText('Weather forecast unavailable right now')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByText('Storm wind / cyclone impact')).toBeInTheDocument();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });
});
