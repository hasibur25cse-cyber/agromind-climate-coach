import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env.js';
import {
  BREVITY_RULES,
  DIRECT_ANSWER_RULES,
  diagnoseCropPhoto,
  generateGeneralAnswer,
  generateGroundedAnswer,
} from '../src/services/llm.js';
import type { RetrievedChunk } from '../src/services/retrieval.js';

/**
 * Speed round (2026-12-24): AI answers took ~1 minute because the prompts
 * pushed for long "fully/step-by-step" Bangla replies. The brevity
 * contract (~110 words, at most 6 short lines/bullets, direct answer
 * first, no padding) must reach the grounded answer prompt, the general
 * answer prompt and (as short fields) the diagnosis prompt — without
 * weakening the chemical-dose prohibition or the 4096 maxOutputTokens
 * ceiling (truncation history: the ceiling must not be lowered).
 */

const chunks: RetrievedChunk[] = [
  {
    id: 'chunk-1',
    text: 'ধানক্ষেতে জমা পানি বের করে দিন এবং পানির স্তর লক্ষ্য রাখুন।',
    topic: 'water',
    cropStage: null,
    sourceTitle: 'Test source',
    publisher: 'DAE',
    sourceUrl: 'https://example.com/source',
  },
];

function geminiReply(payload: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [
        { finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(payload) }] } },
      ],
    }),
  };
}

interface SentBody {
  prompt: string;
  maxOutputTokens: number;
}

/** Stub fetch, capture every prompt actually sent, reply per test. */
function capturePrompts(replyPayload: unknown): SentBody[] {
  const sent: SentBody[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as {
        contents: Array<{ parts: Array<{ text?: string }> }>;
        generationConfig: { maxOutputTokens: number };
      };
      sent.push({
        prompt: body.contents[0].parts.map((part) => part.text ?? '').join('\n'),
        maxOutputTokens: body.generationConfig.maxOutputTokens,
      });
      return geminiReply(replyPayload);
    }),
  );
  return sent;
}

function expectBrevityContract(prompt: string): void {
  expect(prompt).toContain('BREVITY (mandatory, for speed)');
  expect(prompt).toContain('at most about 110 words');
  expect(prompt).toContain('at most 6 short lines/bullets');
  expect(prompt).toContain('no greeting, introduction, background, summary');
  // The old long-answer pushes must stay gone.
  expect(prompt).not.toContain('120-250 words');
  expect(prompt).not.toContain('step-by-step');
}

beforeEach(() => {
  env.LLM_PROVIDER = 'gemini';
  env.LLM_API_KEY = 'test-key';
  env.GEMINI_API_KEY = '';
});

afterEach(() => {
  vi.unstubAllGlobals();
  env.LLM_API_KEY = '';
});

describe('answer brevity contract (speed round)', () => {
  it('BREVITY_RULES is part of DIRECT_ANSWER_RULES', () => {
    expect(DIRECT_ANSWER_RULES).toContain(BREVITY_RULES);
    expect(BREVITY_RULES).toContain('110 words');
    expect(BREVITY_RULES).toContain('6 short lines/bullets');
  });

  it('grounded answer prompt carries brevity + chemical-dose ban, ceiling intact', async () => {
    const sent = capturePrompts({
      answer: 'জমা পানি বের করে দিন।',
      sourceIndexes: [0],
    });
    const result = await generateGroundedAnswer({
      question: 'ধানক্ষেতে পানি জমলে কী করব?',
      language: 'bn',
      chunks,
      escalate: false,
    });
    expect(result.draft?.answer).toContain('পানি বের');
    expect(sent).toHaveLength(1);
    expectBrevityContract(sent[0].prompt);
    expect(sent[0].prompt).toContain('NEVER invent pesticide/chemical doses');
    expect(sent[0].maxOutputTokens).toBeGreaterThanOrEqual(4096);
  });

  it('general answer prompt carries brevity + chemical-dose ban, ceiling intact', async () => {
    const sent = capturePrompts({ answer: 'ডিসেম্বরের মাঝামাঝি থেকে জানুয়ারিতে বোরো চারা রোপণ করুন।' });
    const result = await generateGeneralAnswer({
      question: 'বোরো ধান কবে লাগাব?',
      language: 'bn',
    });
    expect(result.answer).toContain('বোরো');
    expect(sent).toHaveLength(1);
    expectBrevityContract(sent[0].prompt);
    expect(sent[0].prompt).toContain('NEVER invent pesticide/chemical doses');
    expect(sent[0].maxOutputTokens).toBeGreaterThanOrEqual(4096);
  });

  it('diagnosis prompt asks for brief fields, chemical-dose ban intact', async () => {
    const sent = capturePrompts({
      possibleCauses: [
        {
          nameBn: 'ব্লাস্ট রোগ',
          nameEn: 'Blast',
          likelihood: 'high',
          signsBn: 'পাতায় দাগ।',
          signsEn: 'Leaf spots.',
        },
      ],
      actionsBn: ['আক্রান্ত পাতা সরিয়ে ফেলুন।'],
      actionsEn: ['Remove infected leaves.'],
      seeOfficer: false,
      unclear: false,
      unclearReasonBn: null,
      unclearReasonEn: null,
    });
    const { draft, failureReason } = await diagnoseCropPhoto({
      imageBase64: 'aGVsbG8=',
      mimeType: 'image/jpeg',
      cropKey: 'rice',
      knownPests: [{ name: 'Blast', nameBn: 'ব্লাস্ট রোগ' }],
    });
    expect(failureReason).toBeNull();
    expect(draft?.unclear).toBe(false);
    expect(sent).toHaveLength(1);
    expect(sent[0].prompt).toContain('Keep every field brief for speed');
    expect(sent[0].prompt).toContain('about 15 words max');
    expect(sent[0].prompt).toContain('about 12 words max');
    expect(sent[0].prompt).toContain('NEVER give pesticide/chemical names or doses');
    expect(sent[0].maxOutputTokens).toBeGreaterThanOrEqual(4096);
  });
});
