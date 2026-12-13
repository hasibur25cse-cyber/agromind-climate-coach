import { Router } from 'express';
import { z } from 'zod';
import { Farm } from '../models/Farm.js';
import { CropCareLog } from '../models/CropCareLog.js';
import { authenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { AppError } from '../middleware/AppError.js';
import { districtsMatch } from '../services/districtScope.js';

const router = Router();

const careLogCreateSchema = z.object({
  type: z.enum(['fertilizer', 'irrigation', 'pesticide', 'observation', 'other']),
  date: z.string().datetime().optional().or(z.string().date().optional()),
  note: z.string().trim().max(1000).optional(),
});

async function loadFarm(id: string) {
  const farm = await Farm.findById(id);
  if (!farm) throw new AppError('Farm not found', 404, 'NOT_FOUND');
  return farm;
}

function isOwner(farm: { owner: unknown }, userId: string): boolean {
  return String(farm.owner) === userId;
}

function hasOfficerAccess(
  farm: { assignedOfficer?: unknown; district?: string },
  user: { role: string; district?: string },
  userId: string,
): boolean {
  if (user.role !== 'officer') return false;
  return String(farm.assignedOfficer ?? '') === userId || districtsMatch(farm.district, user.district);
}

function findCropEntry(farm: { crops?: Array<{ _id?: { toString(): string } }> }, cropId: string) {
  return (farm.crops ?? []).find((c) => c._id?.toString() === cropId);
}

// Phase 2 (package F): per-crop care history. Officers read farms in their
// district or assigned to them; only the owning farmer writes entries.
router.get(
  '/:id/crops/:cropId/care-log',
  authenticate,
  roleGuard('farmer', 'officer', 'admin'),
  validateObjectId('id'),
  validateObjectId('cropId'),
  async (req, res, next) => {
    try {
      const farm = await loadFarm(req.params.id);
      const userId = req.user!.id;
      if (req.user!.role !== 'admin' && !isOwner(farm, userId) && !hasOfficerAccess(farm, req.user!, userId)) {
        throw new AppError('You do not have access to this farm', 403, 'FORBIDDEN');
      }
      const logs = await CropCareLog.find({ farm: farm.id, cropId: req.params.cropId })
        .sort({ date: -1, createdAt: -1 })
        .limit(500)
        .lean();
      const data = logs.map((log) => {
        const { _id, __v, ...rest } = log as Record<string, unknown>;
        return {
          ...rest,
          id: String(_id),
          farm: String(log.farm),
          cropId: String(log.cropId),
          author: String(log.author),
        };
      });
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/:id/crops/:cropId/care-log',
  authenticate,
  roleGuard('farmer'),
  validateObjectId('id'),
  validateObjectId('cropId'),
  validate({ body: careLogCreateSchema }),
  async (req, res, next) => {
    try {
      const farm = await loadFarm(req.params.id);
      if (!isOwner(farm, req.user!.id)) {
        throw new AppError('Only the farm owner can add care entries', 403, 'FORBIDDEN');
      }
      const crop = findCropEntry(farm, req.params.cropId);
      if (!crop) throw new AppError('Crop entry not found', 404, 'NOT_FOUND');
      const entry = await CropCareLog.create({
        farm: farm.id,
        cropId: req.params.cropId,
        cropName: (crop as { name: string }).name,
        author: req.user!.id,
        type: req.body.type,
        date: req.body.date ? new Date(req.body.date) : new Date(),
        note: req.body.note,
      });
      res.status(201).json({ success: true, data: entry.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

router.delete(
  '/:id/crops/:cropId/care-log/:logId',
  authenticate,
  roleGuard('farmer'),
  validateObjectId('id'),
  validateObjectId('cropId'),
  validateObjectId('logId'),
  async (req, res, next) => {
    try {
      const farm = await loadFarm(req.params.id);
      if (!isOwner(farm, req.user!.id)) {
        throw new AppError('Only the farm owner can delete care entries', 403, 'FORBIDDEN');
      }
      const deleted = await CropCareLog.findOneAndDelete({
        _id: req.params.logId,
        farm: farm.id,
        cropId: req.params.cropId,
        author: req.user!.id,
      });
      if (!deleted) throw new AppError('Care log entry not found', 404, 'NOT_FOUND');
      res.json({ success: true, message: 'Care log entry deleted' });
    } catch (error) {
      next(error);
    }
  },
);

export const cropCareRoutes = router;
