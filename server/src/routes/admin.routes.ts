import { Router, Request, Response, NextFunction } from 'express';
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
import { env } from '../config/env.js';
import { getDbStatus, isDbConnected } from '../config/db.js';
import { isLlmConfigured } from '../services/llm.js';

const router = Router();

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ObjectId');

const sourceCreateSchema = z.object({
  kind: z.literal('source'),
  title: z.string().min(1).max(300),
  publisher: z.string().min(1).max(200),
  url: z.string().url(),
  retrievedAt: z.coerce.date().optional(),
  license: z.string().max(200).optional(),
  language: z.enum(['bn', 'en']).default('bn'),
  status: z.enum(['verified', 'needs_verification']).default('needs_verification'),
});

const chunkCreateSchema = z.object({
  kind: z.literal('chunk'),
  source: objectIdSchema,
  text: z.string().min(1),
  language: z.enum(['bn', 'en']).default('bn'),
  crop: z.string().min(1),
  topic: z.string().min(1),
  riskTypes: z.array(z.enum(['heat', 'heavy_rain', 'drought', 'cold_wave'])).default([]),
  cropStage: z.enum(['sowing', 'vegetative', 'flowering', 'ripening', 'harvest']).optional(),
  status: z.enum(['verified', 'needs_verification']).default('needs_verification'),
  tags: z.array(z.string()).default([]),
  metadata: z.record(z.unknown()).optional(),
});

const knowledgeCreateSchema = z.discriminatedUnion('kind', [sourceCreateSchema, chunkCreateSchema]);

const knowledgeUpdateSchema = z.object({
  title: z.string().min(1).max(300).optional(),
  publisher: z.string().min(1).max(200).optional(),
  url: z.string().url().optional(),
  retrievedAt: z.coerce.date().optional(),
  license: z.string().max(200).optional(),
  text: z.string().min(1).optional(),
  crop: z.string().min(1).optional(),
  topic: z.string().min(1).optional(),
  riskTypes: z.array(z.enum(['heat', 'heavy_rain', 'drought', 'cold_wave'])).optional(),
  cropStage: z.enum(['sowing', 'vegetative', 'flowering', 'ripening', 'harvest']).optional(),
  language: z.enum(['bn', 'en']).optional(),
  status: z.enum(['verified', 'needs_verification']).optional(),
  tags: z.array(z.string()).optional(),
  metadata: z.record(z.unknown()).optional(),
});

function pagination(req: Request): { page: number; limit: number; skip: number } {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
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
          .select('name email role language phone district consent officerApproved createdAt')
          .sort({ createdAt: -1 })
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

      user.officerApproved = true;
      await user.save();

      await AuditLog.create({
        actor: req.user!.id,
        action: 'officer_approve',
        entity: 'user',
        entityId: user.id,
        meta: { email: user.email, district: user.district ?? null },
      });

      res.status(200).json({
        success: true,
        data: { user: user.toJSON() },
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
      ] = await Promise.all([
        User.aggregate<{ _id: string; count: number }>([
          { $group: { _id: '$role', count: { $sum: 1 } } },
        ]),
        User.countDocuments({ role: 'officer', officerApproved: false }),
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
            model: env.LLM_MODEL,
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

export const adminRoutes = router;
