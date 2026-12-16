import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { Webhook, WebhookDelivery } from '../src/models/Webhook.js';
import { deliverToWebhook, isSafeWebhookUrl } from '../src/services/webhooks.js';
import { assertPublicHttpsUrl } from '../src/agents/externalMcpExtra.js';
import { executeGraphql, GRAPHQL_MAX_FIELDS } from '../src/services/graphqlGateway.js';
import { metricsRouteLabel } from '../src/services/observability.js';
import { imageBytesMatchClaimedType } from '../src/services/imageSignature.js';

/**
 * Security lane (injection / SSRF / secrets / rate-limit) regressions:
 * webhook redirect + loopback-in-production SSRF, external-MCP fetch
 * guard bypass spellings, GraphQL alias amplification, PII in public
 * metrics labels, photo magic-byte spoofing, NoSQL operator injection
 * through the login body.
 */

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);

describe('webhook SSRF guard', () => {
  it('rejects trailing-dot loopback, CGNAT, reserved and single-label hosts', () => {
    expect(isSafeWebhookUrl('https://localhost./hook')).toBe(false);
    expect(isSafeWebhookUrl('https://100.64.0.1/hook')).toBe(false);
    expect(isSafeWebhookUrl('https://224.0.0.1/hook')).toBe(false);
    expect(isSafeWebhookUrl('https://198.18.0.5/hook')).toBe(false);
    expect(isSafeWebhookUrl('https://metadata/hook')).toBe(false);
    expect(isSafeWebhookUrl('https://receiver.example.com/hook')).toBe(true);
  });

  it('allows loopback HTTP only outside production', () => {
    expect(isSafeWebhookUrl('http://127.0.0.1:9999/hook', { NODE_ENV: 'test' })).toBe(true);
    expect(isSafeWebhookUrl('http://127.0.0.1:9999/hook', { NODE_ENV: 'production' })).toBe(false);
    expect(isSafeWebhookUrl('http://localhost:9999/hook', { NODE_ENV: 'production' })).toBe(false);
  });
});

describe('webhook delivery SSRF hardening', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(WebhookDelivery, 'create').mockResolvedValue({} as never);
    vi.spyOn(Webhook, 'updateOne').mockResolvedValue({} as never);
  });

  const doc = (url: string) =>
    ({ _id: '65f1a2b3c4d5e6f7a8b9c0aa', url, secret: 'test-secret' }) as never;

  it('never follows redirects (302 to metadata IP is a failed delivery)', async () => {
    const fetchFn = vi.fn(async () => ({ ok: false, status: 302 }) as Response);
    const result = await deliverToWebhook(doc('https://receiver.example.com/hook'), 'risk.alert', {}, {
      fetchFn: fetchFn as never,
    });
    expect(result.status).toBe('failed');
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.redirect).toBe('manual');
  });

  it('refuses to deliver to a stored unsafe URL without fetching', async () => {
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200 }) as Response);
    const result = await deliverToWebhook(
      doc('https://169.254.169.254/latest/meta-data'),
      'risk.alert',
      {},
      { fetchFn: fetchFn as never },
    );
    expect(result.status).toBe('failed');
    expect(result.attempts).toBe(0);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('external MCP fetch guard', () => {
  it('rejects trailing-dot localhost, credentials, single-label and integer hosts', () => {
    expect(() => assertPublicHttpsUrl('https://localhost./x')).toThrow();
    expect(() => assertPublicHttpsUrl('https://user:pass@example.com/x')).toThrow();
    expect(() => assertPublicHttpsUrl('https://metadata/x')).toThrow();
    expect(() => assertPublicHttpsUrl('https://2130706433/x')).toThrow();
    expect(assertPublicHttpsUrl('https://example.com/x')).toBe('https://example.com/x');
  });
});

describe('graphql alias amplification cap', () => {
  it('rejects queries over the field cap, allows normal ones', async () => {
    const aliases = Array.from({ length: GRAPHQL_MAX_FIELDS + 1 }, (_, i) => `a${i}: health`).join(' ');
    const tooBig = await executeGraphql(`{ ${aliases} }`);
    expect(tooBig.errors?.[0].message).toContain('too complex');
    const ok = await executeGraphql('{ health capabilityCount }');
    expect(ok.errors).toBeUndefined();
  });
});

describe('public metrics label hygiene', () => {
  it('masks email/token-like path segments, keeps real routes', () => {
    expect(metricsRouteLabel('/api/users/farmer@example.com')).toBe('/api/users/:id');
    expect(metricsRouteLabel(`/api/${'a'.repeat(64)}`)).toBe('/api/:id');
    expect(metricsRouteLabel('/api/system/openapi.json')).toBe('/api/system/openapi.json');
    expect(metricsRouteLabel('/mcp-market')).toBe('/mcp-market');
  });
});

describe('photo magic-byte verification', () => {
  it('accepts real signatures, rejects spoofed content', () => {
    expect(imageBytesMatchClaimedType('png', PNG_1X1)).toBe(true);
    expect(imageBytesMatchClaimedType('png', Buffer.from('<html><script>1</script>'))).toBe(false);
    expect(imageBytesMatchClaimedType('jpeg', Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(imageBytesMatchClaimedType('jpeg', PNG_1X1)).toBe(false);
    expect(imageBytesMatchClaimedType('gif', Buffer.from('GIF89a'))).toBe(true);
    expect(
      imageBytesMatchClaimedType('webp', Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')])),
    ).toBe(true);
    expect(imageBytesMatchClaimedType('svg', Buffer.from('<svg onload=1>'))).toBe(false);
  });
});

describe('NoSQL operator injection', () => {
  it('login rejects an operator object as email (zod, before any query)', async () => {
    const app = createApp({ serveClient: false });
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
