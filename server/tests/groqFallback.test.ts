import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env.js';
import {
  activeLlmModel,
  diagnoseCropPhoto,
  geminiApiKeys,
  generateGroundedAnswer,
  groqApiKey,
  groqModelChain,
  isLlmConfigured,
} from '../src/services/llm.js';
import type { RetrievedChunk } from '../src/services/retrieval.js';

const chunks: RetrievedChunk[] = [
  {
    id: 'chunk-1',
    text: 'ধানক্ষেতে পানি ধরে রাখুন।',
    topic: 'irrigation',
    cropStage: null,
    sourceTitle: 'Test source',
    publisher: 'DAE',
    sourceUrl: 'https://example.com/source',
  },
];

function groqReply(payload: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      choices: [
        {
          finish_reason: 'stop',
          message: { role: 'assistant', content: JSON.stringify(payload) },
        },
      ],
    }),
  };
}

function groqError(status: number, message = 'rate limit') {
  const errorBody = { error: { message, type: 'api_error' } };
  return {
    ok: false,
    status,
    clone: () => ({ json: async () => errorBody }),
    json: async () => errorBody,
  };
}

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

const saved = {
  provider: env.LLM_PROVIDER,
  apiKey: env.LLM_API_KEY,
  groqKey: env.GROQ_API_KEY,
  groqModel: env.GROQ_MODEL,
  geminiKey: env.GEMINI_API_KEY,
  model: env.LLM_MODEL,
};

beforeEach(() => {
  env.LLM_PROVIDER = 'groq';
  env.LLM_API_KEY = 'gsk_test_groq_key_1234567890';
  env.GROQ_API_KEY = 'gsk_test_groq_key_1234567890';
  env.GROQ_MODEL = 'openai/gpt-oss-120b';
  env.GEMINI_API_KEY = 'AIza_test_gemini_fallback_key';
  env.LLM_MODEL = 'gemini-3.8-flash';
});

afterEach(() => {
  vi.unstubAllGlobals();
  env.LLM_PROVIDER = saved.provider;
  env.LLM_API_KEY = saved.apiKey;
  env.GROQ_API_KEY = saved.groqKey;
  env.GROQ_MODEL = saved.groqModel;
  env.GEMINI_API_KEY = saved.geminiKey;
  env.LLM_MODEL = saved.model;
});

describe('Groq primary with Gemini fallback', () => {
  it('reports Groq as active model, skips retired llama-3.3-70b-versatile, and never sends gsk_ to Gemini', () => {
    expect(isLlmConfigured()).toBe(true);
    expect(activeLlmModel()).toBe('openai/gpt-oss-120b');
    expect(groqApiKey()).toBe('gsk_test_groq_key_1234567890');
    expect(geminiApiKeys()).toEqual(['AIza_test_gemini_fallback_key']);
    expect(groqModelChain('llama-3.3-70b-versatile')).toEqual([
      'openai/gpt-oss-120b',
      'qwen/qwen3.8-27b',
    ]);
  });

  it('uses Groq API as primary when it succeeds', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      groqReply({ answer: 'ধানক্ষেতে পানি ধরে রাখুন।', sourceIndexes: [0] }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { draft, failureReason, meta } = await generateGroundedAnswer({
      question: 'ধানক্ষেতে পানি কীভাবে রাখব?',
      language: 'bn',
      chunks,
      escalate: false,
    });

    expect(failureReason).toBeNull();
    expect(draft?.answer).toContain('পানি');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(init.headers.Authorization).toBe('Bearer gsk_test_groq_key_1234567890');
    expect(JSON.parse(init.body).model).toBe('openai/gpt-oss-120b');
    expect(meta?.modelUsed).toBe('openai/gpt-oss-120b');
  });

  it('tries fast Groq fallback model before falling back to Gemini', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(groqError(429))
      .mockResolvedValueOnce(
        groqReply({ answer: 'ধানক্ষেতে পানি ধরে রাখুন।', sourceIndexes: [0] }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { draft, failureReason, meta } = await generateGroundedAnswer({
      question: 'ধানক্ষেতে পানি কীভাবে রাখব?',
      language: 'bn',
      chunks,
      escalate: false,
    });

    expect(failureReason).toBeNull();
    expect(draft?.answer).toContain('পানি');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).model).toBe('openai/gpt-oss-120b');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).model).toBe('qwen/qwen3.8-27b');
    expect(meta?.modelUsed).toBe('qwen/qwen3.8-27b');
  });

  it('falls back to Gemini when all Groq models fail', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(groqError(429))
      .mockResolvedValueOnce(groqError(503))
      .mockResolvedValueOnce(
        geminiReply({ answer: 'ধানক্ষেতে পানি ধরে রাখুন।', sourceIndexes: [0] }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { draft, failureReason, meta } = await generateGroundedAnswer({
      question: 'ধানক্ষেতে পানি কীভাবে রাখব?',
      language: 'bn',
      chunks,
      escalate: false,
    });

    expect(failureReason).toBeNull();
    expect(draft?.answer).toContain('পানি');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][0]).toContain('generativelanguage.googleapis.com');
    expect(fetchMock.mock.calls[2][1].headers['x-goog-api-key']).toBe('AIza_test_gemini_fallback_key');
    expect(meta?.modelUsed).toBe('gemini-3.8-flash');
  });

  it('uses Gemini fallback for photo diagnosis when LLM_PROVIDER is groq', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      geminiReply({
        possibleCauses: [
          {
            nameBn: 'ব্লাস্ট রোগ',
            nameEn: 'Rice blast',
            likelihood: 'high',
            signsBn: 'পাতায় দাগ',
            signsEn: 'Spots on leaf',
          },
        ],
        actionsBn: ['আক্রান্ত পাতা সরান।'],
        actionsEn: ['Remove affected leaves.'],
        seeOfficer: true,
        unclear: false,
        unclearReasonBn: null,
        unclearReasonEn: null,
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { draft, failureReason } = await diagnoseCropPhoto({
      imageBase64: 'ZmFrZQ==',
      mimeType: 'image/jpeg',
      cropKey: 'rice',
      knownPests: [{ name: 'Rice blast', nameBn: 'ব্লাস্ট রোগ' }],
    });

    expect(failureReason).toBeNull();
    expect(draft?.possibleCauses[0].nameEn).toBe('Rice blast');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('generativelanguage.googleapis.com');
    expect(fetchMock.mock.calls[0][1].headers['x-goog-api-key']).toBe('AIza_test_gemini_fallback_key');
  });
});
