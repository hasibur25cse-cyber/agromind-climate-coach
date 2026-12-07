import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import {
  recommendCrops,
  resolveDistrict,
  seasonKeyForDate,
} from '../src/services/cropRecommend.js';
import { CROP_LOOKUP } from '../src/data/cropLookup.js';

describe('crop recommendation lookup (Phase 3, package I)', () => {
  it('derives the season from the date with the archive month rule', () => {
    expect(seasonKeyForDate(new Date(2026, 0, 15))).toBe('rabi'); // Jan
    expect(seasonKeyForDate(new Date(2026, 1, 28))).toBe('rabi'); // Feb
    expect(seasonKeyForDate(new Date(2026, 2, 1))).toBe('kharif1'); // Mar
    expect(seasonKeyForDate(new Date(2026, 5, 30))).toBe('kharif1'); // Jun
    expect(seasonKeyForDate(new Date(2026, 6, 1))).toBe('kharif2'); // Jul
    expect(seasonKeyForDate(new Date(2026, 9, 31))).toBe('kharif2'); // Oct
    expect(seasonKeyForDate(new Date(2026, 10, 1))).toBe('rabi'); // Nov
  });

  it('resolves dataset spellings and app-side aliases', () => {
    expect(resolveDistrict('Dhaka')).toBe('Dhaka');
    expect(resolveDistrict('Bogura')).toBe('Bogura');
    expect(resolveDistrict('Bogra')).toBe('Bogura');
    expect(resolveDistrict('Chittagong')).toBe('Chattogram');
    expect(resolveDistrict('Jhalokathi')).toBe('Jhallokati');
    expect(resolveDistrict('Maulvibazar')).toBe('Moulvibazar');
    expect(resolveDistrict('Panchagarh')).toBe('Panchagar');
    expect(resolveDistrict("Cox's Bazar")).toBe('CoxsBazar');
    expect(resolveDistrict('Barisal')).toBe('Barishal');
    expect(resolveDistrict('Not A District')).toBeNull();
    expect(resolveDistrict('')).toBeNull();
  });

  it('returns recorded crops for a district and season', () => {
    const result = recommendCrops({ district: 'Dhaka', season: 'rabi' });
    expect(result.matched).toBe(true);
    expect(result.district).toBe('Dhaka');
    expect(result.season).toBe('rabi');
    expect(result.crops.length).toBeGreaterThan(10);
    expect(result.crops.map((c) => c.crop)).toContain('Boro');
    for (const entry of result.crops) {
      expect(entry.crop.length).toBeGreaterThan(0);
      expect(typeof entry.transplant).toBe('string');
      expect(typeof entry.harvest).toBe('string');
    }
  });

  it('covers every district in the app district list for every season', () => {
    const districts = [
      'Bagerhat', 'Bandarban', 'Barguna', 'Barishal', 'Bhola', 'Bogura',
      'Brahmanbaria', 'Chandpur', 'Chapai Nawabganj', 'Chittagong', 'Chuadanga',
      "Cox's Bazar", 'Cumilla', 'Dhaka', 'Dinajpur', 'Faridpur', 'Feni',
      'Gaibandha', 'Gazipur', 'Gopalganj', 'Habiganj', 'Jamalpur', 'Jashore',
      'Jhalokathi', 'Jhenaidah', 'Joypurhat', 'Khagrachari', 'Khulna',
      'Kishoreganj', 'Kurigram', 'Kushtia', 'Lakshmipur', 'Lalmonirhat',
      'Madaripur', 'Magura', 'Manikganj', 'Meherpur', 'Maulvibazar',
      'Munshiganj', 'Mymensingh', 'Naogaon', 'Narail', 'Narayanganj',
      'Narsingdi', 'Natore', 'Netrokona', 'Nilphamari', 'Noakhali', 'Pabna',
      'Panchagarh', 'Patuakhali', 'Pirojpur', 'Rajbari', 'Rajshahi',
      'Rangamati', 'Rangpur', 'Satkhira', 'Shariatpur', 'Sherpur', 'Sirajganj',
      'Sunamganj', 'Sylhet', 'Tangail', 'Thakurgaon',
    ];
    for (const district of districts) {
      for (const season of ['kharif1', 'kharif2', 'rabi'] as const) {
        const result = recommendCrops({ district, season });
        expect(result.matched, `${district}/${season}`).toBe(true);
        expect(result.crops.length, `${district}/${season}`).toBeGreaterThan(0);
      }
    }
  });

  it('never serves spreadsheet error values as crop names', () => {
    // Regression: the source dataset held "#REF!" as a crop name for
    // Noakhali / Kharif 1. No served crop name may start with '#'.
    const districts = Object.keys(CROP_LOOKUP).map((key) => key.split('|')[0]);
    for (const district of new Set(districts)) {
      for (const season of ['kharif1', 'kharif2', 'rabi'] as const) {
        const result = recommendCrops({ district, season });
        for (const entry of result.crops) {
          expect(entry.crop.startsWith('#'), `${district}/${season}`).toBe(false);
        }
      }
    }
    const noakhali = recommendCrops({ district: 'Noakhali', season: 'kharif1' });
    expect(noakhali.matched).toBe(true);
    expect(noakhali.crops.map((c) => c.crop)).not.toContain('#REF!');
  });

  it('returns matched: false for an unknown district instead of guessing', () => {
    const result = recommendCrops({ district: 'Atlantis', season: 'rabi' });
    expect(result.matched).toBe(false);
    expect(result.district).toBeNull();
    expect(result.crops).toEqual([]);
  });

  it('serves the endpoint over HTTP', async () => {
    const res = await request(app).get(
      '/api/geo/crop-recommendations?district=Bogra&season=kharif1',
    );
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.matched).toBe(true);
    expect(res.body.data.district).toBe('Bogura');
    expect(res.body.data.season).toBe('kharif1');
    expect(Array.isArray(res.body.data.crops)).toBe(true);
    expect(res.body.data.crops.length).toBeGreaterThan(0);
  });

  it('endpoint defaults the season when none is given', async () => {
    const res = await request(app).get('/api/geo/crop-recommendations?district=Dhaka');
    expect(res.status).toBe(200);
    expect(res.body.data.matched).toBe(true);
    expect(['kharif1', 'kharif2', 'rabi']).toContain(res.body.data.season);
  });
});
