import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Farm } from '../models/Farm.js';
import { OfficerNote } from '../models/OfficerNote.js';
import { FarmerNote } from '../models/FarmerNote.js';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';
import { authenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../middleware/AppError.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { districtsMatch } from '../services/districtScope.js';

const router = Router();

const officerNoteSchema = z.object({
  body: z.string().trim().min(1, 'Note body is required').max(2000),
});

const farmerNoteCreateSchema = z.object({
  body: z.string().trim().min(1, 'Note body is required').max(2000),
});

const farmerNoteUpdateSchema = z.object({
  body: z.string().trim().min(1, 'Note body is required').max(2000),
});

async function loadFarm(farmId: string) {
  const farm = await Farm.findById(farmId);
  if (!farm) {
    throw new AppError('Farm not found', 404, 'NOT_FOUND');
  }
  return farm;
}

function isOwner(farm: { owner: unknown }, userId: string): boolean {
  return String(farm.owner) === userId;
}

function hasOfficerAccess(
  farm: { assignedOfficer?: unknown; district?: string | null },
  user: { role: string; district?: string | null },
  userId: string,
): boolean {
  if (user.role !== 'officer') return false;
  if (farm.assignedOfficer && String(farm.assignedOfficer) === userId) return true;
  return districtsMatch(farm.district, user.district);
}

async function serializeOfficerNotes(notes: Array<Record<string, any>>) {
  const authorIds = [...new Set(notes.map((note) => String(note.author)))];
  const authors = await User.find({ _id: { $in: authorIds } })
    .select('name district')
    .lean();
  const authorMap = new Map(authors.map((author) => [String(author._id), author]));

  return notes.map((note) => {
    const author = authorMap.get(String(note.author));
    return {
      id: String(note._id),
      farm: String(note.farm),
      author: String(note.author),
      authorName: author?.name ?? 'Agriculture Officer',
      authorDistrict: author?.district ?? null,
      body: note.body,
      createdAt: note.createdAt,
    };
  });
}

// GET /api/farms/:id/officer-notes
router.get(
  '/:id/officer-notes',
  authenticate,
  roleGuard('farmer', 'officer', 'admin'),
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await loadFarm(req.params.id);
      const user = req.user!;
      const userId = String(user._id);
      const allowed =
        user.role === 'admin' || isOwner(farm, userId) || hasOfficerAccess(farm, user, userId);

      if (!allowed) {
        throw new AppError('Forbidden: you cannot read notes for this farm', 403, 'FORBIDDEN');
      }

      const notes = await OfficerNote.find({ farm: farm.id })
        .sort({ createdAt: -1 })
        .limit(500)
        .lean();
      notes.reverse();
      res.status(200).json({ success: true, data: await serializeOfficerNotes(notes) });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/farms/:id/officer-notes
router.post(
  '/:id/officer-notes',
  authenticate,
  roleGuard('officer'),
  validateObjectId('id'),
  validate({ body: officerNoteSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await loadFarm(req.params.id);
      const user = req.user!;
      const userId = String(user._id);

      if (!hasOfficerAccess(farm, user, userId)) {
        throw new AppError(
          'Forbidden: only an assigned officer or an officer for this district can write notes',
          403,
          'FORBIDDEN',
        );
      }

      const note = await OfficerNote.create({
        farm: farm.id,
        author: userId,
        body: req.body.body,
      });

      await AuditLog.create({
        actor: userId,
        action: 'officer_note_create',
        entity: 'farm',
        entityId: farm.id,
        meta: {
          noteId: note._id.toString(),
          authorDistrict: user.district ?? null,
          bodyLength: req.body.body.length,
        },
      });

      const [serialized] = await serializeOfficerNotes([note.toObject()]);
      res.status(201).json({ success: true, data: serialized });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/farms/:id/notes
router.get(
  '/:id/notes',
  authenticate,
  roleGuard('farmer'),
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await loadFarm(req.params.id);
      if (!isOwner(farm, req.user!.id)) {
        throw new AppError('Forbidden: only the farm owner can read these notes', 403, 'FORBIDDEN');
      }

      const notes = await FarmerNote.find({ farm: farm.id, author: req.user!.id })
        .sort({ createdAt: -1 })
        .limit(500)
        .lean();

      res.status(200).json({
        success: true,
        data: notes.map((note) => ({
          id: String(note._id),
          farm: String(note.farm),
          author: String(note.author),
          body: note.body,
          createdAt: note.createdAt,
          updatedAt: note.updatedAt,
        })),
      });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/farms/:id/notes
router.post(
  '/:id/notes',
  authenticate,
  roleGuard('farmer'),
  validateObjectId('id'),
  validate({ body: farmerNoteCreateSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await loadFarm(req.params.id);
      if (!isOwner(farm, req.user!.id)) {
        throw new AppError('Forbidden: only the farm owner can write notes', 403, 'FORBIDDEN');
      }

      const note = await FarmerNote.create({
        farm: farm.id,
        author: req.user!.id,
        body: req.body.body,
      });

      res.status(201).json({ success: true, data: note.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

// PATCH /api/farms/:id/notes/:noteId
router.patch(
  '/:id/notes/:noteId',
  authenticate,
  roleGuard('farmer'),
  validateObjectId('id'),
  validateObjectId('noteId'),
  validate({ body: farmerNoteUpdateSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await loadFarm(req.params.id);
      if (!isOwner(farm, req.user!.id)) {
        throw new AppError('Forbidden: only the farm owner can update notes', 403, 'FORBIDDEN');
      }

      const note = await FarmerNote.findOne({
        _id: req.params.noteId,
        farm: farm.id,
        author: req.user!.id,
      });
      if (!note) {
        throw new AppError('Note not found', 404, 'NOT_FOUND');
      }

      note.body = req.body.body;
      await note.save();

      res.status(200).json({ success: true, data: note.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /api/farms/:id/notes/:noteId
router.delete(
  '/:id/notes/:noteId',
  authenticate,
  roleGuard('farmer'),
  validateObjectId('id'),
  validateObjectId('noteId'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await loadFarm(req.params.id);
      if (!isOwner(farm, req.user!.id)) {
        throw new AppError('Forbidden: only the farm owner can delete notes', 403, 'FORBIDDEN');
      }

      const note = await FarmerNote.findOneAndDelete({
        _id: req.params.noteId,
        farm: farm.id,
        author: req.user!.id,
      });
      if (!note) {
        throw new AppError('Note not found', 404, 'NOT_FOUND');
      }

      res.status(200).json({ success: true, message: 'Note deleted' });
    } catch (error) {
      next(error);
    }
  },
);

export const noteRoutes = router;
