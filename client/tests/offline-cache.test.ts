import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isOfflineError,
  latestOfflineSavedAt,
  loadOfflineEntry,
  saveOfflineEntry,
  withOfflineFallback,
} from '@/lib/offlineCache';
import { ApiError } from '@/lib/api';

describe('offline cache', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('round-trips an entry with a timestamp', () => {
    saveOfflineEntry('farms:1:all', { items: [1, 2] });
    const entry = loadOfflineEntry<{ items: number[] }>('farms:1:all');
    expect(entry?.data).toEqual({ items: [1, 2] });
    expect(typeof entry?.savedAt).toBe('string');
    expect(loadOfflineEntry('missing')).toBeNull();
  });

  it('returns the newest savedAt across entries', () => {
    saveOfflineEntry('a', 1);
    const first = latestOfflineSavedAt();
    expect(first).not.toBeNull();
    saveOfflineEntry('b', 2);
    expect(latestOfflineSavedAt()! >= first!).toBe(true);
  });

  it('falls back to the cached copy only on network errors', async () => {
    saveOfflineEntry('risk:f1', { risks: [] });
    const fromCache = await withOfflineFallback('risk:f1', () =>
      Promise.reject(new ApiError('offline', 0, 'NETWORK_ERROR')),
    );
    expect(fromCache).toEqual({ risks: [] });

    await expect(
      withOfflineFallback('risk:f1', () => Promise.reject(new ApiError('bad', 500, 'SERVER_ERROR'))),
    ).rejects.toThrow('bad');
  });

  it('caches fresh data on success', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true });
    const data = await withOfflineFallback('advice:f1', fetcher);
    expect(data).toEqual({ ok: true });
    expect(loadOfflineEntry('advice:f1')?.data).toEqual({ ok: true });
  });

  it('classifies network errors', () => {
    expect(isOfflineError(new ApiError('x', 0, 'NETWORK_ERROR'))).toBe(true);
    expect(isOfflineError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isOfflineError(new ApiError('x', 404, 'NOT_FOUND'))).toBe(false);
    expect(isOfflineError(new Error('other'))).toBe(false);
  });
});
