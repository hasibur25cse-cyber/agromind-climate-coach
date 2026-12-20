import { describe, expect, it } from 'vitest';
import {
  capChatHistory,
  chatHistoryKey,
  clearChatHistory,
  loadChatHistory,
  saveChatHistory,
  CHAT_HISTORY_MAX_MESSAGES,
} from '@/lib/chatHistory';
import { buildShareText, copyShareText, whatsappShareUrl } from '@/lib/share';
import { freshnessAge, isStale } from '@/lib/freshness';
import { detectFollowUpTopic, followUpChipKeys } from '@/lib/followUps';
import {
  addDiagnosisHistory,
  clearDiagnosisHistory,
  loadDiagnosisHistory,
  DIAGNOSIS_HISTORY_MAX,
} from '@/lib/diagnosisHistory';
import { buildClientErrorPayload } from '@/lib/clientErrorReporter';
import { applyServerFieldErrors } from '@/lib/errors';
import { ApiError } from '@/lib/api';

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    map,
  };
}

describe('assistant chat history (per-user localStorage)', () => {
  it('round-trips per user and never leaks across users', () => {
    const storage = fakeStorage();
    saveChatHistory('user-a', [{ role: 'user', text: 'ধান সার?' }], storage);
    expect(loadChatHistory('user-a', storage)).toEqual([{ role: 'user', text: 'ধান সার?' }]);
    expect(loadChatHistory('user-b', storage)).toEqual([]);
    expect(storage.map.has(chatHistoryKey('user-a'))).toBe(true);
    clearChatHistory('user-a', storage);
    expect(loadChatHistory('user-a', storage)).toEqual([]);
  });

  it('caps message count and drops oldest first', () => {
    const many = Array.from({ length: CHAT_HISTORY_MAX_MESSAGES + 10 }, (_, i) => ({
      role: 'user' as const,
      text: `m${i}`,
    }));
    const capped = capChatHistory(many);
    expect(capped).toHaveLength(CHAT_HISTORY_MAX_MESSAGES);
    expect(capped[0].text).toBe('m10');
  });

  it('survives corrupt storage', () => {
    const storage = fakeStorage();
    storage.setItem(chatHistoryKey('u'), '{broken');
    expect(loadChatHistory('u', storage)).toEqual([]);
  });
});

describe('whatsapp share', () => {
  it('builds a wa.me URL with encoded text', () => {
    const url = whatsappShareUrl('ধান ৳৫০\nউৎস: DAM');
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(url.split('text=')[1])).toBe('ধান ৳৫০\nউৎস: DAM');
  });

  it('keeps title and source line with the body', () => {
    expect(buildShareText('বাজারদর', 'ধান ৳৫০', '— এগ্রোমাইন্ড')).toBe(
      'বাজারদর\n\nধান ৳৫০\n\n— এগ্রোমাইন্ড',
    );
  });

  it('copy fallback reports success/failure honestly', async () => {
    await expect(copyShareText('x', { writeText: async () => undefined })).resolves.toBe(true);
    await expect(
      copyShareText('x', {
        writeText: async () => {
          throw new Error('denied');
        },
      }),
    ).resolves.toBe(false);
    await expect(copyShareText('x', undefined)).resolves.toBe(false);
  });
});

describe('freshness', () => {
  const now = new Date('2026-12-21T12:00:00Z');
  it('labels ages', () => {
    expect(freshnessAge('2026-12-21T11:59:30Z', now)).toEqual({ unit: 'justNow' });
    expect(freshnessAge('2026-12-21T11:30:00Z', now)).toEqual({ unit: 'minutes', count: 30 });
    expect(freshnessAge('2026-12-21T09:00:00Z', now)).toEqual({ unit: 'hours', count: 3 });
    expect(freshnessAge('2026-12-19T12:00:00Z', now)).toEqual({ unit: 'days', count: 2 });
    expect(freshnessAge('not-a-date', now)).toBeNull();
  });
  it('flags stale data after the threshold', () => {
    expect(isStale('2026-12-21T11:00:00Z', now)).toBe(false);
    expect(isStale('2026-12-21T05:00:00Z', now)).toBe(true);
  });
});

describe('follow-up chips (static, topic based)', () => {
  it('detects topics in Bangla, English and Roman Bangla', () => {
    expect(detectFollowUpTopic('ইউরিয়া সার কত দেবো?')).toBe('fertilizer');
    expect(detectFollowUpTopic('pata dag rog')).toBe('disease');
    expect(detectFollowUpTopic('will it rain tomorrow?')).toBe('weather');
    expect(detectFollowUpTopic('ধানের দাম কত?')).toBe('market');
    expect(detectFollowUpTopic('hello')).toBe('general');
    expect(followUpChipKeys('সার')).toEqual(['fertilizerTiming', 'fertilizerRain']);
  });
});

describe('diagnosis history (no photo stored)', () => {
  it('stores date+crop+result only, newest first, capped', () => {
    const storage = fakeStorage();
    for (let i = 0; i < DIAGNOSIS_HISTORY_MAX + 5; i += 1) {
      addDiagnosisHistory(
        'u1',
        { at: `2026-12-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z`, crop: 'rice', resultBn: 'ব্লাস্ট', resultEn: 'Blast', unclear: false },
        storage,
      );
    }
    const list = loadDiagnosisHistory('u1', storage);
    expect(list).toHaveLength(DIAGNOSIS_HISTORY_MAX);
    expect(JSON.stringify(list)).not.toContain('data:image');
    expect(loadDiagnosisHistory('u2', storage)).toEqual([]);
    clearDiagnosisHistory('u1', storage);
    expect(loadDiagnosisHistory('u1', storage)).toEqual([]);
  });
});

describe('client error payload', () => {
  it('caps sizes and strips query strings', () => {
    const payload = buildClientErrorPayload(
      'error',
      'x'.repeat(900),
      'y'.repeat(9000),
      'https://example.com/app?token=secret#frag',
    );
    expect(payload?.message).toHaveLength(500);
    expect(payload?.stack).toHaveLength(4000);
    expect(payload?.url).toBe('https://example.com/app');
    expect(buildClientErrorPayload('error', '  ', undefined, '/app')).toBeNull();
  });
});

describe('server field-level validation mapping', () => {
  it('maps details onto known fields, translates nested paths, ignores unknown', () => {
    const applied: Record<string, string> = {};
    const error = new ApiError('Invalid', 400, 'VALIDATION_ERROR', [
      { field: 'email', message: 'bad email' },
      { field: 'crop.name', message: 'crop required' },
      { field: 'location.coordinates', message: 'bad coords' },
    ]);
    const ok = applyServerFieldErrors(
      error,
      (field, message) => { applied[field] = message; },
      ['email', 'cropName'],
      { 'crop.name': 'cropName' },
    );
    expect(ok).toBe(true);
    expect(applied).toEqual({ email: 'bad email', cropName: 'crop required' });
  });

  it('pins EMAIL_EXISTS to the email field', () => {
    const applied: Record<string, string> = {};
    const ok = applyServerFieldErrors(
      new ApiError('exists', 409, 'EMAIL_EXISTS'),
      (field, message) => { applied[field] = message; },
      ['email'],
    );
    expect(ok).toBe(true);
    expect(applied.email).toBe('exists');
  });
});
