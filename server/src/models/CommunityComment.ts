import mongoose, { Document, Schema, Types } from 'mongoose';
import type { ICommunityComment } from '@agromind/shared';

export interface ICommunityCommentDocument
  extends Omit<ICommunityComment, 'id' | '_id' | 'post' | 'author'>,
    Document {
  _id: Types.ObjectId;
  post: Types.ObjectId;
  author: Types.ObjectId;
}

const communityCommentSchema = new Schema<ICommunityCommentDocument>(
  {
    post: {
      type: Schema.Types.ObjectId,
      ref: 'CommunityPost',
      required: [true, 'Post reference is required'],
      index: true,
    },
    author: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Author reference is required'],
    },
    authorRole: {
      type: String,
      enum: ['farmer', 'officer', 'admin'],
      required: [true, 'Author role snapshot is required'],
    },
    text: {
      type: String,
      required: [true, 'Comment text is required'],
      trim: true,
      minlength: [1, 'Comment cannot be empty'],
      maxlength: [1000, 'Comment cannot exceed 1000 characters'],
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

communityCommentSchema.index({ post: 1, createdAt: 1 });

export const CommunityComment = mongoose.model<ICommunityCommentDocument>(
  'CommunityComment',
  communityCommentSchema,
);
