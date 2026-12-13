import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env.js';
import {
  clearContextCacheRegistry,
  getOrCreateContextCache,
} from '../src/services/geminiContextCache.js';
import {
  decideModelRouting,
  estimateTokens,
  renderHistoryBlock,
  trimConversationHistory,
} from '../src/services/tokenOptimization.js';
import {
  buildHydeRetrievalQuery,
  cosineSimilarity,
  dedupChunksByEmbedding,
  lexicalEmbeddingRerank,
  loadBgeCrossEncoder,
  reciprocalRankFusion,
  rerankChunks,
  splitSemanticChunks,
} from '../src/services/ragUpgrades.js';
import { generateGroundedAnswer } from '../src/services/llm.js';
import { ingestVerifiedChunks, type VectorPool } from '../src/services/vectorStore.js';
import type { RetrievedChunk } from '../src/services/retrieval.js';

/**
 * Round 3 Track A: token optimization + RAG upgrades.
 * Zero new env = previous behaviour; every feature is env-gated and
 * falls back honestly. No Graph RAG anywhere.
 */

const R3A_ENV_KEYS = [
  'GEMINI_CONTEXT_CACHE',
  'GEMINI_CACHE_MIN_TOKENS',
  'LLM_MODEL_ROUTING',
  'LLM_CHEAP_MODEL',
  'ADVISOR_HYDE',
  'RAG_RERANK_BGE',
] as const;

const savedEnv = { provider: env.LLM_PROVIDER, apiKey: env.LLM_API_KEY, model: env.LLM_MODEL };

beforeEach(() => {
  for (const key of R3A_ENV_KEYS) delete process.env[key];
  clearContextCacheRegistry();
  env.LLM_PROVIDER = 'gemini';
  env.LLM_API_KEY = 'test-key';
  env.LLM_MODEL = 'gemini-2.5-flash';
});

afterEach(() => {
  for (const key of R3A_ENV_KEYS) delete process.env[key];
  vi.unstubAllGlobals();
  env.LLM_PROVIDER = savedEnv.provider;
  env.LLM_API_KEY = savedEnv.apiKey;
  env.LLM_MODEL = savedEnv.model;
});

/* ------------------------------------------------------------------ */
/* 1. Gemini context caching                                           */
/* ------------------------------------------------------------------ */

describe('R3A-1 Gemini context caching', () => {
  const longContext = 'verified excerpt about rice drainage. '.repeat(200);

  it('disabled by default: no fetch, outcome disabled', async () => {
    const fetchFn = vi.fn();
    const result = await getOrCreateContextCache({
      model: 'gemini-2.5-flash',
      stableContext: longContext,
      deps: { fetchFn: fetchFn as never },
    });
    expect(result).toMatchObject({ name: null, outcome: 'disabled' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('below minimum tokens: skips honestly instead of claiming a cache', async () => {
    process.env.GEMINI_CONTEXT_CACHE = '1';
    const fetchFn = vi.fn();
    const result = await getOrCreateContextCache({
      model: 'gemini-2.5-flash',
      stableContext: 'short context',
      deps: { fetchFn: fetchFn as never },
    });
    expect(result.outcome).toBe('below_min_tokens');
    expect(result.name).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('creates once via cachedContents, then hits the registry', async () => {
    process.env.GEMINI_CONTEXT_CACHE = '1';
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ name: 'cachedContents/abc123' }),
    });
    const first = await getOrCreateContextCache({
      model: 'gemini-2.5-flash',
      stableContext: longContext,
      deps: { fetchFn: fetchFn as never },
    });
    expect(first).toMatchObject({ name: 'cachedContents/abc123', outcome: 'created' });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/cachedContents');
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe('models/gemini-2.5-flash');
    expect(body.ttl).toBe('3600s');
    expect(body.contents[0].parts[0].text).toContain('rice drainage');

    const second = await getOrCreateContextCache({
      model: 'gemini-2.5-flash',
      stableContext: longContext,
      deps: { fetchFn: fetchFn as never },
    });
    expect(second).toMatchObject({ name: 'cachedContents/abc123', outcome: 'hit' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('cache API error falls back (name null), never throws', async () => {
    process.env.GEMINI_CONTEXT_CACHE = '1';
    const fetchFn = vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({}) });
    const result = await getOrCreateContextCache({
      model: 'gemini-2.5-flash',
      stableContext: longContext,
      deps: { fetchFn: fetchFn as never },
    });
    expect(result).toMatchObject({ name: null, outcome: 'error_fallback' });
  });
});

/* ------------------------------------------------------------------ */
/* 2. Semantic dedup at ingest                                         */
/* ------------------------------------------------------------------ */

describe('R3A-2 semantic chunk dedup', () => {
  it('cosine similarity basics', () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosineSimilarity([], [])).toBe(0);
  });

  it('skips near-duplicates above threshold, keeps distinct chunks', () => {
    const items = [
      { chunkId: 'a', embedding: [1, 0, 0] },
      { chunkId: 'b', embedding: [0.999, 0.01, 0] }, // near-duplicate of a
      { chunkId: 'c', embedding: [0, 1, 0] },
    ];
    const { kept, duplicates } = dedupChunksByEmbedding(items, 0.95);
    expect(kept.map((item) => item.chunkId)).toEqual(['a', 'c']);
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0].item.chunkId).toBe('b');
    expect(duplicates[0].matchedId).toBe('a');
    expect(duplicates[0].similarity).toBeGreaterThan(0.95);
  });

  it('ingest reports duplicatesSkipped and upserts only kept chunks', async () => {
    const queries: string[] = [];
    const pool: VectorPool = {
      query: async (text: string) => {
        queries.push(text);
        return { rows: [] };
      },
    };
    const embedding = (seed: number) =>
      Array.from({ length: 768 }, (_, i) => (i === seed ? 1 : 0));
    const result = await ingestVerifiedChunks({
      pool,
      loadChunks: async () => [
        { chunkId: '1', text: 'drain the field', sourceUrl: 'https://x' },
        { chunkId: '2', text: 'drain the field again', sourceUrl: 'https://x' },
        { chunkId: '3', text: 'apply urea', sourceUrl: 'https://x' },
      ],
      embed: async (text) => (text.startsWith('drain') ? embedding(0) : embedding(1)),
    });
    expect(result).toEqual({
      total: 3,
      embedded: 2,
      skipped: 0,
      duplicatesSkipped: 1,
      semanticSubChunks: 0,
    });
    expect(queries).toHaveLength(2);
  });
});

