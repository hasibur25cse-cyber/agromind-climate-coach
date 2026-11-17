import mongoose, { Document, Schema, Types } from 'mongoose';
import { IRotationPlan, IRotationSequenceItem } from '@agromind/shared';

export interface IRotationPlanDocument
  extends Omit<IRotationPlan, 'id' | '_id' | 'farm'>,
    Document {
  _id: Types.ObjectId;
  farm: Types.ObjectId;
}

const sequenceItemSchema = new Schema<IRotationSequenceItem>(
  {
    cropName: {
      type: String,
      required: [true, 'Crop name is required'],
      trim: true,
    },
    cropKey: {
      type: String,
      trim: true,
    },
    variety: {
      type: String,
      trim: true,
    },
    startMonth: {
      type: Number,
      required: [true, 'Start month is required'],
      min: 1,
      max: 12,
    },
    endMonth: {
      type: Number,
      required: [true, 'End month is required'],
      min: 1,
      max: 12,
    },
    waterNeedSource: {
      type: String,
      trim: true,
    },
  },
  { _id: false },
);

const rotationPlanSchema = new Schema<IRotationPlanDocument>(
  {
    farm: {
      type: Schema.Types.ObjectId,
      ref: 'Farm',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Plan name is required'],
      trim: true,
      maxlength: 120,
    },
    sequence: {
      type: [sequenceItemSchema],
      required: true,
      validate: {
        validator: (value: IRotationSequenceItem[]) => value.length > 0,
        message: 'A rotation plan needs at least one crop',
      },
    },
    priority: {
      type: String,
      enum: ['max_yield', 'save_water', 'improve_soil', 'reduce_cost'],
    },
    constraints: {
      irrigationAccess: {
        type: String,
        enum: ['full', 'limited', 'rainfed'],
      },
      machinery: {
        type: String,
        enum: ['available', 'not_available'],
      },
    },
    origin: {
      type: String,
      enum: ['farmer', 'suggested'],
      default: 'farmer',
    },
    knowledgeChunk: {
      type: Schema.Types.ObjectId,
      ref: 'KnowledgeChunk',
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

rotationPlanSchema.index({ farm: 1, createdAt: -1 });

export const RotationPlan = mongoose.model<IRotationPlanDocument>(
  'RotationPlan',
  rotationPlanSchema,
);
