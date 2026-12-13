import { describe, expect, it } from 'vitest';
import type { IFertilizerProduct } from '@agromind/shared';
import {
  evaluateFertilizerCompatibility,
  fertilizerCropGuidance,
  fertilizerCropKey,
  fertilizerProductById,
  selectableFertilizerProducts,
} from '../src/risk/fertilizerEngine.js';
import { evaluateFertilizerDose } from '../src/risk/fertilizerDose.js';

function product(id: string): IFertilizerProduct {
  const found = fertilizerProductById(id);
  if (!found) throw new Error(`Missing test product: ${id}`);
  return found;
}

function evaluate(ids: string[], fieldCondition?: 'dry' | 'standing_water' | 'rain_expected') {
  return evaluateFertilizerCompatibility({
    products: ids.map(product),
    fieldCondition,
  });
}

describe('Fertilizer compatibility engine', () => {
  it('rejects urea with ammonium nitrate using the verified CFI rule', () => {
    const result = evaluate(['urea', 'ammonium_nitrate']);

    expect(result.status).toBe('incompatible');
    expect(result.pairs[0].ruleId).toBe('urea-ammonium-nitrate');
    expect(result.pairs[0].source?.publisher).toContain('Fertilizer Canada');
    expect(result.pairs[0].quote).toBe('Do not blend ammonium nitrate and urea.');
  });

  it('rejects urea with SSP or TSP but allows urea with DAP', () => {
    expect(evaluate(['urea', 'ssp']).status).toBe('incompatible');
    expect(evaluate(['urea', 'tsp']).status).toBe('incompatible');

    const dap = evaluate(['urea', 'dap']);
    expect(dap.status).toBe('compatible');
    expect(dap.pairs[0].ruleId).toBe('urea-dap-compatible');
  });

  it('uses the specific BARC storage rule for zinc plus phosphate', () => {
    const result = evaluate(['zinc_sulfate', 'dap']);

    expect(result.status).toBe('incompatible');
    expect(result.pairs[0].ruleId).toBe('zinc-phosphate-storage');
    expect(result.pairs[0].source?.id).toBe('barc-frg-2024');
  });

  it('rejects calcium fertilizers blended with phosphate or sulphate products', () => {
    expect(evaluate(['lime', 'sop']).status).toBe('incompatible');
    expect(evaluate(['gypsum', 'zinc_sulfate']).status).toBe('incompatible');
    expect(evaluate(['lime', 'dap']).status).toBe('incompatible');
  });

  it('returns unknown instead of compatible when no verified rule exists', () => {
    const result = evaluate(['urea', 'mop']);

    expect(result.status).toBe('unknown');
    expect(result.unknownPairs).toBe(1);
    expect(result.pairs[0].status).toBe('unknown');
    expect(result.pairs[0].source).toBeUndefined();
    expect(result.sources).toEqual([]);
  });

  it('is order independent and uses the worst pair status', () => {
    const forward = evaluate(['urea', 'dap', 'ssp']);
    const reverse = evaluate(['ssp', 'dap', 'urea']);

    expect(forward.status).toBe('incompatible');
    expect(reverse.status).toBe('incompatible');
    expect(forward.unknownPairs).toBe(1);
    expect(forward.pairs.map((pair) => pair.ruleId ?? 'unknown').sort()).toEqual(
      reverse.pairs.map((pair) => pair.ruleId ?? 'unknown').sort(),
    );
  });

  it('deduplicates sources across matching rules', () => {
    const result = evaluate(['urea', 'ssp', 'lime']);

    expect(result.status).toBe('incompatible');
    expect(result.sources.filter((source) => source.id === 'cfi-bulk-blend-2013')).toHaveLength(1);
  });

  it('blocks urea application on standing water', () => {
    const result = evaluate(['urea', 'dap'], 'standing_water');

    expect(result.status).toBe('incompatible');
    expect(result.applicationCautions).toHaveLength(1);
    expect(result.applicationCautions[0].ruleId).toBe('urea-standing-water');
    expect(result.applicationCautions[0].source.id).toBe('barc-frg-2024');
  });

  it('cautions urea application when heavy rain is expected', () => {
    const result = evaluate(['urea', 'dap'], 'rain_expected');

    expect(result.status).toBe('caution');
    expect(result.applicationCautions[0].ruleId).toBe('urea-rain-expected');
    expect(result.applicationCautions[0].status).toBe('caution');
  });

  it('adds no application cautions without a field condition', () => {
    const result = evaluate(['urea', 'dap']);

    expect(result.status).toBe('compatible');
    expect(result.applicationCautions).toEqual([]);
  });

  it('never exposes ammonium nitrate as a selectable product', () => {
    const ids = selectableFertilizerProducts().map((item) => item.id);

    expect(ids).toContain('urea');
    expect(ids).not.toContain('ammonium_nitrate');
    expect(selectableFertilizerProducts()).toHaveLength(15);
  });

  it('resolves betel leaf crop aliases in English and Bangla', () => {
    expect(fertilizerCropKey('পান')).toBe('betel');
    expect(fertilizerCropKey('পান পাতা')).toBe('betel');
    expect(fertilizerCropKey('Betel leaf')).toBe('betel');
    expect(fertilizerCropKey('betel')).toBe('betel');
    expect(fertilizerCropKey('rice')).toBeNull();
    expect(fertilizerCropKey(undefined)).toBeNull();
  });

  it('returns verified betel leaf guidance with official sources and quotes', () => {
    const guidance = fertilizerCropGuidance('পান');

    expect(guidance.map((item) => item.ruleId)).toEqual([
      'betel-organic-manure-decomposed',
      'betel-urea-split-application',
      'betel-rain-drainage',
    ]);
    expect(guidance[0].quote).toBe('জৈব সার ভালোভাবে পচানো।');
    expect(guidance[0].source.url).toContain('bamis.gov.bd');
    expect(guidance[1].quote).toBe('সার ও খৈল বছরে ৫-৬ টি ভাগে প্রয়োগ করা যেতে পারে।');
    expect(guidance[1].source.url).toContain('ais.gov.bd');
    expect(guidance[2].quote).toBe('তাড়াতাড়ি অতিরিক্ত বৃষ্টির পানি বের করার ব্যবস্থা করুন।');
  });

  it('includes betel guidance and its sources in a compatibility result', () => {
    const result = evaluateFertilizerCompatibility({
      products: [product('urea'), product('dap')],
      cropName: 'Betel leaf',
    });

    expect(result.status).toBe('caution');
    expect(result.pairs[0].status).toBe('compatible');
    expect(result.cropGuidance).toHaveLength(3);
    expect(result.sources.map((source) => source.id).sort()).toEqual([
      'ais-betel-leaf',
      'bamis-betel-leaf',
      'sdsu-corn-2019',
    ]);
  });

  it('returns no crop guidance for crops without verified crop rules', () => {
    const result = evaluateFertilizerCompatibility({
      products: [product('urea'), product('dap')],
      cropName: 'rice',
    });

    expect(result.cropGuidance).toEqual([]);
    expect(result.status).toBe('compatible');
  });
});

