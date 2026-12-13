import mongoose, { Document, Schema, Types } from 'mongoose';

/**
 * Outbound webhook registration + delivery log (Round 3, track C).
 *
 * A webhook is owned by the officer/admin who registered it. The signing
 * secret is `select: false` so list/read endpoints can never leak it; it
 * is returned exactly once, in the create response, and the dispatcher
 * explicitly selects it when signing a delivery.
 *
 * Dispatch is env-gated (WEBHOOKS_ENABLED) — registrations can exist
 * while dispatch is off, and nothing is sent until it is switched on
 * (except an explicit test delivery by the owner, which is logged).
 */

export const WEBHOOK_EVENT_TYPES = [
  'officer_advice.created',
  'risk.alert',
  'webhook.test',
  'marketplace.request.created',
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

export interface IWebhookDocument extends Document {
  _id: Types.ObjectId;
  owner: Types.ObjectId;
  url: string;
  secret: string;
  events: WebhookEventType[];
  /** Optional district scope: only events for this district are sent. */
  district?: string;
  description?: string;
  active: boolean;
  lastDeliveryAt?: Date | null;
  lastStatus?: 'success' | 'failed' | null;
  createdAt: Date;
  updatedAt: Date;
}

const webhookSchema = new Schema<IWebhookDocument>(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    url: { type: String, required: true, trim: true, maxlength: 2048 },
    secret: { type: String, required: true, select: false, maxlength: 256 },
    events: {
      type: [String],
      enum: [...WEBHOOK_EVENT_TYPES],
      required: true,
      validate: {
        validator: (value: string[]) => value.length > 0,
        message: 'At least one event type is required',
      },
    },
    district: { type: String, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 300 },
    active: { type: Boolean, default: true, index: true },
    lastDeliveryAt: { type: Date, default: null },
    lastStatus: { type: String, enum: ['success', 'failed'], default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: any) {
        ret.id = ret._id?.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.secret;
        if (ret.owner) ret.owner = ret.owner.toString();
        return ret;
      },
    },
  },
);

export const Webhook = mongoose.model<IWebhookDocument>('Webhook', webhookSchema);

export interface IWebhookDeliveryDocument extends Document {
  _id: Types.ObjectId;
  webhook: Types.ObjectId;
  eventType: WebhookEventType;
  deliveryId: string;
  status: 'success' | 'failed';
  attempts: number;
  statusCode?: number | null;
  error?: string | null;
  /** The exact JSON payload that was signed and sent (no secrets in it). */
  payload: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const webhookDeliverySchema = new Schema<IWebhookDeliveryDocument>(
  {
    webhook: {
      type: Schema.Types.ObjectId,
      ref: 'Webhook',
      required: true,
      index: true,
    },
    eventType: { type: String, enum: [...WEBHOOK_EVENT_TYPES], required: true },
    deliveryId: { type: String, required: true, index: true },
    status: { type: String, enum: ['success', 'failed'], required: true },
    attempts: { type: Number, required: true, min: 1 },
    statusCode: { type: Number, default: null },
    error: { type: String, default: null, maxlength: 500 },
    payload: { type: Schema.Types.Mixed, required: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: any) {
        ret.id = ret._id?.toString();
        delete ret._id;
        delete ret.__v;
        if (ret.webhook) ret.webhook = ret.webhook.toString();
        return ret;
      },
    },
  },
);

webhookDeliverySchema.index({ webhook: 1, createdAt: -1 });

export const WebhookDelivery = mongoose.model<IWebhookDeliveryDocument>(
  'WebhookDelivery',
  webhookDeliverySchema,
);
