/**
 * Crop Market data (Round 2, Phase B1 — plan point 1, "ফসলের বাজার").
 *
 * Encodes the verified price snapshot (DAM Dhaka board dated 2026-12-24,
 * retrieved 2026-12-25; DAM ticker and TCB entries keep their own older
 * printed dates and 2026-12-10 retrieval) plus the BBS seasonality / cost / EPB export material from
 * market-data-sources-research.md.
 *
 * HONESTY RULES (project-critical — do not weaken):
 * - Every price carries source, sourceUrl, priceDate (the date printed by
 *   the source), unit and market level. Never display a price without them.
 * - Crops absent from the published boards (paddy grain, wheat grain, maize,
 *   jute, mustard seed, tomato) have NO price here — `latestPrice` is null
 *   and only their seasonal / farm-gate notes are served.
 * - Processed forms (atta for wheat, mustard oil for mustard) are served as
 *   `relatedEntries`, clearly labelled — never as the crop's own price.
 * - The DAM portal ticker green-chilli figure (Tk 218–237, 2026-12-07) is a
 *   flagged outlier far above both other boards; it is EXCLUDED from the
 *   served entries and the exclusion is disclosed in the crop's data notes.
 * - Estimates are indicative bands derived from the BBS harvest-cycle
 *   pattern, always flagged `isEstimate: true` with a method note and a
 *   confidence label. They are NOT measured forecasts.
 */

import { getPriceHistory, type MarketPriceHistoryPoint } from './marketHistory.js';

export type { MarketPriceHistoryPoint };

export type MarketLevel = 'retail' | 'wholesale';
export type DemandLevel = 'high' | 'moderate' | 'low' | 'seasonal';

export type ImportLevel = 'high' | 'partial' | 'low' | 'none';

/**
 * Import notes are QUALITATIVE summaries of Bangladesh's well-established
 * trade pattern per crop (Bangladesh Bank import statistics / BBS trade
 * reporting). No live per-crop tonnage or value is asserted anywhere.
 */
export const IMPORT_SOURCE =
  'General trade pattern for Bangladesh, summarised from Bangladesh Bank import statistics and BBS trade reporting — qualitative only; no live per-crop trade figures are asserted.';
export type EstimateDirection = 'up' | 'down' | 'flat' | 'mixed';
export type EstimateConfidence = 'low' | 'medium';

export interface MarketPriceEntry {
  /** Board item name exactly as published by the source. */
  item: string;
  itemBn: string;
  /** Grade grouping used for headline selection (e.g. 'medium' for rice). */
  group: string;
  priceLow: number;
  priceHigh: number;
  currency: 'BDT';
  unit: string;
  market: string;
  marketLevel: MarketLevel;
  source: string;
  sourceUrl: string;
  /** Date printed by the source (YYYY-MM-DD). */
  priceDate: string;
  retrievedAt: string;
  note?: string;
  /** True for the single entry used as the crop's headline price summary. */
  headline?: boolean;
}

export interface BilingualText {
  en: string;
  bn: string;
}

export interface CostAnchor {
  item: string;
  figure: string;
  source: string;
  yearLabel: string | null;
  caution: string;
}

export interface ExportGroupInfo {
  group: string;
  groupValueUSD: number | null;
  note: string;
}

export interface MarketCrop {
  key: string;
  nameEn: string;
  nameBn: string;
  /** File name (without extension) under /images/crops/, or null. */
  imageSlug: string | null;
  /** Key in the server crop catalog (server/src/data/crops.ts), if any. */
  catalogKey: string | null;
  /** What the board price actually is, when it differs from the raw crop. */
  priceFormNote: BilingualText | null;
  priceEntries: MarketPriceEntry[];
  /** Processed-form board entries (atta, mustard oil) — never the headline. */
  relatedEntries: MarketPriceEntry[];
  /** Transparency note about entries deliberately excluded, if any. */
  excludedEntriesNote: BilingualText | null;
  seasonality: {
    direction: BilingualText;
    verifiedSeries: string | null;
  };
  availabilityNote: BilingualText;
  demandNow: { level: DemandLevel; note: BilingualText };
  regionalDemand: BilingualText;
  nationalDemand: BilingualText;
  /** How much Bangladesh depends on imports for this crop (qualitative). */
  importInfo: { level: ImportLevel; note: BilingualText };
  exportGroup: string | null;
  costAnchorAvailable: boolean;
  dataNotes: BilingualText[];
  estimateConfig: {
    direction2m: EstimateDirection;
    direction3m: EstimateDirection;
    band2m: [number, number]; // percent change band vs current price
    band3m: [number, number];
    confidence: EstimateConfidence;
  } | null;
}

export const MARKET_SNAPSHOT_RETRIEVED_AT = '2026-12-25';

export const MARKET_DATA_SOURCE =
  'Verified snapshot (DAM board retrieved 2026-12-25; ticker/TCB entries retrieved 2026-12-10 with their own printed dates): DAM daily Dhaka price board dated 2026-12-24 (dam.gov.bd), ' +
  'DAM daily price portal (market.dam.gov.bd), TCB daily retail list (via bdrate.fyi republication); ' +
  'seasonality — BBS Yearbook of Agricultural Statistics; costs — BBS Agriculture Sample Census 2020 ' +
  'and government procurement prices; exports — EPB FY2024-25.';

const DAM_BOARD = 'DAM (Department of Agricultural Marketing), daily Dhaka price board';
const DAM_BOARD_URL = 'https://dam.gov.bd/';
const DAM_TICKER = 'DAM daily price portal (market.dam.gov.bd) ticker';
const DAM_TICKER_URL = 'http://market.dam.gov.bd';
const TCB_LIST = 'TCB (Trading Corporation of Bangladesh) daily retail price list, republished by bdrate.fyi';
const TCB_URL = 'https://bdrate.fyi/en/market-price-today';
const RETRIEVED = MARKET_SNAPSHOT_RETRIEVED_AT;

const TICKER_NOTE =
  'The portal ticker does not print a date, unit or market level; priceDate is the date the page copy was captured (2026-12-07) and unit/market level follow DAM\u2019s daily-board convention (Tk/kg, consumer board). Treat level as indicative, not labelled by the source.';

function damBoard(
  item: string,
  itemBn: string,
  group: string,
  marketLevel: MarketLevel,
  priceLow: number,
  priceHigh: number,
  extra: Partial<MarketPriceEntry> = {},
): MarketPriceEntry {
  return {
    item,
    itemBn,
    group,
    priceLow,
    priceHigh,
    currency: 'BDT',
    unit: 'kg',
    market: 'Dhaka',
    marketLevel,
    source: DAM_BOARD,
    sourceUrl: DAM_BOARD_URL,
    priceDate: '2026-12-24',
    retrievedAt: RETRIEVED,
    ...extra,
  };
}

function damTicker(
  item: string,
  itemBn: string,
  group: string,
  priceLow: number,
  priceHigh: number,
): MarketPriceEntry {
  return {
    item,
    itemBn,
    group,
    priceLow,
    priceHigh,
    currency: 'BDT',
    unit: 'kg',
    market: 'Dhaka (national ticker)',
    marketLevel: 'retail',
    source: DAM_TICKER,
    sourceUrl: DAM_TICKER_URL,
    priceDate: '2026-12-07',
    retrievedAt: '2026-12-10',
    note: TICKER_NOTE,
  };
}

function tcb(
  item: string,
  itemBn: string,
  group: string,
  priceLow: number,
  priceHigh: number,
  priceDate: string,
  extra: Partial<MarketPriceEntry> = {},
): MarketPriceEntry {
  return {
    item,
    itemBn,
    group,
    priceLow,
    priceHigh,
    currency: 'BDT',
    unit: 'kg',
    market: 'Dhaka',
    marketLevel: 'retail',
    source: TCB_LIST,
    sourceUrl: TCB_URL,
    priceDate,
    retrievedAt: '2026-12-10',
    ...extra,
  };
}

const REGIONAL_BASIS: BilingualText = {
  en: 'Prices shown are Dhaka market prices published by DAM/TCB. Prices in your own district will differ — DAM district offices publish daily local price boards, and farm-gate prices are lower than Dhaka retail.',
  bn: 'এখানে দেখানো দাম DAM/TCB প্রকাশিত ঢাকার বাজারদর। নিজের জেলার দাম আলাদা হবে — DAM-এর জেলা অফিসগুলো প্রতিদিন স্থানীয় বাজারদর প্রকাশ করে, আর খামার-পর্যায়ের (farm-gate) দাম ঢাকার খুচরা দামের চেয়ে কম থাকে।',
};

const EXPORT_GENERAL: BilingualText = {
  en: 'Bangladesh exported about US$988.62M of agricultural products in FY2024-25 (EPB), reaching 130+ countries; the largest reported destinations were India (US$211.47M) and Saudi Arabia (US$114.03M). In practice, produce reaches exporters through local aggregators and wholesale markets, and export-grade sorting, grading and packaging are required. EPB publishes figures by product group, not by individual variety.',
  bn: 'EPB অনুযায়ী ২০২৪-২৫ অর্থবছরে বাংলাদেশ প্রায় US$988.62M কৃষিপণ্য রপ্তানি করেছে, ১৩০টির বেশি দেশে; সবচেয়ে বড় গন্তব্য ছিল ভারত (US$211.47M) ও সৌদি আরব (US$114.03M)। বাস্তবে পণ্য স্থানীয় সংগ্রাহক ও পাইকারি বাজার হয়ে রপ্তানিকারকদের কাছে পৌঁছায়, আর রপ্তানি-মানের বাছাই, গ্রেডিং ও প্যাকেজিং লাগে। EPB পণ্য-গ্রুপ অনুযায়ী হিসাব প্রকাশ করে, আলাদা জাত অনুযায়ী নয়।',
};

export const EXPORT_GROUPS: Record<string, ExportGroupInfo> = {
  vegetables: {
    group: 'vegetables',
    groupValueUSD: 81_120_000,
    note: 'EPB product group "vegetables" — US$81.12M in FY2024-25.',
  },
  oilseeds: {
    group: 'oilseeds',
    groupValueUSD: 24_060_000,
    note: 'EPB product group "oilseeds" — US$24.06M in FY2024-25.',
  },
  jute: {
    group: 'jute',
    groupValueUSD: 820_000_000,
    note: 'Jute & jute goods ≈ US$820M in FY2024-25 (EPB), reported as a separate category from agricultural products.',
  },
};

