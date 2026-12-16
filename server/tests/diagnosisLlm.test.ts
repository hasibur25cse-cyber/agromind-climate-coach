import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env.js';
import { diagnoseCropPhoto } from '../src/services/llm.js';

const knownPests = [
  { name: 'Blast', nameBn: 'ব্লাস্ট রোগ' },
  { name: 'Stem borer', nameBn: 'মাজরা পোকা' },
];

function geminiReply(payload: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(payload) }] } }],
    }),
  };
}

beforeEach(() => {
  env.LLM_PROVIDER = 'gemini';
  env.LLM_API_KEY = 'test-key';
});

afterEach(() => {
  vi.unstubAllGlobals();
  env.LLM_API_KEY = '';
});

describe('diagnoseCropPhoto (Gemini vision)', () => {
  it('sends the image inline and keeps a listed cause', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      geminiReply({
        possibleCauses: [
          {
            nameBn: 'ব্লাস্ট রোগ',
            nameEn: 'Blast',
            likelihood: 'high',
            signsBn: 'পাতায় দাগ।',
            signsEn: 'Leaf spots.',
          },
        ],
        actionsBn: ['আক্রান্ত পাতা সরিয়ে ফেলুন।'],
        actionsEn: ['Remove infected leaves.'],
        seeOfficer: false,
        unclear: false,
        unclearReasonBn: null,
        unclearReasonEn: null,
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { draft, failureReason } = await diagnoseCropPhoto({
      imageBase64: 'aGVsbG8=',
      mimeType: 'image/jpeg',
      cropKey: 'rice',
      knownPests,
    });

    expect(failureReason).toBeNull();
    expect(draft?.unclear).toBe(false);
    expect(draft?.possibleCauses[0].nameEn).toBe('Blast');

    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    const parts = body.contents[0].parts;
    expect(parts[1].inlineData).toEqual({ mimeType: 'image/jpeg', data: 'aGVsbG8=' });
    expect(parts[0].text).toContain('Blast');
    expect(parts[0].text).toContain('NEVER give pesticide');
  });

  it('keeps well-known causes outside verified list as estimate', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        geminiReply({
          possibleCauses: [
            {
              nameBn: 'অজানা রোগ',
              nameEn: 'Invented blight',
              likelihood: 'high',
              signsBn: 'দাগ।',
              signsEn: 'Spots.',
            },
          ],
          actionsBn: ['কিছু করুন।'],
          actionsEn: ['Do something.'],
          seeOfficer: false,
          unclear: false,
          unclearReasonBn: null,
          unclearReasonEn: null,
        }),
      ),
    );

    const { draft } = await diagnoseCropPhoto({
      imageBase64: 'aGVsbG8=',
      mimeType: 'image/png',
      cropKey: 'rice',
      knownPests,
    });

    expect(draft?.unclear).toBe(false);
    expect(draft?.possibleCauses.length).toBeGreaterThan(0);
    expect(draft?.seeOfficer).toBe(false);
  });

  it('returns a null draft on HTTP failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }),
    );

    const { draft, failureReason } = await diagnoseCropPhoto({
      imageBase64: 'aGVsbG8=',
      mimeType: 'image/png',
      knownPests,
    });

    expect(draft).toBeNull();
    expect(failureReason).toBe('http_500');
  });

  it('returns not_configured without an API key', async () => {
    env.LLM_API_KEY = '';
    const { draft, failureReason } = await diagnoseCropPhoto({
      imageBase64: 'aGVsbG8=',
      mimeType: 'image/png',
      knownPests,
    });

    expect(draft).toBeNull();
    expect(failureReason).toBe('not_configured');
  });
});

