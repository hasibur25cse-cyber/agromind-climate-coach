import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env.js';
import {
  diagnoseCropPhoto,
  geminiModelChain,
  generateGroundedAnswer,
  isRetiredGeminiModel,
  ocrFertilizerLabel,
  resolveAnswerLanguage,
  supportsThinkingConfig,
} from '../src/services/llm.js';
import { askAdvisorLegacy, fallbackAnswer } from '../src/services/advisorQa.js';
import type { RetrievedChunk } from '../src/services/retrieval.js';
import type { RetrievedQaChunk } from '../src/services/qaRetrieval.js';

/**
 * Fix track B regressions (2026-12-13): AI assistant English/no-answer,
 * photo diagnosis + fertilizer OCR "not analysed", officer assistant.
 * Root cause was the retired gemini-1.5-flash default (plus a
 * thinkingConfig field older models reject): every LLM call failed.
 */

const mockRetrieve = vi.hoisted(() => vi.fn());
vi.mock('../src/services/qaRetrieval.js', () => ({
  retrieveVerifiedChunksForQuestion: mockRetrieve,
}));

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

const qaChunk: RetrievedQaChunk = {
  ...chunks[0],
  retrievedAt: '2026-11-10T00:00:00.000Z',
  score: 6,
};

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

function geminiError(status: number) {
  return { ok: false, status, json: async () => ({ error: { status } }) };
}

const saved = { provider: env.LLM_PROVIDER, apiKey: env.LLM_API_KEY, model: env.LLM_MODEL };

beforeEach(() => {
  env.LLM_PROVIDER = 'gemini';
  env.LLM_API_KEY = 'test-key';
  env.LLM_MODEL = 'gemini-3.8-flash';
  mockRetrieve.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  env.LLM_PROVIDER = saved.provider;
  env.LLM_API_KEY = saved.apiKey;
  env.LLM_MODEL = saved.model;
});

