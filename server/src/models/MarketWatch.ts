import mongoose, { Document, Schema, Types } from 'mongoose';

/** A farmer's favourite market crop (key from server market snapshot). */
export interface IMarketWatchDocument extends Document {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  cropKey: string;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<IMarketWatchDocument>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    cropKey: { type: String, trim: true, required: true, maxlength: 60, index: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: any) {
        ret.id = ret._id?.toString();
        ret.user = ret.user?.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

schema.index({ user: 1, cropKey: 1 }, { unique: true });

export const MarketWatch = mongoose.model<IMarketWatchDocument>('MarketWatch', schema);
