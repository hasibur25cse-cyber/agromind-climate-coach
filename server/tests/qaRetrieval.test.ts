import { describe, expect, it } from 'vitest';
import { scoreQaChunk } from '../src/services/qaRetrieval.js';

const baseChunk = {
  text: 'Keep the field drained and monitor standing water after heavy rain.',
  topic: 'water',
  tags: ['drainage'],
  crop: 'rice',
};

describe('Contextual RAG: scoreQaChunk', () => {
  it('scores plain keyword matches without context', () => {
    expect(scoreQaChunk(baseChunk, ['drained'])).toBe(2);
    expect(scoreQaChunk(baseChunk, ['banana'])).toBe(0);
  });

  it('boosts chunks matching the farm district', () => {
    const chunk = { ...baseChunk, text: 'In Dhaka district, keep the field drained.' };
    const plain = scoreQaChunk(chunk, ['drained']);
    const contextual = scoreQaChunk(chunk, ['drained'], undefined, { district: 'Dhaka' });
    expect(contextual).toBe(plain + 2);
  });

  it('boosts chunks matching the current season', () => {
    const chunk = { ...baseChunk, text: 'For boro rice, keep the field drained.' };
    const plain = scoreQaChunk(chunk, ['drained']);
    const contextual = scoreQaChunk(chunk, ['drained'], undefined, { season: 'rabi' });
    expect(contextual).toBe(plain + 2);
  });

  it('rewards the crop growth stage and demotes a different stage', () => {
    const flowering = { ...baseChunk, cropStage: 'flowering' };
    const sowing = { ...baseChunk, cropStage: 'sowing' };
    const match = scoreQaChunk(flowering, ['drained'], undefined, { stage: 'flowering' });
    const mismatch = scoreQaChunk(sowing, ['drained'], undefined, { stage: 'flowering' });
    expect(match).toBe(2 + 3);
    expect(mismatch).toBe(2 - 2);
  });

  it('does not let a short season word match inside another word', () => {
    const chunk = { ...baseChunk, text: 'Keep the field drained because roots need air.' };
    const score = scoreQaChunk(chunk, ['drained'], undefined, { season: 'kharif1' });
    expect(score).toBe(2);
  });
});
