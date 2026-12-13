import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import {
  ForecastUpstreamError,
  buildOpenMeteoUrl,
  clearForecastCache,
  findDistrictCentroid,
  getDistrictForecast,
  parseOpenMeteoDaily,
} from '../src/services/weatherForecast.js';

/** Shape of a real Open-Meteo daily response (values are a test fixture). */
const FIXTURE = {
  latitude: 23.81,
  longitude: 90.41,
  timezone: 'Asia/Dhaka',
  daily: {
    time: [
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
    ],
    precipitation_sum: [0, 0.2, 18.4, 42.1, 3.0, 0, null],
    precipitation_probability_max: [5, 20, 80, 95, 60, 10, null],
    temperature_2m_max: [28.1, 27.6, 26.2, 25.4, 26.8, 28.3, 28.9],
    temperature_2m_min: [16.2, 16.8, 18.1, 18.9, 17.5, 16.4, 15.9],
    wind_speed_10m_max: [11.2, 12.6, 18.9, 24.3, 15.1, 10.4, 9.8],
    wind_gusts_10m_max: [21.0, 24.5, 35.2, 48.9, 29.0, 19.8, null],
  },
};

function stubFetchOk(payload: unknown = FIXTURE) {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
    ok: true,
    status: 200,
    json: async () => payload,
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('parseOpenMeteoDaily', () => {
  it('parses 7 days verbatim, keeping nulls as null', () => {
    const days = parseOpenMeteoDaily(FIXTURE);
    expect(days).toHaveLength(7);
    expect(days[0]).toEqual({
      date: '2026-12-12',
      precipMm: 0,
      precipProb: 5,
      tempMax: 28.1,
      tempMin: 16.2,
      windMax: 11.2,
      windGustMax: 21.0,
    });
    // Gusts stay null when Open-Meteo provides none — never invented.
    expect(days[6].windGustMax).toBeNull();
    expect(days[3].precipMm).toBe(42.1);
    // A value Open-Meteo does not provide stays null — never invented.
    expect(days[6].precipMm).toBeNull();
    expect(days[6].precipProb).toBeNull();
  });

  it('rejects malformed payloads instead of presenting them as a forecast', () => {
    expect(() => parseOpenMeteoDaily(null)).toThrow(ForecastUpstreamError);
    expect(() => parseOpenMeteoDaily({})).toThrow(ForecastUpstreamError);
    expect(() => parseOpenMeteoDaily({ daily: { time: [] } })).toThrow(ForecastUpstreamError);
    expect(() =>
      parseOpenMeteoDaily({ daily: { time: ['2026-12-12'] } }),
    ).toThrow(ForecastUpstreamError);
    expect(() =>
      parseOpenMeteoDaily({
        daily: {
          time: ['not-a-date'],
          precipitation_sum: [0],
          precipitation_probability_max: [0],
          temperature_2m_max: [0],
          temperature_2m_min: [0],
          wind_speed_10m_max: [0],
        },
      }),
    ).toThrow(ForecastUpstreamError);
  });
});

describe('district resolution + URL', () => {
  it('resolves English and Bangla district names to a centroid', () => {
    const dhaka = findDistrictCentroid('Dhaka');
    expect(dhaka?.district).toBe('Dhaka');
    expect(dhaka?.coordinates.latitude).toBeGreaterThan(23);
    expect(findDistrictCentroid('ঢাকা')?.district).toBe('Dhaka');
    expect(findDistrictCentroid(' dhaka ')?.district).toBe('Dhaka');
    expect(findDistrictCentroid('Atlantis')).toBeUndefined();
    expect(findDistrictCentroid('')).toBeUndefined();
    expect(findDistrictCentroid(undefined)).toBeUndefined();
  });

  it('builds the Open-Meteo URL with the agreed variables', () => {
    const url = buildOpenMeteoUrl(23.81, 90.41);
    expect(url).toContain('https://api.open-meteo.com/v1/forecast?');
    expect(url).toContain('latitude=23.81');
    expect(url).toContain('longitude=90.41');
    expect(decodeURIComponent(url)).toContain(
      'daily=precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,wind_gusts_10m_max',
    );
    expect(decodeURIComponent(url)).toContain('timezone=Asia/Dhaka');
    expect(url).toContain('forecast_days=7');
  });
});

describe('GET /api/weather/forecast', () => {
  beforeEach(() => {
    clearForecastCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearForecastCache();
  });

  it('returns the labelled 7-day forecast for a known district', async () => {
    const fetchMock = stubFetchOk();

    const res = await request(app).get('/api/weather/forecast?district=Dhaka');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.source).toBe('Open-Meteo forecast');
    expect(typeof res.body.retrievedAt).toBe('string');
    expect(res.body.data.district).toBe('Dhaka');
    expect(res.body.data.districtBn).toBe('ঢাকা');
    expect(res.body.data.days).toHaveLength(7);
    expect(res.body.data.days[2]).toMatchObject({
      date: '2026-12-14',
      precipMm: 18.4,
      precipProb: 80,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('api.open-meteo.com');
  });

  it('accepts the Bangla district name', async () => {
    stubFetchOk();
    const res = await request(app).get(
      `/api/weather/forecast?district=${encodeURIComponent('ঢাকা')}`,
    );
    expect(res.status).toBe(200);
    expect(res.body.data.district).toBe('Dhaka');
  });

  it('caches within the TTL instead of refetching upstream', async () => {
    const fetchMock = stubFetchOk();
    await request(app).get('/api/weather/forecast?district=Dhaka');
    const res = await request(app).get('/api/weather/forecast?district=Dhaka');
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('answers 400 for an unknown or missing district', async () => {
    stubFetchOk();
    const unknown = await request(app).get('/api/weather/forecast?district=Atlantis');
    expect(unknown.status).toBe(400);
    expect(unknown.body.success).toBe(false);
    expect(unknown.body.error.code).toBe('UNKNOWN_DISTRICT');

    const missing = await request(app).get('/api/weather/forecast');
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('DISTRICT_REQUIRED');
  });

  it('answers an honest 502 when Open-Meteo fails — never a fabricated forecast', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      }),
    );
    const res = await request(app).get('/api/weather/forecast?district=Dhaka');
    expect(res.status).toBe(502);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('FORECAST_UNAVAILABLE');
    expect(res.body.data).toBeUndefined();
  });

  it('answers 502 on an upstream HTTP error or malformed payload', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })),
    );
    const httpError = await request(app).get('/api/weather/forecast?district=Dhaka');
    expect(httpError.status).toBe(502);

    clearForecastCache();
    stubFetchOk({ daily: { time: ['2026-12-12'] } });
    const malformed = await request(app).get('/api/weather/forecast?district=Dhaka');
    expect(malformed.status).toBe(502);
    expect(malformed.body.error.code).toBe('FORECAST_UNAVAILABLE');
  });

  it('service returns undefined for unknown districts without calling upstream', async () => {
    const fetchMock = stubFetchOk();
    await expect(getDistrictForecast('Atlantis')).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('identifies itself with a descriptive User-Agent', async () => {
    const fetchMock = stubFetchOk();
    await request(app).get('/api/weather/forecast?district=Dhaka');
    const init = fetchMock.mock.calls[0][1] as { headers: Record<string, string> };
    expect(init.headers['User-Agent']).toContain('AgroMind-Climate-Coach');
  });

  it('retries once after a 429 and succeeds', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls += 1;
      if (calls === 1) return { ok: false, status: 429, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => FIXTURE };
    });
    vi.stubGlobal('fetch', fetchMock);
    const res = await request(app).get('/api/weather/forecast?district=Dhaka');
    expect(res.status).toBe(200);
    expect(res.body.data.days).toHaveLength(7);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries once after a network error and succeeds', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error('network down');
      return { ok: true, status: 200, json: async () => FIXTURE };
    });
    vi.stubGlobal('fetch', fetchMock);
    const res = await request(app).get('/api/weather/forecast?district=Dhaka');
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('answers honest 502 after the retry also fails (exactly two attempts)', async () => {
    const fetchMock = vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await request(app).get('/api/weather/forecast?district=Dhaka');
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('FORECAST_UNAVAILABLE');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry a non-transient upstream 4xx', async () => {
    const fetchMock = vi.fn(async () => ({ ok: false, status: 400, json: async () => ({}) }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await request(app).get('/api/weather/forecast?district=Dhaka');
    expect(res.status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