export const EXPORT_HIGHLIGHTS = {
  fiscalYear: 'FY2024-25',
  agriculturalProductsTotalUSD: 988_620_000,
  source:
    'EPB (Export Promotion Bureau), Bangladesh Export Statistics / monthly product-wise export data, FY2024-25 figures as reported in press analysis of EPB data; cross-checkable against Bangladesh Bank export receipts.',
  topDestinations: [
    { country: 'India', valueUSD: 211_470_000 },
    { country: 'Saudi Arabia', valueUSD: 114_030_000 },
    { country: 'UAE', valueUSD: null },
    { country: 'Belgium', valueUSD: null },
    { country: 'Malaysia', valueUSD: null },
    { country: 'United Kingdom', valueUSD: null },
    { country: 'USA', valueUSD: null },
  ] as Array<{ country: string; valueUSD: number | null }>,
  generalNote: EXPORT_GENERAL,
};

const PADDY_COST_ANCHORS: CostAnchor[] = [
  {
    item: 'HYV Boro paddy — production cost and returns',
    figure:
      'Expenditure Tk 38,859 per acre; yield 2.42 tonnes per acre; crop value Tk 57,941 per acre; straw/by-product value Tk 6,957 per acre',
    source: 'BBS Agriculture Sample Census 2020, republished in BBS Yearbook of Agricultural Statistics 2025',
    yearLabel: '2020',
    caution:
      'Figures are from 2020 — costs have risen since. Must always be displayed with the year label; not a current-season margin.',
  },
  {
    item: 'Hybrid Boro paddy — production cost',
    figure: 'Expenditure Tk 40,545 per acre',
    source: 'BBS Agriculture Sample Census 2020, republished in BBS Yearbook of Agricultural Statistics 2025',
    yearLabel: '2020',
    caution: 'Figures are from 2020 — costs have risen since. Must always be displayed with the year label.',
  },
  {
    item: 'Government procurement price — Boro 2026 season',
    figure: 'Paddy Tk 36 per kg; parboiled rice Tk 49 per kg; atap rice Tk 48 per kg',
    source: 'Government of Bangladesh procurement prices (Ministry of Food), as tracked by FPMU Fortnightly Foodgrain Outlook',
    yearLabel: 'Boro 2026',
    caution:
      'Procurement prices are fixed by government from production-cost estimates each season — the most defensible current cost-side anchor for paddy.',
  },
  {
    item: 'Government procurement price — Aman 2026 season',
    figure: 'Paddy Tk 35 per kg',
    source: 'Government of Bangladesh procurement prices (Ministry of Food), as tracked by FPMU',
    yearLabel: 'Aman 2026',
    caution: 'See Boro 2026 note.',
  },
];

const NO_COST_ANCHOR: CostAnchor = {
  item: 'Non-paddy crops',
  figure: 'No official per-crop production-cost table was found in public sources for crops other than paddy.',
  source: 'market-data-sources-research.md §3 (2026-12-09)',
  yearLabel: null,
  caution:
    'Do NOT invent per-crop costs for wheat, potato, onion, mustard etc. Show the BBS census "official cost reference" only where census data exists.',
};

export const SEASONALITY_BASIS =
  'BBS (Bangladesh Bureau of Statistics), Yearbook of Agricultural Statistics — annual HARVEST-TIME (farm-gate) prices, Tk per quintal, multi-year series. The yearbook is annual and harvest-time only, so the patterns are qualitative seasonal direction, NOT month-by-month curves. No monthly figures are asserted.';

export const SEASONALITY_GENERAL_PATTERN: BilingualText = {
  en: 'For every major crop, BBS records the price at harvest time — when market supply peaks and farm-gate prices are seasonally at their softest. Prices typically firm as the post-harvest months pass and stocks draw down, reaching their strongest in the lean weeks before the next harvest.',
  bn: 'প্রতিটা প্রধান ফসলের ক্ষেত্রে BBS ফসল তোলার সময়ের দাম ধরে — তখন বাজারে সরবরাহ সবচেয়ে বেশি থাকে বলে খামার-পর্যায়ের দাম মৌসুম অনুযায়ী সবচেয়ে নরম থাকে। ফসল তোলার পরের মাসগুলোতে মজুত কমতে থাকলে দাম সাধারণত শক্ত হয়, পরের ফসলের আগের সংকটের সপ্তাহগুলোতে সবচেয়ে বেশি থাকে।',
};

