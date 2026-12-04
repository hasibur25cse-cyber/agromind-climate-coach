import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';

const mockRetrieve = vi.hoisted(() => vi.fn());

vi.mock('../src/services/qaRetrieval.js', () => ({
  retrieveVerifiedChunksForQuestion: mockRetrieve,
}));

vi.mock('../src/services/llm.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/llm.js')>();
  return { ...actual, isLlmConfigured: () => false };
});

const userId = '65f1a2b3c4d5e6f7a8b9c0d9';

const user = {
  id: userId,
  _id: userId,
  role: 'farmer',
  email: 'farmer@agromind.local',
  district: 'Dhaka',
};

const chunk = {
  id: 'chunk-1',
  text: 'Keep the field drained and monitor standing water.',
  topic: 'water',
  cropStage: null,
  sourceTitle: 'FAO irrigation guidance',
  publisher: 'FAO',
  sourceUrl: 'https://www.fao.org/3/x0490e/x0490e0b.htm',
  retrievedAt: '2026-11-10T00:00:00.000Z',
  score: 4,
};

function token(): string {
  return jwt.sign({ userId: user.id, role: user.role, email: user.email }, env.JWT_SECRET);
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(User, 'findById').mockResolvedValue(user as never);
  vi.spyOn(AuditLog, 'create').mockResolvedValue({} as never);
  mockRetrieve.mockReset();
});

describe('Advisor Q&A API', () => {
  it('requires authentication', async () => {
    const res = await request(app)
      .post('/api/advisor/ask')
      .send({ question: 'How should I manage standing water?', language: 'en' });

    expect(res.status).toBe(401);
  });

  it('answers from retrieved verified chunks', async () => {
    mockRetrieve.mockResolvedValue([chunk]);

    const res = await request(app)
      .post('/api/advisor/ask')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'How should I manage standing water?', language: 'en' });

    expect(res.status).toBe(200);
    expect(res.body.data.grounded).toBe(true);
    expect(res.body.data.escalated).toBe(false);
    expect(res.body.data.sources[0].chunkId).toBe('chunk-1');
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'advisor_question', entity: 'advisor' }),
    );
  });

  it('escalates pesticide and chemical dosage questions', async () => {
    mockRetrieve.mockResolvedValue([chunk]);

    const res = await request(app)
      .post('/api/advisor/ask')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'What is the correct pesticide dose for rice?', language: 'en' });

    expect(res.status).toBe(200);
    expect(res.body.data.escalated).toBe(true);
    expect(res.body.data.escalationReason).toBe('CHEMICAL_DOSE_ESCALATED');
    expect(res.body.data.answer).toContain('local agriculture officer');
    expect(res.body.data.dataGaps).toContain('CHEMICAL_DOSE_NOT_PROVIDED');
  });

  it('refuses to fabricate when no verified source matches', async () => {
    mockRetrieve.mockResolvedValue([]);

    const res = await request(app)
      .post('/api/advisor/ask')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'How should I manage standing water?', language: 'en' });

    expect(res.status).toBe(200);
    expect(res.body.data.grounded).toBe(false);
    expect(res.body.data.sources).toEqual([]);
    expect(res.body.data.dataGaps).toContain('NO_VERIFIED_SOURCES');
  });

  it('rejects a question shorter than three characters', async () => {
    const res = await request(app)
      .post('/api/advisor/ask')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'hi', language: 'en' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
