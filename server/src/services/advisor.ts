import type { AdviceFeedbackChoice, RiskLevel, RiskType, SupportedLanguage } from '@agromind/shared';
import { AppError } from '../middleware/AppError.js';
import { AdviceRecord } from '../models/AdviceRecord.js';
import { AdviceFeedback } from '../models/AdviceFeedback.js';
import { AuditLog } from '../models/AuditLog.js';
import { RiskSnapshot, type IRiskSnapshotDocument } from '../models/RiskSnapshot.js';
import { Farm } from '../models/Farm.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import type { IFarmDocument } from '../models/Farm.js';
import { evaluateLatestRisks } from '../risk/engine.js';
import {
  addDays,
  getWeatherRange,
  toIsoDate,
  WeatherServiceError,
} from './nasaPower.js';
import { retrieveVerifiedChunks, type RetrievedChunk } from './retrieval.js';
import { activeLlmModel, generateGroundedAdvice, isLlmConfigured } from './llm.js';

const CURRENT_RISK_WINDOW_DAYS = 45;
const RISK_FRESHNESS_MS = 6 * 60 * 60 * 1000;
const SEVERITY: Record<RiskLevel, number> = { unknown: 0, low: 1, moderate: 2, high: 3 };
const RISK_ORDER: RiskType[] = ['heat', 'heavy_rain', 'drought', 'cold_wave'];

function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function currentWindow(): { startDate: string; endDate: string } {
  const endDate = toIsoDate(new Date());
  return { startDate: addDays(endDate, -(CURRENT_RISK_WINDOW_DAYS - 1)), endDate };
}

async function computeFreshRisks(farm: IFarmDocument): Promise<IRiskSnapshotDocument[]> {
  const { startDate, endDate } = currentWindow();

  let weather;
  try {
    weather = await getWeatherRange({
      latitude: farm.location.coordinates[1],
      longitude: farm.location.coordinates[0],
      startDate,
      endDate,
      forceRefresh: true,
    });
  } catch (error) {
    if (error instanceof WeatherServiceError) {
      throw new AppError(error.message, error.statusCode, error.code);
    }
    throw error;
  }

  const assessments = evaluateLatestRisks(weather, {
    crop: farm.crop.name,
    stage: farm.crop.stage ?? null,
  });

  const computedAt = new Date();
  const dataThrough = String(assessments[0]?.inputs.dataThrough ?? weather.lastValidDate ?? '');
  const payloads = assessments.map((assessment) => ({
    farm: farm._id,
    computedAt,
    riskType: assessment.riskType,
    level: assessment.level,
    score: assessment.score,
    explanation: assessment.explanation,
    inputs: assessment.inputs,
    ruleVersion: assessment.ruleVersion,
    ruleId: assessment.ruleId,
    confidence: assessment.confidence,
    dataSources: assessment.dataSources,
  }));

  const saved = await RiskSnapshot.insertMany(payloads);

  await AuditLog.create({
    actor: 'system',
    action: 'risk_refresh',
    entity: 'farm',
    entityId: farm.id,
    meta: {
      trigger: 'advice_generation',
      dataThrough,
      cacheStatus: weather.cacheStatus,
      assessed: saved.length,
      alerts: saved.filter((item) => item.level === 'moderate' || item.level === 'high').length,
    },
  });

  return saved;
}

async function getLatestRisks(farm: IFarmDocument): Promise<IRiskSnapshotDocument[]> {
  const snapshots = await RiskSnapshot.find({ farm: farm._id })
    .sort({ computedAt: -1 })
    .limit(60);

  const latestByType = new Map<RiskType, IRiskSnapshotDocument>();
  for (const snapshot of snapshots) {
    if (!latestByType.has(snapshot.riskType)) latestByType.set(snapshot.riskType, snapshot);
  }

  const latest = [...latestByType.values()];
  const newest = latest.reduce<Date | null>(
    (value, snapshot) => {
      const computedAt = new Date(snapshot.computedAt);
      return !value || computedAt > value ? computedAt : value;
    },
    null,
  );
  const isStale = !newest || Date.now() - newest.getTime() > RISK_FRESHNESS_MS;

  if (isStale) {
    try {
      return await computeFreshRisks(farm);
    } catch (error) {
      if (latest.length > 0) {
        logger.warn({ err: error, farmId: farm.id }, 'Could not refresh risk before advice; using latest stored snapshots');
        return latest;
      }
      throw error;
    }
  }

  return latest;
}

