import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { AppError } from '../middleware/AppError.js';
import { RiskSnapshot } from '../models/RiskSnapshot.js';
import { getAccessibleFarm } from '../services/farmAccess.js';
import { buildFarmReportMarkdown, parseYamlSubset, toJsonl } from '../services/formats.js';
import {
  loadSchedulerConfig,
  schedulerConfigFromYamlMap,
  schedulerConfigToYaml,
} from '../services/scheduler.js';
import { MARKET_SNAPSHOT_RETRIEVED_AT, listMarketCrops } from '../data/marketData.js';

/**
 * Format exports (Round-3 track D; map in docs/formats.md):
 * - GET  /api/farms/:id/report.md            Markdown farm report download
 * - GET  /api/formats/market-snapshot.jsonl  dated market snapshot as JSONL
 * - GET  /api/formats/scheduler-config.yaml  current scheduler config (admin)
 * - POST /api/formats/scheduler-config/validate  parse+validate YAML (admin,
 *   validation only — it never applies or enables anything)
 */
export const farmReportMarkdownRoutes = Router();
export const formatsRoutes = Router();

farmReportMarkdownRoutes.get(
  '/:id/report.md',
  authenticate,
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const snapshots = await RiskSnapshot.find({ farm: farm.id })
        .sort({ computedAt: -1 })
        .limit(100)
        .lean();
      const latestByType = new Map<string, (typeof snapshots)[number]>();
      for (const snapshot of snapshots) {
        if (!latestByType.has(snapshot.riskType)) latestByType.set(snapshot.riskType, snapshot);
      }
      const markdown = buildFarmReportMarkdown({
        farmName: farm.name,
        district: farm.district,
        upazila: farm.upazila,
        cropName: farm.crop.name,
        cropStage: farm.crop.stage ?? null,
        generatedAt: new Date().toISOString(),
        risks: [...latestByType.values()].map((snapshot) => ({
          riskType: snapshot.riskType,
          level: snapshot.level,
          explanation: snapshot.explanation,
          computedAt: new Date(snapshot.computedAt).toISOString(),
        })),
      });
      res
        .status(200)
        .setHeader('Content-Type', 'text/markdown; charset=utf-8')
        .setHeader('Content-Disposition', `attachment; filename="agromind-farm-${farm.id}.md"`)
        .send(markdown);
    } catch (error) {
      next(error);
    }
  },
);

formatsRoutes.get(
  '/market-snapshot.jsonl',
  authenticate,
  (_req: Request, res: Response): void => {
    // Real dated snapshot only — crops without a published board price are
    // exported with latestPrice:null, never an invented figure.
    const records = listMarketCrops().map((crop) => ({
      key: crop.key,
      nameEn: crop.nameEn,
      nameBn: crop.nameBn,
      snapshotRetrievedAt: MARKET_SNAPSHOT_RETRIEVED_AT,
      latestPrice: crop.latestPrice,
    }));
    res
      .status(200)
      .setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
      .setHeader('Content-Disposition', 'attachment; filename="agromind-market-snapshot.jsonl"')
      .send(toJsonl(records));
  },
);

formatsRoutes.get(
  '/scheduler-config.yaml',
  authenticate,
  roleGuard('admin'),
  (_req: Request, res: Response): void => {
    res
      .status(200)
      .setHeader('Content-Type', 'application/yaml; charset=utf-8')
      .setHeader('Content-Disposition', 'attachment; filename="agromind-scheduler.yaml"')
      .send(schedulerConfigToYaml(loadSchedulerConfig()));
  },
);

const validateYamlSchema = z.object({ yaml: z.string().min(1).max(20_000) });

formatsRoutes.post(
  '/scheduler-config/validate',
  authenticate,
  roleGuard('admin'),
  validate({ body: validateYamlSchema }),
  (req: Request, res: Response, next: NextFunction): void => {
    try {
      const body = req.body as z.infer<typeof validateYamlSchema>;
      const config = schedulerConfigFromYamlMap(parseYamlSubset(body.yaml));
      res.status(200).json({
        success: true,
        data: { valid: true, applied: false, config },
      });
    } catch (error) {
      next(
        new AppError(
          error instanceof Error ? error.message : 'Invalid scheduler YAML',
          400,
          'INVALID_YAML',
        ),
      );
    }
  },
);
