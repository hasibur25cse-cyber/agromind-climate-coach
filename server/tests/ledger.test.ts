import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { LedgerEntry } from '../src/models/LedgerEntry.js';
import { summarizeLedger } from '../src/routes/ledger.routes.js';
import { env } from '../src/config/env.js';

const FARM_ID = '65f1a2b3c4d5e6f7a8b9c0f1';
const OWNER_ID = '65f1a2b3c4d5e6f7a8b9c0d1';
const OTHER_FARMER_ID = '65f1a2b3c4d5e6f7a8b9c0d9';
const OFFICER_ID = '65f1a2b3c4d5e6f7a8b9c0e2';
const ENTRY_ID = '65f1a2b3c4d5e6f7a8b9c0a1';

function makeUser(id: string, role: string, district?: string) {
  return {
    id,
    role,
    email: `${id}@agromind.local`,
    district,
    officerApproved: role === 'officer' ? true : undefined,
    toJSON: () => ({ id, role }),
  };
}

const owner = makeUser(OWNER_ID, 'farmer', 'Bogura');
const otherFarmer = makeUser(OTHER_FARMER_ID, 'farmer', 'Bogura');
const officerSameDistrict = makeUser(OFFICER_ID, 'officer', 'Bogura');
const officerOtherDistrict = makeUser(OFFICER_ID, 'officer', 'Khulna');

function tokenFor(user: { id: string; role: string; email: string }) {
  return jwt.sign({ userId: user.id, role: user.role, email: user.email }, env.JWT_SECRET);
}

function makeFarm(overrides: Record<string, unknown> = {}) {
  return {
    id: FARM_ID,
    owner: { toString: () => OWNER_ID },
    district: 'Bogura',
    assignedOfficer: undefined,
    toJSON: () => ({ id: FARM_ID }),
    ...overrides,
  };
}

const storedEntries = [
  {
    _id: ENTRY_ID,
    farm: FARM_ID,
    type: 'income',
    category: 'sale',
    amountTk: 45000,
    date: new Date('2026-12-01T00:00:00.000Z'),
    note: 'ধান বিক্রি',
    createdBy: OWNER_ID,
  },
  {
    _id: '65f1a2b3c4d5e6f7a8b9c0a2',
    farm: FARM_ID,
    type: 'expense',
    category: 'fertilizer',
    amountTk: 6500,
    date: new Date('2026-11-15T00:00:00.000Z'),
    createdBy: OWNER_ID,
  },
  {
    _id: '65f1a2b3c4d5e6f7a8b9c0a3',
    farm: FARM_ID,
    type: 'expense',
    category: 'labour',
    amountTk: 8000,
    date: new Date('2026-11-20T00:00:00.000Z'),
    createdBy: OWNER_ID,
  },
  {
    _id: '65f1a2b3c4d5e6f7a8b9c0a4',
    farm: FARM_ID,
    type: 'expense',
    category: 'fertilizer',
    amountTk: 3500,
    date: new Date('2026-11-25T00:00:00.000Z'),
    createdBy: OWNER_ID,
  },
];

function mockFind(entries: unknown[]) {
  const lean = vi.fn().mockResolvedValue(entries);
  const limit = vi.fn().mockReturnValue({ lean });
  const sort = vi.fn().mockReturnValue({ limit });
  return vi.spyOn(LedgerEntry, 'find').mockReturnValue({ sort } as never);
}

describe('summarizeLedger', () => {
  it('totals expense/income, net and per-category breakdown', () => {
    const summary = summarizeLedger(storedEntries);
    expect(summary.totalExpense).toBe(18000);
    expect(summary.totalIncome).toBe(45000);
    expect(summary.net).toBe(27000);
    expect(summary.expenseByCategory).toEqual({ fertilizer: 10000, labour: 8000 });
    expect(summary.incomeByCategory).toEqual({ sale: 45000 });
    expect(summary.entryCount).toBe(4);
  });

  it('empty ledger is all zeros', () => {
    expect(summarizeLedger([])).toEqual({
      totalExpense: 0,
      totalIncome: 0,
      net: 0,
      expenseByCategory: {},
      incomeByCategory: {},
      entryCount: 0,
    });
  });
});

