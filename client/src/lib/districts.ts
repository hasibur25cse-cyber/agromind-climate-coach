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
