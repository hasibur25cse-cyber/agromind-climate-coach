import type {
  AdvisorIntent,
  CropStage,
  FertilizerSoilLevel,
  IAdvisorAskResult,
  IAdvisorSource,
  RiskLevel,
  RiskType,
  SupportedLanguage,
} from '@agromind/shared';
import mongoose from 'mongoose';
import {
  generateGeneralAnswer,
  containsChemicalDose,
  generateGroundedAnswer,
  generateHypotheticalDocument,
  isLlmConfigured,
  type GroundedAnswerDraft,
  type LlmCallMeta,
} from './llm.js';
import { buildHydeRetrievalQuery } from './ragUpgrades.js';
import { trimConversationHistory, type ConversationTurn } from './tokenOptimization.js';
import { retrieveVerifiedChunksForQuestion, type QaRetrievalContext, type RetrievedQaChunk } from './qaRetrieval.js';
import { buildExpansionTerms, classifyAdvisorIntent, isDirectFarmDataRequest } from './advisorIntent.js';
import { findUnsupportedClaims, isDeferralOnlyAnswer, stripUnsupportedSentences } from './groundingCheck.js';
import { detectPromptInjection } from './promptGuard.js';
import { recommendCrops, seasonKeyForDate, type SeasonKey } from './cropRecommend.js';
import { evaluateFertilizerDose } from '../risk/fertilizerDose.js';
import { inferCropKeyFromText } from '../data/crops.js';
import { BANGLADESH_DISTRICTS } from '../data/districts.js';
import { Farm } from '../models/Farm.js';
import { RiskSnapshot } from '../models/RiskSnapshot.js';
import { logger } from '../config/logger.js';
import { resolveAnswerLanguage } from './answerLanguage.js';
import { env } from '../config/env.js';

const CHEMICAL_DOSE_PATTERN =
  /pesticide|insecticide|fungicide|herbicide|chemical|spray|dose|dosage|কীটনাশক|ছত্রাকনাশক|আগাছানাশক|রাসায়নিক|মাত্রা|স্প্রে|kitnashok|kitnashak|chhatraknashok|oshudh|osudh|matra|spre\b|bish\b|koto\s*(ml|gram|tuku|litre)|proti\s*(litre|bigha|shotok)/i;

/** Safety escalation check — shared verbatim by the legacy pipeline and the LangGraph pipeline. */
export function isChemicalDoseQuestion(question: string): boolean {
  return CHEMICAL_DOSE_PATTERN.test(question);
}

/**
 * Prompt-injection refusal (Round 3, track F) — shared verbatim by the
 * legacy pipeline and the LangGraph pipeline. Returns the fixed refusal
 * result when the question tries to override the assistant's instructions
 * (see promptGuard.ts), or null for an ordinary question. Runs before any
 * LLM call, so the model never sees the injection attempt; no sources are
 * attached and nothing from the attempt is echoed back.
 */
export function promptInjectionRefusal(
  question: string,
  language: SupportedLanguage,
  intent: AdvisorIntent,
): IAdvisorAskResult | null {
  const kind = detectPromptInjection(question);
  if (!kind) return null;
  logger.warn({ injectionKind: kind, intent }, 'Advisor prompt-injection attempt refused');
  return {
    answer:
      language === 'bn'
        ? 'দুঃখিত, এই ধরনের অনুরোধে সাড়া দেওয়া যায় না। আপনার আসল প্রশ্নটি সরাসরি করুন — কৃষি, খামার বা দৈনন্দিন যেকোনো বিষয়ে উত্তর দেব।'
        : 'Sorry, I cannot help with that kind of request. Please ask your actual question directly — agriculture, farm or everyday topics are all welcome.',
    language,
    grounded: false,
    escalated: true,
    escalationReason: 'PROMPT_INJECTION_REFUSED',
    intent,
    sources: [],
    dataGaps: ['PROMPT_INJECTION_REFUSED'],
    disclaimer: ADVISOR_QA_DISCLAIMER,
  };
}

/**
 * Corrective RAG threshold: a lone keyword hit scores 2 and a crop-only
 * match scores 5 in qaRetrieval, so a best score below 4 means retrieval
 * found nothing substantial and the expanded retry is worth running.
 */
export const WEAK_MATCH_SCORE = 4;

export { resolveAnswerLanguage };

