import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import type { IRotationPlan } from '@agromind/shared';
import { RotationPlan } from '../models/RotationPlan.js';
import { RotationEvaluation } from '../models/RotationEvaluation.js';
import { KnowledgeChunk } from '../models/KnowledgeChunk.js';
import { AuditLog } from '../models/AuditLog.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { AppError } from '../middleware/AppError.js';
import { getAccessibleFarm } from '../services/farmAccess.js';
import { fetchFieldMemory } from '../services/fieldMemory.js';
import { toIsoDate, WeatherServiceError } from '../services/nasaPower.js';
import {
  evaluateRotation,
  evaluateRotationScenario,
  inferCropKey,
  loadWaterNeeds,
  RotationError,
} from '../risk/rotationEngine.js';
import { suggestRotations } from '../risk/rotationSuggest.js';

const router = Router();

const monthSchema = z.number().int().min(1).max(12);

const sequenceItemSchema = z.object({
  cropName: z.string().min(1).max(120),
  cropKey: z
    .enum([
      'rice',
      'wheat',
      'maize',
      'lentil',
      'mungbean',
      'potato',
      'mustard',
      'groundnut',
      'soybean',
      'sunflower',
      'tomato',
      'onion',
      'cabbage',
    ])
    .optional(),
  variety: z.string().max(120).optional(),
  startMonth: monthSchema,
  endMonth: monthSchema,
  waterNeedSource: z.string().max(300).optional(),
});

const createPlanSchema = z.object({
  name: z.string().min(1).max(120),
  sequence: z.array(sequenceItemSchema).min(1).max(6),
  priority: z.enum(['max_yield', 'save_water', 'improve_soil', 'reduce_cost']).optional(),
  constraints: z
    .object({
      irrigationAccess: z.enum(['full', 'limited', 'rainfed']).optional(),
      machinery: z.enum(['available', 'not_available']).optional(),
    })
    .optional(),
  origin: z.enum(['farmer', 'suggested']).default('farmer'),
  knowledgeChunk: z
    .string()
    .regex(/^[a-f\d]{24}$/i, 'knowledgeChunk must be a valid id')
    .optional(),
});

const scenarioSchema = z.object({
  rainfallChangePercent: z.number().min(-50).max(50),
  temperatureChangeC: z.number().min(-5).max(5),
});

const suggestSchema = z.object({
  priority: z.enum(['max_yield', 'save_water', 'improve_soil', 'reduce_cost']).optional(),
  irrigationAccess: z.enum(['full', 'limited', 'rainfed']).optional(),
  machinery: z.enum(['available', 'not_available']).optional(),
});

const ROTATION_DISCLAIMER = {
  en: 'This is a supporting tool. It does not replace your own judgement or local extension advice.',
  bn: 'এটি একটি সহায়ক টুল। আপনার নিজের বিচার ও স্থানীয় কৃষি কর্মকর্তার পরামর্শের বিকল্প নয়।',
};

