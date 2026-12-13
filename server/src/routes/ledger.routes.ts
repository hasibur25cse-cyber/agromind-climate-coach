import { Router } from 'express';
import { z } from 'zod';
import { Farm } from '../models/Farm.js';
import {
  LedgerEntry,
  LEDGER_ALL_CATEGORIES,
  LEDGER_EXPENSE_CATEGORIES,
  LEDGER_INCOME_CATEGORIES,
} from '../models/LedgerEntry.js';
import { authenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { AppError } from '../middleware/AppError.js';
import { districtsMatch } from '../services/districtScope.js';

const router = Router();

const ledgerCreateSchema = z
  .object({
    type: z.enum(['expense', 'income']),
    category: z.enum(LEDGER_ALL_CATEGORIES),
    amountTk: z.number().positive().max(100_000_000),
    date: z.string().datetime().optional().or(z.string().date().optional()),
    cropKey: z.string().trim().min(1).max(80).optional(),
    note: z.string().trim().max(500).optional(),
  })
  .superRefine((value, ctx) => {
    const allowed =
      value.type === 'expense' ? LEDGER_EXPENSE_CATEGORIES : LEDGER_INCOME_CATEGORIES;
    if (!(allowed as readonly string[]).includes(value.category)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['category'],
        message: `Category ${value.category} is not valid for ${value.type}`,
      });
    }
  });

async function loadFarm(id: string) {
  const farm = await Farm.findById(id);
  if (!farm) throw new AppError('Farm not found', 404, 'NOT_FOUND');
  return farm;
}

function isOwner(farm: { owner: unknown }, userId: string): boolean {
  return String(farm.owner) === userId;
}

/**
 * Same read-access rule as GET /api/farms/:id (assertFarmReadAccess in
 * farm.routes.ts): owner and admins read any farm; officers read farms in
 * their own district or assigned to them; everyone else is forbidden.
 */
export function assertLedgerReadAccess(
  farm: { owner: unknown; district?: string; assignedOfficer?: unknown },
  user: { id?: string; role: string; district?: string | null },
): void {
  const owner = isOwner(farm, user.id ?? '');
  const isAdmin = user.role === 'admin';
  const isOfficer = user.role === 'officer';

  if (!owner && !isAdmin && !isOfficer) {
    throw new AppError('Access forbidden to this farm', 403, 'FORBIDDEN');
  }
  if (isOfficer && !owner) {
    const farmInOwnDistrict = districtsMatch(farm.district, user.district);
    const farmAssignedToOfficer = String(farm.assignedOfficer ?? '') === user.id;
    if (!farmInOwnDistrict && !farmAssignedToOfficer) {
      throw new AppError(
        'Access forbidden to this farm. Officers may only access farms in their own district or where assigned.',
        403,
        'FORBIDDEN',
      );
    }
  }
}

interface LedgerCropTotals {
  cropKey: string;
  totalExpense: number;
  totalIncome: number;
  net: number;
  entryCount: number;
}

interface LedgerSummary {
  totalExpense: number;
  totalIncome: number;
  net: number;
  expenseByCategory: Record<string, number>;
  incomeByCategory: Record<string, number>;
  /** Per-crop totals for entries tagged with a crop; untagged entries are
   *  only in the overall totals, never guessed into a crop. */
  byCrop: LedgerCropTotals[];
  entryCount: number;
}