describe('FRG 2024 do-not-use warnings (issue 13)', () => {
  it('legumes carry the verified Rhizobium warning with its FRG page', () => {
    const cases: Array<[string, number]> = [
      ['Lentil', 83],
      ['Mungbean', 84],
      ['Groundnut', 87],
      ['Soybean', 88],
    ];
    for (const [crop, page] of cases) {
      const result = evaluateFertilizerDose({ cropName: crop, soilLevel: 'medium' });
      expect(result.available, crop).toBe(true);
      expect(result.warnings, crop).toHaveLength(1);
      expect(result.warnings?.[0].page).toBe(page);
      expect(result.warnings?.[0].sourceId).toBe('barc-frg-2024');
      expect(result.warnings?.[0].textEn).toContain('Do not apply nitrogen');
      expect(result.warnings?.[0].textBn).toContain('প্রয়োগ করবেন না');
    }
  });

  it('crops without a verified FRG do-not-use statement get none', () => {
    for (const crop of ['Wheat', 'Maize', 'Mustard', 'Potato', 'Sunflower']) {
      const result = evaluateFertilizerDose({ cropName: crop, soilLevel: 'medium' });
      expect(result.available, crop).toBe(true);
      expect(result.warnings ?? [], crop).toEqual([]);
    }
    const rice = evaluateFertilizerDose({ cropName: 'Boro rice', soilLevel: 'medium' });
    expect(rice.warnings ?? []).toEqual([]);
  });
});
