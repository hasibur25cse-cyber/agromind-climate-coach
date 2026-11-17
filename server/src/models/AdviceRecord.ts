import mongoose, { Document, Schema, Types } from 'mongoose';
import { IAdviceRecord, SupportedLanguage, RiskLevel } from '@agromind/shared';

export interface IAdviceRecordDocument extends Omit<IAdviceRecord, 'id' | '_id' | 'farm' | 'riskSnapshot'>, Document {
  _id: Types.ObjectId;
  farm: Types.ObjectId;
  riskSnapshot: Types.ObjectId;
}

const adviceActionSchema = new Schema(
  {
    text: { type: String, required: true, trim: true },
    sourceChunk: { type: Schema.Types.ObjectId, ref: 'KnowledgeChunk' },
    sourceUrl: { type: String, trim: true },
  },
  { _id: false },
);

const adviceRecordSchema = new Schema<IAdviceRecordDocument>(
  {
    farm: {
      type: Schema.Types.ObjectId,
      ref: 'Farm',
      required: [true, 'Farm reference is required'],
      index: true,
    },
    riskSnapshot: {
      type: Schema.Types.ObjectId,
      ref: 'RiskSnapshot',
      required: [true, 'Risk snapshot reference is required'],
      index: true,
    },
    language: {
      type: String,
      enum: ['bn', 'en'] as SupportedLanguage[],
      default: 'bn',
    },
    actions: {
      type: [adviceActionSchema],
      required: true,
      validate: {
        validator: function (actions: unknown[]) {
          return Array.isArray(actions) && actions.length > 0;
        },
        message: 'At least one action is required',
      },
    },
    whyThisAdvice: {
      type: String,
      required: [true, 'Explanation of why this advice was given is required'],
      trim: true,
    },
    confidence: {
      type: String,
      enum: ['low', 'moderate', 'high'] as RiskLevel[],
      required: true,
    },
    escalatedToOfficer: {
      type: Boolean,
      default: false,
      index: true,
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

adviceRecordSchema.index({ farm: 1, createdAt: -1 });

export const AdviceRecord = mongoose.model<IAdviceRecordDocument>(
  'AdviceRecord',
  adviceRecordSchema,
);