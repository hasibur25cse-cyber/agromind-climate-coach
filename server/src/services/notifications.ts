import { Types } from 'mongoose';
import {
  Notification,
  type INotificationDocument,
  type NotificationAudience,
  type NotificationType,
} from '../models/Notification.js';
import { resolveDistrict } from './districtScope.js';
import { logger } from '../config/logger.js';

/**
 * In-app notifications (navbar bell).
 *
 * Visibility is enforced here, server-side, for every read and every
 * mark-read: a user sees their own 'user' rows, every 'all' row, and
 * 'district' rows for their own canonical district — nothing else.
 * District values are canonicalised on write and on read (resolveDistrict)
 * so legacy spellings (Bogra/Barisal/…) still line up.
 */

export interface NotificationUser {
  id: string;
  district?: string | null;
}

export interface CreateNotificationInput {
  audience: NotificationAudience;
  userId?: string;
  district?: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
  /** Users who should already see it as read (e.g. the posting officer). */
  readBy?: string[];
  /** Idempotency key: a second create with the same key is a no-op. */
  dedupeKey?: string;
}

export interface NotificationItem {
  id: string;
  audience: NotificationAudience;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
  district?: string;
  read: boolean;
  createdAt: string;
}

const MAX_LIST = 50;

/** Mongo filter for everything visible to this user. */
export function visibilityFilter(user: NotificationUser): Record<string, unknown> {
  const clauses: Record<string, unknown>[] = [
    { audience: 'all' },
    { audience: 'user', userId: new Types.ObjectId(user.id) },
  ];
  const district = resolveDistrict(user.district)?.canonical;
  if (district) {
    clauses.push({ audience: 'district', district });
  }
  return { $or: clauses };
}

/**
 * Persist a notification. Best-effort by contract: never throws into the
 * caller (message post, advice post, scheduler tick, announcement route
 * checks the null return), failures are logged.
 */
export async function createNotification(
  input: CreateNotificationInput,
): Promise<INotificationDocument | null> {
  try {
    const district =
      input.audience === 'district'
        ? resolveDistrict(input.district)?.canonical
        : undefined;
    if (input.audience === 'district' && !district) {
      logger.warn('Notification skipped: district audience without a district');
      return null;
    }
    if (input.audience === 'user' && !input.userId) {
      logger.warn('Notification skipped: user audience without a userId');
      return null;
    }
    if (input.dedupeKey) {
      const existing = await Notification.findOne({ dedupeKey: input.dedupeKey });
      if (existing) return existing;
    }
    return await Notification.create({
      dedupeKey: input.dedupeKey,
      audience: input.audience,
      userId: input.audience === 'user' ? input.userId : undefined,
      district,
      type: input.type,
      title: input.title.slice(0, 160),
      body: input.body.slice(0, 1000),
      link: input.link,
      readBy: input.readBy ?? [],
    });
  } catch (error) {
    logger.warn({ err: error, type: input.type }, 'Notification persist failed');
    return null;
  }
}

function toItem(doc: INotificationDocument, userId: string): NotificationItem {
  return {
    id: String(doc._id),
    audience: doc.audience,
    type: doc.type,
    title: doc.title,
    body: doc.body,
    link: doc.link,
    district: doc.district,
    read: (doc.readBy ?? []).some((id) => String(id) === userId),
    createdAt: doc.createdAt.toISOString(),
  };
}

export async function listForUser(
  user: NotificationUser,
): Promise<{ items: NotificationItem[]; unreadCount: number }> {
  const filter = visibilityFilter(user);
  const [docs, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(MAX_LIST),
    Notification.countDocuments({
      ...filter,
      readBy: { $ne: new Types.ObjectId(user.id) },
    }),
  ]);
  return { items: docs.map((doc) => toItem(doc, user.id)), unreadCount };
}

/**
 * Mark one notification read. Returns false when the id is malformed or
 * the notification is not visible to this user (another user's row or
 * another district's row) — the route turns that into a 404 so existence
 * of other people's notifications is never confirmed.
 */
export async function markRead(id: string, user: NotificationUser): Promise<boolean> {
  if (!Types.ObjectId.isValid(id)) return false;
  const updated = await Notification.findOneAndUpdate(
    { _id: new Types.ObjectId(id), ...visibilityFilter(user) },
    { $addToSet: { readBy: new Types.ObjectId(user.id) } },
    { new: true },
  );
  return Boolean(updated);
}

export async function markAllRead(user: NotificationUser): Promise<number> {
  const result = await Notification.updateMany(
    { ...visibilityFilter(user), readBy: { $ne: new Types.ObjectId(user.id) } },
    { $addToSet: { readBy: new Types.ObjectId(user.id) } },
  );
  return result.modifiedCount ?? 0;
}
