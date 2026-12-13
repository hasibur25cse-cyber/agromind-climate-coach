import { CROP_INFO, CROP_LOOKUP } from '../data/cropLookup.js';

export interface ICropLookupEntry {
  crop: string;
  transplant: string;
  harvest: string;
}

export type SeasonKey = 'kharif1' | 'kharif2' | 'rabi';

export const SEASON_KEYS: SeasonKey[] = ['kharif1', 'kharif2', 'rabi'];

/**
 * Season for a date, using the same month rule as the Phase 2 crop-history
 * archive: Mar–Jun = Kharif 1, Jul–Oct = Kharif 2, Nov–Feb = Rabi.
 */
export function seasonKeyForDate(date: Date): SeasonKey {
  // Asia/Dhaka calendar month (server runs in UTC; the first 6 hours of
  // a Dhaka month were previously classified as the previous month).
  const month = Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', month: 'numeric' }).format(date),
  );
  if (month >= 3 && month <= 6) return 'kharif1';
  if (month >= 7 && month <= 10) return 'kharif2';
  return 'rabi';
}

function normalizeDistrictName(value: string): string {
  return value.toLowerCase().replace(/[^a-z]/g, '');
}

/**
 * App-side or common spellings that differ from the dataset's district names,
 * keyed by their normalised form. (The app's district list uses Chittagong,
 * Jhalokathi, Maulvibazar and Panchagarh; older data may carry Bogra/Barisal/
 * Comilla/Jessore.)
 */
const DISTRICT_ALIASES: Record<string, string> = {
  chittagong: 'Chattogram',
  jhalokathi: 'Jhallokati',
  maulvibazar: 'Moulvibazar',
  panchagarh: 'Panchagar',
  bogra: 'Bogura',
  barisal: 'Barishal',
  comilla: 'Cumilla',
  jessore: 'Jashore',
};

const CANONICAL_BY_NORMALIZED = new Map<string, string>();
for (const key of Object.keys(CROP_LOOKUP)) {
  const district = key.split('|')[0];
  CANONICAL_BY_NORMALIZED.set(normalizeDistrictName(district), district);
}

/** Resolve any reasonable district spelling to the dataset's canonical name. */
export function resolveDistrict(input: string): string | null {
  if (!input) return null;
  const normalized = normalizeDistrictName(input);
  if (CANONICAL_BY_NORMALIZED.has(normalized)) {
    return CANONICAL_BY_NORMALIZED.get(normalized)!;
  }
  const alias = DISTRICT_ALIASES[normalized];
  if (alias && CANONICAL_BY_NORMALIZED.has(normalizeDistrictName(alias))) {
    return alias;
  }
  return null;
}

export interface ICropRecommendationResult {
  matched: boolean;
  district: string | null;
  season: SeasonKey;
  crops: ICropLookupEntry[];
}

/**
 * District + season crop recommendations from the verified lookup.
 * When no season is given, the season of the current date is used.
 * Unknown districts return matched: false with an empty crop list so callers
 * can show an honest "no data" message instead of guessing.
 */
export function recommendCrops(options: {
  district: string;
  season?: SeasonKey;
  now?: Date;
}): ICropRecommendationResult {
  const season = options.season ?? seasonKeyForDate(options.now ?? new Date());
  const district = resolveDistrict(options.district);
  if (!district) {
    return { matched: false, district: null, season, crops: [] };
  }
  const names = CROP_LOOKUP[`${district}|${season}`] ?? [];
  const crops = names.map((crop) => ({
    crop,
    transplant: CROP_INFO[crop]?.transplant ?? '',
    harvest: CROP_INFO[crop]?.harvest ?? '',
  }));
  return { matched: crops.length > 0, district, season, crops };
}
