import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { envSchema } from '../src/config/env.js';
import { isApiRateLimitExemptPath } from '../src/middleware/rateLimiter.js';
import { startScheduler, DEFAULT_SCHEDULER_CONFIG } from '../src/services/scheduler.js';

describe('backend lane audit regressions', () => {
  it('blank optional-with-default env values fall back instead of crashing boot', () => {
    const parsed = envSchema.parse({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/x',
      JWT_SECRET: 'x'.repeat(20),
      PORT: '', NODE_ENV: '', CLIENT_URL: '  ', LLM_PROVIDER: '',
      LLM_MODEL: '', OLLAMA_MODEL: '', EMBEDDING_MODEL: '', ADVISOR_ENGINE: '',
    });
    expect(parsed.PORT).toBe(5000);
    expect(parsed.NODE_ENV).toBe('development');
    expect(parsed.CLIENT_URL).toBe('http://localhost:5173');
    expect(parsed.LLM_PROVIDER).toBe('gemini');
    expect(parsed.LLM_MODEL).toBe('gemini-3.8-flash');
    expect(parsed.ADVISOR_ENGINE).toBe('langgraph');
  });

  it('global api limiter exempts AI routes (own limiter) and health only', () => {
    for (const p of ['/health', '/advisor/ask', '/assistant/diagnose', '/agents/x', '/embeddings'])
      expect(isApiRateLimitExemptPath(p)).toBe(true);
    for (const p of ['/farms', '/marketplace/listings', '/auth/login', '/system/metrics'])
      expect(isApiRateLimitExemptPath(p)).toBe(false);
  });

  it('invalid scheduler cron/timezone disables scheduler, never crashes boot', () => {
    expect(startScheduler({ ...DEFAULT_SCHEDULER_CONFIG, enabled: true, riskCron: 'bogus' })).toBeNull();
    expect(startScheduler({ ...DEFAULT_SCHEDULER_CONFIG, enabled: true, timezone: 'Not/AZone' })).toBeNull();
  });

  it('marketplace photo-sized body is not 413-rejected by the global 1mb parser', async () => {
    // ~1.5 MB JSON body: unauthenticated, so 401 proves it passed parsing
    // (previously 413 before auth ever ran).
    const res = await request(app)
      .post('/api/marketplace/listings')
      .send({ title: 'x'.repeat(1_500_000) });
    expect(res.status).not.toBe(413);
  });

  it('oversized GraphQL query is rejected', async () => {
    const res = await request(app)
      .post('/api/system/graphql')
      .send({ query: `{ health ${'#'.repeat(10_001)} }` });
    expect(res.status).toBe(400);
  });
});