/** Totals from the farmer's own entries only — nothing estimated. */
export function summarizeLedger(
  entries: Array<{ type: string; category: string; amountTk: number; cropKey?: string | null }>,
): LedgerSummary {
  const summary: LedgerSummary = {
    totalExpense: 0,
    totalIncome: 0,
    net: 0,
    expenseByCategory: {},
    incomeByCategory: {},
    byCrop: [],
    entryCount: entries.length,
  };
  const cropTotals = new Map<string, LedgerCropTotals>();
  for (const entry of entries) {
    const cropKey = entry.cropKey?.trim();
    let crop: LedgerCropTotals | undefined;
    if (cropKey) {
      crop = cropTotals.get(cropKey) ?? {
        cropKey,
        totalExpense: 0,
        totalIncome: 0,
        net: 0,
        entryCount: 0,
      };
      cropTotals.set(cropKey, crop);
      crop.entryCount += 1;
    }
    if (entry.type === 'expense') {
      summary.totalExpense += entry.amountTk;
      summary.expenseByCategory[entry.category] =
        (summary.expenseByCategory[entry.category] ?? 0) + entry.amountTk;
      if (crop) crop.totalExpense += entry.amountTk;
    } else if (entry.type === 'income') {
      summary.totalIncome += entry.amountTk;
      summary.incomeByCategory[entry.category] =
        (summary.incomeByCategory[entry.category] ?? 0) + entry.amountTk;
      if (crop) crop.totalIncome += entry.amountTk;
    }
  }
  summary.net = summary.totalIncome - summary.totalExpense;
  summary.byCrop = [...cropTotals.values()]
    .map((crop) => ({ ...crop, net: crop.totalIncome - crop.totalExpense }))
    .sort((a, b) => a.cropKey.localeCompare(b.cropKey));
  return summary;
}

// Farm expense–income ledger (খরচ-আয় হিসাব). Officers/admins read per the
// farm read-access rule; only the owning farmer writes entries.
router.get(
  '/:id/ledger',
  authenticate,
  roleGuard('farmer', 'officer', 'admin'),
  validateObjectId('id'),
  async (req, res, next) => {
    try {
      const farm = await loadFarm(req.params.id);
      assertLedgerReadAccess(farm, req.user!);
      const [entries, allForSummary] = await Promise.all([
        LedgerEntry.find({ farm: farm.id })
          .sort({ date: -1, createdAt: -1 })
          .limit(1000)
          .lean(),
        // Summary must cover every entry; computing it from the capped
        // list silently under-reported totals beyond 1000 entries.
        LedgerEntry.find({ farm: farm.id })
          .select('type category amountTk cropKey')
          .lean(),
      ]);
      const data = entries.map((entry) => {
        const { _id, __v, ...rest } = entry as unknown as Record<string, unknown> & {
          type: string;
          category: string;
          amountTk: number;
        };
        return {
          ...rest,
          id: String(_id),
          farm: String(entry.farm),
          createdBy: String(entry.createdBy),
        };
      });
      res.json({ success: true, data: { entries: data, summary: summarizeLedger(allForSummary) } });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/:id/ledger',
  authenticate,
  roleGuard('farmer'),
  validateObjectId('id'),
  validate({ body: ledgerCreateSchema }),
  async (req, res, next) => {
    try {
      const farm = await loadFarm(req.params.id);
      if (!isOwner(farm, req.user!.id)) {
        throw new AppError('Only the farm owner can add ledger entries', 403, 'FORBIDDEN');
      }
      const entry = await LedgerEntry.create({
        farm: farm.id,
        cropKey: req.body.cropKey,
        type: req.body.type,
        category: req.body.category,
        amountTk: req.body.amountTk,
        date: req.body.date ? new Date(req.body.date) : new Date(),
        note: req.body.note,
        createdBy: req.user!.id,
      });
      res.status(201).json({ success: true, data: entry.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

router.delete(
  '/:id/ledger/:entryId',
  authenticate,
  roleGuard('farmer'),
  validateObjectId('id'),
  validateObjectId('entryId'),
  async (req, res, next) => {
    try {
      const farm = await loadFarm(req.params.id);
      if (!isOwner(farm, req.user!.id)) {
        throw new AppError('Only the farm owner can delete ledger entries', 403, 'FORBIDDEN');
      }
      const deleted = await LedgerEntry.findOneAndDelete({
        _id: req.params.entryId,
        farm: farm.id,
        createdBy: req.user!.id,
      });
      if (!deleted) throw new AppError('Ledger entry not found', 404, 'NOT_FOUND');
      res.json({ success: true, message: 'Ledger entry deleted' });
    } catch (error) {
      next(error);
    }
  },
);

export const ledgerRoutes = router;
