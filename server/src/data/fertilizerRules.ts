import type {
  IFertilizerProduct,
  IFertilizerRule,
  IFertilizerSource,
} from '@agromind/shared';

export const FERTILIZER_RULE_VERSION = '1.1.0';

export const FERTILIZER_DISCLAIMER = {
  en: 'This is a support tool, not a fertilizer recommendation. Never mix fertilizers unless the product label or a verified source says it is safe. Follow local extension advice and wear protective equipment.',
  bn: 'এটি একটি সহায়ক টুল, সার প্রয়োগের সুপারিশ নয়। পণ্যের লেবেল বা যাচাইকৃত সূত্র নিরাপদ না বললে কখনও সার একসাথে মেশাবেন না। স্থানীয় কৃষি সম্প্রসারণ পরামর্শ অনুসরণ করুন এবং সুরক্ষা সরঞ্জাম ব্যবহার করুন।',
};

export const FERTILIZER_SOURCES: Record<string, IFertilizerSource> = {
  'barc-frg-2024': {
    id: 'barc-frg-2024',
    title: 'Fertilizer Recommendation Guide 2024',
    publisher: 'Bangladesh Agricultural Research Council (BARC)',
    url: 'https://apps.barc.gov.bd/fertilizer_recommendation/FRG%20English%2030.10.2024.pdf',
    retrievedAt: '2026-11-10T00:00:00.000Z',
    status: 'verified',
  },
  'cfi-bulk-blend-2013': {
    id: 'cfi-bulk-blend-2013',
    title: 'Bulk Blend Manual',
    publisher: 'Fertilizer Canada (CFI)',
    url: 'https://fertilizercanada.ca/wp-content/uploads/2017/10/cfi_bulkblendmanual2013_en_v02.pdf',
    retrievedAt: '2026-11-10T00:00:00.000Z',
    status: 'verified',
  },
  'sdsu-corn-2019': {
    id: 'sdsu-corn-2019',
    title: 'Corn Fertilizer Recommendations',
    publisher: 'South Dakota State University Extension',
    url: 'https://extension.sdstate.edu/sites/default/files/2019-09/S-0003-28-Corn.pdf',
    retrievedAt: '2026-11-10T00:00:00.000Z',
    status: 'verified',
  },
  'cornell-urea-volatilization': {
    id: 'cornell-urea-volatilization',
    title: 'Ammonia Volatilization from Urea',
    publisher: 'Cornell University Nutrient Management Spear Program',
    url: 'http://nmsp.cals.cornell.edu/publications/factsheets/factsheet21.pdf',
    retrievedAt: '2026-11-10T00:00:00.000Z',
    status: 'verified',
  },
  'ais-betel-leaf': {
    id: 'ais-betel-leaf',
    title: 'পান চাষ পদ্ধতি (Betel leaf cultivation)',
    publisher: 'Agriculture Information Service (AIS), Bangladesh',
    url: 'https://ais.gov.bd/pages/ekrishi/%E0%A6%AA%E0%A6%BE%E0%A6%A8-2e6e5c-6922da9181fc96cef9eb69ae',
    retrievedAt: '2026-11-11T00:00:00.000Z',
    status: 'verified',
  },
  'bamis-betel-leaf': {
    id: 'bamis-betel-leaf',
    title: 'পান (অর্থকরী ফসল) - কৃষি আবহাওয়া তথ্য সেবা',
    publisher: 'Bangladesh Agricultural Weather Information Service (BAMIS), DAE',
    url: 'https://www.bamis.gov.bd/crops/view/11',
    retrievedAt: '2026-11-11T00:00:00.000Z',
    status: 'verified',
  },
};