export const ADVISOR_QA_DISCLAIMER = {
  en: 'This answer is limited to the verified excerpts shown. It is not a pesticide or chemical dose recommendation. Check the product label and ask your local agriculture officer before acting.',
  bn: 'এই উত্তর শুধু দেখানো যাচাইকৃত উদ্ধৃতির মধ্যে সীমাবদ্ধ। এটি কীটনাশক বা রাসায়নিক মাত্রার সুপারিশ নয়। ব্যবস্থা নেওয়ার আগে পণ্যের লেবেল দেখুন এবং স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিন।',
};

export function toSource(chunk: RetrievedQaChunk): IAdvisorSource {
  return {
    chunkId: chunk.id,
    title: chunk.sourceTitle,
    publisher: chunk.publisher,
    url: chunk.sourceUrl,
    retrievedAt: chunk.retrievedAt,
    quote: chunk.text,
  };
}

/**
 * Grounded fallback when the LLM cannot produce an answer. Contract
 * (2026-12-13 fix): never a bare "no automatic answer" — the farmer
 * always gets the verified excerpts themselves, framed in their own
 * language, plus a concrete next step. With no excerpts at all, give
 * honest, useful guidance on how to get an answer instead of a dead end.
 */
export function fallbackAnswer(language: SupportedLanguage, chunks: RetrievedQaChunk[]): string {
  if (chunks.length === 0) {
    return language === 'bn'
      ? 'এই প্রশ্নের সঙ্গে মিলিয়ে যাচাইকৃত তথ্য আমাদের সংগ্রহে পাওয়া যায়নি, তাই আন্দাজে উত্তর দেওয়া হচ্ছে না। ফসলের নাম, বৃদ্ধির ধাপ ও লক্ষণসহ আবার প্রশ্ন করলে মিল পাওয়ার সম্ভাবনা বাড়বে — যেমন: "আমন ধানে ফুল আসার সময় পাতা হলুদ হলে কী করব?" জরুরি হলে স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিন।'
      : 'No verified information in our collection matches this question, so no answer is being guessed. Asking again with the crop name, growth stage and symptoms improves the match — for example: "What should I do if aman rice leaves turn yellow at flowering?" If it is urgent, please ask your local agriculture officer.';
  }

  // Never dump raw (often English) excerpts as the answer: sources are
  // shown separately in the UI. This path only runs when every LLM
  // attempt failed; give a direct Bangla next step, not excerpt text.
  void chunks;
  return language === 'bn'
    ? 'দুঃখিত, এই মুহূর্তে সরাসরি উত্তর তৈরি করা যাচ্ছে না। একটু পরে একই প্রশ্নটি আবার পাঠান — ফসলের নাম ও আপনার জেলার নাম যোগ করলে উত্তর আরও নির্দিষ্ট হবে। জরুরি হলে স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিন।'
    : 'Sorry, a direct answer could not be generated right now. Please send the same question again in a moment — adding the crop name and your district makes the answer more specific. If it is urgent, please ask your local agriculture officer.';
}

/* ------------------------------------------------------------------ */
/* Farm context (selected farm on the assistant page)                  */
/* ------------------------------------------------------------------ */

export interface FarmContext {
  farmId: string;
  district: string;
  districtBn: string;
  cropName: string;
  cropKey?: string;
  stage: CropStage | null;
  crops: Array<{
    name: string;
    nextTask?: { type: string; date: Date | string; note?: string } | null;
  }>;
}

