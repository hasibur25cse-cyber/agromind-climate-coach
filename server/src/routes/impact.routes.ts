import { Router, Request, Response, NextFunction } from 'express';
import { AdviceRecord } from '../models/AdviceRecord.js';
import { AdviceFeedback } from '../models/AdviceFeedback.js';
import { AuditLog } from '../models/AuditLog.js';
import { authenticate } from '../middleware/auth.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { getAccessibleFarm } from '../services/farmAccess.js';

const router = Router();

router.get(
  '/:id/impact',
  authenticate,
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);

      const [totalAlertsSent, adviceGivenCount, adviceIds] = await Promise.all([
        AuditLog.countDocuments({ entity: 'farm', entityId: farm.id, action: 'risk_alert' }),
        AdviceRecord.countDocuments({ farm: farm._id }),
        AdviceRecord.find({ farm: farm._id }).select('_id').lean(),
      ]);

      const adviceRecordIds = adviceIds.map((item) => item._id);

      const [feedbackRecordedCount, feedbackGroups, recentAuditEvents] = await Promise.all([
        AdviceFeedback.countDocuments({ adviceRecord: { $in: adviceRecordIds } }),
        AdviceFeedback.aggregate<{ _id: string; count: number }>([
          { $match: { adviceRecord: { $in: adviceRecordIds } } },
          { $group: { _id: '$followed', count: { $sum: 1 } } },
        ]),
        AuditLog.find({
          $or: [
            { entity: 'farm', entityId: farm.id },
            { entity: 'advice_record', entityId: { $in: adviceRecordIds } },
          ],
        })
          .sort({ at: -1 })
          .limit(10)
          .select('action at meta')
          .lean(),
      ]);

      const byChoice = new Map(feedbackGroups.map((item) => [item._id, item.count]));

      res.status(200).json({
        success: true,
        data: {
          farmId: farm.id,
          totalAlertsSent,
          adviceGivenCount,
          feedbackRecordedCount,
          actionsFollowedSummary: {
            yes: byChoice.get('yes') ?? 0,
            partly: byChoice.get('partly') ?? 0,
            no: byChoice.get('no') ?? 0,
          },
          recentAuditEvents: recentAuditEvents.map((event) => ({
            action: event.action,
            at: event.at,
            meta: event.meta ?? null,
          })),
          evaluatedAt: new Date(),
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

export const impactRoutes = router;
