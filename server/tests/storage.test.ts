import { afterEach, describe, expect, it, vi } from 'vitest';
import { getStorageModes, resolveEmbeddingApiKey } from '../src/services/storageModes.js';
import {
  __setRedisClientForTests,
  cacheDelete,
  cacheGetJson,
  cacheSetJson,
  clearMemoryCache,
  type RedisLike,
} from '../src/services/cache.js';
import { EMBEDDING_DIMENSIONS, embedText } from '../src/services/embeddings.js';
import {
  buildInitStatements,
  formatVectorLiteral,
  ingestVerifiedChunks,
  initVectorStore,
  searchSimilarChunks,
  semanticRetrieveChunks,
  upsertChunkEmbedding,
  type VectorPool,
} from '../src/services/vectorStore.js';
import {
  getPhotoUrl,
  parsePhotoDataUrl,
  resolveMediaForRead,
  resolveStoredMedia,
  uploadPhotoToB2,
  deriveB2Region,
  PRESIGNED_URL_EXPIRY_SECONDS,
  type Presigner,
  type S3Like,
} from '../src/services/objectStorage.js';

const fullB2 = {
  B2_ENDPOINT: 'https://s3.us-west-004.backblazeb2.com',
  B2_ACCESS_KEY_ID: 'key-id',
  B2_SECRET_ACCESS_KEY: 'secret',
  B2_BUCKET: 'agromind-photos',
  B2_PUBLIC_URL: 'https://photos.example.com',
};

describe('Track 5: getStorageModes (env-gated, safe defaults)', () => {
  it('zero new env vars = exactly current behaviour', () => {
    const modes = getStorageModes({});
    expect(modes.vector.retrieval).toBe('keyword');
    expect(modes.vector.configured).toBe(false);
    expect(modes.objectStorage.mode).toBe('base64');
    expect(modes.cache.mode).toBe('memory');
  });

  it('DATABASE_URL alone does not enable semantic retrieval (needs embedding key)', () => {
    const modes = getStorageModes({ DATABASE_URL: 'postgres://u:p@host/db' });
    expect(modes.vector.databaseConfigured).toBe(true);
    expect(modes.vector.embeddingsConfigured).toBe(false);
    expect(modes.vector.retrieval).toBe('keyword');
    expect(modes.vector.missing.join(' ')).toContain('GEMINI_API_KEY');
  });

  it('DATABASE_URL + GEMINI_API_KEY enables pgvector semantic mode', () => {
    const modes = getStorageModes({
      DATABASE_URL: 'postgres://u:p@host/db?sslmode=require',
      GEMINI_API_KEY: 'gemini-key',
    });
    expect(modes.vector).toMatchObject({
      configured: true,
      provider: 'pgvector',
      retrieval: 'semantic',
      missing: [],
    });
  });

  it('reuses LLM_API_KEY for embeddings only when provider is gemini', () => {
    expect(resolveEmbeddingApiKey({ LLM_PROVIDER: 'gemini', LLM_API_KEY: 'k' })).toBe('k');
    expect(resolveEmbeddingApiKey({ LLM_PROVIDER: 'openai', LLM_API_KEY: 'k' })).toBe('');
    expect(
      resolveEmbeddingApiKey({ GEMINI_API_KEY: 'g', LLM_PROVIDER: 'gemini', LLM_API_KEY: 'k' }),
    ).toBe('g');
  });

  it('B2 needs four vars; B2_PUBLIC_URL optional (private bucket presigns)', () => {
    const partial = getStorageModes({ B2_ENDPOINT: 'https://s3.us-west-004.backblazeb2.com', B2_BUCKET: 'b' });
    expect(partial.objectStorage.mode).toBe('base64');
    expect(partial.objectStorage.missing).toContain('B2_ACCESS_KEY_ID');
    expect(partial.objectStorage.missing).not.toContain('B2_PUBLIC_URL');
    // Private bucket: no B2_PUBLIC_URL at all still activates B2 mode.
    const { B2_PUBLIC_URL: _omit, ...privateB2 } = fullB2;
    expect(getStorageModes(privateB2).objectStorage).toMatchObject({
      configured: true,
      provider: 'backblaze-b2',
      mode: 'b2',
      publicUrlConfigured: false,
      missing: [],
    });
    expect(getStorageModes(fullB2).objectStorage).toMatchObject({
      configured: true,
      publicUrlConfigured: true,
      missing: [],
    });
  });

  it('REDIS_URL enables redis cache mode', () => {
    expect(getStorageModes({ REDIS_URL: 'rediss://default:p@host:6379' }).cache).toMatchObject({
      configured: true,
      provider: 'redis',
      mode: 'redis',
    });
  });
});

