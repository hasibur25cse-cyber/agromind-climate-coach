import type {
  FertilizerDoseSeason,
  IFertilizerDoseWarning,
  FertilizerNutrientSymbol,
  IFertilizerDoseStage,
  IFertilizerNutrientRange,
  FertilizerSoilLevel,
  IFertilizerDoseTable,
} from '@agromind/shared';

export const FERTILIZER_DOSE_RULE_VERSION = '1.0.0';
export const FERTILIZER_DOSE_SOURCE_ID = 'barc-frg-2024';

export const FERTILIZER_DOSE_DISCLAIMER = {
  en: 'These are official FRG 2024 nutrient ranges for the stated yield goal and soil-test level. Product equivalents are arithmetic conversions using FRG Appendix-2 nutrient percentages; they are not a field-specific recommendation. Confirm with your local agriculture officer and the product label.',
  bn: 'এগুলো উল্লিখিত ফলন লক্ষ্য ও মাটি পরীক্ষার স্তরের জন্য বিএআরসি এফআরজি ২০২৪-এর সরকারি পুষ্টি উপাদানের পরিসর। পণ্যের পরিমাণ এফআরজি পরিশিষ্ট-২-এর পুষ্টি শতাংশ দিয়ে শুধু গাণিতিক রূপান্তর; এটি আপনার জমির জন্য নির্দিষ্ট সুপারিশ নয়। স্থানীয় কৃষি কর্মকর্তা ও পণ্যের লেবেলের সাথে যাচাই করুন।',
};

function range(min: number, max: number): IFertilizerNutrientRange {
  return { min, max };
}

function row(
  soilLevel: FertilizerSoilLevel,
  nutrients: Partial<Record<FertilizerNutrientSymbol, IFertilizerNutrientRange>>,
) {
  return { soilLevel, nutrients };
}

const RICE_STAGES: IFertilizerDoseStage[] = [
  {
    stageEn: 'Basal',
    stageBn: 'বেসাল',
    timingEn: 'Apply all P, K, S and Zn during final land preparation.',
    timingBn: 'চূড়ান্ত জমি প্রস্তুতির সময় সম্পূর্ণ P, K, S ও Zn প্রয়োগ করুন।',
    nutrients: ['P', 'K', 'S', 'Zn'],
  },
  {
    stageEn: 'Nitrogen split 1',
    stageBn: 'নাইট্রোজেন কিস্তি ১',
    timingEn: 'Apply the first N split at seedling establishment / early tillering.',
    timingBn: 'চারা প্রতিষ্ঠা / প্রাথমিক কুশি পর্যায়ে নাইট্রোজেনের প্রথম কিস্তি প্রয়োগ করুন।',
    nutrients: ['N'],
  },
  {
    stageEn: 'Nitrogen split 2',
    stageBn: 'নাইট্রোজেন কিস্তি ২',
    timingEn: 'Apply the second N split at active tillering.',
    timingBn: 'সক্রিয় কুশি পর্যায়ে নাইট্রোজেনের দ্বিতীয় কিস্তি প্রয়োগ করুন।',
    nutrients: ['N'],
  },
  {
    stageEn: 'Nitrogen split 3',
    stageBn: 'নাইট্রোজেন কিস্তি ৩',
    timingEn: 'Apply the third N split 5–7 days before panicle initiation.',
    timingBn: 'থোর আসার ৫–৭ দিন আগে নাইট্রোজেনের তৃতীয় কিস্তি প্রয়োগ করুন।',
    nutrients: ['N'],
  },
  {
    stageEn: 'Light-textured soil',
    stageBn: 'হালকা মাটি',
    timingEn: 'On light-textured soils, split K: half basal and half with the last N top-dress.',
    timingBn: 'হালকা মাটিতে K ভাগ করুন: অর্ধেক বেসাল এবং অর্ধেক শেষ নাইট্রোজেন টপ-ড্রেসের সাথে।',
    nutrients: ['K'],
  },
];