export const MARKET_CROPS: MarketCrop[] = [
  {
    key: 'rice',
    nameEn: 'Rice (milled)',
    nameBn: 'চাল',
    imageSlug: 'rice',
    catalogKey: 'rice',
    priceFormNote: {
      en: 'Board prices are for MILLED RICE per kg in Dhaka. Farmers sell PADDY per maund (40 kg) at farm-gate — a different commodity form and market level. Do not compare the two directly.',
      bn: 'বোর্ডের দাম ঢাকায় প্রতি কেজি মিলের চালের। কৃষক খামার-পর্যায়ে প্রতি মণ (৪০ কেজি) ধান বিক্রি করেন — আলাদা পণ্যরূপ ও আলাদা বাজার-স্তর। দুটোকে সরাসরি তুলনা করা যাবে না।',
    },
    priceEntries: [
      damBoard('Rice, coarse (Swarna)', 'চাল (স্বর্না-মোটা)', 'coarse', 'retail', 45, 52),
      damBoard('Rice, medium (Paijam / BRRI dhan 28-29)', 'চাল (পাজাম, ব্রি ধান ২৮/২৯ - মাঝারি)', 'medium', 'retail', 52, 60, { headline: true }),
      damBoard('Rice, fine (Jirashail)', 'চাল (জিরাশাইল-শম্পা কাটারি, সরু)', 'fine', 'retail', 65, 95),
      damBoard('Rice, aromatic (BRRI dhan 34)', 'চাল (ব্রি ধান ৩৪ - সুগন্ধি)', 'aromatic', 'retail', 110, 200),
      damBoard('Rice, coarse (Swarna)', 'চাল (স্বর্না-মোটা)', 'coarse', 'wholesale', 39, 44),
      damBoard('Rice, medium (Paijam / BRRI dhan 28-29)', 'চাল (পাজাম, ব্রি ধান ২৮/২৯ - মাঝারি)', 'medium', 'wholesale', 46, 51),
      damBoard('Rice, fine (Jirashail)', 'চাল (জিরাশাইল-শম্পা কাটারি, সরু)', 'fine', 'wholesale', 62, 88),
      damBoard('Rice, aromatic (BRRI dhan 34)', 'চাল (ব্রি ধান ৩৪ - সুগন্ধি)', 'aromatic', 'wholesale', 100, 192),
      damTicker('Rice, Aman fine', 'আমন চাল (সরু)', 'fine', 72, 75),
      damTicker('Rice, Aman medium', 'আমন চাল (মাঝারি)', 'medium', 56, 60),
      damTicker('Rice, Aman coarse', 'আমন চাল (মোটা)', 'coarse', 48, 50),
      damTicker('Rice, Boro fine', 'বোরো চাল (সরু)', 'fine', 66, 70),
      damTicker('Rice, Boro medium', 'বোরো চাল (মাঝারি)', 'medium', 55, 57),
      damTicker('Rice, Boro coarse', 'বোরো চাল (মোটা)', 'coarse', 47, 49),
      tcb('Rice, coarse (Swarna / China IRRI)', 'চাল (মোটা, স্বর্না/চায়না ইরি)', 'coarse', 48, 55, '2026-12-06'),
      tcb('Rice, medium (Paijam / BR-28)', 'চাল (মাঝারি, পাজাম/ব্রি-২৮)', 'medium', 56, 65, '2026-11-29', {
        note: "Not in TCB's 2026-12-06 list; this is the last price TCB published for the item, dated 2026-11-29.",
      }),
      tcb('Rice, fine (Nazirshail / Miniket)', 'চাল (সরু, নাজিরশাইল/মিনিকেট)', 'fine', 70, 90, '2026-11-29', {
        note: "Not in TCB's 2026-12-06 list; this is the last price TCB published for the item, dated 2026-11-29.",
      }),
    ],
    relatedEntries: [],
    excludedEntriesNote: null,
    seasonality: {
      direction: {
        en: 'Two harvests anchor the year: Aman (harvest roughly Nov–Dec) and Boro (harvest roughly Apr–May). Farm-gate paddy prices are seasonally softest right at each harvest and firm through the following months; Dhaka milled-rice wholesale/retail is tracked fortnightly by FPMU (sourced from DAM), confirming the same harvest-dip / lean-season-firm cycle for rice.',
        bn: 'বছরে দুটি ফসল মূল ভিত্তি: আমন (ফসল তোলা মোটামুটি নভেম্বর–ডিসেম্বর) ও বোরো (এপ্রিল–মে)। খামার-পর্যায়ে ধানের দাম প্রতিটা ফসলের সময় সবচেয়ে নরম থাকে, পরের মাসগুলোতে শক্ত হয়; ঢাকার মিলের চালের পাইকারি/খুচরা দাম FPMU পাক্ষিকভাবে অনুসরণ করে (উৎস DAM) — চালের ক্ষেত্রেও একই ফসল-সময়ের পতন / সংকট-মৌসুমে শক্ত হওয়ার চক্র দেখা যায়।',
      },
      verifiedSeries:
        'Medium Boro paddy, harvest-time farm-gate price (BBS Yearbook): Tk 2,559/quintal (2021-22) → Tk 2,792 (2022-23) → Tk 3,130 (2023-24) → Tk 3,312 (2024-25) — a steady year-on-year rise in the harvest-time floor.',
    },
    availabilityNote: {
      en: 'The Aman harvest (Nov–Dec) is arriving now, so milled-rice supply in Dhaka markets is seasonally plentiful.',
      bn: 'আমন ফসল (নভেম্বর–ডিসেম্বর) এখন উঠছে, তাই ঢাকার বাজারে চালের সরবরাহ মৌসুম অনুযায়ী ভালো।',
    },
    demandNow: {
      level: 'moderate',
      note: {
        en: 'Rice is the national staple with steady year-round demand. Right after the Aman harvest, plentiful supply keeps prices seasonally soft even though demand itself does not fall (BBS harvest-cycle pattern).',
        bn: 'চাল জাতীয় প্রধান খাদ্য — সারা বছর চাহিদা স্থির থাকে। আমন ফসলের ঠিক পরে সরবরাহ বেশি থাকায় দাম মৌসুম অনুযায়ী নরম থাকে, যদিও চাহিদা নিজে কমে না (BBS-এর ফসল-চক্র ধরন)।',
      },
    },
    regionalDemand: REGIONAL_BASIS,
    nationalDemand: {
      en: 'Rice demand is nationwide and year-round; the government also buys paddy/rice each season at announced procurement prices (Boro 2026: paddy Tk 36/kg), which supports farm-gate demand in producing districts.',
      bn: 'চালের চাহিদা সারা দেশে সারা বছরই থাকে; সরকারও প্রতি মৌসুমে ঘোষিত সংগ্রহ মূল্যে ধান/চাল কেনে (বোরো ২০২৬: ধান ৩৬ টাকা/কেজি), যা উৎপাদনকারী জেলাগুলোতে খামার-পর্যায়ের চাহিদা ধরে রাখে।',
    },
    importInfo: {
      level: 'low',
      note: {
        en: 'Bangladesh is broadly self-sufficient in rice. The government imports rice only in shortfall years — for example after major floods — to stabilise prices; it is not a routine, every-year import.',
        bn: 'বাংলাদেশ চালে মোটামুটি স্বয়ংসম্পূর্ণ। ঘাটতির বছরেই — যেমন বড় বন্যার পর — দাম স্থিতিশীল রাখতে সরকার চাল আমদানি করে; এটি প্রতি বছরের নিয়মিত আমদানি নয়।',
      },
    },
    exportGroup: null,
    costAnchorAvailable: true,
    dataNotes: [],
    estimateConfig: {
      direction2m: 'up',
      direction3m: 'up',
      band2m: [2, 10],
      band3m: [4, 15],
      confidence: 'medium',
    },
  },
  {
    key: 'paddy',
    nameEn: 'Paddy',
    nameBn: 'ধান',
    imageSlug: 'rice',
    catalogKey: 'rice',
    priceFormNote: {
      en: 'No board price is published for paddy itself: DAM/TCB boards list milled rice only. The only official paddy prices are BBS harvest-time farm-gate prices (annual) and the government procurement prices — see the cost anchors.',
      bn: 'ধান নিজে কোনো বোর্ডে দাম পায় না: DAM/TCB বোর্ডে শুধু মিলের চাল থাকে। ধানের একমাত্র অফিসিয়াল দাম হলো BBS-এর বার্ষিক ফসল-সময়ের farm-gate দাম আর সরকারি সংগ্রহ মূল্য — খরচের অ্যাংকরগুলো দেখুন।',
    },
    priceEntries: [],
    relatedEntries: [],
    excludedEntriesNote: null,
    seasonality: {
      direction: {
        en: 'Two harvests anchor the year: Aman (harvest roughly Nov–Dec) and Boro (harvest roughly Apr–May). Farm-gate paddy prices are seasonally softest right at each harvest and firm through the following months.',
        bn: 'বছরে দুটি ফসল মূল ভিত্তি: আমন (নভেম্বর–ডিসেম্বর) ও বোরো (এপ্রিল–মে)। খামার-পর্যায়ে ধানের দাম প্রতিটা ফসলের সময় সবচেয়ে নরম থাকে, পরের মাসগুলোতে শক্ত হয়।',
      },
      verifiedSeries:
        'Medium Boro paddy, harvest-time farm-gate price (BBS Yearbook): Tk 2,559/quintal (2021-22) → Tk 2,792 (2022-23) → Tk 3,130 (2023-24) → Tk 3,312 (2024-25).',
    },
    availabilityNote: {
      en: 'Aman paddy is being harvested now (Nov–Dec), so farm-gate supply is at its seasonal peak.',
      bn: 'এখন আমন ধান কাটা হচ্ছে (নভেম্বর–ডিসেম্বর), তাই খামার-পর্যায়ে সরবরাহ মৌসুমের সর্বোচ্চে।',
    },
    demandNow: {
      level: 'seasonal',
      note: {
        en: 'At harvest, millers, traders and government procurement centres all buy paddy, but abundant supply keeps farm-gate prices seasonally soft (BBS pattern). Prices typically firm in the months after harvest.',
        bn: 'ফসলের সময় মিলার, ব্যবসায়ী ও সরকারি সংগ্রহ কেন্দ্র সবাই ধান কেনে, কিন্তু সরবরাহ বেশি থাকায় farm-gate দাম মৌসুম অনুযায়ী নরম থাকে (BBS ধরন)। ফসলের পরের মাসগুলোতে দাম সাধারণত শক্ত হয়।',
      },
    },
    regionalDemand: REGIONAL_BASIS,
    nationalDemand: {
      en: 'Government procurement is a major paddy buyer each season (Boro 2026: Tk 36/kg; Aman 2026: Tk 35/kg), alongside rice millers nationwide.',
      bn: 'প্রতি মৌসুমে সরকারি সংগ্রহ ধানের বড় ক্রেতা (বোরো ২০২৬: ৩৬ টাকা/কেজি; আমন ২০২৬: ৩৫ টাকা/কেজি), পাশাপাশি সারা দেশের চালকলগুলোও কেনে।',
    },
    importInfo: {
      level: 'none',
      note: {
        en: 'Paddy itself is not imported at all — whenever rice is imported, it arrives as milled rice. The paddy a farmer sells always comes from domestic harvests.',
        bn: 'ধান নিজে মোটেও আমদানি হয় না — চাল আমদানি হলেও তা আসে মিলের চাল হিসেবে। কৃষকের বিক্রি করা ধান সবসময় দেশের ফসল থেকেই আসে।',
      },
    },
    exportGroup: null,
    costAnchorAvailable: true,
    dataNotes: [],
    estimateConfig: null,
  },
  {
    key: 'wheat',
    nameEn: 'Wheat',
    nameBn: 'গম',
    imageSlug: 'wheat',
    catalogKey: 'wheat',
    priceFormNote: {
      en: 'Wheat grain itself is not priced on the boards used here — they publish only milled atta (wheat flour). The atta prices below are a processed product, shown for reference, not as the wheat-grain price.',
      bn: 'গমের দানা নিজে এখানে ব্যবহৃত বোর্ডগুলোতে দাম পায় না — বোর্ডে শুধু আটা (গমের মিলের পণ্য) থাকে। নিচের আটার দাম প্রক্রিয়াজাত পণ্যের, শুধু রেফারেন্স হিসেবে দেখানো — গমের দানার দাম হিসেবে নয়।',
    },
    priceEntries: [],
    relatedEntries: [
      damBoard('Wheat flour / atta (loose)', 'আটা (খোলা)', 'atta', 'retail', 45, 50, {
        note: 'Wheat is traded on this board only as milled atta; no wheat-grain price is published on the DAM board.',
      }),
      damBoard('Wheat flour / atta (loose)', 'আটা (খোলা)', 'atta', 'wholesale', 39, 44, {
        note: 'Wheat is traded on this board only as milled atta; no wheat-grain price is published on the DAM board.',
      }),
      tcb('Wheat flour / atta (loose)', 'আটা (খোলা)', 'atta', 46, 50, '2026-12-06', {
        note: 'Wheat is represented on the TCB list by milled atta; no wheat-grain price is published.',
      }),
    ],
    excludedEntriesNote: null,
    seasonality: {
      direction: {
        en: 'Wheat is a Rabi crop with a single harvest (roughly Mar–Apr): farm-gate prices are seasonally softest at that harvest and firm later in the year. FPMU\u2019s fortnightly outlook tracks atta (wheat flour) in Dhaka next to rice, giving a current-price cross-check; the yearbook provides the multi-year harvest-time trend only.',
        bn: 'গম রবি ফসল, একটাই ফসল ওঠে (মোটামুটি মার্চ–এপ্রিল): farm-gate দাম ওই ফসলের সময় সবচেয়ে নরম থাকে, বছরের পরে শক্ত হয়। FPMU-এর পাক্ষিক আউটলুক ঢাকায় চালের পাশাপাশি আটার দাম অনুসরণ করে — বর্তমান দামের যাচাই হিসেবে; Yearbook শুধু বহু বছরের ফসল-সময়ের প্রবণতা দেয়।',
      },
      verifiedSeries:
        'BBS Yearbook prints an annual harvest-time wheat price series (Tk/quintal) alongside the other major crops; no wheat figure is quoted here because the research session verified the series\u2019 existence, not its values.',
    },
    availabilityNote: {
      en: 'Local wheat comes from the single Rabi harvest (Mar–Apr); for the rest of the year the market runs on stored and milled stock, priced on the boards as atta.',
      bn: 'স্থানীয় গম আসে একটাই রবি ফসল থেকে (মার্চ–এপ্রিল); বছরের বাকি সময় বাজার চলে মজুত ও মিলের মজুতের ওপর, বোর্ডে যার দাম আটা হিসেবে থাকে।',
    },
    demandNow: {
      level: 'moderate',
      note: {
        en: 'Demand for atta is steady year-round. No wheat-grain demand rating can be verified from the sources used here, because the boards publish atta only.',
        bn: 'আটার চাহিদা সারা বছর স্থির। গমের দানার চাহিদার রেটিং এখানে ব্যবহৃত উৎস থেকে যাচাই করা যায় না, কারণ বোর্ডে শুধু আটাই থাকে।',
      },
    },
    regionalDemand: REGIONAL_BASIS,
    nationalDemand: {
      en: 'Atta is a daily staple across the country; FPMU tracks Dhaka atta prices fortnightly alongside rice as a national food-price indicator.',
      bn: 'আটা সারা দেশের দৈনন্দিন প্রধান খাদ্য; FPMU জাতীয় খাদ্য-দামের সূচক হিসেবে পাক্ষিকভাবে চালের পাশাপাশি ঢাকার আটার দাম অনুসরণ করে।',
    },
    importInfo: {
      level: 'high',
      note: {
        en: 'Bangladesh grows only a small fraction of the wheat it consumes — the large majority is imported every year. That is why local atta prices follow international wheat prices and the exchange rate so closely.',
        bn: 'বাংলাদেশ তার প্রয়োজনীয় গমের খুব সামান্য অংশই নিজে উৎপাদন করে — বেশিরভাগই প্রতি বছর আমদানি হয়। তাই স্থানীয় আটার দাম আন্তর্জাতিক গমের দাম ও ডলারের হারের সঙ্গে এত ঘনিষ্ঠভাবে ওঠানামা করে।',
      },
    },
    exportGroup: null,
    costAnchorAvailable: false,
    dataNotes: [],
    estimateConfig: null,
  },
  {
    key: 'maize',
    nameEn: 'Maize',
    nameBn: 'ভুট্টা',
    imageSlug: 'maize',
    catalogKey: 'maize',
    priceFormNote: {
      en: 'Maize does not appear on any of the price boards fetched for this snapshot (DAM board, DAM portal, TCB list), so no price is shown. Asserting one would mean inventing it.',
      bn: 'এই স্ন্যাপশটের জন্য নেওয়া কোনো বোর্ডেই (DAM বোর্ড, DAM পোর্টাল, TCB তালিকা) ভুট্টা নেই, তাই কোনো দাম দেখানো হয়নি। দাম দেখাতে গেলে বানিয়ে দিতে হতো।',
    },
    priceEntries: [],
    relatedEntries: [],
    excludedEntriesNote: null,
    seasonality: {
      direction: SEASONALITY_GENERAL_PATTERN,
      verifiedSeries:
        'BBS Yearbook prints annual harvest-time prices for nearly all major crops including maize; the research session verified the series\u2019 existence, not its values, so no maize figure is quoted.',
    },
    availabilityNote: {
      en: 'No availability series for maize exists in the verified sources used here.',
      bn: 'এখানে ব্যবহৃত যাচাইকৃত উৎসে ভুট্টার সরবরাহের কোনো ধারাবাহিক তথ্য নেই।',
    },
    demandNow: {
      level: 'seasonal',
      note: {
        en: 'No price or demand series for maize was found in the verified sources used here. This panel will grow as AgroMind accumulates its own dated market history from DAM/TCB boards.',
        bn: 'এখানে ব্যবহৃত যাচাইকৃত উৎসে ভুট্টার দাম বা চাহিদার কোনো ধারাবাহিক তথ্য পাওয়া যায়নি। AgroMind নিজে DAM/TCB বোর্ড থেকে তারিখসহ বাজার-ইতিহাস জমাতে থাকলে এই প্যানেল বাড়বে।',
      },
    },
    regionalDemand: REGIONAL_BASIS,
    nationalDemand: {
      en: 'No verified national demand figure for maize exists in the sources used here; none is asserted.',
      bn: 'এখানে ব্যবহৃত উৎসে ভুট্টার জাতীয় চাহিদার যাচাইকৃত কোনো সংখ্যা নেই; তাই কিছু দাবি করা হয়নি।',
    },
    importInfo: {
      level: 'partial',
      note: {
        en: 'Domestic maize production has grown strongly with poultry and livestock-feed demand and now covers most of the need; imports still fill the gap in tight years.',
        bn: 'পোল্ট্রি ও পশুখাদ্যের চাহিদায় দেশে ভুট্টার উৎপাদন অনেক বেড়েছে এবং এখন বেশিরভাগ চাহিদাই মেটে; তবে সংকটের বছরগুলোতে ঘাটতি পূরণে আমদানি হয়।',
      },
    },
    exportGroup: null,
    costAnchorAvailable: false,
    dataNotes: [],
    estimateConfig: null,
  },
  {
    key: 'lentil',
    nameEn: 'Lentil (masur)',
    nameBn: 'মসুর ডাল',
    imageSlug: 'lentil',
    catalogKey: 'lentil',
    priceFormNote: null,
    priceEntries: [
      damBoard('Lentil, coarse grain (masur)', 'মসুর ডাল (মোটা)', 'main', 'retail', 85, 100, { headline: true }),
      damBoard('Lentil, coarse grain (masur)', 'মসুর ডাল (মোটা)', 'main', 'wholesale', 76, 80),
      tcb('Lentil, bold grain (masur)', 'মসুর ডাল (বড় দানা)', 'main', 90, 100, '2026-12-06'),
    ],
    relatedEntries: [],
    excludedEntriesNote: null,
    seasonality: {
      direction: SEASONALITY_GENERAL_PATTERN,
      verifiedSeries:
        'World Bank Real Time Food Prices (Bangladesh) tracks lentils monthly across 119 markets (Jan 2007 – Nov 2026), but those values are machine-learning estimates, not measured prices, so they are not quoted as prices here. BBS Yearbook prints the annual harvest-time lentil series.',
    },
    availabilityNote: {
      en: 'Lentil is a Rabi pulse harvested around Feb–Mar; until then the market runs on stored and imported stock.',
      bn: 'মসুর রবি ডাল, ফসল ওঠে মোটামুটি ফেব্রুয়ারি–মার্চে; তার আগ পর্যন্ত বাজার চলে মজুত ও আমদানি করা মজুতের ওপর।',
    },
    demandNow: {
      level: 'moderate',
      note: {
        en: 'Pulses have steady year-round demand as a daily protein staple. Following the BBS harvest-cycle pattern, prices typically soften as the Rabi pulse harvest (Feb–Mar) approaches.',
        bn: 'ডাল দৈনন্দিন প্রোটিনের প্রধান উৎস হিসেবে সারা বছর স্থির চাহিদা থাকে। BBS-এর ফসল-চক্র ধরন অনুযায়ী রবি ডালের ফসল (ফেব্রুয়ারি–মার্চ) এগিয়ে এলে দাম সাধারণত নরম হয়।',
      },
    },
    regionalDemand: REGIONAL_BASIS,
    nationalDemand: {
      en: 'Lentil demand is nationwide and steady; it is one of the few foods with a long monthly price record (World Bank RTFP, estimate-based), reflecting its staple status.',
      bn: 'মসুরের চাহিদা সারা দেশে স্থির; অল্প কয়েকটি খাদ্যের একটি যার দীর্ঘ মাসিক দাম-রেকর্ড আছে (World Bank RTFP, অনুমান-ভিত্তিক) — যা এর প্রধান-খাদ্য মর্যাদাই দেখায়।',
    },
    importInfo: {
      level: 'high',
      note: {
        en: 'Pulses are among Bangladesh\'s major food imports — a large share of the lentils eaten here is imported, mainly from Canada and Australia, so retail lentil prices track import prices closely.',
        bn: 'ডাল বাংলাদেশের প্রধান খাদ্য-আমদানিগুলোর একটি — এখানে খাওয়া মসুর ডালের বড় অংশই আমদানি হয়, প্রধানত কানাডা ও অস্ট্রেলিয়া থেকে; তাই খুচরা দাম আমদানি দামের সঙ্গে ঘনিষ্ঠভাবে ওঠানামা করে।',
      },
    },
    exportGroup: null,
    costAnchorAvailable: false,
    dataNotes: [],
    estimateConfig: {
      direction2m: 'down',
      direction3m: 'down',
      band2m: [-10, 0],
      band3m: [-12, 2],
      confidence: 'low',
    },
  },
  {
    key: 'mungbean',
    nameEn: 'Mungbean (mug dal)',
    nameBn: 'মুগ ডাল',
    imageSlug: 'mungbean',
    catalogKey: 'mungbean',
    priceFormNote: null,
    priceEntries: [
      damBoard('Mungbean (mug dal, coarse)', 'মুগ ডাল (মোটা)', 'main', 'retail', 148, 150, { headline: true }),
      damBoard('Mungbean (mug dal, coarse)', 'মুগ ডাল (মোটা)', 'main', 'wholesale', 140, 146),
      damTicker('Mungbean (mug dal)', 'মুগ ডাল', 'main', 122, 128),
      tcb('Mungbean (mug dal)', 'মুগ ডাল', 'main', 130, 170, '2026-12-06'),
    ],
    relatedEntries: [],
    excludedEntriesNote: null,
    seasonality: {
      direction: SEASONALITY_GENERAL_PATTERN,
      verifiedSeries: null,
    },
    availabilityNote: {
      en: 'Mungbean is harvested in the Rabi/Kharif windows; between harvests the market runs on stored stock, and board ranges can be wide (TCB showed Tk 130–170/kg on 2026-12-06).',
      bn: 'মুগ ওঠে রবি/খরিফ মৌসুমে; ফসলের মাঝের সময় বাজার চলে মজুতের ওপর, আর বোর্ডের পরিসর বড় হতে পারে (TCB ২০২৬-১২-০৬ তারিখে দেখিয়েছে ১৩০–১৭০ টাকা/কেজি)।',
    },
    demandNow: {
      level: 'moderate',
      note: {
        en: 'Mung dal is a premium pulse with steady demand; following the BBS harvest-cycle pattern, prices typically soften around pulse harvests and firm as stocks draw down.',
        bn: 'মুগ ডাল প্রিমিয়াম ডাল — চাহিদা স্থির থাকে; BBS-এর ফসল-চক্র ধরন অনুযায়ী ডালের ফসলের সময় দাম সাধারণত নরম হয়, মজুত কমলে শক্ত হয়।',
      },
    },
    regionalDemand: REGIONAL_BASIS,
    nationalDemand: {
      en: 'Demand is nationwide and steady, with mung dal priced at a premium over masur in both DAM and TCB lists.',
      bn: 'চাহিদা সারা দেশে স্থির; DAM ও TCB দুই তালিকাতেই মুগ ডালের দাম মসুরের চেয়ে বেশি থাকে।',
    },
    importInfo: {
      level: 'partial',
      note: {
        en: 'Part of the mungbean supply is imported — including from Myanmar and Australia — especially in years when the local harvest falls short.',
        bn: 'মুগ ডালের সরবরাহের একটি অংশ আমদানি হয় — মিয়ানমার ও অস্ট্রেলিয়াসহ — বিশেষ করে যেসব বছর স্থানীয় ফলন কম হয়।',
      },
    },
    exportGroup: null,
    costAnchorAvailable: false,
    dataNotes: [],
    estimateConfig: {
      direction2m: 'down',
      direction3m: 'down',
      band2m: [-10, 0],
      band3m: [-12, 2],
      confidence: 'low',
    },
  },
];

