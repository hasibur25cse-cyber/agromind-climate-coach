import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const mocks = vi.hoisted(() => ({
  isEmbeddingsConfigured: vi.fn(),
  embedText: vi.fn(),
}));

vi.mock('../src/services/embeddings.js', () => ({
  EMBEDDING_DIMENSIONS: 768,
  isEmbeddingsConfigured: mocks.isEmbeddingsConfigured,
  embedText: mocks.embedText,
  resolveEmbeddingModel: () => 'gemini-embedding-001',
}));

import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';

/**
 * Embeddings endpoint (Round 3 track C): auth, honest 503 when
 * unconfigured, 502 on upstream failure, batch cap, real vectors only.
 */

const user = {
  id: '65f1a2b3c4d5e6f7a8b9c0d9',
  role: 'farmer',
  email: 'farmer@agromind.local',
  district: 'Dhaka',
};
const token = jwt.sign({ userId: user.id, role: user.role, email: user.email }, env.JWT_SECRET);
const auth = { Authorization: `Bearer ${token}` };

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(User, 'findById').mockResolvedValue(user as never);
  mocks.isEmbeddingsConfigured.mockReset();
  mocks.embedText.mockReset();
});

describe('POST /api/embeddings', () => {
  it('requires authentication', async () => {
    const res = await request(app).post('/api/embeddings').send({ text: 'ধান' });
    expect(res.status).toBe(401);
  });

  it('returns an honest 503 when no embedding key is configured', async () => {
    mocks.isEmbeddingsConfigured.mockReturnValue(false);
    const res = await request(app).post('/api/embeddings').set(auth).send({ text: 'ধান চাষ' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('EMBEDDINGS_NOT_CONFIGURED');
    expect(mocks.embedText).not.toHaveBeenCalled();
  });

  it('returns vectors for a single text', async () => {
    mocks.isEmbeddingsConfigured.mockReturnValue(true);
    mocks.embedText.mockResolvedValue(new Array(768).fill(0.01));
    const res = await request(app).post('/api/embeddings').set(auth).send({ text: 'ধান চাষ' });
    expect(res.status).toBe(200);
    expect(res.body.data.dimensions).toBe(768);
    expect(res.body.data.count).toBe(1);
    expect(res.body.data.embeddings[0].values).toHaveLength(768);
    expect(mocks.embedText).toHaveBeenCalledWith('ধান চাষ', 'RETRIEVAL_QUERY');
  });

  it('embeds a batch and honours taskType', async () => {
    mocks.isEmbeddingsConfigured.mockReturnValue(true);
    mocks.embedText.mockResolvedValue(new Array(768).fill(0.02));
    const res = await request(app)
      .post('/api/embeddings')
      .set(auth)
      .send({ texts: ['one', 'two'], taskType: 'RETRIEVAL_DOCUMENT' });
    expect(res.status).toBe(200);
    expect(res.body.data.count).toBe(2);
    expect(res.body.data.taskType).toBe('RETRIEVAL_DOCUMENT');
    expect(mocks.embedText).toHaveBeenCalledTimes(2);
  });

  it('fails with 502 (no fabricated vector) when the upstream fails', async () => {
    mocks.isEmbeddingsConfigured.mockReturnValue(true);
    mocks.embedText.mockResolvedValue(null);
    const res = await request(app).post('/api/embeddings').set(auth).send({ text: 'ধান' });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('EMBEDDING_UPSTREAM_FAILED');
  });

  it('rejects batches over the cap and empty/ambiguous bodies', async () => {
    mocks.isEmbeddingsConfigured.mockReturnValue(true);
    const tooMany = await request(app)
      .post('/api/embeddings')
      .set(auth)
      .send({ texts: new Array(17).fill('x') });
    expect(tooMany.status).toBe(400);

    const both = await request(app)
      .post('/api/embeddings')
      .set(auth)
      .send({ text: 'x', texts: ['y'] });
    expect(both.status).toBe(400);

    const empty = await request(app).post('/api/embeddings').set(auth).send({});
    expect(empty.status).toBe(400);
  });

  it('status reports configured/model/dimensions honestly', async () => {
    mocks.isEmbeddingsConfigured.mockReturnValue(false);
    const res = await request(app).get('/api/embeddings/status').set(auth);
    expect(res.status).toBe(200);
    expect(res.body.data.configured).toBe(false);
    expect(res.body.data.dimensions).toBe(768);
    expect(res.body.data.maxBatch).toBe(16);
  });
});
