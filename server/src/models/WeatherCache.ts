import mongoose, { Document, Schema, Types } from 'mongoose';
import { IWeatherCache } from '@agromind/shared';

export interface IWeatherCacheDocument extends Omit<IWeatherCache, 'id' | '_id'>, Document {
  _id: Types.ObjectId;
}

const weatherCacheSchema = new Schema<IWeatherCacheDocument>(
  {
    locationKey: {
      type: String,
      required: [true, 'Location key (rounded lat,lng) is required'],
      // No single-field index: the unique compound index below has
      // locationKey as its prefix and covers locationKey-only queries.
      trim: true,
    },
    parameters: [
      {
        type: String,
        trim: true,
      },
    ],
    startDate: {
      type: String,
      required: [true, 'Start date is required'],
      trim: true,
    },
    endDate: {
      type: String,
      required: [true, 'End date is required'],
      trim: true,
    },
    data: {
      type: Schema.Types.Mixed,
      required: true,
    },
    fetchedAt: {
      type: Date,
      default: Date.now,
      // Stale-cache cleanup queries filter on fetchedAt.
      index: true,
    },
    source: {
      type: String,
      enum: ['NASA POWER'],
      default: 'NASA POWER',
      required: true,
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

weatherCacheSchema.index({ locationKey: 1, startDate: 1, endDate: 1 }, { unique: true });

export const WeatherCache = mongoose.model<IWeatherCacheDocument>(
  'WeatherCache',
  weatherCacheSchema,
);