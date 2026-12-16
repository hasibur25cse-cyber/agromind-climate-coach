import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env.js';
import { generateGeneralAnswer } from '../src/services/llm.js';
import {
  extractConcreteClaims,
  findUnsupportedClaims,
  isDeferralOnlyAnswer,
  stripUnsupportedSentences,
} from '../src/services/groundingCheck.js';
import { answerMatchesLanguage, isRomanBangla, resolveAnswerLanguage } from '../src/services/answerLanguage.js';

/**
 * Overnight lane-3 AI-path audit regressions (2026-12-16):
 * grounding substring holes, deferral-with-a-month escape, Roman Bangla
 * coverage, English-language contract, alternate-key text fallback, and
 * no doomed quota retries.
 */
describe('grounding boundary checks', () => {
  it('a dose number is not supported by a longer number containing it', () => {
    expect(findUnsupportedClaims('Apply 5 kg urea.', ['Apply 50 kg urea per hectare.'])).toContain('5');
    expect(findUnsupportedClaims('Apply 50 kg urea.', ['Apply 50 kg urea per hectare.'])).toEqual([]);
    expect(findUnsupportedClaims('Apply 30 kg urea.', ['Apply 30kg urea.'])).toEqual([]);
  });

  it('latin product names need word boundaries', () => {
    expect(extractConcreteClaims('Adapt the schedule to the weather.')).not.toContain('dap');
    expect(extractConcreteClaims('Apply DAP at sowing.')).toContain('dap');
  });

  it('stripping a numeric claim keeps sentences with different numbers', () => {
    expect(stripUnsupportedSentences('Apply 45 kg urea. Keep 450 plants per plot.', ['45']))
      .toBe('Keep 450 plants per plot.');
  });
});

describe('deferral-only detection', () => {
  it('a month inside the deferral sentence does not rescue it', () => {
    expect(isDeferralOnlyAnswer('ডিসেম্বরে লাগানোর আগে স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিন।')).toBe(true);
    expect(isDeferralOnlyAnswer('এ বিষয়ে আমার কাছে তথ্য নেই।')).toBe(true);
  });

  it('a direct answer with an optional officer line still passes', () => {
    expect(isDeferralOnlyAnswer(
      'আনুমানিক ডিসেম্বরের মাঝামাঝি থেকে জানুয়ারিতে বোরো চারা রোপণ করুন। চাইলে কৃষি কর্মকর্তার পরামর্শ নিতে পারেন।',
    )).toBe(false);
    expect(isDeferralOnlyAnswer('প্রথমে জমির পানি বের করে দিন। তারপর আবার দেখুন।')).toBe(false);
  });
});

describe('answer language', () => {
  it('more Roman Bangla questions resolve to Bangla', () => {
    expect(isRomanBangla('alu chash kokhon korte hoy?')).toBe(true);
    expect(resolveAnswerLanguage('begun gach e poka lagse, ki korbo?', 'en')).toBe('bn');
    expect(resolveAnswerLanguage('How do I grow tomatoes?', 'en')).toBe('en');
  });

  it('a Bangla-majority reply does not satisfy an English contract', () => {
    expect(answerMatchesLanguage('ধানের পাতা হলুদ হলে পানি নিষ্কাশন করুন এবং জমি শুকাতে দিন।', 'en')).toBe(false);
    expect(answerMatchesLanguage('Drain the field; in Bangla this is পানি নিষ্কাশন।', 'en')).toBe(true);
    expect(answerMatchesLanguage('পানি নিষ্কাশন করুন।', 'bn')).toBe(true);
  });
});

describe('alternate key + quota handling on the text path', () => {
  const saved = { provider: env.LLM_PROVIDER, key: env.LLM_API_KEY, alt: env.GEMINI_API_KEY };
  afterEach(() => {
    vi.unstubAllGlobals();
    env.LLM_PROVIDER = saved.provider;
    env.LLM_API_KEY = saved.key;
    env.GEMINI_API_KEY = saved.alt;
  });

  it('primary-key 429 falls through to the alternate key for assistant answers', async () => {
    env.LLM_PROVIDER = 'gemini';
    env.LLM_API_KEY = 'primary-test-key';
    env.GEMINI_API_KEY = 'alternate-test-key';
    const keysSeen: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { headers: Record<string, string> }) => {
      const key = init.headers['x-goog-api-key'];
      keysSeen.push(key);
      if (key === 'primary-test-key') {
        return { ok: false, status: 429, clone: () => ({ json: async () => ({ error: { status: 'RESOURCE_EXHAUSTED', message: 'quota' } }) }), json: async () => ({}) };
      }
      return {
        ok: true, status: 200,
        json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ answer: 'ডিসেম্বরে বোরো চারা রোপণ করুন।' }) }] } }] }),
      };
    }));
    const result = await generateGeneralAnswer({ question: 'বোরো ধান কবে লাগাব?', language: 'bn' });
    expect(result.answer).toContain('ডিসেম্বরে');
    expect(keysSeen).toContain('alternate-test-key');
  });

  it('a quota failure with no alternate key is not retried as a second full attempt', async () => {
    env.LLM_PROVIDER = 'gemini';
    env.LLM_API_KEY = 'primary-test-key';
    env.GEMINI_API_KEY = '';
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      calls += 1;
      return { ok: false, status: 429, clone: () => ({ json: async () => ({ error: { status: 'RESOURCE_EXHAUSTED', message: 'quota' } }) }), json: async () => ({}) };
    }));
    const result = await generateGeneralAnswer({ question: 'বোরো ধান কবে লাগাব?', language: 'bn' });
    expect(result.answer).toBeNull();
    // One chain pass = the two models; no second generateGeneralAnswer attempt.
    expect(calls).toBe(2);
  });
});

import { embedText } from '../src/services/embeddings.js';
import { getAiDiagnostics } from '../src/services/llm.js';

describe('embedding failures are visible in diagnostics', () => {
  it('records a non-OK embedding response instead of degrading silently', async () => {
    const result = await embedText('ধান', 'RETRIEVAL_QUERY', {
      apiKey: 'test-key',
      fetchFn: (async () => ({ ok: false, status: 404, json: async () => ({}) })) as never,
    });
    expect(result).toBeNull();
    expect(getAiDiagnostics().failures.some((f) => f.label === 'Embeddings' && f.status === 404)).toBe(true);
  });
});