/* ------------------------------------------------------------------ */
/* 3. Cheap-model routing                                              */
/* ------------------------------------------------------------------ */

describe('R3A-3 cheap-model routing', () => {
  const base = { question: 'How much urea for rice?', chunkCount: 3, topChunkScore: 9 };

  it('disabled by default: always standard model', () => {
    const decision = decideModelRouting(base);
    expect(decision).toMatchObject({ tier: 'standard', routedCheap: false, reason: 'routing_disabled' });
  });

  it('short question + strong retrieval routes cheap when enabled', () => {
    process.env.LLM_MODEL_ROUTING = '1';
    const decision = decideModelRouting(base);
    expect(decision).toMatchObject({
      tier: 'cheap',
      model: 'gemini-2.5-flash-lite',
      routedCheap: true,
      reason: 'short_question_strong_retrieval',
    });
  });

  it('greeting/FAQ routes cheap; custom cheap model from env', () => {
    process.env.LLM_MODEL_ROUTING = '1';
    process.env.LLM_CHEAP_MODEL = 'gemini-2.5-flash-lite';
    const decision = decideModelRouting({
      question: 'আসসালামু আলাইকুম',
      chunkCount: 1,
      topChunkScore: 2,
    });
    expect(decision).toMatchObject({ tier: 'cheap', model: 'gemini-2.5-flash-lite', reason: 'greeting_or_faq' });
  });

  it('never cheap: escalation, strict retry, weak retrieval, complex question, no chunks', () => {
    process.env.LLM_MODEL_ROUTING = '1';
    expect(decideModelRouting({ ...base, escalate: true }).reason).toBe('chemical_dose_escalation');
    expect(decideModelRouting({ ...base, strictGrounding: true }).reason).toBe('strict_grounding_retry');
    expect(decideModelRouting({ ...base, topChunkScore: 2 }).reason).toBe('weak_retrieval_match');
    expect(decideModelRouting({ ...base, chunkCount: 0 }).reason).toBe('no_retrieval_constraint');
    const complex = decideModelRouting({
      question:
        'My aman rice in the low-lying plot has yellowing leaves after three days of heavy rain and I also want a full fertilizer and irrigation plan for the rest of the season please explain in detail',
      chunkCount: 5,
      topChunkScore: 10,
    });
    expect(complex).toMatchObject({ tier: 'standard', reason: 'complex_question' });
  });
});

/* ------------------------------------------------------------------ */
/* 4. Sliding-window history trimming                                  */
/* ------------------------------------------------------------------ */

