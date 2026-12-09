import { describe, expect, it } from 'vitest';
import {
  districtLabel,
  resolveDistrictLang,
  sortDistrictsByName,
  sortUpazilasByName,
  upazilaLabel,
} from '@/lib/districts';
import type { DistrictRef } from '@/api/types';

function district(en: string, bn: string): DistrictRef {
  return {
    division: 'Test',
    district: en,
    districtBn: bn,
    coordinates: { latitude: 23.8, longitude: 90.4 },
    upazilas: [],
  };
}

const FIXTURE: DistrictRef[] = [
  district('Dhaka', 'ঢাকা'),
  district('Barguna', 'বরগুনা'),
  district('Khulna', 'খুলনা'),
  district('Chattogram', 'চট্টগ্রাম'),
  district('Cumilla', 'কুমিল্লা'),
  district('Gazipur', 'গাজীপুর'),
];

describe('district display helpers (point 8)', () => {
  it('resolves the display language', () => {
    expect(resolveDistrictLang('en')).toBe('en');
    expect(resolveDistrictLang('bn')).toBe('bn');
    expect(resolveDistrictLang(undefined)).toBe('bn');
  });

  it('labels are language-pure', () => {
    const dhaka = FIXTURE[0];
    expect(districtLabel(dhaka, 'en')).toBe('Dhaka');
    expect(districtLabel(dhaka, 'bn')).toBe('ঢাকা');
    expect(upazilaLabel({ name: 'Dumuria', nameBn: 'ডুমুরিয়া' }, 'en')).toBe('Dumuria');
    expect(upazilaLabel({ name: 'Dumuria', nameBn: 'ডুমুরিয়া' }, 'bn')).toBe('ডুমুরিয়া');
  });

  it('sorts districts alphabetically by English name in English UI', () => {
    const sorted = sortDistrictsByName(FIXTURE, 'en').map((d) => d.district);
    expect(sorted).toEqual(['Barguna', 'Chattogram', 'Cumilla', 'Dhaka', 'Gazipur', 'Khulna']);
  });

  it('sorts districts alphabetically by Bangla name in Bangla UI', () => {
    const sorted = sortDistrictsByName(FIXTURE, 'bn').map((d) => d.districtBn);
    expect(sorted).toEqual(['কুমিল্লা', 'খুলনা', 'গাজীপুর', 'চট্টগ্রাম', 'ঢাকা', 'বরগুনা']);
  });

  it('sorts upazilas by the displayed name and does not mutate the input', () => {
    const input = [
      { name: 'Savar', nameBn: 'সাভার' },
      { name: 'Dhamrai', nameBn: 'ধামরাই' },
      { name: 'Keraniganj', nameBn: 'কেরানীগঞ্জ' },
    ];
    const sortedEn = sortUpazilasByName(input, 'en').map((u) => u.name);
    expect(sortedEn).toEqual(['Dhamrai', 'Keraniganj', 'Savar']);
    const sortedBn = sortUpazilasByName(input, 'bn').map((u) => u.nameBn);
    expect(sortedBn).toEqual(['কেরানীগঞ্জ', 'ধামরাই', 'সাভার']);
    expect(input.map((u) => u.name)).toEqual(['Savar', 'Dhamrai', 'Keraniganj']);
  });
});