describe('vision token budget regression', () => {
  it('disables thinking and allows enough output tokens for Bangla JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue(geminiReply({possibleCauses:[{nameBn:'ব্লাস্ট',nameEn:'Blast',likelihood:'high',signsBn:'দাগ',signsEn:'spots'}],actionsBn:['করুন'],actionsEn:['act'],seeOfficer:false,unclear:false,unclearReasonBn:null,unclearReasonEn:null}));
    vi.stubGlobal('fetch', fetchMock);
    await diagnoseCropPhoto({imageBase64:'aGVsbG8=',mimeType:'image/jpeg',knownPests});
    const body=JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.generationConfig.maxOutputTokens).toBeGreaterThanOrEqual(4096);
    expect(body.generationConfig.thinkingConfig.thinkingBudget).toBe(0);
  });
  it('falls back to next model on MAX_TOKENS truncation', async () => {
    const truncated={ok:true,status:200,json:async()=>({candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:'{"possibleCauses":['}]}}]})};
    const fetchMock=vi.fn().mockResolvedValueOnce(truncated).mockResolvedValue(geminiReply({possibleCauses:[{nameBn:'ব্লাস্ট',nameEn:'Blast',likelihood:'high',signsBn:'দাগ',signsEn:'spots'}],actionsBn:['করুন'],actionsEn:['act'],seeOfficer:false,unclear:false,unclearReasonBn:null,unclearReasonEn:null}));
    vi.stubGlobal('fetch', fetchMock);
    const {draft,failureReason}=await diagnoseCropPhoto({imageBase64:'aGVsbG8=',mimeType:'image/jpeg',knownPests});
    expect(failureReason).toBeNull(); expect(draft?.possibleCauses[0].nameEn).toBe('Blast');
  });
});

describe('vision resilience (live failure hardening)', () => {
  const good = { possibleCauses: [{ nameBn: 'ব্লাস্ট', nameEn: 'Blast', likelihood: 'HIGH', signsBn: 'দাগ', signsEn: 'spots' }], actionsBn: 'আক্রান্ত পাতা সরান।', actionsEn: ['Remove leaves.'], seeOfficer: false, unclear: false, unclearReasonBn: null, unclearReasonEn: null };
  it('falls through quota 429 on first model to lite model', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ error: { status: 'RESOURCE_EXHAUSTED', message: 'quota' } }) })
      .mockResolvedValue(geminiReply(good));
    vi.stubGlobal('fetch', fetchMock);
    const { draft, failureReason } = await diagnoseCropPhoto({ imageBase64: 'aGVsbG8=', mimeType: 'image/heic', knownPests });
    expect(failureReason).toBeNull();
    expect(draft?.possibleCauses[0].likelihood).toBe('high');
    expect(draft?.actionsBn).toEqual(['আক্রান্ত পাতা সরান।']);
    expect(String(fetchMock.mock.calls[1][0])).toContain('flash-lite');
    // Speed regression: lite gets minimal config directly (it 400s on
    // the full config), so no failed roundtrip + retry is burned.
    const liteBody = JSON.parse(fetchMock.mock.calls[1][1].body as string);
    expect(liteBody.generationConfig.responseMimeType).toBeUndefined();
    expect(liteBody.generationConfig.thinkingConfig).toBeUndefined();
  });
  it('repairs trailing-comma JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(good).replace('}', ',}') }] } }] }) }));
    const { draft } = await diagnoseCropPhoto({ imageBase64: 'aGVsbG8=', mimeType: 'image/jpeg', knownPests });
    expect(draft?.unclear).toBe(false);
  });
});

import { ocrFertilizerLabel } from '../src/services/llm.js';
describe('fertilizer OCR vision resilience (shared caller)', () => {
  it('retries 503 on same model and repairs JSON', async () => {
    const payload = { matchedProductId: 'urea', extracted: { name: 'Urea', nameBn: 'ইউরিয়া', npk: '46-0-0', weight: '50 kg', manufacturer: null }, unclear: false, unclearReasonBn: null, unclearReasonEn: null };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: { status: 'UNAVAILABLE', message: 'overloaded' } }) })
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(payload).replace('}', ',}') }] } }] }) });
    vi.stubGlobal('fetch', fetchMock);
    const { draft, failureReason } = await ocrFertilizerLabel({ imageBase64: 'aGVsbG8=', mimeType: 'image/webp', knownFertilizers: [{ id: 'urea', name: 'Urea', nameBn: 'ইউরিয়া' }] });
    expect(failureReason).toBeNull();
    expect(draft?.matchedProductId).toBe('urea');
    expect(String(fetchMock.mock.calls[1][0])).toContain('gemini-3.8-flash');
  });
});

import { recordAiFailure, getAiDiagnostics } from '../src/services/llm.js';
describe('ai diagnostics', () => {
  it('records failure with key redacted', () => {
    recordAiFailure({ label:'Photo diagnosis', model:'gemini-3.8-flash', status:429, apiStatus:'RESOURCE_EXHAUSTED', message:'quota AIzaSyDUMMYKEY123456', failureReason:'http_429' });
    const d = getAiDiagnostics();
    expect(d.failures[0].status).toBe(429);
    expect(d.failures[0].message).not.toContain('AIza');
    expect(d.models.length).toBeGreaterThan(1);
  });
});
