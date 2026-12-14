import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp, normalizeOrigin } from '../src/app.js';
import { envSchema } from '../src/config/env.js';
import { WeatherCache } from '../src/models/WeatherCache.js';
import * as models from '../src/models/index.js';

/**
 * Backend audit regressions (2026-12-15):
 * 1. `trust proxy` was documented in rateLimiter.ts but never set in
 *    app.ts, so behind Render every user shared the proxy IP bucket.
 * 2. A CLIENT_URL with a trailing slash never matched a CORS Origin.
 * 3. Blank optional env values (copied from .env.example / left empty on
 *    Render) crashed boot on email/URL validation; PORT was unbounded.
 * 4. The GraphQL handler was async without try/catch (Express 4 does not
 *    catch rejections) and accepted non-object `variables`.
 * 5. The 404 handler echoed the full query string back to the caller.
 * 6. models/index.ts exported only 14 of the 24 model modules.
 * 7. WeatherCache had a redundant locationKey index and no fetchedAt
 *    index for the stale-cache cleanup query.
 */

const baseEnv = {
  MONGODB_URI: 'mongodb://127.0.0.1:27017/agromind_test',
  JWT_SECRET: 'test-secret-at-least-16-chars',
};

describe('backend audit: trust proxy / rate-limit IP', () => {
  it('honours an explicit trustProxy setting', () => {
    expect(createApp({ serveClient: false, trustProxy: 1 }).get('trust proxy')).toBe(1);
  });

  it('does not trust X-Forwarded-For by default outside production', () => {
    // NODE_ENV=test here; production defaults to 1 (Render proxy hop).
    expect(createApp({ serveClient: false }).get('trust proxy')).toBe(false);
  });
});

describe('backend audit: CORS origin normalization', () => {
  it('strips trailing slashes and whitespace from configured origins', () => {
    expect(normalizeOrigin('https://app.example.com/')).toBe('https://app.example.com');
    expect(normalizeOrigin(' https://app.example.com/// ')).toBe('https://app.example.com');
    expect(normalizeOrigin('http://localhost:5173')).toBe('http://localhost:5173');
  });
});

describe('backend audit: env schema', () => {
  it('treats blank optional emails as not configured, not a boot crash', () => {
    const parsed = envSchema.parse({ ...baseEnv, ADMIN_EMAIL: '', SUPER_ADMIN_EMAIL: '  ' });
    expect(parsed.ADMIN_EMAIL).toBeUndefined();
    expect(parsed.SUPER_ADMIN_EMAIL).toBeUndefined();
  });

  it('still rejects a malformed optional email', () => {
    expect(() => envSchema.parse({ ...baseEnv, SUPER_ADMIN_EMAIL: 'not-an-email' })).toThrow();
  });

  it('falls back to URL defaults when optional URLs are blank', () => {
    const parsed = envSchema.parse({ ...baseEnv, NASA_POWER_BASE_URL: '', OLLAMA_BASE_URL: '' });
    expect(parsed.NASA_POWER_BASE_URL).toBe('https://power.larc.nasa.gov/api');
    expect(parsed.OLLAMA_BASE_URL).toBe('http://127.0.0.1:11434');
  });

  it('bounds PORT to a valid TCP port', () => {
    expect(envSchema.parse({ ...baseEnv, PORT: '5000' }).PORT).toBe(5000);
    expect(() => envSchema.parse({ ...baseEnv, PORT: '0' })).toThrow();
    expect(() => envSchema.parse({ ...baseEnv, PORT: '70000' })).toThrow();
    expect(() => envSchema.parse({ ...baseEnv, PORT: 'not-a-port' })).toThrow();
  });
});

describe('backend audit: system GraphQL + 404 handling', () => {
  const app = createApp({ serveClient: false });

  it('rejects non-object GraphQL variables with 400 instead of ignoring them', async () => {
    for (const variables of ['nope', 123, ['x'], null]) {
      const res = await request(app)
        .post('/api/system/graphql')
        .send({ query: '{ health }', variables });
      expect(res.status).toBe(400);
      expect(res.body.errors[0].message).toContain('variables');
    }
  });

  it('still answers a valid GraphQL query', async () => {
    const res = await request(app).post('/api/system/graphql').send({ query: '{ health }' });
    expect(res.status).toBe(200);
    expect(res.body.data.health).toBe('ok');
  });

  it('404 response does not echo the query string', async () => {
    const res = await request(app).get('/api/does-not-exist?token=secret-value');
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toContain('secret-value');
    expect(res.body.error.message).toContain('/api/does-not-exist');
  });
});

describe('backend audit: model barrel + indexes', () => {
  it('models/index.ts exports every model', () => {
    for (const name of [
      'User', 'Farm', 'KnowledgeSource', 'KnowledgeChunk', 'WeatherCache',
      'RiskSnapshot', 'AdviceRecord', 'AdviceFeedback', 'BacktestRun',
      'RotationPlan', 'RotationEvaluation', 'AuditLog', 'Webhook',
      'WebhookDelivery', 'MarketplaceListing', 'MarketplaceRequest',
      'CommunityPost', 'CommunityComment', 'CoopGroup', 'CropCareLog',
      'FarmerNote', 'LedgerEntry', 'OfficerMessage', 'OfficerNote',
      'PushSubscription', 'SupportReport',
    ]) {
      expect(models, name).toHaveProperty(name);
    }
  });

  it('WeatherCache indexes fetchedAt and has no redundant locationKey-only index', () => {
    const indexes = WeatherCache.schema.indexes().map(([keys]) => Object.keys(keys).join(','));
    expect(indexes).toContain('fetchedAt');
    expect(indexes).toContain('locationKey,startDate,endDate');
    expect(indexes).not.toContain('locationKey');
  });
});