MARKET_CROPS.push(
  {
    key: 'potato',
    nameEn: 'Potato',
    nameBn: 'আলু',
    imageSlug: 'potato',
    catalogKey: 'potato',
    priceFormNote: null,
    priceEntries: [
      damBoard('Potato', 'আলু', 'main', 'retail', 25, 30, { headline: true }),
      damBoard('Potato', 'আলু', 'main', 'wholesale', 14, 18),
      tcb('Potato', 'আলু', 'main', 25, 30, '2026-11-29', {
        note: "Not in TCB's 2026-12-06 list; this is the last price TCB published for the item, dated 2026-11-29.",
      }),
    ],
    relatedEntries: [],
    excludedEntriesNote: null,
    seasonality: {
      direction: {
        en: 'Potato is harvested in winter (roughly Jan–Feb). Prices are seasonally lowest at harvest and rise through the rest of the year as stored stocks are drawn down — the widest seasonal swing among the crops covered here. The DAM board (Dhaka retail Tk 25–30/kg on 2026-12-24) sits in the pre-harvest part of that cycle.',
        bn: 'আলু ওঠে শীতে (মোটামুটি জানুয়ারি–ফেব্রুয়ারি)। দাম ফসলের সময় মৌসুম অনুযায়ী সবচেয়ে কম থাকে, বছরের বাকি সময় মজুত কমতে থাকলে বাড়ে — এখানে আলোচিত ফসলগুলোর মধ্যে সবচেয়ে বড় মৌসুমি ওঠানামা। DAM বোর্ড (২০২৬-১২-২৪ তারিখে ঢাকায় খুচরা ২৫–৩০ টাকা/কেজি) এই চক্রের ফসল-পূর্ব অংশে পড়ে।',
      },
      verifiedSeries:
        'BBS Yearbook prints an annual harvest-time potato price series (Tk/quintal) with a multi-year back series; values not quoted here (existence verified, values not).',
    },
    availabilityNote: {
      en: 'The winter harvest (Jan–Feb) has not yet arrived; the market is supplied from cold-storage stocks, which are drawing down.',
      bn: 'শীতের ফসল (জানুয়ারি–ফেব্রুয়ারি) এখনো আসেনি; বাজারে সরবরাহ আসছে হিমাগারের মজুত থেকে, যা কমে আসছে।',
    },
    demandNow: {
      level: 'high',
      note: {
        en: 'Potato is a daily staple vegetable, and with the harvest still weeks away and stored stocks drawing down, prices are seasonally firm (BBS pattern). Expect the sharpest softening right at the winter harvest.',
        bn: 'আলু দৈনন্দিন প্রধান সবজি; ফসলের এখনো কয়েক সপ্তাহ বাকি আর মজুত কমে আসায় দাম মৌসুম অনুযায়ী শক্ত আছে (BBS ধরন)। শীতের ফসলের সময়ই সবচেয়ে বেশি নরম হওয়া আশা করা যায়।',
      },
    },
    regionalDemand: REGIONAL_BASIS,
    nationalDemand: {
      en: 'Potato demand is nationwide and year-round; cold-storage capacity in producing districts decides how much of the harvest reaches later months.',
      bn: 'আলুর চাহিদা সারা দেশে সারা বছর থাকে; উৎপাদনকারী জেলাগুলোর হিমাগার ধারণক্ষমতাই ঠিক করে ফসলের কতটা পরের মাসগুলোতে পৌঁছাবে।',
    },
    importInfo: {
      level: 'none',
      note: {
        en: 'Bangladesh grows more potatoes than it eats and exports the surplus — there is no import need for table potatoes.',
        bn: 'বাংলাদেশ খাওয়ার চেয়ে বেশি আলু উৎপাদন করে এবং উদ্বৃত্ত রপ্তানি করে — খাওয়ার আলুর কোনো আমদানির প্রয়োজন নেই।',
      },
    },
    exportGroup: 'vegetables',
    costAnchorAvailable: false,
    dataNotes: [],
    estimateConfig: {
      direction2m: 'down',
      direction3m: 'down',
      band2m: [-25, -8],
      band3m: [-30, -10],
      confidence: 'medium',
    },
  },
  {
    key: 'onion',
    nameEn: 'Onion (local)',
    nameBn: 'পেঁয়াজ (দেশি)',
    imageSlug: 'onion',
    catalogKey: 'onion',
    priceFormNote: null,
    priceEntries: [
      damBoard('Onion (local)', 'পেঁয়াজ (দেশি)', 'main', 'retail', 40, 60, { headline: true }),
      damBoard('Onion (local)', 'পেঁয়াজ (দেশি)', 'main', 'wholesale', 25, 45),
      damTicker('Onion (local)', 'পেঁয়াজ (দেশি)', 'main', 60, 64),
      tcb('Onion (local)', 'পেঁয়াজ (দেশি)', 'main', 50, 65, '2026-12-06'),
    ],
    relatedEntries: [],
    excludedEntriesNote: null,
    seasonality: {
      direction: {
        en: 'Onion is harvested in late winter–spring (roughly Feb–Apr). Prices are seasonally softest just after harvest and characteristically climb through the monsoon and autumn as local stocks run down — the DAM Dhaka retail board shows Tk 40–60/kg on 2026-12-24. Year-to-year levels vary sharply with harvest size and imports, so only direction, not magnitude, should be inferred.',
        bn: 'পেঁয়াজ ওঠে শীতের শেষ থেকে বসন্তে (মোটামুটি ফেব্রুয়ারি–এপ্রিল)। দাম ফসলের ঠিক পরে সবচেয়ে নরম থাকে, বর্ষা ও শরৎজুড়ে স্থানীয় মজুত ফুরিয়ে এলে বাড়তে থাকে — DAM-এর ঢাকা খুচরা বোর্ডে ২০২৬-১২-২৪ তারিখে দাম ৪০–৬০ টাকা/কেজি। বছরভেদে মাত্রা ফসলের আকার ও আমদানির ওপর তীব্রভাবে বদলায়, তাই শুধু দিকই অনুমান করা উচিত, পরিমাণ নয়।',
      },
      verifiedSeries:
        'BBS Yearbook prints an annual harvest-time onion price series (Tk/quintal) with a multi-year back series; values not quoted here (existence verified, values not).',
    },
    availabilityNote: {
      en: 'Local onion stocks from the last harvest are running down; the next harvest is due Feb–Apr.',
      bn: 'গত ফসলের স্থানীয় পেঁয়াজের মজুত ফুরিয়ে আসছে; পরের ফসল ফেব্রুয়ারি–এপ্রিলে আসবে।',
    },
    demandNow: {
      level: 'high',
      note: {
        en: 'Onion is an everyday cooking essential. With local stocks low before the Feb–Apr harvest, the DAM board shows Tk 40–60/kg retail on 2026-12-24.',
        bn: 'পেঁয়াজ প্রতিদিনের রান্নার অপরিহার্য উপকরণ। ফেব্রুয়ারি–এপ্রিলের ফসলের আগে স্থানীয় মজুত কম থাকায় DAM বোর্ডে ২০২৬-১২-২৪ তারিখে খুচরা দাম ৪০–৬০ টাকা/কেজি।',
      },
    },
    regionalDemand: REGIONAL_BASIS,
    nationalDemand: {
      en: 'Demand is nationwide and inelastic for this essential; year-to-year price levels vary sharply with harvest size and imports (BBS/snapshot notes).',
      bn: 'এই অপরিহার্য পণ্যের চাহিদা সারা দেশে এবং অনমনীয়; বছরভেদে দামের মাত্রা ফসলের আকার ও আমদানির ওপর তীব্রভাবে বদলায় (BBS/স্ন্যাপশট নোট)।',
    },
    importInfo: {
      level: 'partial',
      note: {
        en: 'The local harvest covers most of the year, but onions are regularly imported — mainly from India — in the lean season and whenever local prices spike.',
        bn: 'স্থানীয় ফসল বছরের বেশিরভাগ সময় চাহিদা মেটায়, তবে সংকটের মৌসুমে এবং স্থানীয় দাম হঠাৎ বেড়ে গেলে নিয়মিত পেঁয়াজ আমদানি হয় — প্রধানত ভারত থেকে।',
      },
    },
    exportGroup: null,
    costAnchorAvailable: false,
    dataNotes: [
      {
        en: 'The DAM board dated 2026-12-24 also lists a Murikata onion variant at Tk 35–50/kg retail and Tk 26–35/kg wholesale; the headline entry above is the local (দেশী) onion.',
        bn: '২০২৬-১২-২৪ তারিখের DAM বোর্ডে মুড়িকাটা পেঁয়াজও আছে — খুচরা ৩৫–৫০ টাকা/কেজি, পাইকারি ২৬–৩৫ টাকা/কেজি; উপরের প্রধান এন্ট্রিটি দেশি পেঁয়াজের।',
      },
    ],
    estimateConfig: {
      direction2m: 'mixed',
      direction3m: 'mixed',
      band2m: [-5, 12],
      band3m: [-20, 5],
      confidence: 'medium',
    },
  },
  {
    key: 'mustard',
    nameEn: 'Mustard',
    nameBn: 'সরিষা',
    imageSlug: 'mustard',
    catalogKey: 'mustard',
    priceFormNote: {
      en: 'Mustard seed itself is not priced on the boards used here — they publish only mustard OIL (the processed product). The oil prices below are shown for reference, not as the seed price a farmer receives.',
      bn: 'সরিষার বীজ নিজে এখানে ব্যবহৃত বোর্ডগুলোতে দাম পায় না — বোর্ডে শুধু সরিষার তেল (প্রক্রিয়াজাত পণ্য) থাকে। নিচের তেলের দাম শুধু রেফারেন্স — কৃষক বীজের যে দাম পান, তা নয়।',
    },
    priceEntries: [],
    relatedEntries: [
      {
        item: 'Mustard oil (loose)',
        itemBn: 'সরিষার তেল (খোলা)',
        group: 'oil',
        priceLow: 198,
        priceHigh: 216,
        currency: 'BDT',
        unit: 'litre',
        market: 'Dhaka',
        marketLevel: 'retail',
        source: DAM_BOARD,
        sourceUrl: DAM_BOARD_URL,
        priceDate: '2026-12-24',
        retrievedAt: RETRIEVED,
        note: 'Mustard appears on the DAM board only as mustard OIL (the processed product). No mustard-seed price is published on the fetched boards.',
      },
      {
        item: 'Mustard oil (loose)',
        itemBn: 'সরিষার তেল (খোলা)',
        group: 'oil',
        priceLow: 182,
        priceHigh: 203,
        currency: 'BDT',
        unit: 'litre',
        market: 'Dhaka',
        marketLevel: 'wholesale',
        source: DAM_BOARD,
        sourceUrl: DAM_BOARD_URL,
        priceDate: '2026-12-24',
        retrievedAt: RETRIEVED,
        note: 'Mustard appears on the DAM board only as mustard OIL (the processed product). No mustard-seed price is published on the fetched boards.',
      },
    ],
    excludedEntriesNote: null,
    seasonality: {
      direction: {
        en: 'Mustard is a Rabi oilseed harvested in mid-winter (roughly Jan–Feb): seed prices are seasonally softest at harvest and firm as crusher demand works through the stored crop later in the year.',
        bn: 'সরিষা রবি তৈলবীজ, ফসল ওঠে শীতের মাঝামাঝি (মোটামুটি জানুয়ারি–ফেব্রুয়ারি): বীজের দাম ফসলের সময় সবচেয়ে নরম থাকে, বছরের পরে মজুত ফসল ধরে ক্রাশারদের চাহিদা চলতে থাকলে শক্ত হয়।',
      },
      verifiedSeries:
        'BBS Yearbook prints an annual harvest-time mustard price series (Tk/quintal) among the major crops; values not quoted here (existence verified, values not). Current consumer-level reference in this snapshot is mustard OIL (DAM Dhaka retail Tk 198–216/litre, 2026-12-24) — a processed product, not the seed price a farmer receives.',
    },
    availabilityNote: {
      en: 'The new mustard harvest arrives in Jan–Feb; until then the market runs on stored seed and oil stocks.',
      bn: 'নতুন সরিষার ফসল জানুয়ারি–ফেব্রুয়ারিতে আসবে; তার আগ পর্যন্ত বাজার চলে মজুত বীজ ও তেলের ওপর।',
    },
    demandNow: {
      level: 'seasonal',
      note: {
        en: 'Seed demand comes from oil crushers and is strongest after harvest when crushers buy in the new crop; only oil prices are published on the boards, so no seed-demand rating beyond this pattern can be verified.',
        bn: 'বীজের চাহিদা আসে তেল-ক্রাশারদের কাছ থেকে, ফসলের পরে নতুন ফসল কেনার সময় সবচেয়ে শক্ত থাকে; বোর্ডে শুধু তেলের দামই থাকে, তাই এই ধরনের বাইরে বীজের চাহিদার রেটিং যাচাই করা যায় না।',
      },
    },
    regionalDemand: REGIONAL_BASIS,
    nationalDemand: {
      en: 'Mustard oil is a traditional cooking oil nationwide; EPB also records oilseeds among export product groups (US$24.06M in FY2024-25).',
      bn: 'সরিষার তেল সারা দেশের ঐতিহ্যবাহী রান্নার তেল; EPB রপ্তানি পণ্য-গ্রুপের মধ্যেও তৈলবীজ রাখে (২০২৪-২৫ অর্থবছরে US$24.06M)।',
    },
    importInfo: {
      level: 'partial',
      note: {
        en: 'Mustard seed itself is mostly grown locally, but Bangladesh\'s edible-oil supply as a whole depends heavily on imported soybean and palm oil — and those import prices strongly influence what farmers receive for mustard seed.',
        bn: 'সরিষার বীজ বেশিরভাগই দেশে উৎপন্ন হয়, তবে বাংলাদেশের মোট ভোজ্যতেলের সরবরাহ আমদানি করা সয়াবিন ও পাম তেলের ওপর বেশি নির্ভরশীল — আর সেই আমদানি দামই কৃষকের সরিষার দামে বড় প্রভাব ফেলে।',
      },
    },
    exportGroup: 'oilseeds',
    costAnchorAvailable: false,
    dataNotes: [],
    estimateConfig: null,
  },
  {
    key: 'jute',
    nameEn: 'Jute',
    nameBn: 'পাট',
    imageSlug: 'jute',
    catalogKey: null,
    priceFormNote: {
      en: 'Jute does not appear on the DAM/TCB boards fetched for this snapshot, so no current price is shown. BBS publishes an annual harvest-time jute price series (see seasonality).',
      bn: 'এই স্ন্যাপশটের জন্য নেওয়া DAM/TCB বোর্ডে পাট নেই, তাই বর্তমান দাম দেখানো হয়নি। BBS বার্ষিক ফসল-সময়ের পাটের দামের ধারাবাহিক তথ্য প্রকাশ করে (মৌসুমি ধরন দেখুন)।',
    },
    priceEntries: [],
    relatedEntries: [],
    excludedEntriesNote: null,
    seasonality: {
      direction: {
        en: 'BBS harvest-time prices for tossa jute moved Tk 7,590/quintal (2021-22) → 7,125 (2022-23) → 6,302 (2023-24) → 7,225 (2024-25): unlike paddy, jute\u2019s harvest price fell for two years before recovering — the seasonal/trend direction is crop-specific and must not be extrapolated from one crop to another.',
        bn: 'BBS-এর ফসল-সময়ের দামে তোসা পাট গেছে ৭,৫৯০ টাকা/কুইন্টাল (২০২১-২২) → ৭,১২৫ (২০২২-২৩) → ৬,৩০২ (২০২৩-২৪) → ৭,২২৫ (২০২৪-২৫): ধানের মতো নয় — পাটের ফসল-সময়ের দাম দুই বছর কমে তারপর ফিরেছে। মৌসুমি/প্রবণতার দিক ফসলভেদে আলাদা, এক ফসল থেকে আরেকটায় টানা যায় না।',
      },
      verifiedSeries:
        'Tossa jute, harvest-time, Tk/quintal (BBS Yearbook): 7,590 (2021-22) → 7,125 (2022-23) → 6,302 (2023-24) → 7,225 (2024-25).',
    },
    availabilityNote: {
      en: 'Jute is a Kharif fibre crop; raw jute trades through local buyers and mills rather than the daily food-price boards.',
      bn: 'পাট খরিফ আঁশজাত ফসল; কাঁচা পাট দৈনিক খাদ্য-দামের বোর্ডে নয়, স্থানীয় ক্রেতা ও মিলের মাধ্যমে লেনদেন হয়।',
    },
    demandNow: {
      level: 'seasonal',
      note: {
        en: 'Demand comes from jute mills and exporters; the BBS series shows the harvest price recovering in 2024-25 after two softer years. No daily demand rating can be verified from the boards used here.',
        bn: 'চাহিদা আসে পাটকল ও রপ্তানিকারকদের কাছ থেকে; BBS ধারাবাহিক তথ্যে দেখা যায় দুই নরম বছরের পর ২০২৪-২৫-এ ফসলের দাম ফিরেছে। এখানে ব্যবহৃত বোর্ড থেকে দৈনিক চাহিদার রেটিং যাচাই করা যায় না।',
      },
    },
    regionalDemand: REGIONAL_BASIS,
    nationalDemand: {
      en: 'Jute is one of Bangladesh\u2019s signature export earners: jute & jute goods were ≈ US$820M in FY2024-25 (EPB), reported separately from agricultural products.',
      bn: 'পাট বাংলাদেশের অন্যতম স্বাক্ষর রপ্তানি আয়ের উৎস: পাট ও পাটজাত পণ্য ২০২৪-২৫ অর্থবছরে ≈ US$820M (EPB), কৃষিপণ্য থেকে আলাদাভাবে হিসাব করা হয়।',
    },
    importInfo: {
      level: 'none',
      note: {
        en: 'Bangladesh is one of the world\'s leading jute producers and a major exporter of raw jute — there is no import need.',
        bn: 'বাংলাদেশ বিশ্বের অন্যতম শীর্ষ পাট উৎপাদক এবং কাঁচা পাটের বড় রপ্তানিকারক — আমদানির কোনো প্রয়োজন নেই।',
      },
    },
    exportGroup: 'jute',
    costAnchorAvailable: false,
    dataNotes: [],
    estimateConfig: null,
  },
  {
    key: 'brinjal',
    nameEn: 'Brinjal',
    nameBn: 'বেগুন',
    imageSlug: 'brinjal',
    catalogKey: null,
    priceFormNote: null,
    priceEntries: [
      damBoard('Brinjal', 'বেগুন', 'main', 'retail', 80, 120, { headline: true }),
      damBoard('Brinjal', 'বেগুন', 'main', 'wholesale', 70, 100),
      tcb('Brinjal', 'বেগুন', 'main', 80, 100, '2026-12-06'),
    ],
    relatedEntries: [],
    excludedEntriesNote: null,
    seasonality: {
      direction: SEASONALITY_GENERAL_PATTERN,
      verifiedSeries: null,
    },
    availabilityNote: {
      en: 'Brinjal is grown and harvested in repeated cycles through the year; as a perishable vegetable, Dhaka supply and prices can move within days.',
      bn: 'বেগুন সারা বছর বারবার চক্রে চাষ ও তোলা হয়; পচনশীল সবজি বলে ঢাকার সরবরাহ ও দাম কয়েক দিনের মধ্যেই বদলাতে পারে।',
    },
    demandNow: {
      level: 'moderate',
      note: {
        en: 'Brinjal is an everyday vegetable with steady urban demand; board ranges are wide (DAM retail Tk 80–120/kg on 2026-12-24) because quality and daily supply vary. No BBS crop-specific seasonal series is quoted for brinjal in the sources used.',
        bn: 'বেগুন প্রতিদিনের সবজি — শহুরে চাহিদা স্থির; মান ও দৈনিক সরবরাহ বদলায় বলে বোর্ডের পরিসর বড় (DAM খুচরা ৮০–১২০ টাকা/কেজি, ২০২৬-১২-২৪)। ব্যবহৃত উৎসে বেগুনের জন্য BBS-এর আলাদা মৌসুমি ধারাবাহিক তথ্য উদ্ধৃত হয়নি।',
      },
    },
    regionalDemand: REGIONAL_BASIS,
    nationalDemand: {
      en: 'Demand is nationwide as a daily vegetable; vegetables as a group earned US$81.12M in exports in FY2024-25 (EPB).',
      bn: 'দৈনন্দিন সবজি হিসেবে চাহিদা সারা দেশে; সবজি গ্রুপ হিসেবে ২০২৪-২৫ অর্থবছরে রপ্তানি আয় US$81.12M (EPB)।',
    },
    importInfo: {
      level: 'none',
      note: {
        en: 'Brinjal is highly perishable and is grown and eaten locally throughout the year — imports are negligible.',
        bn: 'বেগুন অত্যন্ত পচনশীল এবং সারা বছর স্থানীয়ভাবে উৎপন্ন ও খাওয়া হয় — আমদানি নগণ্য।',
      },
    },
    exportGroup: 'vegetables',
    costAnchorAvailable: false,
    dataNotes: [],
    estimateConfig: {
      direction2m: 'flat',
      direction3m: 'flat',
      band2m: [-15, 15],
      band3m: [-15, 15],
      confidence: 'low',
    },
  },
  {
    key: 'chilli',
    nameEn: 'Green chilli',
    nameBn: 'কাঁচা মরিচ',
    imageSlug: 'red-chilli',
    catalogKey: null,
    priceFormNote: null,
    priceEntries: [
      damBoard('Green chilli', 'কাঁচা মরিচ', 'main', 'retail', 70, 120, { headline: true }),
      damBoard('Green chilli', 'কাঁচা মরিচ', 'main', 'wholesale', 50, 70),
      tcb('Green chilli', 'কাঁচা মরিচ', 'main', 50, 120, '2026-12-06'),
    ],
    relatedEntries: [],
    excludedEntriesNote: {
      en: 'One DAM portal ticker figure for green chilli (Tk 218–237/kg, captured 2026-12-07) is NOT shown: it sits far above both the DAM daily board and the TCB list for the same period and is treated as an outlier pending re-check.',
      bn: 'কাঁচা মরিচের একটি DAM পোর্টাল টিকার সংখ্যা (২১৮–২৩৭ টাকা/কেজি, নেওয়া ২০২৬-১২-০৭) দেখানো হয়নি: একই সময়ের DAM দৈনিক বোর্ড ও TCB তালিকার চেয়ে তা অনেক বেশি, পুনরায় যাচাই না হওয়া পর্যন্ত এটিকে বিচ্ছিন্ন (outlier) ধরা হয়েছে।',
    },
    seasonality: {
      direction: SEASONALITY_GENERAL_PATTERN,
      verifiedSeries: null,
    },
    availabilityNote: {
      en: 'Green chilli is highly perishable and its supply swings quickly with weather and harvest flushes — the published boards themselves show very wide ranges.',
      bn: 'কাঁচা মরিচ খুব পচনশীল, আবহাওয়া ও ফসলের ঢেউয়ে এর সরবরাহ দ্রুত ওঠানামা করে — প্রকাশিত বোর্ডগুলোতেই পরিসর অনেক বড় দেখা যায়।',
    },
    demandNow: {
      level: 'seasonal',
      note: {
        en: 'Green chilli is an everyday essential but famously volatile: the verified boards range from Tk 70–120 (DAM, 24 Dec) to Tk 50–120 (TCB, 6 Dec) per kg. Treat any single figure with caution.',
        bn: 'কাঁচা মরিচ প্রতিদিনের অপরিহার্য হলেও কুখ্যাতভাবে অস্থির: যাচাইকৃত বোর্ডে পরিসর ৭০–১২০ টাকা (DAM, ২৪ ডিসেম্বর) থেকে ৫০–১২০ টাকা (TCB, ৬ ডিসেম্বর) প্রতি কেজি। যেকোনো একক সংখ্যা সতর্কভাবে নিন।',
      },
    },
    regionalDemand: REGIONAL_BASIS,
    nationalDemand: {
      en: 'Demand is nationwide and steady for this daily essential; prices, not demand, are what swing. Vegetables as a group earned US$81.12M in exports in FY2024-25 (EPB).',
      bn: 'এই দৈনন্দিন অপরিহার্য পণ্যের চাহিদা সারা দেশে স্থির; ওঠানামা করে দাম, চাহিদা নয়। সবজি গ্রুপ হিসেবে ২০২৪-২৫ অর্থবছরে রপ্তানি আয় US$81.12M (EPB)।',
    },
    importInfo: {
      level: 'partial',
      note: {
        en: 'Green chilli is supplied locally, but dried chilli is imported in significant quantities in some years — mainly from India and China — especially when local prices rise.',
        bn: 'কাঁচা মরিচ স্থানীয়ভাবেই মেলে, তবে শুকনো মরিচ কোনো কোনো বছর উল্লেখযোগ্য পরিমাণে আমদানি হয় — প্রধানত ভারত ও চীন থেকে — বিশেষ করে স্থানীয় দাম বেড়ে গেলে।',
      },
    },
    exportGroup: 'vegetables',
    costAnchorAvailable: false,
    dataNotes: [],
    estimateConfig: {
      direction2m: 'mixed',
      direction3m: 'mixed',
      band2m: [-25, 25],
      band3m: [-25, 25],
      confidence: 'low',
    },
  },
  {
    key: 'tomato',
    nameEn: 'Tomato',
    nameBn: 'টমেটো',
    imageSlug: 'tomato',
    catalogKey: 'tomato',
    priceFormNote: {
      en: 'Tomato was not on the DAM homepage board or the TCB list fetched for this snapshot, so no price is shown. Asserting one would mean inventing it.',
      bn: 'এই স্ন্যাপশটের জন্য নেওয়া DAM হোমপেজ বোর্ড বা TCB তালিকায় টমেটো ছিল না, তাই কোনো দাম দেখানো হয়নি। দাম দেখাতে গেলে বানিয়ে দিতে হতো।',
    },
    priceEntries: [],
    relatedEntries: [],
    excludedEntriesNote: null,
    seasonality: {
      direction: SEASONALITY_GENERAL_PATTERN,
      verifiedSeries: null,
    },
    availabilityNote: {
      en: 'Tomato is mainly a winter (Rabi) vegetable in Bangladesh; the main harvest arrives in the winter months. No board price was captured for this snapshot.',
      bn: 'টমেটো বাংলাদেশে মূলত শীতের (রবি) সবজি; প্রধান ফসল শীতের মাসগুলোতে আসে। এই স্ন্যাপশটে কোনো বোর্ড-দাম ধরা পড়েনি।',
    },
    demandNow: {
      level: 'seasonal',
      note: {
        en: 'Demand is steady as a daily vegetable, but no price or demand figure for tomato is asserted here because it was absent from every board fetched.',
        bn: 'দৈনন্দিন সবজি হিসেবে চাহিদা স্থির, কিন্তু নেওয়া প্রতিটা বোর্ডে টমেটো না থাকায় এখানে টমেটোর দাম বা চাহিদার কোনো সংখ্যা দাবি করা হয়নি।',
      },
    },
    regionalDemand: REGIONAL_BASIS,
    nationalDemand: {
      en: 'Demand is nationwide as a daily vegetable; vegetables as a group earned US$81.12M in exports in FY2024-25 (EPB).',
      bn: 'দৈনন্দিন সবজি হিসেবে চাহিদা সারা দেশে; সবজি গ্রুপ হিসেবে ২০২৪-২৫ অর্থবছরে রপ্তানি আয় US$81.12M (EPB)।',
    },
    importInfo: {
      level: 'low',
      note: {
        en: 'Tomatoes are seasonal and highly perishable; nearly all supply is domestic, with only small off-season imports in some years.',
        bn: 'টমেটো মৌসুমি ও অত্যন্ত পচনশীল; প্রায় পুরো সরবরাহই দেশীয়, কোনো কোনো বছর অফ-সিজনে সামান্য আমদানি হয় মাত্র।',
      },
    },
    exportGroup: 'vegetables',
    costAnchorAvailable: false,
    dataNotes: [],
    estimateConfig: null,
  },
);

