import mongoose, { Document, Schema, Types } from 'mongoose';
import { IFarm, CropStage } from '@agromind/shared';

export interface IFarmDocument extends Omit<IFarm, 'id' | '_id' | 'owner' | 'assignedOfficer'>, Document {
  _id: Types.ObjectId;
  owner: Types.ObjectId;
  assignedOfficer?: Types.ObjectId;
}

const farmSchema = new Schema<IFarmDocument>(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Farm owner reference is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Farm name is required'],
      trim: true,
      maxlength: 120,
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
        required: true,
      },
      coordinates: {
        type: [Number],
        required: [true, 'Farm coordinates [lng, lat] are required'],
        validate: {
          validator: function (coords: number[]) {
            return (
              Array.isArray(coords) &&
              coords.length === 2 &&
              coords[0] >= -180 &&
              coords[0] <= 180 &&
              coords[1] >= -90 &&
              coords[1] <= 90
            );
          },
          message: 'Coordinates must be valid [longitude, latitude] pairs',
        },
      },
    },
    district: {
      type: String,
      required: [true, 'District is required'],
      trim: true,
      index: true,
    },
    upazila: {
      type: String,
      required: [true, 'Upazila is required'],
      trim: true,
      index: true,
    },
    sizeInDecimal: {
      type: Number,
      min: [0, 'Size must be a positive number'],
    },
    crop: {
      name: {
        type: String,
        required: [true, 'Crop name is required'],
        trim: true,
      },
      variety: {
        type: String,
        trim: true,
      },
      plantingDate: {
        type: Date,
      },
      stage: {
        type: String,
        enum: ['sowing', 'vegetative', 'flowering', 'ripening', 'harvest'] as CropStage[],
      },
    },
    soilType: {
      type: String,
      trim: true,
    },
    soilTest: {
      ph: { type: Number, min: 0, max: 14 },
      organicMatterPercent: { type: Number, min: 0, max: 100 },
      nitrogenPpm: { type: Number, min: 0 },
      phosphorusPpm: { type: Number, min: 0 },
      potassiumPpm: { type: Number, min: 0 },
      testedAt: { type: Date },
    },
    waterSource: {
      type: String,
      trim: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    assignedOfficer: {
      type: Schema.Types.ObjectId,
      ref: 'User',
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

farmSchema.index({ location: '2dsphere' });
farmSchema.index({ owner: 1, name: 1 });
farmSchema.index({ district: 1, upazila: 1 });

export const Farm = mongoose.model<IFarmDocument>('Farm', farmSchema);