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
