/**
 * Data-freshness labelling: how long ago a payload was fetched, and
 * whether it is old enough to warn about. Pure functions so the badge
 * logic is unit-testable without rendering.
 */

export type FreshnessAge =
  | { unit: 'justNow' }
  | { unit: 'minutes'; count: number }
  | { unit: 'hours'; count: number }
  | { unit: 'days'; count: number };

/** Weather/forecast data older than this is flagged stale. */
export const STALE_AFTER_MS = 6 * 60 * 60 * 1000;

export function freshnessAge(fetchedAt: string | Date, now: Date = new Date()): FreshnessAge | null {
  const fetched = fetchedAt instanceof Date ? fetchedAt : new Date(fetchedAt);
  const diffMs = now.getTime() - fetched.getTime();
  if (!Number.isFinite(diffMs)) return null;
  if (diffMs < 60_000) return { unit: 'justNow' };
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) return { unit: 'minutes', count: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { unit: 'hours', count: hours };
  return { unit: 'days', count: Math.floor(hours / 24) };
}

export function isStale(
  fetchedAt: string | Date,
  now: Date = new Date(),
  staleAfterMs: number = STALE_AFTER_MS,
): boolean {
  const fetched = fetchedAt instanceof Date ? fetchedAt : new Date(fetchedAt);
  const diffMs = now.getTime() - fetched.getTime();
  return Number.isFinite(diffMs) && diffMs > staleAfterMs;
}
