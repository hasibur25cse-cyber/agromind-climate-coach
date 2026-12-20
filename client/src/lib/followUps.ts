/**
 * Follow-up suggestion chips for the AI assistant.
 *
 * These are static, human-written starter questions grouped by topic —
 * NOT AI-generated suggestions, and they are never presented as such.
 * Tapping a chip simply asks that question through the normal advisor
 * pipeline. Topic is detected from the farmer's last question with
 * plain keyword matching (Bangla + English + common Roman Bangla).
 */

export type FollowUpTopic = 'fertilizer' | 'disease' | 'weather' | 'market' | 'general';

const TOPIC_KEYWORDS: Array<{ topic: Exclude<FollowUpTopic, 'general'>; words: string[] }> = [
  {
    topic: 'fertilizer',
    words: ['সার', 'ইউরিয়া', 'টিএসপি', 'এমওপি', 'fertilizer', 'fertiliser', 'urea', 'tsp', 'mop', 'shar', 'saar'],
  },
  {
    topic: 'disease',
    words: ['রোগ', 'পোকা', 'পাতা', 'দাগ', 'পচা', 'disease', 'pest', 'leaf', 'rog', 'poka'],
  },
  {
    topic: 'weather',
    words: ['বৃষ্টি', 'আবহাওয়া', 'ঝড়', 'খরা', 'সেচ', 'rain', 'weather', 'storm', 'drought', 'irrigation', 'brishti', 'sech'],
  },
  {
    topic: 'market',
    words: ['দাম', 'বাজার', 'বিক্রি', 'price', 'market', 'sell', 'dam', 'bazar', 'bikri'],
  },
];

export function detectFollowUpTopic(question: string): FollowUpTopic {
  const text = question.toLowerCase();
  for (const { topic, words } of TOPIC_KEYWORDS) {
    if (words.some((word) => text.includes(word))) return topic;
  }
  return 'general';
}

/** i18n keys (assistant.chips.*) shown for each topic, in order. */
export const FOLLOW_UP_CHIP_KEYS: Record<FollowUpTopic, string[]> = {
  fertilizer: ['fertilizerTiming', 'fertilizerRain'],
  disease: ['diseaseNext', 'diseaseOfficer'],
  weather: ['weatherRain', 'weatherIrrigation'],
  market: ['marketSell', 'generalCrop'],
  general: ['generalCrop', 'generalOfficer'],
};

export function followUpChipKeys(question: string): string[] {
  return FOLLOW_UP_CHIP_KEYS[detectFollowUpTopic(question)];
}