export interface MarketEstimateHorizon {
  monthsAhead: 2 | 3;
  direction: EstimateDirection;
  /** Indicative price band (BDT per `unit`), rounded to the nearest Tk 5. */
  low: number;
  high: number;
  unit: string;
}

export interface MarketEstimate {
  isEstimate: true;
  basePrice: {
    low: number;
    high: number;
    unit: string;
    marketLevel: MarketLevel;
    market: string;
    priceDate: string;
    source: string;
  };
  horizons: MarketEstimateHorizon[];
  /** Band assumptions, in percent, after wholesale–retail spread widening. */
  appliedBands: { band2m: [number, number]; band3m: [number, number] };
  methodNote: string;
  confidence: EstimateConfidence;
  seasonalBasis: string;
}

export interface MarketLatestPrice {
  item: string;
  itemBn: string;
  low: number;
  high: number;
  currency: 'BDT';
  unit: string;
  market: string;
  marketLevel: MarketLevel;
  priceDate: string;
  source: string;
  sourceUrl: string;
}

export interface MarketCropSummary {
  key: string;
  nameEn: string;
  nameBn: string;
  imageSlug: string | null;
  catalogKey: string | null;
  /** Headline (retail) board price — kept for existing consumers. */
  latestPrice: MarketLatestPrice | null;
  /**
   * Retail (খুচরা) and wholesale (পাইকারি) prices for the SAME headline
   * board item, each labelled with source/date/unit/level. Either is
   * null when the published boards carry no such price — never invented
   * (Issue 17: wholesale was in the snapshot but never surfaced).
   */
  retailPrice: MarketLatestPrice | null;
  wholesalePrice: MarketLatestPrice | null;
  /** Why there is no headline price, or what the price actually refers to. */
  priceFormNote: BilingualText | null;
  demandNow: { level: DemandLevel; note: BilingualText };
  hasEstimate: boolean;
}

