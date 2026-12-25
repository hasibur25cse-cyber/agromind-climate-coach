import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env.js';
import {
  activeLlmModel,
  llmAttemptTimeoutMs,
  LLM_CALL_DEADLINE_MS,
  diagnoseCropPhoto,
  generateGroundedAdvice,
  generateGroundedAnswer,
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

const context = {
  riskType: 'drought',
  level: 'high',
  explanation: 'বৃষ্টি কম হয়েছে।',
  observedValue: 2,
  threshold: 10,
  unit: 'mm',
  crop: 'rice',
  stage: 'vegetative',
  language: 'bn' as const,
};

const advicePayload = {
  actions: [{ text: 'ক্ষেতে পানি ধরে রাখুন।', chunkIndex: 0 }],
  whyThisAdvice: 'বৃষ্টি কম, তাই পানি ধরে রাখা জরুরি।',
};

const answerPayload = {
  answer: 'ক্ষেতে পানি ধরে রাখুন।',
  sourceIndexes: [0],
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

function ollamaReply(payload: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      model: env.OLLAMA_MODEL,
      message: { role: 'assistant', content: JSON.stringify(payload) },
      done: true,
      done_reason: 'stop',
    }),
  };
}

const saved = {
  provider: env.LLM_PROVIDER,
  apiKey: env.LLM_API_KEY,
  geminiKey: env.GEMINI_API_KEY,
  model: env.LLM_MODEL,
  ollamaBaseUrl: env.OLLAMA_BASE_URL,
  ollamaModel: env.OLLAMA_MODEL,
};

beforeEach(() => {
  env.LLM_PROVIDER = 'gemini';
  env.LLM_API_KEY = 'test-key';
  env.GEMINI_API_KEY = undefined;
  env.LLM_MODEL = 'gemini-1.5-flash';
  env.OLLAMA_BASE_URL = 'http://127.0.0.1:11434';
  env.OLLAMA_MODEL = 'qwen2.5:3b';
});

afterEach(() => {
  vi.unstubAllGlobals();
  env.LLM_PROVIDER = saved.provider;
  env.LLM_API_KEY = saved.apiKey;
  env.GEMINI_API_KEY = saved.geminiKey;
  env.LLM_MODEL = saved.model;
  env.OLLAMA_BASE_URL = saved.ollamaBaseUrl;
  env.OLLAMA_MODEL = saved.ollamaModel;
});

describe('LLM provider switch — Gemini (production default)', () => {
  it('is configured only with an API key, and reports the Gemini model', () => {
    expect(isLlmConfigured()).toBe(true);
    // env.LLM_MODEL is the retired gemini-1.5-flash here: it is skipped
    // and the current flash model is what will actually be called.
    expect(activeLlmModel()).toBe('gemini-3.8-flash');
    env.LLM_API_KEY = '';
    expect(isLlmConfigured()).toBe(false);
  });

  it('generateGroundedAdvice calls Gemini generateContent with the API key header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(geminiReply(advicePayload));
    vi.stubGlobal('fetch', fetchMock);

    const { draft, failureReason } = await generateGroundedAdvice(context, chunks);

    expect(failureReason).toBeNull();
    expect(draft?.actions[0].text).toContain('পানি');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',
    );
    expect(init.headers['x-goog-api-key']).toBe('test-key');
    const body = JSON.parse(init.body as string);
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.contents[0].parts[0].text).toContain('ধানক্ষেতে পানি ধরে রাখুন');
  });

  it('generateGroundedAnswer calls Gemini and validates the draft', async () => {
    const fetchMock = vi.fn().mockResolvedValue(geminiReply(answerPayload));
    vi.stubGlobal('fetch', fetchMock);

    const { draft, failureReason } = await generateGroundedAnswer({
      question: 'খরায় কী করব?',
      language: 'bn',
      chunks,
      escalate: false,
    });

    expect(failureReason).toBeNull();
    expect(draft?.sourceIndexes).toEqual([0]);
    expect(fetchMock.mock.calls[0][0]).toContain('generativelanguage.googleapis.com');
  });
});