describe('Gemini model chain (retired-model root cause)', () => {
  it('skips retired models and starts at the current flash model', () => {
    expect(isRetiredGeminiModel('gemini-1.5-flash')).toBe(true);
    // 2.0/2.5 flash 404 for new users (live diagnostics 2026-12-15):
    // a stale LLM_MODEL naming one is skipped, never called.
    for (const retired of [
      'gemini-2.5-flash',
      'gemini-2.5-flash-lite',
      'gemini-2.0-flash',
      'gemini-2.0-flash-lite',
    ]) {
      expect(isRetiredGeminiModel(retired)).toBe(true);
      expect(geminiModelChain(retired)).toEqual([
        'gemini-3.8-flash',
        'gemini-3.5-flash-lite',
      ]);
    }
    expect(geminiModelChain('gemini-1.5-flash')[0]).toBe('gemini-3.8-flash');
    expect(geminiModelChain('gemini-1.5-flash')).not.toContain('gemini-1.5-flash');
  });

  it('keeps a configured current model first, de-duplicated', () => {
    const chain = geminiModelChain('gemini-3.5-flash-lite');
    expect(chain[0]).toBe('gemini-3.5-flash-lite');
    expect(new Set(chain).size).toBe(chain.length);
  });

  it('only sends thinkingConfig to Gemini 2.5+', () => {
    expect(supportsThinkingConfig('gemini-3.8-flash')).toBe(true);
    expect(supportsThinkingConfig('gemini-3.5-flash-lite')).toBe(true);
    expect(supportsThinkingConfig('gemini-2.0-flash')).toBe(false);
    expect(supportsThinkingConfig('gemini-1.5-flash')).toBe(false);
  });

  it('falls back to the next model when the first fails (429)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(geminiError(429))
      .mockResolvedValueOnce(
        geminiReply({ answer: 'জমা পানি বের করে দিন।', sourceIndexes: [0] }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { draft, failureReason, meta } = await generateGroundedAnswer({
      question: 'ধানক্ষেতে জমা পানি কীভাবে সামলাব?',
      language: 'bn',
      chunks,
      escalate: false,
    });

    expect(failureReason).toBeNull();
    expect(draft?.answer).toContain('পানি');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain('gemini-3.5-flash-lite');
    expect(meta?.modelUsed).toBe('gemini-3.5-flash-lite');
  });
});

describe('Answer-language contract', () => {
  it('Bangla-script question always resolves to Bangla', () => {
    expect(resolveAnswerLanguage('ধানক্ষেতে পানি জমেছে, কী করব?', 'en')).toBe('bn');
    expect(resolveAnswerLanguage('How do I drain the field?', 'en')).toBe('en');
    expect(resolveAnswerLanguage('How do I drain the field?', 'bn')).toBe('bn');
    expect(resolveAnswerLanguage('How do I drain the field?')).toBe('bn');
  });

  it('regenerates when the model answers a Bangla question in English', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        geminiReply({ answer: 'Drain the standing water.', sourceIndexes: [0] }),
      )
      .mockResolvedValueOnce(
        geminiReply({ answer: 'জমা পানি বের করে দিন।', sourceIndexes: [0] }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { draft, failureReason } = await generateGroundedAnswer({
      question: 'ধানক্ষেতে জমা পানি কীভাবে সামলাব?',
      language: 'bn',
      chunks,
      escalate: false,
    });

    expect(failureReason).toBeNull();
    expect(draft?.answer).toContain('পানি');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('Bangla question with an English UI flag still gets a Bangla answer', async () => {
    env.LLM_API_KEY = ''; // LLM unavailable -> grounded fallback path
    mockRetrieve.mockResolvedValue([qaChunk]);

    const result = await askAdvisorLegacy({
      question: 'ধানক্ষেতে জমা পানি কীভাবে সামলাব?',
      language: 'en',
    });

    expect(result.language).toBe('bn');
    expect(result.answer).not.toContain(qaChunk.text);
    expect(result.answer).not.toContain('স্বয়ংক্রিয় উত্তর তৈরি করা যায়নি');
  });
});

describe('Grounded fallback is never a bare no-answer', () => {
  it('with excerpts: never dumps raw excerpt text as the answer', () => {
    const answer = fallbackAnswer('bn', [qaChunk]);
    expect(answer).not.toContain(qaChunk.text);
    expect(answer).toContain('কৃষি কর্মকর্তা');
    expect(answer).not.toContain('স্বয়ংক্রিয় উত্তর তৈরি করা যায়নি');
    expect(answer).not.toContain('could not be generated');
  });

  it('without excerpts: honest guidance with a concrete next step', () => {
    const answer = fallbackAnswer('bn', []);
    expect(answer).toContain('কৃষি কর্মকর্তা');
    expect(answer.length).toBeGreaterThan(80);
  });
});

describe('Officer audience framing', () => {
  it('officer prompt asks for district insight / advisory drafting', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(geminiReply({ answer: 'জেলার ঝুঁকি সংক্ষেপ।', sourceIndexes: [0] }));
    vi.stubGlobal('fetch', fetchMock);

    await generateGroundedAnswer({
      question: 'আমার জেলার ঝুঁকি সংক্ষেপে বলুন',
      language: 'bn',
      chunks,
      escalate: false,
      audience: 'officer',
      officerDistrict: 'Bogura',
    });

    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    const prompt = body.contents[0].parts[0].text as string;
    expect(prompt).toContain('extension officer');
    expect(prompt).toContain('Bogura');
  });
});

describe('Photo diagnosis / OCR error paths', () => {
  const diagnosisPayload = {
    possibleCauses: [
      {
        nameBn: 'ব্লাস্ট',
        nameEn: 'Blast',
        likelihood: 'medium',
        signsBn: 'পাতায় দাগ',
        signsEn: 'Leaf spots',
      },
    ],
    actionsBn: ['আক্রান্ত পাতা সরিয়ে ফেলুন'],
    actionsEn: ['Remove infected leaves'],
    seeOfficer: true,
    unclear: false,
    unclearReasonBn: null,
    unclearReasonEn: null,
  };
  const knownPests = [{ name: 'Blast', nameBn: 'ব্লাস্ট' }];

  it('diagnosis falls back across models on HTTP failure', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(geminiError(404))
      .mockResolvedValueOnce(geminiReply(diagnosisPayload));
    vi.stubGlobal('fetch', fetchMock);

    const { draft, failureReason } = await diagnoseCropPhoto({
      imageBase64: 'aGVsbG8=',
      mimeType: 'image/jpeg',
      cropKey: 'rice',
      knownPests,
    });

    expect(failureReason).toBeNull();
    expect(draft?.possibleCauses[0].nameEn).toBe('Blast');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('diagnosis retries once on an unusable reply, then succeeds', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'not json' }] } }],
        }),
      })
      .mockResolvedValueOnce(geminiReply(diagnosisPayload));
    vi.stubGlobal('fetch', fetchMock);

    const { draft } = await diagnoseCropPhoto({
      imageBase64: 'aGVsbG8=',
      mimeType: 'image/jpeg',
      knownPests,
    });

    expect(draft?.possibleCauses).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('diagnosis reports an honest failure when every model fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(geminiError(500)));

    const { draft, failureReason } = await diagnoseCropPhoto({
      imageBase64: 'aGVsbG8=',
      mimeType: 'image/jpeg',
      knownPests,
    });

    expect(draft).toBeNull();
    expect(failureReason).toBe('http_500');
  });

  it('OCR retries once on an unusable reply, then succeeds', async () => {
    const ocrPayload = {
      matchedProductId: 'urea',
      extracted: { name: 'Urea', nameBn: null, npk: '46-0-0', weight: '50 kg', manufacturer: null },
      unclear: false,
      unclearReasonBn: null,
      unclearReasonEn: null,
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"broken"' }] } }],
        }),
      })
      .mockResolvedValueOnce(geminiReply(ocrPayload));
    vi.stubGlobal('fetch', fetchMock);

    const { draft, failureReason } = await ocrFertilizerLabel({
      imageBase64: 'aGVsbG8=',
      mimeType: 'image/jpeg',
      knownFertilizers: [{ id: 'urea', name: 'Urea', nameBn: 'ইউরিয়া' }],
    });

    expect(failureReason).toBeNull();
    expect(draft?.matchedProductId).toBe('urea');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('OCR reports an honest failure when every model fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(geminiError(503)));

    const { draft, failureReason } = await ocrFertilizerLabel({
      imageBase64: 'aGVsbG8=',
      mimeType: 'image/jpeg',
      knownFertilizers: [{ id: 'urea', name: 'Urea', nameBn: 'ইউরিয়া' }],
    });

    expect(draft).toBeNull();
    expect(failureReason).toBe('http_503');
  });
});

