import { Router, Request, Response } from 'express';
import { isDbConnected, getDbStatus } from '../config/db.js';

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
    uptimeSeconds: Math.floor(process.uptime()),
    version: '1.0.0',
  });
});

export const healthRoutes = router;
