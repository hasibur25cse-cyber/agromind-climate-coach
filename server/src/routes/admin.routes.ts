import { Router, Request, Response, NextFunction } from 'express';
import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { AppError } from '../middleware/AppError.js';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';
import { KnowledgeSource } from '../models/KnowledgeSource.js';
import { KnowledgeChunk } from '../models/KnowledgeChunk.js';
import { Farm } from '../models/Farm.js';
import { RiskSnapshot } from '../models/RiskSnapshot.js';
import { AdviceRecord } from '../models/AdviceRecord.js';
import { AdviceFeedback } from '../models/AdviceFeedback.js';
import { BacktestRun } from '../models/BacktestRun.js';
import { WeatherCache } from '../models/WeatherCache.js';
import { SupportReport } from '../models/SupportReport.js';
import { OfficerMessage } from '../models/OfficerMessage.js';
import { ClientErrorReport } from '../models/ClientErrorReport.js';
import { computeOfficerResponseStats } from '../services/officerResponseStats.js';
import { CommunityPost } from '../models/CommunityPost.js';
import { CommunityComment } from '../models/CommunityComment.js';
import { CropCareLog } from '../models/CropCareLog.js';
import { CommunityPostReport } from '../models/CommunityPostReport.js';
import { MarketWatch } from '../models/MarketWatch.js';
import { Notification } from '../models/Notification.js';
import { createNotification } from '../services/notifications.js';
import { toCsv } from '../services/csv.js';
import {
  MARKET_CROPS,
  MARKET_DATA_SOURCE,
  MARKET_SNAPSHOT_RETRIEVED_AT,
} from '../data/marketData.js';
import { env } from '../config/env.js';
import { getDbStatus, isDbConnected } from '../config/db.js';
import { activeLlmModel, isLlmConfigured } from '../services/llm.js';
import { resolveMediaForRead } from '../services/objectStorage.js';
import { logger } from '../config/logger.js';
import { districtMatchClauses } from '../services/districtScope.js';
import { announcementWriteRateLimiter } from '../middleware/rateLimiter.js';

const httpUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine((value) => /^https?:\/\//i.test(value), 'URL must start with http:// or https://');

const router = Router();

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ObjectId');

const sourceCreateSchema = z.object({
  kind: z.literal('source'),
  title: z.string().min(1).max(300),
  publisher: z.string().min(1).max(200),
  url: httpUrlSchema,
  retrievedAt: z.coerce.date().optional(),
  license: z.string().max(200).optional(),
  language: z.enum(['bn', 'en']).default('bn'),
  status: z.enum(['verified', 'needs_verification']).default('needs_verification'),
});

const chunkCreateSchema = z.object({
  kind: z.literal('chunk'),
  source: objectIdSchema,
  text: z.string().min(1).max(20_000),
  language: z.enum(['bn', 'en']).default('bn'),
  crop: z.string().trim().min(1).max(120),
  topic: z.string().trim().min(1).max(200),
  riskTypes: z.array(z.enum(['heat', 'heavy_rain', 'drought', 'cold_wave'])).default([]),
  cropStage: z.enum(['sowing', 'vegetative', 'flowering', 'ripening', 'harvest']).optional(),
  status: z.enum(['verified', 'needs_verification']).default('needs_verification'),
  tags: z.array(z.string().trim().max(80)).max(30).default([]),
  metadata: z.record(z.unknown()).optional(),
});

const knowledgeCreateSchema = z.discriminatedUnion('kind', [sourceCreateSchema, chunkCreateSchema]);

const knowledgeUpdateSchema = z.object({
  title: z.string().min(1).max(300).optional(),
  publisher: z.string().min(1).max(200).optional(),
  url: httpUrlSchema.optional(),
  retrievedAt: z.coerce.date().optional(),
  license: z.string().max(200).optional(),
  text: z.string().min(1).max(20_000).optional(),
  crop: z.string().min(1).optional(),
  topic: z.string().min(1).optional(),
  riskTypes: z.array(z.enum(['heat', 'heavy_rain', 'drought', 'cold_wave'])).optional(),
  cropStage: z.enum(['sowing', 'vegetative', 'flowering', 'ripening', 'harvest']).optional(),
  language: z.enum(['bn', 'en']).optional(),
  status: z.enum(['verified', 'needs_verification']).optional(),
  tags: z.array(z.string().trim().max(80)).max(30).optional(),
  metadata: z.record(z.unknown()).optional(),
});

function pagination(req: Request): { page: number; limit: number; skip: number } {
  // Floor floats: page=1.5 previously produced a fractional $skip and a
  // Mongo error (500). Cap page so skip stays bounded.
  const page = Math.min(100_000, Math.max(1, Math.floor(Number(req.query.page)) || 1));
  const limit = Math.min(100, Math.max(1, Math.floor(Number(req.query.limit)) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

type LeanRecord = Record<string, unknown> & { _id?: unknown; __v?: unknown };

function withId<T extends LeanRecord>(record: T): Omit<T, '_id' | '__v'> & { id: string } {
  const { _id, __v, ...rest } = record;
  return { ...rest, id: String(_id) } as Omit<T, '_id' | '__v'> & { id: string };
}

function withChunkId(record: LeanRecord): Record<string, unknown> {
  const source =
    record.source && typeof record.source === 'object'
      ? withId(record.source as LeanRecord)
      : record.source;
  return { ...withId(record), source };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Convert a populated user reference (lean object) into a plain ref with `id`. */
function refUser(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object') return null;
  return withId(value as LeanRecord);
}

/** Map a lean farm record, converting populated owner/assignedOfficer refs. */
function withFarmRefs(record: LeanRecord): Record<string, unknown> {
  return {
    ...withId(record),
    owner: refUser(record.owner),
    assignedOfficer: refUser(record.assignedOfficer),
  };
}

const supportUpdateSchema = z
  .object({
    status: z.enum(['open', 'in_progress', 'resolved']).optional(),
    adminNote: z.string().trim().max(1000).optional(),
  })
  .refine((body) => body.status !== undefined || body.adminNote !== undefined, {
    message: 'Provide a status and/or an admin note',
  });

const roleChangeSchema = z.object({
  role: z.enum(['farmer', 'officer', 'admin']),
});

/**
 * Audit writes must never turn a completed admin action into an error
 * response (issue 27: approval saved, audit write failed, admin saw a 500
 * and believed the approval had not worked). Log and continue.
 */
async function writeAuditLog(entry: {
  actor: string;
  action: string;
  entity: string;
  entityId: string;
  meta?: Record<string, unknown>;
}): Promise<void> {
  try {
    await AuditLog.create(entry);
  } catch (error) {
    logger.error({ err: error, action: entry.action }, 'Audit log write failed');
  }
}

router.get(
  '/knowledge',
  authenticate,
  roleGuard('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { page, limit, skip } = pagination(req);
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const statusFilter = status === 'verified' || status === 'needs_verification' ? { status } : {};

      const [sources, chunks, sourcesTotal, chunksTotal] = await Promise.all([
        KnowledgeSource.find(statusFilter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        KnowledgeChunk.find(statusFilter)
          .populate('source', 'title publisher url status')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        KnowledgeSource.countDocuments(statusFilter),
        KnowledgeChunk.countDocuments(statusFilter),
      ]);

      res.status(200).json({
        success: true,
        data: {
          sources: sources.map((source) => withId(source as LeanRecord)),
          chunks: chunks.map((chunk) => withChunkId(chunk as LeanRecord)),
        },
        pagination: {
          page,
          limit,
          sourcesTotal,
          chunksTotal,
          totalPages: Math.ceil(Math.max(sourcesTotal, chunksTotal) / limit),
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/knowledge',
  authenticate,
  roleGuard('admin'),
  validate({ body: knowledgeCreateSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as z.infer<typeof knowledgeCreateSchema>;

      if (body.kind === 'source') {
        const existingSource = await KnowledgeSource.findOne({ url: body.url.trim() });
        if (existingSource) {
          throw new AppError(
            'A knowledge source with this URL already exists',
            409,
            'DUPLICATE_SOURCE',
          );
        }

        const source = await KnowledgeSource.create({
          title: body.title,
          publisher: body.publisher,
          url: body.url,
          retrievedAt: body.retrievedAt ?? new Date(),
          license: body.license,
          language: body.language,
          status: body.status,
        });

        await AuditLog.create({
          actor: req.user!.id,
          action: 'knowledge_source_create',
          entity: 'knowledge_source',
          entityId: source.id,
          meta: { title: source.title, status: source.status },
        });

        res.status(201).json({ success: true, data: source.toJSON() });
        return;
      }

      const sourceExists = await KnowledgeSource.exists({ _id: body.source });
      if (!sourceExists) {
        throw new AppError('Knowledge source not found', 404, 'NOT_FOUND');
      }

      const chunk = await KnowledgeChunk.create({
        source: body.source,
        text: body.text,
        language: body.language,
        crop: body.crop,
        topic: body.topic,
        riskTypes: body.riskTypes,
        cropStage: body.cropStage,
        status: body.status,
        tags: body.tags,
        metadata: body.metadata,
      });

      await AuditLog.create({
        actor: req.user!.id,
        action: 'knowledge_chunk_create',
        entity: 'knowledge_chunk',
        entityId: chunk.id,
        meta: { source: body.source, status: chunk.status },
      });

      res.status(201).json({ success: true, data: chunk.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

router.patch(
  '/knowledge/:id',
  authenticate,
  roleGuard('admin'),
  validateObjectId('id'),
  validate({ body: knowledgeUpdateSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as z.infer<typeof knowledgeUpdateSchema>;

      const chunk = await KnowledgeChunk.findById(req.params.id);
      if (chunk) {
        const chunkFields = ['text', 'crop', 'topic', 'riskTypes', 'cropStage', 'language', 'status', 'tags', 'metadata'] as const;
        for (const field of chunkFields) {
          if (body[field] !== undefined) {
            (chunk as unknown as Record<string, unknown>)[field] = body[field];
          }
        }
        await chunk.save();

        await AuditLog.create({
          actor: req.user!.id,
          action: 'knowledge_chunk_update',
          entity: 'knowledge_chunk',
          entityId: chunk.id,
          meta: { status: chunk.status },
        });

        res.status(200).json({ success: true, data: chunk.toJSON() });
        return;
      }

      const source = await KnowledgeSource.findById(req.params.id);
      if (!source) {
        throw new AppError('Knowledge source or chunk not found', 404, 'NOT_FOUND');
      }

      if (body.url !== undefined && body.url !== source.url) {
        const duplicate = await KnowledgeSource.findOne({ url: body.url, _id: { $ne: source._id } });
        if (duplicate) {
          throw new AppError('A knowledge source with this URL already exists', 409, 'DUPLICATE_SOURCE');
        }
      }
      const sourceFields = ['title', 'publisher', 'url', 'retrievedAt', 'license', 'language', 'status'] as const;
      for (const field of sourceFields) {
        if (body[field] !== undefined) {
          (source as unknown as Record<string, unknown>)[field] = body[field];
        }
      }
      await source.save();

      await AuditLog.create({
        actor: req.user!.id,
        action: 'knowledge_source_update',
        entity: 'knowledge_source',
        entityId: source.id,
        meta: { status: source.status },
      });

      res.status(200).json({ success: true, data: source.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

router.delete(
  '/knowledge/:id',
  authenticate,
  roleGuard('admin'),
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const chunk = await KnowledgeChunk.findByIdAndDelete(req.params.id);
      if (chunk) {
        await AuditLog.create({
          actor: req.user!.id,
          action: 'knowledge_chunk_delete',
          entity: 'knowledge_chunk',
          entityId: chunk.id,
          meta: { source: chunk.source },
        });

        res.status(200).json({
          success: true,
          data: { kind: 'chunk', id: chunk.id, deletedChunks: 0 },
          message: 'Knowledge chunk deleted',
        });
        return;
      }

      const source = await KnowledgeSource.findByIdAndDelete(req.params.id);
      if (!source) {
        throw new AppError('Knowledge source or chunk not found', 404, 'NOT_FOUND');
      }

      const deletedChunks = await KnowledgeChunk.deleteMany({ source: source._id });

      await AuditLog.create({
        actor: req.user!.id,
        action: 'knowledge_source_delete',
        entity: 'knowledge_source',
        entityId: source.id,
        meta: { deletedChunks: deletedChunks.deletedCount ?? 0 },
      });

      res.status(200).json({
        success: true,
        data: { kind: 'source', id: source.id, deletedChunks: deletedChunks.deletedCount ?? 0 },
        message: 'Knowledge source and its chunks deleted',
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/users',
  authenticate,
  roleGuard('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { page, limit, skip } = pagination(req);
      const role = typeof req.query.role === 'string' ? req.query.role : undefined;
      const filter: Record<string, unknown> = {};
      if (role === 'farmer' || role === 'officer' || role === 'admin') filter.role = role;

      const [users, total] = await Promise.all([
        User.find(filter)
          .select('name email role language phone district consent officerApproved mustChangePassword createdAt')
          // Officer queue: pending approvals first ACROSS pages (issue 27 —
          // newest-first buried older pending officers behind approved ones
          // once there was more than one page). Legacy docs without the
          // officerApproved field sort before false, i.e. still pending-first.
          .sort(
            role === 'officer'
              ? { officerApproved: 1, createdAt: -1 }
              : { createdAt: -1 },
          )
          .skip(skip)
          .limit(limit)
          .lean(),
        User.countDocuments(filter),
      ]);

      res.status(200).json({
        success: true,
        data: users.map((user) => withId(user as LeanRecord)),
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          hasMore: skip + users.length < total,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.patch(
  '/users/:id/approve-officer',
  authenticate,
  roleGuard('admin'),
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await User.findById(req.params.id);
      if (!user) {
        throw new AppError('User not found', 404, 'NOT_FOUND');
      }
      if (user.role !== 'officer') {
        throw new AppError('Only officer accounts can be approved', 400, 'INVALID_ROLE');
      }

      if (user.officerApproved) {
        res.status(200).json({
          success: true,
          data: { user: user.toJSON() },
          message: 'Officer is already approved',
        });
        return;
      }

      // Targeted $set, NOT user.save(): save() re-validates the whole
      // document, and legacy officer accounts (no consent subdoc, old enum
      // values, ...) fail that validation — approval returned 400 and the
      // flag never flipped (issue 27).
      const updated = await User.findByIdAndUpdate(
        user.id,
        { $set: { officerApproved: true } },
        { new: true },
      );
      if (!updated) {
        throw new AppError('User not found', 404, 'NOT_FOUND');
      }

      await writeAuditLog({
        actor: req.user!.id,
        action: 'officer_approve',
        entity: 'user',
        entityId: updated.id,
        meta: { email: updated.email, district: updated.district ?? null },
      });

      res.status(200).json({
        success: true,
        data: { user: updated.toJSON() },
        message: 'Officer approved successfully',
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/stats',
  authenticate,
  roleGuard('admin'),
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const staleBefore = new Date(Date.now() - 6 * 60 * 60 * 1000);

      const [
        roleCounts,
        pendingOfficers,
        newUsers,
        farmTotal,
        districts,
        adviceTotal,
        adviceLast7d,
        adviceEscalated,
        feedbackTotal,
        feedbackYes,
        feedbackPartly,
        feedbackNo,
        sourceTotal,
        sourceVerified,
        chunkTotal,
        chunkVerified,
        latestRiskRows,
        backtestTotal,
        cacheEntries,
        cacheStale,
        newestCache,
        supportOpen,
        supportInProgress,
        supportTotal,
      ] = await Promise.all([
        User.aggregate<{ _id: string; count: number }>([
          { $group: { _id: '$role', count: { $sum: 1 } } },
        ]),
        // $ne: true also counts legacy officers with no officerApproved field.
        User.countDocuments({ role: 'officer', officerApproved: { $ne: true } }),
        User.countDocuments({ createdAt: { $gte: since7d } }),
        Farm.countDocuments({}),
        Farm.distinct('district'),
        AdviceRecord.countDocuments({}),
        AdviceRecord.countDocuments({ createdAt: { $gte: since7d } }),
        AdviceRecord.countDocuments({ escalatedToOfficer: true }),
        AdviceFeedback.countDocuments({}),
        AdviceFeedback.countDocuments({ followed: 'yes' }),
        AdviceFeedback.countDocuments({ followed: 'partly' }),
        AdviceFeedback.countDocuments({ followed: 'no' }),
        KnowledgeSource.countDocuments({}),
        KnowledgeSource.countDocuments({ status: 'verified' }),
        KnowledgeChunk.countDocuments({}),
        KnowledgeChunk.countDocuments({ status: 'verified' }),
        RiskSnapshot.aggregate<{
          _id: { farm: unknown; riskType: string };
          level: string;
          computedAt: Date;
        }>([
          { $sort: { computedAt: -1 } },
          {
            $group: {
              _id: { farm: '$farm', riskType: '$riskType' },
              level: { $first: '$level' },
              computedAt: { $first: '$computedAt' },
            },
          },
        ]),
        BacktestRun.countDocuments({}),
        WeatherCache.countDocuments({}),
        WeatherCache.countDocuments({ fetchedAt: { $lt: staleBefore } }),
        WeatherCache.findOne({}).sort({ fetchedAt: -1 }).select('fetchedAt').lean(),
        SupportReport.countDocuments({ status: 'open' }),
        SupportReport.countDocuments({ status: 'in_progress' }),
        SupportReport.countDocuments({}),
      ]);

      const roleCount = (role: string) =>
        roleCounts.find((entry) => entry._id === role)?.count ?? 0;
      const userTotal = roleCounts.reduce((sum, entry) => sum + entry.count, 0);

      const latestByLevel = { high: 0, moderate: 0, low: 0, unknown: 0 };
      const assessedFarms = new Set<string>();
      const farmsWithActiveAlerts = new Set<string>();
      for (const row of latestRiskRows) {
        const level = String(row.level);
        if (level === 'high' || level === 'moderate' || level === 'low') {
          latestByLevel[level] += 1;
        } else {
          latestByLevel.unknown += 1;
        }
        const farmId = String(row._id.farm);
        assessedFarms.add(farmId);
        if (row.level === 'moderate' || row.level === 'high') farmsWithActiveAlerts.add(farmId);
      }

      const positiveFeedback = feedbackYes + feedbackPartly;
      const newestFetchedAt =
        (newestCache as { fetchedAt?: Date } | null)?.fetchedAt ?? null;

      res.status(200).json({
        success: true,
        data: {
          generatedAt: new Date().toISOString(),
          users: {
            total: userTotal,
            farmers: roleCount('farmer'),
            officers: roleCount('officer'),
            admins: roleCount('admin'),
            pendingOfficers,
            newLast7Days: newUsers,
          },
          farms: {
            total: farmTotal,
            districtsCovered: districts.length,
            withRiskData: assessedFarms.size,
            withoutRiskData: Math.max(0, farmTotal - assessedFarms.size),
          },
          risks: {
            latestByLevel,
            farmsWithActiveAlerts: farmsWithActiveAlerts.size,
          },
          advice: {
            total: adviceTotal,
            last7Days: adviceLast7d,
            escalated: adviceEscalated,
          },
          feedback: {
            total: feedbackTotal,
            followed: { yes: feedbackYes, partly: feedbackPartly, no: feedbackNo },
            positiveRatePercent:
              feedbackTotal > 0 ? Math.round((positiveFeedback / feedbackTotal) * 100) : null,
          },
          knowledge: {
            sources: sourceTotal,
            verifiedSources: sourceVerified,
            chunks: chunkTotal,
            verifiedChunks: chunkVerified,
            chunkVerificationPercent:
              chunkTotal > 0 ? Math.round((chunkVerified / chunkTotal) * 100) : null,
          },
          backtests: { total: backtestTotal },
          support: {
            open: supportOpen,
            inProgress: supportInProgress,
            total: supportTotal,
          },
          weatherCache: {
            entries: cacheEntries,
            staleEntries: cacheStale,
            newestFetchedAt,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/audit-log',
  authenticate,
  roleGuard('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { page, limit, skip } = pagination(req);
      const filter: Record<string, unknown> = {};
      for (const field of ['action', 'entity', 'actor'] as const) {
        const value = req.query[field];
        if (typeof value === 'string' && value.trim()) {
          filter[field] = value.trim();
        }
      }

      const [logs, total] = await Promise.all([
        AuditLog.find(filter).sort({ at: -1 }).skip(skip).limit(limit).lean(),
        AuditLog.countDocuments(filter),
      ]);

      const actorIds = [
        ...new Set(
          logs
            .map((log) => log.actor)
            .filter((actor): actor is string => typeof actor === 'string' && /^[a-f\d]{24}$/i.test(actor)),
        ),
      ];
      const actors =
        actorIds.length > 0
          ? await User.find({ _id: { $in: actorIds } }).select('name email role').lean()
          : [];
      const actorById = new Map(actors.map((actor) => [String(actor._id), actor]));

      const data = logs.map((log) => {
        const { _id, __v, ...rest } = log as LeanRecord;
        const actor = actorById.get(String(rest.actor));
        return {
          ...rest,
          id: String(_id),
          actorName:
            actor?.name ?? (rest.actor === 'system' ? 'System' : null),
          actorRole: actor?.role ?? null,
        };
      });

      res.status(200).json({
        success: true,
        data,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          hasMore: skip + logs.length < total,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/system-health',
  authenticate,
  roleGuard('admin'),
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const staleBefore = new Date(Date.now() - 6 * 60 * 60 * 1000);
      const [
        sourceTotal,
        sourceVerified,
        chunkTotal,
        chunkVerified,
        cacheEntries,
        cacheStale,
        newestCache,
      ] = await Promise.all([
        KnowledgeSource.countDocuments({}),
        KnowledgeSource.countDocuments({ status: 'verified' }),
        KnowledgeChunk.countDocuments({}),
        KnowledgeChunk.countDocuments({ status: 'verified' }),
        WeatherCache.countDocuments({}),
        WeatherCache.countDocuments({ fetchedAt: { $lt: staleBefore } }),
        WeatherCache.findOne({}).sort({ fetchedAt: -1 }).select('fetchedAt').lean(),
      ]);

      const dbReady = isDbConnected();

      res.status(200).json({
        success: true,
        data: {
          status: dbReady ? 'ok' : 'degraded',
          generatedAt: new Date().toISOString(),
          database: {
            status: getDbStatus(),
            ready: dbReady,
          },
          uptimeSeconds: Math.floor(process.uptime()),
          version: '1.0.0',
          llm: {
            configured: isLlmConfigured(),
            provider: env.LLM_PROVIDER,
            model: activeLlmModel(),
          },
          knowledge: {
            sources: sourceTotal,
            verifiedSources: sourceVerified,
            chunks: chunkTotal,
            verifiedChunks: chunkVerified,
          },
          weatherCache: {
            entries: cacheEntries,
            staleEntries: cacheStale,
            newestFetchedAt:
              (newestCache as { fetchedAt?: Date } | null)?.fetchedAt ?? null,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

// ---------------------------------------------------------------------------
// Phase E (Round 2, point 14): super-admin expansion — farms, farmer overview,
// role management, advice/message browsers, support inbox, community
// moderation and a read-only market snapshot overview. All routes stay behind
// authenticate + roleGuard('admin'); officer endpoints are never reused here
// because they are district-scoped by design while admin is global.
// ---------------------------------------------------------------------------

router.get(
  '/farms',
  authenticate,
  roleGuard('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { page, limit, skip } = pagination(req);
      const search =
        typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const district =
        typeof req.query.district === 'string' ? req.query.district.trim() : '';

      const filter: Record<string, unknown> = {};
      if (district) filter.$or = districtMatchClauses(district);
      if (search) {
        const rx = new RegExp(escapeRegExp(search), 'i');
        const matchedOwners = await User.find({ name: rx }).select('_id').limit(500).lean();
        const searchClauses = [
          { name: rx },
          { ownerName: rx },
          { owner: { $in: matchedOwners.map((owner) => owner._id) } },
        ];
        if (filter.$or) {
          filter.$and = [{ $or: filter.$or }, { $or: searchClauses }];
          delete filter.$or;
        } else {
          filter.$or = searchClauses;
        }
      }

      const [farms, total] = await Promise.all([
        Farm.find(filter)
          .select(
            'name district upazila sizeInDecimal crop crops ownerName ownerPhone locationSource createdAt updatedAt',
          )
          .populate('owner', 'name email phone district role')
          .populate('assignedOfficer', 'name email phone district role')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        Farm.countDocuments(filter),
      ]);

      res.status(200).json({
        success: true,
        data: farms.map((farm) => withFarmRefs(farm as unknown as LeanRecord)),
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          hasMore: skip + farms.length < total,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/farms/:farmId',
  authenticate,
  roleGuard('admin'),
  validateObjectId('farmId'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await Farm.findById(req.params.farmId)
        .populate('owner', 'name email phone district role')
        .populate('assignedOfficer', 'name email phone district role')
        .lean();
      if (!farm) {
        throw new AppError('Farm not found', 404, 'NOT_FOUND');
      }

      const [careTotal, careByType, recentCare, adviceCount, riskRows] =
        await Promise.all([
          CropCareLog.countDocuments({ farm: farm._id }),
          CropCareLog.aggregate<{ _id: string; count: number }>([
            { $match: { farm: farm._id } },
            { $group: { _id: '$type', count: { $sum: 1 } } },
          ]),
          CropCareLog.find({ farm: farm._id })
            .sort({ date: -1 })
            .limit(10)
            .lean(),
          AdviceRecord.countDocuments({ farm: farm._id }),
          // Latest per risk type via aggregation: limit(40)+dedupe lost
          // types whose newest snapshot was older than 40 newer rows.
          RiskSnapshot.aggregate([
            { $match: { farm: farm._id } },
            { $sort: { computedAt: -1 } },
            {
              $group: {
                _id: '$riskType',
                riskType: { $first: '$riskType' },
                level: { $first: '$level' },
                score: { $first: '$score' },
                computedAt: { $first: '$computedAt' },
              },
            },
          ]),
        ]);

      const byType: Record<string, number> = {
        fertilizer: 0,
        irrigation: 0,
        pesticide: 0,
        observation: 0,
        other: 0,
      };
      for (const row of careByType) {
        byType[row._id] = row.count;
      }

      const latestRisks: Array<Record<string, unknown>> = [];
      for (const row of riskRows) {
        latestRisks.push({
          riskType: row.riskType,
          level: row.level,
          score: row.score ?? null,
          computedAt: row.computedAt,
        });
      }

      res.status(200).json({
        success: true,
        data: {
          farm: withFarmRefs(farm as unknown as LeanRecord),
          careSummary: {
            total: careTotal,
            byType,
            recent: recentCare.map((entry) => ({
              id: String(entry._id),
              cropName: entry.cropName,
              type: entry.type,
              date: entry.date,
              note: entry.note ?? null,
            })),
          },
          adviceCount,
          latestRisks,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/users/:id/overview',
  authenticate,
  roleGuard('admin'),
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await User.findById(req.params.id)
        .select('name email role language phone district consent officerApproved mustChangePassword createdAt')
        .lean();
      if (!user) {
        throw new AppError('User not found', 404, 'NOT_FOUND');
      }

      const farms = await Farm.find({ owner: user._id })
        .select('name district upazila sizeInDecimal crop crops createdAt')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
      const farmIds = farms.map((farm) => farm._id);

      const [adviceCount, messageCount, supportCount] = await Promise.all([
        farmIds.length > 0
          ? AdviceRecord.countDocuments({ farm: { $in: farmIds } })
          : Promise.resolve(0),
        OfficerMessage.countDocuments({
          $or: [{ farmer: user._id }, { officer: user._id }],
        }),
        SupportReport.countDocuments({ user: user._id }),
      ]);

      res.status(200).json({
        success: true,
        data: {
          user: withId(user as unknown as LeanRecord),
          farms: farms.map((farm) => withId(farm as unknown as LeanRecord)),
          counts: {
            farms: farms.length,
            advice: adviceCount,
            messages: messageCount,
            supportReports: supportCount,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.patch(
  '/users/:id/revoke-officer',
  authenticate,
  roleGuard('admin'),
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await User.findById(req.params.id);
      if (!user) {
        throw new AppError('User not found', 404, 'NOT_FOUND');
      }
      if (user.role !== 'officer') {
        throw new AppError('Only officer accounts can be revoked', 400, 'INVALID_ROLE');
      }

      if (!user.officerApproved) {
        res.status(200).json({
          success: true,
          data: { user: user.toJSON() },
          message: 'Officer is not approved',
        });
        return;
      }

      // Targeted $set for the same legacy-document reason as approve.
      const updated = await User.findByIdAndUpdate(
        user.id,
        { $set: { officerApproved: false } },
        { new: true },
      );
      if (!updated) {
        throw new AppError('User not found', 404, 'NOT_FOUND');
      }

      await writeAuditLog({
        actor: req.user!.id,
        action: 'officer_revoke',
        entity: 'user',
        entityId: updated.id,
        meta: { email: updated.email, district: updated.district ?? null },
      });

      res.status(200).json({
        success: true,
        data: { user: updated.toJSON() },
        message: 'Officer approval revoked',
      });
    } catch (error) {
      next(error);
    }
  },
);

router.patch(
  '/users/:id/role',
  authenticate,
  roleGuard('admin'),
  validateObjectId('id'),
  validate({ body: roleChangeSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as z.infer<typeof roleChangeSchema>;
      const user = await User.findById(req.params.id);
      if (!user) {
        throw new AppError('User not found', 404, 'NOT_FOUND');
      }

      if (user.role === body.role) {
        res.status(200).json({
          success: true,
          data: { user: user.toJSON() },
          message: 'User already has this role',
        });
        return;
      }

      // Safeguard: the platform must always keep at least one admin. This
      // also covers an admin demoting themselves while they are the last one.
      if (user.role === 'admin' && body.role !== 'admin') {
        const adminCount = await User.countDocuments({ role: 'admin' });
        if (adminCount <= 1) {
          throw new AppError(
            'Cannot demote the last remaining admin',
            400,
            'LAST_ADMIN',
          );
        }
      }

      const previousRole = user.role;
      // Targeted $set for the same legacy-document reason as approve.
      // Any role transition resets approval: leaving officer clears it, and
      // entering officer always starts pending (never inherit a stale flag).
      const updated = await User.findByIdAndUpdate(
        user.id,
        { $set: { role: body.role, officerApproved: false } },
        { new: true },
      );
      if (!updated) {
        throw new AppError('User not found', 404, 'NOT_FOUND');
      }

      await writeAuditLog({
        actor: req.user!.id,
        action: 'user_role_change',
        entity: 'user',
        entityId: updated.id,
        meta: { email: updated.email, from: previousRole, to: body.role },
      });

      res.status(200).json({
        success: true,
        data: { user: updated.toJSON() },
        message: 'User role updated',
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * Server-generated temporary password for an admin reset. Crypto-random
 * (node:crypto randomInt), 12 characters from an unambiguous alphabet
 * (no 0/O, 1/l/I — an admin may read it aloud to a farmer over the phone),
 * grouped XXXX-XXXX-XXXX for readability. ~70 bits of entropy; it only has
 * to survive until the forced change on first login.
 */
function generateTemporaryPassword(): string {
  const alphabet =
    'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const chars = Array.from(
    { length: 12 },
    () => alphabet[randomInt(alphabet.length)],
  );
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8, 12)]
    .map((group) => group.join(''))
    .join('-');
}

// PATCH /api/admin/users/:id/reset-password
// Admin-assisted reset (password-reset plan, step 1): there is no email
// reset flow, so an admin generates a temporary password here and passes it
// to the user. The plain password exists ONLY in this response — it is
// never stored, logged, or written to the audit log; the database keeps
// just the bcrypt hash plus mustChangePassword: true, and login/me surface
// that flag so the client forces a change (POST /api/auth/change-password).
//
// Resetting your OWN account is allowed (an admin can lock themselves out
// too) but flagged as `selfReset` in the response and audit meta.
// Last-admin safeguard is not relevant: a reset changes no role.
//
// JWT revocation: this reset increments tokenVersion, so every token
// issued before the reset is rejected immediately by `authenticate`.
router.patch(
  '/users/:id/reset-password',
  authenticate,
  roleGuard('admin'),
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await User.findById(req.params.id);
      if (!user) {
        throw new AppError('User not found', 404, 'NOT_FOUND');
      }

      const temporaryPassword = generateTemporaryPassword();
      const passwordHash = await bcrypt.hash(temporaryPassword, 12);
      // Targeted $set, NOT user.save(): save() re-validates the whole
      // document and legacy account shapes would fail the reset.
      const updated = await User.findByIdAndUpdate(
        user.id,
        { $set: { passwordHash, mustChangePassword: true }, $inc: { tokenVersion: 1 } },
        { new: true },
      );
      if (!updated) {
        throw new AppError('User not found', 404, 'NOT_FOUND');
      }

      const selfReset = updated.id === req.user!.id;
      await writeAuditLog({
        actor: req.user!.id,
        action: 'password_reset_by_admin',
        entity: 'user',
        entityId: updated.id,
        // Never the temporary password itself — who reset whom, only.
        meta: { email: updated.email, role: updated.role, selfReset },
      });

      // The one-time plain password must not sit in any cache.
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({
        success: true,
        data: {
          user: updated.toJSON(),
          temporaryPassword,
          mustChangePassword: true,
          selfReset,
        },
        message:
          'Temporary password generated. It is shown only once — share it with the user now; they must set a new password after logging in.',
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/advice',
  authenticate,
  roleGuard('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { page, limit, skip } = pagination(req);
      const filter: Record<string, unknown> = {};

      if (req.query.escalatedOnly === 'true') filter.escalatedToOfficer = true;

      const district =
        typeof req.query.district === 'string' ? req.query.district.trim() : '';
      if (district) {
        const farmIds = await Farm.find({ $or: districtMatchClauses(district) }).distinct('_id');
        filter.farm = { $in: farmIds };
      }

      const from =
        typeof req.query.from === 'string' ? new Date(req.query.from) : null;
      const to = typeof req.query.to === 'string' ? new Date(req.query.to) : null;
      if ((from && !Number.isNaN(from.getTime())) || (to && !Number.isNaN(to.getTime()))) {
        const createdAt: Record<string, Date> = {};
        if (from && !Number.isNaN(from.getTime())) createdAt.$gte = from;
        if (to && !Number.isNaN(to.getTime())) {
          // A date-only `to` means that whole day, not midnight at its start.
          createdAt.$lte = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to))
            ? new Date(to.getTime() + 86_400_000 - 1)
            : to;
        }
        filter.createdAt = createdAt;
      }

      const [records, total] = await Promise.all([
        AdviceRecord.find(filter)
          .populate({
            path: 'farm',
            select: 'name district upazila owner ownerName',
            populate: { path: 'owner', select: 'name email phone district' },
          })
          .populate('riskSnapshot', 'riskType level score computedAt')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        AdviceRecord.countDocuments(filter),
      ]);

      const data = records.map((record) => {
        const lean = record as unknown as LeanRecord;
        const base = withId(lean);
        const farm =
          lean.farm && typeof lean.farm === 'object'
            ? { ...withId(lean.farm as LeanRecord), owner: refUser((lean.farm as LeanRecord).owner) }
            : null;
        const riskSnapshot =
          lean.riskSnapshot && typeof lean.riskSnapshot === 'object'
            ? withId(lean.riskSnapshot as LeanRecord)
            : null;
        return { ...base, farm, riskSnapshot };
      });

      res.status(200).json({
        success: true,
        data,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          hasMore: skip + records.length < total,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/messages/threads',
  authenticate,
  roleGuard('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { page, limit, skip } = pagination(req);

      const rows = await OfficerMessage.aggregate<{
        _id: unknown;
        messageCount: number;
        lastBody: string;
        lastSenderRole: string;
        lastAt: Date;
        farmer: unknown;
        officer: unknown;
      }>([
        { $sort: { createdAt: 1 } },
        {
          $group: {
            _id: '$farm',
            messageCount: { $sum: 1 },
            lastBody: { $last: '$body' },
            lastSenderRole: { $last: '$senderRole' },
            lastAt: { $last: '$createdAt' },
            farmer: { $last: '$farmer' },
            officer: { $last: '$officer' },
          },
        },
        { $sort: { lastAt: -1 } },
      ]);

      const farmIds = rows.map((row) => row._id);
      const userIds = [
        ...new Set(
          rows
            .flatMap((row) => [row.farmer, row.officer])
            .filter((value) => value != null)
            .map((value) => String(value)),
        ),
      ];
      const [farms, users] = await Promise.all([
        farmIds.length > 0
          ? Farm.find({ _id: { $in: farmIds } }).select('name district upazila').lean()
          : Promise.resolve([]),
        userIds.length > 0
          ? User.find({ _id: { $in: userIds } }).select('name role district').lean()
          : Promise.resolve([]),
      ]);
      const farmById = new Map(farms.map((farm) => [String(farm._id), farm]));
      const userById = new Map(users.map((user) => [String(user._id), user]));

      const all = rows.map((row) => {
        const farm = farmById.get(String(row._id));
        const farmer = row.farmer != null ? userById.get(String(row.farmer)) : undefined;
        const officer = row.officer != null ? userById.get(String(row.officer)) : undefined;
        return {
          farm: farm
            ? {
                id: String(farm._id),
                name: farm.name,
                district: farm.district,
                upazila: farm.upazila,
              }
            : { id: String(row._id), name: null, district: null, upazila: null },
          farmer: farmer
            ? { id: String(farmer._id), name: farmer.name, role: farmer.role }
            : null,
          officer: officer
            ? { id: String(officer._id), name: officer.name, role: officer.role }
            : null,
          messageCount: row.messageCount,
          lastMessage: {
            body: row.lastBody,
            senderRole: row.lastSenderRole,
            createdAt: row.lastAt,
          },
        };
      });

      res.status(200).json({
        success: true,
        data: all.slice(skip, skip + limit),
        pagination: {
          total: all.length,
          page,
          limit,
          totalPages: Math.ceil(all.length / limit),
          hasMore: skip + limit < all.length,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/messages/threads/:farmId',
  authenticate,
  roleGuard('admin'),
  validateObjectId('farmId'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await Farm.findById(req.params.farmId)
        .select('name district upazila owner ownerName ownerPhone')
        .populate('owner', 'name email phone district')
        .lean();
      if (!farm) {
        throw new AppError('Farm not found', 404, 'NOT_FOUND');
      }

      const messages = await OfficerMessage.find({ farm: farm._id })
        .sort({ createdAt: -1 })
        .limit(500)
        .lean();
      messages.reverse();

      const officerIds = [
        ...new Set(
          messages
            .map((message) => message.officer)
            .filter((value) => value != null)
            .map((value) => String(value)),
        ),
      ];
      const officers =
        officerIds.length > 0
          ? await User.find({ _id: { $in: officerIds } }).select('name').lean()
          : [];
      const officerById = new Map(
        officers.map((officer) => [String(officer._id), officer]),
      );
      const owner = farm.owner as unknown as LeanRecord | null;

      res.status(200).json({
        success: true,
        data: {
          farm: {
            id: String(farm._id),
            name: farm.name,
            district: farm.district,
            upazila: farm.upazila,
            farmer: refUser(farm.owner),
          },
          messages: messages.map((message) => ({
            id: String(message._id),
            senderRole: message.senderRole,
            senderName:
              message.senderRole === 'farmer'
                ? ((owner?.name as string | undefined) ?? null)
                : message.officer != null
                  ? (officerById.get(String(message.officer))?.name ?? null)
                  : null,
            body: message.body,
            createdAt: message.createdAt,
          })),
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/support-reports',
  authenticate,
  roleGuard('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { page, limit, skip } = pagination(req);
      const filter: Record<string, unknown> = {};
      const status = typeof req.query.status === 'string' ? req.query.status : '';
      if (status === 'open' || status === 'in_progress' || status === 'resolved') {
        filter.status = status;
      }
      const category =
        typeof req.query.category === 'string' ? req.query.category : '';
      if (
        category === 'app' ||
        category === 'advice' ||
        category === 'weather' ||
        category === 'other' ||
        category === 'password_reset'
      ) {
        filter.category = category;
      }

      const [reports, total] = await Promise.all([
        SupportReport.find(filter)
          .populate('user', 'name email role district')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        SupportReport.countDocuments(filter),
      ]);

      const data = reports.map((report) => {
        const lean = report as unknown as LeanRecord;
        return { ...withId(lean), user: refUser(lean.user) };
      });

      res.status(200).json({
        success: true,
        data,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          hasMore: skip + reports.length < total,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.patch(
  '/support-reports/:id',
  authenticate,
  roleGuard('admin'),
  validateObjectId('id'),
  validate({ body: supportUpdateSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as z.infer<typeof supportUpdateSchema>;
      const report = await SupportReport.findById(req.params.id);
      if (!report) {
        throw new AppError('Support report not found', 404, 'NOT_FOUND');
      }

      const previousStatus = report.status;
      if (body.status !== undefined && body.status !== report.status) {
        report.status = body.status;
        report.handledBy = req.user!._id;
        report.handledAt = new Date();
      }
      if (body.adminNote !== undefined) {
        report.adminNote = body.adminNote;
      }
      await report.save();

      // Bell notification to the reporter when the report is resolved
      // (transition only, so re-saving a resolved report does not
      // re-notify). Best-effort: createNotification never throws.
      if (report.status === 'resolved' && previousStatus !== 'resolved') {
        void createNotification({
          audience: 'user',
          userId: String(report.user),
          type: 'system',
          title: 'আপনার রিপোর্টের সমাধান হয়েছে',
          body: report.adminNote
            ? report.adminNote
            : 'আপনার পাঠানো সমস্যার রিপোর্টটি দেখা হয়েছে এবং সমাধান করা হয়েছে। বিস্তারিত সাহায্য পেজে দেখুন।',
          link: '/app/help',
        });
      }

      await AuditLog.create({
        actor: req.user!.id,
        action: 'support_report_update',
        entity: 'support_report',
        entityId: report.id,
        meta: { status: report.status, category: report.category },
      });

      res.status(200).json({
        success: true,
        data: report.toJSON(),
        message: 'Support report updated',
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/community/posts',
  authenticate,
  roleGuard('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { page, limit, skip } = pagination(req);
      const filter: Record<string, unknown> = {};

      if (req.query.disasterOnly === 'true') filter.isDisasterReport = true;
      if (req.query.reportedOnly === 'true') {
        const reportedIds = await CommunityPostReport.distinct('post', { status: 'open' });
        filter._id = { $in: reportedIds };
      }
      const section = typeof req.query.section === 'string' ? req.query.section : '';
      if (section === 'general' || section === 'officer-advice') filter.section = section;
      const scope = typeof req.query.scope === 'string' ? req.query.scope : '';
      if (scope === 'all' || scope === 'region') filter.scope = scope;
      const district =
        typeof req.query.district === 'string' ? req.query.district.trim() : '';
      if (district) filter.$or = districtMatchClauses(district);
      const search =
        typeof req.query.search === 'string' ? req.query.search.trim() : '';
      if (search) filter.text = new RegExp(escapeRegExp(search), 'i');

      const [posts, total] = await Promise.all([
        CommunityPost.find(filter)
          .populate('author', 'name email role district')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        CommunityPost.countDocuments(filter),
      ]);

      const postIds = posts.map((post) => post._id);
      const commentRows =
        postIds.length > 0
          ? await CommunityComment.aggregate<{ _id: unknown; count: number }>([
              { $match: { post: { $in: postIds } } },
              { $group: { _id: '$post', count: { $sum: 1 } } },
            ])
          : [];
      const commentCountByPost = new Map(
        commentRows.map((row) => [String(row._id), row.count]),
      );

      const reportRows =
        postIds.length > 0
          ? await CommunityPostReport.find({ post: { $in: postIds } })
              .populate('reporter', 'name email')
              .sort({ createdAt: -1 })
              .lean()
          : [];
      const reportsByPost = new Map<string, typeof reportRows>();
      for (const row of reportRows) {
        const key = String(row.post);
        reportsByPost.set(key, [...(reportsByPost.get(key) ?? []), row]);
      }

      const data = await Promise.all(posts.map(async (post) => {
        const lean = post as unknown as LeanRecord;
        const base = withId(lean);
        // Photo data URLs can be ~2 MB each — the moderation list only needs
        // to know the media kind and a display URL, not the payload. B2
        // photos persist only the key (private bucket), so presign per read.
        const resolved = await resolveMediaForRead(post.media ?? null);
        const media =
          resolved != null
            ? { type: resolved.type, url: resolved.url ?? null }
            : null;
        return {
          ...base,
          author: refUser(lean.author),
          media,
          commentCount: commentCountByPost.get(String(post._id)) ?? 0,
          hidden: Boolean((post as { hidden?: boolean }).hidden),
          reportCount: (reportsByPost.get(String(post._id)) ?? []).filter(
            (r) => r.status === 'open',
          ).length,
          reports: (reportsByPost.get(String(post._id)) ?? []).map((r) => ({
            id: String(r._id),
            reporter:
              r.reporter && typeof r.reporter === 'object'
                ? {
                    id: String((r.reporter as { _id?: unknown })._id ?? ''),
                    name: (r.reporter as { name?: string }).name ?? '',
                    email: (r.reporter as { email?: string }).email ?? '',
                  }
                : null,
            reason: r.reason ?? null,
            status: r.status,
            createdAt: r.createdAt,
          })),
        };
      }));

      res.status(200).json({
        success: true,
        data,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          hasMore: skip + posts.length < total,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.delete(
  '/community/posts/:id',
  authenticate,
  roleGuard('admin'),
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const post = await CommunityPost.findByIdAndDelete(req.params.id);
      if (!post) {
        throw new AppError('Community post not found', 404, 'NOT_FOUND');
      }

      const deletedComments = await CommunityComment.deleteMany({ post: post._id });
      await CommunityPostReport.deleteMany({ post: post._id });

      await AuditLog.create({
        actor: req.user!.id,
        action: 'community_post_delete',
        entity: 'community_post',
        entityId: post.id,
        meta: {
          author: String(post.author),
          isDisasterReport: post.isDisasterReport,
          deletedComments: deletedComments.deletedCount ?? 0,
        },
      });

      res.status(200).json({
        success: true,
        data: { id: post.id, deletedComments: deletedComments.deletedCount ?? 0 },
        message: 'Community post deleted',
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/market/overview',
  authenticate,
  roleGuard('admin'),
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const sourceByName = new Map<string, string>();
      const priceDates: string[] = [];
      let pricedItems = 0;

      for (const crop of MARKET_CROPS) {
        if (crop.priceEntries.length > 0) pricedItems += 1;
        for (const entry of [...crop.priceEntries, ...crop.relatedEntries]) {
          if (!sourceByName.has(entry.source)) {
            sourceByName.set(entry.source, entry.sourceUrl);
          }
          priceDates.push(entry.priceDate);
        }
      }
      priceDates.sort();

      res.status(200).json({
        success: true,
        data: {
          retrievedAt: MARKET_SNAPSHOT_RETRIEVED_AT,
          source: MARKET_DATA_SOURCE,
          items: MARKET_CROPS.length,
          pricedItems,
          unpricedItems: MARKET_CROPS.length - pricedItems,
          sources: [...sourceByName.entries()].map(([name, url]) => ({ name, url })),
          priceDates: {
            earliest: priceDates[0] ?? null,
            latest: priceDates[priceDates.length - 1] ?? null,
          },
          crops: MARKET_CROPS.map((crop) => ({
            key: crop.key,
            nameEn: crop.nameEn,
            nameBn: crop.nameBn,
            priced: crop.priceEntries.length > 0,
            entries: crop.priceEntries.length,
          })),
        },
      });
    } catch (error) {
      next(error);
    }
  },
);


// --- Reported-post moderation: dismiss reports / hide-unhide -------------
router.patch(
  '/community/posts/:id/reports/dismiss',
  authenticate,
  roleGuard('admin'),
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const post = await CommunityPost.findById(req.params.id).select('_id');
      if (!post) throw new AppError('Community post not found', 404, 'NOT_FOUND');
      const result = await CommunityPostReport.updateMany(
        { post: post._id, status: 'open' },
        { $set: { status: 'dismissed' } },
      );
      await writeAuditLog({
        actor: req.user!.id,
        action: 'community_reports_dismiss',
        entity: 'community_post',
        entityId: String(post._id),
        meta: { dismissed: result.modifiedCount ?? 0 },
      });
      res.json({ success: true, data: { dismissed: result.modifiedCount ?? 0 } });
    } catch (error) {
      next(error);
    }
  },
);

const hideSchema = z.object({ hidden: z.boolean() });

router.patch(
  '/community/posts/:id/hide',
  authenticate,
  roleGuard('admin'),
  validateObjectId('id'),
  validate({ body: hideSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { hidden } = req.body as z.infer<typeof hideSchema>;
      const post = await CommunityPost.findByIdAndUpdate(
        req.params.id,
        { $set: { hidden } },
        { new: true },
      );
      if (!post) throw new AppError('Community post not found', 404, 'NOT_FOUND');
      if (hidden) {
        await CommunityPostReport.updateMany(
          { post: post._id, status: 'open' },
          { $set: { status: 'actioned' } },
        );
      }
      await writeAuditLog({
        actor: req.user!.id,
        action: hidden ? 'community_post_hide' : 'community_post_unhide',
        entity: 'community_post',
        entityId: post.id,
      });
      res.json({ success: true, data: { id: post.id, hidden: Boolean(post.hidden) } });
    } catch (error) {
      next(error);
    }
  },
);

// --- CSV export (admin only; never password hashes or secrets) -----------
function sendCsv(res: Response, filename: string, csv: string): void {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(csv);
}

router.get(
  '/export/users.csv',
  authenticate,
  roleGuard('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const users = await User.find()
        .select('name email role language phone district officerApproved createdAt')
        .sort({ createdAt: 1 })
        .lean();
      const csv = toCsv(
        ['id', 'name', 'email', 'role', 'language', 'phone', 'district', 'officerApproved', 'createdAt'],
        users.map((u) => [
          String(u._id),
          u.name,
          u.email,
          u.role,
          u.language,
          u.phone ?? '',
          u.district ?? '',
          u.officerApproved ? 'yes' : 'no',
          u.createdAt ? new Date(u.createdAt).toISOString() : '',
        ]),
      );
      await writeAuditLog({
        actor: req.user!.id,
        action: 'admin_export_users_csv',
        entity: 'user',
        entityId: 'all',
        meta: { rows: users.length },
      });
      sendCsv(res, 'agromind-users.csv', csv);
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/export/farms.csv',
  authenticate,
  roleGuard('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farms = await Farm.find()
        .select('name district upazila sizeInDecimal crop crops ownerName ownerPhone owner createdAt')
        .populate('owner', 'name email')
        .sort({ createdAt: 1 })
        .lean();
      const csv = toCsv(
        ['id', 'name', 'district', 'upazila', 'sizeInDecimal', 'mainCrop', 'cropStage', 'crops', 'ownerName', 'ownerEmail', 'ownerPhone', 'createdAt'],
        farms.map((f) => {
          const owner = f.owner as unknown as { name?: string; email?: string } | null;
          return [
            String(f._id),
            f.name,
            f.district,
            f.upazila,
            f.sizeInDecimal ?? '',
            f.crop?.name ?? '',
            f.crop?.stage ?? '',
            (f.crops ?? []).map((c) => c.name).join('; '),
            owner?.name ?? f.ownerName ?? '',
            owner?.email ?? '',
            f.ownerPhone ?? '',
            f.createdAt ? new Date(f.createdAt).toISOString() : '',
          ];
        }),
      );
      await writeAuditLog({
        actor: req.user!.id,
        action: 'admin_export_farms_csv',
        entity: 'farm',
        entityId: 'all',
        meta: { rows: farms.length },
      });
      sendCsv(res, 'agromind-farms.csv', csv);
    } catch (error) {
      next(error);
    }
  },
);

// --- Market watchlist notice ----------------------------------------------
// Market data is a verified dated snapshot updated by approved refresh +
// deploy (there is no live price write route). After such an update the
// admin presses this to bell-notify watchers. The notice states the
// snapshot's সর্বশেষ হালনাগাদ (retrieved) date and source — never a live
// claim — and dedupes per watcher per snapshot date + crop set.
const notifyWatchersSchema = z.object({
  cropKeys: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
});

router.post(
  '/market/notify-watchers',
  authenticate,
  roleGuard('admin'),
  announcementWriteRateLimiter,
  validate({ body: notifyWatchersSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const requested = (req.body as z.infer<typeof notifyWatchersSchema>).cropKeys;
      const known = new Map(MARKET_CROPS.map((c) => [c.key, c]));
      if (requested) {
        for (const key of requested) {
          if (!known.has(key)) throw new AppError(`Unknown market crop: ${key}`, 400, 'VALIDATION_ERROR');
        }
      }
      const filter = requested && requested.length > 0 ? { cropKey: { $in: requested } } : {};
      const watches = await MarketWatch.find(filter).lean();
      const byUser = new Map<string, string[]>();
      for (const w of watches) {
        const uid = String(w.user);
        byUser.set(uid, [...(byUser.get(uid) ?? []), w.cropKey]);
      }
      let notified = 0;
      let skipped = 0;
      for (const [userId, keys] of byUser) {
        const sorted = [...new Set(keys)].sort();
        const dedupeKey = `market-update:${userId}:${MARKET_SNAPSHOT_RETRIEVED_AT}:${sorted.join(',')}`;
        if (await Notification.exists({ dedupeKey })) {
          skipped += 1;
          continue;
        }
        const names = sorted.map((k) => known.get(k)?.nameBn ?? k).join(', ');
        const doc = await createNotification({
          audience: 'user',
          userId,
          type: 'market_update',
          title: 'বাজারদর হালনাগাদ: আপনার পছন্দের ফসল',
          body:
            `${names} — সর্বশেষ হালনাগাদ: ${MARKET_SNAPSHOT_RETRIEVED_AT}। ` +
            `এটি তারিখসহ যাচাই করা স্ন্যাপশট, সরাসরি (লাইভ) দাম নয়। উৎস: ${MARKET_DATA_SOURCE}`,
          link: '/app/market',
          dedupeKey,
        });
        if (doc) notified += 1;
        else skipped += 1;
      }
      await writeAuditLog({
        actor: req.user!.id,
        action: 'market_notify_watchers',
        entity: 'market',
        entityId: MARKET_SNAPSHOT_RETRIEVED_AT,
        meta: { notified, skipped, cropKeys: requested ?? 'all' },
      });
      res.json({
        success: true,
        data: { notified, skipped, retrievedAt: MARKET_SNAPSHOT_RETRIEVED_AT },
      });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/admin/client-errors — latest browser error reports.
router.get(
  '/client-errors',
  authenticate,
  roleGuard('admin'),
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const reports = await ClientErrorReport.find()
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();
      res.status(200).json({
        success: true,
        data: reports.map((report) => ({
          id: report._id.toString(),
          kind: report.kind,
          message: report.message,
          stack: report.stack ?? null,
          url: report.url,
          createdAt: report.createdAt,
        })),
      });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/admin/officer-response-stats — avg first response per
// officer/district from real message timestamps (null average when a
// bucket has no answered thread; never a fabricated number).
router.get(
  '/officer-response-stats',
  authenticate,
  roleGuard('admin'),
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const messages = await OfficerMessage.find()
        .select('farm senderRole officer createdAt')
        .sort({ createdAt: 1 })
        .lean();
      const farmIds = [...new Set(messages.map((message) => message.farm.toString()))];
      const farms = await Farm.find({ _id: { $in: farmIds } }).select('district').lean();
      const districtByFarm = new Map(farms.map((farm) => [farm._id.toString(), farm.district]));
      const stats = computeOfficerResponseStats(
        messages.map((message) => ({
          farmId: message.farm.toString(),
          district: districtByFarm.get(message.farm.toString()) ?? null,
          senderRole: message.senderRole,
          officerId: message.officer ? message.officer.toString() : null,
          createdAt: new Date(message.createdAt ?? 0),
        })),
      );
      const officerIds = stats.byOfficer.map((entry) => entry.officerId);
      const officers = await User.find({ _id: { $in: officerIds } }).select('name district').lean();
      const officerById = new Map(officers.map((officer) => [officer._id.toString(), officer]));
      res.status(200).json({
        success: true,
        data: {
          overall: stats.overall,
          byDistrict: stats.byDistrict,
          byOfficer: stats.byOfficer.map((entry) => ({
            ...entry,
            name: officerById.get(entry.officerId)?.name ?? null,
            district: officerById.get(entry.officerId)?.district ?? null,
          })),
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

export const adminRoutes = router;
