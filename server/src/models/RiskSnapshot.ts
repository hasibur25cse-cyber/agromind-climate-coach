import mongoose, { Document, Schema, Types } from 'mongoose';
import { IRiskSnapshot, RiskLevel, RiskType } from '@agromind/shared';

export interface IRiskSnapshotDocument extends Omit<IRiskSnapshot, 'id' | '_id' | 'farm'>, Document {
  _id: Types.ObjectId;
  farm: Types.ObjectId;
}

const riskDataSourceSchema = new Schema(
  {
    name: { type: String, required: true },
    retrievedAt: { type: Date, default: Date.now },
    locationKey: { type: String },
    url: { type: String },
    type: { type: String, enum: ['weather', 'rule'] },
  },
  { _id: false },
);

const riskSnapshotSchema = new Schema<IRiskSnapshotDocument>(
  {
    farm: {
      type: Schema.Types.ObjectId,
      ref: 'Farm',
      required: [true, 'Farm reference is required'],
      index: true,
    },
    computedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    riskType: {
      type: String,
      enum: ['heat', 'heavy_rain', 'drought', 'cold_wave'] as RiskType[],
      required: [true, 'Risk type is required'],
      index: true,
    },
    level: {
      type: String,
      enum: ['low', 'moderate', 'high', 'unknown'] as RiskLevel[],
      required: [true, 'Risk level is required'],
      index: true,
    },
    score: {
      type: Number,
      default: null,
      min: 0,
      max: 100,
    },
    explanation: {
      type: String,
      required: [true, 'Bangla explanation is required'],
      trim: true,
    },
    inputs: {
      type: Schema.Types.Mixed,
      required: true,
    },
    ruleVersion: {
      type: String,
      required: [true, 'Rule engine version is required'],
      trim: true,
    },
    ruleId: {
      type: String,
      trim: true,
    },
    confidence: {
      type: String,
      enum: ['low', 'moderate', 'high'] as RiskLevel[],
      required: [true, 'Confidence level is required'],
    },
    dataSources: [riskDataSourceSchema],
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

riskSnapshotSchema.index({ farm: 1, computedAt: -1 });

export const RiskSnapshot = mongoose.model<IRiskSnapshotDocument>(
  'RiskSnapshot',
  riskSnapshotSchema,
);