describe('R3A-4 sliding-window history trimming', () => {
  const turns = Array.from({ length: 10 }, (_, i) => ({
    role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
    content: `turn ${i} about rice`,
  }));

  it('keeps last N turns, placeholder honestly says omitted, not summarised', () => {
    const trimmed = trimConversationHistory(turns, { maxTurns: 6, language: 'en' });
    expect(trimmed.turns).toHaveLength(6);
    expect(trimmed.turns[0].content).toBe('turn 4 about rice');
    expect(trimmed.omittedTurns).toBe(4);
    expect(trimmed.omittedPlaceholder).toContain('omitted to save tokens');
    expect(trimmed.omittedPlaceholder).toContain('not an AI summary');
    expect(trimmed.estimatedTokens).toBeLessThan(trimmed.originalEstimatedTokens + 60);
    const block = renderHistoryBlock(trimmed);
    expect(block).toContain('NOT a verified source');
    expect(block).toContain('Farmer: turn 4 about rice');
  });

  it('under the window: everything kept, no placeholder; empty history = empty block', () => {
    const trimmed = trimConversationHistory(turns.slice(0, 3), { maxTurns: 6 });
    expect(trimmed.turns).toHaveLength(3);
    expect(trimmed.omittedPlaceholder).toBeNull();
    expect(renderHistoryBlock(trimConversationHistory(undefined))).toBe('');
  });

  it('token estimate is a labelled heuristic (Bangla denser than ASCII)', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('ধানক্ষেত')).toBeGreaterThan(estimateTokens('rice'));
  });
});

/* ------------------------------------------------------------------ */
/* 5. Hybrid search RRF                                                */
/* ------------------------------------------------------------------ */

describe('R3A-5 hybrid search reciprocal rank fusion', () => {
  it('item in both lists outranks single-list items; scores normalized', () => {
    const fused = reciprocalRankFusion(
      [
        { name: 'keyword', items: [{ id: 'kw-top' }, { id: 'both' }] },
        { name: 'vector', items: [{ id: 'both' }, { id: 'vec-only' }] },
      ],
      (item) => item.id,
    );
    expect(fused[0].item.id).toBe('both');
    expect(fused[0].foundIn).toEqual(['keyword', 'vector']);
    expect(fused[0].fusedScore).toBeLessThanOrEqual(1);
    expect(fused[0].fusedScore).toBeGreaterThan(fused[1].fusedScore);
  });

  it('top of both lists normalizes to 1', () => {
    const fused = reciprocalRankFusion(
      [
        { name: 'keyword', items: [{ id: 'x' }] },
        { name: 'vector', items: [{ id: 'x' }] },
      ],
      (item) => item.id,
    );
    expect(fused[0].fusedScore).toBeCloseTo(1);
  });
});

/* ------------------------------------------------------------------ */
/* 6. HyDE query rewriting                                             */
/* ------------------------------------------------------------------ */

describe('R3A-6 HyDE query rewriting', () => {
  it('off by default: generator never called, original query', async () => {
    const generate = vi.fn(async () => 'hypothetical passage');
    const result = await buildHydeRetrievalQuery('rice yellowing?', generate);
    expect(result).toMatchObject({ retrievalQuery: 'rice yellowing?', hydeUsed: false });
    expect(generate).not.toHaveBeenCalled();
  });

  it('enabled: retrieval query = question + hypothetical passage', async () => {
    process.env.ADVISOR_HYDE = '1';
    const result = await buildHydeRetrievalQuery(
      'rice yellowing?',
      async () => 'Nitrogen deficiency causes yellowing of older leaves.',
    );
    expect(result.hydeUsed).toBe(true);
    expect(result.retrievalQuery).toContain('rice yellowing?');
    expect(result.retrievalQuery).toContain('Nitrogen deficiency');
  });

  it('enabled but generation fails/empty: falls back to original query', async () => {
    process.env.ADVISOR_HYDE = '1';
    const thrown = await buildHydeRetrievalQuery('q', async () => {
      throw new Error('llm down');
    });
    expect(thrown).toMatchObject({ retrievalQuery: 'q', hydeUsed: false });
    const empty = await buildHydeRetrievalQuery('q', async () => null);
    expect(empty).toMatchObject({ retrievalQuery: 'q', hydeUsed: false });
  });
});

/* ------------------------------------------------------------------ */
/* 7. Reranker (lexical-embedding; BGE-ready interface)                */
/* ------------------------------------------------------------------ */

