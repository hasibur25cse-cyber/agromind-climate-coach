import { Router, Request, Response, NextFunction } from 'express';
import { User } from '../models/User.js';
import { Farm } from '../models/Farm.js';
import { RiskSnapshot } from '../models/RiskSnapshot.js';
import { AdviceRecord } from '../models/AdviceRecord.js';
import { AdviceFeedback } from '../models/AdviceFeedback.js';
import { BacktestRun } from '../models/BacktestRun.js';
import { AuditLog } from '../models/AuditLog.js';
import { authenticate } from '../middleware/auth.js';
import { env } from '../config/env.js';

const router = Router();

// GET /api/me/data-export
// Rule 6: Complete data sovereignty and export capability
router.get(
  '/data-export',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.id;

      // Log data export
      await AuditLog.create({
        actor: userId,
        action: 'data_export',
        entity: 'user',
        entityId: userId,
      });

      const [user, farms, feedback] = await Promise.all([
        User.findById(userId),
        Farm.find({ owner: userId }),
        AdviceFeedback.find({ farmer: userId }),
      ]);

      const farmIds = farms.map((f) => f._id);

      const [riskSnapshots, adviceRecords, backtests] = await Promise.all([
        RiskSnapshot.find({ farm: { $in: farmIds } }),
        AdviceRecord.find({ farm: { $in: farmIds } }),
        BacktestRun.find({ farm: { $in: farmIds } }),
      ]);

      res.status(200).json({
        success: true,
        exportTimestamp: new Date().toISOString(),
        user: user?.toJSON(),
        farms: farms.map((f) => f.toJSON()),
        riskSnapshots: riskSnapshots.map((r) => r.toJSON()),
        adviceRecords: adviceRecords.map((a) => a.toJSON()),
        feedback: feedback.map((fb) => fb.toJSON()),
        backtests: backtests.map((b) => b.toJSON()),
      });
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /api/me
// Rule 6: Full GDPR/sovereignty compliance - irrevocable cascade deletion
router.delete(
  '/',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.id;

      const farms = await Farm.find({ owner: userId });
      const farmIds = farms.map((f) => f._id);

const [feedbackRes, adviceRes, riskRes, backtestRes, farmRes, userRes] = await Promise.all([
        AdviceFeedback.deleteMany({ farmer: userId }),
        AdviceRecord.deleteMany({ farm: { $in: farmIds } }),
        RiskSnapshot.deleteMany({ farm: { $in: farmIds } }),
        BacktestRun.deleteMany({ farm: { $in: farmIds } }),
        Farm.deleteMany({ owner: userId }),
        User.findByIdAndDelete(userId),
      ]);

      // Log account deletion
      await AuditLog.create({
        actor: userId,
        action: 'account_delete',
        entity: 'user',
        entityId: userId,
      });

      res.clearCookie('token', {
        httpOnly: true,
        secure: env.NODE_ENV === 'production',
        sameSite: 'lax',
      });

      res.status(200).json({
        success: true,
        message: 'User account and all associated farm, risk, advice, and feedback data have been permanently deleted.',
        deletedCounts: {
          user: userRes ? 1 : 0,
          farms: farmRes.deletedCount,
          risks: riskRes.deletedCount,
          advice: adviceRes.deletedCount,
          feedback: feedbackRes.deletedCount,
          backtests: backtestRes.deletedCount,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

export const meRoutes = router;
