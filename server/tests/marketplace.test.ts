import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { MarketplaceListing, MarketplaceRequest, requestKindForType } from '../src/models/Marketplace.js';
import { WEBHOOK_EVENT_TYPES, Webhook } from '../src/models/Webhook.js';
import { env } from '../src/config/env.js';
import { clearMemoryCache } from '../src/services/cache.js';
import { resetLiveEventBus, subscribeLiveEvents, type LiveEvent } from '../src/services/eventBus.js';
import { dispatchWebhookEvent } from '../src/services/webhooks.js';
import { marketplaceListingsTool } from '../src/mcp/tools.js';

const OWNER_ID = '65f1a2b3c4d5e6f7a8b9c0d1';
const BUYER_ID = '65f1a2b3c4d5e6f7a8b9c0d9';
const ADMIN_ID = '65f1a2b3c4d5e6f7a8b9c0e9';
const LISTING_ID = '65f1a2b3c4d5e6f7a8b9c0f1';
const REQUEST_ID = '65f1a2b3c4d5e6f7a8b9c0a1';

function makeUser(id: string, role: string) {
  return {
    id,
    role,
    name: `User ${id.slice(-2)}`,
    email: `${id}@agromind.local`,
    district: 'Bogura',
    officerApproved: role === 'officer' ? true : undefined,
    toJSON: () => ({ id, role }),
  };
}

const owner = makeUser(OWNER_ID, 'farmer');
const buyer = makeUser(BUYER_ID, 'farmer');
const admin = makeUser(ADMIN_ID, 'admin');

function tokenFor(user: { id: string; role: string; email: string }) {
  return jwt.sign({ userId: user.id, role: user.role, email: user.email }, env.JWT_SECRET);
}

function mockAuth(user: ReturnType<typeof makeUser>) {
  vi.spyOn(User, 'findById').mockResolvedValue(user as never);
}

function makeListing(overrides: Record<string, unknown> = {}) {
  const doc: Record<string, unknown> = {
    id: LISTING_ID,
    type: 'dealer',
    owner: { _id: OWNER_ID, name: 'Owner', role: 'farmer', district: 'Bogura' },
    title: 'Rahim Traders',
    district: 'Bogura',
    phone: '01712345678',
    products: [{ name: 'Urea 50kg', priceTk: 1350, unit: 'bag' }],
    status: 'approved',
    media: null,
    createdAt: new Date('2026-12-13T00:00:00.000Z'),
    ...overrides,
  };
  doc.populate = vi.fn().mockResolvedValue(doc);
  doc.save = vi.fn().mockResolvedValue(doc);
  doc.deleteOne = vi.fn().mockResolvedValue(doc);
  doc.toJSON = () => {
    const { populate, save, deleteOne, toJSON, ...rest } = doc;
    return { ...rest, owner: { id: OWNER_ID, name: 'Owner', role: 'farmer', district: 'Bogura' } };
  };
  return doc;
}

function mockListingFind(docs: unknown[]) {
  const populate = vi.fn().mockResolvedValue(docs);
  const limit = vi.fn().mockReturnValue({ populate });
  const sort = vi.fn().mockReturnValue({ limit });
  return vi.spyOn(MarketplaceListing, 'find').mockReturnValue({ sort } as never);
}

function mockListingFindById(doc: unknown) {
  const populate = vi.fn().mockResolvedValue(doc);
  return vi.spyOn(MarketplaceListing, 'findById').mockReturnValue({ populate } as never);
}

function makeRequestDoc(overrides: Record<string, unknown> = {}) {
  const doc: Record<string, unknown> = {
    id: REQUEST_ID,
    listing: { _id: LISTING_ID, title: 'Rahim Traders', type: 'dealer', district: 'Bogura' },
    toUser: OWNER_ID,
    fromUser: { _id: BUYER_ID, name: 'Buyer', district: 'Bogura' },
    kind: 'order',
    message: 'I want 2 bags of urea',
    status: 'new',
    createdAt: new Date('2026-12-13T00:00:00.000Z'),
    ...overrides,
  };
  doc.populate = vi.fn().mockResolvedValue(doc);
  doc.save = vi.fn().mockResolvedValue(doc);
  doc.toJSON = () => {
    const { populate, save, toJSON, ...rest } = doc;
    return rest;
  };
  return doc;
}

beforeEach(() => {
  vi.restoreAllMocks();
  clearMemoryCache();
  resetLiveEventBus();
});

afterEach(() => {
  delete process.env.WEBHOOKS_ENABLED;
});