function selectTargetRisk(snapshots: IRiskSnapshotDocument[]): IRiskSnapshotDocument {
  const active = snapshots
    .filter((snapshot) => snapshot.level === 'moderate' || snapshot.level === 'high')
    .sort((a, b) => {
      const severity = SEVERITY[b.level] - SEVERITY[a.level];
      if (severity !== 0) return severity;
      return RISK_ORDER.indexOf(a.riskType) - RISK_ORDER.indexOf(b.riskType);
    });

  if (active.length === 0) {
    throw new AppError(
      'No verified moderate or high climate risk is active for this farm, so no advice was generated.',
      409,
      'NO_ACTIVE_RISK',
    );
  }

  return active[0];
}

function downgrade(confidence: RiskLevel): RiskLevel {
  if (confidence === 'high') return 'moderate';
  if (confidence === 'moderate') return 'low';
  return 'low';
}

function fallbackWhy(risk: IRiskSnapshotDocument, language: SupportedLanguage): string {
  if (language === 'en') {
    return 'This guidance is based only on verified agronomic sources and the recorded climate risk. Check the field before acting.';
  }
  return `${risk.explanation} এই পরামর্শ শুধু যাচাইকৃত কৃষি সূত্র ও রেকর্ড করা জলবায়ু ঝুঁকির ভিত্তিতে দেওয়া হয়েছে। কাজ করার আগে জমির বর্তমান অবস্থা দেখে নিন।`;
}

function mapActions(
  chunks: RetrievedChunk[],
  drafts: { text: string; chunkIndex: number }[] | null,
): Array<{ text: string; sourceChunk?: string; sourceUrl: string }> {
  if (!drafts || drafts.length === 0) {
    return chunks.map((chunk) => ({
      text: chunk.text,
      sourceChunk: /^[0-9a-fA-F]{24}$/.test(chunk.id) ? chunk.id : undefined,
      sourceUrl: chunk.sourceUrl,
    }));
  }

  return drafts.map((draft) => {
    const chunk = chunks[draft.chunkIndex];
    return {
      text: draft.text,
      sourceChunk: /^[0-9a-fA-F]{24}$/.test(chunk.id) ? chunk.id : undefined,
      sourceUrl: chunk.sourceUrl,
    };
  });
}

export interface AdviceResult {
  id: string;
  farmId: string;
  riskSnapshotId: string;
  language: SupportedLanguage;
  actions: Array<{ text: string; sourceChunk?: string; sourceUrl: string }>;
  whyThisAdvice: string;
  confidence: RiskLevel;
  escalatedToOfficer: boolean;
  createdAt: Date;
}

export async function generateAdvice(options: {
  farm: IFarmDocument;
  language: SupportedLanguage;
  actorId: string;
}): Promise<AdviceResult> {
  const { farm, language, actorId } = options;
  const startedAt = Date.now();

  const snapshots = await getLatestRisks(farm);
  const risk = selectTargetRisk(snapshots);

  const chunks = await retrieveVerifiedChunks({
    cropName: farm.crop.name,
    riskType: risk.riskType,
    stage: farm.crop.stage ?? null,
  });

  const effectiveChunks = chunks.length > 0 ? chunks : [{
    id: 'risk-engine-general', text: risk.explanation, topic: risk.riskType, cropStage: farm.crop.stage ?? null,
    sourceTitle: 'AgroMind risk engine', publisher: 'AgroMind', sourceUrl: '',
  } as RetrievedChunk];

  const inputs = risk.inputs as Record<string, unknown>;
  const llmResult = await generateGroundedAdvice(
    {
      riskType: risk.riskType,
      level: risk.level,
      explanation: risk.explanation,
      observedValue: typeof inputs.observedValue === 'number' ? inputs.observedValue : null,
      threshold: typeof inputs.threshold === 'number' ? inputs.threshold : null,
      unit: typeof inputs.unit === 'string' ? inputs.unit : null,
      crop: farm.crop.name,
      stage: farm.crop.stage ?? null,
      language,
    },
    effectiveChunks,
  );
  const draft = llmResult.draft;

  const actions = mapActions(effectiveChunks, draft?.actions ?? null);
  const usedLlm = Boolean(draft);
  const recordLanguage: SupportedLanguage = usedLlm ? language : 'bn';
  const whyThisAdvice = draft?.whyThisAdvice ?? fallbackWhy(risk, recordLanguage);
  const confidence = usedLlm ? risk.confidence : downgrade(risk.confidence);
  const escalatedToOfficer = risk.level === 'high';

  const record = await AdviceRecord.create({
    farm: farm._id,
    riskSnapshot: risk._id,
    language: recordLanguage,
    actions,
    whyThisAdvice,
    confidence,
    escalatedToOfficer,
  });

  await AuditLog.create({
    actor: actorId,
    action: 'advice_generate',
    entity: 'advice_record',
    entityId: record.id,
    meta: {
      farmId: farm.id,
      riskType: risk.riskType,
      riskLevel: risk.level,
      riskSnapshotId: risk.id,
      ruleId: risk.ruleId,
      chunkIds: effectiveChunks.map((chunk) => chunk.id),
      llmProvider: usedLlm ? env.LLM_PROVIDER : 'source_fallback',
      llmModel: usedLlm ? activeLlmModel() : null,
      llmConfigured: isLlmConfigured(),
      llmFailureReason: llmResult.failureReason,
      confidence,
      escalated: escalatedToOfficer,
      latencyMs: Date.now() - startedAt,
    },
  });

  if (escalatedToOfficer) {
    await AuditLog.create({
      actor: actorId,
      action: 'advice_escalate',
      entity: 'farm',
      entityId: farm.id,
      meta: {
        adviceRecordId: record.id,
        riskType: risk.riskType,
        riskLevel: risk.level,
        district: farm.district,
        upazila: farm.upazila,
      },
    });
  }

  return {
    id: record.id,
    farmId: farm.id,
    riskSnapshotId: risk.id,
    language: record.language,
    actions,
    whyThisAdvice,
    confidence,
    escalatedToOfficer,
    createdAt: asDate(record.createdAt as Date | string),
  };
}

