import { BANGLADESH_DISTRICTS } from '../data/districts.js';

/**
 * District name resolution (fixes #21/#22/#24).
 *
 * Root cause: district was free text at registration and farm creation,
 * and matching only understood the exact canonical English or Bangla
 * spelling. An officer registered as "Bogra" / "Barisal" / "Comilla" /
 * "Chattogram" (old or new spellings) never matched farms stored as
 * Bogura / Barishal / Cumilla / Chittagong — their area looked empty and
 * farmer messages never reached them. Aliases below map every common
 * spelling to the canonical name in `data/districts.ts`, matching is
 * case/whitespace/punctuation-insensitive, and match clauses cover the
 * canonical, Bangla and alias spellings so legacy rows still match.
 */

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Punctuation-insensitive key: "Cox's Bazar" ≡ "CoxsBazar" ≡ "cox bazar". */
function compact(value: string): string {
  return value.toLowerCase().replace(/[^a-z]/g, '');
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Common/legacy spellings → canonical district name (compact keys). */
const DISTRICT_ALIASES: Record<string, string> = {
  bogra: 'Bogura',
  barisal: 'Barishal',
  comilla: 'Cumilla',
  jessore: 'Jashore',
  chattogram: 'Chittagong',
  jhallokati: 'Jhalokathi',
  maulvibazar: 'Moulvibazar',
  panchagar: 'Panchagarh',
  coxsbazar: 'CoxsBazar',
  chapainawabganj: 'Chapai Nawabganj',
  nawabganj: 'Chapai Nawabganj',
  netrokona: 'Netrakona',
  brahmanbaria: 'Brahmanbaria',
  khagrachari: 'Khagrachhari',
  lakshmipur: 'Lakshmipur',
  narshingdi: 'Narsingdi',
  shariatpur: 'Shariatpur',
  jhenaidah: 'Jhenaidah',
  satkhira: 'Satkhira',
};

/** Alias spellings (display form) per canonical district, for match clauses. */
const ALIASES_BY_CANONICAL: Record<string, string[]> = {
  Bogura: ['Bogra'],
  Barishal: ['Barisal'],
  Cumilla: ['Comilla'],
  Jashore: ['Jessore'],
  Chittagong: ['Chattogram'],
  Jhalokathi: ['Jhallokati'],
  Moulvibazar: ['Maulvibazar'],
  Panchagarh: ['Panchagar'],
  CoxsBazar: ["Cox's Bazar", 'Cox Bazar'],
  'Chapai Nawabganj': ['Chapainawabganj', 'Nawabganj'],
  Netrakona: ['Netrokona'],
  Khagrachhari: ['Khagrachari'],
  Narsingdi: ['Narshingdi'],
};

export interface ResolvedDistrict {
  canonical: string;
  bangla?: string;
  matched: boolean;
}

/**
 * Resolve a free-text district value to the canonical English district name
 * used by farm onboarding. Accepts case/whitespace/punctuation variants,
 * the Bangla district name, and common legacy spellings (Bogra, Barisal…).
 */
export function resolveDistrict(input?: string | null): ResolvedDistrict | undefined {
  if (typeof input !== 'string') return undefined;
  const trimmed = input.trim();
  if (!trimmed) return undefined;

  const normalized = normalize(trimmed);
  const compacted = compact(trimmed);
  const aliasTarget = DISTRICT_ALIASES[compacted];

  const found = BANGLADESH_DISTRICTS.find(
    (district) =>
      normalize(district.district) === normalized ||
      compact(district.district) === compacted ||
      district.districtBn.trim() === trimmed ||
      (aliasTarget !== undefined && district.district === aliasTarget),
  );

  if (found) {
    return { canonical: found.district, bangla: found.districtBn, matched: true };
  }

  return { canonical: trimmed, matched: false };
}

/**
 * Mongo conditions matching a district field regardless of spelling
 * variant (canonical / Bangla / legacy alias, any case or padding).
 * Returns [] when no value is given.
 */
export function districtFieldClauses(
  field: string,
  input?: string | null,
): Record<string, unknown>[] {
  const resolved = resolveDistrict(input);
  if (!resolved) return [];

  const spellings = new Set<string>([resolved.canonical]);
  if (resolved.bangla) spellings.add(resolved.bangla);
  for (const alias of ALIASES_BY_CANONICAL[resolved.canonical] ?? []) spellings.add(alias);
  // Keep the caller's own spelling too (covers unlisted legacy variants).
  if (typeof input === 'string' && input.trim()) spellings.add(input.trim());

  return [...spellings].map((spelling) => ({
    [field]: { $regex: `^\\s*${escapeRegex(spelling)}\\s*$`, $options: 'i' },
  }));
}

export function districtMatchClauses(input?: string | null): Record<string, unknown>[] {
  return districtFieldClauses('district', input);
}

export function districtsMatch(a?: string | null, b?: string | null): boolean {
  const left = resolveDistrict(a);
  const right = resolveDistrict(b);
  if (!left || !right) return false;
  return compact(left.canonical) === compact(right.canonical);
}
