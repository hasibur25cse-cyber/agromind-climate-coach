import type { AdvisorIntent, RiskType } from '@agromind/shared';
import { getCropCatalogEntry, inferCropKeyFromText } from '../data/crops.js';

/**
 * Agentic routing (Phase C, Round 2): every assistant question is classified
 * into an intent BEFORE answering, and the advisor routes to the data source
 * that owns that intent (crop-recommendation lookup, fertilizer dose tables,
 * the farm's recorded risk snapshots, the farm's care tasks, or the verified
 * knowledge base). Classification is deterministic keyword matching in Bangla
 * and English — no LLM call — so routing is fast, free and testable.
 *
 * Check order matters: schedule phrases first, then disease symptoms, then
 * weather/risk, then fertilizer/irrigation, then crop choice. A pesticide or
 * chemical dose question is NOT decided here — the safety escalation in
 * advisorQa runs before routing and always wins.
 */
const INTENT_KEYWORDS: Array<{ intent: AdvisorIntent; keywords: string[] }> = [
  {
    intent: 'care_schedule',
    keywords: [
      'schedule', 'timetable', 'routine', 'next task', 'care plan', 'care calendar',
      'সময়সূচি', 'পরিচর্যা', 'পরবর্তী কাজ', 'রুটিন',
    ],
  },
  {
    intent: 'disease',
    keywords: [
      'disease', 'pest', 'insect', 'spot', 'wilting', 'wilt', 'yellow leaf', 'yellow leaves',
      'fungus', 'fungal', 'blight', 'borer', 'aphid', 'rotting', 'leaf curl', 'symptom',
      'রোগ', 'পোকা', 'দাগ', 'শুকিয়ে', 'হলুদ হয়ে', 'পচা', 'আক্রমণ', 'লক্ষণ', 'মাজরা', 'কুঁকড়ে',
    ],
  },
  {
    intent: 'weather_risk',
    keywords: [
      'weather', 'forecast', 'heat wave', 'heatwave', 'drought', 'cold wave', 'flood',
      'storm', 'temperature', 'risk', 'will it rain',
      'আবহাওয়া', 'বৃষ্টি', 'ঝড়', 'খরা', 'তাপদাহ', 'শৈত্যপ্রবাহ', 'বন্যা', 'ঝুঁকি',
    ],
  },
  {
    intent: 'fertilizer',
    keywords: [
      'fertilizer', 'fertiliser', 'urea', 'tsp', 'mop', 'dap', 'irrigation', 'irrigate',
      'watering', 'nutrient', 'manure', 'compost',
      'সার', 'ইউরিয়া', 'টিএসপি', 'এমওপি', 'সেচ', 'পুষ্টি', 'গোবর', 'কম্পোস্ট',
    ],
  },
  {
    intent: 'crop_advice',
    keywords: [
      'which crop', 'what crop', 'which variety', 'what to grow', 'what to plant',
      'recommend', 'new crop', 'should i grow', 'should i plant',
      'কোন ফসল', 'কী ফসল', 'কি ফসল', 'চাষ করব', 'লাগাব', 'বুনব', 'সুপারিশ', 'নতুন ফসল', 'কোন জাত',
    ],
  },
];

export function classifyAdvisorIntent(question: string): AdvisorIntent {
  const text = question.toLowerCase();
  for (const { intent, keywords } of INTENT_KEYWORDS) {
    if (keywords.some((keyword) => text.includes(keyword))) return intent;
  }
  return 'general';
}

/**
 * Risk-type vocabulary of the knowledge base (chunk tags use the RiskType
 * keys; chunk texts use the Bangla/English words below). Used by Corrective
 * RAG in advisorQa to expand a weak query with synonyms, and by Contextual
 * RAG in qaRetrieval to recognise season/risk wording in chunks.
 */
export const RISK_SYNONYMS: Record<RiskType, string[]> = {
  heat: ['heat', 'তাপ', 'তাপদাহ', 'গরম', 'temperature', 'high temperature'],
  heavy_rain: ['heavy_rain', 'heavy rain', 'বৃষ্টি', 'অতিবৃষ্টি', 'ভারী বৃষ্টি', 'জলাবদ্ধতা', 'waterlogging', 'drainage'],
  drought: ['drought', 'খরা', 'শুষ্ক', 'পানির অভাব', 'soil moisture'],
  cold_wave: ['cold_wave', 'cold wave', 'শীত', 'ঠান্ডা', 'শৈত্যপ্রবাহ', 'কুয়াশা', 'fog'],
};

/** Which risk types the question hints at, via the synonym vocabulary. */
export function detectRiskTypes(question: string): RiskType[] {
  const text = question.toLowerCase();
  return (Object.keys(RISK_SYNONYMS) as RiskType[]).filter((riskType) =>
    RISK_SYNONYMS[riskType].some((synonym) => text.includes(synonym.toLowerCase())),
  );
}

/**
 * Corrective RAG query expansion: when the first retrieval pass is weak, the
 * retry adds the crop's Bangla/English aliases (from the crop catalog) and
 * the risk-type synonyms for any risk the question hints at, so chunks that
 * use different wording than the farmer's question can still match.
 */
export function buildExpansionTerms(question: string, cropKey?: string): string[] {
  const terms = new Set<string>();

  const resolvedCropKey = cropKey ?? inferCropKeyFromText(question) ?? undefined;
  if (resolvedCropKey) {
    const entry = getCropCatalogEntry(resolvedCropKey);
    if (entry) {
      terms.add(entry.nameEn);
      terms.add(entry.nameBn);
      for (const alias of entry.aliases) terms.add(alias);
    } else {
      terms.add(resolvedCropKey);
    }
  }

  for (const riskType of detectRiskTypes(question)) {
    for (const synonym of RISK_SYNONYMS[riskType]) terms.add(synonym);
  }

  return [...terms];
}
