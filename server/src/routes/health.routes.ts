import { Router, Request, Response } from 'express';
import { isDbConnected, getDbStatus } from '../config/db.js';
import { getStorageModes } from '../services/storageModes.js';

const router = Router();

// GET /api/health
// Reports application liveness, uptime, and MongoDB connectivity status
router.get('/', (_req: Request, res: Response): void => {
  const ready = isDbConnected();
  const dbStatus = getDbStatus();

  const isHealthy = ready || process.env.NODE_ENV === 'test';
  const statusCode = isHealthy ? 200 : 503;

  res.status(statusCode).json({
    status: ready ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    database: {
      status: dbStatus,
      ready,
    },
    // Track 5 storage backends: configuration state only (env-gated).
    // e.g. vector.retrieval is 'keyword' until DATABASE_URL + an
    // embedding key are set; objectStorage.mode 'base64' until B2_* are
    // set; cache.mode 'memory' until REDIS_URL is set.
    storage: getStorageModes(),
    uptimeSeconds: Math.floor(process.uptime()),
    version: '1.0.0',
  });
});

export const healthRoutes = router;
