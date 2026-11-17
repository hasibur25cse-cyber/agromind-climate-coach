import mongoose, { Document, Schema, Types } from 'mongoose';
import { IAuditLog } from '@agromind/shared';

export interface IAuditLogDocument extends Omit<IAuditLog, 'id' | '_id'>, Document {
  _id: Types.ObjectId;
}

const auditLogSchema = new Schema<IAuditLogDocument>(
  {
    actor: {
      type: String,
      required: [true, 'Actor ID or identifier is required'],
      index: true,
    },
    action: {
      type: String,
      required: [true, 'Action name is required'],
      index: true,
    },
    entity: {
      type: String,
      required: [true, 'Target entity is required'],
      index: true,
    },
    entityId: {
      type: String,
      index: true,
    },
    meta: {
      type: Schema.Types.Mixed,
    },
    at: {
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

auditLogSchema.index({ entity: 1, entityId: 1 });
auditLogSchema.index({ actor: 1, at: -1 });

export const AuditLog = mongoose.model<IAuditLogDocument>('AuditLog', auditLogSchema);