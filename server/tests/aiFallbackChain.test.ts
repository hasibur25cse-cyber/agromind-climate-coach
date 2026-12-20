import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env.js';
import {
  geminiApiKeys,
  generateGeneralAnswer,
  generateGroundedAnswer,
  getAiDiagnostics,
  isLlmConfigured,
} from '../src/services/llm.js';
import { buildAiStatus } from '../src/services/aiStatus.js';
import { askAdvisorLegacy } from '../src/services/advisorQa.js';
import type { RetrievedChunk } from '../src/services/retrieval.js';

/**
 * Overnight batch 1 (AI backup/fluency): the fallback chain
 * primary gemini-3.8-flash -> lite gemini-3.5-flash-lite -> alternate
 * key (env-gated) -> honest Bangla template, with retries matched to
 * the failure class (429/404 fall through, 503 brief retry, 400
 * minimal-config retry, 401/403 straight to the alternate key).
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
  const body = { error: { status: 'ERR', message: `http ${status}` } };
  return { ok: false, status, clone: () => ({ json: async () => body }), json: async () => body };
}

const saved = {
  provider: env.LLM_PROVIDER,
  apiKey: env.LLM_API_KEY,
  altKey: env.GEMINI_API_KEY,
  model: env.LLM_MODEL,
};

beforeEach(() => {
  env.LLM_PROVIDER = 'gemini';
  env.LLM_API_KEY = 'primary-test-key';
  env.GEMINI_API_KEY = undefined;
  env.LLM_MODEL = 'gemini-3.8-flash';
  mockRetrieve.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  env.LLM_PROVIDER = saved.provider;
  env.LLM_API_KEY = saved.apiKey;
  env.GEMINI_API_KEY = saved.altKey;
  env.LLM_MODEL = saved.model;
});

describe('AI fallback chain (primary -> lite -> alternate key -> template)', () => {
  it('429 on the primary model falls through to the lite model', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(geminiError(429))
      .mockResolvedValueOnce(geminiReply({ answer: 'জমা পানি বের করে দিন।', sourceIndexes: [0] }));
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
    expect(fetchMock.mock.calls[0][0]).toContain('gemini-3.8-flash');
    expect(fetchMock.mock.calls[1][0]).toContain('gemini-3.5-flash-lite');
    expect(meta?.modelUsed).toBe('gemini-3.5-flash-lite');
  });

  it('404 (retired/unknown model) skips to the next model without a same-model retry', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(geminiError(404))
      .mockResolvedValueOnce(geminiReply({ answer: 'জমা পানি বের করে দিন।', sourceIndexes: [0] }));
    vi.stubGlobal('fetch', fetchMock);

    const { draft } = await generateGroundedAnswer({
      question: 'ধানক্ষেতে জমা পানি কীভাবে সামলাব?',
      language: 'bn',
      chunks,
      escalate: false,
    });

    expect(draft?.answer).toContain('পানি');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain('gemini-3.5-flash-lite');
  });

  it('400 retries the same model once with a minimal generationConfig', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(geminiError(400))
      .mockResolvedValueOnce(geminiReply({ answer: 'জমা পানি বের করে দিন।', sourceIndexes: [0] }));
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
    expect(fetchMock.mock.calls[1][0]).toContain('gemini-3.8-flash');
    const retryBody = JSON.parse(fetchMock.mock.calls[1][1].body as string);
    expect(retryBody.generationConfig.thinkingConfig).toBeUndefined();
    expect(retryBody.generationConfig.responseMimeType).toBeUndefined();
    expect(retryBody.generationConfig.maxOutputTokens).toBe(4096);
  });

  it('sends thinkingBudget 0 with a non-truncating output budget', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(geminiReply({ answer: 'জমা পানি বের করে দিন।', sourceIndexes: [0] }));
    vi.stubGlobal('fetch', fetchMock);

    await generateGroundedAnswer({
      question: 'ধানক্ষেতে জমা পানি কীভাবে সামলাব?',
      language: 'bn',
      chunks,
      escalate: false,
    });

    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 });
    expect(body.generationConfig.maxOutputTokens).toBeGreaterThanOrEqual(4096);
  });

  it('403 on the primary key goes straight to the alternate key (no doomed lite call)', async () => {
    env.GEMINI_API_KEY = 'alternate-test-key';
    const seen: Array<{ key: string; url: string }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: { headers: Record<string, string> }) => {
        const key = init.headers['x-goog-api-key'];
        seen.push({ key, url });
        if (key === 'primary-test-key') return geminiError(403);
        return geminiReply({ answer: 'ডিসেম্বরে বোরো চারা রোপণ করুন।' });
      }),
    );

    const result = await generateGeneralAnswer({ question: 'বোরো ধান কবে লাগাব?', language: 'bn' });

    expect(result.answer).toContain('ডিসেম্বরে');
    expect(seen.map((s) => s.key)).toEqual(['primary-test-key', 'alternate-test-key']);
    expect(seen[1].url).toContain('gemini-3.8-flash');
  });

  it('alternate key is tried after a 5xx failure of the whole primary-key chain', async () => {
    env.GEMINI_API_KEY = 'alternate-test-key';
    const keysSeen: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: { headers: Record<string, string> }) => {
        const key = init.headers['x-goog-api-key'];
        keysSeen.push(key);
        if (key === 'primary-test-key') return geminiError(503);
        return geminiReply({ answer: 'ডিসেম্বরে বোরো চারা রোপণ করুন।' });
      }),
    );

    const result = await generateGeneralAnswer({ question: 'বোরো ধান কবে লাগাব?', language: 'bn' });

    expect(result.answer).toContain('ডিসেম্বরে');
    expect(keysSeen).toContain('alternate-test-key');
  });

  it('a GEMINI_API_KEY-only deployment counts as configured and answers', async () => {
    env.LLM_API_KEY = '';
    env.GEMINI_API_KEY = 'only-test-key';
    expect(geminiApiKeys()).toEqual(['only-test-key']);
    expect(isLlmConfigured()).toBe(true);
    expect(buildAiStatus({ LLM_PROVIDER: 'gemini', GEMINI_API_KEY: 'x' }).llmConfigured).toBe(true);

    const keysSeen: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: { headers: Record<string, string> }) => {
        keysSeen.push(init.headers['x-goog-api-key']);
        return geminiReply({ answer: 'ডিসেম্বরে বোরো চারা রোপণ করুন।' });
      }),
    );

    const result = await generateGeneralAnswer({ question: 'বোরো ধান কবে লাগাব?', language: 'bn' });
    expect(result.answer).toContain('ডিসেম্বরে');
    expect(keysSeen).toEqual(['only-test-key']);
    // The sole key is the primary, not an "alternate".
    expect(getAiDiagnostics().apiKeyConfigured).toBe(true);
    expect(getAiDiagnostics().alternateKeyConfigured).toBe(false);
  });

  it('diagnostics reflect the real chain and alternate-key state', () => {
    env.GEMINI_API_KEY = 'alternate-test-key';
    const diagnostics = getAiDiagnostics();
    expect(diagnostics.models).toEqual(['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
    expect(diagnostics.apiKeyConfigured).toBe(true);
    expect(diagnostics.alternateKeyConfigured).toBe(true);
    expect(diagnostics.provider).toBe('gemini');
  });

  it('when every model fails the assistant returns a non-empty Bangla template, never blank', async () => {
    mockRetrieve.mockResolvedValue([
      { ...chunks[0], retrievedAt: '2026-11-10T00:00:00.000Z', score: 6 },
    ]);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(geminiError(503)));

    const result = await askAdvisorLegacy({
      question: 'ধানক্ষেতে জমা পানি কীভাবে সামলাব?',
      language: 'bn',
    });

    expect(result.answer.length).toBeGreaterThan(40);
    expect(result.answer).toMatch(/[\u0980-\u09FF]/);
    expect(result.answer).not.toContain(chunks[0].text);
    expect(result.dataGaps).toContain('LLM_ANSWER_NOT_GENERATED');
  });
});
