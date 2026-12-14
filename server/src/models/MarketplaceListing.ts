import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IMarketplaceListingDocument extends Document {
  _id: Types.ObjectId;
  owner?: Types.ObjectId;
  type: 'dealer' | 'sale' | 'equipment';
  title: string;
  crop?: string;
  district: string;
  upazila?: string;
  priceBDT?: number;
  unit?: string;
  quantity?: string;
  description?: string;
  status: 'pending' | 'approved' | 'active' | 'rejected' | 'closed';
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<IMarketplaceListingDocument>(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    type: { type: String, enum: ['dealer', 'sale', 'equipment'], required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    crop: { type: String, trim: true, maxlength: 100 },
    district: { type: String, required: true, trim: true, index: true },
    upazila: { type: String, trim: true, maxlength: 100 },
    priceBDT: { type: Number, min: 0 },
    unit: { type: String, trim: true, maxlength: 50 },
    quantity: { type: String, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: ['pending', 'approved', 'active', 'rejected', 'closed'],
      default: 'pending',
      index: true,
    },
  },
  { timestamps: true },
);

export const MarketplaceListing =
  (mongoose.models.MarketplaceListing as mongoose.Model<IMarketplaceListingDocument>) ||
  mongoose.model<IMarketplaceListingDocument>('MarketplaceListing', schema);
