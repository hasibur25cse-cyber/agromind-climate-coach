import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { Farm } from '../src/models/Farm.js';
import { RiskSnapshot } from '../src/models/RiskSnapshot.js';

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

const farmId = '65f1a2b3c4d5e6f7a8b9c0e1';

function mockFarm(farm: Record<string, unknown>): void {
  vi.spyOn(Farm, 'findById').mockReturnValue({ lean: async () => farm } as never);
}

const baseFarm = {
  _id: farmId,
  owner: userId,
  district: 'Dhaka',
  crop: { name: 'ধান', stage: 'vegetative' },
  crops: [] as unknown[],
};

describe('Advisor Phase C: Corrective RAG and Agentic routing', () => {
  it('retries retrieval with an expanded query when the first pass finds nothing', async () => {
    mockRetrieve.mockResolvedValueOnce([]).mockResolvedValue([chunk]);

    const res = await request(app)
      .post('/api/advisor/ask')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'ধান গাছের রোগ হলে কী করব?', language: 'bn' });

    expect(res.status).toBe(200);
    expect(mockRetrieve).toHaveBeenCalledTimes(2);
    const retryOptions = mockRetrieve.mock.calls[1][0] as { extraTerms?: string[] };
    expect(retryOptions.extraTerms).toEqual(expect.arrayContaining(['paddy', 'ধান']));
    expect(res.body.data.grounded).toBe(true);
    expect(res.body.data.sources[0].chunkId).toBe('chunk-1');
  });

  it('answers crop-advice questions directly from the recommendation lookup', async () => {
    mockRetrieve.mockResolvedValue([chunk]);
    mockFarm(baseFarm);

    const res = await request(app)
      .post('/api/advisor/ask')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'Which crop should I grow this season?', language: 'en', farmId });

    expect(res.status).toBe(200);
    expect(res.body.data.intent).toBe('crop_advice');
    expect(res.body.data.grounded).toBe(true);
    expect(res.body.data.answer).toContain('Suitable crops for Dhaka');
  });

  it('answers fertilizer questions directly with the verified dose table', async () => {
    mockRetrieve.mockResolvedValue([chunk]);
    mockFarm(baseFarm);

    const res = await request(app)
      .post('/api/advisor/ask')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'How much fertilizer should I apply to my crop?', language: 'en', farmId });

    expect(res.status).toBe(200);
    expect(res.body.data.intent).toBe('fertilizer');
    expect(res.body.data.grounded).toBe(true);
    expect(res.body.data.answer).toContain('kg/ha');
    expect(res.body.data.answer).toContain('optimum fertility');
  });

  it('answers weather questions directly from the farm risk snapshots', async () => {
    mockRetrieve.mockResolvedValue([chunk]);
    mockFarm(baseFarm);
    const snapshot = {
      riskType: 'heat',
      level: 'high',
      explanation: 'তাপমাত্রা অনেক বেশি থাকবে',
      computedAt: new Date(),
    };
    vi.spyOn(RiskSnapshot, 'find').mockReturnValue({
      sort: () => ({ limit: async () => [snapshot] }),
    } as never);

    const res = await request(app)
      .post('/api/advisor/ask')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'What is the weather risk for my farm?', language: 'en', farmId });

    expect(res.status).toBe(200);
    expect(res.body.data.intent).toBe('weather_risk');
    expect(res.body.data.answer).toContain('তাপমাত্রা অনেক বেশি থাকবে');
  });

  it('answers care-schedule questions directly from the farm crops', async () => {
    mockRetrieve.mockResolvedValue([chunk]);
    mockFarm({
      ...baseFarm,
      crops: [
        {
          name: 'ধান',
          nextTask: { type: 'irrigation', date: new Date(Date.now() + 86_400_000), note: '' },
        },
      ],
    });

    const res = await request(app)
      .post('/api/advisor/ask')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'What is my care schedule?', language: 'en', farmId });

    expect(res.status).toBe(200);
    expect(res.body.data.intent).toBe('care_schedule');
    expect(res.body.data.answer).toContain('ধান');
    expect(res.body.data.answer).toContain('Irrigation');
  });

  it('ignores a farmId that belongs to another farmer', async () => {
    mockRetrieve.mockResolvedValue([chunk]);
    mockFarm({ ...baseFarm, owner: '65f1a2b3c4d5e6f7a8b9c0ff' });

    const res = await request(app)
      .post('/api/advisor/ask')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'Which crop should I grow this season?', language: 'en', farmId });

    expect(res.status).toBe(200);
    // No farm context -> no routed answer; the knowledge path answers instead.
    expect(res.body.data.intent).toBe('crop_advice');
    expect(res.body.data.answer).not.toContain('Suitable crops for Dhaka');
  });
});
