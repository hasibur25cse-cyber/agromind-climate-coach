import * as webpush from 'web-push';
import { PushSubscription } from '../models/PushSubscription.js';
import { User } from '../models/User.js';
import { districtMatchClauses } from './districtScope.js';
import { createNotification } from './notifications.js';
import { isSafeWebhookUrl } from './webhooks.js';
import { logger } from '../config/logger.js';

/**
 * Web Push delivery.
 *
 * Configuration is optional by design: until VAPID_PUBLIC_KEY /
 * VAPID_PRIVATE_KEY are set on the server (Render environment), push is
 * simply "not configured" — subscriptions can still be stored, sends are
 * no-ops, and the client shows an honest not-yet-available state. Nothing
 * here ever throws into a request handler; notification delivery must not
 * break the message/post that triggered it.
 *
 * Env is read at call time (same pattern as SUPER_ADMIN_EMAIL) so tests and
 * a fresh deploy pick values up without code changes.
 */

export interface PushPayload {
  title: string;
  body: string;
  /** In-app deep link opened when the notification is tapped. */
  url: string;
  /** Collapse key: a newer notification with the same tag replaces the old. */
  tag?: string;
}

export interface PushSendResult {
  configured: boolean;
  subscriptions: number;
  sent: number;
  pruned: number;
}

const MAX_ADVICE_RECIPIENTS = 500;

function vapidConfig(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:admin@agromind.local';
  return { publicKey, privateKey, subject };
}

export function isPushConfigured(): boolean {
  return vapidConfig() !== null;
}

export function getVapidPublicKey(): string | null {
  return vapidConfig()?.publicKey ?? null;
}

function truncatePreview(text: string, max = 120): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

async function sendToSubscriptions(
  subscriptions: Array<{ _id: unknown; endpoint: string; keys: { p256dh: string; auth: string } }>,
  payload: PushPayload,
): Promise<PushSendResult> {
  const config = vapidConfig();
  if (!config) {
    return { configured: false, subscriptions: subscriptions.length, sent: 0, pruned: 0 };
  }

  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  const body = JSON.stringify(payload);
  let sent = 0;
  let pruned = 0;

  await Promise.all(
    subscriptions.map(async (subscription) => {
      // Defence in depth for rows stored before the subscribe-route
      // SSRF guard: never POST to a loopback/private endpoint.
      if (!isSafeWebhookUrl(subscription.endpoint)) {
        logger.warn('Skipping push subscription with unsafe endpoint');
        return;
      }
      try {
        await webpush.sendNotification(
          { endpoint: subscription.endpoint, keys: subscription.keys },
          body,
        );
        sent += 1;
      } catch (error) {
        const statusCode = (error as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          // The browser/device unsubscribed or the subscription expired —
          // it will never work again, so remove it.
          pruned += 1;
          await PushSubscription.deleteOne({ _id: subscription._id }).catch(() => undefined);
        } else {
          logger.warn({ err: error, statusCode }, 'Web push delivery failed');
        }
      }
    }),
  );

  return { configured: true, subscriptions: subscriptions.length, sent, pruned };
}

/** Send a push to every device a user subscribed from. Never throws. */
export async function sendPushToUser(
  userId: string,
  payload: PushPayload,
): Promise<PushSendResult> {
  try {
    const subscriptions = await PushSubscription.find({ user: userId });
    return await sendToSubscriptions(subscriptions, payload);
  } catch (error) {
    logger.warn({ err: error, userId }, 'Web push lookup failed');
    return { configured: isPushConfigured(), subscriptions: 0, sent: 0, pruned: 0 };
  }
}

/** Send a push to many users at once. Never throws. */
export async function sendPushToUsers(
  userIds: string[],
  payload: PushPayload,
): Promise<PushSendResult> {
  try {
    if (userIds.length === 0) {
      return { configured: isPushConfigured(), subscriptions: 0, sent: 0, pruned: 0 };
    }
    const subscriptions = await PushSubscription.find({ user: { $in: userIds } });
    return await sendToSubscriptions(subscriptions, payload);
  } catch (error) {
    logger.warn({ err: error }, 'Web push bulk lookup failed');
    return { configured: isPushConfigured(), subscriptions: 0, sent: 0, pruned: 0 };
  }
}

/**
 * An agriculture officer replied in a farm's message thread — notify the
 * farmer who owns the farm. Only a short preview the farmer can already see
 * in-app is included.
 */
export async function notifyOfficerMessage(input: {
  farmerId: string;
  farmId: string;
  officerName?: string;
  preview: string;
}): Promise<PushSendResult> {
  const title = input.officerName
    ? `কৃষি অফিসার ${input.officerName} উত্তর দিয়েছেন`
    : 'কৃষি অফিসার উত্তর দিয়েছেন';
  const body = truncatePreview(input.preview);
  const url = `/app/farms/${input.farmId}`;
  // Persist to the in-app bell too (best-effort, never throws, not
  // awaited so a slow DB can never delay the message route) so the
  // farmer sees it even without Web Push configured.
  void createNotification({
    audience: 'user',
    userId: input.farmerId,
    type: 'officer_reply',
    title,
    body,
    link: url,
  });
  return sendPushToUser(input.farmerId, {
    title,
    body,
    url,
    tag: `officer-message-${input.farmId}`,
  });
}

/**
 * An approved officer posted in the community officer-advice section —
 * notify farmers of that officer's district (the advice is for them).
 * Capped so one post can never become an unbounded blast.
 */
export async function notifyOfficerAdvice(input: {
  district?: string;
  authorId: string;
  officerName?: string;
  preview: string;
}): Promise<PushSendResult> {
  const clauses = districtMatchClauses(input.district);
  if (clauses.length === 0) {
    return { configured: isPushConfigured(), subscriptions: 0, sent: 0, pruned: 0 };
  }
  try {
    const farmers = await User.find({ role: 'farmer', $or: clauses })
      .select('_id')
      .limit(MAX_ADVICE_RECIPIENTS);
    const recipientIds = farmers
      .map((farmer) => String(farmer._id))
      .filter((id) => id !== input.authorId);
    const title = input.officerName
      ? `অফিসারের পরামর্শ — ${input.officerName}`
      : 'অফিসারের নতুন পরামর্শ';
    const body =
      truncatePreview(input.preview) || 'কমিউনিটিতে অফিসারের নতুন পরামর্শ দেখুন';
    // One district-audience bell row (author already read it); matches
    // the push recipient rule above (farmers of the officer's district).
    // Not awaited: persistence must never delay the advice post.
    void createNotification({
      audience: 'district',
      district: input.district,
      type: 'officer_advice',
      title,
      body,
      link: '/app/community',
      readBy: [input.authorId],
    });
    return await sendPushToUsers(recipientIds, {
      title,
      body,
      url: '/app/community',
      tag: 'officer-advice',
    });
  } catch (error) {
    logger.warn({ err: error }, 'Officer advice push lookup failed');
    return { configured: isPushConfigured(), subscriptions: 0, sent: 0, pruned: 0 };
  }
}
