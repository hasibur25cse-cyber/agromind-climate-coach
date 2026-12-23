import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { renderPrometheusMetrics, buildFeatureFlags, buildDataQuality, metricsRouteLabel, recordHttpMetric, METRICS_MAX_SERIES } from '../src/services/observability.js';
import { executeGraphql } from '../src/services/graphqlGateway.js';

describe('observability + graphql gateway', () => {
  it('renders prometheus metrics', () => {
    const text = renderPrometheusMetrics();
    expect(text).toContain('agromind_http_requests_total');
    expect(text).toContain('agromind_uptime_seconds');
  });
  it('metrics route labels keep the full path and mask identifiers', () => {
    expect(metricsRouteLabel('/api/marketplace/listings')).toBe('/api/marketplace/listings');
    expect(metricsRouteLabel('/api/health/')).toBe('/api/health');
    expect(metricsRouteLabel('/api/farms/507f1f77bcf86cd799439011/risk')).toBe('/api/farms/:id/risk');
    expect(metricsRouteLabel('/')).toBe('/');
  });
  it('feature flags are booleans only', () => {
    for (const v of Object.values(buildFeatureFlags())) expect(typeof v).toBe('boolean');
  });
  it('data quality checks pass with honest eval', () => {
    const dq = buildDataQuality();
    expect(dq.checks.every((c) => c.status === 'pass')).toBe(true);
    // Exact numbers quoted on the public docs/pitch pages (2026-12-23).
    expect(dq.checks.find((c) => c.id === 'districts-64')?.detail).toBe('64 districts, 503 upazilas');
    expect(dq.checks.find((c) => c.id === 'market-snapshot-stamped')?.detail).toBe('42/42 entries fully stamped');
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
    // Route label regression: live metrics once recorded this 401 as
    // route="/listings" (baseUrl lost after router unwind).
    const unauth = await request(app).get('/api/marketplace/listings');
    expect(unauth.status).toBe(401);
    const m2 = await request(app).get('/api/system/metrics');
    expect(m2.text).toContain('route="/api/marketplace/listings",status="401"');
    expect(m2.text).not.toContain('route="/listings"');
    const named = await request(app)
      .post('/api/system/graphql')
      .send({ query: 'query A { health } query B { capabilityCount }', operationName: 'B' });
    expect(named.status).toBe(200);
    expect(named.body.data.capabilityCount).toBeGreaterThanOrEqual(24);
    const badVars = await request(app)
      .post('/api/system/graphql')
      .send({ query: '{ health }', variables: 'nope' });
    expect(badVars.status).toBe(400);
    const f = await request(app).get('/api/system/feature-flags');
    expect(f.status).toBe(200);
    const d = await request(app).get('/api/system/data-quality');
    expect(d.status).toBe(200);
  });
  // Last: fills the series cap, so it must run after label assertions.
  it('caps metric series: unique-path scans fold into /other, odd methods into OTHER', () => {
    for (let i = 0; i < METRICS_MAX_SERIES + 100; i++) {
      recordHttpMetric('GET', `/api/scan-${i}`, 404);
    }
    recordHttpMetric('BREW', '/api/health', 418);
    const text = renderPrometheusMetrics();
    const series = text.split('\n').filter((l) => l.startsWith('agromind_http_requests_total{'));
    // Cap + at most one /other bucket per method/status seen here.
    expect(series.length).toBeLessThanOrEqual(METRICS_MAX_SERIES + 2);
    expect(text).toContain('route="/other",status="404"');
    expect(text).not.toContain(`route="/api/scan-${METRICS_MAX_SERIES + 99}"`);
    expect(text).toContain('method="OTHER"');
    expect(text).not.toContain('method="BREW"');
  });
});