describe('Track 5: cache (memory fallback, mocked Redis, failure-safe)', () => {
  afterEach(() => {
    __setRedisClientForTests(undefined);
    clearMemoryCache();
  });

  it('memory mode round-trips JSON and expires by TTL', async () => {
    __setRedisClientForTests(null);
    await cacheSetJson('k1', { a: 1 }, 60);
    expect(await cacheGetJson('k1')).toEqual({ a: 1 });
    await cacheSetJson('k2', { a: 2 }, -1); // already expired
    expect(await cacheGetJson('k2')).toBeNull();
    await cacheDelete('k1');
    expect(await cacheGetJson('k1')).toBeNull();
  });

  it('uses Redis when injected, with EX ttl', async () => {
    const store = new Map<string, string>();
    const redis: RedisLike = {
      get: vi.fn(async (key: string) => store.get(key) ?? null),
      set: vi.fn(async (key: string, value: string) => {
        store.set(key, value);
        return 'OK';
      }),
      del: vi.fn(async (key: string) => store.delete(key)),
    };
    __setRedisClientForTests(redis);
    await cacheSetJson('market:crops', { success: true }, 3600);
    expect(redis.set).toHaveBeenCalledWith(
      'market:crops',
      JSON.stringify({ success: true }),
      'EX',
      3600,
    );
    clearMemoryCache(); // prove the read comes from Redis, not memory
    expect(await cacheGetJson('market:crops')).toEqual({ success: true });
    expect(redis.get).toHaveBeenCalledWith('market:crops');
  });

  it('Redis failure never breaks the request: falls back to memory', async () => {
    const broken: RedisLike = {
      get: vi.fn(async () => {
        throw new Error('redis down');
      }),
      set: vi.fn(async () => {
        throw new Error('redis down');
      }),
      del: vi.fn(async () => {
        throw new Error('redis down');
      }),
    };
    __setRedisClientForTests(broken);
    await expect(cacheSetJson('k', { v: 3 }, 60)).resolves.toBeUndefined();
    expect(await cacheGetJson('k')).toEqual({ v: 3 }); // memory copy
    await expect(cacheDelete('k')).resolves.toBeUndefined();
  });
});

describe('Track 5: Gemini embeddings (mocked fetch)', () => {
  const okFetch = (values: number[]) =>
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ embedding: { values } }),
    })) as unknown as typeof fetch;

  it('no key = null (vector path disabled, no fake local embedding)', async () => {
    expect(await embedText('ধান', 'RETRIEVAL_QUERY', { apiKey: '' })).toBeNull();
  });

  it('returns the 768-dim vector from the Gemini API', async () => {
    const values = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.01);
    const fetchFn = okFetch(values);
    const result = await embedText('ধান চাষ', 'RETRIEVAL_QUERY', { apiKey: 'k', fetchFn });
    expect(result).toEqual(values);
    const [url, init] = (fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(String(url)).toContain(':embedContent');
    expect(JSON.parse((init as { body: string }).body).taskType).toBe('RETRIEVAL_QUERY');
  });

  it('wrong dimensions or HTTP failure = null, never a fabricated vector', async () => {
    expect(
      await embedText('x', 'RETRIEVAL_DOCUMENT', { apiKey: 'k', fetchFn: okFetch([0.1, 0.2]) }),
    ).toBeNull();
    const failing = vi.fn(async () => ({
      ok: false,
      status: 429,
      json: async () => ({}),
    })) as unknown as typeof fetch;
    expect(
      await embedText('x', 'RETRIEVAL_DOCUMENT', { apiKey: 'k', fetchFn: failing }),
    ).toBeNull();
  });
});

function mockPool(rows: Array<Record<string, unknown>> = []) {
  const queries: Array<{ text: string; params?: unknown[] }> = [];
  const pool: VectorPool = {
    query: vi.fn(async (text: string, params?: unknown[]) => {
      queries.push({ text, params });
      return { rows };
    }),
  };
  return { pool, queries };
}

const fakeEmbedding = Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => i / 1000);

