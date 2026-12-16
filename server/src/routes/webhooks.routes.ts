import { Router, Request, Response, NextFunction } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import {
  Webhook,
  WebhookDelivery,
  WEBHOOK_EVENT_TYPES,
  type WebhookEventType,
} from '../models/Webhook.js';
import { authenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { webhookTestRateLimiter } from '../middleware/rateLimiter.js';
import { AppError } from '../middleware/AppError.js';
import { districtsMatch, resolveDistrict } from '../services/districtScope.js';
import {
  deliverToWebhook,
  isSafeWebhookUrl,
  isWebhooksEnabled,
} from '../services/webhooks.js';

/**
 * Outbound webhook management (Round 3, track C). Officers (approved)
 * and admins only — farmers cannot register receivers.
 *
 *   POST   /api/webhooks                 register (secret returned once)
 *   GET    /api/webhooks                 own webhooks (admin: all)
 *   DELETE /api/webhooks/:id             delete own (admin: any)
 *   POST   /api/webhooks/:id/test        send a signed webhook.test now
 *   GET    /api/webhooks/:id/deliveries  delivery log (latest 50)
 *
 * Event dispatch itself is env-gated (WEBHOOKS_ENABLED, default off);
 * the explicit test delivery always runs because it is a direct action
 * by the owner, and it is logged like any other delivery.
 */

const createWebhookSchema = z.object({
  url: z
    .string()
    .trim()
    .max(2048)
    .refine(isSafeWebhookUrl, {
      message:
        'Webhook URL must be HTTPS (plain HTTP is allowed only for localhost test receivers) and must not point at a private address',
    }),
  events: z
    .array(z.enum([...WEBHOOK_EVENT_TYPES] as [WebhookEventType, ...WebhookEventType[]]))
    .min(1)
    .max(WEBHOOK_EVENT_TYPES.length),
  district: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(300).optional(),
  // Optional caller-chosen signing secret; otherwise one is generated.
  secret: z.string().min(16).max(256).optional(),
});

type CreateWebhookBody = z.infer<typeof createWebhookSchema>;

const router = Router();
router.use(authenticate, roleGuard('officer', 'admin'));

async function findOwnedWebhook(req: Request) {
  const webhook = await Webhook.findById(req.params.id).select('+secret');
  if (!webhook) throw new AppError('Webhook not found', 404, 'NOT_FOUND');
  if (req.user!.role !== 'admin' && String(webhook.owner) !== req.user!.id) {
    throw new AppError('Webhook not found', 404, 'NOT_FOUND');
  }
  return webhook;
}

router.post(
  '/',
  validate({ body: createWebhookSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as CreateWebhookBody;
      // Officers may only subscribe to their own district's events;
      // omitting district means their own district, not the whole
      // country. Admins may subscribe to any district (or all).
      let district = body.district
        ? (resolveDistrict(body.district)?.canonical ?? body.district)
        : undefined;
      if (req.user!.role === 'officer') {
        if (district && !districtsMatch(district, req.user!.district)) {
          throw new AppError(
            'Officers may only register webhooks for their own district',
            403,
            'FORBIDDEN',
          );
        }
        district = district ?? resolveDistrict(req.user!.district)?.canonical ?? req.user!.district;
      }
      const secret = body.secret ?? randomBytes(32).toString('hex');
      const webhook = await Webhook.create({
        owner: req.user!.id,
        url: body.url,
        secret,
        events: [...new Set(body.events)],
        district,
        description: body.description,
        active: true,
      });
      res.status(201).json({
        success: true,
        data: {
          ...webhook.toJSON(),
          // Returned exactly once; it is never readable again.
          secret,
          dispatchEnabled: isWebhooksEnabled(),
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get('/', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const filter = req.user!.role === 'admin' ? {} : { owner: req.user!.id };
    const webhooks = await Webhook.find(filter).sort({ createdAt: -1 }).limit(100);
    res.status(200).json({
      success: true,
      data: {
        dispatchEnabled: isWebhooksEnabled(),
        webhooks: webhooks.map((webhook) => webhook.toJSON()),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.delete(
  '/:id',
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const webhook = await findOwnedWebhook(req);
      await Webhook.deleteOne({ _id: webhook._id });
      await WebhookDelivery.deleteMany({ webhook: webhook._id });
      res.status(200).json({ success: true, data: { deleted: true, id: String(webhook._id) } });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/:id/test',
  webhookTestRateLimiter,
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const webhook = await findOwnedWebhook(req);
      const result = await deliverToWebhook(webhook, 'webhook.test', {
        message: 'AgroMind webhook test delivery',
        district: webhook.district ?? null,
        dispatchEnabled: isWebhooksEnabled(),
      });
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/:id/deliveries',
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const webhook = await findOwnedWebhook(req);
      const deliveries = await WebhookDelivery.find({ webhook: webhook._id })
        .sort({ createdAt: -1 })
        .limit(50);
      res.status(200).json({
        success: true,
        data: deliveries.map((delivery) => delivery.toJSON()),
      });
    } catch (error) {
      next(error);
    }
  },
);

export const webhooksRoutes = router;
