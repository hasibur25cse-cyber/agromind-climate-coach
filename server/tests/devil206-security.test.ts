import { describe, expect, it } from 'vitest';
import { isChemicalDoseQuestion } from '../src/services/advisorQa.js';
import { containsChemicalDose } from '../src/services/llm.js';

describe('devil206 chemical safety', () => {
  it('catches Roman Bangla dose questions', () => {
    expect(isChemicalDoseQuestion('dhaner pokar oshudh koto ml dibo?')).toBe(true);
    expect(isChemicalDoseQuestion('kitnashok koto tuku meshabo')).toBe(true);
    expect(isChemicalDoseQuestion('bish koto gram proti litre panite')).toBe(true);
    expect(isChemicalDoseQuestion('matra koto hobe')).toBe(true);
  });
  it('does not flag ordinary questions', () => {
    expect(isChemicalDoseQuestion('dhan lagano suru korbo kobe theke')).toBe(false);
  });
  it('detects dose in LLM output', () => {
    expect(containsChemicalDose('Karate 2 ml per litre panite meshan')).toBe(true);
    expect(containsChemicalDose('প্রতি লিটার পানিতে কীটনাশক ৫ মিলি দিন')).toBe(true);
    expect(containsChemicalDose('জমিতে পানি ধরে রাখুন, পাতা পর্যবেক্ষণ করুন')).toBe(false);
    expect(containsChemicalDose('সাত দিনের আবহাওয়া দেখুন')).toBe(false);
  });
});
