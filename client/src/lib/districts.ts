import type { DistrictRef, UpazilaRef } from '@/api/types';

/**
 * District/upazila display helpers (Round 2, point 8):
 * - Labels are language-pure: Bangla UI shows only Bangla names, English UI
 *   shows only English names.
 * - Lists are sorted alphabetically by the *displayed* name, using the
 *   matching locale collation ('bn' for Bangla, 'en' for English).
 */

export type DistrictLang = 'bn' | 'en';

export function resolveDistrictLang(language: string | undefined): DistrictLang {
  return language === 'en' ? 'en' : 'bn';
}

export function districtLabel(
  district: Pick<DistrictRef, 'district' | 'districtBn'>,
  lang: DistrictLang,
): string {
  return lang === 'en' ? district.district : district.districtBn;
}

export function upazilaLabel(upazila: UpazilaRef, lang: DistrictLang): string {
  return lang === 'en' ? upazila.name : upazila.nameBn;
}

export function sortDistrictsByName(districts: DistrictRef[], lang: DistrictLang): DistrictRef[] {
  const locale = lang === 'en' ? 'en' : 'bn';
  return [...districts].sort((a, b) =>
    districtLabel(a, lang).localeCompare(districtLabel(b, lang), locale),
  );
}

export function sortUpazilasByName(upazilas: UpazilaRef[], lang: DistrictLang): UpazilaRef[] {
  const locale = lang === 'en' ? 'en' : 'bn';
  return [...upazilas].sort((a, b) =>
    upazilaLabel(a, lang).localeCompare(upazilaLabel(b, lang), locale),
  );
}

/** Find a district by canonical English name or Bangla name (any case). */
export function findDistrict(
  districts: DistrictRef[],
  value: string | null | undefined,
): DistrictRef | undefined {
  if (!value?.trim()) return undefined;
  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  return districts.find(
    (district) => district.district.toLowerCase() === lower || district.districtBn === trimmed,
  );
}

/**
 * Language-pure district display: a stored canonical/Bangla district name
 * renders in the UI language; unknown free text is shown as entered.
 */
export function localizedDistrictName(
  districts: DistrictRef[],
  value: string | null | undefined,
  lang: DistrictLang,
): string {
  if (!value?.trim()) return '';
  const found = findDistrict(districts, value);
  return found ? districtLabel(found, lang) : value.trim();
}

/** True when a stored district value is the selected canonical district. */
export function districtMatches(
  districts: DistrictRef[],
  stored: string | null | undefined,
  selectedCanonical: string,
): boolean {
  if (!selectedCanonical) return true;
  const found = findDistrict(districts, stored);
  if (found) return found.district === selectedCanonical;
  return (stored ?? '').trim().toLowerCase() === selectedCanonical.toLowerCase();
}
