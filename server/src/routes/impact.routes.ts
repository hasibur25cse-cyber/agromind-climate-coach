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

      const [feedbackRecordedCount, feedbackGroups, recentAuditEvents, alertEvents, adviceRecords, feedbackRecords] = await Promise.all([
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
        // Clickable stat lists (fix track D, issue 12): the actual records
        // behind each count, newest first, capped for a simple list view.
        AuditLog.find({ entity: 'farm', entityId: farm.id, action: 'risk_alert' })
          .sort({ at: -1 })
          .limit(50)
          .select('action at meta')
          .lean(),
        AdviceRecord.find({ farm: farm._id })
          .sort({ createdAt: -1 })
          .limit(50)
          .select('actions whyThisAdvice confidence createdAt')
          .lean(),
        AdviceFeedback.find({ adviceRecord: { $in: adviceRecordIds } })
          .sort({ createdAt: -1 })
          .limit(50)
          .select('followed note createdAt')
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
          lists: {
            alerts: alertEvents.map((event) => ({ at: event.at, meta: event.meta ?? null })),
            advice: adviceRecords.map((record) => ({
              id: String(record._id),
              at: record.createdAt,
              confidence: record.confidence,
              actions: (record.actions ?? []).map((action) => action.text),
              whyThisAdvice: record.whyThisAdvice,
            })),
            feedback: feedbackRecords.map((record) => ({
              id: String(record._id),
              at: record.createdAt,
              followed: record.followed,
              note: record.note ?? null,
            })),
          },
          evaluatedAt: new Date(),
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

export const impactRoutes = router;
