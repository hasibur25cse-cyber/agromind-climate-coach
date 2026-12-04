import type {
  IRotationEvidenceCard,
  IRotationSequenceItem,
  IRotationSuggestion,
  IRotationSuggestResponse,
  IrrigationAccess,
  MachineryAccess,
  RotationPriority,
} from '@agromind/shared';
import { KnowledgeChunk } from '../models/KnowledgeChunk.js';
import { getCropCatalogEntry } from '../data/crops.js';
import { inferCropKey, LOCAL_VERIFICATION_RISK, LOCAL_VERIFICATION_RISK_BN } from './rotationEngine.js';

/**
 * Ranking weights are documented assumptions, not verified agronomy. They are
 * intentionally simple and are surfaced in every suggestion as an "assumption"
 * evidence card.
 */
function cropWaterDemand(cropKey: string): number {
  return getCropCatalogEntry(cropKey)?.rotationWaterDemand ?? 0.5;
}

const PULSE_CROPS = new Set(['lentil', 'mungbean']);

export interface SuggestRotationOptions {
  priority?: RotationPriority;
  irrigationAccess?: IrrigationAccess;
  machinery?: MachineryAccess;
}

interface PopulatedChunk {
  metadata?: Record<string, unknown>;
  source?: {
    title?: string;
    publisher?: string;
    url?: string;
    retrievedAt?: Date | string;
  } | string;
}

