import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { renderPrometheusMetrics, buildFeatureFlags, buildDataQuality } from '../src/services/observability.js';
import { executeGraphql } from '../src/services/graphqlGateway.js';

describe('observability + graphql gateway', () => {
  it('renders prometheus metrics', () => {
    const text = renderPrometheusMetrics();
    expect(text).toContain('agromind_http_requests_total');
    expect(text).toContain('agromind_uptime_seconds');
  });
  it('feature flags are booleans only', () => {
    for (const v of Object.values(buildFeatureFlags())) expect(typeof v).toBe('boolean');
  });
  it('data quality checks pass with honest eval', () => {
    const dq = buildDataQuality();
    expect(dq.checks.every((c) => c.status === 'pass')).toBe(true);
    expect(dq.ragEvaluation.hitAt5).toBeCloseTo(0.9756);
  });
  it('graphql read-only query works, mutation rejected', async () => {
    const ok = await executeGraphql('{ health capabilityCount }');
    expect(ok.errors).toBeUndefined();
    expect((ok.data as any).health).toBe('ok');
    expect((ok.data as any).capabilityCount).toBeGreaterThanOrEqual(23);
    const bad = await executeGraphql('mutation { health }');
    expect(bad.errors?.length).toBeGreaterThan(0);
  });
  it('endpoints respond with security headers', async () => {
    const app = createApp();
    const m = await request(app).get('/api/system/metrics');
    expect(m.status).toBe(200);
    expect(m.text).toContain('agromind_');
    expect(m.headers['x-content-type-options']).toBe('nosniff');
    const g = await request(app).post('/api/system/graphql').send({ query: '{ health }' });
    expect(g.status).toBe(200);
    expect(g.body.data.health).toBe('ok');
    const f = await request(app).get('/api/system/feature-flags');
    expect(f.status).toBe(200);
    const d = await request(app).get('/api/system/data-quality');
    expect(d.status).toBe(200);
  });
});