export interface AdviceListItem {
  id: string;
  farmId: string;
  riskSnapshotId: string;
  language: SupportedLanguage;
  actions: Array<{ text: string; sourceChunk?: string; sourceUrl: string }>;
  whyThisAdvice: string;
  confidence: RiskLevel;
  escalatedToOfficer: boolean;
  createdAt: Date;
  feedback: { followed: AdviceFeedbackChoice } | null;
}

export async function listAdvice(options: {
  farm: IFarmDocument;
  farmerId: string;
  page: number;
  limit: number;
}): Promise<{ items: AdviceListItem[]; total: number }> {
  const { farm, farmerId, page, limit } = options;
  const skip = (page - 1) * limit;

  const [records, total] = await Promise.all([
    AdviceRecord.find({ farm: farm._id }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AdviceRecord.countDocuments({ farm: farm._id }),
  ]);

  const recordIds = records.map((record) => record._id);
  const feedbacks =
    recordIds.length > 0
      ? await AdviceFeedback.find({ adviceRecord: { $in: recordIds }, farmer: farmerId })
          .sort({ createdAt: 1 })
          .lean()
      : [];

  const feedbackByRecord = new Map<string, AdviceFeedbackChoice>();
  for (const feedback of feedbacks) {
    feedbackByRecord.set(feedback.adviceRecord.toString(), feedback.followed);
  }

  return {
    total,
    items: records.map((record) => ({
      id: record._id.toString(),
      farmId: farm.id,
      riskSnapshotId: record.riskSnapshot.toString(),
      language: record.language,
      actions: record.actions.map((action) => ({
        text: action.text,
        sourceChunk: action.sourceChunk ? String(action.sourceChunk) : '',
        sourceUrl: action.sourceUrl ?? '',
      })),
      whyThisAdvice: record.whyThisAdvice,
      confidence: record.confidence,
      escalatedToOfficer: record.escalatedToOfficer,
      createdAt: asDate(record.createdAt as Date | string),
      feedback: feedbackByRecord.has(record._id.toString())
        ? { followed: feedbackByRecord.get(record._id.toString())! }
        : null,
    })),
  };
}

export async function submitFeedback(options: {
  adviceId: string;
  farmerId: string;
  followed: AdviceFeedbackChoice;
  note?: string;
}): Promise<{
  feedback: {
    id: string;
    adviceRecord: string;
    farmer: string;
    followed: AdviceFeedbackChoice;
    note: string | null;
    createdAt: Date;
  };
  created: boolean;
}> {
  const { adviceId, farmerId, followed, note } = options;

  const record = await AdviceRecord.findById(adviceId);
  if (!record) {
    throw new AppError('Advice record not found', 404, 'NOT_FOUND');
  }

  const farm = await Farm.findById(record.farm);
  if (!farm || farm.owner.toString() !== farmerId) {
    throw new AppError('Access forbidden to this advice record', 403, 'FORBIDDEN');
  }

  const existing = await AdviceFeedback.findOne({ adviceRecord: record._id, farmer: farmerId });
  const feedback = existing ?? new AdviceFeedback({ adviceRecord: record._id, farmer: farmerId });
  feedback.followed = followed;
  feedback.note = note;
  await feedback.save();

  await AuditLog.create({
    actor: farmerId,
    action: 'advice_feedback',
    entity: 'advice_record',
    entityId: record.id,
    meta: { followed, hasNote: Boolean(note), updated: Boolean(existing) },
  });

  return {
    created: !existing,
    feedback: {
      id: feedback.id,
      adviceRecord: record.id,
      farmer: farmerId,
      followed: feedback.followed,
      note: feedback.note ?? null,
      createdAt: asDate(feedback.createdAt as Date | string),
    },
  };
}