interface RotationOption {
  id: string;
  nameEn: string;
  nameBn: string;
  baseline: boolean;
  sequence: IRotationSequenceItem[];
  sourceName: string;
  sourceUrl: string;
  retrievedAt: Date | string;
  sourceQuote: string;
  dataGaps: string[];
  cropsPerYear: number;
  waterDemandScore: number;
  soilBenefit: number;
  irrigationDependence: number;
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function parseSequence(value: unknown): IRotationSequenceItem[] {
  if (!Array.isArray(value)) return [];
  const result: IRotationSequenceItem[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const cropName = typeof item.cropName === 'string' ? item.cropName : null;
    const startMonth = Number(item.startMonth);
    const endMonth = Number(item.endMonth);
    if (
      !cropName ||
      !Number.isInteger(startMonth) ||
      !Number.isInteger(endMonth) ||
      startMonth < 1 ||
      startMonth > 12 ||
      endMonth < 1 ||
      endMonth > 12
    ) {
      continue;
    }
    result.push({
      cropName,
      cropKey:
        typeof item.cropKey === 'string' ? item.cropKey : inferCropKey(cropName) ?? undefined,
      startMonth,
      endMonth,
    });
  }
  return result;
}

function compareOptions(
  a: RotationOption,
  b: RotationOption,
  priority: RotationPriority,
  options: SuggestRotationOptions,
): number {
  if (options.irrigationAccess === 'rainfed' && a.waterDemandScore !== b.waterDemandScore) {
    return a.waterDemandScore - b.waterDemandScore;
  }

  if (options.machinery === 'not_available' && a.cropsPerYear !== b.cropsPerYear) {
    return a.cropsPerYear - b.cropsPerYear;
  }

  switch (priority) {
    case 'save_water':
      if (a.waterDemandScore !== b.waterDemandScore) {
        return a.waterDemandScore - b.waterDemandScore;
      }
      return b.soilBenefit - a.soilBenefit;
    case 'improve_soil':
      if (a.soilBenefit !== b.soilBenefit) return b.soilBenefit - a.soilBenefit;
      return a.waterDemandScore - b.waterDemandScore;
    case 'reduce_cost':
      if (a.irrigationDependence !== b.irrigationDependence) {
        return a.irrigationDependence - b.irrigationDependence;
      }
      return a.cropsPerYear - b.cropsPerYear;
    case 'max_yield':
    default:
      if (a.cropsPerYear !== b.cropsPerYear) return b.cropsPerYear - a.cropsPerYear;
      return a.waterDemandScore - b.waterDemandScore;
  }
}

function rationaleFor(
  option: RotationOption,
  baseline: RotationOption,
): { en: string; bn: string } {
  if (option.baseline) {
    return {
      en: 'Common baseline: two rice crops with a fallow period. It usually needs reliable irrigation.',
      bn: 'সাধারণ ভিত্তি: পতিত সময়সহ দুইটি ধান ফসল। সাধারণত নির্ভরযোগ্য সেচ প্রয়োজন।',
    };
  }

  const en: string[] = [];
  const bn: string[] = [];

  if (option.cropsPerYear >= 3) {
    en.push(
      `${option.cropsPerYear} crops per year can raise total output but needs more labour and management.`,
    );
    bn.push(
      `${option.cropsPerYear}টি ফসল প্রতি বছর মোট উৎপাদন বাড়াতে পারে, তবে বেশি শ্রম ও ব্যবস্থাপনা লাগে।`,
    );
  }
  if (option.soilBenefit > 0) {
    en.push('Includes a pulse crop, which can support soil fertility and spread risk.');
    bn.push('একটি ডাল ফসল আছে, যা মাটির উর্বরতা ও ঝুঁকি ছড়াতে সহায়ক হতে পারে।');
  }
  if (option.waterDemandScore < baseline.waterDemandScore) {
    en.push('Lower modeled water demand than the rice-rice baseline.');
    bn.push('ধান-ধানের ভিত্তির চেয়ে মডেল করা পানির চাহিদা কম।');
  }
  if (option.irrigationDependence < baseline.irrigationDependence) {
    en.push('Less rice-dependent, so it may fit limited-irrigation situations better.');
    bn.push('ধানের উপর কম নির্ভরশীল, তাই সীমিত সেচের ক্ষেত্রে বেশি মানানসই হতে পারে।');
  }
  if (en.length === 0) {
    en.push('Ranked by the selected priority using documented assumptions.');
    bn.push('নির্বাচিত অগ্রাধিকার অনুযায়ী ডকুমেন্টেড অনুমানের ভিত্তিতে র‍্যাংক করা হয়েছে।');
  }

  return { en: en.join(' '), bn: bn.join(' ') };
}

function toSuggestion(
  option: RotationOption,
  baseline: RotationOption,
  priority: RotationPriority,
  options: SuggestRotationOptions,
): IRotationSuggestion {
  const dataGaps = [...option.dataGaps];
  if (options.machinery === 'not_available') {
    dataGaps.push('MACHINERY_CONSTRAINT_NOT_MODELED');
  }
  if (options.irrigationAccess === 'rainfed' && option.irrigationDependence > 0.5) {
    dataGaps.push('RAINFED_CONSTRAINT_CONFLICT');
  }

  const rationale = rationaleFor(option, baseline);

  const verificationNote = `${LOCAL_VERIFICATION_RISK} ${LOCAL_VERIFICATION_RISK_BN}`;
  const evidence: IRotationEvidenceCard[] = [
    {
      id: `source-${option.id}`,
      label: 'research/extension source',
      title: `Source: ${option.sourceName}`,
      detail: option.sourceQuote,
      sourceName: option.sourceName,
      sourceUrl: option.sourceUrl,
      retrievedAt: option.retrievedAt,
      localVerificationRisk: verificationNote,
    },
  ];

  if (!option.baseline) {
    evidence.push({
      id: `ranking-${option.id}`,
      label: 'assumption',
      title: 'Ranking heuristic',
      detail: `Ranked for ${priority} using crop count, modeled water demand, pulse share and irrigation dependence. These weights are documented assumptions, not verified agronomy.`,
      localVerificationRisk: verificationNote,
    });
  }

  return {
    id: option.id,
    name: option.nameEn,
    nameBn: option.nameBn,
    sequence: option.sequence,
    baseline: option.baseline,
    cropsPerYear: option.cropsPerYear,
    waterDemandScore: option.waterDemandScore,
    soilBenefit: option.soilBenefit,
    irrigationDependence: option.irrigationDependence,
    rationaleEn: rationale.en,
    rationaleBn: rationale.bn,
    evidence,
    dataGaps: [...new Set(dataGaps)],
  };
}

export async function suggestRotations(
  options: SuggestRotationOptions = {},
): Promise<IRotationSuggestResponse> {
  const priority = options.priority ?? 'max_yield';

  const [verifiedChunks, unverifiedChunks, verifiedWaterNeeds] = await Promise.all([
    KnowledgeChunk.find({ topic: 'rotation-option', status: 'verified' })
      .populate('source')
      .lean(),
    KnowledgeChunk.find({
      status: 'needs_verification',
      topic: { $in: ['water-need', 'rotation-option'] },
    })
      .populate('source')
      .lean(),
    KnowledgeChunk.find({ topic: 'water-need', status: 'verified' }).lean(),
  ]);

  const verifiedWaterNeedKeys = new Set<string>();
  for (const chunk of verifiedWaterNeeds as unknown as PopulatedChunk[]) {
    const cropKey = chunk.metadata?.cropKey;
    if (typeof cropKey === 'string') verifiedWaterNeedKeys.add(cropKey);
  }

  const rotationOptions: RotationOption[] = [];

  for (const raw of verifiedChunks as unknown as PopulatedChunk[]) {
    const metadata = raw.metadata;
    if (!metadata || metadata.selectable === false) continue;

    const id = typeof metadata.rotationId === 'string' ? metadata.rotationId : null;
    const sequence = parseSequence(metadata.sequence);
    if (!id || sequence.length === 0) continue;

    const source = typeof raw.source === 'object' && raw.source !== null ? raw.source : null;
    const cropKeys = sequence
      .map((item) => item.cropKey ?? inferCropKey(item.cropName))
      .filter((key): key is string => Boolean(key));
    const cropsPerYear = sequence.length;
    const waterDemandScore = round(
      cropKeys.reduce((sum, key) => sum + cropWaterDemand(key), 0) /
        Math.max(cropsPerYear, 1),
    );
    const pulses = cropKeys.filter((key) => PULSE_CROPS.has(key)).length;
    const soilBenefit = round(pulses / Math.max(cropsPerYear, 1));
    const riceCount = cropKeys.filter((key) => key === 'rice').length;
    const irrigationDependence = round(riceCount / Math.max(cropsPerYear, 1));

    rotationOptions.push({
      id,
      nameEn: typeof metadata.nameEn === 'string' ? metadata.nameEn : id,
      nameBn: typeof metadata.nameBn === 'string' ? metadata.nameBn : id,
      baseline: metadata.baseline === true,
      sequence,
      sourceName: source?.title ?? 'Verified rotation source',
      sourceUrl:
        source?.url ?? (typeof metadata.sourceUrl === 'string' ? metadata.sourceUrl : ''),
      retrievedAt: source?.retrievedAt ?? new Date(),
      sourceQuote:
        typeof metadata.sourceQuote === 'string'
          ? metadata.sourceQuote
          : 'This rotation is documented in the cited source.',
      dataGaps: Array.isArray(metadata.dataGaps)
        ? metadata.dataGaps.filter((value): value is string => typeof value === 'string')
        : [],
      cropsPerYear,
      waterDemandScore,
      soilBenefit,
      irrigationDependence,
    });
  }

  const baseline = rotationOptions.find((option) => option.baseline) ?? rotationOptions[0];
  if (!baseline) {
    throw new Error('No verified rotation options are available');
  }

  const alternatives = rotationOptions
    .filter((option) => option.id !== baseline.id)
    .sort((a, b) => compareOptions(a, b, priority, options))
    .slice(0, 2);

  const needsVerification: IRotationSuggestResponse['needsVerification'] = [];
  const seenNeedsVerification = new Set<string>();

  for (const raw of unverifiedChunks as unknown as PopulatedChunk[]) {
    const metadata = raw.metadata;
    if (!metadata) continue;

    let cropKey = typeof metadata.cropKey === 'string' ? metadata.cropKey : null;
    let cropName =
      typeof metadata.cropNameEn === 'string'
        ? metadata.cropNameEn
        : cropKey ?? 'Unknown crop';

    if (!cropKey) {
      const sequence = parseSequence(metadata.sequence);
      const unresolvedCrop = sequence.find((item) => {
        const key = item.cropKey ?? inferCropKey(item.cropName);
        return key ? !verifiedWaterNeedKeys.has(key) : true;
      });
      if (unresolvedCrop) {
        cropKey = unresolvedCrop.cropKey ?? inferCropKey(unresolvedCrop.cropName);
        cropName = unresolvedCrop.cropName;
      }
    }

    if (!cropKey || seenNeedsVerification.has(cropKey)) continue;
    seenNeedsVerification.add(cropKey);
    needsVerification.push({
      cropKey,
      cropName,
      reason:
        typeof metadata.reason === 'string'
          ? metadata.reason
          : 'WATER_NEED_NOT_VERIFIED',
    });
  }

  return {
    baseline: toSuggestion(baseline, baseline, priority, options),
    alternatives: alternatives.map((option) =>
      toSuggestion(option, baseline, priority, options),
    ),
    needsVerification,
    rankingBasis: priority,
    constraints: {
      irrigationAccess: options.irrigationAccess,
      machinery: options.machinery,
    },
    noteEn:
      'Suggestions are ranked with documented assumptions, not verified agronomy. They do not replace local extension advice.',
    noteBn:
      'পরামর্শগুলো ডকুমেন্টেড অনুমানের ভিত্তিতে র‍্যাংক করা; যাচাইকৃত কৃষিবিজ্ঞান নয়। এগুলো স্থানীয় কৃষি সম্প্রসারণ পরামর্শের বিকল্প নয়।',
  };
}
