import { describe, it, expect } from 'vitest';
import { BANGLADESH_DISTRICTS } from '../src/data/districts.js';

// Regression guard for the Round 2 re-verification audit (2026-12-10):
// the previous districts file silently contained only 45 entries with
// duplicates, truncated upazila lists and English text in Bangla fields,
// while its header claimed 64 districts / 495 upazilas. These assertions
// make that class of data corruption fail the suite immediately.
const BENGALI = /[\u0980-\u09FF]/;
const LATIN = /[A-Za-z]/;

describe('Bangladesh districts dataset (plan point 8)', () => {
  it('contains all 64 districts with unique names', () => {
    expect(BANGLADESH_DISTRICTS.length).toBe(64);
    const names = BANGLADESH_DISTRICTS.map((d) => d.district);
    expect(new Set(names).size).toBe(64);
  });

  it('has a pure-Bangla districtBn for every district (no Latin text)', () => {
    for (const d of BANGLADESH_DISTRICTS) {
      expect(BENGALI.test(d.districtBn), d.district).toBe(true);
      expect(LATIN.test(d.districtBn), d.district).toBe(false);
      expect(d.districtBn.trim()).toBe(d.districtBn);
    }
  });

  it('contains 503 upazilas, each with a pure-Bangla nameBn', () => {
    const all = BANGLADESH_DISTRICTS.flatMap((d) => d.upazilas);
    expect(all.length).toBe(503);
    for (const d of BANGLADESH_DISTRICTS) {
      expect(d.upazilas.length, d.district).toBeGreaterThan(0);
      for (const u of d.upazilas) {
        expect(BENGALI.test(u.nameBn), `${d.district}/${u.name}`).toBe(true);
        expect(LATIN.test(u.nameBn), `${d.district}/${u.name}`).toBe(false);
      }
    }
  });

  // 2026-12-13 audit: 8 NICAR-approved 2026 upazilas were missing and
  // 15 nameBn values named a different upazila (Bogura Sadar read
  // 'মাগুরা সদর'). Pin the corrected pairs so they cannot regress.
  it('includes the 8 NICAR 2026 upazilas and corrected nameBn pairs', () => {
    const byDistrict = new Map(
      BANGLADESH_DISTRICTS.map((d) => [d.district, new Map(d.upazilas.map((u) => [u.name, u.nameBn]))]),
    );
    const expected: Array<[string, string, string]> = [
      ['Bogura', 'Mokamtala', 'মোকামতলা'],
      ['CoxsBazar', 'Matamuhuri', 'মাতামুহুরী'],
      ['Thakurgaon', 'Ruhia', 'রুহিয়া'],
      ['Thakurgaon', 'Bhulli', 'ভূল্লী'],
      ['Lakshmipur', 'Chandraganj', 'চন্দ্রগঞ্জ'],
      ['Chittagong', 'Fatikchhari North', 'ফটিকছড়ি উত্তর'],
      ['Cumilla', 'Bangra', 'বাঙ্গরা'],
      ['Mymensingh', 'Dakshin Gafargaon', 'দক্ষিণ গফরগাঁও'],
      ['Bogura', 'Bogura Sadar', 'বগুড়া সদর'],
      ['Khulna', 'Dighalia', 'দিঘলিয়া'],
      ['Khulna', 'Paikgachha', 'পাইকগাছা'],
      ['Barguna', 'Patharghata', 'পাথরঘাটা'],
      ['Barishal', 'Ujirpur', 'উজিরপুর'],
      ['Chittagong', 'Mirsarai', 'মীরসরাই'],
      ['Khagrachhari', 'Manikchhari', 'মানিকছড়ি'],
      ['Noakhali', 'Hatiya', 'হাতিয়া'],
      ['Jashore', 'Jashore Sadar', 'যশোর সদর'],
      ['Rajshahi', 'Mohanpur', 'মোহনপুর'],
      ['Nilphamari', 'Kishoreganj', 'কিশোরগঞ্জ'],
      ['Nilphamari', 'Saidpur', 'সৈয়দপুর'],
      ['Rangpur', 'Badarganj', 'বদরগঞ্জ'],
      ['Rangpur', 'Taraganj', 'তারাগঞ্জ'],
      ['Moulvibazar', 'Kamalganj', 'কমলগঞ্জ'],
    ];
    for (const [district, name, nameBn] of expected) {
      expect(byDistrict.get(district)?.get(name), `${district}/${name}`).toBe(nameBn);
    }
  });

  it('has plausible Bangladesh coordinates for every district', () => {
    for (const d of BANGLADESH_DISTRICTS) {
      expect(d.coordinates.latitude, d.district).toBeGreaterThan(20);
      expect(d.coordinates.latitude, d.district).toBeLessThan(27);
      expect(d.coordinates.longitude, d.district).toBeGreaterThan(88);
      expect(d.coordinates.longitude, d.district).toBeLessThan(93);
    }
  });
});