export interface MarketCropDetail {
  key: string;
  nameEn: string;
  nameBn: string;
  imageSlug: string | null;
  catalogKey: string | null;
  priceFormNote: BilingualText | null;
  latestPrice: MarketCropSummary['latestPrice'];
  retailPrice: MarketLatestPrice | null;
  wholesalePrice: MarketLatestPrice | null;
  /**
   * Dated headline-price history points, oldest first (see
   * marketHistory.ts). Empty for crops with no published board price.
   */
  priceHistory: MarketPriceHistoryPoint[];
  priceEntries: MarketPriceEntry[];
  relatedEntries: MarketPriceEntry[];
  excludedEntriesNote: BilingualText | null;
  estimate: MarketEstimate | null;
  seasonality: {
    direction: BilingualText;
    verifiedSeries: string | null;
    basis: string;
    generalPattern: BilingualText;
  };
  availabilityNote: BilingualText;
  demandNow: { level: DemandLevel; note: BilingualText };
  regionalDemand: BilingualText;
  nationalDemand: BilingualText;
  exportInfo: {
    group: string | null;
    groupValueUSD: number | null;
    groupNote: string | null;
    fiscalYear: string;
    totalAgriculturalUSD: number;
    topDestinations: Array<{ country: string; valueUSD: number | null }>;
    source: string;
    generalNote: BilingualText;
  };
  importInfo: { level: ImportLevel; note: BilingualText; source: string };
  costAnchor: {
    available: boolean;
    anchors: CostAnchor[];
    indicativeMargin: {
      figure: string;
      source: string;
      yearLabel: string;
      caution: string;
    } | null;
  };
  dataNotes: BilingualText[];
}