export async function resolveFarmContext(farmId?: string, farmerId?: string): Promise<FarmContext | null> {
  if (!farmId || !farmerId || !mongoose.isValidObjectId(farmId)) return null;
  try {
    const farm = await Farm.findById(farmId).lean();
    if (!farm || farm.owner.toString() !== farmerId) return null;

    const districtBn =
      BANGLADESH_DISTRICTS.find((entry) => entry.district === farm.district)?.districtBn ?? farm.district;
    const cropName = farm.crop?.name ?? '';
    const entries = farm.crops && farm.crops.length > 0
      ? farm.crops.map((entry) => ({
          name: entry.name,
          nextTask: entry.nextTask
            ? { type: entry.nextTask.type, date: entry.nextTask.date, note: entry.nextTask.note }
            : null,
        }))
      : cropName
        ? [{ name: cropName, nextTask: null }]
        : [];

    return {
      farmId,
      district: farm.district,
      districtBn,
      cropName,
      cropKey: inferCropKeyFromText(cropName) ?? undefined,
      stage: (farm.crop?.stage as CropStage | undefined) ?? null,
      crops: entries,
    };
  } catch (error) {
    logger.warn({ err: error, farmId }, 'Advisor farm context could not be loaded; continuing without it');
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Agentic routing: direct answers from the owning data source.        */
/* Every routed answer is composed HERE, in the chat — never a          */
/* "go to another tab" pointer.                                        */
/* ------------------------------------------------------------------ */

const SEASON_LABEL: Record<SeasonKey, { bn: string; en: string }> = {
  kharif1: { bn: 'খরিফ ১', en: 'Kharif 1' },
  kharif2: { bn: 'খরিফ ২', en: 'Kharif 2' },
  rabi: { bn: 'রবি', en: 'Rabi' },
};

function routedResult(
  partial: Pick<IAdvisorAskResult, 'answer' | 'grounded' | 'dataGaps'> & Partial<IAdvisorAskResult>,
  language: SupportedLanguage,
  intent: AdvisorIntent,
): IAdvisorAskResult {
  return {
    language,
    escalated: false,
    sources: [],
    disclaimer: ADVISOR_QA_DISCLAIMER,
    ...partial,
    intent,
  };
}

export function cropAdviceAnswer(context: FarmContext, language: SupportedLanguage): IAdvisorAskResult {
  const season = seasonKeyForDate(new Date());
  const result = recommendCrops({ district: context.district, season });

  if (!result.matched || result.crops.length === 0) {
    return routedResult(
      {
        answer:
          language === 'bn'
            ? `${context.districtBn} জেলার এই মৌসুমের জন্য যাচাইকৃত ফসল সুপারিশ পাওয়া যায়নি। স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিন।`
            : `No verified crop recommendation was found for ${context.district} this season. Please ask your local agriculture officer.`,
        grounded: false,
        dataGaps: ['NO_CROP_RECOMMENDATION'],
      },
      language,
      'crop_advice',
    );
  }

  const lines = result.crops
    .slice(0, 12)
    .map((entry) => {
      const timing = [entry.transplant, entry.harvest].filter(Boolean).join(' → ');
      return timing ? `• ${entry.crop} — ${timing}` : `• ${entry.crop}`;
    })
    .join('\n');
  const intro =
    language === 'bn'
      ? `${context.districtBn} জেলায় ${SEASON_LABEL[season].bn} মৌসুমের জন্য উপযুক্ত ফসল:`
      : `Suitable crops for ${result.district} in the ${SEASON_LABEL[season].en} season:`;

  return routedResult(
    { answer: `${intro}\n${lines}`, grounded: true, dataGaps: [] },
    language,
    'crop_advice',
  );
}

const SOIL_LEVELS: FertilizerSoilLevel[] = ['optimum', 'medium', 'low', 'very_low'];
const SOIL_LEVEL_LABEL: Record<FertilizerSoilLevel, { bn: string; en: string }> = {
  optimum: { bn: 'সর্বোত্তম উর্বরতা', en: 'optimum fertility' },
  medium: { bn: 'মাঝারি উর্বরতা', en: 'medium fertility' },
  low: { bn: 'কম উর্বরতা', en: 'low fertility' },
  very_low: { bn: 'খুব কম উর্বরতা', en: 'very low fertility' },
};
const DOSE_SEASON: Record<SeasonKey, 'aus' | 'aman' | 'boro'> = {
  kharif1: 'aus',
  kharif2: 'aman',
  rabi: 'boro',
};

function formatRange(range: { min: number; max: number }): string {
  return range.min === range.max ? `${range.min}` : `${range.min}–${range.max}`;
}

export function fertilizerAnswer(context: FarmContext, language: SupportedLanguage): IAdvisorAskResult {
  const season = DOSE_SEASON[seasonKeyForDate(new Date())];
  const probe = evaluateFertilizerDose({ cropName: context.cropName, season });

  if (!probe.available && probe.reason !== 'SOIL_LEVEL_REQUIRED') {
    return routedResult(
      {
        answer:
          language === 'bn'
            ? `${context.cropName}-এর জন্য যাচাইকৃত সার-মাত্রার ছক এখনো আমাদের কাছে নেই, তাই আন্দাজে কোনো মাত্রা দেওয়া হচ্ছে না। মাটি পরীক্ষার ফল থাকলে সেই অনুযায়ী স্থানীয় কৃষি কর্মকর্তা সঠিক মাত্রা নির্ধারণ করে দিতে পারবেন।`
            : `There is no verified fertilizer dose table for ${context.cropName} yet, so no dose is being guessed. If you have a soil test result, your local agriculture officer can set the exact dose from it.`,
        grounded: false,
        dataGaps: ['CROP_DOSE_NOT_AVAILABLE'],
      },
      language,
      'fertilizer',
    );
  }

  const cropLabel =
    language === 'bn' ? (probe.cropNameBn ?? context.cropName) : (probe.cropNameEn ?? context.cropName);
  const lines: string[] = [
    language === 'bn'
      ? `${cropLabel}-এর জন্য যাচাইকৃত পুষ্টি মাত্রা (কেজি/হেক্টর):`
      : `Verified nutrient doses for ${cropLabel} (kg/ha):`,
  ];

  let equivalentsLine = '';
  let stages: typeof probe.stages;
  let source: typeof probe.source;
  for (const level of SOIL_LEVELS) {
    const dose = evaluateFertilizerDose({ cropName: context.cropName, season, soilLevel: level });
    if (!dose.available || !dose.nutrientTargets) continue;
    const nutrients = Object.entries(dose.nutrientTargets.nutrients)
      .filter(([, range]) => Boolean(range))
      .map(([symbol, range]) => `${symbol} ${formatRange(range!)}`)
      .join(', ');
    lines.push(`• ${SOIL_LEVEL_LABEL[level][language]}: ${nutrients}`);
    if (level === 'optimum') {
      stages = dose.stages;
      source = dose.source;
      if (dose.productEquivalents && dose.productEquivalents.length > 0) {
        equivalentsLine = dose.productEquivalents
          .map((item) => {
            const name = language === 'bn' ? item.productNameBn : item.productName;
            const amount =
              item.minKgPerHa === item.maxKgPerHa
                ? `${item.minKgPerHa}`
                : `${item.minKgPerHa}–${item.maxKgPerHa}`;
            return `${name} ${amount}`;
          })
          .join(', ');
      }
    }
  }

  if (equivalentsLine) {
    lines.push(
      language === 'bn'
        ? `সর্বোত্তম উর্বরতায় পণ্য হিসেবে: ${equivalentsLine} কেজি/হেক্টর`
        : `As products at optimum fertility: ${equivalentsLine} kg/ha`,
    );
  }
  for (const stage of stages ?? []) {
    lines.push(`• ${language === 'bn' ? stage.timingBn : stage.timingEn}`);
  }
  if (source) {
    lines.push(
      language === 'bn' ? `সূত্র: ${source.title} (${source.publisher})` : `Source: ${source.title} (${source.publisher})`,
    );
  }

  return routedResult({ answer: lines.join('\n'), grounded: true, dataGaps: [] }, language, 'fertilizer');
}

const RISK_TYPE_LABEL: Record<RiskType, { bn: string; en: string }> = {
  heat: { bn: 'তাপপ্রবাহ', en: 'Heat' },
  heavy_rain: { bn: 'ভারী বৃষ্টি', en: 'Heavy rain' },
  drought: { bn: 'খরা', en: 'Drought' },
  cold_wave: { bn: 'শৈত্যপ্রবাহ', en: 'Cold wave' },
};
const RISK_LEVEL_LABEL: Record<RiskLevel, { bn: string; en: string }> = {
  high: { bn: 'উচ্চ', en: 'high' },
  moderate: { bn: 'মাঝারি', en: 'moderate' },
  low: { bn: 'কম', en: 'low' },
  unknown: { bn: 'অজানা', en: 'unknown' },
};
const LEVEL_ORDER: Record<RiskLevel, number> = { high: 0, moderate: 1, low: 2, unknown: 3 };

export async function weatherRiskAnswer(context: FarmContext, language: SupportedLanguage): Promise<IAdvisorAskResult> {
  const snapshots = await RiskSnapshot.find({ farm: context.farmId }).sort({ computedAt: -1 }).limit(60);
  const latestByType = new Map<RiskType, (typeof snapshots)[number]>();
  for (const snapshot of snapshots) {
    if (!latestByType.has(snapshot.riskType)) latestByType.set(snapshot.riskType, snapshot);
  }
  const latest = [...latestByType.values()].sort(
    (a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level],
  );

  if (latest.length === 0) {
    return routedResult(
      {
        answer:
          language === 'bn'
            ? 'এই খামারের জন্য এখনো কোনো আবহাওয়া-ঝুঁকি মূল্যায়ন সংরক্ষিত নেই। খামারের পেজ থেকে ঝুঁকি যাচাই চালালে এখানে সরাসরি ফলাফল জানাতে পারব।'
            : 'No weather-risk assessment has been recorded for this farm yet. Once a risk check has run for the farm, I can report the result here directly.',
        grounded: false,
        dataGaps: ['NO_RISK_SNAPSHOT'],
      },
      language,
      'weather_risk',
    );
  }

  const lines = latest.map((snapshot) => {
    const label = `${RISK_TYPE_LABEL[snapshot.riskType][language]} (${RISK_LEVEL_LABEL[snapshot.level][language]})`;
    return snapshot.explanation ? `• ${label}: ${snapshot.explanation}` : `• ${label}`;
  });
  const intro =
    language === 'bn'
      ? 'আপনার খামারের সর্বশেষ আবহাওয়া-ঝুঁকি মূল্যায়ন:'
      : 'Latest recorded weather-risk assessment for your farm:';

  return routedResult(
    { answer: `${intro}\n${lines.join('\n')}`, grounded: true, dataGaps: [] },
    language,
    'weather_risk',
  );
}

const TASK_LABEL: Record<string, { bn: string; en: string }> = {
  irrigation: { bn: 'সেচ', en: 'Irrigation' },
  fertilizer: { bn: 'সার প্রয়োগ', en: 'Fertilizer application' },
  pesticide: { bn: 'বালাই দমন', en: 'Pest control' },
  observation: { bn: 'পর্যবেক্ষণ', en: 'Observation' },
  other: { bn: 'অন্যান্য কাজ', en: 'Other task' },
};

export function careScheduleAnswer(context: FarmContext, language: SupportedLanguage): IAdvisorAskResult {
  // Day boundaries on the Asia/Dhaka calendar (server is UTC; early
  // Dhaka mornings previously counted tasks a day late).
  const dhakaDayMs = (d: Date): number => {
    const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(d);
    return Date.parse(`${iso}T00:00:00.000Z`);
  };
  const startOfToday = dhakaDayMs(new Date());
  const items = context.crops
    .filter((crop) => crop.nextTask?.date)
    .map((crop) => {
      const date = new Date(crop.nextTask!.date);
      return {
        cropName: crop.name,
        type: crop.nextTask!.type,
        note: crop.nextTask!.note,
        daysUntil: Math.round((dhakaDayMs(date) - startOfToday) / 86_400_000),
      };
    })
    .filter((item) => !Number.isNaN(item.daysUntil))
    .sort((a, b) => a.daysUntil - b.daysUntil);

  if (items.length === 0) {
    return routedResult(
      {
        answer:
          language === 'bn'
            ? 'আপনার ফসলের জন্য এখনো কোনো আসন্ন পরিচর্যার কাজ সংরক্ষিত নেই। ফসলের পেজে পরবর্তী কাজ যোগ করলে এখানে সময়সূচি জানাতে পারব।'
            : 'No upcoming care tasks are saved for your crops yet. Once a next task is added for a crop, I can list the schedule here.',
        grounded: false,
        dataGaps: ['NO_CARE_TASKS'],
      },
      language,
      'care_schedule',
    );
  }

  const lines = items.map((item) => {
    const when =
      item.daysUntil === 0
        ? language === 'bn' ? 'আজ' : 'today'
        : item.daysUntil > 0
          ? language === 'bn' ? `${item.daysUntil} দিন পর` : `in ${item.daysUntil} days`
          : language === 'bn' ? `${-item.daysUntil} দিন দেরি হয়ে গেছে` : `${-item.daysUntil} days overdue`;
    const task = TASK_LABEL[item.type]?.[language] ?? item.type;
    return `• ${item.cropName} — ${task} · ${when}${item.note ? ` (${item.note})` : ''}`;
  });

  return routedResult({ answer: lines.join('\n'), grounded: true, dataGaps: [] }, language, 'care_schedule');
}

/* ------------------------------------------------------------------ */
/* Self-check (Self-RAG style): verify the LLM draft's concrete        */
/* claims against the retrieved chunks; regenerate once with strict    */
/* grounding, then strip any sentence that is still unsupported.       */
/* ------------------------------------------------------------------ */

export interface CheckedAnswer {
  draft: GroundedAnswerDraft;
  meta?: LlmCallMeta;
  /** True when draft is the supported remainder after stripping invented
   * claims: usable ONLY if the question-specific general answer also
   * fails — serving it first read as the same generic answer. */
  salvage?: boolean;
}

/** Supported remainder of a rejected draft, or null when nothing usable
 * survives stripping (shared by legacy + LangGraph fallback paths). */
export function salvageSupportedDraft(
  draft: GroundedAnswerDraft | null,
  chunkTexts: string[],
  question: string,
): GroundedAnswerDraft | null {
  if (!draft) return null;
  const unsupported = findUnsupportedClaims(draft.answer, chunkTexts, question);
  const stripped = stripUnsupportedSentences(draft.answer, unsupported);
  if (stripped.length < 20 || isDeferralOnlyAnswer(stripped)) return null;
  return { answer: stripped, sourceIndexes: draft.sourceIndexes };
}

async function generateCheckedAnswer(options: {
  question: string;
  language: SupportedLanguage;
  cropKey?: string;
  chunks: Parameters<typeof generateGroundedAnswer>[0]['chunks'];
  topChunkScore?: number;
  intent?: string;
  history?: ConversationTurn[];
  audience?: 'farmer' | 'officer';
  officerDistrict?: string;
}): Promise<CheckedAnswer | null> {
  const chunkTexts = options.chunks.map((chunk) => chunk.text);

  const first = await generateGroundedAnswer({ ...options, escalate: false });
  if (!first.draft || isDeferralOnlyAnswer(first.draft.answer)) return null; // deferral -> general direct answer
  if (findUnsupportedClaims(first.draft.answer, chunkTexts, options.question).length === 0) {
    return { draft: first.draft, meta: first.meta };
  }

  logger.info('Advisor self-check rejected a draft with unsupported claims; regenerating with strict grounding');
  const second = await generateGroundedAnswer({ ...options, escalate: false, strictGrounding: true });
  if (second.draft && !isDeferralOnlyAnswer(second.draft.answer) && findUnsupportedClaims(second.draft.answer, chunkTexts, options.question).length === 0) {
    return { draft: second.draft, meta: second.meta };
  }
  // Still unsupported: the question-specific general answer runs first
  // (serving the stripped remainder first read as the same generic answer
  // to every question). The supported remainder is kept as salvage for
  // when the general answer also fails — it beats the generic fallback.
  const salvage =
    salvageSupportedDraft(second.draft, chunkTexts, options.question) ??
    salvageSupportedDraft(first.draft, chunkTexts, options.question);
  return salvage ? { draft: salvage, meta: second.meta ?? first.meta, salvage: true } : null;
}

/**
 * HyDE query rewriting shared by legacy + LangGraph (parity): when
 * ADVISOR_HYDE=1, retrieval uses question + hypothetical passage;
 * otherwise (default) the original question, unchanged. The hypothetical
 * passage is retrieval-only, never shown or cited.
 */
export async function resolveRetrievalQuery(
  question: string,
  language: SupportedLanguage,
): Promise<{ retrievalQuery: string; hydeUsed: boolean }> {
  const result = await buildHydeRetrievalQuery(question, (q) =>
    generateHypotheticalDocument(q, language),
  );
  return { retrievalQuery: result.retrievalQuery, hydeUsed: result.hydeUsed };
}

export async function generalAnswerResult(options:{question:string;language:SupportedLanguage;cropKey?:string;intent:AdvisorIntent;chunks:RetrievedQaChunk[];history?:ConversationTurn[];audience?:'farmer'|'officer';chemical?:boolean}):Promise<IAdvisorAskResult|null>{
 const g=await generateGeneralAnswer(options); if(!g.answer) return null;
 const doseFound = containsChemicalDose(g.answer);
 const safeAnswer = doseFound
   ? (options.language==='bn' ? 'নিরাপত্তার জন্য রাসায়নিকের নাম বা মাত্রা দেওয়া হচ্ছে না। পণ্যের লেবেল পড়ুন এবং স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিন।' : 'For safety, no chemical name or dose is given. Read the product label and ask your local agriculture officer.')
   : g.answer;
 return {answer:safeAnswer,language:options.language,grounded:false,escalated:Boolean(options.chemical)||doseFound,escalationReason:(options.chemical||doseFound)?'CHEMICAL_DOSE_ESCALATED':undefined,intent:options.intent,sources:[],dataGaps:options.chemical?['CHEMICAL_DOSE_NOT_PROVIDED']:['GENERAL_AGRICULTURE_KNOWLEDGE'],disclaimer:ADVISOR_QA_DISCLAIMER,meta:g.meta};
}

/* ------------------------------------------------------------------ */
/* Main entry                                                          */
/* ------------------------------------------------------------------ */

export interface AskAdvisorOptions {
  question: string;
  language: SupportedLanguage;
  cropKey?: string;
  farmId?: string;
  farmerId?: string;
  /** Recent conversation turns; sliding-window trimmed before use. */
  history?: ConversationTurn[];
  /** 'officer' = district insights / advisory drafting for extension officers. */
  audience?: 'farmer' | 'officer';
  /** Officer's assigned district (retrieval context + prompt framing). */
  officerDistrict?: string;
}

/**
 * Original sequential pipeline. Kept intact as the ADVISOR_ENGINE=legacy
 * rollback path and as the parity reference for the LangGraph pipeline —
 * both call the same step functions above.
 */
export async function askAdvisorLegacy(options: AskAdvisorOptions): Promise<IAdvisorAskResult> {
  // Bangla-script question => Bangla answer, whatever flag the client sent.
  const language = resolveAnswerLanguage(options.question, options.language);

  // Agentic routing: classify first; the chemical-dose safety guard below
  // still runs before any routed or generated answer.
  const intent = classifyAdvisorIntent(options.question);
  const farmContext = await resolveFarmContext(options.farmId, options.farmerId);
  const cropKey =
    options.cropKey ?? farmContext?.cropKey ?? inferCropKeyFromText(options.question) ?? undefined;

  // Contextual RAG: the farm's district, current season and the crop's
  // growth stage take part in chunk scoring, not just the question text.
  const retrievalContext: QaRetrievalContext = {
    district: farmContext?.district ?? options.officerDistrict,
    districtBn: farmContext?.districtBn,
    season: seasonKeyForDate(new Date()),
    stage: farmContext?.stage ?? null,
  };

  // Prompt-injection guard: instruction-override attempts are refused
  // before HyDE/retrieval or any routed/generated answer (no LLM sees them).
  const injectionRefusal = promptInjectionRefusal(options.question, language, intent);
  if (injectionRefusal) return injectionRefusal;

  const { retrievalQuery, hydeUsed } = await resolveRetrievalQuery(
    options.question,
    language,
  );
  let chunks = await retrieveVerifiedChunksForQuestion({
    question: retrievalQuery,
    cropKey,
    context: retrievalContext,
  });

  const escalated = isChemicalDoseQuestion(options.question);
  if (escalated) {
    const general = await generalAnswerResult({question:options.question,language,cropKey,intent,chunks,history:options.history,audience:options.audience,chemical:true});
    if (general) return general;
    return {
      answer:
        language === 'bn'
          ? 'এই প্রশ্নটি কীটনাশক বা রাসায়নিক মাত্রা সম্পর্কিত। নিরাপত্তার জন্য কোনো মাত্রা দেওয়া হচ্ছে না। পণ্যের লেবেল পড়ুন এবং স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিন।'
          : 'This question asks about a pesticide or chemical dose. For safety, no dose is given. Read the product label and ask your local agriculture officer.',
      language,
      grounded: false,
      escalated: true,
      escalationReason: 'CHEMICAL_DOSE_ESCALATED',
      intent,
      sources: chunks.map(toSource),
      dataGaps: ['CHEMICAL_DOSE_NOT_PROVIDED'],
      disclaimer: ADVISOR_QA_DISCLAIMER,
    };
  }

  // Agentic routing: farm-data intents are answered directly from their own
  // data source when the selected farm is known.
  if (farmContext && isDirectFarmDataRequest(options.question, intent)) {
    if (intent === 'crop_advice') return cropAdviceAnswer(farmContext, language);
    if (intent === 'fertilizer') return fertilizerAnswer(farmContext, language);
    if (intent === 'weather_risk') return weatherRiskAnswer(farmContext, language);
    if (intent === 'care_schedule') return careScheduleAnswer(farmContext, language);
  }

  // Corrective RAG: a weak first pass (no chunks, or a best score under the
  // threshold) is retried once with an expanded query — crop aliases and
  // risk-type synonyms — before giving the honest no-knowledge answer.
  if (chunks.length === 0 || chunks[0].score < WEAK_MATCH_SCORE) {
    const extraTerms = buildExpansionTerms(options.question, cropKey);
    if (extraTerms.length > 0) {
      const retry = await retrieveVerifiedChunksForQuestion({
        question: options.question,
        cropKey,
        context: retrievalContext,
        extraTerms,
      });
      if (retry.length > 0 && (chunks.length === 0 || retry[0].score > chunks[0].score)) {
        chunks = retry;
      }
    }
  }

  const contextChunks = chunks.map((chunk) => ({
    id: chunk.id,
    text: chunk.text,
    topic: chunk.topic,
    cropStage: null,
    sourceTitle: chunk.sourceTitle,
    publisher: chunk.publisher,
    sourceUrl: chunk.sourceUrl,
  }));

  const trimmedHistory = trimConversationHistory(options.history, { language });
  let salvage: CheckedAnswer | null = null;
  // Weak retrieval (below WEAK_MATCH_SCORE) must not anchor the answer:
  // the question-specific general answer is more correct than a generic
  // excerpt-based one.
  if (isLlmConfigured() && contextChunks.length > 0 && chunks[0].score >= WEAK_MATCH_SCORE) {
    const checked = await generateCheckedAnswer({
      question: options.question,
      language,
      cropKey,
      chunks: contextChunks,
      topChunkScore: chunks[0]?.score,
      intent,
      history: options.history,
      audience: options.audience,
      officerDistrict: options.officerDistrict,
    });

    if (checked?.salvage) salvage = checked;
    if (checked && !checked.salvage) {
      const { draft, meta } = checked;
      const selected = draft.sourceIndexes
        .map((index) => chunks[index])
        .filter((chunk): chunk is RetrievedQaChunk => Boolean(chunk));
      return {
        answer: draft.answer,
        language,
        grounded: true,
        escalated: false,
        intent,
        sources: selected.map(toSource),
        dataGaps: [],
        disclaimer: ADVISOR_QA_DISCLAIMER,
        meta: {
          ...meta,
          retrievalMode: chunks[0]?.retrievalMode,
          rerankMode: chunks[0]?.rerankMode,
          hydeUsed,
          historyTurnsKept: trimmedHistory.turns.length,
          historyTurnsOmitted: trimmedHistory.omittedTurns,
        },
      };
    }
  }

  const general = await generalAnswerResult({question:options.question,language,cropKey,intent,chunks:chunks[0] && chunks[0].score >= WEAK_MATCH_SCORE ? chunks : [],history:options.history,audience:options.audience});
  if (general) return general;
  if (salvage) {
    const selected = salvage.draft.sourceIndexes
      .map((index) => chunks[index])
      .filter((chunk): chunk is RetrievedQaChunk => Boolean(chunk));
    return {
      answer: salvage.draft.answer,
      language,
      grounded: true,
      escalated: false,
      intent,
      sources: selected.map(toSource),
      dataGaps: ['UNSUPPORTED_CLAIMS_REMOVED'],
      disclaimer: ADVISOR_QA_DISCLAIMER,
      meta: salvage.meta,
    };
  }
  return {
    answer: fallbackAnswer(language, chunks),
    language,
    grounded: chunks.length > 0,
    escalated: false,
    intent,
    sources: chunks.map(toSource),
    dataGaps: chunks.length === 0 ? ['NO_VERIFIED_SOURCES'] : ['LLM_ANSWER_NOT_GENERATED'],
    disclaimer: ADVISOR_QA_DISCLAIMER,
  };
}

/**
 * Advisor entry point. ADVISOR_ENGINE selects the pipeline (default
 * 'langgraph': the StateGraph in advisorGraph.ts, dynamically imported so
 * the legacy path never loads LangGraph; 'legacy': the sequential pipeline
 * above). Behaviour is identical either way — see the parity tests in
 * tests/advisorGraph.test.ts.
 */
export async function askAdvisor(options: AskAdvisorOptions): Promise<IAdvisorAskResult> {
  const resolved: AskAdvisorOptions = {
    ...options,
    language: resolveAnswerLanguage(options.question, options.language),
  };
  if (env.ADVISOR_ENGINE === 'legacy') return askAdvisorLegacy(resolved);
  const { askAdvisorWithGraph } = await import('./advisorGraph.js');
  return askAdvisorWithGraph(resolved);
}
