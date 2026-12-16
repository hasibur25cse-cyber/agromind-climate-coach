import mongoose, { Document, Schema, Types } from 'mongoose';

/**
 * আমার পরিকল্পনা (My Plans) — the admin's private plan gallery
 * (2026-12-16). One admin's plans are never visible to anyone else:
 * every route query is scoped by `owner`. Photo follows the community
 * media rule (B2 key when configured, base64 fallback); PDF and video
 * are external links only, binaries are never stored.
 */
export type AdminPlanStatus = 'planned' | 'in_progress' | 'completed';

export interface IAdminPlanPhoto {
  type: 'photo';
  dataUrl?: string;
  url?: string;
  key?: string;
}

export interface IAdminPlanDocument extends Document {
  _id: Types.ObjectId;
  owner: Types.ObjectId;
  title: string;
  body: string;
  status: AdminPlanStatus;
  photo?: IAdminPlanPhoto | null;
  pdfUrl?: string | null;
  videoUrl?: string | null;
  progressPercent: number;
  deadline?: Date | null;
  assignee?: string | null;
  tags: string[];
  costAmount?: number | null;
  researchLinks: { label: string; url: string }[];
  completedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const adminPlanPhotoSchema = new Schema(
  {
    type: { type: String, enum: ['photo'], required: true },
    dataUrl: { type: String },
    url: { type: String, trim: true, maxlength: 2048 },
    key: { type: String, trim: true, maxlength: 512 },
  },
  { _id: false },
);

const adminPlanSchema = new Schema<IAdminPlanDocument>(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Plan owner reference is required'],
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Plan title is required'],
      trim: true,
      minlength: [1, 'Plan title cannot be empty'],
      maxlength: [200, 'Plan title cannot exceed 200 characters'],
    },
    body: {
      type: String,
      trim: true,
      maxlength: [10_000, 'Plan body cannot exceed 10000 characters'],
      default: '',
    },
    status: {
      type: String,
      enum: ['planned', 'in_progress', 'completed'],
      default: 'planned',
      index: true,
    },
    photo: { type: adminPlanPhotoSchema, default: null },
    pdfUrl: { type: String, trim: true, maxlength: 2048, default: null },
    videoUrl: { type: String, trim: true, maxlength: 2048, default: null },
    progressPercent: { type: Number, min: 0, max: 100, default: 0 },
    deadline: { type: Date, default: null, index: true },
    assignee: { type: String, trim: true, maxlength: 120, default: null },
    tags: { type: [String], default: [] },
    costAmount: { type: Number, min: 0, default: null },
    researchLinks: {
      type: [
        new Schema(
          {
            label: { type: String, trim: true, maxlength: 200, default: '' },
            url: { type: String, trim: true, maxlength: 2048, required: true },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    completedAt: { type: Date, default: null },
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

adminPlanSchema.index({ owner: 1, createdAt: -1 });

export const AdminPlan = mongoose.model<IAdminPlanDocument>('AdminPlan', adminPlanSchema);
