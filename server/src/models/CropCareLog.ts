import mongoose, { Document, Schema, Types } from 'mongoose';
import { ICropCareLog } from '@agromind/shared';

export interface ICropCareLogDocument
  extends Omit<ICropCareLog, 'id' | '_id' | 'farm' | 'cropId' | 'author'>,
    Document {
  _id: Types.ObjectId;
  farm: Types.ObjectId;
  cropId: Types.ObjectId;
  author: Types.ObjectId;
}

// Phase 2 (package F): per-crop care history (fertilizer / irrigation /
// pesticide / observation). A separate collection (like FarmerNote) because
// entries are appended over a whole season and queried per crop; cropName is
// snapshotted so entries stay readable after the crop entry is archived.
const cropCareLogSchema = new Schema<ICropCareLogDocument>(
  {
    farm: {
      type: Schema.Types.ObjectId,
      ref: 'Farm',
      required: [true, 'Farm reference is required'],
      index: true,
    },
    cropId: {
      type: Schema.Types.ObjectId,
      required: [true, 'Crop entry reference is required'],
      index: true,
    },
    cropName: {
      type: String,
      required: [true, 'Crop name snapshot is required'],
      trim: true,
      maxlength: 120,
    },
    author: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Author reference is required'],
      index: true,
    },
    type: {
      type: String,
      enum: ['fertilizer', 'irrigation', 'pesticide', 'observation', 'other'],
      required: [true, 'Care type is required'],
    },
    date: {
      type: Date,
      required: [true, 'Care date is required'],
      default: Date.now,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: any) {
        ret.id = ret._id?.toString();
        ret.farm = ret.farm?.toString();
        ret.cropId = ret.cropId?.toString();
        ret.author = ret.author?.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

cropCareLogSchema.index({ farm: 1, cropId: 1, date: -1 });

export const CropCareLog = mongoose.model<ICropCareLogDocument>('CropCareLog', cropCareLogSchema);