function headlineEntry(crop: MarketCrop): MarketPriceEntry | null {
  return crop.priceEntries.find((entry) => entry.headline) ?? null;
}

function toLatestPrice(entry: MarketPriceEntry | null): MarketLatestPrice | null {
  if (!entry) return null;
  return {
    item: entry.item,
    itemBn: entry.itemBn,
    low: entry.priceLow,
    high: entry.priceHigh,
    currency: entry.currency,
    unit: entry.unit,
    market: entry.market,
    marketLevel: entry.marketLevel,
    priceDate: entry.priceDate,
    source: entry.source,
    sourceUrl: entry.sourceUrl,
  };
}

/**
 * Wholesale counterpart of the headline item: same grade group and same
 * source board, wholesale level. Matching source+group guarantees the two
 * levels describe the same item on the same board/date — never a mix.
 * Null when the board publishes no wholesale price for the item.
 */
function wholesaleEntry(crop: MarketCrop): MarketPriceEntry | null {
  const headline = headlineEntry(crop);
  if (!headline) return null;
  return (
    crop.priceEntries.find(
      (entry) =>
        entry.group === headline.group &&
        entry.source === headline.source &&
        entry.marketLevel === 'wholesale',
    ) ?? null
  );
}

function roundToBand(value: number): number {
  return Math.max(5, Math.round(value / 5) * 5);
}

