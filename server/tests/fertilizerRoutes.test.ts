import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { AuditLog } from '../src/models/AuditLog.js';

const farmId = '65f1a2b3c4d5e6f7a8b9c0d1';
const ownerId = '65f1a2b3c4d5e6f7a8b9c0d5';
const otherFarmerId = '65f1a2b3c4d5e6f7a8b9c0d8';
const adminId = '65f1a2b3c4d5e6f7a8b9c0d3';

const adminUser = {
  id: adminId,
  _id: adminId,
  role: 'admin',
  email: 'admin@agromind.local',
};

const owner = {
  id: ownerId,
  _id: ownerId,
  role: 'farmer',
  email: 'farmer@agromind.local',
  district: 'Dhaka',
};

const otherFarmer = {
  id: otherFarmerId,
  _id: otherFarmerId,
  role: 'farmer',
  email: 'other.farmer@agromind.local',
  district: 'Dhaka',
};

const farm = {
  id: farmId,
  _id: farmId,
  owner: ownerId,
  name: 'Test farm',
  district: 'Dhaka',
  upazila: 'Savar',
  assignedOfficer: null,
  location: { type: 'Point', coordinates: [90.4, 23.8] },
  crop: { name: 'rice' },
};

function tokenFor(user: { id: string; role: string; email: string }): string {
  return jwt.sign({ userId: user.id, role: user.role, email: user.email }, env.JWT_SECRET);
}

function mockUserAndFarm(user: Record<string, unknown>): void {
  vi.spyOn(User, 'findById').mockResolvedValue(user as never);
  vi.spyOn(Farm, 'findById').mockResolvedValue(farm as never);
}

beforeEach(() => {
  vi.restoreAllMocks();
  mockUserAndFarm(adminUser);
  vi.spyOn(AuditLog, 'create').mockResolvedValue({} as never);
});

