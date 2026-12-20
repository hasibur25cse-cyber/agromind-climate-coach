import mongoose, { Document, Schema, Types } from 'mongoose';

/**
 * A farmer's bookmarked advice record or community post. A short text
 * snapshot is kept so the saved list stays readable even if the source
 * post is later hidden/deleted (labelled as a snapshot in the UI).
 */
export type SavedKind = 'advice' | 'post';

export interface ISavedItemDocument extends Document {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  kind: SavedKind;
  refId: Types.ObjectId;
  title: string;
  body: string;
  link?: string;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<ISavedItemDocument>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: ['advice', 'post'], required: true },
    refId: { type: Schema.Types.ObjectId, required: true },
    title: { type: String, trim: true, maxlength: 200, default: '' },
    body: { type: String, trim: true, maxlength: 2000, default: '' },
    link: { type: String, trim: true, maxlength: 300 },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: any) {
        ret.id = ret._id?.toString();
        ret.user = ret.user?.toString();
        ret.refId = ret.refId?.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

schema.index({ user: 1, kind: 1, refId: 1 }, { unique: true });
schema.index({ user: 1, createdAt: -1 });

export const SavedItem = mongoose.model<ISavedItemDocument>('SavedItem', schema);
