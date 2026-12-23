import { describe, expect, it } from 'vitest';
import {
  clamp,
  daysSince,
  escapeCsv,
  formatDate,
  formatNumber,
  formatPhone,
  initials,
  safeExternalUrl,
  safeImageSrc,
  safeInternalPath,
} from '../src/lib/utils';

// Regression cover for the display/safety helpers the 12h format round
// touched. Pure functions only — no runtime behaviour change.
describe('formatPhone', () => {
  it('groups local and international Bangladeshi mobiles for display', () => {
    expect(formatPhone('01712345678')).toBe('01712-345678');
    expect(formatPhone('+8801712345678')).toBe('+880 1712-345678');
  });
  it('leaves anything else unchanged and handles empty input', () => {
    expect(formatPhone(' 12345 ')).toBe('12345');
    expect(formatPhone(null)).toBe('');
    expect(formatPhone(undefined)).toBe('');
  });
});

describe('formatNumber', () => {
  it('renders Bangla digits for bn and Latin digits for en', () => {
    expect(formatNumber(1450, 'bn')).toMatch(/[০-৯]/);
    expect(formatNumber(1450, 'en')).toContain('1,450');
  });
  it('shows an honest dash for missing or non-finite values', () => {
    expect(formatNumber(null, 'bn')).toBe('—');
    expect(formatNumber(Number.NaN, 'en')).toBe('—');
  });
});

describe('formatDate', () => {
  it('shows a dash for missing or invalid dates', () => {
    expect(formatDate(null, 'bn')).toBe('—');
    expect(formatDate('not-a-date', 'en')).toBe('—');
  });
});

describe('safe link helpers', () => {
  it('accepts only single-slash internal paths', () => {
    expect(safeInternalPath('/app/market')).toBe('/app/market');
    expect(safeInternalPath('//evil.example')).toBeNull();
    expect(safeInternalPath('https://evil.example')).toBeNull();
    expect(safeInternalPath(null)).toBeNull();
  });
  it('accepts only http(s) external URLs', () => {
    expect(safeExternalUrl('https://example.com/x')).toContain('https://example.com/x');
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
  });
  it('accepts raster data URLs but not svg/html data URLs', () => {
    expect(safeImageSrc('data:image/png;base64,iVBORw0KGgo=')).toContain('data:image/png');
    expect(safeImageSrc('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
    expect(safeImageSrc('data:text/html;base64,PGI+')).toBeNull();
  });
});

describe('misc helpers', () => {
  it('escapes CSV quotes and commas', () => {
    expect(escapeCsv('a,"b"')).toBe('"a,""b"""');
    expect(escapeCsv(null)).toBe('');
  });
  it('clamps and builds initials', () => {
    expect(clamp(12, 0, 10)).toBe(10);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(initials('Hasibur Rahaman Molla')).toBe('HR');
  });
  it('counts whole days since a date', () => {
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000 - 60_000);
    expect(daysSince(twoDaysAgo)).toBe(2);
    expect(daysSince('not-a-date')).toBeNull();
  });
});
