import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { PushSubscription } from '../models/PushSubscription.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { getVapidPublicKey, isPushConfigured, sendPushToUser } from '../services/push.js';
import { isSafeWebhookUrl } from '../services/webhooks.js';

const router = Router();

const subscribeSchema = z.object({
  // Push endpoints are always public HTTPS in real browsers (FCM /
  // Mozilla / Apple push services). HTTPS alone is not enough: an
  // authenticated user could register https://169.254.169.254/… or a
  // loopback/private address and POST /api/push/test would make the
  // server POST to it — the same SSRF the webhook guard rejects.
  endpoint: z
    .string()
    .trim()
    .url()
    .max(2048)
    .refine((value) => isSafeWebhookUrl(value), 'Push endpoint must be a public HTTPS URL'),
  keys: z.object({
    p256dh: z.string().trim().min(1).max(512),
    auth: z.string().trim().min(1).max(512),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().trim().url().max(2048),
});

// GET /api/push/public-key — the VAPID public key the browser needs to
// subscribe, or { configured: false } until the server keys are set. The
// client uses this to show an honest "not available yet" state instead of
// a toggle that cannot work.
router.get(
  '/public-key',
  authenticate,
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const publicKey = getVapidPublicKey();
      res.status(200).json({
        success: true,
        data: publicKey ? { configured: true, publicKey } : { configured: false },
      });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/push/subscribe — store (or refresh) this device's subscription
// for the logged-in user. Upsert by endpoint: the same browser subscribing
// again, or a different user logging in on the same device, updates the row.
router.post(
  '/subscribe',
  authenticate,
  validate({ body: subscribeSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = req.body as z.infer<typeof subscribeSchema>;
      await PushSubscription.findOneAndUpdate(
        { endpoint: input.endpoint },
        { user: req.user!.id, endpoint: input.endpoint, keys: input.keys },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
      // Cap devices per account so subscriptions cannot accumulate
      // without bound (each one is an outbound POST per notification).
      const mine = await PushSubscription.find({ user: req.user!.id })
        .sort({ createdAt: -1 })
        .select('_id')
        .lean();
      if (mine.length > 10) {
        await PushSubscription.deleteMany({
          _id: { $in: mine.slice(10).map((row) => row._id) },
        });
      }
      res.status(200).json({ success: true, data: { subscribed: true } });
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /api/push/subscribe — remove this device's subscription (only the
// owner's own row; another user's subscription is never touched).
router.delete(
  '/subscribe',
  authenticate,
  validate({ body: unsubscribeSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = req.body as z.infer<typeof unsubscribeSchema>;
      const result = await PushSubscription.deleteOne({
        endpoint: input.endpoint,
        user: req.user!.id,
      });
      res.status(200).json({
        success: true,
        data: { unsubscribed: (result.deletedCount ?? 0) > 0 },
      });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/push/test — send a test notification to the caller's own
// devices, so a user (or the admin) can confirm push works end to end.
// Honest result: configured:false until VAPID keys are set on the server,
// sent:0 when this account has no subscribed device yet.
router.post(
  '/test',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!isPushConfigured()) {
        res.status(200).json({
          success: true,
          data: { configured: false, subscriptions: 0, sent: 0 },
        });
        return;
      }
      const result = await sendPushToUser(req.user!.id, {
        title: 'AgroMind পরীক্ষামূলক বিজ্ঞপ্তি',
        body: 'পুশ নোটিফিকেশন ঠিকমতো কাজ করছে।',
        url: '/app/settings',
        tag: 'push-test',
      });
      res.status(200).json({
        success: true,
        data: {
          configured: true,
          subscriptions: result.subscriptions,
          sent: result.sent,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

export const pushRoutes = router;
