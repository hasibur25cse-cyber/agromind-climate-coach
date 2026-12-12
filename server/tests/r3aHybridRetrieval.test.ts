import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Round 3 Track A: hybrid keyword+vector search (RRF) and reranking in
 * qaRetrieval. Both env-gated; keyword-only fallback unchanged.
 */

const { semanticRetrieveChunks, isVectorStoreConfigured } = vi.hoisted(() => ({
  semanticRetrieveChunks: vi.fn(),
  isVectorStoreConfigured: vi.fn(),
}));

vi.mock('../src/services/vectorStore.js', () => ({
  isVectorStoreConfigured: () => isVectorStoreConfigured(),
  semanticRetrieveChunks: (...args: unknown[]) => semanticRetrieveChunks(...args),
}));

vi.mock('../src/models/KnowledgeChunk.js', () => ({
  KnowledgeChunk: {
    find: () => ({
      populate: () => ({
        lean: async () => [
          {
            _id: { toString: () => 'kw1' },
            text: 'Keep the field drained after heavy rain.',
            topic: 'water',
            tags: ['drainage'],
            crop: 'rice',
            metadata: {},
            source: {
              title: 'BRRI guide',
              publisher: 'BRRI',
              url: 'https://example.com/brri',
              status: 'verified',
              retrievedAt: '2026-01-01T00:00:00.000Z',
            },
          },
          {
            _id: { toString: () => 'shared1' },
            text: 'Drain standing water from the field after heavy rain.',
            topic: 'water',
            tags: ['drainage'],
            crop: 'rice',
            metadata: {},
            source: {
              title: 'BRRI guide',
              publisher: 'BRRI',
              url: 'https://example.com/brri',
              status: 'verified',
              retrievedAt: '2026-01-01T00:00:00.000Z',
            },
          },
        ],
      }),
    }),
  },
}));

import { retrieveVerifiedChunksForQuestion } from '../src/services/qaRetrieval.js';

const vectorHit = {
  chunkId: 'shared1',
  text: 'Drain standing water from the field after heavy rain.',
  topic: 'water',
  cropStage: null,
  cropKey: 'rice',
  sourceTitle: 'BRRI guide',
  publisher: 'BRRI',
  sourceUrl: 'https://example.com/brri',
  retrievedAt: '2026-01-01T00:00:00.000Z',
  similarity: 0.85,
  score: 10.5,
};

beforeEach(() => {
  semanticRetrieveChunks.mockReset();
  isVectorStoreConfigured.mockReset();
  delete process.env.RAG_HYBRID_SEARCH;
  delete process.env.RAG_RERANK;
});

afterEach(() => {
  delete process.env.RAG_HYBRID_SEARCH;
  delete process.env.RAG_RERANK;
});

describe('R3A hybrid search + rerank in qaRetrieval', () => {
  it('hybrid off (default): vector hits returned as before, mode vector', async () => {
    isVectorStoreConfigured.mockReturnValue(true);
    semanticRetrieveChunks.mockResolvedValue([vectorHit]);
    const chunks = await retrieveVerifiedChunksForQuestion({
      question: 'field drained heavy rain',
    });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ id: 'shared1', score: 10.5, retrievalMode: 'vector' });
  });

  it('hybrid on: keyword+vector fused with RRF, shared chunk first, mode hybrid-rrf', async () => {
    process.env.RAG_HYBRID_SEARCH = '1';
    isVectorStoreConfigured.mockReturnValue(true);
    semanticRetrieveChunks.mockResolvedValue([vectorHit]);
    const chunks = await retrieveVerifiedChunksForQuestion({
      question: 'field drained heavy rain',
    });
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0].id).toBe('shared1');
    expect(chunks[0].retrievalMode).toBe('hybrid-rrf');
    // Normalized to the 0-10 scale the weak-match threshold expects.
    expect(chunks[0].score).toBeGreaterThan(4);
    expect(chunks[0].score).toBeLessThanOrEqual(10);
  });

  it('hybrid on but vector empty: keyword-only fallback unchanged', async () => {
    process.env.RAG_HYBRID_SEARCH = '1';
    isVectorStoreConfigured.mockReturnValue(true);
    semanticRetrieveChunks.mockResolvedValue([]);
    const chunks = await retrieveVerifiedChunksForQuestion({
      question: 'field drained heavy rain',
    });
    expect(chunks.length).toBeGreaterThanOrEqual(1);
    expect(chunks[0].retrievalMode).toBe('keyword');
  });

  it('rerank on without embedding key: lexical-only label, chunks preserved', async () => {
    process.env.RAG_RERANK = '1';
    isVectorStoreConfigured.mockReturnValue(false);
    const chunks = await retrieveVerifiedChunksForQuestion({
      question: 'field drained heavy rain',
    });
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0].rerankMode).toBe('lexical-only');
  });

  it('rerank off (default): no rerankMode label', async () => {
    isVectorStoreConfigured.mockReturnValue(false);
    const chunks = await retrieveVerifiedChunksForQuestion({
      question: 'field drained heavy rain',
    });
    expect(chunks[0].rerankMode).toBeUndefined();
    expect(chunks[0].retrievalMode).toBe('keyword');
  });
});
