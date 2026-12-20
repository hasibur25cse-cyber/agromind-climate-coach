import mongoose, { Document, Schema, Types } from 'mongoose';
import { ISupportReport } from '@agromind/shared';

export interface ISupportReportDocument
  extends Omit<ISupportReport, 'id' | '_id' | 'user' | 'handledBy'>,
    Document {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  handledBy?: Types.ObjectId | null;
}

const supportReportSchema = new Schema<ISupportReportDocument>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Reporting user reference is required'],
      index: true,
    },
    category: {
      type: String,
      enum: ['app', 'advice', 'weather', 'other', 'password_reset'],
      required: [true, 'Report category is required'],
    },
    // Account email on password-reset requests (login page, unauthenticated):
    // lets the admin match the ticket to the account at a glance. Only ever
    // set when the account exists, so it confirms nothing to the requester.
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: [254, 'Email cannot exceed 254 characters'],
    },
    message: {
      type: String,
      required: [true, 'Report message is required'],
      trim: true,
      minlength: [1, 'Report message cannot be empty'],
      maxlength: [2000, 'Report message cannot exceed 2000 characters'],
    },
    status: {
      type: String,
      enum: ['open', 'in_progress', 'resolved'],
      default: 'open',
      index: true,
    },
    adminNote: {
      type: String,
      trim: true,
      maxlength: [1000, 'Admin note cannot exceed 1000 characters'],
    },
    handledBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    handledAt: {
      type: Date,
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

supportReportSchema.index({ user: 1, createdAt: -1 });

export const SupportReport = mongoose.model<ISupportReportDocument>('SupportReport', supportReportSchema);
