import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { Farm } from '../src/models/Farm.js';
import { RiskSnapshot } from '../src/models/RiskSnapshot.js';
import { KnowledgeSource } from '../src/models/KnowledgeSource.js';
import { KnowledgeChunk } from '../src/models/KnowledgeChunk.js';
import { AdviceRecord } from '../src/models/AdviceRecord.js';
import { AdviceFeedback } from '../src/models/AdviceFeedback.js';
import { AuditLog } from '../src/models/AuditLog.js';

let mongoServer: MongoMemoryServer;

const KNOWLEDGE_TEXT =
  'ভারী বৃষ্টিতে জমিতে পানি জমলে দ্রুত নিষ্কাশনের ব্যবস্থা করুন এবং খাল ও নালা পরিষ্কার রাখুন।';

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongoServer.getUri();
  await mongoose.connect(mongoServer.getUri());
}, 300000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
  }
  env.LLM_PROVIDER = 'mock';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
  env.LLM_PROVIDER = 'gemini';
});

async function registerFarmer(email: string): Promise<{ token: string; userId: string }> {
  const res = await request(app).post('/api/auth/register').send({
    name: 'Advice Test Farmer',
    email,
    password: 'Password123!',
    role: 'farmer',
    language: 'bn',
    consent: { dataProcessing: true },
  });
  expect(res.status).toBe(201);
  return { token: res.body.data.token, userId: res.body.data.user.id };
}

async function createFarm(
  token: string,
  overrides: { cropName?: string; stage?: string } = {},
): Promise<string> {
  const res = await request(app)
    .post('/api/farms')
    .set('Authorization', `Bearer ${token}`)
    .send({
      name: 'Advice Test Farm',
      location: { type: 'Point', coordinates: [92.3, 21.2] },
      district: "Cox's Bazar",
      upazila: 'Teknaf',
      crop: { name: overrides.cropName ?? 'rice', stage: overrides.stage ?? 'flowering' },
    });
  expect(res.status).toBe(201);
  return res.body.data.id;
}

async function seedVerifiedChunk(): Promise<void> {
  const source = await KnowledgeSource.create({
    title: 'IRRI flooding',
    publisher: 'IRRI',
    url: 'https://www.knowledgebank.irri.org/flooding',
    retrievedAt: new Date(),
    license: 'CC BY-NC-SA',
    language: 'en',
    status: 'verified',
  });
  await KnowledgeChunk.create({
    source: source._id,
    text: KNOWLEDGE_TEXT,
    language: 'bn',
    crop: 'rice',
    topic: 'heavy_rain',
    riskTypes: ['heavy_rain'],
    status: 'verified',
  });
}

async function seedRisk(
  farmId: string,
  riskType: 'heavy_rain' | 'drought' | 'heat' | 'cold_wave',
  level: 'low' | 'moderate' | 'high',
): Promise<void> {
  await RiskSnapshot.create({
    farm: farmId,
    computedAt: new Date(),
    riskType,
    level,
    score: level === 'high' ? 85 : 20,
    explanation: 'পরীক্ষামূলক ঝুঁকি ব্যাখ্যা।',
    inputs: { observedValue: 129.1, threshold: 44, unit: 'mm' },
    ruleVersion: '1.0.0',
    ruleId: `rice-${riskType}-bmd`,
    confidence: 'moderate',
  });
}

