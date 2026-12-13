import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

vi.mock('web-push', () => ({
  setVapidDetails: vi.fn(),
  sendNotification: vi.fn().mockResolvedValue({ statusCode: 201 }),
}));

import * as webpush from 'web-push';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { OfficerMessage } from '../src/models/OfficerMessage.js';
import { PushSubscription } from '../src/models/PushSubscription.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { env } from '../src/config/env.js';
import {
  isPushConfigured,
  notifyOfficerAdvice,
  notifyOfficerMessage,
  sendPushToUser,
} from '../src/services/push.js';

const sendNotification = webpush.sendNotification as unknown as ReturnType<typeof vi.fn>;

describe('Web Push (/api/push, push service)', () => {
  const farmerUser = {
    id: '65f1a2b3c4d5e6f7a8b9c0d1',
    role: 'farmer',
    email: 'farmer@agromind.local',
    name: 'Rahim Uddin',
    district: 'Bogura',
    toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0d1', role: 'farmer' }),
  };
  const officerUser = {
    id: '65f1a2b3c4d5e6f7a8b9c0e2',
    role: 'officer',
    email: 'officer@agromind.local',
    name: 'Karim Uddin',
    district: 'Bogura',
    officerApproved: true,
    toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0e2', role: 'officer' }),
  };
  const farmerToken = jwt.sign(
    { userId: farmerUser.id, role: farmerUser.role, email: farmerUser.email },
    env.JWT_SECRET,
  );
  const officerToken = jwt.sign(
    { userId: officerUser.id, role: officerUser.role, email: officerUser.email },
    env.JWT_SECRET,
  );

  const subscription = {
    _id: '65f1a2b3c4d5e6f7a8b9c0f1',
    endpoint: 'https://push.example.com/sub/abc',
    keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
  };

  function configureVapid() {
    process.env.VAPID_PUBLIC_KEY = 'test-public-key';
    process.env.VAPID_PRIVATE_KEY = 'test-private-key';
    process.env.VAPID_SUBJECT = 'mailto:test@agromind.local';
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    sendNotification.mockReset();
    sendNotification.mockResolvedValue({ statusCode: 201 });
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_SUBJECT;
    vi.spyOn(AuditLog, 'create').mockResolvedValue({} as any);
  });

  afterEach(() => {
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_SUBJECT;
  });

  it('reports not-configured when VAPID keys are absent (no crash)', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
    expect(isPushConfigured()).toBe(false);

    const keyRes = await request(app)
      .get('/api/push/public-key')
      .set('Authorization', `Bearer ${farmerToken}`);
    expect(keyRes.status).toBe(200);
    expect(keyRes.body.data).toEqual({ configured: false });

    const testRes = await request(app)
      .post('/api/push/test')
      .set('Authorization', `Bearer ${farmerToken}`);
    expect(testRes.status).toBe(200);
    expect(testRes.body.data).toEqual({ configured: false, subscriptions: 0, sent: 0 });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it('returns the VAPID public key when configured', async () => {
    configureVapid();
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);

    const res = await request(app)
      .get('/api/push/public-key')
      .set('Authorization', `Bearer ${farmerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ configured: true, publicKey: 'test-public-key' });
  });

  it('stores a subscription (upsert by endpoint) for the logged-in user', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
    const upsertSpy = vi
      .spyOn(PushSubscription, 'findOneAndUpdate')
      .mockResolvedValue(subscription as any);
    vi.spyOn(PushSubscription, 'find').mockReturnValue({
      sort: () => ({ select: () => ({ lean: () => Promise.resolve([{ _id: 's1' }]) }) }),
    } as any);

    const res = await request(app)
      .post('/api/push/subscribe')
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ endpoint: subscription.endpoint, keys: subscription.keys });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ subscribed: true });
    expect(upsertSpy).toHaveBeenCalledWith(
      { endpoint: subscription.endpoint },
      { user: farmerUser.id, endpoint: subscription.endpoint, keys: subscription.keys },
      expect.objectContaining({ upsert: true }),
    );
  });

  it('rejects a malformed subscription and unauthenticated calls', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);

    const bad = await request(app)
      .post('/api/push/subscribe')
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ endpoint: 'not-a-url', keys: { p256dh: 'x' } });
    expect(bad.status).toBe(400);

    const anon = await request(app).get('/api/push/public-key');
    expect(anon.status).toBe(401);
  });

  it('unsubscribes only the caller’s own subscription', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
    const deleteSpy = vi
      .spyOn(PushSubscription, 'deleteOne')
      .mockResolvedValue({ deletedCount: 1 } as any);

    const res = await request(app)
      .delete('/api/push/subscribe')
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ endpoint: subscription.endpoint });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ unsubscribed: true });
    expect(deleteSpy).toHaveBeenCalledWith({
      endpoint: subscription.endpoint,
      user: farmerUser.id,
    });
  });

  it('test-send delivers to the caller’s devices when configured', async () => {
    configureVapid();
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
    vi.spyOn(PushSubscription, 'find').mockResolvedValue([subscription] as any);

    const res = await request(app)
      .post('/api/push/test')
      .set('Authorization', `Bearer ${farmerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ configured: true, subscriptions: 1, sent: 1 });
    expect(sendNotification).toHaveBeenCalledWith(
      { endpoint: subscription.endpoint, keys: subscription.keys },
      expect.stringContaining('পরীক্ষামূলক'),
    );
  });

  it('prunes dead subscriptions on 410 and keeps sending to the rest', async () => {
    configureVapid();
    const dead = { ...subscription, _id: 'dead-id', endpoint: 'https://push.example.com/dead' };
    vi.spyOn(PushSubscription, 'find').mockResolvedValue([dead, subscription] as any);
    const deleteSpy = vi
      .spyOn(PushSubscription, 'deleteOne')
      .mockResolvedValue({ deletedCount: 1 } as any);
    sendNotification.mockImplementation((target: { endpoint: string }) =>
      target.endpoint === dead.endpoint
        ? Promise.reject(Object.assign(new Error('Gone'), { statusCode: 410 }))
        : Promise.resolve({ statusCode: 201 }),
    );

    const result = await sendPushToUser(farmerUser.id, {
      title: 't',
      body: 'b',
      url: '/app',
    });

    expect(result).toEqual({ configured: true, subscriptions: 2, sent: 1, pruned: 1 });
    expect(deleteSpy).toHaveBeenCalledWith({ _id: 'dead-id' });
  });

  it('send is a no-op (not an error) when unconfigured', async () => {
    vi.spyOn(PushSubscription, 'find').mockResolvedValue([subscription] as any);

    const result = await sendPushToUser(farmerUser.id, { title: 't', body: 'b', url: '/app' });

    expect(result.configured).toBe(false);
    expect(result.sent).toBe(0);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it('officer reply route triggers a push to the farmer', async () => {
    configureVapid();
    const FARM_ID = '65f1a2b3c4d5e6f7a8b9c0f5';
    vi.spyOn(User, 'findById').mockResolvedValue(officerUser as any);
    vi.spyOn(Farm, 'findById').mockResolvedValue({
      _id: FARM_ID,
      id: FARM_ID,
      owner: { toString: () => farmerUser.id },
      district: 'Bogura',
      assignedOfficer: undefined,
    } as any);
    vi.spyOn(OfficerMessage, 'create').mockResolvedValue({
      body: 'ইউরিয়া সার এখন দেবেন না',
      toJSON: () => ({ id: 'm1', senderRole: 'officer', body: 'ইউরিয়া সার এখন দেবেন না' }),
    } as any);
    const findSpy = vi
      .spyOn(PushSubscription, 'find')
      .mockResolvedValue([subscription] as any);

    const res = await request(app)
      .post(`/api/farms/${FARM_ID}/messages`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ body: 'ইউরিয়া সার এখন দেবেন না' });

    expect(res.status).toBe(201);
    // Fire-and-forget hook: let the microtask queue drain.
    await vi.waitFor(() => expect(sendNotification).toHaveBeenCalled());
    expect(findSpy).toHaveBeenCalledWith({ user: farmerUser.id });
    const payload = JSON.parse(sendNotification.mock.calls[0][1] as string);
    expect(payload.title).toContain('Karim Uddin');
    expect(payload.body).toContain('ইউরিয়া');
    expect(payload.url).toBe(`/app/farms/${FARM_ID}`);
  });

  it('officer advice notifies district farmers, excluding the author', async () => {
    configureVapid();
    vi.spyOn(User, 'find').mockReturnValue({
      select: () => ({
        limit: () =>
          Promise.resolve([
            { _id: farmerUser.id },
            { _id: officerUser.id },
            { _id: '65f1a2b3c4d5e6f7a8b9c0d9' },
          ]),
      }),
    } as any);
    const findSpy = vi
      .spyOn(PushSubscription, 'find')
      .mockResolvedValue([subscription] as any);

    const result = await notifyOfficerAdvice({
      district: 'Bogura',
      authorId: officerUser.id,
      officerName: 'Karim Uddin',
      preview: 'বোরো ধানে এখন পানি ধরে রাখুন',
    });

    expect(result.sent).toBe(1);
    expect(findSpy).toHaveBeenCalledWith({
      user: { $in: [farmerUser.id, '65f1a2b3c4d5e6f7a8b9c0d9'] },
    });
    const payload = JSON.parse(sendNotification.mock.calls[0][1] as string);
    expect(payload.url).toBe('/app/community');
    expect(payload.body).toContain('বোরো');
  });

  it('officer message payload truncates long previews', async () => {
    configureVapid();
    vi.spyOn(PushSubscription, 'find').mockResolvedValue([subscription] as any);

    await notifyOfficerMessage({
      farmerId: farmerUser.id,
      farmId: 'farm1',
      officerName: 'Karim Uddin',
      preview: 'ক'.repeat(300),
    });

    const payload = JSON.parse(sendNotification.mock.calls[0][1] as string);
    expect(payload.body.length).toBeLessThanOrEqual(120);
    expect(payload.body.endsWith('…')).toBe(true);
  });
});
