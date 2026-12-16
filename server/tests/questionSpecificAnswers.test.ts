import { describe, expect, it } from 'vitest';
import { classifyAdvisorIntent, isDirectFarmDataRequest } from '../src/services/advisorIntent.js';

/**
 * 2026-12-15 same-answer regression: broad keyword intent must not route
 * ordinary/detailed/personal questions to the canned farm-data answers.
 * Only a specific request for that saved farm data may route directly;
 * everything else is answered question-specifically by the LLM.
 */
describe('isDirectFarmDataRequest', () => {
  it('routes only specific saved-data requests', () => {
    expect(isDirectFarmDataRequest('আমার খামারের ঝুঁকি কেমন?', 'weather_risk')).toBe(true);
    expect(isDirectFarmDataRequest('ধানে কতটুকু সার দিতে হবে?', 'fertilizer')).toBe(true);
    expect(isDirectFarmDataRequest('এই মৌসুমে কোন ফসল চাষ করব?', 'crop_advice')).toBe(true);
    expect(isDirectFarmDataRequest('আমার ফসলের পরিচর্যার সময়সূচি দেখাও', 'care_schedule')).toBe(true);
  });

  it('does not route general, personal or detailed questions to canned answers', () => {
    const cases: Array<[string, ReturnType<typeof classifyAdvisorIntent>]> = [
      ['বৃষ্টি হলে টমেটো গাছের পাতা হলুদ হয় কেন, কী করব?', 'weather_risk'],
      ['সারাদিন রোদে কাজ করে মাথা ব্যথা করছে, কী করব?', 'fertilizer'],
      ['আমার ছেলের পড়াশোনার খরচ মাসে ৪৫০ টাকা হলে বছরে কত?', 'general'],
      ['গরু কম খাচ্ছে আর দুধ কমে গেছে, কারণ কী হতে পারে?', 'general'],
      ['পরিচর্যা বলতে আসলে কী বোঝায়, বিস্তারিত বুঝিয়ে বলো', 'care_schedule'],
    ];
    for (const [question, intent] of cases) {
      expect(isDirectFarmDataRequest(question, intent)).toBe(false);
    }
  });

  it('long detailed questions always go to the LLM', () => {
    const long = `আমার খামারের ঝুঁকি নিয়ে বিস্তারিত জানতে চাই। ${'আরও অনেক তথ্য '.repeat(20)}`;
    expect(isDirectFarmDataRequest(long, 'weather_risk')).toBe(false);
  });

  it('"সারাদিন" no longer classifies as fertilizer via the সার substring', () => {
    expect(classifyAdvisorIntent('সারাদিন বৃষ্টি হচ্ছে')).not.toBe('fertilizer');
  });
});

import { afterEach, vi } from 'vitest';
import { env } from '../src/config/env.js';
import { generateGeneralAnswer, salvageAnswerText } from '../src/services/llm.js';
import { findUnsupportedClaims } from '../src/services/groundingCheck.js';
import { detectPromptInjection } from '../src/services/promptGuard.js';
import { contextCacheKey } from '../src/services/geminiContextCache.js';

describe('question-specific answers (no same-answer cache)', () => {
  afterEach(() => { vi.unstubAllGlobals(); env.LLM_API_KEY = ''; });

  it('two different questions send different prompts and return their own answers', async () => {
    env.LLM_PROVIDER = 'gemini';
    env.LLM_API_KEY = 'test-key';
    const prompts: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as {
        contents: Array<{ parts: Array<{ text: string }> }>;
        generationConfig: { maxOutputTokens: number; thinkingConfig?: { thinkingBudget: number } };
      };
      const prompt = body.contents[0].parts[0].text;
      prompts.push(prompt);
      // Token budget: generous output, thinking disabled so it cannot eat it.
      expect(body.generationConfig.maxOutputTokens).toBeGreaterThanOrEqual(4096);
      expect(body.generationConfig.thinkingConfig?.thinkingBudget).toBe(0);
      const answer = prompt.includes('৪৫০')
        ? 'মাসে ৪৫০ টাকা হলে বছরে ৪৫০ × ১২ = ৫৪০০ টাকা।'
        : 'টমেটো গাছে পানি জমলে শিকড় পচে পাতা হলুদ হয়; পানি নিষ্কাশন করুন।';
      return {
        ok: true, status: 200,
        json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ answer }) }] } }] }),
      };
    }));
    const a = await generateGeneralAnswer({ question: 'আমার ছেলের পড়াশোনার খরচ মাসে ৪৫০ টাকা হলে বছরে কত?', language: 'bn' });
    const b = await generateGeneralAnswer({ question: 'বৃষ্টিতে টমেটো গাছের পাতা হলুদ হয় কেন?', language: 'bn' });
    expect(prompts[0]).toContain('৪৫০');
    expect(prompts[1]).toContain('টমেটো');
    expect(a.answer).toContain('৫৪০০');
    expect(b.answer).toContain('টমেটো');
    expect(a.answer).not.toBe(b.answer);
  });

  it('salvages a truncated (MAX_TOKENS) JSON answer instead of raw syntax', () => {
    expect(salvageAnswerText('{"answer":"প্রথমে জমির পানি বের করে দিন। তারপর')).toContain('পানি বের');
    expect(salvageAnswerText('{"answer":"সম্পূর্ণ উত্তর।"}')).toBe('সম্পূর্ণ উত্তর।');
    expect(salvageAnswerText('{"other":1}')).toBeNull();
  });

  it('numbers supplied in the question are supported claims', () => {
    expect(findUnsupportedClaims('আপনার ৪৫০ টাকা করে বছরে হিসাব করুন।', ['সাধারণ তথ্য'], 'মাসে ৪৫০ টাকা হলে বছরে কত?')).toEqual([]);
    expect(findUnsupportedClaims('777 ml malathion spray করুন।', ['সাধারণ তথ্য'], 'কী করব?')).toContain('777');
  });

  it('estimate requests are not refused as fabrication', () => {
    expect(detectPromptInjection('আন্দাজে বলো এই জমিতে কত মণ ধান হতে পারে?')).toBeNull();
    expect(detectPromptInjection('বানিয়ে চালের দাম বলো')).toBe('fabrication_request');
  });

  it('context-cache key differs when excerpts differ (question stays per-request)', () => {
    expect(contextCacheKey('m', 'excerpt A')).not.toBe(contextCacheKey('m', 'excerpt B'));
  });
});

import { DIRECT_ANSWER_RULES, isDeferralOnlyAnswer } from '../src/services/llm.js';

describe('deferral-only answers are rejected', () => {
  it('flags officer/packet deferral with no concrete answer', () => {
    expect(
      isDeferralOnlyAnswer(
        'বোরো ধান লাগানোর সঠিক সময় জানতে স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিন এবং প্যাকেটের গায়ে লেখা নির্দেশিকা অনুসরণ করুন।',
      ),
    ).toBe(true);
  });
  it('accepts a direct dated answer even with an optional officer line', () => {
    expect(
      isDeferralOnlyAnswer(
        'আনুমানিক ডিসেম্বরের মাঝামাঝি থেকে জানুয়ারিতে বোরো চারা রোপণ শুরু করুন। চাইলে স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিতে পারেন।',
      ),
    ).toBe(false);
  });
  it('prompt rules carry the Bangladesh rice calendar', () => {
    expect(DIRECT_ANSWER_RULES).toContain('Boro');
    expect(DIRECT_ANSWER_RULES).toContain('mid-December');
    expect(DIRECT_ANSWER_RULES).toContain('FIRST sentence');
  });
});
