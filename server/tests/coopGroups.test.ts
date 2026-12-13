import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { subscribeLiveEvents, type LiveEvent } from '../src/services/eventBus.js';

let mongoServer: MongoMemoryServer;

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
});

async function registerFarmer(email: string, district: string): Promise<{ token: string; id: string }> {
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      name: `Group farmer ${district}`,
      email,
      password: 'test-password-123',
      role: 'farmer',
      language: 'bn',
      district,
      consent: { dataProcessing: true },
    });
  expect(res.status).toBe(201);
  return { token: res.body.data.token as string, id: res.body.data.user.id as string };
}

describe('Cooperative groups (/api/community/groups)', { timeout: 120_000 }, () => {
  it('requires authentication', async () => {
    const res = await request(app).get('/api/community/groups');
    expect(res.status).toBe(401);
  });

  it('creates a group (creator is first member), joins/leaves idempotently, counts members', async () => {
    const creator = await registerFarmer('g-creator@test.local', 'Bogura');
    const neighbour = await registerFarmer('g-neighbour@test.local', 'Bogura');

    const create = await request(app)
      .post('/api/community/groups')
      .set('Authorization', `Bearer ${creator.token}`)
      .send({ name: 'বগুড়া সবজি সমবায়' });
    expect(create.status).toBe(201);
    expect(create.body.data).toMatchObject({
      name: 'বগুড়া সবজি সমবায়',
      district: 'Bogura',
      memberCount: 1,
      isMember: true,
      isCreator: true,
      planNote: '',
    });
    const groupId = create.body.data.id as string;

    const join = await request(app)
      .post(`/api/community/groups/${groupId}/join`)
      .set('Authorization', `Bearer ${neighbour.token}`);
    expect(join.status).toBe(200);
    expect(join.body.data).toMatchObject({ memberCount: 2, isMember: true, isCreator: false });

    // Joining again does not double-count.
    const joinAgain = await request(app)
      .post(`/api/community/groups/${groupId}/join`)
      .set('Authorization', `Bearer ${neighbour.token}`);
    expect(joinAgain.body.data.memberCount).toBe(2);

    const list = await request(app)
      .get('/api/community/groups')
      .set('Authorization', `Bearer ${neighbour.token}`);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].memberCount).toBe(2);

    const leave = await request(app)
      .post(`/api/community/groups/${groupId}/leave`)
      .set('Authorization', `Bearer ${neighbour.token}`);
    expect(leave.body.data).toMatchObject({ memberCount: 1, isMember: false });
  });

  it('only the creator can edit the shared plan note', async () => {
    const creator = await registerFarmer('g-plan-creator@test.local', 'Khulna');
    const other = await registerFarmer('g-plan-other@test.local', 'Khulna');

    const create = await request(app)
      .post('/api/community/groups')
      .set('Authorization', `Bearer ${creator.token}`)
      .send({ name: 'Khulna paddy group', district: 'Khulna' });
    const groupId = create.body.data.id as string;

    const forbidden = await request(app)
      .patch(`/api/community/groups/${groupId}/plan`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ planNote: 'hijack' });
    expect(forbidden.status).toBe(403);

    const ok = await request(app)
      .patch(`/api/community/groups/${groupId}/plan`)
      .set('Authorization', `Bearer ${creator.token}`)
      .send({ planNote: 'এই মৌসুমে একসাথে বীজ কেনা হবে' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.planNote).toBe('এই মৌসুমে একসাথে বীজ কেনা হবে');
  });

  it('publishes a district-scoped SSE group event on create', async () => {
    const creator = await registerFarmer('g-sse@test.local', 'Bogura');
    const events: LiveEvent[] = [];
    const unsubscribe = subscribeLiveEvents(
      { userId: 'watcher', district: 'Bogura', role: 'farmer' },
      (event) => events.push(event),
    );
    try {
      const create = await request(app)
        .post('/api/community/groups')
        .set('Authorization', `Bearer ${creator.token}`)
        .send({ name: 'SSE group' });
      expect(create.status).toBe(201);
    } finally {
      unsubscribe();
    }
    expect(events.some((event) => event.type === 'community.group.updated')).toBe(true);
  });

  it('404s for an unknown group', async () => {
    const farmer = await registerFarmer('g-404@test.local', 'Bogura');
    const res = await request(app)
      .post('/api/community/groups/64b64c2f4f1a2b3c4d5e6f70/join')
      .set('Authorization', `Bearer ${farmer.token}`);
    expect(res.status).toBe(404);
  });
});