const RICE_DIRECT_SEEDED_STAGES: IFertilizerDoseStage[] = [
  {
    stageEn: 'Basal',
    stageBn: 'বেসাল',
    timingEn: 'Apply all P, K, S and Zn during final land preparation.',
    timingBn: 'চূড়ান্ত জমি প্রস্তুতির সময় সম্পূর্ণ P, K, S ও Zn প্রয়োগ করুন।',
    nutrients: ['P', 'K', 'S', 'Zn'],
  },
  {
    stageEn: 'Nitrogen split 1',
    stageBn: 'নাইট্রোজেন কিস্তি ১',
    timingEn: 'For direct-seeded rice, apply the first N split at early tillering.',
    timingBn: 'সরাসরি বপন করা ধানে প্রাথমিক কুশি পর্যায়ে নাইট্রোজেনের প্রথম কিস্তি প্রয়োগ করুন।',
    nutrients: ['N'],
  },
  {
    stageEn: 'Nitrogen split 2',
    stageBn: 'নাইট্রোজেন কিস্তি ২',
    timingEn: 'Apply the second N split 5–7 days before panicle initiation.',
    timingBn: 'থোর আসার ৫–৭ দিন আগে নাইট্রোজেনের দ্বিতীয় কিস্তি প্রয়োগ করুন।',
    nutrients: ['N'],
  },
];

/**
 * Verified do-not-use warnings (fix track D, issue 13). Only warnings the
 * FRG 2024 crop table itself states are listed — currently the legume
 * rule "if Rhizobium inoculum is used, do not apply N fertilizer", taken
 * from each crop's own timing text above with its FRG page. Crops without
 * such a statement get no warning; none is invented.
 */
function rhizobiumWarning(page: number, rateEn: string, rateBn: string): IFertilizerDoseWarning[] {
  return [
    {
      textEn: `Do not apply nitrogen (N) fertilizer if Rhizobium inoculum is used (${rateEn}).`,
      textBn: `রাইজোবিয়াম ইনোকুলাম ব্যবহার করলে নাইট্রোজেন (N) সার প্রয়োগ করবেন না (${rateBn})।`,
      page,
      sourceId: FERTILIZER_DOSE_SOURCE_ID,
    },
  ];
}