router.post(
  '/:id/rotation/suggest',
  authenticate,
  validateObjectId('id'),
  validate({ body: suggestSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const body = req.body as z.infer<typeof suggestSchema>;

      const data = await suggestRotations({
        priority: body.priority,
        irrigationAccess: body.irrigationAccess,
        machinery: body.machinery,
      });

      await AuditLog.create({
        actor: req.user!.id,
        action: 'rotation_suggest',
        entity: 'farm',
        entityId: farm.id,
        meta: {
          priority: data.rankingBasis,
          irrigationAccess: body.irrigationAccess,
          machinery: body.machinery,
          baseline: data.baseline.id,
          alternatives: data.alternatives.map((item) => item.id),
        },
      });

      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/:id/rotation',
  authenticate,
  validateObjectId('id'),
  validate({ body: createPlanSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const body = req.body as z.infer<typeof createPlanSchema>;

      const cropKeys = body.sequence.map((item) => item.cropKey ?? inferCropKey(item.cropName));
      const mismatched = body.sequence.filter((item, index) => {
        if (!item.cropKey) return false;
        const inferred = inferCropKey(item.cropName);
        return inferred !== null && inferred !== cropKeys[index];
      });
      if (mismatched.length > 0) {
        throw new AppError(
          'Crop name does not match the selected crop key',
          422,
          'CROP_KEY_MISMATCH',
          mismatched.map((item) => ({
            field: 'sequence',
            message: `Crop name "${item.cropName}" does not match key "${item.cropKey}"`,
          })),
        );
      }
      const unresolved = body.sequence.filter((_item, index) => !cropKeys[index]);
      if (unresolved.length > 0) {
        throw new AppError(
          'One or more crops could not be resolved to a verified crop key',
          422,
          'CROP_KEY_UNRESOLVED',
          unresolved.map((item) => ({
            field: 'sequence',
            message: `Could not resolve crop: ${item.cropName}`,
          })),
        );
      }

      const uniqueKeys = [...new Set(cropKeys as string[])];
      const waterNeeds = await loadWaterNeeds(uniqueKeys);
      const missing = uniqueKeys.filter((key) => !waterNeeds.has(key));
      if (missing.length > 0) {
        throw new AppError(
          'A verified water-need coefficient is not available for one or more crops',
          422,
          'WATER_NEED_NOT_VERIFIED',
          missing.map((key) => ({
            field: 'sequence',
            message: `No verified water-need coefficient for crop key: ${key}`,
          })),
        );
      }

      if (body.knowledgeChunk) {
        const chunk = await KnowledgeChunk.findOne({
          _id: body.knowledgeChunk,
          status: 'verified',
        }).select('_id');
        if (!chunk) {
          throw new AppError(
            'The attached knowledge chunk is not verified',
            422,
            'KNOWLEDGE_CHUNK_NOT_VERIFIED',
            [{ field: 'knowledgeChunk', message: 'Use a verified knowledge chunk only' }],
          );
        }
      }

      const sequence = body.sequence.map((item, index) => ({
        ...item,
        cropKey: cropKeys[index] as string,
        waterNeedSource: waterNeeds.get(cropKeys[index] as string)?.sourceName,
      }));

      const plan = await RotationPlan.create({
        farm: farm._id,
        name: body.name,
        sequence,
        priority: body.priority,
        constraints: body.constraints,
        origin: body.origin,
        knowledgeChunk: body.knowledgeChunk,
      });

      await AuditLog.create({
        actor: req.user!.id,
        action: 'rotation_plan_create',
        entity: 'rotation_plan',
        entityId: plan.id,
        meta: {
          farmId: farm.id,
          crops: sequence.map((item) => item.cropKey),
          origin: plan.origin,
        },
      });

      res.status(201).json({ success: true, data: plan.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/:id/rotation',
  authenticate,
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const plans = await RotationPlan.find({ farm: farm._id })
        .sort({ createdAt: -1 })
        .limit(100);

      const evaluations = await RotationEvaluation.find({
        farm: farm._id,
        rotationPlan: { $in: plans.map((plan) => plan._id) },
      })
        .sort({ createdAt: -1 })
        .select(
          'rotationPlan evaluatedAt reliability reliabilityScore confidence yearsEvaluated yearsHeld yearsAtRisk yearsFailed',
        );

      const latestByPlan = new Map<string, Record<string, unknown>>();
      for (const evaluation of evaluations) {
        const key = String(evaluation.rotationPlan);
        if (!latestByPlan.has(key)) {
          latestByPlan.set(key, evaluation.toJSON() as unknown as Record<string, unknown>);
        }
      }

      res.status(200).json({
        success: true,
        data: plans.map((plan) => ({
          ...(plan.toJSON() as unknown as Record<string, unknown>),
          latestEvaluation: latestByPlan.get(plan.id) ?? null,
        })),
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/:id/rotation/:planId',
  authenticate,
  validateObjectId('id'),
  validateObjectId('planId'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const plan = await RotationPlan.findOne({ _id: req.params.planId, farm: farm._id });
      if (!plan) {
        throw new AppError('Rotation plan not found for this farm', 404, 'NOT_FOUND');
      }

      const evaluation = await RotationEvaluation.findOne({
        farm: farm._id,
        rotationPlan: plan._id,
      }).sort({ createdAt: -1 });

      res.status(200).json({
        success: true,
        data: {
          plan: plan.toJSON(),
          evaluation: evaluation ? evaluation.toJSON() : null,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/:id/rotation/:planId/evaluations',
  authenticate,
  validateObjectId('id'),
  validateObjectId('planId'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const plan = await RotationPlan.findOne({ _id: req.params.planId, farm: farm._id });
      if (!plan) {
        throw new AppError('Rotation plan not found for this farm', 404, 'NOT_FOUND');
      }

      const evaluations = await RotationEvaluation.find({
        farm: farm._id,
        rotationPlan: plan._id,
      })
        .sort({ createdAt: -1 })
        .limit(20);

      res.status(200).json({
        success: true,
        data: evaluations.map((evaluation) => evaluation.toJSON()),
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/:id/rotation/:planId/evaluation',
  authenticate,
  validateObjectId('id'),
  validateObjectId('planId'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const plan = await RotationPlan.findOne({ _id: req.params.planId, farm: farm._id });
      if (!plan) {
        throw new AppError('Rotation plan not found for this farm', 404, 'NOT_FOUND');
      }

      const evaluation = await RotationEvaluation.findOne({
        farm: farm._id,
        rotationPlan: plan._id,
      }).sort({ createdAt: -1 });
      if (!evaluation) {
        throw new AppError('No evaluation exists for this rotation plan yet', 404, 'NOT_FOUND');
      }

      res.status(200).json({ success: true, data: evaluation.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/:id/rotation/:planId/evaluate',
  authenticate,
  validateObjectId('id'),
  validateObjectId('planId'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const plan = await RotationPlan.findOne({ _id: req.params.planId, farm: farm._id });
      if (!plan) {
        throw new AppError('Rotation plan not found for this farm', 404, 'NOT_FOUND');
      }

      let fieldMemory;
      try {
        fieldMemory = await fetchFieldMemory({
          latitude: farm.location.coordinates[1],
          longitude: farm.location.coordinates[0],
        });
      } catch (error) {
        if (error instanceof WeatherServiceError) {
          throw new AppError(error.message, error.statusCode, error.code);
        }
        throw error;
      }

      let evaluation;
      try {
        evaluation = await evaluateRotation({
          plan: plan.toJSON() as unknown as IRotationPlan,
          fieldMemory,
        });
      } catch (error) {
        if (error instanceof RotationError) {
          throw new AppError(
            error.message,
            error.statusCode,
            error.code,
            Array.isArray(error.details)
              ? (error.details as Array<{ field?: string; message: string }>)
              : undefined,
          );
        }
        throw error;
      }

      const saved = await RotationEvaluation.create({
        ...evaluation,
        farm: farm._id,
        rotationPlan: plan._id,
      });

      await AuditLog.create({
        actor: req.user!.id,
        action: 'rotation_evaluate',
        entity: 'rotation_plan',
        entityId: plan.id,
        meta: {
          farmId: farm.id,
          evaluationId: saved.id,
          reliability: evaluation.reliability,
          confidence: evaluation.confidence,
          yearsEvaluated: evaluation.yearsEvaluated,
          dataGaps: evaluation.dataGaps,
          cacheStatus: fieldMemory.historyDataset.cacheStatus,
        },
      });

      res.status(201).json({ success: true, data: saved.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/:id/rotation/:planId/scenario',
  authenticate,
  validateObjectId('id'),
  validateObjectId('planId'),
  validate({ body: scenarioSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const plan = await RotationPlan.findOne({ _id: req.params.planId, farm: farm._id });
      if (!plan) {
        throw new AppError('Rotation plan not found for this farm', 404, 'NOT_FOUND');
      }

      let fieldMemory;
      try {
        fieldMemory = await fetchFieldMemory({
          latitude: farm.location.coordinates[1],
          longitude: farm.location.coordinates[0],
        });
      } catch (error) {
        if (error instanceof WeatherServiceError) {
          throw new AppError(error.message, error.statusCode, error.code);
        }
        throw error;
      }

      const body = req.body as z.infer<typeof scenarioSchema>;
      let scenarioResult;
      try {
        scenarioResult = await evaluateRotationScenario({
          plan: plan.toJSON() as unknown as IRotationPlan,
          fieldMemory,
          scenario: body,
        });
      } catch (error) {
        if (error instanceof RotationError) {
          throw new AppError(
            error.message,
            error.statusCode,
            error.code,
            Array.isArray(error.details)
              ? (error.details as Array<{ field?: string; message: string }>)
              : undefined,
          );
        }
        throw error;
      }

      await AuditLog.create({
        actor: req.user!.id,
        action: 'rotation_scenario',
        entity: 'rotation_plan',
        entityId: plan.id,
        meta: {
          farmId: farm.id,
          rainfallChangePercent: body.rainfallChangePercent,
          temperatureChangeC: body.temperatureChangeC,
          reliability: scenarioResult.evaluation.reliability,
          persisted: false,
        },
      });

      res.status(200).json({ success: true, data: scenarioResult });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/:id/rotation/:planId/export',
  authenticate,
  validateObjectId('id'),
  validateObjectId('planId'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const plan = await RotationPlan.findOne({ _id: req.params.planId, farm: farm._id });
      if (!plan) {
        throw new AppError('Rotation plan not found for this farm', 404, 'NOT_FOUND');
      }

      const evaluation = await RotationEvaluation.findOne({
        farm: farm._id,
        rotationPlan: plan._id,
      }).sort({ createdAt: -1 });
      if (!evaluation) {
        throw new AppError(
          'Evaluate this rotation plan before exporting it',
          400,
          'EVALUATION_REQUIRED',
        );
      }

      const exportedAt = new Date();
      const payload = {
        exportedAt: exportedAt.toISOString(),
        farm: {
          id: farm.id,
          name: farm.name,
          district: farm.district,
          upazila: farm.upazila,
        },
        plan: plan.toJSON(),
        evaluation: evaluation.toJSON(),
        disclaimer: ROTATION_DISCLAIMER,
      };

      await AuditLog.create({
        actor: req.user!.id,
        action: 'rotation_export',
        entity: 'rotation_plan',
        entityId: plan.id,
        meta: { farmId: farm.id, evaluationId: evaluation.id },
      });

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="rotation-${plan.id}-${toIsoDate(exportedAt)}.json"`,
      );
      res.status(200).send(JSON.stringify(payload, null, 2));
    } catch (error) {
      next(error);
    }
  },
);

export const rotationRoutes = router;

