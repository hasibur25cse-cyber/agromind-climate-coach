import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import type { IOfficerContact } from '@agromind/shared';
import { OfficerMessage } from '../models/OfficerMessage.js';
import { User } from '../models/User.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { AppError } from '../middleware/AppError.js';
import { getAccessibleFarm } from '../services/farmAccess.js';
import { districtMatchClauses, districtsMatch } from '../services/districtScope.js';
import { notifyOfficerMessage } from '../services/push.js';
import { isDbConnected } from '../config/db.js';
import { logger } from '../config/logger.js';

const router = Router();

const messageBodySchema = z.object({
  body: z.string().trim().min(1, 'Message is required').max(2000),
});

interface OfficerCandidate {
  id: string;
  name: string;
  phone?: string;
  district?: string;
}

/** Approved officers serving a district (name-normalised match), best first. */
async function districtOfficers(district: string): Promise<OfficerCandidate[]> {
  // Scope in the query itself: the old code fetched the first 50 approved
  // officers overall and filtered afterwards, so a district officer beyond
  // that page was never found and farmer messages got officer=null (#22).
  const clauses = districtMatchClauses(district);
  const officers = await User.find({
    role: 'officer',
    officerApproved: true,
    ...(clauses.length ? { $or: clauses } : {}),
  })
    .select('name phone district')
    .limit(50);
  return officers
    .filter((officer) => districtsMatch(officer.district, district))
    .map((officer) => ({
      id: officer.id as string,
      name: officer.name,
      phone: officer.phone,
      district: officer.district,
    }));
}

// GET /api/farms/messages/unread-count — unread officer-message count for
// the nav badge. Defined BEFORE the /:farmId routes so "messages" is not
// captured as a farm id. Farmers count unread officer replies addressed
// to them; officers count unread farmer messages addressed to them.
// Admins are not thread participants, so their count is 0.
router.get(
  '/messages/unread-count',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id, role } = req.user!;
      let unreadCount = 0;
      if (role === 'farmer') {
        unreadCount = await OfficerMessage.countDocuments({
          farmer: id,
          senderRole: 'officer',
          readAt: null,
        });
      } else if (role === 'officer') {
        unreadCount = await OfficerMessage.countDocuments({
          officer: id,
          senderRole: 'farmer',
          readAt: null,
        });
      }
      res.status(200).json({ success: true, data: { unreadCount } });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/farms/:farmId/officer-contact — the agriculture officer(s) a
// farmer can call or message about this farm: the assigned officer first,
// then other approved officers of the farm's district.
router.get(
  '/:farmId/officer-contact',
  authenticate,
  validateObjectId('farmId'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.farmId);
      const contacts: IOfficerContact[] = [];

      if (farm.assignedOfficer) {
        const assigned = await User.findById(farm.assignedOfficer).select(
          'name phone district officerApproved',
        );
        if (assigned && assigned.role === 'officer' && assigned.officerApproved) {
          contacts.push({
            id: assigned.id as string,
            name: assigned.name,
            phone: assigned.phone,
            district: assigned.district,
            assigned: true,
          });
        }
      }

      for (const officer of await districtOfficers(farm.district)) {
        if (contacts.some((contact) => contact.id === officer.id)) continue;
        contacts.push({ ...officer, assigned: false });
        if (contacts.length >= 5) break;
      }

      res.status(200).json({ success: true, data: contacts });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/farms/:farmId/messages — the farmer ↔ officer thread for a farm.
// Opening the thread marks the other side's messages read (readAt) for
// the caller: a farmer opening it reads officer replies; an officer
// opening it reads farmer messages addressed to them (or unassigned).
// Admin oversight reads mark nothing.
router.get(
  '/:farmId/messages',
  authenticate,
  validateObjectId('farmId'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.farmId);
      const { id, role } = req.user!;
      if (isDbConnected() && (role === 'farmer' || role === 'officer')) {
        const filter =
          role === 'farmer'
            ? { farm: farm._id, senderRole: 'officer', farmer: id, readAt: null }
            : {
                farm: farm._id,
                senderRole: 'farmer',
                readAt: null,
                $or: [{ officer: id }, { officer: null }],
              };
        try {
          await OfficerMessage.updateMany(filter, { $set: { readAt: new Date() } });
        } catch (error) {
          // Read-marking must never break opening the thread.
          logger.warn({ err: error }, 'Message readAt update failed');
        }
      }
      // Latest 200 in chronological order (ascending+cap hid new replies).
      const messages = await OfficerMessage.find({ farm: farm._id })
        .sort({ createdAt: -1 })
        .limit(200);
      messages.reverse();
      res.status(200).json({ success: true, data: messages.map((message) => message.toJSON()) });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/farms/:farmId/messages — send a message in the farm's thread.
// Farmers write to their officer; approved officers of the district reply.
router.post(
  '/:farmId/messages',
  authenticate,
  validateObjectId('farmId'),
  validate({ body: messageBodySchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.farmId);
      const role = req.user!.role;
      if (role !== 'farmer' && role !== 'officer') {
        throw new AppError('Only farmers and officers can send messages', 403, 'FORBIDDEN');
      }

      let officerId: string | null = null;
      if (role === 'officer') {
        officerId = req.user!.id;
      } else if (farm.assignedOfficer) {
        // A stale assignment (officer revoked/deleted) must not swallow
        // the message: fall back to a district officer.
        const assigned = await User.findById(farm.assignedOfficer).select('role officerApproved');
        if (assigned && assigned.role === 'officer' && assigned.officerApproved) {
          officerId = farm.assignedOfficer.toString();
        } else {
          const [first] = await districtOfficers(farm.district);
          officerId = first?.id ?? null;
        }
      } else {
        const [first] = await districtOfficers(farm.district);
        officerId = first?.id ?? null;
      }

      const message = await OfficerMessage.create({
        farm: farm._id,
        farmer: farm.owner,
        officer: officerId,
        senderRole: role,
        body: (req.body as z.infer<typeof messageBodySchema>).body,
      });

      // Push-notify the farmer about the officer's reply. Fire-and-forget:
      // delivery (or push being unconfigured) must never fail the message.
      if (role === 'officer') {
        void notifyOfficerMessage({
          farmerId: farm.owner.toString(),
          farmId: farm._id.toString(),
          officerName: req.user!.name,
          preview: message.body,
        }).catch(() => undefined);
      }

      res.status(201).json({ success: true, data: message.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

export const farmMessageRoutes = router;
