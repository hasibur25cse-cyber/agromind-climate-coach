import { BANGLADESH_DISTRICTS } from '../data/districts.js';

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface ResolvedDistrict {
  canonical: string;
  bangla?: string;
  matched: boolean;
}

/**
 * Resolve a free-text district value to the canonical English district name
 * used by farm onboarding. Matching is case-insensitive, whitespace-normalized
 * and also accepts the Bangla district name from `/api/geo/districts`.
 */
export function resolveDistrict(input?: string | null): ResolvedDistrict | undefined {
  if (typeof input !== 'string') return undefined;
  const trimmed = input.trim();
  if (!trimmed) return undefined;

  const normalized = normalize(trimmed);
  const found = BANGLADESH_DISTRICTS.find(
    (district) =>
      normalize(district.district) === normalized || district.districtBn.trim() === trimmed,
  );

  if (found) {
    return { canonical: found.district, bangla: found.districtBn, matched: true };
  }

  return { canonical: trimmed, matched: false };
}

/**
 * Build Mongo conditions that match a district regardless of letter case,
 * surrounding whitespace or Bangla spelling. Returns [] when no value is given.
 */
export function districtMatchClauses(input?: string | null): Record<string, unknown>[] {
  const resolved = resolveDistrict(input);
  if (!resolved) return [];

  const clauses: Record<string, unknown>[] = [
    { district: { $regex: `^\\s*${escapeRegex(resolved.canonical)}\\s*$`, $options: 'i' } },
  ];

  if (resolved.bangla && resolved.bangla !== resolved.canonical) {
    clauses.push({ district: resolved.bangla });
  }

  return clauses;
}

export function districtsMatch(a?: string | null, b?: string | null): boolean {
  const left = resolveDistrict(a);
  const right = resolveDistrict(b);
  if (!left || !right) return false;
  return normalize(left.canonical) === normalize(right.canonical);
}
