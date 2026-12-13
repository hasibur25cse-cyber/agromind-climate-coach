import { readFileSync, readdirSync } from 'node:fs';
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

function findDuplicateKeys(text: string): string[] {
  const duplicates: string[] = [];
  const stack: Array<{ keys: Set<string> } | null> = [];
  let i = 0;
  const n = text.length;
  const readString = (): string | null => {
    if (text[i] !== '"') return null;
    let out = '';
    i += 1;
    while (i < n) {
      const ch = text[i];
      if (ch === '\\') {
        out += text.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (ch === '"') {
        i += 1;
        return out;
      }
      out += ch;
      i += 1;
    }
    return out;
  };
  const skipWs = () => {
    while (i < n && /\s/.test(text[i])) i += 1;
  };
  while (i < n) {
    skipWs();
    const ch = text[i];
    if (ch === '{') {
      stack.push({ keys: new Set() });
      i += 1;
      continue;
    }
    if (ch === '}') {
      stack.pop();
      i += 1;
      continue;
    }
    if (ch === '[') {
      stack.push(null);
      i += 1;
      continue;
    }
    if (ch === ']') {
      stack.pop();
      i += 1;
      continue;
    }
    if (ch === '"') {
      const str = readString();
      skipWs();
      if (text[i] === ':' && stack.length > 0) {
        const top = stack[stack.length - 1];
        if (top && str !== null) {
          if (top.keys.has(str)) duplicates.push(str);
          top.keys.add(str);
        }
      }
      continue;
    }
    i += 1;
  }
  return [...new Set(duplicates)];
}

describe('translation keys', () => {
  it('keeps the Bangla and English key sets identical', () => {
    expect(flattenKeys(bn).sort()).toEqual(flattenKeys(en).sort());
  });

  it('has no duplicate keys in the raw translation files', () => {
    for (const file of ['bn.json', 'en.json']) {
      const text = readFileSync(resolve(process.cwd(), `src/i18n/${file}`), 'utf8');
      expect(findDuplicateKeys(text), `${file} has duplicate keys`).toEqual([]);
    }
  });

  it('defines every farm.location key used by the farm detail page', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/pages/app/farm-detail.tsx'),
      'utf8',
    );
    const used = new Set(
      [...source.matchAll(/\bt\(\s*['"](farm\.location\.[^'"]+)['"]/g)].map((match) => match[1]),
    );
    // Dynamic source label: t(`farm.location.${locationSource ?? 'district'}`)
    for (const key of ['farm.location.gps', 'farm.location.map', 'farm.location.district']) {
      used.add(key);
    }
    expect(used.size).toBeGreaterThan(0);
    for (const key of used) {
      expect(hasKey(bn, key), `bn.json is missing ${key}`).toBe(true);
      expect(hasKey(en, key), `en.json is missing ${key}`).toBe(true);
    }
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

  it('defines every literal t() key used anywhere in client/src', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
      }
    };
    walk(resolve(process.cwd(), 'src'));
    const used = new Set<string>();
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/\bt\(\s*['"]([^'"]+)['"]/g)) used.add(match[1]);
    }
    expect(used.size).toBeGreaterThan(1000);
    const missing = [...used].filter((key) => !hasKey(bn, key) || !hasKey(en, key));
    expect(missing).toEqual([]);
  });
});