describe('Roman Bangla + lite 400 self-heal (2026-12-16)', () => {
  it('Roman Bangla question resolves to Bangla even with en flag', () => {
    expect(resolveAnswerLanguage('dhan lagano suru kotbo kobe theke', 'en')).toBe('bn');
  });
  it('OCR: 503 on standard, 400 on lite full config, minimal retry succeeds', async () => {
    const ok = geminiReply({ matchedProductId:'urea', extracted:{name:'UREA',nameBn:null,npk:'46-0-0',weight:'50 kg',manufacturer:null}, unclear:false, unclearReasonBn:null, unclearReasonEn:null });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(geminiError(503))
      .mockResolvedValueOnce(geminiError(503))
      .mockResolvedValueOnce(geminiError(400))
      .mockResolvedValueOnce(ok);
    vi.stubGlobal('fetch', fetchMock);
    const { draft, failureReason } = await ocrFertilizerLabel({ imageBase64:'aGVsbG8=', mimeType:'image/png', knownFertilizers:[{id:'urea',name:'Urea',nameBn:'ইউরিয়া'}] });
    expect(failureReason).toBeNull();
    expect(draft?.matchedProductId).toBe('urea');
    const lastBody = JSON.parse(fetchMock.mock.calls.at(-1)![1].body as string);
    expect(lastBody.generationConfig.thinkingConfig).toBeUndefined();
    expect(lastBody.generationConfig.responseMimeType).toBeUndefined();
  });
});
