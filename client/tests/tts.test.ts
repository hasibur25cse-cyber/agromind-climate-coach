import { describe, expect, it } from 'vitest';
import { pickVoice, splitSpeechChunks } from '@/lib/tts';

/**
 * Fix track B (2026-12-13): advice read-aloud was dead on devices with
 * no installed Bangla voice. pickVoice must return null (browser
 * default, still speak) instead of blocking, and long advice must be
 * chunked so Chrome does not silently stop mid-utterance.
 */

function voice(lang: string): SpeechSynthesisVoice {
  return { lang, name: lang, default: false, localService: true, voiceURI: lang };
}

describe('pickVoice', () => {
  it('prefers bn-BD, then any Bangla voice', () => {
    expect(pickVoice([voice('en-US'), voice('bn-IN'), voice('bn-BD')], 'bn')?.lang).toBe('bn-BD');
    expect(pickVoice([voice('en-US'), voice('bn-IN')], 'bn')?.lang).toBe('bn-IN');
  });

  it('returns null (default voice) when no Bangla voice exists — never blocks', () => {
    expect(pickVoice([voice('en-US')], 'bn')).toBeNull();
    expect(pickVoice([], 'bn')).toBeNull();
  });
});

describe('splitSpeechChunks', () => {
  it('splits Bangla advice into sentence chunks', () => {
    const chunks = splitSpeechChunks('ক্ষেতে পানি ধরে রাখুন। সার প্রয়োগ করুন। পাতা লক্ষ্য করুন।');
    expect(chunks).toHaveLength(3);
  });

  it('caps chunk length for very long text', () => {
    const long = `শব্দ `.repeat(200).trim();
    const chunks = splitSpeechChunks(long, 100);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(100);
  });

  it('empty text yields no chunks', () => {
    expect(splitSpeechChunks('   ')).toEqual([]);
  });
});
