import mongoose, { Document, Schema, Types } from 'mongoose';

/**
 * In-app notification shown in the navbar bell.
 *
 * One document per event, addressed by audience rather than fanned out
 * per recipient: 'user' (one farmer), 'district' (everyone whose
 * canonical district matches), 'all' (national announcements). Read
 * state is the `readBy` list of user ids, so broadcast rows stay single
 * documents. District is always stored canonicalised (resolveDistrict)
 * by the notifications service.
 */

export type NotificationAudience = 'user' | 'all' | 'district';
export type NotificationType =
  | 'announcement'
  | 'officer_reply'
  | 'officer_advice'
  | 'risk_alert'
  | 'system';

export interface INotificationDocument extends Document {
  _id: Types.ObjectId;
  audience: NotificationAudience;
  userId?: Types.ObjectId;
  district?: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
  readBy: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotificationDocument>(
  {
    audience: {
      type: String,
      enum: ['user', 'all', 'district'] as NotificationAudience[],
      required: [true, 'Notification audience is required'],
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    district: {
      type: String,
      trim: true,
      index: true,
    },
    type: {
      type: String,
      enum: [
        'announcement',
        'officer_reply',
        'officer_advice',
        'risk_alert',
        'system',
      ] as NotificationType[],
      required: [true, 'Notification type is required'],
    },
    title: {
      type: String,
      required: [true, 'Notification title is required'],
      trim: true,
      minlength: [1, 'Notification title cannot be empty'],
      maxlength: [160, 'Notification title cannot exceed 160 characters'],
    },
    body: {
      type: String,
      required: [true, 'Notification body is required'],
      trim: true,
      minlength: [1, 'Notification body cannot be empty'],
      maxlength: [1000, 'Notification body cannot exceed 1000 characters'],
    },
    link: {
      type: String,
      trim: true,
      maxlength: [300, 'Notification link cannot exceed 300 characters'],
    },
    readBy: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: any) {
        ret.id = ret._id?.toString();
        if (ret.userId) ret.userId = ret.userId.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.readBy;
        return ret;
      },
    },
  },
);

notificationSchema.index({ audience: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ district: 1, createdAt: -1 });

export const Notification = mongoose.model<INotificationDocument>(
  'Notification',
  notificationSchema,
);
