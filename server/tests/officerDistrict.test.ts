import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';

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
  role: 'farmer' | 'officer';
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

async function createFarm(ownerId: string, name: string, district: string, upazila: string) {
  return Farm.create({
    owner: ownerId,
    name,
    location: { type: 'Point', coordinates: [89.5403, 22.8456] },
    district,
    upazila,
    crop: { name: 'Boro rice', stage: 'sowing' },
  });
}

describe('Officer district scoping regression (BUG: Khulna farms invisible)', () => {
  it('shows Khulna farms to an approved officer whose stored district differs only by case', async () => {
    const farmer = await createUser({ name: 'Khulna Farmer', email: 'khulna-farmer@example.com', role: 'farmer' });
    const otherFarmer = await createUser({ name: 'Bogra Farmer', email: 'bogra-farmer@example.com', role: 'farmer' });
    const officer = await createUser({
      name: 'Khulna Officer',
      email: 'khulna-officer@example.com',
      role: 'officer',
      district: 'khulna',
      officerApproved: true,
    });
    await createUser({
      name: 'Bogra Officer',
      email: 'bogra-officer@example.com',
      role: 'officer',
      district: 'Bogra',
      officerApproved: true,
    });

    await createFarm(farmer.id, 'Khulna Paddy Field', 'Khulna', 'Dumuria');
    await createFarm(otherFarmer.id, 'Bogra Wheat Field', 'Bogra', 'Sherpur');

    const officerToken = tokenFor(officer);

    const farmersRes = await request(app)
      .get('/api/officer/farmers')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(farmersRes.status).toBe(200);
    expect(farmersRes.body.data).toHaveLength(1);
    expect(farmersRes.body.data[0].farmer.id).toBe(farmer.id);
    expect(farmersRes.body.data[0].farmCount).toBe(1);

    const areaRes = await request(app)
      .get('/api/officer/area-risk')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(areaRes.status).toBe(200);
    expect(areaRes.body.data.district).toBe('Khulna');
    expect(areaRes.body.data.totalFarms).toBe(1);

    const risksRes = await request(app)
      .get('/api/officer/farm-risks?district=Khulna')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(risksRes.status).toBe(200);
    expect(risksRes.body.data.map((farm: { name: string }) => farm.name)).toEqual(['Khulna Paddy Field']);

    const farmsRes = await request(app)
      .get('/api/farms?district=Khulna')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(farmsRes.status).toBe(200);
    expect(farmsRes.body.data.map((farm: { name: string }) => farm.name)).toEqual(['Khulna Paddy Field']);
  });

  it('accepts a Bangla district spelling but still blocks a genuinely different district', async () => {
    const farmer = await createUser({ name: 'Khulna Farmer', email: 'bn-farmer@example.com', role: 'farmer' });
    const officer = await createUser({
      name: 'Bangla Officer',
      email: 'bn-officer@example.com',
      role: 'officer',
      district: 'খুলনা',
      officerApproved: true,
    });
    await createFarm(farmer.id, 'Khulna Field', 'Khulna', 'Rupsha');

    const officerToken = tokenFor(officer);

    const farmersRes = await request(app)
      .get('/api/officer/farmers?district=Khulna')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(farmersRes.status).toBe(200);
    expect(farmersRes.body.data).toHaveLength(1);

    const forbidden = await request(app)
      .get('/api/officer/farmers?district=Bogra')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
  });
});
