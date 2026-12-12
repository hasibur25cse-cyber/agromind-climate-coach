import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createHmac } from 'node:crypto';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Webhook, WebhookDelivery } from '../src/models/Webhook.js';
import {
  deliverToWebhook,
  dispatchWebhookEvent,
  isSafeWebhookUrl,
  isWebhooksEnabled,
  signWebhookPayload,
} from '../src/services/webhooks.js';

/**
 * Outbound webhooks (Round 3 track C): HMAC signing, retry-once,
 * env-gated dispatch, district scoping, SSRF guard, officer/admin CRUD.
 * Fetch is mocked; no real receiver is contacted.
 */

const officer = {
  id: '65f1a2b3c4d5e6f7a8b9c0e2',
  role: 'officer',
  email: 'officer@agromind.local',
  district: 'Bogura',
  officerApproved: true,
};
const farmer = {
  id: '65f1a2b3c4d5e6f7a8b9c0d1',
  role: 'farmer',
  email: 'farmer@agromind.local',
  district: 'Bogura',
};
const officerToken = jwt.sign(
  { userId: officer.id, role: officer.role, email: officer.email },
  env.JWT_SECRET,
);
const farmerToken = jwt.sign(
  { userId: farmer.id, role: farmer.role, email: farmer.email },
  env.JWT_SECRET,
);

const webhookDoc = {
  _id: '65f1a2b3c4d5e6f7a8b9c0aa',
  owner: officer.id,
  url: 'https://receiver.example.com/hook',
  secret: 'test-signing-secret-123456',
  events: ['officer_advice.created'],
  district: 'Bogura',
  active: true,
  toJSON() {
    return {
      id: this._id,
      owner: this.owner,
      url: this.url,
      events: this.events,
      district: this.district,
      active: true,
    };
  },
};

beforeEach(() => {
  vi.restoreAllMocks();
  delete process.env.WEBHOOKS_ENABLED;
  vi.spyOn(WebhookDelivery, 'create').mockResolvedValue({} as never);
  vi.spyOn(Webhook, 'updateOne').mockResolvedValue({} as never);
});

afterEach(() => {
  delete process.env.WEBHOOKS_ENABLED;
});

