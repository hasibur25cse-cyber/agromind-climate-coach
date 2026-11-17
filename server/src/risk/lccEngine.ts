import type { ILccReadingInput, ILccReadingResult } from '@agromind/shared';

export const LCC_CRITICAL_RANGE = { min: 3, max: 4 } as const;

export const LCC_SOURCE = {
  name: 'Bangladesh Rice Research Institute (BRRI) Knowledge Bank',
  url: 'https://knowledgebank-brri.org/how-to-use-lcc.php',
  retrievedAt: '2026-11-15T00:00:00.000Z',
} as const;

const DISCLAIMER_EN =
  'This is an interpretation aid, not a fertilizer dose recommendation. Read the leaf against a printed LCC card in shade, and confirm any nitrogen decision with your local agriculture officer.';
const DISCLAIMER_BN =
  'এটি একটি ব্যাখ্যা সহায়ক, সারের মাত্রা সুপারিশ নয়। ছায়ায় মুদ্রিত LCC কার্ডের সাথে পাতা মিলিয়ে পড়ুন এবং নাইট্রোজেন নেওয়ার সিদ্ধান্ত স্থানীয় কৃষি কর্মকর্তার সাথে নিশ্চিত করুন।';

export function evaluateLccReading(input: ILccReadingInput): ILccReadingResult {
  const common = {
    averageReading: input.averageReading,
    criticalRange: { ...LCC_CRITICAL_RANGE },
    sourceName: LCC_SOURCE.name,
    sourceUrl: LCC_SOURCE.url,
    retrievedAt: LCC_SOURCE.retrievedAt,
    disclaimerEn: DISCLAIMER_EN,
    disclaimerBn: DISCLAIMER_BN,
    notDoseRecommendation: true as const,
  };

  if (input.establishment === 'direct_seeded') {
    return {
      ...common,
      status: 'not_applicable',
      titleEn: 'Local calibration is required for direct-seeded rice',
      titleBn: 'সরাসরি বপন করা ধানের জন্য স্থানীয় ক্যালিব্রেশন প্রয়োজন',
      guidanceEn:
        'The verified BRRI critical-range statement on this page is for most transplanted rice. This tool does not apply it to direct-seeded rice. Ask your local agriculture officer for the locally calibrated LCC threshold before making a nitrogen decision.',
      guidanceBn:
        'এই পাতায় যাচাইকৃত BRRI ক্রিটিক্যাল রেঞ্জের বিবৃতিটি বেশিরভাগ রোপণকৃত ধানের জন্য। এই টুল এটি সরাসরি বপন করা ধানে প্রয়োগ করে না। নাইট্রোজেনের সিদ্ধান্ত নেওয়ার আগে স্থানীয় কৃষি কর্মকর্তার কাছ থেকে স্থানীয়ভাবে ক্যালিব্রেট করা LCC থ্রেশহোল্ড নিন।',
    };
  }

  if (input.averageReading < LCC_CRITICAL_RANGE.min) {
    return {
      ...common,
      status: 'below_critical',
      titleEn: 'Reading is below the BRRI critical range',
      titleBn: 'পাঠ BRRI ক্রিটিক্যাল রেঞ্জের নিচে',
      guidanceEn:
        'A reading below 3 is in the deficiency zone shown by BRRI. Nitrogen may be needed, but this tool does not provide a dose. Re-check the physical card and follow local extension advice for the amount and timing.',
      guidanceBn:
        '৩-এর নিচের পাঠ BRRI-এর দেখানো ঘাটতির অঞ্চলে পড়ে। নাইট্রোজেন প্রয়োজন হতে পারে, তবে এই টুল কোনো মাত্রা দেয় না। মুদ্রিত কার্ডে আবার যাচাই করুন এবং কতটুকু ও কখন দেবেন তা স্থানীয় কৃষি সম্প্রসারণ পরামর্শ অনুযায়ী ঠিক করুন।',
    };
  }

  if (input.averageReading <= LCC_CRITICAL_RANGE.max) {
    return {
      ...common,
      status: 'within_critical',
      titleEn: 'Reading is inside the BRRI critical range',
      titleBn: 'পাঠ BRRI ক্রিটিক্যাল রেঞ্জের ভিতরে',
      guidanceEn:
        'BRRI identifies readings between panels 3 and 4 as the critical range for most transplanted rice. Re-check in 7–10 days and use the printed card and local extension advice; no dose is provided here.',
      guidanceBn:
        'BRRI অনুযায়ী বেশিরভাগ রোপণকৃত ধানে প্যানেল ৩ ও ৪-এর মধ্যবর্তী পাঠই ক্রিটিক্যাল রেঞ্জ। ৭–১০ দিন পরে আবার যাচাই করুন এবং মুদ্রিত কার্ড ও স্থানীয় কৃষি সম্প্রসারণ পরামর্শ ব্যবহার করুন; এখানে কোনো মাত্রা দেওয়া হয় না।',
    };
  }

  return {
    ...common,
    status: 'above_critical',
    titleEn: 'Reading is above the BRRI critical range',
    titleBn: 'পাঠ BRRI ক্রিটিক্যাল রেঞ্জের উপরে',
    guidanceEn:
      'A reading darker than panel 4 is above the BRRI critical range. The BRRI page describes this as a surplus of fertilizer nitrogen; a nitrogen top-dress is not indicated by this reading. Avoid excess nitrogen and confirm with local advice.',
    guidanceBn:
      'প্যানেল ৪-এর চেয়ে গাঢ় পাঠ BRRI ক্রিটিক্যাল রেঞ্জের উপরে। BRRI পাতা এটিকে সারের নাইট্রোজেনের আধিক্য হিসেবে বর্ণনা করে; এই পাঠ অনুযায়ী নাইট্রোজেনের টপ-ড্রেস নির্দেশিত নয়। অতিরিক্ত নাইট্রোজেন এড়িয়ে স্থানীয় পরামর্শে নিশ্চিত করুন।',
  };
}
