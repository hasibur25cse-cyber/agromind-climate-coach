import mongoose, { Document, Schema, Types } from 'mongoose';

/**
 * One Web Push subscription = one browser/device that opted in to push
 * notifications. The push-service endpoint URL is globally unique, so it is
 * the natural key: re-subscribing from the same browser upserts this row
 * (and re-points it at whoever is logged in on that device now).
 */
export interface IPushSubscriptionDocument extends Document {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

const pushSubscriptionSchema = new Schema<IPushSubscriptionDocument>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true,
    },
    endpoint: {
      type: String,
      required: [true, 'Push endpoint is required'],
      unique: true,
      maxlength: [2048, 'Push endpoint is too long'],
    },
    keys: {
      p256dh: {
        type: String,
        required: [true, 'p256dh key is required'],
        maxlength: [512, 'p256dh key is too long'],
      },
      auth: {
        type: String,
        required: [true, 'auth key is required'],
        maxlength: [512, 'auth key is too long'],
      },
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: any) {
        ret.id = ret._id?.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

export const PushSubscription = mongoose.model<IPushSubscriptionDocument>(
  'PushSubscription',
  pushSubscriptionSchema,
);
