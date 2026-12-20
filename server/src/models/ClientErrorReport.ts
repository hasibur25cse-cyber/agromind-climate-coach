import mongoose, { Document, Schema, Types } from 'mongoose';

/**
 * Browser error reported by the client (window.onerror /
 * unhandledrejection). Only message/stack/url are stored — no form
 * values or other PII. `user` is set when the reporter was signed in
 * so an admin can follow up; it is never required.
 */
export interface IClientErrorReportDocument extends Document {
  _id: Types.ObjectId;
  user?: Types.ObjectId | null;
  kind: 'error' | 'unhandledrejection';
  message: string;
  stack?: string;
  url: string;
  createdAt: Date;
  updatedAt: Date;
}

const clientErrorReportSchema = new Schema<IClientErrorReportDocument>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    kind: { type: String, enum: ['error', 'unhandledrejection'], required: true },
    message: { type: String, trim: true, required: true, maxlength: 500 },
    stack: { type: String, maxlength: 4000 },
    url: { type: String, trim: true, maxlength: 500, default: '' },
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

clientErrorReportSchema.index({ createdAt: -1 });

export const ClientErrorReport = mongoose.model<IClientErrorReportDocument>(
  'ClientErrorReport',
  clientErrorReportSchema,
);
