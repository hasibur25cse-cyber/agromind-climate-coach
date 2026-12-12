import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Track 5: qaRetrieval uses the pgvector semantic path ONLY when it is
 * configured and returns hits; otherwise the existing keyword scoring
 * over MongoDB chunks runs unchanged.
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
        ],
      }),
    }),
  },
}));

import { retrieveVerifiedChunksForQuestion } from '../src/services/qaRetrieval.js';

describe('Track 5: qaRetrieval semantic vs keyword path', () => {
  beforeEach(() => {
    semanticRetrieveChunks.mockReset();
    isVectorStoreConfigured.mockReset();
  });

  it('not configured: keyword path, vector store never touched', async () => {
    isVectorStoreConfigured.mockReturnValue(false);
    const chunks = await retrieveVerifiedChunksForQuestion({
      question: 'field drained heavy rain',
    });
    expect(semanticRetrieveChunks).not.toHaveBeenCalled();
    expect(chunks).toHaveLength(1);
    expect(chunks[0].id).toBe('kw1');
  });

  it('configured with hits: semantic results mapped to RetrievedQaChunk', async () => {
    isVectorStoreConfigured.mockReturnValue(true);
    semanticRetrieveChunks.mockResolvedValue([
      {
        chunkId: 'vec1',
        text: 'Drain standing water.',
        topic: 'water',
        cropStage: null,
        cropKey: 'rice',
        sourceTitle: 'BRRI guide',
        publisher: 'BRRI',
        sourceUrl: 'https://example.com/brri',
        retrievedAt: '2026-01-01T00:00:00.000Z',
        similarity: 0.8,
        score: 10,
      },
    ]);
    const chunks = await retrieveVerifiedChunksForQuestion({
      question: 'পানি জমে আছে কী করব',
      cropKey: 'rice',
    });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ id: 'vec1', score: 10, sourceUrl: 'https://example.com/brri' });
  });

  it('configured but no semantic hits: falls back to keyword path', async () => {
    isVectorStoreConfigured.mockReturnValue(true);
    semanticRetrieveChunks.mockResolvedValue([]);
    const chunks = await retrieveVerifiedChunksForQuestion({
      question: 'field drained heavy rain',
    });
    expect(semanticRetrieveChunks).toHaveBeenCalled();
    expect(chunks[0].id).toBe('kw1');
  });
});
