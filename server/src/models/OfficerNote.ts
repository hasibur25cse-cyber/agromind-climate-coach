import mongoose, { Document, Schema, Types } from 'mongoose';
import { IOfficerNote } from '@agromind/shared';

export interface IOfficerNoteDocument extends Omit<IOfficerNote, 'id' | '_id' | 'farm' | 'author'>, Document {
  _id: Types.ObjectId;
  farm: Types.ObjectId;
  author: Types.ObjectId;
}

const officerNoteSchema = new Schema<IOfficerNoteDocument>(
  {
    farm: {
      type: Schema.Types.ObjectId,
      ref: 'Farm',
      required: [true, 'Farm reference is required'],
      index: true,
    },
    author: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Author reference is required'],
      index: true,
    },
    body: {
      type: String,
      required: [true, 'Note body is required'],
      trim: true,
      minlength: [1, 'Note body cannot be empty'],
      maxlength: [2000, 'Note body cannot exceed 2000 characters'],
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: false,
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

officerNoteSchema.index({ farm: 1, createdAt: 1 });

export const OfficerNote = mongoose.model<IOfficerNoteDocument>('OfficerNote', officerNoteSchema);
