/**
 * Verified average-yield figures for the yield estimator (plan 2, track ৩).
 *
 * EVERY figure below was read directly from:
 *   Bangladesh Bureau of Statistics (BBS), "Yearbook of Agricultural
 *   Statistics-2025" (37th series, June 2026), Table 2.1.1 "Area, Yield
 *   Rate and Production of Crops 2022-23 to 2024-25", pp. 41–43.
 *   Official PDF retrieved 2026-12-11 from BBS storage
 *   (objectstorage.ap-dcc-gazipur-1.oraclecloud15.com, office-bbs).
 *
 * We use the latest year in the table, 2024-25, per-acre yield in kg.
 * Nothing here is invented or interpolated. Two figures are plain
 * arithmetic on numbers printed in that same table, and are marked:
 *   - jute: table gives 5.22 bale/acre and "1 bale = 0.1814369 Metric
 *     Ton" → 5.22 × 181.4369 = 946.9 kg/acre.
 *   - brinjal: table splits Rabi (86k acre, 497k t) and Kharif (50k acre,
 *     259k t); combined average = 756,000 t / 136,000 acre = 5,559 kg/acre.
 *
 * Rice yields in BBS are MILLED rice (clean rice), not paddy. That is why
 * there is deliberately NO 'paddy' entry: we have no verified paddy-yield
 * figure, and converting milled rice back to paddy would need an
 * unverified milling ratio. The UI hides the estimator for paddy.
 *
 * The ±20% band shown to farmers is an indicative range around the
 * national average (method note in the API response), not a measured
 * confidence interval and not a forecast.
 */

export const YIELD_SOURCE =
  'Bangladesh Bureau of Statistics (BBS), Yearbook of Agricultural Statistics-2025 ' +
  '(37th series, June 2026), Table 2.1.1 — average yield per acre, 2024-25.';
export const YIELD_SOURCE_YEAR = '2024-25';
export const YIELD_BAND_PERCENT = 20;

export interface YieldVariant {
  /** e.g. 'boro' | 'aman' | 'aus' for rice; null for single-variant crops. */
  variantKey: string | null;
  nameEn: string;
  nameBn: string;
  /** Verified BBS average yield, kg per acre, 2024-25. */
  kgPerAcre: number;
}

export interface CropYield {
  /** Market crop key (server/src/data/marketData.ts). */
  cropKey: string;
  variants: YieldVariant[];
  /**
   * Whether expected income may be computed from the market snapshot
   * price. False for rice: the yield is milled rice and the board price
   * is retail milled rice — a farmer sells paddy, so multiplying them
   * would mislead. Income is also only shown when a verified board
   * price exists (latestPrice non-null, unit kg).
   */
  incomeFromBoardPrice: boolean;
  formNote: { bn: string; en: string } | null;
}

const RICE_FORM_NOTE = {
  bn: 'ধান নয়, চাল হিসেবে হিসাব (BBS-এর ফলন চালের)।',
  en: 'Counted as milled rice, not paddy (BBS yield is for clean rice).',
};

export const CROP_YIELDS: CropYield[] = [
  {
    cropKey: 'rice',
    incomeFromBoardPrice: false,
    formNote: RICE_FORM_NOTE,
    variants: [
      // Table 2.1.1, 2024-25 per-acre yield (kg): Total Boro 1765,
      // Total Aman 1191, Total Aus 1178.
      { variantKey: 'boro', nameEn: 'Boro rice', nameBn: 'বোরো ধান', kgPerAcre: 1765 },
      { variantKey: 'aman', nameEn: 'Aman rice', nameBn: 'আমন ধান', kgPerAcre: 1191 },
      { variantKey: 'aus', nameEn: 'Aus rice', nameBn: 'আউশ ধান', kgPerAcre: 1178 },
    ],
  },
  {
    cropKey: 'wheat', // Wheat 1502 kg/acre
    incomeFromBoardPrice: true,
    formNote: null,
    variants: [{ variantKey: null, nameEn: 'Wheat', nameBn: 'গম', kgPerAcre: 1502 }],
  },
  {
    cropKey: 'maize', // Maize 4130.88 kg/acre
    incomeFromBoardPrice: true,
    formNote: null,
    variants: [{ variantKey: null, nameEn: 'Maize', nameBn: 'ভুট্টা', kgPerAcre: 4130.88 }],
  },
  {
    cropKey: 'lentil', // Masur 562 kg/acre
    incomeFromBoardPrice: true,
    formNote: null,
    variants: [{ variantKey: null, nameEn: 'Lentil', nameBn: 'মসুর ডাল', kgPerAcre: 562 }],
  },
  {
    cropKey: 'mungbean', // Mung 444 kg/acre
    incomeFromBoardPrice: true,
    formNote: null,
    variants: [{ variantKey: null, nameEn: 'Mungbean', nameBn: 'মুগ ডাল', kgPerAcre: 444 }],
  },
  {
    cropKey: 'potato', // Total Potato 9470 kg/acre
    incomeFromBoardPrice: true,
    formNote: null,
    variants: [{ variantKey: null, nameEn: 'Potato', nameBn: 'আলু', kgPerAcre: 9470 }],
  },
  {
    cropKey: 'onion', // Onion 6015 kg/acre
    incomeFromBoardPrice: true,
    formNote: null,
    variants: [{ variantKey: null, nameEn: 'Onion', nameBn: 'পেঁয়াজ', kgPerAcre: 6015 }],
  },
  {
    cropKey: 'mustard', // Rape & Mustard 572 kg/acre
    incomeFromBoardPrice: true,
    formNote: null,
    variants: [{ variantKey: null, nameEn: 'Mustard', nameBn: 'সরিষা', kgPerAcre: 572 }],
  },
  {
    cropKey: 'jute', // 5.22 bale/acre × 181.4369 kg/bale = 946.9 kg/acre
    incomeFromBoardPrice: true,
    formNote: {
      bn: 'পাটের আঁশ হিসেবে (BBS বেল থেকে রূপান্তরিত)।',
      en: 'Jute fibre (converted from BBS bales).',
    },
    variants: [{ variantKey: null, nameEn: 'Jute', nameBn: 'পাট', kgPerAcre: 946.9 }],
  },
  {
    cropKey: 'brinjal', // (497k + 259k) t / (86k + 50k) acre = 5559 kg/acre
    incomeFromBoardPrice: true,
    formNote: null,
    variants: [{ variantKey: null, nameEn: 'Brinjal', nameBn: 'বেগুন', kgPerAcre: 5559 }],
  },
  {
    cropKey: 'chilli', // Total Chillies 3021 kg/acre (fresh/green chillies)
    incomeFromBoardPrice: true,
    formNote: {
      bn: 'কাঁচা মরিচ হিসেবে।',
      en: 'Fresh (green) chillies.',
    },
    variants: [{ variantKey: null, nameEn: 'Chilli', nameBn: 'মরিচ', kgPerAcre: 3021 }],
  },
  {
    cropKey: 'tomato', // Tomato 7000 kg/acre
    incomeFromBoardPrice: true,
    formNote: null,
    variants: [{ variantKey: null, nameEn: 'Tomato', nameBn: 'টমেটো', kgPerAcre: 7000 }],
  },
  // NOTE: no 'paddy' entry — see header. Unverified crops stay absent so
  // the estimator hides instead of guessing.
];

export function getCropYield(cropKey: string): CropYield | null {
  return CROP_YIELDS.find((c) => c.cropKey === cropKey) ?? null;
}
