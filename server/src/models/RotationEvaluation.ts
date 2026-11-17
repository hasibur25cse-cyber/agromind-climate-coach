import mongoose, { Document, Schema, Types } from 'mongoose';
import { IRotationEvaluation } from '@agromind/shared';

export interface IRotationEvaluationDocument
  extends Omit<IRotationEvaluation, 'id' | '_id' | 'farm' | 'rotationPlan'>,
    Document {
  _id: Types.ObjectId;
  farm: Types.ObjectId;
  rotationPlan: Types.ObjectId;
}

const rotationEvaluationSchema = new Schema<IRotationEvaluationDocument>(
  {
    farm: {
      type: Schema.Types.ObjectId,
      ref: 'Farm',
      required: true,
      index: true,
    },
    rotationPlan: {
      type: Schema.Types.ObjectId,
      ref: 'RotationPlan',
      required: true,
      index: true,
    },
    evaluatedAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    reliability: {
      type: String,
      enum: ['high', 'medium', 'low'],
      required: true,
    },
    reliabilityScore: {
      type: Number,
      required: true,
      min: 0,
      max: 1,
    },
    confidence: {
      type: String,
      enum: ['high', 'medium', 'low'],
      required: true,
    },
    confidenceReason: {
      type: String,
      required: true,
    },
    yearsEvaluated: {
      type: Number,
      required: true,
      min: 0,
    },
    yearsHeld: {
      type: Number,
      required: true,
      min: 0,
    },
    yearsAtRisk: {
      type: Number,
      required: true,
      min: 0,
    },
    yearsFailed: {
      type: Number,
      required: true,
      min: 0,
    },
    cropStress: {
      type: [Schema.Types.Mixed] as any,
      default: [],
    },
    waterBudget: {
      type: [Schema.Types.Mixed] as any,
      default: [],
    },
    waterCoverage: {
      type: Number,
      required: true,
      min: 0,
      max: 1,
    },
    gapPeriods: {
      type: [Schema.Types.Mixed] as any,
      default: [],
    },
    ndvi: {
      type: Schema.Types.Mixed,
    },
    scorecard: {
      type: Schema.Types.Mixed,
    },
    evidenceCards: {
      type: [Schema.Types.Mixed] as any,
      default: [],
    },
    dataGaps: {
      type: [String],
      default: [],
    },
    sensitivityNote: {
      type: Schema.Types.Mixed,
      required: true,
    },
    dataSources: {
      type: [Schema.Types.Mixed] as any,
      default: [],
    },
    ruleVersion: {
      type: String,
      required: true,
    },
    retrospective: {
      type: Boolean,
      required: true,
      default: true,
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

rotationEvaluationSchema.index({ farm: 1, rotationPlan: 1, createdAt: -1 });

export const RotationEvaluation = mongoose.model<IRotationEvaluationDocument>(
  'RotationEvaluation',
  rotationEvaluationSchema,
);
