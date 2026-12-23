import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { AppError } from '../middleware/AppError.js';
import { AuditLog } from '../models/AuditLog.js';
import { logger } from '../config/logger.js';
import {
  getReingestStatus,
  startReingest,
} from '../services/vectorReingest.js';

/**
 * Admin-only vector store re-ingest.
 *
 * POST /api/admin/vector-store/reingest — start re-embedding every
 * verified knowledge chunk with the current embedding model, in the
 * background. 202 when started, 409 when a run is already in flight,
 * 503 when DATABASE_URL / embedding key are not configured.
 *
 * GET /api/admin/vector-store/status — state + embedded/skipped/total.
 *
 * Needed after an embedding model retirement: stored vectors from the
 * old model do not match new query embeddings, so semantic retrieval
 * degrades to keyword until chunks are re-embedded. Credentials stay
 * on the server; the admin only clicks.
 */
const router = Router();

router.post(
  '/reingest',
  authenticate,
  roleGuard('admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const outcome = startReingest();
      if (outcome === 'unconfigured') {
        throw new AppError(
          'Vector store is not configured (DATABASE_URL and an embedding key are required)',
          503,
          'VECTOR_STORE_UNCONFIGURED',
        );
      }
      if (outcome === 'running' || outcome === 'cooldown') {
        res.status(outcome === 'running' ? 409 : 429).json({
          success: false,
          error: {
            code: outcome === 'running' ? 'REINGEST_ALREADY_RUNNING' : 'REINGEST_COOLDOWN',
            message: outcome === 'running'
              ? 'A re-ingest run is already in progress'
              : 'A re-ingest run finished recently; wait before starting another',
          },
          data: getReingestStatus(),
        });
        return;
      }
      try {
        await AuditLog.create({
          actor: req.user!.id,
          action: 'vector_store_reingest_start',
          entity: 'vector_store',
          entityId: 'knowledge_chunk_embeddings',
          meta: {},
        });
      } catch (error) {
        logger.error({ err: error }, 'Audit log write failed');
      }
      res.status(202).json({ success: true, data: getReingestStatus() });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/status',
  authenticate,
  roleGuard('admin'),
  (_req: Request, res: Response): void => {
    res.status(200).json({ success: true, data: getReingestStatus() });
  },
);

export { router as adminVectorRoutes };
