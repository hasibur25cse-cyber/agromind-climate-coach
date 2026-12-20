import mongoose, { Document, Schema, Types } from 'mongoose';

/** One report per user per community post (unique index enforces it). */
export type ReportStatus = 'open' | 'dismissed' | 'actioned';

export interface ICommunityPostReportDocument extends Document {
  _id: Types.ObjectId;
  post: Types.ObjectId;
  reporter: Types.ObjectId;
  reason?: string;
  status: ReportStatus;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<ICommunityPostReportDocument>(
  {
    post: { type: Schema.Types.ObjectId, ref: 'CommunityPost', required: true, index: true },
    reporter: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reason: { type: String, trim: true, maxlength: 500 },
    status: { type: String, enum: ['open', 'dismissed', 'actioned'], default: 'open', index: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: any) {
        ret.id = ret._id?.toString();
        ret.post = ret.post?.toString();
        ret.reporter =
          ret.reporter && typeof ret.reporter === 'object' && ret.reporter._id
            ? { ...ret.reporter, id: String(ret.reporter._id), _id: undefined }
            : ret.reporter?.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

schema.index({ post: 1, reporter: 1 }, { unique: true });
schema.index({ status: 1, createdAt: -1 });

export const CommunityPostReport = mongoose.model<ICommunityPostReportDocument>(
  'CommunityPostReport',
  schema,
);
