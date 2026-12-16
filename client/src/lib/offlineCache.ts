import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';

/**
 * Last-good-response cache for offline use (Phase 4, package D).
 *
 * Successful GET responses for the farmer's farms, risk, advice and weather
 * are stored in localStorage with a timestamp. When the network is
 * unreachable, the data hooks fall back to the stored copy so the farmer can
 * still read their farm information offline. Writes (POST/PATCH) are never
 * cached or replayed.
 */

const PREFIX = 'agromind-offline:';

export interface OfflineEntry<T> {
  savedAt: string;
  data: T;
}

export function saveOfflineEntry<T>(key: string, data: T): void {
  try {
    const entry: OfflineEntry<T> = { savedAt: new Date().toISOString(), data };
    localStorage.setItem(PREFIX + key, JSON.stringify(entry));
  } catch {
    // Storage full or unavailable (private mode) — offline cache is best-effort.
  }
}

export function loadOfflineEntry<T>(key: string): OfflineEntry<T> | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineEntry<T>;
    if (!parsed || typeof parsed.savedAt !== 'string' || !('data' in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Newest savedAt across all offline entries, or null when nothing is cached yet. */
export function latestOfflineSavedAt(): string | null {
  let latest: string | null = null;
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key || !key.startsWith(PREFIX)) continue;
      const entry = loadOfflineEntry<unknown>(key.slice(PREFIX.length));
      if (entry && (!latest || entry.savedAt > latest)) latest = entry.savedAt;
    }
  } catch {
    return latest;
  }
  return latest;
}

export function isOfflineError(error: unknown): boolean {
  // A TIMEOUT means the server is reachable but slow (e.g. cold start):
  // serving the stale cached copy silently would show old farm/risk data
  // as if fresh. Only a genuine network failure falls back to cache.
  if (error instanceof ApiError) return error.code === 'NETWORK_ERROR';
  return error instanceof TypeError;
}

/** Drop every cached entry (logout / account switch: never leak one farmer's data to the next). */
export function clearOfflineCache(): void {
  try {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key && key.startsWith(PREFIX)) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Storage unavailable — nothing cached to clear.
  }
}

/** Run a fetch; on a network failure, fall back to the last cached copy when one exists. */
export async function withOfflineFallback<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  try {
    const data = await fetcher();
    saveOfflineEntry(key, data);
    return data;
  } catch (error) {
    if (isOfflineError(error)) {
      const cached = loadOfflineEntry<T>(key);
      if (cached) return cached.data;
    }
    throw error;
  }
}

/** Reactive online/offline status for the offline banner. */
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}
