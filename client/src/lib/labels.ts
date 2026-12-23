/**
 * Language-pure labels for stored enum-like values (fix track D, issue 5).
 *
 * Root cause of the "loam in Bangla UI" bug: the farm wizard's datalist
 * stored the raw English token (`loam`, `tube_well`) and detail/report
 * pages rendered the stored string verbatim. Every known token now maps
 * through the i18n label maps (`soilTypes.*`, `waterSources.*`) in both
 * directions — a value typed in Bangla also renders in English UI.
 * Unknown free text the farmer typed themselves is shown as entered;
 * it is their own words, not an app enum.
 */

export const SOIL_TYPES = ['loam', 'clay', 'sandy', 'silt', 'other'] as const;
export type SoilType = (typeof SOIL_TYPES)[number];

export const WATER_SOURCES = ['rainfed', 'canal', 'tube_well', 'pond', 'river', 'other'] as const;
export type WaterSource = (typeof WATER_SOURCES)[number];

type Translate = (key: string) => string;

/** Spelling variants and Bangla spellings that mean a canonical token. */
const SOIL_ALIASES: Record<string, SoilType> = {
  loamy: 'loam',
  clayey: 'clay',
  silty: 'silt',
  'দোআঁশ': 'loam',
  'এঁটেল': 'clay',
  'বালু': 'sandy',
  'বেলে': 'sandy',
  'পলি': 'silt',
  'অন্যান্য': 'other',
};

const WATER_ALIASES: Record<string, WaterSource> = {
  rain_fed: 'rainfed',
  tubewell: 'tube_well',
  deep_tube_well: 'tube_well',
  shallow_tube_well: 'tube_well',
  'বৃষ্টিনির্ভর': 'rainfed',
  'খাল': 'canal',
  'নলকূপ': 'tube_well',
  'পুকুর': 'pond',
  'নদী': 'river',
  'অন্যান্য': 'other',
};

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function resolve<T extends string>(
  value: string | null | undefined,
  known: readonly T[],
  aliases: Record<string, T>,
): T | null {
  if (!value) return null;
  const trimmed = value.trim();
  if ((known as readonly string[]).includes(trimmed)) return trimmed as T;
  const normalized = normalize(trimmed);
  if ((known as readonly string[]).includes(normalized)) return normalized as T;
  return aliases[trimmed] ?? aliases[normalized] ?? null;
}

export function soilTypeLabel(
  t: Translate,
  value: string | null | undefined,
  fallback: string,
): string {
  if (!value?.trim()) return fallback;
  const token = resolve(value, SOIL_TYPES, SOIL_ALIASES);
  return token ? t(`soilTypes.${token}`) : value.trim();
}

export function waterSourceLabel(
  t: Translate,
  value: string | null | undefined,
  fallback: string,
): string {
  if (!value?.trim()) return fallback;
  const token = resolve(value, WATER_SOURCES, WATER_ALIASES);
  return token ? t(`waterSources.${token}`) : value.trim();
}

/** Season tokens used by archived crops; unknown values pass through. */
const SEASONS = ['kharif1', 'kharif2', 'rabi', 'boro', 'aus', 'aman'] as const;

export function seasonLabel(t: Translate, value: string | null | undefined): string {
  if (!value?.trim()) return '—';
  const normalized = normalize(value).replace(/_/g, '');
  if (normalized === 'kharif1' || normalized === 'kharif2' || normalized === 'rabi') {
    return t(`season.${normalized}`);
  }
  if (normalized === 'boro' || normalized === 'aus' || normalized === 'aman') {
    return t(`fertilizer.dose.seasonName.${normalized}`);
  }
  return value.trim();
}

/** Market price unit token (`kg`/`litre`) in the UI language; unknown
 * units pass through unchanged (they come from the verified board data). */
export function marketUnitLabel(unit: string, language: string): string {
  if (unit === 'litre') return language === 'en' ? 'litre' : 'লিটার';
  if (unit === 'kg') return language === 'en' ? 'kg' : 'কেজি';
  return unit;
}

export { SEASONS };
