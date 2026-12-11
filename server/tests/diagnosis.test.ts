import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';

const mockDiagnose = vi.hoisted(() => vi.fn());

vi.mock('../src/services/llm.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/llm.js')>();
  return { ...actual, diagnoseCropPhoto: mockDiagnose };
});

const userId = '65f1a2b3c4d5e6f7a8b9c0d9';
const user = {
  id: userId,
  _id: userId,
  role: 'farmer',
  email: 'farmer@agromind.local',
  district: 'Dhaka',
};

function token(): string {
  return jwt.sign({ userId: user.id, role: user.role, email: user.email }, env.JWT_SECRET);
}

// 1x1 transparent PNG.
const PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

const successDraft = {
  possibleCauses: [
    {
      nameBn: 'ব্লাস্ট রোগ',
      nameEn: 'Blast',
      likelihood: 'high',
      signsBn: 'পাতায় চোখের মতো লম্বা দাগ দেখা যাচ্ছে।',
      signsEn: 'Spindle-shaped spots are visible on the leaves.',
    },
  ],
  actionsBn: ['আক্রান্ত পাতা তুলে মাঠের বাইরে পুড়িয়ে ফেলুন।'],
  actionsEn: ['Remove infected leaves and destroy them away from the field.'],
  seeOfficer: true,
  unclear: false,
  unclearReasonBn: null,
  unclearReasonEn: null,
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(User, 'findById').mockResolvedValue(user as never);
  vi.spyOn(AuditLog, 'create').mockResolvedValue({} as never);
  mockDiagnose.mockReset();
});

describe('POST /api/assistant/diagnose', () => {
  it('requires authentication', async () => {
    const res = await request(app)
      .post('/api/assistant/diagnose')
      .send({ imageDataUrl: PNG_DATA_URL });

    expect(res.status).toBe(401);
    expect(mockDiagnose).not.toHaveBeenCalled();
  });

  it('rejects a non-image data URL', async () => {
    const res = await request(app)
      .post('/api/assistant/diagnose')
      .set('Authorization', `Bearer ${token()}`)
      .send({ imageDataUrl: 'data:text/plain;base64,aGVsbG8=' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_IMAGE');
    expect(mockDiagnose).not.toHaveBeenCalled();
  });

  it('rejects a GIF (only jpeg/png/webp are accepted)', async () => {
    const res = await request(app)
      .post('/api/assistant/diagnose')
      .set('Authorization', `Bearer ${token()}`)
      .send({ imageDataUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAADs=' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_IMAGE');
  });

  it('rejects a photo over the 2 MB decoded cap', async () => {
    const oversize = Buffer.alloc(2 * 1024 * 1024 + 1, 7).toString('base64');
    const res = await request(app)
      .post('/api/assistant/diagnose')
      .set('Authorization', `Bearer ${token()}`)
      .send({ imageDataUrl: `data:image/jpeg;base64,${oversize}` });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('IMAGE_TOO_LARGE');
    expect(mockDiagnose).not.toHaveBeenCalled();
  });

  it('returns ranked causes with disclaimer, constrained to the verified list', async () => {
    mockDiagnose.mockResolvedValue({ draft: successDraft, failureReason: null });

    const res = await request(app)
      .post('/api/assistant/diagnose')
      .set('Authorization', `Bearer ${token()}`)
      .send({ imageDataUrl: PNG_DATA_URL, cropKey: 'rice', language: 'bn' });

    expect(res.status).toBe(200);
    expect(res.body.data.unclear).toBe(false);
    expect(res.body.data.possibleCauses).toHaveLength(1);
    expect(res.body.data.possibleCauses[0].nameEn).toBe('Blast');
    expect(res.body.data.possibleCauses[0].likelihood).toBe('high');
    expect(res.body.data.actionsBn.length).toBeGreaterThan(0);
    expect(res.body.data.seeOfficer).toBe(true);
    expect(res.body.data.cropKey).toBe('rice');
    expect(res.body.data.constrainedToVerifiedList).toBe(true);
    expect(res.body.data.disclaimer.bn).toContain('আনুমানিক');
    expect(res.body.data.disclaimer.en).toContain('estimate');

    // The vision call received the verified rice pest/disease names.
    const call = mockDiagnose.mock.calls[0][0];
    expect(call.mimeType).toBe('image/png');
    expect(call.knownPests.map((pest: { name: string }) => pest.name)).toContain('Blast');

    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'photo_diagnosis', entity: 'assistant' }),
    );
  });

  it('resolves a Bangla crop name to the verified list', async () => {
    mockDiagnose.mockResolvedValue({ draft: successDraft, failureReason: null });

    const res = await request(app)
      .post('/api/assistant/diagnose')
      .set('Authorization', `Bearer ${token()}`)
      .send({ imageDataUrl: PNG_DATA_URL, cropKey: 'ধান' });

    expect(res.status).toBe(200);
    expect(res.body.data.cropKey).toBe('rice');
    expect(res.body.data.constrainedToVerifiedList).toBe(true);
  });

  it('passes through an honest unclear result with no causes', async () => {
    mockDiagnose.mockResolvedValue({
      draft: {
        possibleCauses: [],
        actionsBn: [],
        actionsEn: [],
        seeOfficer: true,
        unclear: true,
        unclearReasonBn: 'ছবিটি ঝাপসা, পাতার দাগ বোঝা যাচ্ছে না।',
        unclearReasonEn: 'The photo is blurry; leaf spots cannot be seen.',
      },
      failureReason: null,
    });

    const res = await request(app)
      .post('/api/assistant/diagnose')
      .set('Authorization', `Bearer ${token()}`)
      .send({ imageDataUrl: PNG_DATA_URL });

    expect(res.status).toBe(200);
    expect(res.body.data.unclear).toBe(true);
    expect(res.body.data.possibleCauses).toEqual([]);
    expect(res.body.data.unclearReasonBn).toContain('ঝাপসা');
    expect(res.body.data.disclaimer.bn).toContain('আনুমানিক');
  });

  it('returns an honest 502 when the LLM fails — no fabricated diagnosis', async () => {
    mockDiagnose.mockResolvedValue({ draft: null, failureReason: 'http_500' });

    const res = await request(app)
      .post('/api/assistant/diagnose')
      .set('Authorization', `Bearer ${token()}`)
      .send({ imageDataUrl: PNG_DATA_URL, cropKey: 'rice' });

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('DIAGNOSIS_UNAVAILABLE');
    expect(res.body.data).toBeUndefined();
  });
});