/**
 * Indicative 2–3 month price band for a crop's headline board price.
 *
 * Method (deliberately simple and fully disclosed in `methodNote`):
 * - Base = the crop's headline DAM-board price range (stamped, dated).
 * - Direction and starting band come from the crop's BBS harvest-cycle
 *   position encoded in `estimateConfig` (harvest-dip / lean-season-firm).
 * - The band is widened by half the observed wholesale–retail spread of the
 *   same board item, where both levels exist, to reflect market friction.
 * - Results are rounded to the nearest Tk 5 — no fake precision.
 *
 * Returns null for crops with no headline board price (paddy grain, wheat
 * grain, maize, mustard seed, jute, tomato) — there is nothing honest to
 * anchor an estimate to.
 */
export function estimateMarketPrice(crop: MarketCrop): MarketEstimate | null {
  const base = headlineEntry(crop);
  const config = crop.estimateConfig;
  if (!base || !config) return null;

  const wholesale = crop.priceEntries.find(
    (entry) => entry.group === base.group && entry.marketLevel === 'wholesale' && entry.source === base.source,
  );
  let band2m: [number, number] = [...config.band2m];
  let band3m: [number, number] = [...config.band3m];
  if (wholesale) {
    const retailMid = (base.priceLow + base.priceHigh) / 2;
    const wholesaleMid = (wholesale.priceLow + wholesale.priceHigh) / 2;
    if (retailMid > 0) {
      const spreadPct = ((retailMid - wholesaleMid) / retailMid) * 100;
      const widen = Math.max(0, spreadPct) / 2;
      band2m = [band2m[0] - widen, band2m[1] + widen];
      band3m = [band3m[0] - widen, band3m[1] + widen];
    }
  }

  const horizon = (monthsAhead: 2 | 3, band: [number, number], direction: EstimateDirection): MarketEstimateHorizon => {
    const low = roundToBand(base.priceLow * (1 + band[0] / 100));
    const high = roundToBand(base.priceHigh * (1 + band[1] / 100));
    return {
      monthsAhead,
      direction,
      low: Math.min(low, high),
      high: Math.max(low, high),
      unit: base.unit,
    };
  };

  return {
    isEstimate: true,
    basePrice: {
      low: base.priceLow,
      high: base.priceHigh,
      unit: base.unit,
      marketLevel: base.marketLevel,
      market: base.market,
      priceDate: base.priceDate,
      source: base.source,
    },
    horizons: [horizon(2, band2m, config.direction2m), horizon(3, band3m, config.direction3m)],
    appliedBands: { band2m, band3m },
    methodNote:
      'Indicative band only — NOT a measured forecast. Derived from (a) the BBS harvest-cycle seasonal direction for this crop (prices soften at harvest, firm as stocks draw down) applied to the stamped current board price, and (b) the wholesale–retail spread of the same board item, used to widen the band. Rounded to the nearest Tk 5. Actual prices will differ with weather, harvest size and imports.',
    confidence: config.confidence,
    seasonalBasis: SEASONALITY_BASIS,
  };
}

export function listMarketCrops(): MarketCropSummary[] {
  return MARKET_CROPS.map((crop) => {
    const headline = headlineEntry(crop);
    return {
      key: crop.key,
      nameEn: crop.nameEn,
      nameBn: crop.nameBn,
      imageSlug: crop.imageSlug,
      catalogKey: crop.catalogKey,
      latestPrice: toLatestPrice(headline),
      retailPrice:
        headline && headline.marketLevel === 'retail' ? toLatestPrice(headline) : null,
      wholesalePrice: toLatestPrice(wholesaleEntry(crop)),
      priceFormNote: crop.priceFormNote,
      demandNow: crop.demandNow,
      hasEstimate: estimateMarketPrice(crop) !== null,
    };
  });
}

const PADDY_INDICATIVE_MARGIN = {
  figure:
    'HYV Boro, per acre (BBS Census 2020): crop value Tk 57,941 − expenditure Tk 38,859 = Tk 19,082, plus straw/by-product value Tk 6,957 per acre.',
  source: 'BBS Agriculture Sample Census 2020, republished in BBS Yearbook of Agricultural Statistics 2025',
  yearLabel: '2020',
  caution:
    'Indicative only, from 2020 census figures — production costs have risen since 2020, so this is NOT a current-season margin. Shown because it is the only official cost-versus-value pair available; no equivalent exists for non-paddy crops.',
};

export function getMarketCropDetail(key: string): MarketCropDetail | null {
  const crop = MARKET_CROPS.find((entry) => entry.key === key);
  if (!crop) return null;

  const summary = listMarketCrops().find((entry) => entry.key === key)!;
  const groupInfo = crop.exportGroup ? EXPORT_GROUPS[crop.exportGroup] : undefined;

  return {
    key: crop.key,
    nameEn: crop.nameEn,
    nameBn: crop.nameBn,
    imageSlug: crop.imageSlug,
    catalogKey: crop.catalogKey,
    priceFormNote: crop.priceFormNote,
    latestPrice: summary.latestPrice,
    retailPrice: summary.retailPrice,
    wholesalePrice: summary.wholesalePrice,
    priceHistory: getPriceHistory(crop.key),
    priceEntries: crop.priceEntries,
    relatedEntries: crop.relatedEntries,
    excludedEntriesNote: crop.excludedEntriesNote,
    estimate: estimateMarketPrice(crop),
    seasonality: {
      direction: crop.seasonality.direction,
      verifiedSeries: crop.seasonality.verifiedSeries,
      basis: SEASONALITY_BASIS,
      generalPattern: SEASONALITY_GENERAL_PATTERN,
    },
    availabilityNote: crop.availabilityNote,
    demandNow: crop.demandNow,
    regionalDemand: crop.regionalDemand,
    nationalDemand: crop.nationalDemand,
    exportInfo: {
      group: groupInfo?.group ?? null,
      groupValueUSD: groupInfo?.groupValueUSD ?? null,
      groupNote: groupInfo?.note ?? null,
      fiscalYear: EXPORT_HIGHLIGHTS.fiscalYear,
      totalAgriculturalUSD: EXPORT_HIGHLIGHTS.agriculturalProductsTotalUSD,
      topDestinations: EXPORT_HIGHLIGHTS.topDestinations,
      source: EXPORT_HIGHLIGHTS.source,
      generalNote: EXPORT_HIGHLIGHTS.generalNote,
    },
    importInfo: { level: crop.importInfo.level, note: crop.importInfo.note, source: IMPORT_SOURCE },
    costAnchor: {
      available: crop.costAnchorAvailable,
      anchors: crop.costAnchorAvailable ? PADDY_COST_ANCHORS : [NO_COST_ANCHOR],
      indicativeMargin: crop.costAnchorAvailable ? PADDY_INDICATIVE_MARGIN : null,
    },
    dataNotes: crop.dataNotes,
  };
}
