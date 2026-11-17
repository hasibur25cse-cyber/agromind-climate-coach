import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import bn from '@/i18n/bn.json';
import en from '@/i18n/en.json';

function flattenKeys(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return [prefix];
  }

  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  );
}

function hasKey(value: unknown, key: string): boolean {
  return key.split('.').every((part) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return false;
    }
    const record = value as Record<string, unknown>;
    if (!(part in record)) return false;
    value = record[part];
    return true;
  });
}

describe('translation keys', () => {
  it('keeps the Bangla and English key sets identical', () => {
    expect(flattenKeys(bn).sort()).toEqual(flattenKeys(en).sort());
  });

  it('defines every rotation key used by the rotation tab in both languages', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/pages/app/tabs/RotationTab.tsx'),
      'utf8',
    );
    const used = new Set(
      [...source.matchAll(/\bt\(\s*['"](rotation\.[^'"]+)['"]/g)].map((match) => match[1]),
    );

    expect(used.size).toBeGreaterThan(0);

    for (const key of used) {
      expect(hasKey(bn, key), `bn.json is missing ${key}`).toBe(true);
      expect(hasKey(en, key), `en.json is missing ${key}`).toBe(true);
    }
  });
});
