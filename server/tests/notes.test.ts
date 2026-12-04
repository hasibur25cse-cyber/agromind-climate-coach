import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { AuditLog } from '../src/models/AuditLog.js';

let mongoServer: MongoMemoryServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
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

function tokenFor(user: { _id: unknown; role: string; email: string }): string {
  return jwt.sign({ userId: String(user._id), role: user.role, email: user.email }, env.JWT_SECRET);
}

async function createUser(options: {
  name: string;
  email: string;
  role: 'farmer' | 'officer' | 'admin';
  district?: string;
  officerApproved?: boolean;
}) {
  return User.create({
    name: options.name,
    email: options.email,
    passwordHash: 'not-used-in-this-test',
    role: options.role,
    language: 'en',
    district: options.district,
    officerApproved: options.officerApproved ?? false,
    consent: { dataProcessing: true, acceptedAt: new Date() },
  });
}

async function seedFarm() {
  const owner = await createUser({ name: 'Owner Farmer', email: 'owner@example.com', role: 'farmer' });
  const otherFarmer = await createUser({ name: 'Other Farmer', email: 'other@example.com', role: 'farmer' });
  const districtOfficer = await createUser({
    name: 'District Officer',
    email: 'officer@example.com',
    role: 'officer',
    district: 'khulna',
    officerApproved: true,
  });
  const otherOfficer = await createUser({
    name: 'Other Officer',
    email: 'other-officer@example.com',
    role: 'officer',
    district: 'Bogura',
    officerApproved: true,
  });
  const admin = await createUser({ name: 'Admin', email: 'admin@example.com', role: 'admin' });

  const farm = await Farm.create({
    owner: owner._id,
    name: 'Khulna Field',
    location: { type: 'Point', coordinates: [89.5403, 22.8456] },
    district: 'Khulna',
    upazila: 'Dumuria',
    crop: { name: 'Boro rice', stage: 'sowing' },
  });

  return { owner, otherFarmer, districtOfficer, otherOfficer, admin, farm };
}

describe('Officer and farmer note endpoints', () => {
  it('lets a same-district officer write an officer note and audits it', async () => {
    const { districtOfficer, farm } = await seedFarm();
    const token = tokenFor(districtOfficer);

    const created = await request(app)
      .post(`/api/farms/${farm.id}/officer-notes`)
      .set('Authorization', `Bearer ${token}`)
      .send({ body: 'Irrigate before the dry spell and re-check the pest trap.' });

    expect(created.status).toBe(201);
    expect(created.body.data.body).toContain('Irrigate before the dry spell');
    expect(created.body.data.authorName).toBe('District Officer');

    const auditCount = await AuditLog.countDocuments({ action: 'officer_note_create' });
    expect(auditCount).toBe(1);
  });

  it('blocks officers from other districts and non-officers from writing', async () => {
    const { otherOfficer, owner, admin, farm } = await seedFarm();

    const otherOfficerRes = await request(app)
      .post(`/api/farms/${farm.id}/officer-notes`)
      .set('Authorization', `Bearer ${tokenFor(otherOfficer)}`)
      .send({ body: 'Should not be allowed.' });
    expect(otherOfficerRes.status).toBe(403);

    const farmerRes = await request(app)
      .post(`/api/farms/${farm.id}/officer-notes`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({ body: 'Should not be allowed.' });
    expect(farmerRes.status).toBe(403);

    const adminRes = await request(app)
      .post(`/api/farms/${farm.id}/officer-notes`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ body: 'Should not be allowed.' });
    expect(adminRes.status).toBe(403);
  });

  it('lets the farmer owner and admin read officer notes but not other farmers', async () => {
    const { owner, otherFarmer, districtOfficer, admin, farm } = await seedFarm();

    await request(app)
      .post(`/api/farms/${farm.id}/officer-notes`)
      .set('Authorization', `Bearer ${tokenFor(districtOfficer)}`)
      .send({ body: 'Apply urea after the rain.' });

    const ownerRes = await request(app)
      .get(`/api/farms/${farm.id}/officer-notes`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.body.data).toHaveLength(1);

    const adminRes = await request(app)
      .get(`/api/farms/${farm.id}/officer-notes`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(adminRes.status).toBe(200);

    const otherFarmerRes = await request(app)
      .get(`/api/farms/${farm.id}/officer-notes`)
      .set('Authorization', `Bearer ${tokenFor(otherFarmer)}`);
    expect(otherFarmerRes.status).toBe(403);
  });

  it('supports private farmer note create, read, update and delete', async () => {
    const { owner, otherFarmer, districtOfficer, farm } = await seedFarm();
    const ownerToken = tokenFor(owner);

    const created = await request(app)
      .post(`/api/farms/${farm.id}/notes`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ body: 'Seedbed looks healthy.' });
    expect(created.status).toBe(201);
    const noteId = created.body.data.id as string;

    const list = await request(app)
      .get(`/api/farms/${farm.id}/notes`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);

    const forbidden = await request(app)
      .get(`/api/farms/${farm.id}/notes`)
      .set('Authorization', `Bearer ${tokenFor(otherFarmer)}`);
    expect(forbidden.status).toBe(403);

    const officerForbidden = await request(app)
      .get(`/api/farms/${farm.id}/notes`)
      .set('Authorization', `Bearer ${tokenFor(districtOfficer)}`);
    expect(officerForbidden.status).toBe(403);

    const otherUpdate = await request(app)
      .patch(`/api/farms/${farm.id}/notes/${noteId}`)
      .set('Authorization', `Bearer ${tokenFor(otherFarmer)}`)
      .send({ body: 'Should not be allowed.' });
    expect(otherUpdate.status).toBe(403);

    const otherDelete = await request(app)
      .delete(`/api/farms/${farm.id}/notes/${noteId}`)
      .set('Authorization', `Bearer ${tokenFor(otherFarmer)}`);
    expect(otherDelete.status).toBe(403);

    const updated = await request(app)
      .patch(`/api/farms/${farm.id}/notes/${noteId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ body: 'Seedbed looks healthy after thinning.' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.body).toContain('after thinning');

    const deleted = await request(app)
      .delete(`/api/farms/${farm.id}/notes/${noteId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(deleted.status).toBe(200);

    const finalList = await request(app)
      .get(`/api/farms/${farm.id}/notes`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(finalList.body.data).toHaveLength(0);
  });

  it('rejects empty note bodies', async () => {
    const { districtOfficer, owner, farm } = await seedFarm();

    const officerEmpty = await request(app)
      .post(`/api/farms/${farm.id}/officer-notes`)
      .set('Authorization', `Bearer ${tokenFor(districtOfficer)}`)
      .send({ body: '   ' });
    expect(officerEmpty.status).toBe(400);

    const farmerEmpty = await request(app)
      .post(`/api/farms/${farm.id}/notes`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({ body: '' });
    expect(farmerEmpty.status).toBe(400);
  });
});
