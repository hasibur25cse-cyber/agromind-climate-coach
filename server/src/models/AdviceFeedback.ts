import mongoose, { Document, Schema, Types } from 'mongoose';
import { IAdviceFeedback, AdviceFeedbackChoice } from '@agromind/shared';

export interface IAdviceFeedbackDocument extends Omit<IAdviceFeedback, 'id' | '_id' | 'adviceRecord' | 'farmer'>, Document {
  _id: Types.ObjectId;
  adviceRecord: Types.ObjectId;
  farmer: Types.ObjectId;
}

const adviceFeedbackSchema = new Schema<IAdviceFeedbackDocument>(
  {
    adviceRecord: {
      type: Schema.Types.ObjectId,
      ref: 'AdviceRecord',
      required: [true, 'Advice record reference is required'],
      index: true,
    },
    farmer: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Farmer reference is required'],
      index: true,
    },
    followed: {
      type: String,
      enum: ['yes', 'no', 'partly'] as AdviceFeedbackChoice[],
      required: [true, 'Followed status is required (yes, no, partly)'],
      index: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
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

adviceFeedbackSchema.index({ adviceRecord: 1, farmer: 1 });

export const AdviceFeedback = mongoose.model<IAdviceFeedbackDocument>(
  'AdviceFeedback',
  adviceFeedbackSchema,
);