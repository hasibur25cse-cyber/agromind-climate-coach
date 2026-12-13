import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { validateFertilizerOcrDraft } from '../src/services/llm.js';
import { FERTILIZER_PRODUCTS } from '../src/data/fertilizerRules.js';

const mockOcr = vi.hoisted(() => vi.fn());

vi.mock('../src/services/llm.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/llm.js')>();
  return { ...actual, ocrFertilizerLabel: mockOcr };
});

const userId = '65f1a2b3c4d5e6f7a8b9c0d9';
const user = { id: userId, _id: userId, role: 'farmer', email: 'farmer@agromind.local', district: 'Dhaka' };

function token(): string {
  return jwt.sign({ userId: user.id, role: user.role, email: user.email }, env.JWT_SECRET);
}

const PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(User, 'findById').mockResolvedValue(user as never);
  vi.spyOn(AuditLog, 'create').mockResolvedValue({} as never);
  mockOcr.mockReset();
});

describe('POST /api/assistant/ocr-fertilizer', () => {
  it('requires authentication', async () => {
    const res = await request(app)
      .post('/api/assistant/ocr-fertilizer')
      .send({ imageDataUrl: PNG_DATA_URL });
    expect(res.status).toBe(401);
    expect(mockOcr).not.toHaveBeenCalled();
  });

  it('rejects non-image and oversize uploads like diagnose', async () => {
    const bad = await request(app)
      .post('/api/assistant/ocr-fertilizer')
      .set('Authorization', `Bearer ${token()}`)
      .send({ imageDataUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAADs=' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_IMAGE');

    const oversize = Buffer.alloc(2 * 1024 * 1024 + 1, 7).toString('base64');
    const big = await request(app)
      .post('/api/assistant/ocr-fertilizer')
      .set('Authorization', `Bearer ${token()}`)
      .send({ imageDataUrl: `data:image/jpeg;base64,${oversize}` });
    expect(big.status).toBe(400);
    expect(big.body.error.code).toBe('IMAGE_TOO_LARGE');
    expect(mockOcr).not.toHaveBeenCalled();
  });

  it('returns the matched verified fertilizer with as-printed label text', async () => {
    mockOcr.mockResolvedValue({
      draft: {
        matchedProductId: 'urea',
        extracted: { name: 'Urea', nameBn: 'ইউরিয়া', npk: '46-0-0', weight: '50 kg', manufacturer: null },
        unclear: false,
        unclearReasonBn: null,
        unclearReasonEn: null,
      },
      failureReason: null,
    });

    const res = await request(app)
      .post('/api/assistant/ocr-fertilizer')
      .set('Authorization', `Bearer ${token()}`)
      .send({ imageDataUrl: PNG_DATA_URL, language: 'bn' });

    expect(res.status).toBe(200);
    expect(res.body.data.unclear).toBe(false);
    expect(res.body.data.product.id).toBe('urea');
    expect(res.body.data.product.nameBn).toBe('ইউরিয়া');
    expect(res.body.data.product.composition).toEqual({ N: 46 });
    expect(res.body.data.extracted.npk).toBe('46-0-0');
    expect(res.body.data.extracted.weight).toBe('50 kg');
    expect(res.body.data.constrainedToVerifiedList).toBe(true);
    expect(res.body.data.disclaimer.bn).toContain('ভুল পড়া');
    // The LLM was constrained to exactly the verified fertilizers
    // (16 products in fertilizerRules.ts: 15 selectable + ammonium nitrate).
    const call = mockOcr.mock.calls[0][0];
    expect(FERTILIZER_PRODUCTS).toHaveLength(16);
    expect(call.knownFertilizers).toHaveLength(16);
    expect(call.knownFertilizers.map((item: { id: string }) => item.id)).toEqual(
      FERTILIZER_PRODUCTS.map((product) => product.id),
    );
  });

  it('returns honest unclear (no invented product) for a non-matching label', async () => {
    mockOcr.mockResolvedValue({
      draft: {
        matchedProductId: null,
        extracted: { name: 'Some Brand Mix', nameBn: null, npk: null, weight: null, manufacturer: null },
        unclear: true,
        unclearReasonBn: 'নাম স্পষ্ট পড়া যায়নি।',
        unclearReasonEn: 'The name could not be read clearly.',
      },
      failureReason: null,
    });

    const res = await request(app)
      .post('/api/assistant/ocr-fertilizer')
      .set('Authorization', `Bearer ${token()}`)
      .send({ imageDataUrl: PNG_DATA_URL });

    expect(res.status).toBe(200);
    expect(res.body.data.unclear).toBe(true);
    expect(res.body.data.product).toBeNull();
    expect(res.body.data.extracted.name).toBe('Some Brand Mix');
  });

  it('is an honest 503 when the LLM is not configured', async () => {
    mockOcr.mockResolvedValue({ draft: null, failureReason: 'not_configured' });
    const res = await request(app)
      .post('/api/assistant/ocr-fertilizer')
      .set('Authorization', `Bearer ${token()}`)
      .send({ imageDataUrl: PNG_DATA_URL });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('OCR_NOT_CONFIGURED');
  });
});

describe('validateFertilizerOcrDraft (code-enforced constraint)', () => {
  const known = FERTILIZER_PRODUCTS.map((p) => ({ id: p.id, name: p.name, nameBn: p.nameBn }));

  it('drops an invented product id to unclear, keeping as-printed text', () => {
    const draft = validateFertilizerOcrDraft(
      {
        matchedProductId: 'super-grow-9000',
        extracted: { name: 'Super Grow', npk: '20-20-20' },
        unclear: false,
      },
      known,
    );
    expect(draft?.unclear).toBe(true);
    expect(draft?.matchedProductId).toBeNull();
    expect(draft?.extracted.name).toBe('Super Grow');
    expect(draft?.extracted.npk).toBe('20-20-20');
  });

  it('rejects a non-NPK string in the npk field', () => {
    const draft = validateFertilizerOcrDraft(
      { matchedProductId: 'dap', extracted: { name: 'DAP', npk: 'apply 50kg per bigha' }, unclear: false },
      known,
    );
    expect(draft?.matchedProductId).toBe('dap');
    expect(draft?.extracted.npk).toBeNull();
  });

  it('honours model unclear even with a valid id', () => {
    const draft = validateFertilizerOcrDraft(
      { matchedProductId: 'urea', extracted: {}, unclear: true, unclearReasonEn: 'Blurry.' },
      known,
    );
    expect(draft?.unclear).toBe(true);
    expect(draft?.matchedProductId).toBeNull();
  });
});
