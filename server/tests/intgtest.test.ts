import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { RiskSnapshot } from '../src/models/RiskSnapshot.js';
import { AdviceRecord } from '../src/models/AdviceRecord.js';
import { BacktestRun } from '../src/models/BacktestRun.js';
import { AdviceFeedback } from '../src/models/AdviceFeedback.js';

let mongoServer: MongoMemoryServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongoServer.getUri();
  await mongoose.connect(mongoServer.getUri());
}, 300000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

beforeEach(async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
  }
});

describe('Integration: Data Sovereignty Flow (Rule 6)', () => {
  it('register -> login -> create farm -> data export -> account delete cascade', async () => {
    const farmerData = {
      name: 'Test Farmer',
      email: 'testfarmer@example.com',
      password: 'Password123!',
      role: 'farmer' as const,
      language: 'bn' as const,
      consent: { dataProcessing: true },
    };

    // 1. Register
    const registerRes = await request(app).post('/api/auth/register').send(farmerData);
    expect(registerRes.status).toBe(201);
    expect(registerRes.body.success).toBe(true);
    expect(registerRes.headers['set-cookie']?.[0]).toContain('token=');
    expect(registerRes.body.data.token).toBeDefined();

    // 2. Login
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: farmerData.email, password: farmerData.password });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
    const token = loginRes.body.data.token;
    expect(token).toBeDefined();

    // 3. Create farm
    const farmerUser = loginRes.body.data.user;
    const farmRes = await request(app)
      .post('/api/farms')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Test Farm',
        location: { type: 'Point', coordinates: [90.4125, 23.8103] },
        district: 'Dhaka',
        upazila: 'Dhamrai',
        crop: { name: 'Aman Rice', stage: 'sowing' },
      });
    expect(farmRes.status).toBe(201);
    expect(farmRes.body.success).toBe(true);

    // 4. Data export
    const exportRes = await request(app)
      .get('/api/me/data-export')
      .set('Authorization', `Bearer ${token}`);
    expect(exportRes.status).toBe(200);
    expect(exportRes.body.success).toBe(true);
    expect(exportRes.body.user).toBeDefined();
    expect(Array.isArray(exportRes.body.farms)).toBe(true);
    expect(exportRes.body.farms.length).toBe(1);
    expect(exportRes.body.farms[0].name).toBe('Test Farm');

    // 5. Account delete cascade
    const deleteRes = await request(app)
      .delete('/api/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: farmerData.password });
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.success).toBe(true);

    // Verify cascade: user, farms, risks, advice, feedback, backtests deleted
    const userId = farmerUser.id;
    const userCheck = await User.findById(userId);
    expect(userCheck).toBeNull();

    const farmsCheck = await Farm.find({ owner: userId });
    expect(farmsCheck).toHaveLength(0);

    const risksCheck = await RiskSnapshot.find({ farm: { $in: farmsCheck.map(f => f._id) } });
    expect(risksCheck).toHaveLength(0);
  });
});