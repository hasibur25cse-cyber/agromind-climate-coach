import mongoose, { Document, Schema, Types } from 'mongoose';
import { IBacktestRun, RiskType, RiskLevel } from '@agromind/shared';

export interface IBacktestRunDocument extends Omit<IBacktestRun, 'id' | '_id' | 'farm'>, Document {
  _id: Types.ObjectId;
  farm: Types.ObjectId;
}

const backtestAlertSchema = new Schema(
  {
    date: { type: String, required: true },
    riskType: {
      type: String,
      enum: ['heat', 'heavy_rain', 'drought', 'cold_wave'] as RiskType[],
      required: true,
    },
    level: {
      type: String,
      enum: ['low', 'moderate', 'high'] as RiskLevel[],
      required: true,
    },
    ruleId: { type: String, required: true },
  },
  { _id: false },
);

const backtestRunSchema = new Schema<IBacktestRunDocument>(
  {
    farm: {
      type: Schema.Types.ObjectId,
      ref: 'Farm',
      required: [true, 'Farm reference is required'],
      index: true,
    },
    periodStart: {
      type: String,
      required: [true, 'Period start date (YYYY-MM-DD) is required'],
      trim: true,
    },
    periodEnd: {
      type: String,
      required: [true, 'Period end date (YYYY-MM-DD) is required'],
      trim: true,
    },
    alerts: [backtestAlertSchema],
    dataSource: {
      type: String,
      default: 'NASA POWER',
      required: true,
    },
    dataSourceUrl: {
      type: String,
    },
    ruleVersion: {
      type: String,
      required: [true, 'Rule engine version is required'],
      trim: true,
    },
    retrospective: {
      type: Boolean,
      default: true,
      required: true,
    },
    daysEvaluated: {
      type: Number,
      default: 0,
      required: true,
    },
    daysMissing: {
      type: Number,
      default: 0,
      required: true,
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

backtestRunSchema.index({ farm: 1, createdAt: -1 });

export const BacktestRun = mongoose.model<IBacktestRunDocument>(
  'BacktestRun',
  backtestRunSchema,
);