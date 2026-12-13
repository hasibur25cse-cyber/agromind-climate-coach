/**
 * Livestock & fisheries guide (Round 4, Track D point 10) — static,
 * curated general guidance only. No statistics, no medicine names or
 * doses, no invented figures. Every section is source-labelled and the
 * UI carries a disclaimer to consult the local livestock/fisheries
 * officer. The same basics are seeded into the knowledge base
 * (server/src/data/knowledgeSeed.ts) as `needs_verification` chunks so
 * they stay out of assistant retrieval until a human verifies them
 * against the source publications.
 */
export interface BilingualText {
  bn: string;
  en: string;
}

export interface LivestockGuideSection {
  key: 'cattle' | 'poultry' | 'fish';
  title: BilingualText;
  /** Source label shown under the section, e.g. "DLS general guidance". */
  source: BilingualText;
  sourceUrl: string;
  items: { heading: BilingualText; body: BilingualText }[];
}

export const LIVESTOCK_GUIDE: LivestockGuideSection[] = [
  {
    key: 'cattle',
    title: { bn: 'গরু পালন — প্রাথমিক যত্ন ও ঝুঁকি', en: 'Cattle — basic care and risks' },
    source: {
      bn: 'সূত্র: প্রাণিসম্পদ অধিদপ্তর (DLS)-এর সাধারণ নির্দেশনা অনুসরণে সংকলিত',
      en: 'Source: compiled following general guidance of the Department of Livestock Services (DLS)',
    },
    sourceUrl: 'https://dls.gov.bd',
    items: [
      {
        heading: { bn: 'পরিষ্কার পানি ও খাবার', en: 'Clean water and feed' },
        body: {
          bn: 'সব সময় পরিষ্কার পানীয় পানি রাখুন। সবুজ ঘাসের পাশাপাশি খড় ও দানাদার খাবার দিন; হঠাৎ খাবার বদলাবেন না, ধীরে ধীরে বদলান।',
          en: 'Keep clean drinking water available at all times. Give green fodder with straw and concentrate feed; change feed gradually, never suddenly.',
        },
      },
      {
        heading: { bn: 'শুকনো ও পরিষ্কার গোয়াল', en: 'Dry, clean shed' },
        body: {
          bn: 'গোয়াল শুকনো, বাতাস চলাচলযোগ্য ও নিয়মিত পরিষ্কার রাখুন। গোবর ও ভেজা বিছানা জমতে দিলে রোগের ঝুঁকি বাড়ে।',
          en: 'Keep the shed dry, ventilated and cleaned regularly. Dung and wet bedding left to accumulate raise disease risk.',
        },
      },
      {
        heading: { bn: 'টিকা ও কৃমিনাশক', en: 'Vaccination and deworming' },
        body: {
          bn: 'স্থানীয় প্রাণিসম্পদ অফিসের পরামর্শ অনুযায়ী নিয়মিত টিকা ও কৃমিনাশক দিন। নিজে থেকে ওষুধের নাম বা মাত্রা ঠিক করবেন না।',
          en: 'Vaccinate and deworm regularly following the local livestock office\u2019s advice. Do not decide medicine names or doses yourself.',
        },
      },
      {
        heading: { bn: 'অসুস্থতার লক্ষণে দ্রুত ব্যবস্থা', en: 'Act quickly on illness signs' },
        body: {
          bn: 'খাওয়া বন্ধ, জ্বর, মুখে লালা বা পায়ে ঘা দেখলে অসুস্থ গরুকে আলাদা রাখুন এবং দ্রুত উপজেলা প্রাণিসম্পদ অফিসে জানান — কিছু রোগ দ্রুত ছড়ায়।',
          en: 'If an animal stops eating, has fever, drools, or shows sores on the feet, isolate it and inform the upazila livestock office quickly — some diseases spread fast.',
        },
      },
      {
        heading: { bn: 'গরম ও বন্যায় সতর্কতা', en: 'Heat and flood caution' },
        body: {
          bn: 'প্রচণ্ড গরমে ছায়া ও বাড়তি পানি দিন। বন্যার আশঙ্কা থাকলে গরুকে উঁচু জায়গায় সরানোর পরিকল্পনা আগে থেকে রাখুন।',
          en: 'Provide shade and extra water in extreme heat. If flooding threatens, plan ahead to move cattle to higher ground.',
        },
      },
    ],
  },
  {
    key: 'poultry',
    title: { bn: 'মুরগি পালন — প্রাথমিক যত্ন ও ঝুঁকি', en: 'Poultry — basic care and risks' },
    source: {
      bn: 'সূত্র: প্রাণিসম্পদ অধিদপ্তর (DLS)-এর সাধারণ নির্দেশনা অনুসরণে সংকলিত',
      en: 'Source: compiled following general guidance of the Department of Livestock Services (DLS)',
    },
    sourceUrl: 'https://dls.gov.bd',
    items: [
      {
        heading: { bn: 'শুকনো বিছানা ও বাতাস', en: 'Dry litter and ventilation' },
        body: {
          bn: 'খাঁচা/ঘরের বিছানা শুকনো রাখুন এবং বাতাস চলাচলের ব্যবস্থা রাখুন। ভেজা বিছানা ও দুর্গন্ধ রোগের ঝুঁকি বাড়ায়।',
          en: 'Keep litter dry and the house ventilated. Wet litter and strong smell raise disease risk.',
        },
      },
      {
        heading: { bn: 'পরিষ্কার পানি ও সুষম খাবার', en: 'Clean water and balanced feed' },
        body: {
          bn: 'প্রতিদিন পরিষ্কার পানি বদলে দিন। বয়স অনুযায়ী সুষম খাবার দিন; পচা বা ছত্রাকধরা খাবার কখনো দেবেন না।',
          en: 'Change drinking water daily. Feed a balanced ration for the birds\u2019 age; never give spoiled or mouldy feed.',
        },
      },
      {
        heading: { bn: 'টিকা অপরিহার্য', en: 'Vaccination is essential' },
        body: {
          bn: 'স্থানীয় প্রাণিসম্পদ অফিসের সূচি অনুযায়ী টিকা দিন। টিকা ছাড়া রানীক্ষেতসহ মারাত্মক রোগে পুরো ঝাঁক মারা যেতে পারে।',
          en: 'Vaccinate following the local livestock office schedule. Without vaccination, deadly diseases such as Ranikhet (Newcastle disease) can wipe out a flock.',
        },
      },
      {
        heading: { bn: 'হঠাৎ মৃত্যু হলে সতর্ক হোন', en: 'Sudden deaths are a warning' },
        body: {
          bn: 'হঠাৎ অনেক মুরগি মারা গেলে মৃত মুরগি হাতে ধরবেন না, বিক্রি বা খাবেন না — দ্রুত প্রাণিসম্পদ অফিসে জানান। বার্ড ফ্লু মানুষের জন্যও ঝুঁকিপূর্ণ।',
          en: 'If many birds die suddenly, do not handle, sell or eat the dead birds — inform the livestock office quickly. Bird flu is also a risk to people.',
        },
      },
      {
        heading: { bn: 'নতুন মুরগি আলাদা রাখুন', en: 'Keep new birds separate' },
        body: {
          bn: 'বাইরে থেকে আনা নতুন মুরগি কিছুদিন আলাদা রেখে সুস্থ নিশ্চিত হয়ে তারপর ঝাঁকে মেশান।',
          en: 'Keep newly bought birds separate for a while and mix them with the flock only once they look healthy.',
        },
      },
    ],
  },
  {
    key: 'fish',
    title: { bn: 'মাছের পুকুর — প্রাথমিক যত্ন ও ঝুঁকি', en: 'Fish pond — basic care and risks' },
    source: {
      bn: 'সূত্র: মৎস্য অধিদপ্তর (DoF)-এর সাধারণ নির্দেশনা অনুসরণে সংকলিত',
      en: 'Source: compiled following general guidance of the Department of Fisheries (DoF)',
    },
    sourceUrl: 'https://fisheries.gov.bd',
    items: [
      {
        heading: { bn: 'পুকুর প্রস্তুতি', en: 'Pond preparation' },
        body: {
          bn: 'পোনা ছাড়ার আগে পুকুরের পাড় মেরামত করুন, আগাছা পরিষ্কার করুন এবং স্থানীয় মৎস্য অফিসের পরামর্শ অনুযায়ী চুন প্রয়োগ করুন।',
          en: 'Before stocking fingerlings, repair pond dykes, clear weeds, and apply lime following the local fisheries office\u2019s advice.',
        },
      },
      {
        heading: { bn: 'ভালো মানের পোনা', en: 'Good-quality fingerlings' },
        body: {
          bn: 'বিশ্বস্ত হ্যাচারি থেকে সুস্থ, সক্রিয় পোনা কিনুন। দুর্বল বা আহত পোনা পুকুরে ছাড়বেন না।',
          en: 'Buy healthy, active fingerlings from a trusted hatchery. Do not stock weak or injured fingerlings.',
        },
      },
      {
        heading: { bn: 'পরিমিত খাবার', en: 'Measured feeding' },
        body: {
          bn: 'নিয়মিত নির্দিষ্ট সময়ে পরিমিত খাবার দিন। অতিরিক্ত খাবার পানিতে পচে পানির মান নষ্ট করে ও মাছের ক্ষতি করে।',
          en: 'Feed a measured amount at regular times. Excess feed rots in the water, spoils water quality and harms the fish.',
        },
      },
      {
        heading: { bn: 'পানির মান ও অক্সিজেন', en: 'Water quality and oxygen' },
        body: {
          bn: 'ভোরে মাছ পানির উপরে ভেসে হাঁপালে অক্সিজেন কম বুঝতে হবে — পানি নাড়াচাড়া করুন বা নতুন পানি দিন এবং মৎস্য অফিসে পরামর্শ নিন।',
          en: 'Fish gasping at the surface at dawn means low oxygen — stir the water or add fresh water, and take advice from the fisheries office.',
        },
      },
      {
        heading: { bn: 'বন্যা ও রোগে সতর্কতা', en: 'Flood and disease caution' },
        body: {
          bn: 'বর্ষায় পাড় উঁচু ও জাল দিয়ে ঘেরা রাখুন যাতে মাছ ভেসে না যায়। মাছ মরতে শুরু করলে দ্রুত উপজেলা মৎস্য অফিসে জানান।',
          en: 'In the monsoon keep dykes high and fenced with net so fish do not wash away. If fish start dying, inform the upazila fisheries office quickly.',
        },
      },
    ],
  },
];
