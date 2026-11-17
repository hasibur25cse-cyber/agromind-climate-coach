import { describe, expect, it } from 'vitest';
import {
  evaluateLccReading,
  LCC_CRITICAL_RANGE,
  LCC_SOURCE,
} from '../src/risk/lccEngine.js';

describe('LCC interpretation engine', () => {
  it('uses the BRRI 3 to 4 critical range for transplanted rice', () => {
    expect(LCC_CRITICAL_RANGE).toEqual({ min: 3, max: 4 });

    expect(
      evaluateLccReading({ averageReading: 2.5, establishment: 'transplanted', growthStage: 'tillering' })
        .status,
    ).toBe('below_critical');
    expect(
      evaluateLccReading({ averageReading: 3.5, establishment: 'transplanted', growthStage: 'tillering' })
        .status,
    ).toBe('within_critical');
    expect(
      evaluateLccReading({ averageReading: 4.5, establishment: 'transplanted', growthStage: 'tillering' })
        .status,
    ).toBe('above_critical');
  });

  it('refuses to apply transplanted thresholds to direct-seeded rice', () => {
    const result = evaluateLccReading({
      averageReading: 3.5,
      establishment: 'direct_seeded',
      growthStage: 'tillering',
    });

    expect(result.status).toBe('not_applicable');
    expect(result.guidanceEn).toContain('does not apply');
  });

  it('never returns a dose and always cites the verified BRRI source', () => {
    const result = evaluateLccReading({
      averageReading: 2,
      establishment: 'transplanted',
      growthStage: 'panicle_initiation',
    });

    expect(result.notDoseRecommendation).toBe(true);
    expect(result.sourceUrl).toBe(LCC_SOURCE.url);
    expect(result.guidanceEn).toContain('does not provide a dose');
    expect(result.disclaimerBn).toContain('মাত্রা সুপারিশ নয়');
  });
});