describe('marketplace request kinds', () => {
  it('derives kind from listing type', () => {
    expect(requestKindForType('dealer')).toBe('order');
    expect(requestKindForType('sale')).toBe('interest');
    expect(requestKindForType('equipment')).toBe('booking');
  });
});

describe('marketplace listings', () => {
  it('requires authentication', async () => {
    const res = await request(app).get('/api/marketplace/listings');
    expect(res.status).toBe(401);
  });

  it('public list shows approved listings only (honest empty state data)', async () => {
    mockAuth(buyer);
    const find = mockListingFind([]);
    const res = await request(app)
      .get('/api/marketplace/listings?type=sale')
      .set('Authorization', `Bearer ${tokenFor(buyer)}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(find).toHaveBeenCalledWith({ type: 'sale', status: 'approved' });
  });

  it('mine=1 lists own listings in any status; all=1 is admin-only', async () => {
    mockAuth(owner);
    const find = mockListingFind([makeListing({ status: 'pending' })]);
    const mine = await request(app)
      .get('/api/marketplace/listings?mine=1')
      .set('Authorization', `Bearer ${tokenFor(owner)}`);
    expect(mine.status).toBe(200);
    expect(find).toHaveBeenCalledWith({ owner: OWNER_ID });

    const forbidden = await request(app)
      .get('/api/marketplace/listings?all=1')
      .set('Authorization', `Bearer ${tokenFor(owner)}`);
    expect(forbidden.status).toBe(403);

    mockAuth(admin);
    const all = await request(app)
      .get('/api/marketplace/listings?all=1')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(all.status).toBe(200);
    expect(find).toHaveBeenLastCalledWith({});
  });

  it('creates a dealer listing as pending (nothing auto-approved)', async () => {
    mockAuth(owner);
    const created = makeListing({ status: 'pending' });
    const create = vi.spyOn(MarketplaceListing, 'create').mockResolvedValue(created as never);
    const res = await request(app)
      .post('/api/marketplace/listings')
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({
        type: 'dealer',
        title: 'Rahim Traders',
        district: 'Bogura',
        phone: '01712345678',
        products: [{ name: 'Urea 50kg', priceTk: 1350, unit: 'bag' }],
      });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('pending');
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'dealer', owner: OWNER_ID, status: 'pending' }),
    );
  });

  it('accepts media: null (explicit no-photo) instead of 500ing (audit E)', async () => {
    mockAuth(owner);
    const created = makeListing({ status: 'pending' });
    vi.spyOn(MarketplaceListing, 'create').mockResolvedValue(created as never);
    const res = await request(app)
      .post('/api/marketplace/listings')
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({
        type: 'sale',
        title: 'Boro paddy for sale',
        district: 'Bogura',
        crop: 'Boro paddy',
        quantity: 40,
        media: null,
      });
    expect(res.status).toBe(201);
  });

  it('canonicalises a Bangla district name and filters by either spelling (issue 18)', async () => {
    mockAuth(owner);
    const created = makeListing({ status: 'pending' });
    const create = vi.spyOn(MarketplaceListing, 'create').mockResolvedValue(created as never);
    const res = await request(app)
      .post('/api/marketplace/listings')
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({
        type: 'sale',
        title: 'Boro paddy for sale',
        district: 'বগুড়া',
        crop: 'Boro paddy',
        quantity: 40,
      });
    expect(res.status).toBe(201);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ district: 'Bogura' }));

    const find = mockListingFind([]);
    const filtered = await request(app)
      .get(`/api/marketplace/listings?district=${encodeURIComponent('বগুড়া')}`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);
    expect(filtered.status).toBe(200);
    const filterArg = (find.mock.calls.at(-1) as unknown[] | undefined)?.[0] as { $or?: unknown[]; status?: string };
    expect(filterArg.status).toBe('approved');
    expect(JSON.stringify(filterArg.$or)).toContain('Bogura');
    expect(JSON.stringify(filterArg.$or)).toContain('বগুড়া');
  });

  it('validates type-specific minimums', async () => {
    mockAuth(owner);
    const noPhone = await request(app)
      .post('/api/marketplace/listings')
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({ type: 'dealer', title: 'Shop', district: 'Bogura', products: [{ name: 'Urea' }] });
    expect(noPhone.status).toBe(400);

    const noCrop = await request(app)
      .post('/api/marketplace/listings')
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({ type: 'sale', title: 'Paddy for sale', district: 'Bogura', quantity: 40 });
    expect(noCrop.status).toBe(400);

    const badPhoto = await request(app)
      .post('/api/marketplace/listings')
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({
        type: 'equipment',
        title: 'Power tiller',
        district: 'Bogura',
        media: { type: 'photo', dataUrl: 'not-an-image' },
      });
    expect(badPhoto.status).toBe(400);
  });

  it('owner edit sends the listing back to pending; non-owner cannot edit', async () => {
    const listing = makeListing({ status: 'approved' });
    mockListingFindById(listing);

    mockAuth(buyer);
    const forbidden = await request(app)
      .patch(`/api/marketplace/listings/${LISTING_ID}`)
      .set('Authorization', `Bearer ${tokenFor(buyer)}`)
      .send({ title: 'Hijacked shop' });
    expect(forbidden.status).toBe(403);

    mockAuth(owner);
    const res = await request(app)
      .patch(`/api/marketplace/listings/${LISTING_ID}`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({ title: 'Rahim Traders 2' });
    expect(res.status).toBe(200);
    expect(listing.title).toBe('Rahim Traders 2');
    expect(listing.status).toBe('pending');
    expect(listing.save).toHaveBeenCalled();
  });

  it('only owner or admin can delete', async () => {
    const listing = makeListing();
    mockListingFindById(listing);
    vi.spyOn(MarketplaceRequest, 'deleteMany').mockResolvedValue({} as never);

    mockAuth(buyer);
    const forbidden = await request(app)
      .delete(`/api/marketplace/listings/${LISTING_ID}`)
      .set('Authorization', `Bearer ${tokenFor(buyer)}`);
    expect(forbidden.status).toBe(403);

    mockAuth(admin);
    const res = await request(app)
      .delete(`/api/marketplace/listings/${LISTING_ID}`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(res.status).toBe(200);
    expect(listing.deleteOne).toHaveBeenCalled();
  });

  it('admin moderation approves/hides; farmers cannot moderate', async () => {
    const listing = makeListing({ status: 'pending' });
    mockListingFindById(listing);

    mockAuth(owner);
    const forbidden = await request(app)
      .patch(`/api/marketplace/listings/${LISTING_ID}/moderation`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({ status: 'approved' });
    expect(forbidden.status).toBe(403);

    mockAuth(admin);
    const res = await request(app)
      .patch(`/api/marketplace/listings/${LISTING_ID}/moderation`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ status: 'approved' });
    expect(res.status).toBe(200);
    expect(listing.status).toBe('approved');
  });

  it('caches the public list and invalidates it on moderation', async () => {
    mockAuth(buyer);
    const find = mockListingFind([makeListing()]);
    const first = await request(app)
      .get('/api/marketplace/listings?type=dealer')
      .set('Authorization', `Bearer ${tokenFor(buyer)}`);
    const second = await request(app)
      .get('/api/marketplace/listings?type=dealer')
      .set('Authorization', `Bearer ${tokenFor(buyer)}`);
    expect(first.status).toBe(200);
    expect(second.body.data).toHaveLength(1);
    expect(find).toHaveBeenCalledTimes(1); // second served from cache

    const listing = makeListing({ status: 'pending' });
    mockListingFindById(listing);
    mockAuth(admin);
    await request(app)
      .patch(`/api/marketplace/listings/${LISTING_ID}/moderation`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ status: 'approved' });

    mockAuth(buyer);
    await request(app)
      .get('/api/marketplace/listings?type=dealer')
      .set('Authorization', `Bearer ${tokenFor(buyer)}`);
    expect(find).toHaveBeenCalledTimes(2); // cache was invalidated
  });
});

describe('marketplace requests', () => {
  it('creates an order request and notifies only the owner over SSE', async () => {
    mockListingFindById(makeListing({ status: 'approved' }));
    const created = makeRequestDoc();
    const create = vi.spyOn(MarketplaceRequest, 'create').mockResolvedValue(created as never);

    const ownerEvents: LiveEvent[] = [];
    const otherEvents: LiveEvent[] = [];
    subscribeLiveEvents({ userId: OWNER_ID }, (e) => ownerEvents.push(e));
    subscribeLiveEvents({ userId: BUYER_ID }, (e) => otherEvents.push(e));

    mockAuth(buyer);
    const res = await request(app)
      .post(`/api/marketplace/listings/${LISTING_ID}/requests`)
      .set('Authorization', `Bearer ${tokenFor(buyer)}`)
      .send({ message: 'I want 2 bags of urea', contactPhone: '01812345678' });
    expect(res.status).toBe(201);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'order', toUser: OWNER_ID, fromUser: BUYER_ID, status: 'new' }),
    );
    expect(ownerEvents).toHaveLength(1);
    expect(ownerEvents[0].type).toBe('marketplace.request.created');
    expect(ownerEvents[0].payload.kind).toBe('order');
    expect(otherEvents).toHaveLength(0);
  });

  it('rejects requests to own or unapproved listings', async () => {
    mockListingFindById(makeListing({ status: 'approved' }));
    mockAuth(owner);
    const own = await request(app)
      .post(`/api/marketplace/listings/${LISTING_ID}/requests`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({ message: 'hello' });
    expect(own.status).toBe(400);

    mockListingFindById(makeListing({ status: 'pending' }));
    mockAuth(buyer);
    const pending = await request(app)
      .post(`/api/marketplace/listings/${LISTING_ID}/requests`)
      .set('Authorization', `Bearer ${tokenFor(buyer)}`)
      .send({ message: 'hello' });
    expect(pending.status).toBe(409);
  });

  it('inbox lists received requests; only the recipient can mark done', async () => {
    const doc = makeRequestDoc();
    const populate = vi.fn().mockResolvedValue([doc]);
    const limit = vi.fn().mockReturnValue({ populate });
    const sort = vi.fn().mockReturnValue({ limit });
    const find = vi.spyOn(MarketplaceRequest, 'find').mockReturnValue({ sort } as never);

    mockAuth(owner);
    const inbox = await request(app)
      .get('/api/marketplace/requests?box=inbox')
      .set('Authorization', `Bearer ${tokenFor(owner)}`);
    expect(inbox.status).toBe(200);
    expect(find).toHaveBeenCalledWith({ toUser: OWNER_ID });

    vi.spyOn(MarketplaceRequest, 'findById').mockResolvedValue(doc as never);
    mockAuth(buyer);
    const forbidden = await request(app)
      .patch(`/api/marketplace/requests/${REQUEST_ID}`)
      .set('Authorization', `Bearer ${tokenFor(buyer)}`)
      .send({ status: 'done' });
    expect(forbidden.status).toBe(403);

    mockAuth(owner);
    const res = await request(app)
      .patch(`/api/marketplace/requests/${REQUEST_ID}`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({ status: 'done' });
    expect(res.status).toBe(200);
    expect(doc.status).toBe('done');
  });

  it('webhook event type is registered and dispatch honours the env gate', async () => {
    expect(WEBHOOK_EVENT_TYPES).toContain('marketplace.request.created');
    const off = await dispatchWebhookEvent('marketplace.request.created', { district: 'Bogura' });
    expect(off.enabled).toBe(false);

    process.env.WEBHOOKS_ENABLED = 'true';
    const select = vi.fn().mockResolvedValue([]);
    vi.spyOn(Webhook, 'find').mockReturnValue({ select } as never);
    const on = await dispatchWebhookEvent('marketplace.request.created', { district: 'Bogura' });
    expect(on.enabled).toBe(true);
    expect(on.attempted).toBe(0);
  });
});

describe('marketplace MCP tool', () => {
  it('is honest when no database is connected (stdio)', async () => {
    const result = await marketplaceListingsTool({});
    expect(result.available).toBe(false);
    expect(result.listings).toEqual([]);
    expect(result.limits).toContain('USER-ENTERED');
  });

  it('returns approved listings without phone numbers when connected', async () => {
    vi.spyOn(mongoose.connection, 'readyState', 'get').mockReturnValue(1 as never);
    const lean = vi.fn().mockResolvedValue([
      {
        _id: LISTING_ID,
        type: 'sale',
        title: 'Boro paddy for sale',
        district: 'Bogura',
        crop: 'Boro paddy',
        quantity: 40,
        quantityUnit: 'maund',
        products: [],
        createdAt: new Date('2026-12-13T00:00:00.000Z'),
      },
    ]);
    const select = vi.fn().mockReturnValue({ lean });
    const limit = vi.fn().mockReturnValue({ select });
    const sort = vi.fn().mockReturnValue({ limit });
    const find = vi.spyOn(MarketplaceListing, 'find').mockReturnValue({ sort } as never);

    const result = await marketplaceListingsTool({ type: 'sale', district: 'Bogura' });
    expect(find).toHaveBeenCalledWith({ status: 'approved', type: 'sale', district: 'Bogura' });
    expect(select).toHaveBeenCalledWith('-phone -owner -media');
    expect(result.available).toBe(true);
    expect(result.listings).toHaveLength(1);
    expect(JSON.stringify(result)).not.toContain('01712345678');
  });
});