describe('R3A-7 reranker', () => {
  const chunks = [
    { id: 'a', text: 'General farming advice for all crops.', score: 9 },
    { id: 'b', text: 'Drain standing water from the rice field after heavy rain.', score: 8 },
  ];

  it('lexical-only rerank is labelled exactly that and reorders by overlap', () => {
    const { chunks: reranked, mode } = lexicalEmbeddingRerank(
      'drain water rice field heavy rain',
      chunks,
    );
    expect(mode).toBe('lexical-only');
    expect(reranked[0].id).toBe('b');
  });

  it('with embeddings the mode is lexical-embedding', () => {
    const { mode } = lexicalEmbeddingRerank('drain water', chunks, {
      query: [1, 0],
      byChunkId: new Map([
        ['a', [0, 1]],
        ['b', [1, 0]],
      ]),
    });
    expect(mode).toBe('lexical-embedding');
  });

  it('BGE scorer, when genuinely supplied, is labelled bge-cross-encoder', async () => {
    const { chunks: reranked, mode } = await rerankChunks('q', chunks, {
      crossEncoder: async () => [0.1, 0.9],
    });
    expect(mode).toBe('bge-cross-encoder');
    expect(reranked[0].id).toBe('b');
  });

  it('BGE scorer failure falls back to lexical labelling, never claims BGE', async () => {
    const { mode } = await rerankChunks('drain water rice', chunks, {
      crossEncoder: async () => {
        throw new Error('model load failed');
      },
    });
    expect(mode).toBe('lexical-only');
  });

  it('BGE loader is null unless explicitly enabled (package not a dependency)', async () => {
    expect(await loadBgeCrossEncoder()).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* 8. Semantic chunking                                                */
/* ------------------------------------------------------------------ */

describe('R3A-8 semantic chunking', () => {
  it('short text stays one byte-compatible chunk', async () => {
    const parts = await splitSemanticChunks('Keep the field drained after heavy rain.');
    expect(parts).toEqual([
      { text: 'Keep the field drained after heavy rain.', heading: null, index: 0 },
    ]);
  });

  it('headings start new chunks and are carried as metadata + prefix', async () => {
    const text = [
      '# Drainage',
      'Drain standing water within two days. '.repeat(40),
      '',
      '# Fertilizer',
      'Apply urea in splits at tillering. '.repeat(40),
    ].join('\n');
    const parts = await splitSemanticChunks(text, { maxChars: 400 });
    expect(parts.length).toBeGreaterThanOrEqual(2);
    expect(parts.some((part) => part.heading === 'Drainage')).toBe(true);
    expect(parts.some((part) => part.heading === 'Fertilizer')).toBe(true);
    expect(parts.find((part) => part.heading === 'Fertilizer')?.text).toContain('Fertilizer');
  });

  it('embedding topic shift splits even under the size cap', async () => {
    const text = `${'Drainage guidance for paddy fields. '.repeat(10)}\n\n${'Market prices for onion in Dhaka. '.repeat(10)}`;
    const embed = async (value: string) =>
      value.includes('Drainage') ? [1, 0] : [0, 1];
    const parts = await splitSemanticChunks(text, { maxChars: 5000, embed });
    expect(parts).toHaveLength(2);
  });

  it('ingest with semantic chunking creates #s sub-chunk ids and counts them', async () => {
    const upsertedIds: string[] = [];
    const pool: VectorPool = {
      query: async (_text: string, params?: unknown[]) => {
        upsertedIds.push(String(params?.[0]));
        return { rows: [] };
      },
    };
    const longText = `# Drainage\n${'Drain the field after rain. '.repeat(80)}\n\n# Fertilizer\n${'Apply urea in splits. '.repeat(80)}`;
    let call = 0;
    const result = await ingestVerifiedChunks({
      pool,
      semanticChunking: true,
      loadChunks: async () => [{ chunkId: 'big1', text: longText, sourceUrl: 'https://x' }],
      embed: async () => {
        call += 1;
        return Array.from({ length: 768 }, (_, i) => (i === call ? 1 : 0));
      },
    });
    expect(result.semanticSubChunks).toBeGreaterThanOrEqual(1);
    expect(upsertedIds.every((id) => id.startsWith('big1#s'))).toBe(true);
    expect(result.duplicatesSkipped).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* LLM integration: routing + cache + history through generateGroundedAnswer */
/* ------------------------------------------------------------------ */

describe('R3A LLM integration (mocked fetch)', () => {
  const chunks: RetrievedChunk[] = [
    {
      id: 'chunk-1',
      text: 'Drain standing water from the rice field after heavy rain.',
      topic: 'water',
      cropStage: null,
      sourceTitle: 'BRRI guide',
      publisher: 'BRRI',
      sourceUrl: 'https://example.com/brri',
    },
  ];

  function geminiAnswer() {
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [
                { text: JSON.stringify({ answer: 'Drain the field.', sourceIndexes: [0] }) },
              ],
            },
          },
        ],
      }),
    };
  }

  it('zero new env: standard model, no cachedContent, meta says disabled', async () => {
    const fetchMock = vi.fn().mockResolvedValue(geminiAnswer());
    vi.stubGlobal('fetch', fetchMock);
    const { draft, meta } = await generateGroundedAnswer({
      question: 'How much urea for rice?',
      language: 'en',
      chunks,
      escalate: false,
      topChunkScore: 9,
    });
    expect(draft?.answer).toBe('Drain the field.');
    expect(meta).toMatchObject({
      modelUsed: 'gemini-2.5-flash',
      routingTier: 'standard',
      contextCache: 'disabled',
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('gemini-2.5-flash:generateContent');
    const body = JSON.parse(init.body as string);
    expect(body.cachedContent).toBeUndefined();
    expect(body.contents[0].parts[0].text).toContain('Drain standing water');
  });

  it('routing enabled: simple strong-retrieval question uses the lite model', async () => {
    process.env.LLM_MODEL_ROUTING = '1';
    const fetchMock = vi.fn().mockResolvedValue(geminiAnswer());
    vi.stubGlobal('fetch', fetchMock);
    const { meta } = await generateGroundedAnswer({
      question: 'How much urea for rice?',
      language: 'en',
      chunks,
      escalate: false,
      topChunkScore: 9,
    });
    expect(meta).toMatchObject({ modelUsed: 'gemini-2.5-flash-lite', routingTier: 'cheap' });
    expect(fetchMock.mock.calls[0][0]).toContain('gemini-2.5-flash-lite:generateContent');
  });

  it('context cache enabled: cachedContents created, generate references it, question stays dynamic', async () => {
    process.env.GEMINI_CONTEXT_CACHE = '1';
    process.env.GEMINI_CACHE_MIN_TOKENS = '10';
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ name: 'cachedContents/xyz' }),
      })
      .mockResolvedValueOnce(geminiAnswer());
    vi.stubGlobal('fetch', fetchMock);
    const { draft, meta } = await generateGroundedAnswer({
      question: 'How much urea for rice?',
      language: 'en',
      chunks,
      escalate: false,
      topChunkScore: 9,
    });
    expect(draft?.answer).toBe('Drain the field.');
    expect(meta?.contextCache).toBe('created');
    expect(fetchMock.mock.calls[0][0]).toContain('/v1beta/cachedContents');
    const generateBody = JSON.parse(fetchMock.mock.calls[1][1].body as string);
    expect(generateBody.cachedContent).toBe('cachedContents/xyz');
    expect(generateBody.contents[0].parts[0].text).toContain('How much urea for rice?');
    expect(generateBody.contents[0].parts[0].text).not.toContain('Drain standing water');
  });

  it('context cache failure: uncached full prompt still sent, answer unaffected', async () => {
    process.env.GEMINI_CONTEXT_CACHE = '1';
    process.env.GEMINI_CACHE_MIN_TOKENS = '10';
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({}) })
      .mockResolvedValueOnce(geminiAnswer());
    vi.stubGlobal('fetch', fetchMock);
    const { draft, meta } = await generateGroundedAnswer({
      question: 'How much urea for rice?',
      language: 'en',
      chunks,
      escalate: false,
      topChunkScore: 9,
    });
    expect(draft?.answer).toBe('Drain the field.');
    expect(meta?.contextCache).toBe('error_fallback');
    const generateBody = JSON.parse(fetchMock.mock.calls[1][1].body as string);
    expect(generateBody.cachedContent).toBeUndefined();
    expect(generateBody.contents[0].parts[0].text).toContain('Drain standing water');
  });

  it('history is sliding-window trimmed in the prompt with honest placeholder', async () => {
    const fetchMock = vi.fn().mockResolvedValue(geminiAnswer());
    vi.stubGlobal('fetch', fetchMock);
    const history = Array.from({ length: 10 }, (_, i) => ({
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      content: `history turn ${i}`,
    }));
    await generateGroundedAnswer({
      question: 'How much urea for rice?',
      language: 'en',
      chunks,
      escalate: false,
      topChunkScore: 9,
      history,
    });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    const prompt = body.contents[0].parts[0].text as string;
    expect(prompt).toContain('not an AI summary');
    expect(prompt).toContain('history turn 9');
    expect(prompt).not.toContain('history turn 0');
  });
});