export const FERTILIZER_DOSE_TABLES: Record<string, IFertilizerDoseTable> = {
  'rice-boro': {
    cropKey: 'rice',
    cropNameEn: 'Boro rice (transplanted)',
    cropNameBn: 'বোরো ধান (রোপণকৃত)',
    season: 'boro',
    yieldGoalEn: '7.5 ± 0.75 t/ha',
    yieldGoalBn: '৭.৫ ± ০.৭৫ টন/হেক্টর',
    page: 72,
    sourceId: FERTILIZER_DOSE_SOURCE_ID,
    soilLevels: [
      row('optimum', { N: range(0, 58), P: range(0, 6), K: range(0, 40), S: range(0, 6) }),
      row('medium', { N: range(59, 116), P: range(7, 12), K: range(41, 80), S: range(7, 12), Zn: range(0, 1.3) }),
      row('low', { N: range(117, 174), P: range(13, 18), K: range(81, 120), S: range(13, 18), Zn: range(1.4, 2.6) }),
      row('very_low', { N: range(175, 232), P: range(19, 24), K: range(121, 160), S: range(19, 24), Zn: range(2.7, 3.9) }),
    ],
    stages: RICE_STAGES,
  },
  'rice-aus': {
    cropKey: 'rice',
    cropNameEn: 'Aus rice',
    cropNameBn: 'আউশ ধান',
    season: 'aus',
    yieldGoalEn: '4.0 ± 0.4 t/ha',
    yieldGoalBn: '৪.০ ± ০.৪ টন/হেক্টর',
    page: 73,
    sourceId: FERTILIZER_DOSE_SOURCE_ID,
    soilLevels: [
      row('optimum', { N: range(0, 24), P: range(0, 4), K: range(0, 22), S: range(0, 3) }),
      row('medium', { N: range(25, 48), P: range(5, 8), K: range(23, 44), S: range(4, 6), Zn: range(0, 0.7) }),
      row('low', { N: range(49, 72), P: range(9, 12), K: range(45, 66), S: range(7, 9), Zn: range(0.8, 1.4) }),
      row('very_low', { N: range(73, 96), P: range(13, 16), K: range(67, 88), S: range(10, 12), Zn: range(1.5, 2.1) }),
    ],
    stages: RICE_DIRECT_SEEDED_STAGES,
  },
  'rice-aman': {
    cropKey: 'rice',
    cropNameEn: 'T. Aman rice',
    cropNameBn: 'টি. আমন ধান',
    season: 'aman',
    yieldGoalEn: '5.0 ± 0.5 t/ha',
    yieldGoalBn: '৫.০ ± ০.৫ টন/হেক্টর',
    page: 73,
    sourceId: FERTILIZER_DOSE_SOURCE_ID,
    soilLevels: [
      row('optimum', { N: range(0, 30), P: range(0, 5), K: range(0, 27), S: range(0, 4) }),
      row('medium', { N: range(31, 60), P: range(6, 10), K: range(28, 54), S: range(5, 8), Zn: range(0, 0.9) }),
      row('low', { N: range(61, 90), P: range(11, 15), K: range(55, 81), S: range(9, 12), Zn: range(1.0, 1.8) }),
      row('very_low', { N: range(91, 120), P: range(16, 20), K: range(82, 108), S: range(13, 16), Zn: range(1.9, 2.7) }),
    ],
    stages: RICE_DIRECT_SEEDED_STAGES,
  },
  wheat: {
    cropKey: 'wheat',
    cropNameEn: 'Wheat',
    cropNameBn: 'গম',
    yieldGoalEn: '4.0 ± 0.4 t/ha',
    yieldGoalBn: '৪.০ ± ০.৪ টন/হেক্টর',
    page: 75,
    sourceId: FERTILIZER_DOSE_SOURCE_ID,
    soilLevels: [
      row('optimum', { N: range(0, 40), P: range(0, 10), K: range(0, 30), S: range(0, 5) }),
      row('medium', { N: range(41, 80), P: range(11, 20), K: range(31, 60), S: range(6, 10), Mg: range(0, 4), Zn: range(0, 1.3), B: range(0, 1.0) }),
      row('low', { N: range(81, 120), P: range(21, 30), K: range(61, 90), S: range(11, 15), Mg: range(4, 8), Zn: range(1.4, 2.6), B: range(1.1, 2.0) }),
      row('very_low', { N: range(121, 160), P: range(31, 40), K: range(91, 120), S: range(16, 20), Mg: range(7, 12), Zn: range(2.7, 3.9), B: range(2.1, 3.0) }),
    ],
    stages: [
      {
        stageEn: 'Basal',
        stageBn: 'বেসাল',
        timingEn: 'Apply two-thirds of N and all P, K, S, Mg, Zn and B during final land preparation.',
        timingBn: 'চূড়ান্ত জমি প্রস্তুতির সময় দুই-তৃতীয়াংশ N এবং সম্পূর্ণ P, K, S, Mg, Zn ও B প্রয়োগ করুন।',
        nutrients: ['N', 'P', 'K', 'S', 'Mg', 'Zn', 'B'],
      },
      {
        stageEn: 'Top-dress',
        stageBn: 'টপ-ড্রেস',
        timingEn: 'Apply the remaining one-third of N at 17–21 days after sowing, after the first irrigation.',
        timingBn: 'প্রথম সেচের পর বপনের ১৭–২১ দিনে অবশিষ্ট এক-তৃতীয়াংশ N প্রয়োগ করুন।',
        nutrients: ['N'],
      },
    ],
  },
  maize: {
    cropKey: 'maize',
    cropNameEn: 'Maize',
    cropNameBn: 'ভুট্টা',
    yieldGoalEn: '10.0 ± 1.0 t/ha',
    yieldGoalBn: '১০.০ ± ১.০ টন/হেক্টর',
    page: 76,
    sourceId: FERTILIZER_DOSE_SOURCE_ID,
    soilLevels: [
      row('optimum', { N: range(0, 80), P: range(0, 18), K: range(0, 45), S: range(0, 12) }),
      row('medium', { N: range(81, 160), P: range(19, 36), K: range(46, 90), S: range(13, 24), Mg: range(6, 10), Zn: range(0, 2.0), B: range(0, 1.0) }),
      row('low', { N: range(161, 240), P: range(37, 54), K: range(91, 135), S: range(25, 36), Mg: range(11, 15), Zn: range(2.1, 4.0), B: range(1.1, 2.0) }),
      row('very_low', { N: range(241, 320), P: range(55, 72), K: range(136, 180), S: range(37, 48), Mg: range(16, 20), Zn: range(4.1, 6.0), B: range(2.1, 3.0) }),
    ],
    stages: [
      {
        stageEn: 'Basal',
        stageBn: 'বেসাল',
        timingEn: 'Rabi: apply one-third of N and all P, K, S, Mg, Zn and B at sowing. Kharif: reduce the dose by 30% and apply all P, K, S, Mg, Zn and B at sowing.',
        timingBn: 'রবি: বপনের সময় এক-তৃতীয়াংশ N এবং সম্পূর্ণ P, K, S, Mg, Zn ও B প্রয়োগ করুন। খরিফ: মাত্রা ৩০% কমিয়ে বপনের সময় সম্পূর্ণ P, K, S, Mg, Zn ও B প্রয়োগ করুন।',
        nutrients: ['N', 'P', 'K', 'S', 'Mg', 'Zn', 'B'],
      },
      {
        stageEn: 'Top-dress 1',
        stageBn: 'টপ-ড্রেস ১',
        timingEn: 'Rabi: apply half of the remaining N at 50–55 days after sowing. Kharif: apply N at the 8–10 leaf stage (about 20–25 days after sowing).',
        timingBn: 'রবি: বপনের ৫০–৫৫ দিনে অবশিষ্ট N-এর অর্ধেক প্রয়োগ করুন। খরিফ: ৮–১০ পাতা পর্যায়ে (বপনের প্রায় ২০–২৫ দিন) N প্রয়োগ করুন।',
        nutrients: ['N'],
      },
      {
        stageEn: 'Top-dress 2',
        stageBn: 'টপ-ড্রেস ২',
        timingEn: 'Rabi: apply the last N at tasselling (80–85 days after sowing). Kharif: apply the second N split at tasselling (about 45–50 days after sowing).',
        timingBn: 'রবি: টাসেলিং পর্যায়ে (বপনের ৮০–৮৫ দিন) শেষ N প্রয়োগ করুন। খরিফ: টাসেলিং পর্যায়ে (বপনের প্রায় ৪৫–৫০ দিন) দ্বিতীয় N কিস্তি প্রয়োগ করুন।',
        nutrients: ['N'],
      },
    ],
  },
  lentil: {
    cropKey: 'lentil',
    cropNameEn: 'Lentil',
    cropNameBn: 'মসুর',
    yieldGoalEn: '1.5 ± 0.15 t/ha',
    yieldGoalBn: '১.৫ ± ০.১৫ টন/হেক্টর',
    page: 83,
    warnings: rhizobiumWarning(83, '50 g/kg seed or 1.5 kg/ha', '৫০ গ্রাম/কেজি বীজ বা ১.৫ কেজি/হেক্টর'),
    sourceId: FERTILIZER_DOSE_SOURCE_ID,
    soilLevels: [
      row('optimum', { N: range(0, 7), P: range(0, 5), K: range(0, 8), S: range(0, 4) }),
      row('medium', { N: range(8, 14), P: range(6, 10), K: range(9, 16), S: range(5, 8), Zn: range(0, 1.0), B: range(0, 0.4), Mo: range(0, 0.4) }),
      row('low', { N: range(15, 21), P: range(11, 15), K: range(17, 24), S: range(9, 12), Zn: range(1.1, 2.0), B: range(0.5, 0.8), Mo: range(0.5, 0.8) }),
      row('very_low', { N: range(22, 28), P: range(16, 20), K: range(25, 32), S: range(13, 16), Zn: range(2.1, 3.0), B: range(0.9, 1.2), Mo: range(0.9, 1.2) }),
    ],
    stages: [
      {
        stageEn: 'Basal',
        stageBn: 'বেসাল',
        timingEn: 'Apply all fertilizers during final land preparation. Use Rhizobium inoculum at 50 g/kg seed or 1.5 kg/ha if available; if used, do not apply N fertilizer.',
        timingBn: 'চূড়ান্ত জমি প্রস্তুতির সময় সম্পূর্ণ সার প্রয়োগ করুন। রাইজোবিয়াম ইনোকুলাম পাওয়া গেলে ৫০ গ্রাম/কেজি বীজ বা ১.৫ কেজি/হেক্টর ব্যবহার করুন; ব্যবহার করলে N সার প্রয়োগ করবেন না।',
        nutrients: ['N', 'P', 'K', 'S', 'Zn', 'B', 'Mo'],
      },
    ],
  },
  mungbean: {
    cropKey: 'mungbean',
    cropNameEn: 'Mungbean',
    cropNameBn: 'মুগ',
    yieldGoalEn: '1.2 ± 0.12 t/ha',
    yieldGoalBn: '১.২ ± ০.১২ টন/হেক্টর',
    page: 84,
    warnings: rhizobiumWarning(84, '40 g/kg seed or 1.6 kg/ha', '৪০ গ্রাম/কেজি বীজ বা ১.৬ কেজি/হেক্টর'),
    sourceId: FERTILIZER_DOSE_SOURCE_ID,
    soilLevels: [
      row('optimum', { N: range(0, 6), P: range(0, 5), K: range(0, 8), S: range(0, 4) }),
      row('medium', { N: range(7, 12), P: range(6, 10), K: range(9, 16), S: range(5, 8), Zn: range(0, 1.0), B: range(0, 0.4), Mo: range(0, 0.4) }),
      row('low', { N: range(13, 18), P: range(11, 15), K: range(17, 24), S: range(9, 12), Zn: range(1.1, 2.0), B: range(0.5, 0.8), Mo: range(0.5, 0.8) }),
      row('very_low', { N: range(19, 24), P: range(16, 20), K: range(25, 32), S: range(13, 16), Zn: range(2.1, 3.0), B: range(0.9, 1.2), Mo: range(0.9, 1.2) }),
    ],
    stages: [
      {
        stageEn: 'Basal',
        stageBn: 'বেসাল',
        timingEn: 'Apply all fertilizers during final land preparation. Use Rhizobium inoculum at 40 g/kg seed or 1.6 kg/ha if available; if used, do not apply N fertilizer.',
        timingBn: 'চূড়ান্ত জমি প্রস্তুতির সময় সম্পূর্ণ সার প্রয়োগ করুন। রাইজোবিয়াম ইনোকুলাম পাওয়া গেলে ৪০ গ্রাম/কেজি বীজ বা ১.৬ কেজি/হেক্টর ব্যবহার করুন; ব্যবহার করলে N সার প্রয়োগ করবেন না।',
        nutrients: ['N', 'P', 'K', 'S', 'Zn', 'B', 'Mo'],
      },
    ],
  },
  mustard: {
    cropKey: 'mustard',
    cropNameEn: 'Mustard (Brassica juncea)',
    cropNameBn: 'সরিষা (ব্রাসিকা জুনসিয়া)',
    yieldGoalEn: '2.0 ± 0.2 t/ha',
    yieldGoalBn: '২.০ ± ০.২ টন/হেক্টর',
    page: 86,
    sourceId: FERTILIZER_DOSE_SOURCE_ID,
    soilLevels: [
      row('optimum', { N: range(0, 30), P: range(0, 8), K: range(0, 25), S: range(0, 8) }),
      row('medium', { N: range(31, 60), P: range(9, 16), K: range(26, 50), S: range(9, 16), Mg: range(0, 3), Zn: range(0, 1.3), B: range(0, 1.0) }),
      row('low', { N: range(61, 90), P: range(17, 24), K: range(51, 75), S: range(17, 24), Mg: range(4, 6), Zn: range(1.4, 2.6), B: range(0.6, 2.0) }),
      row('very_low', { N: range(91, 120), P: range(25, 32), K: range(76, 100), S: range(25, 32), Mg: range(7, 9), Zn: range(2.7, 3.9), B: range(1.1, 3.0) }),
    ],
    stages: [
      {
        stageEn: 'Basal',
        stageBn: 'বেসাল',
        timingEn: 'Apply half of N and all P, K, S, Mg, Zn and B during final land preparation.',
        timingBn: 'চূড়ান্ত জমি প্রস্তুতির সময় অর্ধেক N এবং সম্পূর্ণ P, K, S, Mg, Zn ও B প্রয়োগ করুন।',
        nutrients: ['N', 'P', 'K', 'S', 'Mg', 'Zn', 'B'],
      },
      {
        stageEn: 'Top-dress',
        stageBn: 'টপ-ড্রেস',
        timingEn: 'Apply the remaining half of N at flower initiation (about 25 days after sowing). Under rainfed conditions, apply all fertilizers as basal.',
        timingBn: 'ফুল আসার শুরুতে (বপনের প্রায় ২৫ দিন) অবশিষ্ট অর্ধেক N প্রয়োগ করুন। বৃষ্টিনির্ভর অবস্থায় সম্পূর্ণ সার বেসাল হিসেবে প্রয়োগ করুন।',
        nutrients: ['N'],
      },
    ],
  },
  potato: {
    cropKey: 'potato',
    cropNameEn: 'Potato',
    cropNameBn: 'আলু',
    yieldGoalEn: '30.0 ± 3.0 t/ha',
    yieldGoalBn: '৩০.০ ± ৩.০ টন/হেক্টর',
    page: 91,
    sourceId: FERTILIZER_DOSE_SOURCE_ID,
    soilLevels: [
      row('optimum', { N: range(0, 45), P: range(0, 10), K: range(0, 45), S: range(0, 5) }),
      row('medium', { N: range(46, 90), P: range(11, 20), K: range(46, 90), S: range(6, 10), Mg: range(0, 5), Zn: range(0, 2.0), B: range(0, 0.8) }),
      row('low', { N: range(91, 135), P: range(21, 30), K: range(91, 135), S: range(11, 15), Mg: range(6, 10), Zn: range(3.0, 4.0), B: range(0.81, 1.6) }),
      row('very_low', { N: range(136, 180), P: range(31, 40), K: range(136, 180), S: range(16, 20), Mg: range(11, 15), Zn: range(5.0, 6.0), B: range(1.61, 2.4) }),
    ],
    stages: [
      {
        stageEn: 'Basal',
        stageBn: 'বেসাল',
        timingEn: 'Apply all P, K, S, Mg, Zn and B plus half of N and half of K during final land preparation.',
        timingBn: 'চূড়ান্ত জমি প্রস্তুতির সময় সম্পূর্ণ P, K, S, Mg, Zn ও B এবং অর্ধেক N ও অর্ধেক K প্রয়োগ করুন।',
        nutrients: ['N', 'P', 'K', 'S', 'Mg', 'Zn', 'B'],
      },
      {
        stageEn: 'Earthing up',
        stageBn: 'মাটি তুলে দেওয়া',
        timingEn: 'Apply the remaining half of N and K at 30–35 days after planting during earthing up.',
        timingBn: 'রোপণের ৩০–৩৫ দিনে মাটি তুলে দেওয়ার সময় অবশিষ্ট অর্ধেক N ও K প্রয়োগ করুন।',
        nutrients: ['N', 'K'],
      },
    ],
  },
  groundnut: {
    cropKey: 'groundnut',
    cropNameEn: 'Groundnut',
    cropNameBn: 'চিনাবাদাম',
    yieldGoalEn: '2.6 ± 0.26 t/ha',
    yieldGoalBn: '২.৬ ± ০.২৬ টন/হেক্টর',
    page: 87,
    warnings: rhizobiumWarning(87, '30 g/kg seed', '৩০ গ্রাম/কেজি বীজ'),
    sourceId: FERTILIZER_DOSE_SOURCE_ID,
    soilLevels: [
      row('optimum', { N: range(0, 12), P: range(0, 10), K: range(0, 20), S: range(0, 10) }),
      row('medium', { N: range(13, 24), P: range(11, 20), K: range(21, 40), S: range(11, 20), Zn: range(0, 1.3), B: range(0, 1.0), Mo: range(0, 0.4) }),
      row('low', { N: range(25, 36), P: range(21, 30), K: range(41, 60), S: range(21, 30), Zn: range(1.4, 2.6), B: range(0.6, 2.0), Mo: range(0.5, 0.8) }),
      row('very_low', { N: range(37, 48), P: range(31, 40), K: range(61, 80), S: range(31, 40), Zn: range(2.7, 3.9), B: range(1.1, 3.0), Mo: range(0.9, 1.2) }),
    ],
    stages: [
      {
        stageEn: 'Basal',
        stageBn: 'বেসাল',
        timingEn: 'Apply half of N and all P, K, S, Zn, B and Mo during final land preparation. Use Rhizobium inoculum at 30 g/kg seed if available; if used, do not apply N fertilizer.',
        timingBn: 'চূড়ান্ত জমি প্রস্তুতির সময় অর্ধেক N এবং সম্পূর্ণ P, K, S, Zn, B ও Mo প্রয়োগ করুন। রাইজোবিয়াম ইনোকুলাম পাওয়া গেলে ৩০ গ্রাম/কেজি বীজ ব্যবহার করুন; ব্যবহার করলে N সার প্রয়োগ করবেন না।',
        nutrients: ['N', 'P', 'K', 'S', 'Zn', 'B', 'Mo'],
      },
      {
        stageEn: 'Top-dress',
        stageBn: 'টপ-ড্রেস',
        timingEn: 'Apply the remaining N at flowering and mix it thoroughly with the soil. Under rainfed conditions, apply all fertilizers as basal.',
        timingBn: 'ফুল আসার সময় অবশিষ্ট N প্রয়োগ করে মাটির সাথে ভালোভাবে মিশিয়ে দিন। বৃষ্টিনির্ভর অবস্থায় সম্পূর্ণ সার বেসাল হিসেবে প্রয়োগ করুন।',
        nutrients: ['N'],
      },
    ],
  },
  soybean: {
    cropKey: 'soybean',
    cropNameEn: 'Soybean',
    cropNameBn: 'সয়াবিন',
    yieldGoalEn: '2.0 ± 0.2 t/ha',
    yieldGoalBn: '২.০ ± ০.২ টন/হেক্টর',
    page: 88,
    warnings: rhizobiumWarning(88, '20 g/kg seed', '২০ গ্রাম/কেজি বীজ'),
    sourceId: FERTILIZER_DOSE_SOURCE_ID,
    soilLevels: [
      row('optimum', { N: range(0, 9), P: range(0, 12), K: range(0, 20), S: range(0, 7) }),
      row('medium', { N: range(10, 18), P: range(13, 24), K: range(21, 40), S: range(8, 14), Zn: range(0, 1.0), B: range(0, 0.5), Mo: range(0, 0.2) }),
      row('low', { N: range(19, 27), P: range(25, 36), K: range(41, 60), S: range(15, 21), Zn: range(1.0, 2.0), B: range(0.6, 1.0), Mo: range(0.3, 0.4) }),
      row('very_low', { N: range(28, 36), P: range(37, 48), K: range(61, 80), S: range(22, 24), Zn: range(2.0, 3.0), B: range(1.1, 1.5), Mo: range(0.5, 0.6) }),
    ],
    stages: [
      {
        stageEn: 'Basal',
        stageBn: 'বেসাল',
        timingEn: 'Apply all fertilizers during final land preparation. Use inoculum at 20 g/kg seed if available; if used, do not apply N fertilizer.',
        timingBn: 'চূড়ান্ত জমি প্রস্তুতির সময় সম্পূর্ণ সার প্রয়োগ করুন। ইনোকুলাম পাওয়া গেলে ২০ গ্রাম/কেজি বীজ ব্যবহার করুন; ব্যবহার করলে N সার প্রয়োগ করবেন না।',
        nutrients: ['N', 'P', 'K', 'S', 'Zn', 'B', 'Mo'],
      },
    ],
  },
  sunflower: {
    cropKey: 'sunflower',
    cropNameEn: 'Sunflower',
    cropNameBn: 'সূর্যমুখী',
    yieldGoalEn: '2.5 ± 0.25 t/ha',
    yieldGoalBn: '২.৫ ± ০.২৫ টন/হেক্টর',
    page: 89,
    sourceId: FERTILIZER_DOSE_SOURCE_ID,
    soilLevels: [
      row('optimum', { N: range(0, 35), P: range(0, 12), K: range(0, 30), S: range(0, 10) }),
      row('medium', { N: range(36, 70), P: range(13, 24), K: range(31, 60), S: range(11, 20), Mg: range(0, 3), Zn: range(0, 1.0), B: range(0, 0.8) }),
      row('low', { N: range(71, 105), P: range(25, 36), K: range(61, 90), S: range(21, 30), Mg: range(4, 6), Zn: range(1.1, 2.0), B: range(0.9, 1.6) }),
      row('very_low', { N: range(106, 140), P: range(37, 48), K: range(91, 120), S: range(31, 40), Mg: range(7, 9), Zn: range(2.1, 3.0), B: range(1.7, 2.4) }),
    ],
    stages: [
      {
        stageEn: 'Basal',
        stageBn: 'বেসাল',
        timingEn: 'Apply half of N and all P, K, S, Mg, Zn and B during final land preparation.',
        timingBn: 'চূড়ান্ত জমি প্রস্তুতির সময় অর্ধেক N এবং সম্পূর্ণ P, K, S, Mg, Zn ও B প্রয়োগ করুন।',
        nutrients: ['N', 'P', 'K', 'S', 'Mg', 'Zn', 'B'],
      },
      {
        stageEn: 'Top-dress',
        stageBn: 'টপ-ড্রেস',
        timingEn: 'Apply the remaining half of N in two equal splits at 20–25 and 40–45 days after sowing, before flower initiation. Under rainfed conditions, apply all fertilizers as basal.',
        timingBn: 'ফুল আসার আগে বপনের ২০–২৫ ও ৪০–৪৫ দিনে অবশিষ্ট অর্ধেক N দুই সমান কিস্তিতে প্রয়োগ করুন। বৃষ্টিনির্ভর অবস্থায় সম্পূর্ণ সার বেসাল হিসেবে প্রয়োগ করুন।',
        nutrients: ['N'],
      },
    ],
  },
};