describe('webhook signing + URL guard', () => {
  it('signs as sha256=HMAC(secret, "<timestamp>.<body>")', () => {
    const expected =
      'sha256=' +
      createHmac('sha256', 's3cret').update('1700000000.{"a":1}').digest('hex');
    expect(signWebhookPayload('s3cret', '1700000000', '{"a":1}')).toBe(expected);
  });

  it('allows HTTPS and loopback HTTP, rejects private/plain-HTTP targets', () => {
    expect(isSafeWebhookUrl('https://receiver.example.com/hook')).toBe(true);
    expect(isSafeWebhookUrl('http://127.0.0.1:9999/hook')).toBe(true);
    expect(isSafeWebhookUrl('http://localhost:9999/hook')).toBe(true);
    expect(isSafeWebhookUrl('http://receiver.example.com/hook')).toBe(false);
    expect(isSafeWebhookUrl('https://192.168.1.10/hook')).toBe(false);
    expect(isSafeWebhookUrl('https://10.0.0.5/hook')).toBe(false);
    expect(isSafeWebhookUrl('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSafeWebhookUrl('not a url')).toBe(false);
  });

  it('dispatch is off by default', () => {
    expect(isWebhooksEnabled({})).toBe(false);
    expect(isWebhooksEnabled({ WEBHOOKS_ENABLED: 'true' })).toBe(true);
  });
});

describe('webhook delivery', () => {
  it('delivers signed payload and logs success', async () => {
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200 }) as Response);
    const result = await deliverToWebhook(
      webhookDoc as never,
      'officer_advice.created',
      { district: 'Bogura', preview: 'advice' },
      { fetchFn: fetchFn as never },
    );
    expect(result.status).toBe('success');
    expect(result.attempts).toBe(1);
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['X-AgroMind-Event']).toBe('officer_advice.created');
    expect(headers['X-AgroMind-Signature']).toBe(
      signWebhookPayload(webhookDoc.secret, headers['X-AgroMind-Timestamp'], init.body as string),
    );
    expect(WebhookDelivery.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'success', attempts: 1 }),
    );
  });

  it('retries exactly once on failure, then succeeds', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({ ok: true, status: 204 });
    const result = await deliverToWebhook(webhookDoc as never, 'risk.alert', {}, {
      fetchFn: fetchFn as never,
    });
    expect(result.status).toBe('success');
    expect(result.attempts).toBe(2);
    const deliveries = fetchFn.mock.calls.map(
      (call) => (call[1].headers as Record<string, string>)['X-AgroMind-Delivery'],
    );
    expect(deliveries[0]).toBe(deliveries[1]);
  });

  it('gives up after the retry and logs the failure', async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error('connection refused');
    });
    const result = await deliverToWebhook(webhookDoc as never, 'risk.alert', {}, {
      fetchFn: fetchFn as never,
    });
    expect(result.status).toBe('failed');
    expect(result.attempts).toBe(2);
    expect(result.error).toContain('connection refused');
    expect(WebhookDelivery.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed', attempts: 2 }),
    );
  });

  it('dispatch is a no-op while WEBHOOKS_ENABLED is unset', async () => {
    const find = vi.spyOn(Webhook, 'find');
    const result = await dispatchWebhookEvent('officer_advice.created', { district: 'Bogura' });
    expect(result).toEqual({ enabled: false, attempted: 0, delivered: 0, failed: 0, results: [] });
    expect(find).not.toHaveBeenCalled();
  });

  it('dispatch honours district scope when enabled', async () => {
    process.env.WEBHOOKS_ENABLED = 'true';
    const otherDistrict = { ...webhookDoc, _id: '65f1a2b3c4d5e6f7a8b9c0ab', district: 'Dhaka' };
    vi.spyOn(Webhook, 'find').mockReturnValue({
      select: async () => [webhookDoc, otherDistrict],
    } as never);
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200 }) as Response);
    const result = await dispatchWebhookEvent(
      'officer_advice.created',
      { district: 'Bogura' },
      { fetchFn: fetchFn as never },
    );
    expect(result.enabled).toBe(true);
    expect(result.attempted).toBe(1);
    expect(result.delivered).toBe(1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe('webhook routes', () => {
  it('requires authentication', async () => {
    const res = await request(app).get('/api/webhooks');
    expect(res.status).toBe(401);
  });

  it('farmers cannot register webhooks', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmer as never);
    const res = await request(app)
      .post('/api/webhooks')
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ url: 'https://receiver.example.com/hook', events: ['risk.alert'] });
    expect(res.status).toBe(403);
  });

  it('officer registers a webhook; secret returned once, dispatch reported off', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(officer as never);
    vi.spyOn(Webhook, 'create').mockResolvedValue(webhookDoc as never);
    const res = await request(app)
      .post('/api/webhooks')
      .set('Authorization', `Bearer ${officerToken}`)
      .send({
        url: 'https://receiver.example.com/hook',
        events: ['officer_advice.created'],
        district: 'Bogura',
      });
    expect(res.status).toBe(201);
    expect(typeof res.body.data.secret).toBe('string');
    expect(res.body.data.secret.length).toBeGreaterThanOrEqual(32);
    expect(res.body.data.dispatchEnabled).toBe(false);
    const created = (Webhook.create as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(created.owner).toBe(officer.id);
  });

  it('rejects unsafe webhook URLs', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(officer as never);
    const res = await request(app)
      .post('/api/webhooks')
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ url: 'http://192.168.1.10/hook', events: ['risk.alert'] });
    expect(res.status).toBe(400);
  });

  it('lists own webhooks without secrets', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(officer as never);
    vi.spyOn(Webhook, 'find').mockReturnValue({
      sort: () => ({ limit: async () => [webhookDoc] }),
    } as never);
    const res = await request(app)
      .get('/api/webhooks')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.dispatchEnabled).toBe(false);
    expect(res.body.data.webhooks[0].secret).toBeUndefined();
  });
});
