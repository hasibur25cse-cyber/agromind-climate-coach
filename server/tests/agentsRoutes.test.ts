import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';

/**
 * Agent-framework routes (Track 3): auth + validation + honest fallback
 * with zero new env vars (LLM keys blanked so no live call can happen).
 */

const userId = '65f1a2b3c4d5e6f7a8b9c0d9';
const user = {
  id: userId,
  _id: userId,
  role: 'farmer',
  email: 'farmer@agromind.local',
  district: 'Dhaka',
};

const saved = { gemini: env.GEMINI_API_KEY, llm: env.LLM_API_KEY };

function token(): string {
  return jwt.sign({ userId: user.id, role: user.role, email: user.email }, env.JWT_SECRET);
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(User, 'findById').mockResolvedValue(user as never);
  vi.spyOn(AuditLog, 'create').mockResolvedValue({} as never);
  env.GEMINI_API_KEY = '';
  env.LLM_API_KEY = '';
});

afterEach(() => {
  env.GEMINI_API_KEY = saved.gemini;
  env.LLM_API_KEY = saved.llm;
});

describe('Agent framework routes', () => {
  it('market-analyst requires authentication', async () => {
    const res = await request(app)
      .post('/api/agents/market-analyst')
      .send({ question: 'What is the rice price?', language: 'en' });
    expect(res.status).toBe(401);
  });

  it('adk-advisor requires authentication', async () => {
    const res = await request(app)
      .post('/api/agents/adk-advisor')
      .send({ question: 'What is the rice price?', language: 'en' });
    expect(res.status).toBe(401);
  });

  it('market-analyst returns honest fallback without an LLM key', async () => {
    const res = await request(app)
      .post('/api/agents/market-analyst')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'What is the rice price?', language: 'en' });
    expect(res.status).toBe(200);
    expect(res.body.data.mode).toBe('fallback_no_llm');
    expect(res.body.data.cropKey).toBe('rice');
    expect(res.body.data.answer).toContain('not a live price');
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'market_analyst_question', entity: 'agent' }),
    );
  });

  it('adk-advisor returns honest fallback without GEMINI_API_KEY', async () => {
    const res = await request(app)
      .post('/api/agents/adk-advisor')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'What is the rice price?', language: 'en' });
    expect(res.status).toBe(200);
    expect(res.body.data.mode).toBe('fallback_no_llm');
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'adk_advisor_question', entity: 'agent' }),
    );
  });

  it('rejects a question shorter than three characters', async () => {
    const res = await request(app)
      .post('/api/agents/market-analyst')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'hi', language: 'en' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