describe('Fertilizer API', () => {
  it('requires authentication', async () => {
    const res = await request(app).get(`/api/farms/${farmId}/fertilizer/products`);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('blocks a farmer from another farm', async () => {
    mockUserAndFarm(otherFarmer);

    const res = await request(app)
      .post(`/api/farms/${farmId}/fertilizer/compatibility`)
      .set('Authorization', `Bearer ${tokenFor(otherFarmer)}`)
      .send({ productIds: ['urea', 'dap'] });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(AuditLog.create).not.toHaveBeenCalled();
  });

  it('lists only selectable verified products', async () => {
    const res = await request(app)
      .get(`/api/farms/${farmId}/fertilizer/products`)
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`);

    expect(res.status).toBe(200);
    expect(res.body.data.products).toHaveLength(15);
    expect(res.body.data.products.map((item: { id: string }) => item.id)).not.toContain(
      'ammonium_nitrate',
    );
    expect(res.body.data.disclaimer.en).toContain('support tool');
    expect(res.body.data.cropGuidance).toEqual([]);
    expect(res.body.data.ruleVersion).toBe('1.1.0');
  });

  it('returns verified betel leaf guidance for a betel farm', async () => {
    vi.mocked(Farm.findById).mockResolvedValue({ ...farm, crop: { name: 'পান' } } as never);

    const products = await request(app)
      .get(`/api/farms/${farmId}/fertilizer/products`)
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`);

    expect(products.status).toBe(200);
    expect(products.body.data.cropGuidance).toHaveLength(3);
    expect(products.body.data.cropGuidance[0].ruleId).toBe('betel-organic-manure-decomposed');
    expect(products.body.data.cropGuidance[1].source.url).toContain('ais.gov.bd');

    const compatibility = await request(app)
      .post(`/api/farms/${farmId}/fertilizer/compatibility`)
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ productIds: ['urea', 'dap'] });

    expect(compatibility.status).toBe(200);
    expect(compatibility.body.data.status).toBe('caution');
    expect(compatibility.body.data.cropGuidance).toHaveLength(3);
    expect(compatibility.body.data.sources.map((source: { id: string }) => source.id)).toContain(
      'bamis-betel-leaf',
    );
  });

  it('rejects unknown and duplicate products', async () => {
    const unknown = await request(app)
      .post(`/api/farms/${farmId}/fertilizer/compatibility`)
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ productIds: ['urea', 'mystery'] });
    expect(unknown.status).toBe(422);
    expect(unknown.body.error.code).toBe('UNKNOWN_FERTILIZER');

    const duplicate = await request(app)
      .post(`/api/farms/${farmId}/fertilizer/compatibility`)
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ productIds: ['urea', 'urea'] });
    expect(duplicate.status).toBe(422);
    expect(duplicate.body.error.code).toBe('DUPLICATE_FERTILIZER');
  });

  it('rejects products that are not selectable', async () => {
    const res = await request(app)
      .post(`/api/farms/${farmId}/fertilizer/compatibility`)
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ productIds: ['urea', 'ammonium_nitrate'] });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('FERTILIZER_NOT_SELECTABLE');
  });

  it('returns a verified incompatible result and writes an audit event', async () => {
    const res = await request(app)
      .post(`/api/farms/${farmId}/fertilizer/compatibility`)
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ productIds: ['urea', 'ssp'] });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('incompatible');
    expect(res.body.data.pairs[0].ruleId).toBe('urea-superphosphate');
    expect(res.body.data.pairs[0].source.url).toContain('fertilizercanada.ca');
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'fertilizer_compatibility_check',
        entity: 'farm',
        entityId: farmId,
      }),
    );
  });

  it('returns unknown when no verified rule exists', async () => {
    const res = await request(app)
      .post(`/api/farms/${farmId}/fertilizer/compatibility`)
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ productIds: ['urea', 'mop'] });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('unknown');
    expect(res.body.data.unknownPairs).toBe(1);
    expect(res.body.data.sources).toEqual([]);
  });

  it('interprets a transplanted rice LCC reading with the verified BRRI range', async () => {
    const res = await request(app)
      .post(`/api/farms/${farmId}/fertilizer/lcc`)
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ averageReading: 3.5, establishment: 'transplanted', growthStage: 'tillering' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('within_critical');
    expect(res.body.data.criticalRange).toEqual({ min: 3, max: 4 });
    expect(res.body.data.notDoseRecommendation).toBe(true);
    expect(res.body.data.sourceUrl).toContain('knowledgebank-brri.org');
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'fertilizer_lcc_check', entityId: farmId }),
    );
  });

  it('rejects an impossible LCC panel reading', async () => {
    const res = await request(app)
      .post(`/api/farms/${farmId}/fertilizer/lcc`)
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ averageReading: 9, establishment: 'transplanted', growthStage: 'tillering' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('includes field-condition application cautions', async () => {
    const res = await request(app)
      .post(`/api/farms/${farmId}/fertilizer/compatibility`)
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ productIds: ['urea', 'dap'], fieldCondition: 'standing_water' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('incompatible');
    expect(res.body.data.applicationCautions[0].ruleId).toBe('urea-standing-water');
  });

  it('returns the verified FRG 2024 dose and product equivalents', async () => {
    const res = await request(app)
      .get(`/api/farms/${farmId}/fertilizer/dosage`)
      .query({ soilLevel: 'medium', season: 'boro' })
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`);

    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(true);
    expect(res.body.data.cropKey).toBe('rice');
    expect(res.body.data.season).toBe('boro');
    expect(res.body.data.productEquivalents).toHaveLength(3);
    expect(res.body.data.source.id).toBe('barc-frg-2024');
    expect(res.body.data.ruleVersion).toBe('1.0.0');
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'fertilizer_dosage_lookup', entityId: farmId }),
    );
  });

  it('keeps free-text fertilizer names unknown and never safe', async () => {
    const res = await request(app)
      .post(`/api/farms/${farmId}/fertilizer/compatibility`)
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ productIds: ['urea'], customProductNames: ['local mystery blend'] });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('unknown');
    expect(res.body.data.unknownPairs).toBeGreaterThan(0);
    expect(res.body.data.input.customProductNames).toEqual(['local mystery blend']);
  });
});
