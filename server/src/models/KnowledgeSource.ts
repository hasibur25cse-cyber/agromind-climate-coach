import mongoose, { Document, Schema, Types } from 'mongoose';
import { IKnowledgeSource, SupportedLanguage, VerificationStatus } from '@agromind/shared';

export interface IKnowledgeSourceDocument extends Omit<IKnowledgeSource, 'id' | '_id'>, Document {
  _id: Types.ObjectId;
}

const knowledgeSourceSchema = new Schema<IKnowledgeSourceDocument>(
  {
    title: {
      type: String,
      required: [true, 'Knowledge source title is required'],
      trim: true,
    },
    publisher: {
      type: String,
      required: [true, 'Publisher/institution is required (e.g., BRRI, BARI, DAE, FAO)'],
      trim: true,
      index: true,
    },
    url: {
      type: String,
      required: [true, 'Publication / source URL is required'],
      trim: true,
      unique: true,
    },
    retrievedAt: {
      type: Date,
      default: Date.now,
    },
    license: {
      type: String,
      trim: true,
    },
    language: {
      type: String,
      enum: ['bn', 'en'] as SupportedLanguage[],
      default: 'bn',
    },
    status: {
      type: String,
      enum: ['verified', 'needs_verification'] as VerificationStatus[],
      default: 'needs_verification',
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

export const KnowledgeSource = mongoose.model<IKnowledgeSourceDocument>(
  'KnowledgeSource',
  knowledgeSourceSchema,
);