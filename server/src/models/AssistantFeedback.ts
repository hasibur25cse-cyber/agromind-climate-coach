import mongoose, { Document, Schema, Types } from 'mongoose';

/**
 * 👍/👎 on an AI assistant answer. Deliberately separate from
 * AdviceFeedback (which tracks whether a farmer followed a generated
 * advice record): an assistant answer has no advice-record id, so the
 * question/answer excerpts are stored (capped) for quality review.
 */
export interface IAssistantFeedbackDocument extends Document {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  rating: 'up' | 'down';
  question: string;
  answerExcerpt: string;
  createdAt: Date;
  updatedAt: Date;
}

const assistantFeedbackSchema = new Schema<IAssistantFeedbackDocument>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    rating: { type: String, enum: ['up', 'down'], required: true, index: true },
    question: { type: String, trim: true, maxlength: 1000, default: '' },
    answerExcerpt: { type: String, trim: true, maxlength: 2000, default: '' },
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

export const AssistantFeedback = mongoose.model<IAssistantFeedbackDocument>(
  'AssistantFeedback',
  assistantFeedbackSchema,
);
