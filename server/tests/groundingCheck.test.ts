import { describe, expect, it } from 'vitest';
import {
  extractConcreteClaims,
  findUnsupportedClaims,
  normalizeDigits,
  stripUnsupportedSentences,
} from '../src/services/groundingCheck.js';

describe('Self-check: groundingCheck', () => {
  it('normalises Bangla digits to Latin digits', () => {
    expect(normalizeDigits('১২০ কেজি')).toBe('120 কেজি');
  });

  it('extracts numbers, product names and variety names as claims', () => {
    const claims = extractConcreteClaims('Apply 40 kg urea and plant BRRI dhan29 within 7 days.');
    expect(claims).toEqual(expect.arrayContaining(['40', '7', 'urea', 'dhan29']));
  });

  it('accepts claims that appear in the source chunks', () => {
    const chunks = ['Apply 30 kg urea per hectare in two splits.'];
    expect(findUnsupportedClaims('Apply 30 kg urea per hectare.', chunks)).toEqual([]);
  });

  it('flags numbers that appear nowhere in the sources', () => {
    const chunks = ['Apply 30 kg urea per hectare in two splits.'];
    expect(findUnsupportedClaims('Apply 45 kg urea per hectare.', chunks)).toEqual(['45']);
  });

  it('matches Bangla-digit claims against Latin-digit sources', () => {
    const chunks = ['ইউরিয়া 40 কেজি করে দিন।'];
    expect(findUnsupportedClaims('ইউরিয়া ৪০ কেজি দিন।', chunks)).toEqual([]);
    expect(findUnsupportedClaims('ইউরিয়া ৫০ কেজি দিন।', chunks)).toEqual(['50']);
  });

  it('flags product names absent from the sources', () => {
    const chunks = ['Keep the field drained and monitor standing water.'];
    expect(findUnsupportedClaims('Spray malathion on the leaves.', chunks)).toEqual(
      expect.arrayContaining(['malathion']),
    );
  });

  it('strips only the sentences carrying unsupported claims', () => {
    const answer = 'Keep the field drained. Apply 45 kg urea per hectare. Monitor the water level daily.';
    expect(stripUnsupportedSentences(answer, ['45'])).toBe(
      'Keep the field drained. Monitor the water level daily.',
    );
  });

  it('returns an empty string when every sentence is unsupported', () => {
    expect(stripUnsupportedSentences('Apply 45 kg urea.', ['45'])).toBe('');
  });
});

describe('Direct-answer timing (2026-12-16 deferral regression)', () => {
  it('calendar dates and durations are supported without excerpt mention', () => {
    const chunks = ['Verified rice-based rotation: T. Aman rice - Fallow - Boro rice.'];
    const answer =
      'আনুমানিক: বোরো ধানের চারা রোপণ ১৫ ডিসেম্বর থেকে জানুয়ারি পর্যন্ত, চারার বয়স ৩৫-৪৫ দিন হলে ভালো।';
    expect(findUnsupportedClaims(answer, chunks)).toEqual([]);
  });

  it('dose numbers are still flagged when absent from sources', () => {
    expect(findUnsupportedClaims('Apply 45 kg urea.', ['Keep field drained.'])).toEqual(
      expect.arrayContaining(['45', 'urea']),
    );
  });
});
