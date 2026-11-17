import { describe, expect, it } from 'vitest';
import {
  NASA_POWER_FIRST_DAY,
  addDays,
  daysBetween,
  getDailyHistory,
  getWeatherChunked,
  getWeatherRange,
  isValidIsoDate,
  locationKey,
  WeatherServiceError,
} from '../src/services/nasaPower.js';

describe('NASA POWER date and location guards', () => {
  it('accepts only real ISO calendar dates', () => {
    expect(isValidIsoDate('1981-01-01')).toBe(true);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2023-02-29')).toBe(false);
    expect(isValidIsoDate('1981-1-1')).toBe(false);
  });

  it('rounds coordinates to the documented ~1.1 km cache key', () => {
    expect(locationKey(23.804, 90.401)).toBe('23.80,90.40');
    expect(locationKey(23.796, 90.399)).toBe('23.80,90.40');
  });

  it('handles date arithmetic across month and year boundaries', () => {
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2023-02-28', 1)).toBe('2023-03-01');
    expect(daysBetween('2024-02-28', '2024-03-01')).toBe(2);
  });

  it('rejects history before the verified NASA POWER start date', async () => {
    await expect(
      getDailyHistory({
        latitude: 23.8,
        longitude: 90.4,
        startDate: '1979-01-01',
        endDate: '1980-01-01',
      }),
    ).rejects.toMatchObject({
      code: 'DATE_BEFORE_NASA_POWER_START',
      statusCode: 400,
    });
    expect(NASA_POWER_FIRST_DAY).toBe('1981-01-01');
  });

  it('rejects chunked and interactive ranges before 1981 without calling NASA', async () => {
    const beforeStart = {
      latitude: 23.8,
      longitude: 90.4,
      startDate: '1980-12-02',
      endDate: '1981-01-31',
    };

    await expect(getWeatherChunked(beforeStart)).rejects.toBeInstanceOf(WeatherServiceError);
    await expect(getWeatherChunked(beforeStart)).rejects.toMatchObject({
      code: 'DATE_BEFORE_NASA_POWER_START',
    });
    await expect(getWeatherRange(beforeStart)).rejects.toMatchObject({
      code: 'DATE_BEFORE_NASA_POWER_START',
    });
  });
});