describe('Advice generation', () => {
  it('falls back to verified chunk text when no LLM provider is available', async () => {
    const { token } = await registerFarmer('advice-fallback@example.com');
    const farmId = await createFarm(token);
    await seedVerifiedChunk();
    await seedRisk(farmId, 'heavy_rain', 'high');

    const res = await request(app)
      .post(`/api/farms/${farmId}/advice`)
      .set('Authorization', `Bearer ${token}`)
      .send({ language: 'bn' });

    expect(res.status).toBe(201);
    expect(res.body.data.language).toBe('bn');
    expect(res.body.data.confidence).toBe('low');
    expect(res.body.data.escalatedToOfficer).toBe(true);
    expect(res.body.data.actions).toHaveLength(1);
    expect(res.body.data.actions[0].text).toBe(KNOWLEDGE_TEXT);
    expect(res.body.data.actions[0].sourceUrl).toContain('irri.org');

    const audit = await AuditLog.findOne({ action: 'advice_generate' }).lean();
    expect(audit?.meta?.llmProvider).toBe('source_fallback');
    expect(audit?.meta?.llmFailureReason).toBe('not_configured');
  });

  it('accepts a valid, fully traceable LLM draft and replaces the provider', async () => {
    env.LLM_PROVIDER = 'gemini';
    env.LLM_API_KEY = 'test-key';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      actions: [{ text: 'জমির পানি দ্রুত নিষ্কাশন করুন।', chunkIndex: 0 }],
                      whyThisAdvice: 'ভারী বৃষ্টির কারণে জমিতে পানি জমার ঝুঁকি বেশি।',
                    }),
                  },
                ],
              },
            },
          ],
        }),
      }),
    );

    const { token } = await registerFarmer('advice-llm@example.com');
    const farmId = await createFarm(token);
    await seedVerifiedChunk();
    await seedRisk(farmId, 'heavy_rain', 'high');

    const res = await request(app)
      .post(`/api/farms/${farmId}/advice`)
      .set('Authorization', `Bearer ${token}`)
      .send({ language: 'bn' });

    expect(res.status).toBe(201);
    expect(res.body.data.actions[0].text).toBe('জমির পানি দ্রুত নিষ্কাশন করুন।');
    expect(res.body.data.confidence).toBe('moderate');

    const audit = await AuditLog.findOne({ action: 'advice_generate' }).lean();
    expect(audit?.meta?.llmProvider).toBe('gemini');
    expect(audit?.meta?.llmFailureReason).toBeNull();
  });

  it('rejects an untraceable LLM draft and falls back to verified sources', async () => {
    env.LLM_PROVIDER = 'gemini';
    env.LLM_API_KEY = 'test-key';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      actions: [{ text: 'কোনো উৎস ছাড়া পরামর্শ।', chunkIndex: 99 }],
                      whyThisAdvice: 'উৎসবিহীন ব্যাখ্যা।',
                    }),
                  },
                ],
              },
            },
          ],
        }),
      }),
    );

    const { token } = await registerFarmer('advice-invalid@example.com');
    const farmId = await createFarm(token);
    await seedVerifiedChunk();
    await seedRisk(farmId, 'heavy_rain', 'high');

    const res = await request(app)
      .post(`/api/farms/${farmId}/advice`)
      .set('Authorization', `Bearer ${token}`)
      .send({ language: 'bn' });

    expect(res.status).toBe(201);
    expect(res.body.data.actions[0].text).toBe(KNOWLEDGE_TEXT);
    expect(res.body.data.confidence).toBe('low');

    const audit = await AuditLog.findOne({ action: 'advice_generate' }).lean();
    expect(audit?.meta?.llmProvider).toBe('source_fallback');
    expect(audit?.meta?.llmFailureReason).toContain('invalid_draft');
  });

  it('returns NO_ACTIVE_RISK when all current risks are low', async () => {
    const { token } = await registerFarmer('advice-low@example.com');
    const farmId = await createFarm(token);
    await seedVerifiedChunk();
    await seedRisk(farmId, 'heavy_rain', 'low');

    const res = await request(app)
      .post(`/api/farms/${farmId}/advice`)
      .set('Authorization', `Bearer ${token}`)
      .send({ language: 'bn' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NO_ACTIVE_RISK');
    expect(await AdviceRecord.countDocuments()).toBe(0);
  });

  it('returns NO_VERIFIED_KNOWLEDGE instead of inventing advice', async () => {
    const { token } = await registerFarmer('advice-nokb@example.com');
    const farmId = await createFarm(token, { cropName: 'wheat', stage: 'vegetative' });
    await seedVerifiedChunk();
    await seedRisk(farmId, 'heavy_rain', 'high');

    const res = await request(app)
      .post(`/api/farms/${farmId}/advice`)
      .set('Authorization', `Bearer ${token}`)
      .send({ language: 'bn' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NO_VERIFIED_KNOWLEDGE');
    expect(await AdviceRecord.countDocuments()).toBe(0);
  });
});

describe('Advice history and feedback', () => {
  async function createAdvice(token: string): Promise<{ farmId: string; adviceId: string }> {
    const farmId = await createFarm(token);
    await seedVerifiedChunk();
    await seedRisk(farmId, 'heavy_rain', 'high');
    const res = await request(app)
      .post(`/api/farms/${farmId}/advice`)
      .set('Authorization', `Bearer ${token}`)
      .send({ language: 'bn' });
    expect(res.status).toBe(201);
    return { farmId, adviceId: res.body.data.id };
  }

  it('creates feedback once and updates it on repeat submission', async () => {
    const { token } = await registerFarmer('advice-feedback@example.com');
    const { farmId, adviceId } = await createAdvice(token);

    const first = await request(app)
      .post(`/api/advice/${adviceId}/feedback`)
      .set('Authorization', `Bearer ${token}`)
      .send({ followed: 'partly', note: 'First note' });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post(`/api/advice/${adviceId}/feedback`)
      .set('Authorization', `Bearer ${token}`)
      .send({ followed: 'yes', note: 'Updated note' });
    expect(second.status).toBe(200);
    expect(second.body.data.followed).toBe('yes');

    expect(await AdviceFeedback.countDocuments()).toBe(1);

    const list = await request(app)
      .get(`/api/farms/${farmId}/advice?page=1&limit=10`)
      .set('Authorization', `Bearer ${token}`);
    expect(list.status).toBe(200);
    expect(Array.isArray(list.body.data)).toBe(true);
    expect(list.body.data[0].feedback.followed).toBe('yes');
  });

  it('blocks feedback from a farmer who does not own the advice farm', async () => {
    const owner = await registerFarmer('advice-owner@example.com');
    const { adviceId } = await createAdvice(owner.token);
    const other = await registerFarmer('advice-other@example.com');

    const res = await request(app)
      .post(`/api/advice/${adviceId}/feedback`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ followed: 'yes' });

    expect(res.status).toBe(403);
    expect(await AdviceFeedback.countDocuments()).toBe(0);
  });

  it('returns 404 for unknown advice records', async () => {
    const { token } = await registerFarmer('advice-404@example.com');

    const res = await request(app)
      .post('/api/advice/65f1a2b3c4d5e6f7a8b9c0d9/feedback')
      .set('Authorization', `Bearer ${token}`)
      .send({ followed: 'yes' });

    expect(res.status).toBe(404);
  });
});
