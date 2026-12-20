import mongoose, { Document, Schema, Types } from 'mongoose';
import type { ICommunityPost } from '@agromind/shared';

export interface ICommunityPostDocument
  extends Omit<ICommunityPost, 'id' | '_id' | 'author' | 'commentCount' | 'pinnedBy' | 'pinnedAt'>,
    Document {
  _id: Types.ObjectId;
  author: Types.ObjectId;
  pinnedBy?: Types.ObjectId | null;
  pinnedAt?: Date | null;
  hidden?: boolean;
}

const communityMediaSchema = new Schema(
  {
    type: {
      type: String,
      enum: ['photo', 'video'],
      required: true,
    },
    // Photos: base64 data URL (size-validated in the route, ~2 MB cap).
    dataUrl: { type: String },
    // Videos: external link only — binaries are never stored.
    // Photos in B2: `url` is not persisted (presigned per read);
    // legacy public-URL photos may still carry it.
    url: { type: String, trim: true, maxlength: 2048 },
    // Photos in Backblaze B2 (private bucket): persisted object key.
    key: { type: String, trim: true, maxlength: 512 },
  },
  { _id: false },
);

const communityPostSchema = new Schema<ICommunityPostDocument>(
  {
    author: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Author reference is required'],
      index: true,
    },
    authorRole: {
      type: String,
      enum: ['farmer', 'officer', 'admin'],
      required: [true, 'Author role snapshot is required'],
    },
    authorDistrict: {
      type: String,
      trim: true,
    },
    section: {
      type: String,
      enum: ['general', 'officer-advice'],
      default: 'general',
      index: true,
    },
    scope: {
      type: String,
      enum: ['all', 'region'],
      default: 'all',
      index: true,
    },
    district: {
      type: String,
      trim: true,
      index: true,
    },
    text: {
      type: String,
      trim: true,
      maxlength: [2000, 'Post cannot exceed 2000 characters'],
      default: '',
    },
    media: {
      type: communityMediaSchema,
      default: null,
    },
    isDisasterReport: {
      type: Boolean,
      default: false,
      index: true,
    },
    incentiveStatus: {
      type: String,
      enum: ['none', 'requested', 'reviewing', 'arranged'],
      default: 'none',
    },
    // Pinned by an approved officer or admin (PATCH /posts/:id/pin).
    // Pinned posts sort first within their section/scope listing.
    pinned: {
      type: Boolean,
      default: false,
      index: true,
    },
    pinnedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    pinnedAt: {
      type: Date,
      default: null,
    },
    // Hidden by admin moderation (reported posts). Hidden posts leave the
    // public listings; the author/admin can still see them in admin list.
    hidden: {
      type: Boolean,
      default: false,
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

communityPostSchema.index({ scope: 1, district: 1, createdAt: -1 });
communityPostSchema.index({ section: 1, createdAt: -1 });

export const CommunityPost = mongoose.model<ICommunityPostDocument>(
  'CommunityPost',
  communityPostSchema,
);
