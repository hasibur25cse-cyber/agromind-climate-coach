import mongoose, { Document, Schema, Types } from 'mongoose';
import {
  IKnowledgeChunk,
  SupportedLanguage,
  VerificationStatus,
  RiskType,
  CropStage,
} from '@agromind/shared';

export interface IKnowledgeChunkDocument extends Omit<IKnowledgeChunk, 'id' | '_id' | 'source'>, Document {
  _id: Types.ObjectId;
  source: Types.ObjectId;
}

const knowledgeChunkSchema = new Schema<IKnowledgeChunkDocument>(
  {
    source: {
      type: Schema.Types.ObjectId,
      ref: 'KnowledgeSource',
      required: [true, 'Source document reference is required'],
      index: true,
    },
    text: {
      type: String,
      required: [true, 'Knowledge chunk text is required'],
      trim: true,
    },
    language: {
      type: String,
      enum: ['bn', 'en'] as SupportedLanguage[],
      default: 'bn',
    },
    crop: {
      type: String,
      required: [true, 'Target crop is required'],
      trim: true,
      index: true,
    },
    topic: {
      type: String,
      required: [true, 'Agronomic topic is required'],
      trim: true,
      index: true,
    },
    riskTypes: [
      {
        type: String,
        enum: ['heat', 'heavy_rain', 'drought', 'cold_wave'] as RiskType[],
        index: true,
      },
    ],
    cropStage: {
      type: String,
      enum: ['sowing', 'vegetative', 'flowering', 'ripening', 'harvest'] as CropStage[],
    },
    status: {
      type: String,
      enum: ['verified', 'needs_verification'] as VerificationStatus[],
      default: 'needs_verification',
      index: true,
    },
    tags: [
      {
        type: String,
        trim: true,
        index: true,
      },
    ],
    metadata: {
      type: Schema.Types.Mixed,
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

knowledgeChunkSchema.index(
  {
    text: 'text',
    crop: 'text',
    topic: 'text',
    tags: 'text',
  },
  {
    default_language: 'none',
    language_override: 'searchLanguage',
  },
);

export const KnowledgeChunk = mongoose.model<IKnowledgeChunkDocument>(
  'KnowledgeChunk',
  knowledgeChunkSchema,
);