import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_EMBEDDING_MODEL,
  EMBEDDING_DIMENSIONS,
  embedText,
  resolveEmbeddingModel,
} from '../src/services/embeddings.js';

/**
 * Regression: text-embedding-004 was shut down by Google and returned
 * HTTP 404 in production diagnostics (2026-12-23), silently disabling
 * semantic retrieval. The default is now gemini-embedding-001, stale
 * env values naming retired models are auto-skipped, and 768 dims are
 * requested explicitly (the new model defaults to 3072; the pgvector
 * column is vector(768)).
 */
describe('embedding model retirement fix', () => {
  it('defaults to gemini-embedding-001', () => {
    expect(DEFAULT_EMBEDDING_MODEL).toBe('gemini-embedding-001');
    expect(resolveEmbeddingModel('')).toBe('gemini-embedding-001');
  });

  it('auto-skips retired models from a stale env', () => {
    expect(resolveEmbeddingModel('text-embedding-004')).toBe('gemini-embedding-001');
    expect(resolveEmbeddingModel('embedding-001')).toBe('gemini-embedding-001');
    expect(resolveEmbeddingModel('models/text-embedding-004')).toBe('gemini-embedding-001');
    expect(resolveEmbeddingModel('TEXT-EMBEDDING-004')).toBe('gemini-embedding-001');
  });

  it('keeps an explicitly configured live model', () => {
    expect(resolveEmbeddingModel('gemini-embedding-001')).toBe('gemini-embedding-001');
    expect(resolveEmbeddingModel('gemini-embedding-2')).toBe('gemini-embedding-2');
  });

  it('requests 768 dimensions from the new model', async () => {
    const values = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.01);
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ embedding: { values } }),
    })) as unknown as typeof fetch;
    const result = await embedText('ধান চাষ', 'RETRIEVAL_QUERY', {
      apiKey: 'k',
      fetchFn,
      model: 'text-embedding-004', // stale value must be skipped
    });
    expect(result).toEqual(values);
    const [url, init] = (fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(String(url)).toContain('gemini-embedding-001:embedContent');
    const body = JSON.parse((init as { body: string }).body);
    expect(body.model).toBe('models/gemini-embedding-001');
    expect(body.outputDimensionality).toBe(768);
    expect(body.taskType).toBe('RETRIEVAL_QUERY');
  });
});
