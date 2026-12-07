import mongoose, { Document, Schema, Types } from 'mongoose';
import type { IOfficerMessage } from '@agromind/shared';

export interface IOfficerMessageDocument
  extends Omit<IOfficerMessage, 'id' | '_id' | 'farm' | 'farmer' | 'officer'>,
    Document {
  _id: Types.ObjectId;
  farm: Types.ObjectId;
  farmer: Types.ObjectId;
  officer?: Types.ObjectId | null;
}

const officerMessageSchema = new Schema<IOfficerMessageDocument>(
  {
    farm: {
      type: Schema.Types.ObjectId,
      ref: 'Farm',
      required: [true, 'Farm reference is required'],
      index: true,
    },
    farmer: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Farmer reference is required'],
    },
    officer: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    senderRole: {
      type: String,
      enum: ['farmer', 'officer'],
      required: [true, 'Sender role is required'],
    },
    body: {
      type: String,
      required: [true, 'Message body is required'],
      trim: true,
      minlength: [1, 'Message cannot be empty'],
      maxlength: [2000, 'Message cannot exceed 2000 characters'],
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

officerMessageSchema.index({ farm: 1, createdAt: 1 });
officerMessageSchema.index({ officer: 1, createdAt: -1 });

export const OfficerMessage = mongoose.model<IOfficerMessageDocument>(
  'OfficerMessage',
  officerMessageSchema,
);
