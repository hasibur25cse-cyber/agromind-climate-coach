import mongoose, { Document, Schema, Types } from 'mongoose';
import type { ICommunityMedia } from '@agromind/shared';

/**
 * Marketplace (Round 4, track C) — ONE listing model for all three
 * sections of the single /app/marketplace page, plus ONE request model:
 *
 *   type 'dealer'    — input dealer: name, district, phone, products
 *                      with user-entered prices.
 *   type 'sale'      — "বিক্রির জন্য" crop sale: crop, quantity,
 *                      district, optional expected price.
 *   type 'equipment' — equipment rental: equipment name, district,
 *                      optional daily rate.
 *
 * Honesty rule: listings exist ONLY when a logged-in user creates one.
 * Nothing is seeded or fabricated; an empty marketplace shows an honest
 * empty state. Prices/rates are whatever the listing owner typed and are
 * labelled user-entered in the UI — never presented as verified or
 * government-board prices.
 *
 * Moderation: every listing starts `pending`; an admin approves it
 * (`approved`, publicly listed) or hides it (`hidden`). Owners always
 * see their own listings whatever the status. Editing an approved
 * listing sends it back to `pending` so changed content is re-checked.
 *
 * Photo: reuses the community media shape — base64 data URL in MongoDB,
 * or only the B2 object key when object storage is configured
 * (services/objectStorage.ts, presigned per read).
 *
 * Requests are simple message records (order / buyer interest / booking)
 * to the listing owner. There is NO payment flow anywhere.
 */

export const MARKETPLACE_TYPES = ['dealer', 'sale', 'equipment'] as const;
export type MarketplaceType = (typeof MARKETPLACE_TYPES)[number];

export const MARKETPLACE_STATUSES = ['pending', 'approved', 'hidden'] as const;
export type MarketplaceStatus = (typeof MARKETPLACE_STATUSES)[number];

/** Request kind is derived from the listing type, never client-chosen. */
export const MARKETPLACE_REQUEST_KINDS = ['order', 'interest', 'booking'] as const;
export type MarketplaceRequestKind = (typeof MARKETPLACE_REQUEST_KINDS)[number];

export function requestKindForType(type: MarketplaceType): MarketplaceRequestKind {
  if (type === 'dealer') return 'order';
  if (type === 'sale') return 'interest';
  return 'booking';
}

export interface IMarketplaceProduct {
  name: string;
  /** User-entered price in Tk; absent when the dealer did not give one. */
  priceTk?: number;
  unit?: string;
}

export interface IMarketplaceListingDocument extends Document {
  _id: Types.ObjectId;
  type: MarketplaceType;
  owner: Types.ObjectId;
  /** Dealer/shop name, crop-sale headline or equipment name. */
  title: string;
  district: string;
  phone?: string;
  description?: string;
  /** Dealer only: products with user-entered prices. */
  products: IMarketplaceProduct[];
  /** Sale only. */
  crop?: string;
  quantity?: number;
  quantityUnit?: string;
  expectedPriceTk?: number;
  /** Equipment only: user-entered daily rental rate in Tk. */
  dailyRateTk?: number;
  media?: ICommunityMedia | null;
  status: MarketplaceStatus;
  createdAt: Date;
  updatedAt: Date;
}

const productSchema = new Schema<IMarketplaceProduct>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    priceTk: { type: Number, min: 0, max: 100_000_000 },
    unit: { type: String, trim: true, maxlength: 40 },
  },
  { _id: false },
);

const mediaSchema = new Schema<ICommunityMedia>(
  {
    type: { type: String, enum: ['photo', 'video'], required: true },
    dataUrl: { type: String },
    url: { type: String, maxlength: 2048 },
    key: { type: String, maxlength: 512 },
  },
  { _id: false },
);

const listingSchema = new Schema<IMarketplaceListingDocument>(
  {
    type: { type: String, enum: [...MARKETPLACE_TYPES], required: true, index: true },
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    district: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, trim: true, maxlength: 30 },
    description: { type: String, trim: true, maxlength: 1000 },
    products: { type: [productSchema], default: [] },
    crop: { type: String, trim: true, maxlength: 120 },
    quantity: { type: Number, min: 0, max: 1_000_000_000 },
    quantityUnit: { type: String, trim: true, maxlength: 40 },
    expectedPriceTk: { type: Number, min: 0, max: 100_000_000 },
    dailyRateTk: { type: Number, min: 0, max: 100_000_000 },
    media: { type: mediaSchema, default: null },
    status: {
      type: String,
      enum: [...MARKETPLACE_STATUSES],
      required: true,
      default: 'pending',
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: any) {
        ret.id = ret._id?.toString();
        if (ret.owner && typeof ret.owner === 'object' && ret.owner._id) {
          // Populated owner: keep only the safe display fields.
          ret.owner = {
            id: ret.owner._id.toString(),
            name: ret.owner.name,
            role: ret.owner.role,
            district: ret.owner.district,
          };
        } else if (ret.owner) {
          ret.owner = ret.owner.toString();
        }
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

listingSchema.index({ status: 1, type: 1, createdAt: -1 });

export const MarketplaceListing = mongoose.model<IMarketplaceListingDocument>(
  'MarketplaceListing',
  listingSchema,
);

export interface IMarketplaceRequestDocument extends Document {
  _id: Types.ObjectId;
  listing: Types.ObjectId;
  /** Denormalised listing owner so the inbox query stays one index hit. */
  toUser: Types.ObjectId;
  fromUser: Types.ObjectId;
  kind: MarketplaceRequestKind;
  message: string;
  contactPhone?: string;
  status: 'new' | 'done';
  createdAt: Date;
  updatedAt: Date;
}

const requestSchema = new Schema<IMarketplaceRequestDocument>(
  {
    listing: {
      type: Schema.Types.ObjectId,
      ref: 'MarketplaceListing',
      required: true,
      index: true,
    },
    toUser: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    fromUser: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: [...MARKETPLACE_REQUEST_KINDS], required: true },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    contactPhone: { type: String, trim: true, maxlength: 30 },
    status: { type: String, enum: ['new', 'done'], required: true, default: 'new' },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: any) {
        ret.id = ret._id?.toString();
        for (const field of ['listing', 'toUser', 'fromUser'] as const) {
          const value = ret[field];
          if (value && typeof value === 'object' && value._id) {
            ret[field] = {
              id: value._id.toString(),
              ...(value.title ? { title: value.title } : {}),
              ...(value.type ? { type: value.type } : {}),
              ...(value.name ? { name: value.name } : {}),
              ...(value.district ? { district: value.district } : {}),
            };
          } else if (value) {
            ret[field] = value.toString();
          }
        }
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

requestSchema.index({ toUser: 1, createdAt: -1 });
requestSchema.index({ fromUser: 1, createdAt: -1 });

export const MarketplaceRequest = mongoose.model<IMarketplaceRequestDocument>(
  'MarketplaceRequest',
  requestSchema,
);
