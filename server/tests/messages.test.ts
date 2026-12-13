import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { OfficerMessage } from '../src/models/OfficerMessage.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { env } from '../src/config/env.js';

describe('Officer contact & messaging (/api/farms/:farmId/officer-contact, /messages)', () => {
  const FARM_ID = '65f1a2b3c4d5e6f7a8b9c0f5';

  const farmerUser = {
    id: '65f1a2b3c4d5e6f7a8b9c0d1',
    role: 'farmer',
    email: 'farmer@agromind.local',
    district: 'Bogura',
    toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0d1', role: 'farmer' }),
  };

  const otherFarmerUser = {
    id: '65f1a2b3c4d5e6f7a8b9c0d9',
    role: 'farmer',
    email: 'other@agromind.local',
    toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0d9', role: 'farmer' }),
  };

  const officerUser = {
    id: '65f1a2b3c4d5e6f7a8b9c0e2',
    role: 'officer',
    email: 'officer@agromind.local',
    name: 'Karim Uddin',
    phone: '01700000000',
    district: 'Bogura',
    officerApproved: true,
    toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0e2', role: 'officer' }),
  };

  const mockFarm: any = {
    _id: FARM_ID,
    id: FARM_ID,
    name: 'Test Farm',
    owner: { toString: () => farmerUser.id },
    district: 'Bogura',
    assignedOfficer: undefined,
    toJSON() {
      return { id: this.id, name: this.name, district: this.district };
    },
  };

  const farmerToken = jwt.sign(
    { userId: farmerUser.id, role: farmerUser.role, email: farmerUser.email },
    env.JWT_SECRET,
  );
  const otherFarmerToken = jwt.sign(
    { userId: otherFarmerUser.id, role: otherFarmerUser.role, email: otherFarmerUser.email },
    env.JWT_SECRET,
  );
  const officerToken = jwt.sign(
    { userId: officerUser.id, role: officerUser.role, email: officerUser.email },
    env.JWT_SECRET,
  );

  function mockDistrictOfficers() {
    vi.spyOn(User, 'find').mockReturnValue({
      select: () => ({ limit: () => Promise.resolve([officerUser]) }),
    } as any);
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(AuditLog, 'create').mockResolvedValue({} as any);
    vi.spyOn(Farm, 'findById').mockResolvedValue(mockFarm as any);
  });

  it('returns the district officer as the farm contact for the owner', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
    mockDistrictOfficers();

    const res = await request(app)
      .get(`/api/farms/${FARM_ID}/officer-contact`)
      .set('Authorization', `Bearer ${farmerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({
      id: officerUser.id,
      name: 'Karim Uddin',
      phone: '01700000000',
      assigned: false,
    });
  });

  it('blocks a farmer who does not own the farm', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(otherFarmerUser as any);

    const res = await request(app)
      .get(`/api/farms/${FARM_ID}/officer-contact`)
      .set('Authorization', `Bearer ${otherFarmerToken}`);

    expect(res.status).toBe(403);
  });

  it('lets the farmer post a message addressed to the district officer', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
    mockDistrictOfficers();
    const createSpy = vi.spyOn(OfficerMessage, 'create').mockResolvedValue({
      toJSON: () => ({ id: 'm1', senderRole: 'farmer', body: 'আমার ধানে পোকা লেগেছে' }),
    } as any);

    const res = await request(app)
      .post(`/api/farms/${FARM_ID}/messages`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ body: 'আমার ধানে পোকা লেগেছে' });

    expect(res.status).toBe(201);
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({ senderRole: 'farmer', officer: officerUser.id }),
    );
  });

  it('returns the message thread for the farm', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
    vi.spyOn(OfficerMessage, 'find').mockReturnValue({
      sort: () => ({
        limit: () =>
          // Route fetches newest-first and reverses for display.
          Promise.resolve([
            { toJSON: () => ({ id: 'm2', senderRole: 'officer', body: 'উত্তর' }) },
            { toJSON: () => ({ id: 'm1', senderRole: 'farmer', body: 'প্রশ্ন' }) },
          ]),
      }),
    } as any);

    const res = await request(app)
      .get(`/api/farms/${FARM_ID}/messages`)
      .set('Authorization', `Bearer ${farmerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data.map((m: { id: string }) => m.id)).toEqual(['m1', 'm2']);
  });

  it('rejects an empty message body', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);

    const res = await request(app)
      .post(`/api/farms/${FARM_ID}/messages`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ body: '   ' });

    expect(res.status).toBe(400);
  });

  it('lists message threads in the officer inbox', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(officerUser as any);
    vi.spyOn(Farm, 'find').mockReturnValue({
      select: () => ({
        limit: () => ({ lean: () => Promise.resolve([{ ...mockFarm, _id: FARM_ID }]) }),
      }),
    } as any);
    vi.spyOn(OfficerMessage, 'aggregate').mockResolvedValue([
      {
        _id: FARM_ID,
        messageCount: 2,
        lastMessage: {
          _id: 'm2',
          senderRole: 'officer',
          body: 'উত্তর',
          createdAt: '2026-12-07T00:00:00.000Z',
        },
      },
    ] as any);

    const res = await request(app)
      .get('/api/officer/message-threads')
      .set('Authorization', `Bearer ${officerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ farmId: FARM_ID, messageCount: 2 });
  });
});