describe('Track 5: pgvector store (mocked pg pool)', () => {
  it('init creates extension, table with vector(768) and HNSW cosine index', async () => {
    const { pool, queries } = mockPool();
    await initVectorStore(pool);
    const sql = queries.map((q) => q.text).join('\n');
    expect(sql).toContain('CREATE EXTENSION IF NOT EXISTS vector');
    expect(sql).toContain(`vector(${EMBEDDING_DIMENSIONS})`);
    expect(sql).toContain('hnsw');
    expect(sql).toContain('vector_cosine_ops');
    expect(buildInitStatements()).toHaveLength(3);
  });

  it('formatVectorLiteral validates dimensions and finiteness', () => {
    expect(formatVectorLiteral(fakeEmbedding).startsWith('[0,0.001')).toBe(true);
    expect(() => formatVectorLiteral([0.1])).toThrow();
    expect(() =>
      formatVectorLiteral(Array.from({ length: EMBEDDING_DIMENSIONS }, () => Number.NaN)),
    ).toThrow();
  });

  it('upsert parameterises the vector and conflicts on chunk_id', async () => {
    const { pool, queries } = mockPool();
    await upsertChunkEmbedding(
      { chunkId: 'abc', embedding: fakeEmbedding, text: 'ধান', sourceUrl: 'https://x' },
      pool,
    );
    expect(queries[0].text).toContain('ON CONFLICT (chunk_id) DO UPDATE');
    expect(queries[0].params?.[0]).toBe('abc');
    expect(String(queries[0].params?.[1])).toMatch(/^\[0,0\.001/);
  });

  it('search orders by cosine distance and maps similarity', async () => {
    const { pool, queries } = mockPool([
      {
        chunk_id: 'c1',
        text: 'Keep field drained',
        topic: 'water',
        crop_stage: 'vegetative',
        crop_key: 'rice',
        source_title: 'BRRI guide',
        publisher: 'BRRI',
        source_url: 'https://example.com',
        retrieved_at: '2026-01-01T00:00:00.000Z',
        similarity: 0.82,
      },
    ]);
    const rows = await searchSimilarChunks(fakeEmbedding, { limit: 5 }, pool);
    expect(queries[0].text).toContain('<=>');
    expect(queries[0].params?.[1]).toBe(5);
    expect(rows[0]).toMatchObject({ chunkId: 'c1', similarity: 0.82, cropKey: 'rice' });
  });

  it('ingestion embeds verified chunks and skips embedding failures', async () => {
    const { pool, queries } = mockPool();
    const result = await ingestVerifiedChunks({
      pool,
      loadChunks: async () => [
        { chunkId: '1', text: 'one', sourceUrl: 'https://x' },
        { chunkId: '2', text: 'two', sourceUrl: 'https://x' },
      ],
      embed: async (text) => (text === 'one' ? fakeEmbedding : null),
    });
    expect(result).toEqual({ total: 2, embedded: 1, skipped: 1, duplicatesSkipped: 0, semanticSubChunks: 0 });
    expect(queries).toHaveLength(1); // only the successful chunk upserted
  });

  it('semantic retrieve: similarity floor, score mapping, failure = []', async () => {
    const row = {
      chunkId: 'c1',
      text: 't',
      topic: 'water',
      cropStage: 'vegetative',
      cropKey: 'rice',
      sourceTitle: 'S',
      publisher: 'P',
      sourceUrl: 'https://x',
      retrievedAt: '2026-01-01T00:00:00.000Z',
      similarity: 0.8,
    };
    const hits = await semanticRetrieveChunks(
      'question',
      { cropKey: 'rice', stage: 'vegetative' },
      { embed: async () => fakeEmbedding, search: async () => [row] },
    );
    expect(hits[0].score).toBeCloseTo(0.8 * 10 + 2 + 1);

    const weak = await semanticRetrieveChunks(
      'question',
      {},
      { embed: async () => fakeEmbedding, search: async () => [{ ...row, similarity: 0.1 }] },
    );
    expect(weak).toEqual([]); // below floor -> caller uses keyword path

    const noKey = await semanticRetrieveChunks('question', {}, { embed: async () => null });
    expect(noKey).toEqual([]);

    const dbDown = await semanticRetrieveChunks(
      'question',
      {},
      {
        embed: async () => fakeEmbedding,
        search: async () => {
          throw new Error('pg down');
        },
      },
    );
    expect(dbDown).toEqual([]);
  });
});

describe('Track 5: B2 object storage (mocked S3)', () => {
  it('derives the signing region from the B2 S3 endpoint', () => {
    expect(deriveB2Region('https://s3.us-west-004.backblazeb2.com')).toBe('us-west-004');
    expect(deriveB2Region('https://s3.eu-central-003.backblazeb2.com/')).toBe('eu-central-003');
    expect(deriveB2Region('https://example.com')).toBe('auto');
  });

  const pngDataUrl = `data:image/png;base64,${Buffer.from('fake-png-bytes').toString('base64')}`;

  it('parses photo data URLs and rejects non-images', () => {
    const parsed = parsePhotoDataUrl(pngDataUrl);
    expect(parsed?.contentType).toBe('image/png');
    expect(parsed?.extension).toBe('png');
    expect(parsed?.buffer.toString()).toBe('fake-png-bytes');
    expect(parsePhotoDataUrl('data:text/plain;base64,aGk=')).toBeNull();
  });

  it('uploads via PutObjectCommand and returns only the object key', async () => {
    const send = vi.fn(async (_command: unknown) => ({}));
    const client: S3Like = { send };
    const photo = parsePhotoDataUrl(pngDataUrl)!;
    const result = await uploadPhotoToB2(photo, {
      client,
      bucket: 'agromind-photos',
      key: 'community/2026/12/test.png',
    });
    expect(result).toEqual({ key: 'community/2026/12/test.png' });
    const { key } = result;
    const command = send.mock.calls[0][0] as unknown as { input: Record<string, unknown> };
    expect(command.input.Bucket).toBe('agromind-photos');
    expect(command.input.Key).toBe(key);
    expect(command.input.ContentType).toBe('image/png');
  });

  it('unconfigured = base64 media unchanged (current behaviour)', async () => {
    const media = { type: 'photo' as const, dataUrl: pngDataUrl };
    expect(await resolveStoredMedia(media, { configured: false })).toEqual(media);
    expect(await resolveStoredMedia(null, { configured: true })).toBeNull();
    const video = { type: 'video' as const, url: 'https://youtube.com/watch?v=x' };
    expect(await resolveStoredMedia(video, { configured: true })).toEqual(video);
  });

  it('configured = photo stored as B2 key only (never an expiring URL)', async () => {
    const client: S3Like = { send: vi.fn(async () => ({})) };
    const stored = await resolveStoredMedia(
      { type: 'photo', dataUrl: pngDataUrl },
      { configured: true, client, bucket: 'b', key: 'community/x.png' },
    );
    expect(stored).toEqual({ type: 'photo', key: 'community/x.png' });
  });

  it('private bucket: read path presigns a fresh GET URL and strips the key', async () => {
    const presigner = vi.fn<Presigner>(
      async (_client, command, options) =>
        `https://s3.us-west-004.backblazeb2.com/${command.input.Bucket}/${command.input.Key}?sig=fresh&exp=${options.expiresIn}`,
    );
    const read = await resolveMediaForRead(
      { type: 'photo', key: 'community/x.png' },
      { configured: true, bucket: 'agromind-photos', publicUrl: null, presigner, client: {} as never },
    );
    expect(read).toEqual({
      type: 'photo',
      url: `https://s3.us-west-004.backblazeb2.com/agromind-photos/community/x.png?sig=fresh&exp=${PRESIGNED_URL_EXPIRY_SECONDS}`,
    });
    expect(PRESIGNED_URL_EXPIRY_SECONDS).toBe(7 * 24 * 60 * 60);
  });

  it('public bucket: B2_PUBLIC_URL set = plain public URL, no presigning', async () => {
    const presigner = vi.fn<Presigner>(async () => 'should-not-be-used');
    await expect(
      getPhotoUrl('community/x.png', { publicUrl: 'https://photos.example.com/', presigner }),
    ).resolves.toBe('https://photos.example.com/community/x.png');
    expect(presigner).not.toHaveBeenCalled();
  });

  it('read path passes base64/video/legacy-url media through; presign failure omits URL', async () => {
    const base64 = { type: 'photo' as const, dataUrl: pngDataUrl };
    expect(await resolveMediaForRead(base64, { configured: true })).toEqual(base64);
    const video = { type: 'video' as const, url: 'https://youtube.com/watch?v=x' };
    expect(await resolveMediaForRead(video, { configured: true })).toEqual(video);
    const legacy = { type: 'photo' as const, url: 'https://photos.example.com/old.png' };
    expect(await resolveMediaForRead(legacy, { configured: true })).toEqual(legacy);
    expect(await resolveMediaForRead(null)).toBeNull();
    const failing: Presigner = async () => {
      throw new Error('signing down');
    };
    expect(
      await resolveMediaForRead(
        { type: 'photo', key: 'community/x.png' },
        { configured: true, bucket: 'b', publicUrl: null, presigner: failing, client: {} as never },
      ),
    ).toEqual({ type: 'photo' });
  });

  it('B2 upload failure falls back to base64 (post never lost)', async () => {
    const client: S3Like = {
      send: vi.fn(async () => {
        throw new Error('b2 down');
      }),
    };
    const media = { type: 'photo' as const, dataUrl: pngDataUrl };
    expect(
      await resolveStoredMedia(media, { configured: true, client, bucket: 'b' }),
    ).toEqual(media);
  });
});
