import { describe, expect, it } from 'vitest';
import { safeInternalPath } from '@/lib/utils';

/**
 * Final-sweep regression: server-supplied links (bell notifications,
 * saved items) must only ever navigate inside the app.
 */
describe('safeInternalPath', () => {
  it('accepts internal paths', () => {
    expect(safeInternalPath('/app/market')).toBe('/app/market');
    expect(safeInternalPath('/app/farms/abc?tab=advice')).toBe('/app/farms/abc?tab=advice');
  });

  it('rejects external, protocol-relative and script URLs', () => {
    expect(safeInternalPath('https://evil.example/phish')).toBeNull();
    expect(safeInternalPath('//evil.example/phish')).toBeNull();
    expect(safeInternalPath('javascript:alert(1)')).toBeNull();
    expect(safeInternalPath('data:text/html;base64,PHNjcmlwdD4=')).toBeNull();
    expect(safeInternalPath('')).toBeNull();
    expect(safeInternalPath(undefined)).toBeNull();
    expect(safeInternalPath(null)).toBeNull();
  });
});