describe('LLM provider switch — Ollama (local/offline)', () => {
  beforeEach(() => {
    env.LLM_PROVIDER = 'ollama';
    env.LLM_API_KEY = ''; // local provider needs no key
  });

  it('is configured without an API key, and reports the Ollama model', () => {
    expect(isLlmConfigured()).toBe(true);
    expect(activeLlmModel()).toBe('qwen2.5:3b');
    env.OLLAMA_MODEL = 'gemma2:2b';
    expect(activeLlmModel()).toBe('gemma2:2b');
  });

  it('generateGroundedAdvice posts to {OLLAMA_BASE_URL}/api/chat in JSON mode', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ollamaReply(advicePayload));
    vi.stubGlobal('fetch', fetchMock);

    const { draft, failureReason } = await generateGroundedAdvice(context, chunks);

    expect(failureReason).toBeNull();
    expect(draft?.actions[0].chunkIndex).toBe(0);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://127.0.0.1:11434/api/chat');
    expect(init.headers['x-goog-api-key']).toBeUndefined();
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe('qwen2.5:3b');
    expect(body.stream).toBe(false);
    expect(body.format).toBe('json');
    expect(body.messages[0].role).toBe('user');
    expect(body.messages[0].content).toContain('ধানক্ষেতে পানি ধরে রাখুন');
    expect(body.options.temperature).toBe(0.2);
  });

  it('generateGroundedAnswer uses the configured base URL (trailing slash trimmed)', async () => {
    env.OLLAMA_BASE_URL = 'http://localhost:11434/';
    const fetchMock = vi.fn().mockResolvedValue(ollamaReply(answerPayload));
    vi.stubGlobal('fetch', fetchMock);

    const { draft, failureReason } = await generateGroundedAnswer({
      question: 'খরায় কী করব?',
      language: 'bn',
      chunks,
      escalate: false,
    });

    expect(failureReason).toBeNull();
    expect(draft?.answer).toContain('পানি');
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:11434/api/chat');
  });

  it('falls back honestly (null draft) when Ollama is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));

    const { draft, failureReason } = await generateGroundedAdvice(context, chunks);

    expect(draft).toBeNull();
    expect(failureReason).toBe('request_error');
  });

  it('falls back honestly on an Ollama HTTP error (e.g. model not pulled)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) }),
    );

    const { draft, failureReason } = await generateGroundedAnswer({
      question: 'খরায় কী করব?',
      language: 'bn',
      chunks,
      escalate: false,
    });

    expect(draft).toBeNull();
    expect(failureReason).toBe('http_404');
  });

  it('rejects ungrounded Ollama output the same way as Gemini output', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        ollamaReply({ actions: [{ text: 'কিছু করুন।', chunkIndex: 9 }], whyThisAdvice: 'কারণ।' }),
      ),
    );

    const { draft, failureReason } = await generateGroundedAdvice(context, chunks);

    expect(draft).toBeNull();
    expect(failureReason).toContain('invalid_draft');
  });

  it('photo diagnosis honestly refuses: local text models cannot see images', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { draft, failureReason } = await diagnoseCropPhoto({
      imageBase64: 'aGVsbG8=',
      mimeType: 'image/jpeg',
      cropKey: 'rice',
      knownPests: [{ name: 'Blast', nameBn: 'ব্লাস্ট রোগ' }],
    });

    expect(draft).toBeNull();
    expect(failureReason).toBe('vision_not_supported_by_provider');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});


describe('LLM call deadline (audit E)', () => {
  it('bounds the whole model-fallback chain, not just one attempt', () => {
    const start = 1_000_000;
    const deadline = start + LLM_CALL_DEADLINE_MS;
    // First attempt gets the per-attempt cap.
    expect(llmAttemptTimeoutMs(deadline, start)).toBe(25_000);
    // After two slow attempts only the remainder is available.
    expect(llmAttemptTimeoutMs(deadline, start + 40_000)).toBe(10_000);
    // Past (or nearly past) the deadline the chain stops honestly.
    expect(llmAttemptTimeoutMs(deadline, deadline - 500)).toBe(0);
    expect(llmAttemptTimeoutMs(deadline, deadline + 5_000)).toBe(0);
    expect(LLM_CALL_DEADLINE_MS).toBeLessThan(60_000);
  });
});