export const FERTILIZER_PRODUCTS: IFertilizerProduct[] = [
  {
    id: 'urea',
    name: 'Urea',
    nameBn: 'ইউরিয়া',
    formula: 'CO(NH₂)₂',
    category: 'nitrogen',
    selectable: true,
  },
  {
    id: 'dap',
    name: 'DAP (di-ammonium phosphate)',
    nameBn: 'ডিএপি',
    formula: '(NH₄)₂HPO₄',
    category: 'phosphorus',
    selectable: true,
  },
  {
    id: 'tsp',
    name: 'TSP (triple superphosphate)',
    nameBn: 'টিএসপি',
    formula: 'Ca(H₂PO₄)₂',
    category: 'phosphorus',
    selectable: true,
  },
  {
    id: 'ssp',
    name: 'SSP (single superphosphate)',
    nameBn: 'এসএসপি',
    formula: 'Ca(H₂PO₄)₂ + CaSO₄',
    category: 'phosphorus',
    selectable: true,
  },
  {
    id: 'mop',
    name: 'MOP (muriate of potash)',
    nameBn: 'এমওপি (পটাশ)',
    formula: 'KCl',
    category: 'potassium',
    selectable: true,
  },
  {
    id: 'sop',
    name: 'SOP (sulphate of potash)',
    nameBn: 'এসওপি',
    formula: 'K₂SO₄',
    category: 'potassium',
    selectable: true,
  },
  {
    id: 'gypsum',
    name: 'Gypsum',
    nameBn: 'জিপসাম',
    formula: 'CaSO₄·2H₂O',
    category: 'calcium',
    selectable: true,
  },
  {
    id: 'lime',
    name: 'Agricultural lime / dolomite',
    nameBn: 'কৃষি চুন / ডলোমাইট',
    formula: 'CaCO₃ / CaMg(CO₃)₂',
    category: 'calcium',
    selectable: true,
  },
  {
    id: 'zinc_sulfate',
    name: 'Zinc sulphate',
    nameBn: 'জিংক সালফেট',
    formula: 'ZnSO₄·7H₂O',
    category: 'micronutrient',
    selectable: true,
  },
  {
    id: 'ammonium_nitrate',
    name: 'Ammonium nitrate',
    nameBn: 'অ্যামোনিয়াম নাইট্রেট',
    formula: 'NH₄NO₃',
    category: 'nitrogen',
    selectable: false,
    availabilityNote:
      'Restricted or not commonly available. Included only for verified compatibility checks and not shown as a selectable product.',
  },
];

