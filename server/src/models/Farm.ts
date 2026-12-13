import mongoose, { Document, Schema, Types } from 'mongoose';
import {
  IFarm,
  CropStage,
  CropAreaUnit,
  CropSeason,
  CropTaskType,
  SustainabilityPractice,
} from '@agromind/shared';

/** Practices a farmer can self-report for the sustainability card. */
export const SUSTAINABILITY_PRACTICES: SustainabilityPractice[] = [
  'organic_manure',
  'crop_rotation',
  'reduced_tillage',
  'tree_planting',
  'cover_crops',
  'integrated_pest_management',
];

export interface IFarmDocument extends Omit<IFarm, 'id' | '_id' | 'owner' | 'assignedOfficer'>, Document {
  _id: Types.ObjectId;
  owner: Types.ObjectId;
  assignedOfficer?: Types.ObjectId;
}

// Phase 2: the next care task planned for a crop entry.
const cropNextTaskSchema = new Schema(
  {
    type: {
      type: String,
      enum: ['irrigation', 'fertilizer', 'pesticide', 'observation', 'other'] as CropTaskType[],
      required: [true, 'Next task type is required'],
    },
    date: {
      type: Date,
      required: [true, 'Next task date is required'],
    },
    note: {
      type: String,
      trim: true,
      maxlength: 500,
    },
  },
  { _id: false },
);

// Phase 2: one entry per crop grown on the farm (My Crops).
const farmCropEntrySchema = new Schema(
  {
    name: {
      type: String,
      required: [true, 'Crop name is required'],
      trim: true,
      maxlength: 120,
    },
    variety: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    areaValue: {
      type: Number,
      min: [0, 'Area must be a positive number'],
    },
    areaUnit: {
      type: String,
      enum: ['decimal', 'bigha'] as CropAreaUnit[],
      default: 'decimal',
    },
    plantingDate: {
      type: Date,
    },
    stage: {
      type: String,
      enum: ['sowing', 'vegetative', 'flowering', 'ripening', 'harvest'] as CropStage[],
    },
    expectedHarvestDate: {
      type: Date,
    },
    nextTask: cropNextTaskSchema,
  },
);

// Phase 2: crops moved to cultivation history at season end (archived, not deleted).
const archivedCropSchema = new Schema(
  {
    name: {
      type: String,
      required: [true, 'Crop name is required'],
      trim: true,
      maxlength: 120,
    },
    variety: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    areaValue: {
      type: Number,
      min: [0, 'Area must be a positive number'],
    },
    areaUnit: {
      type: String,
      enum: ['decimal', 'bigha'] as CropAreaUnit[],
      default: 'decimal',
    },
    plantingDate: {
      type: Date,
    },
    harvestDate: {
      type: Date,
      required: [true, 'Harvest date is required'],
    },
    season: {
      type: String,
      enum: ['kharif1', 'kharif2', 'rabi'] as CropSeason[],
      required: [true, 'Season is required'],
    },
    year: {
      type: Number,
      required: [true, 'Year is required'],
    },
  },
);

const farmSchema = new Schema<IFarmDocument>(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Farm owner reference is required'],
      index: true,
    },
    ownerName: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    ownerPhone: {
      type: String,
      trim: true,
      maxlength: 30,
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
    locationSource: {
      type: String,
      enum: ['gps', 'map', 'district'],
      default: 'district',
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
    crops: {
      type: [farmCropEntrySchema],
      default: [],
    },
    cropHistory: {
      type: [archivedCropSchema],
      default: [],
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
      sourceNote: { type: String, trim: true, maxlength: 200 },
    },
    sustainabilityPractices: {
      type: [String],
      enum: SUSTAINABILITY_PRACTICES,
      default: [],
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
