import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import type { IFertilizerProduct } from '@agromind/shared';
import { AuditLog } from '../models/AuditLog.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { AppError } from '../middleware/AppError.js';
import { getAccessibleFarm } from '../services/farmAccess.js';
import {
  evaluateFertilizerCompatibility,
  fertilizerCropGuidance,
  fertilizerProductById,
  selectableFertilizerProducts,
} from '../risk/fertilizerEngine.js';
import { FERTILIZER_DISCLAIMER, FERTILIZER_RULE_VERSION } from '../data/fertilizerRules.js';
import { evaluateLccReading } from '../risk/lccEngine.js';
import { evaluateFertilizerDose } from '../risk/fertilizerDose.js';

const router = Router();

const dosageQuerySchema = z.object({
  soilLevel: z.enum(['optimum', 'medium', 'low', 'very_low']).optional(),
  season: z.enum(['boro', 'aus', 'aman']).optional(),
});

const compatibilitySchema = z
  .object({
    productIds: z.array(z.string().min(1)).min(1).max(4),
    customProductNames: z.array(z.string().trim().min(1).max(80)).max(3).optional(),
    fieldCondition: z.enum(['dry', 'standing_water', 'rain_expected']).optional(),
    applicationMethod: z.enum(['broadcast', 'banded', 'starter']).optional(),
  })
  .refine(
    (value) => value.productIds.length + (value.customProductNames?.length ?? 0) >= 2,
    { message: 'Select at least two fertilizers', path: ['productIds'] },
  );

const lccSchema = z.object({
  averageReading: z.number().min(1).max(5),
  establishment: z.enum(['transplanted', 'direct_seeded']),
  growthStage: z.string().min(1).max(40),
});

function resolveProducts(productIds: string[]): IFertilizerProduct[] {
  if (new Set(productIds).size !== productIds.length) {
    throw new AppError(
      'Each fertilizer product may be selected only once',
      422,
      'DUPLICATE_FERTILIZER',
    );
  }

  return productIds.map((productId) => {
    const product = fertilizerProductById(productId);
    if (!product) {
      throw new AppError(
        `Unknown fertilizer product: ${productId}`,
        422,
        'UNKNOWN_FERTILIZER',
        [{ field: 'productIds', message: `Unknown fertilizer product: ${productId}` }],
      );
    }
    if (!product.selectable) {
      throw new AppError(
        `${product.name} is not available for selection in this tool`,
        422,
        'FERTILIZER_NOT_SELECTABLE',
        [{ field: 'productIds', message: `${product.name} is not selectable` }],
      );
    }
    return product;
  });
}

router.get(
  '/:id/fertilizer/products',
  authenticate,
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      res.status(200).json({
        success: true,
        data: {
          products: selectableFertilizerProducts(),
          cropGuidance: fertilizerCropGuidance(farm.crop?.name),
          disclaimer: FERTILIZER_DISCLAIMER,
          ruleVersion: FERTILIZER_RULE_VERSION,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/:id/fertilizer/dosage',
  authenticate,
  validateObjectId('id'),
  validate({ query: dosageQuerySchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const query = req.query as z.infer<typeof dosageQuerySchema>;
      const result = evaluateFertilizerDose({
        cropName: farm.crop?.name ?? '',
        soilLevel: query.soilLevel,
        season: query.season,
      });

      await AuditLog.create({
        actor: req.user!.id,
        action: 'fertilizer_dosage_lookup',
        entity: 'farm',
        entityId: farm.id,
        meta: {
          cropKey: result.cropKey,
          soilLevel: query.soilLevel,
          season: query.season,
          available: result.available,
          ruleVersion: result.ruleVersion,
        },
      });

      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/:id/fertilizer/compatibility',
  authenticate,
  validateObjectId('id'),
  validate({ body: compatibilitySchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const body = req.body as z.infer<typeof compatibilitySchema>;
      const products = resolveProducts(body.productIds);
      const result = evaluateFertilizerCompatibility({
        products,
        customProductNames: body.customProductNames,
        fieldCondition: body.fieldCondition,
        applicationMethod: body.applicationMethod,
        cropName: farm.crop?.name,
      });

      await AuditLog.create({
        actor: req.user!.id,
        action: 'fertilizer_compatibility_check',
        entity: 'farm',
        entityId: farm.id,
        meta: {
          productIds: body.productIds,
          customProductNames: body.customProductNames,
          status: result.status,
          fieldCondition: body.fieldCondition,
          applicationMethod: body.applicationMethod,
          ruleVersion: result.ruleVersion,
        },
      });

      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/:id/fertilizer/lcc',
  authenticate,
  validateObjectId('id'),
  validate({ body: lccSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const body = req.body as z.infer<typeof lccSchema>;
      const result = evaluateLccReading(body);

      await AuditLog.create({
        actor: req.user!.id,
        action: 'fertilizer_lcc_check',
        entity: 'farm',
        entityId: farm.id,
        meta: {
          averageReading: body.averageReading,
          establishment: body.establishment,
          growthStage: body.growthStage,
          status: result.status,
          persisted: false,
        },
      });

      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },
);

export const fertilizerRoutes = router;