describe('farm ledger routes', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('owner reads entries with summary', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(owner as never);
    vi.spyOn(Farm, 'findById').mockResolvedValue(makeFarm() as never);
    mockFind(storedEntries);

    const res = await request(app)
      .get(`/api/farms/${FARM_ID}/ledger`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);

    expect(res.status).toBe(200);
    expect(res.body.data.entries).toHaveLength(4);
    expect(res.body.data.entries[0].id).toBe(ENTRY_ID);
    expect(res.body.data.entries[0]._id).toBeUndefined();
    expect(res.body.data.summary.totalExpense).toBe(18000);
    expect(res.body.data.summary.totalIncome).toBe(45000);
    expect(res.body.data.summary.net).toBe(27000);
  });

  it('rejects unauthenticated reads and writes', async () => {
    const read = await request(app).get(`/api/farms/${FARM_ID}/ledger`);
    expect(read.status).toBe(401);
    const write = await request(app)
      .post(`/api/farms/${FARM_ID}/ledger`)
      .send({ type: 'expense', category: 'seed', amountTk: 1000 });
    expect(write.status).toBe(401);
  });

  it('forbids another farmer reading or writing', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(otherFarmer as never);
    vi.spyOn(Farm, 'findById').mockResolvedValue(makeFarm() as never);
    mockFind(storedEntries);

    const read = await request(app)
      .get(`/api/farms/${FARM_ID}/ledger`)
      .set('Authorization', `Bearer ${tokenFor(otherFarmer)}`);
    expect(read.status).toBe(403);

    const write = await request(app)
      .post(`/api/farms/${FARM_ID}/ledger`)
      .set('Authorization', `Bearer ${tokenFor(otherFarmer)}`)
      .send({ type: 'expense', category: 'seed', amountTk: 1000 });
    expect(write.status).toBe(403);
  });

  it('officer reads own district only and cannot write', async () => {
    vi.spyOn(Farm, 'findById').mockResolvedValue(makeFarm() as never);
    mockFind(storedEntries);

    vi.spyOn(User, 'findById').mockResolvedValue(officerSameDistrict as never);
    const allowed = await request(app)
      .get(`/api/farms/${FARM_ID}/ledger`)
      .set('Authorization', `Bearer ${tokenFor(officerSameDistrict)}`);
    expect(allowed.status).toBe(200);

    const write = await request(app)
      .post(`/api/farms/${FARM_ID}/ledger`)
      .set('Authorization', `Bearer ${tokenFor(officerSameDistrict)}`)
      .send({ type: 'expense', category: 'seed', amountTk: 1000 });
    expect(write.status).toBe(403);

    vi.spyOn(User, 'findById').mockResolvedValue(officerOtherDistrict as never);
    const forbidden = await request(app)
      .get(`/api/farms/${FARM_ID}/ledger`)
      .set('Authorization', `Bearer ${tokenFor(officerOtherDistrict)}`);
    expect(forbidden.status).toBe(403);
  });

  it('owner adds an entry', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(owner as never);
    vi.spyOn(Farm, 'findById').mockResolvedValue(makeFarm() as never);
    const create = vi.spyOn(LedgerEntry, 'create').mockResolvedValue({
      toJSON: () => ({
        id: ENTRY_ID,
        farm: FARM_ID,
        type: 'expense',
        category: 'seed',
        amountTk: 2500,
        createdBy: OWNER_ID,
      }),
    } as never);

    const res = await request(app)
      .post(`/api/farms/${FARM_ID}/ledger`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({ type: 'expense', category: 'seed', amountTk: 2500, date: '2026-12-10', note: 'বোরো বীজ' });

    expect(res.status).toBe(201);
    expect(res.body.data.amountTk).toBe(2500);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        farm: FARM_ID,
        type: 'expense',
        category: 'seed',
        amountTk: 2500,
        createdBy: OWNER_ID,
      }),
    );
  });

  it('validation rejects bad amount and mismatched category', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(owner as never);
    vi.spyOn(Farm, 'findById').mockResolvedValue(makeFarm() as never);

    const badAmount = await request(app)
      .post(`/api/farms/${FARM_ID}/ledger`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({ type: 'expense', category: 'seed', amountTk: -5 });
    expect(badAmount.status).toBe(400);

    const mismatched = await request(app)
      .post(`/api/farms/${FARM_ID}/ledger`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({ type: 'income', category: 'fertilizer', amountTk: 1000 });
    expect(mismatched.status).toBe(400);

    const unknownCategory = await request(app)
      .post(`/api/farms/${FARM_ID}/ledger`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({ type: 'expense', category: 'tractor', amountTk: 1000 });
    expect(unknownCategory.status).toBe(400);
  });

  it('owner deletes own entry; missing entry is 404', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(owner as never);
    vi.spyOn(Farm, 'findById').mockResolvedValue(makeFarm() as never);
    const del = vi
      .spyOn(LedgerEntry, 'findOneAndDelete')
      .mockResolvedValue({ _id: ENTRY_ID } as never);

    const res = await request(app)
      .delete(`/api/farms/${FARM_ID}/ledger/${ENTRY_ID}`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);
    expect(res.status).toBe(200);
    expect(del).toHaveBeenCalledWith(
      expect.objectContaining({ _id: ENTRY_ID, farm: FARM_ID, createdBy: OWNER_ID }),
    );

    del.mockResolvedValue(null as never);
    const missing = await request(app)
      .delete(`/api/farms/${FARM_ID}/ledger/${ENTRY_ID}`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);
    expect(missing.status).toBe(404);
  });

  it('unknown farm is 404', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(owner as never);
    vi.spyOn(Farm, 'findById').mockResolvedValue(null as never);
    const res = await request(app)
      .get(`/api/farms/${FARM_ID}/ledger`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);
    expect(res.status).toBe(404);
  });
});
