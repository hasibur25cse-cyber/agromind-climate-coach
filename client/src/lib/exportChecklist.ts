import type { BilingualText } from './livestockGuide';

/**
 * Export-readiness checklist (Round 4, Track D point 11) — static,
 * source-labelled general guidance. Ticks are stored only in the
 * farmer's own browser (localStorage); nothing is sent to the server.
 * Requirements differ by product and destination country, so the UI
 * tells the farmer to confirm the current rules with EPB/DAE before
 * shipping. No fees, timelines or statistics are claimed here.
 */
export interface ExportChecklistItem {
  key: string;
  title: BilingualText;
  body: BilingualText;
  source: BilingualText;
}

export const EXPORT_CHECKLIST_STORAGE_KEY = 'agromind.exportChecklist.v1';

export const EXPORT_CHECKLIST: ExportChecklistItem[] = [
  {
    key: 'buyer-requirements',
    title: { bn: 'ক্রেতা ও গন্তব্য দেশের শর্ত জানুন', en: 'Know the buyer and destination requirements' },
    body: {
      bn: 'কোন দেশে, কোন ক্রেতার কাছে পাঠাবেন — সেই দেশের মান, প্যাকেজিং ও কাগজপত্রের শর্ত আগে জেনে নিন। দেশভেদে শর্ত আলাদা হয়।',
      en: 'Find out the destination country\u2019s quality, packaging and paperwork requirements first — they differ by country and buyer.',
    },
    source: { bn: 'সূত্র: রপ্তানি উন্নয়ন ব্যুরো (EPB) সাধারণ নির্দেশনা', en: 'Source: Export Promotion Bureau (EPB) general guidance' },
  },
  {
    key: 'quality-grading',
    title: { bn: 'মান অনুযায়ী বাছাই ও গ্রেডিং', en: 'Sorting and quality grading' },
    body: {
      bn: 'পচা, আহত ও নিম্নমানের পণ্য আলাদা করুন; আকার ও মান অনুযায়ী একই রকম পণ্য একসাথে গ্রেড করুন।',
      en: 'Remove rotten, damaged and poor-quality produce; grade uniform size and quality together.',
    },
    source: { bn: 'সূত্র: কৃষি সম্প্রসারণ অধিদপ্তর (DAE) সাধারণ নির্দেশনা', en: 'Source: Department of Agricultural Extension (DAE) general guidance' },
  },
  {
    key: 'packaging-labelling',
    title: { bn: 'সঠিক প্যাকেজিং ও লেবেল', en: 'Proper packaging and labelling' },
    body: {
      bn: 'পরিবহনে ক্ষতি না হয় এমন মজবুত, পরিষ্কার প্যাকেজিং ব্যবহার করুন; পণ্যের নাম, ওজন ও উৎপাদন এলাকা লেবেলে লিখুন।',
      en: 'Use strong, clean packaging that protects the produce in transit; label product name, weight and origin.',
    },
    source: { bn: 'সূত্র: EPB / DAE সাধারণ নির্দেশনা', en: 'Source: EPB / DAE general guidance' },
  },
  {
    key: 'phytosanitary',
    title: { bn: 'ফাইটোস্যানিটারি সার্টিফিকেট', en: 'Phytosanitary certificate' },
    body: {
      bn: 'উদ্ভিদ ও উদ্ভিদজাত পণ্য রপ্তানিতে সাধারণত উদ্ভিদ সংগনিরোধ বিভাগের ফাইটোস্যানিটারি সার্টিফিকেট লাগে — পাঠানোর আগেই আবেদন করুন।',
      en: 'Exporting plants and plant products usually needs a phytosanitary certificate from the Plant Quarantine Wing — apply before shipping.',
    },
    source: { bn: 'সূত্র: DAE উদ্ভিদ সংগনিরোধ বিভাগ সাধারণ নির্দেশনা', en: 'Source: DAE Plant Quarantine Wing general guidance' },
  },
  {
    key: 'export-registration',
    title: { bn: 'রপ্তানিকারক নিবন্ধন ও কাগজপত্র', en: 'Exporter registration and paperwork' },
    body: {
      bn: 'নিজে রপ্তানি করতে চাইলে ট্রেড লাইসেন্স, টিন (TIN) ও রপ্তানি নিবন্ধনসহ প্রয়োজনীয় কাগজপত্র ঠিক আছে কি না যাচাই করুন; ছোট কৃষক সমবায় বা রপ্তানিকারকের মাধ্যমেও পাঠাতে পারেন।',
      en: 'To export yourself, check trade licence, TIN and export registration paperwork; small farmers can also ship through a cooperative or an exporter.',
    },
    source: { bn: 'সূত্র: EPB সাধারণ নির্দেশনা', en: 'Source: EPB general guidance' },
  },
  {
    key: 'cold-chain-timing',
    title: { bn: 'সংরক্ষণ ও পাঠানোর সময় পরিকল্পনা', en: 'Storage and shipping-time plan' },
    body: {
      bn: 'পচনশীল পণ্য হলে ঠান্ডা সংরক্ষণ (কোল্ড চেইন) ও দ্রুত পরিবহনের ব্যবস্থা আগে থেকে ঠিক করুন; দেরি হলে মান নষ্ট হয়।',
      en: 'For perishables, arrange cold storage/transport and fast shipping in advance; delays spoil quality.',
    },
    source: { bn: 'সূত্র: DAE সাধারণ নির্দেশনা', en: 'Source: DAE general guidance' },
  },
  {
    key: 'confirm-current-rules',
    title: { bn: 'পাঠানোর আগে হালনাগাদ নিয়ম নিশ্চিত করুন', en: 'Confirm current rules before shipping' },
    body: {
      bn: 'নিয়ম বদলাতে পারে — পাঠানোর আগে EPB বা স্থানীয় কৃষি অফিস থেকে বর্তমান নিয়ম ও প্রয়োজনীয় কাগজের তালিকা নিশ্চিত করুন।',
      en: 'Rules can change — before shipping, confirm the current rules and document list with EPB or your local agriculture office.',
    },
    source: { bn: 'সূত্র: EPB সাধারণ নির্দেশনা', en: 'Source: EPB general guidance' },
  },
];