const SEASON_LABELS: Record<string, FertilizerDoseSeason> = {
  boro: 'boro',
  aus: 'aus',
  aman: 'aman',
  't. aman': 'aman',
  't aman': 'aman',
  'boro rice': 'boro',
  'aus rice': 'aus',
  'aman rice': 'aman',
};

export function resolveFertilizerDoseTable(options: {
  cropName: string;
  season?: string;
}): IFertilizerDoseTable | null {
  const normalized = options.cropName.trim().toLowerCase();
  const seasonInput = options.season?.trim().toLowerCase();

  const isRice = /rice|paddy|ধান|boro|aman|aus/.test(normalized);
  if (isRice) {
    let season = seasonInput ? SEASON_LABELS[seasonInput] : undefined;
    if (!season && /boro/.test(normalized)) season = 'boro';
    if (!season && /aman/.test(normalized)) season = 'aman';
    if (!season && /aus/.test(normalized)) season = 'aus';
    if (!season) season = 'boro';
    return FERTILIZER_DOSE_TABLES[`rice-${season}`] ?? null;
  }

  const map: Record<string, string> = {
    wheat: 'wheat',
    maize: 'maize',
    corn: 'maize',
    lentil: 'lentil',
    mungbean: 'mungbean',
    mung: 'mungbean',
    moong: 'mungbean',
    mustard: 'mustard',
    potato: 'potato',
    groundnut: 'groundnut',
    peanut: 'groundnut',
    soybean: 'soybean',
    soya: 'soybean',
    sunflower: 'sunflower',
  };

  for (const [keyword, key] of Object.entries(map)) {
    if (normalized.includes(keyword)) return FERTILIZER_DOSE_TABLES[key] ?? null;
  }

  return null;
}
