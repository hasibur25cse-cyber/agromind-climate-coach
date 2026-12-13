import { describe, expect, it } from 'vitest';
import bn from '@/i18n/bn.json';
import en from '@/i18n/en.json';
import { seasonLabel, soilTypeLabel, waterSourceLabel } from '@/lib/labels';
import { districtMatches, localizedDistrictName } from '@/lib/districts';
import type { DistrictRef } from '@/api/types';

/**
 * Language purity (fix track D, issue 5): enum/label maps must render
 * pure Bangla in the Bangla UI and pure English in the English UI — a raw
 * stored token such as `loam` or `tube_well` must never be the label.
 * Proper-name acronyms that are part of a verified term (IPM, NDVI, FAO)
 * are the only Latin allowed inside a Bangla label.
 */
const LABEL_MAPS = [
  'soilTypes',
  'waterSources',
  'riskType',
  'riskLevel',
  'cropStage',
  'roles',
  'careType',
  'cropTask',
  'season',
  'confidence',
  'units',
  'verification',
  'ledger.categories',
  'marketplace.tabs',
  'marketplace.status',
  'fertilizer.status',
  'fertilizer.condition',
  'fertilizer.lcc.status',
  'fertilizer.dose.soil',
  'fertilizer.dose.seasonName',
  'credit.band',
  'sustainability.band',
  'sustainability.practice',
  'rotation.priorityOption',
  'rotation.machineryOption',
  'rotation.outcome',
  'rotation.scorecard.axes',
  'rotation.scorecard.status',
  'admin.dashboard.auditAction',
  'admin.dashboard.auditEntity',
] as const;

const ALLOWED_LATIN = /\b(IPM|NDVI|FAO|Kc)\b/g;
const BANGLA = /[\u0980-\u09FF]/;

function atPath(root: unknown, path: string): Record<string, string> {
  let current: unknown = root;
  for (const part of path.split('.')) {
    current = (current as Record<string, unknown>)[part];
  }
  return current as Record<string, string>;
}

function translator(root: unknown) {
  return (key: string): string => {
    const parts = key.split('.');
    let current: unknown = root;
    for (const part of parts) current = (current as Record<string, unknown>)?.[part];
    return typeof current === 'string' ? current : key;
  };
}

describe('language purity of enum label maps', () => {
  for (const path of LABEL_MAPS) {
    it(`${path}: bn pure Bangla, en pure English, same keys`, () => {
      const bnMap = atPath(bn, path);
      const enMap = atPath(en, path);
      expect(Object.keys(bnMap).sort()).toEqual(Object.keys(enMap).sort());
      for (const [token, label] of Object.entries(bnMap)) {
        expect(label, `${path}.${token} bn`).not.toContain(token);
        expect(label.replace(ALLOWED_LATIN, ''), `${path}.${token} bn latin`).not.toMatch(
          /[A-Za-z]/,
        );
        expect(label, `${path}.${token} bn script`).toMatch(BANGLA);
      }
      for (const [token, label] of Object.entries(enMap)) {
        expect(label, `${path}.${token} en bangla`).not.toMatch(BANGLA);
        expect(label, `${path}.${token} en raw token`).not.toContain('_');
        if (token.includes('_')) {
          expect(label.toLowerCase(), `${path}.${token} en`).not.toBe(token);
        }
      }
    });
  }

  it('soil/water stored tokens render localized in both directions', () => {
    const tBn = translator(bn);
    const tEn = translator(en);
    expect(soilTypeLabel(tBn, 'loam', '—')).toBe('দোআঁশ');
    expect(soilTypeLabel(tBn, 'clay', '—')).toBe('এঁটেল');
    expect(soilTypeLabel(tEn, 'loam', '—')).toBe('Loam');
    expect(soilTypeLabel(tEn, 'দোআঁশ', '—')).toBe('Loam');
    expect(waterSourceLabel(tBn, 'tube_well', '—')).toBe('নলকূপ');
    expect(waterSourceLabel(tEn, 'নলকূপ', '—')).toBe('Tube well');
    expect(soilTypeLabel(tBn, null, 'তথ্য নেই')).toBe('তথ্য নেই');
    // The farmer's own free text is shown as entered, never translated away.
    expect(soilTypeLabel(tBn, 'আমার নিজের মাটি', '—')).toBe('আমার নিজের মাটি');
  });

  it('season tokens render localized', () => {
    expect(seasonLabel(translator(bn), 'rabi')).toBe('রবি');
    expect(seasonLabel(translator(en), 'kharif1')).toBe('Kharif-1');
    expect(seasonLabel(translator(bn), 'boro')).toBe('বোরো');
  });

  it('district names render in the UI language and match canonically', () => {
    const districts = [
      {
        division: 'Rajshahi',
        district: 'Bogura',
        districtBn: 'বগুড়া',
        coordinates: { latitude: 24.85, longitude: 89.37 },
        upazilas: [],
      },
    ] as DistrictRef[];
    expect(localizedDistrictName(districts, 'Bogura', 'bn')).toBe('বগুড়া');
    expect(localizedDistrictName(districts, 'বগুড়া', 'en')).toBe('Bogura');
    expect(districtMatches(districts, 'বগুড়া', 'Bogura')).toBe(true);
    expect(districtMatches(districts, 'Khulna', 'Bogura')).toBe(false);
    expect(districtMatches(districts, 'Khulna', '')).toBe(true);
  });
});