export const FERTILIZER_RULES: IFertilizerRule[] = [
  {
    id: 'urea-ammonium-nitrate',
    kind: 'pair',
    productIds: ['urea', 'ammonium_nitrate'],
    status: 'incompatible',
    titleEn: 'Do not blend urea with ammonium nitrate',
    titleBn: 'ইউরিয়া ও অ্যামোনিয়াম নাইট্রেট একসাথে মেশাবেন না',
    explanationEn:
      'Verified blending guidance says ammonium nitrate and urea must not be blended. Keep them separate.',
    explanationBn:
      'যাচাইকৃত ব্লেন্ডিং নির্দেশনা অনুযায়ী অ্যামোনিয়াম নাইট্রেট ও ইউরিয়া একসাথে মেশানো যাবে না। এগুলো আলাদা রাখুন।',
    quote: 'Do not blend ammonium nitrate and urea.',
    sourceId: 'cfi-bulk-blend-2013',
  },
  {
    id: 'urea-superphosphate',
    kind: 'pair',
    productGroups: [['urea'], ['ssp', 'tsp']],
    status: 'incompatible',
    titleEn: 'Do not bag urea with SSP or TSP',
    titleBn: 'ইউরিয়ার সাথে এসএসপি বা টিএসপি মিশিয়ে ব্যাগ করবেন না',
    explanationEn:
      'Verified guidance warns that urea blended with single or triple superphosphate can become sticky or cake and should not be bagged. Keep them separate.',
    explanationBn:
      'যাচাইকৃত নির্দেশনা অনুযায়ী ইউরিয়ার সাথে এসএসপি বা টিএসপি মেশালে মিশ্রণ আর্দ্র ও জমাট বাঁধতে পারে; তাই একসাথে ব্যাগ করা যাবে না। এগুলো আলাদা রাখুন।',
    sourceId: 'cfi-bulk-blend-2013',
  },
  {
    id: 'zinc-phosphate-storage',
    kind: 'pair',
    productGroups: [['zinc_sulfate'], ['dap', 'tsp', 'ssp']],
    status: 'incompatible',
    titleEn: 'Do not mix zinc sulphate with phosphate fertilizers for storage',
    titleBn: 'সংরক্ষণের সময় জিংক সালফেট ও ফসফেট সার একসাথে মেশাবেন না',
    explanationEn:
      'The BARC Fertilizer Recommendation Guide states that zinc and phosphate fertilizers should not be mixed during storage.',
    explanationBn:
      'বিএআরসি সার সুপারিশ নির্দেশিকা অনুযায়ী সংরক্ষণের সময় জিংক ও ফসফেট সার একসাথে মেশানো যাবে না।',
    quote: 'Zinc and P fertilizers should not be mixed during storage.',
    sourceId: 'barc-frg-2024',
  },
  {
    id: 'calcium-phosphate-sulfate',
    kind: 'pair',
    productGroups: [
      ['lime', 'gypsum'],
      ['dap', 'tsp', 'ssp', 'sop', 'zinc_sulfate'],
    ],
    status: 'incompatible',
    titleEn: 'Do not blend calcium fertilizers with phosphate or sulphate fertilizers',
    titleBn: 'ক্যালসিয়াম সার ফসফেট বা সালফেট সারের সাথে মেশাবেন না',
    explanationEn:
      'Verified blending guidance says calcium-based fertilizers such as lime, dolomite and gypsum should not be blended with phosphate or sulphate fertilizers.',
    explanationBn:
      'যাচাইকৃত ব্লেন্ডিং নির্দেশনা অনুযায়ী চুন, ডলোমাইট ও জিপসামের মতো ক্যালসিয়ামভিত্তিক সার ফসফেট বা সালফেট সারের সাথে মেশানো যাবে না।',
    sourceId: 'cfi-bulk-blend-2013',
  },
  {
    id: 'urea-dap-compatible',
    kind: 'pair',
    productIds: ['urea', 'dap'],
    status: 'compatible',
    titleEn: 'Urea may be blended with DAP',
    titleBn: 'ইউরিয়ার সাথে ডিএপি মেশানো যেতে পারে',
    explanationEn:
      'The verified extension source lists urea as compatible with MAP and DAP, while excluding superphosphate and ammonium nitrate. Follow the product label and local guidance.',
    explanationBn:
      'যাচাইকৃত সম্প্রসারণ সূত্র অনুযায়ী ইউরিয়া MAP ও DAP-এর সাথে মেশানো যেতে পারে; তবে সুপারফসফেট ও অ্যামোনিয়াম নাইট্রেটের সাথে নয়। পণ্যের লেবেল ও স্থানীয় পরামর্শ অনুসরণ করুন।',
    sourceId: 'sdsu-corn-2019',
  },
  {
    id: 'urea-standing-water',
    kind: 'application',
    productIds: ['urea'],
    fieldCondition: 'standing_water',
    status: 'incompatible',
    titleEn: 'Do not apply urea to standing water',
    titleBn: 'পানিতে দাঁড়ানো জমিতে ইউরিয়া প্রয়োগ করবেন না',
    explanationEn:
      'The BARC Fertilizer Recommendation Guide states that urea should not be applied to soil with standing water.',
    explanationBn:
      'বিএআরসি সার সুপারিশ নির্দেশিকা অনুযায়ী পানিতে দাঁড়ানো জমিতে ইউরিয়া প্রয়োগ করা যাবে না।',
    quote: 'Urea should not be applied to soil with standing water.',
    sourceId: 'barc-frg-2024',
  },
  {
    id: 'urea-rain-expected',
    kind: 'application',
    productIds: ['urea'],
    fieldCondition: 'rain_expected',
    status: 'caution',
    titleEn: 'Delay urea if heavy rain is expected',
    titleBn: 'ভারী বৃষ্টির পূর্বাভাস থাকলে ইউরিয়া প্রয়োগ স্থগিত করুন',
    explanationEn:
      'Verified extension guidance advises avoiding urea when more than 1/2 inch of rain is forecast. If heavy rain is expected, delay application and follow local advice.',
    explanationBn:
      'যাচাইকৃত সম্প্রসারণ নির্দেশনা অনুযায়ী ১/২ ইঞ্চির বেশি বৃষ্টির পূর্বাভাস থাকলে ইউরিয়া প্রয়োগ এড়ানো উচিত। ভারী বৃষ্টি প্রত্যাশিত হলে প্রয়োগ স্থগিত করুন এবং স্থানীয় পরামর্শ অনুসরণ করুন।',
    sourceId: 'cornell-urea-volatilization',
  },
  {
    id: 'betel-organic-manure-decomposed',
    kind: 'crop',
    cropKeys: ['betel'],
    status: 'caution',
    titleEn: 'Use well-decomposed organic manure for betel leaf',
    titleBn: 'পান চাষে জৈব সার ভালোভাবে পচিয়ে ব্যবহার করুন',
    explanationEn:
      'Official betel-leaf guidance says organic manure must be composted well before use. The AIS page also specifies decomposed cow dung before planting. Do not assume fresh manure is safe.',
    explanationBn:
      'পান চাষের সরকারি নির্দেশনায় জৈব সার ভালোভাবে পচিয়ে ব্যবহার করতে বলা হয়েছে। এআইএস-এর পৃষ্ঠায় চারা লাগানোর আগে পচা গোবর ব্যবহারের কথা বলা হয়েছে। কাঁচা জৈব সার নিরাপদ বলে ধরে নেবেন না।',
    quote: 'জৈব সার ভালোভাবে পচানো।',
    sourceId: 'bamis-betel-leaf',
  },
  {
    id: 'betel-urea-split-application',
    kind: 'crop',
    cropKeys: ['betel'],
    status: 'caution',
    titleEn: 'Apply betel-leaf urea in several small split doses',
    titleBn: 'পানের ইউরিয়া কয়েকটি ছোট কিস্তিতে প্রয়োগ করুন',
    explanationEn:
      'Official betel-leaf guidance says fertilizer and oilcake may be applied in 5-6 splits per year, and the new-garden table uses 12 urea splits. This tool does not recommend a dose; follow local extension advice.',
    explanationBn:
      'পান চাষের সরকারি নির্দেশনায় সার ও খৈল বছরে ৫-৬ ভাগে প্রয়োগের কথা বলা হয়েছে এবং নতুন বরজের সারণিতে ইউরিয়া ১২ কিস্তিতে দেওয়ার কথা বলা হয়েছে। এই টুল কোনো মাত্রা সুপারিশ করে না; স্থানীয় কৃষি সম্প্রসারণ পরামর্শ অনুসরণ করুন।',
    quote: 'সার ও খৈল বছরে ৫-৬ টি ভাগে প্রয়োগ করা যেতে পারে।',
    sourceId: 'ais-betel-leaf',
  },
  {
    id: 'betel-rain-drainage',
    kind: 'crop',
    cropKeys: ['betel'],
    status: 'caution',
    titleEn: 'Drain excess rainwater quickly from betel leaf beds',
    titleBn: 'পান বরজ থেকে অতিরিক্ত বৃষ্টির পানি দ্রুত বের করুন',
    explanationEn:
      'Official betel-leaf guidance says to drain excess rainwater quickly. It does not give a betel-specific urea timing for heavy rain; the general urea and heavy-rain caution still applies.',
    explanationBn:
      'পান চাষের সরকারি নির্দেশনায় অতিরিক্ত বৃষ্টির পানি দ্রুত বের করার কথা বলা হয়েছে। ভারী বৃষ্টিতে ইউরিয়া প্রয়োগের আলাদা পান-নির্দিষ্ট সময় নির্দেশনা সূত্রে পাওয়া যায়নি; ইউরিয়ার সাধারণ বৃষ্টি-সতর্কতা প্রযোজ্য।',
    quote: 'তাড়াতাড়ি অতিরিক্ত বৃষ্টির পানি বের করার ব্যবস্থা করুন।',
    sourceId: 'bamis-betel-leaf',
  },
];
