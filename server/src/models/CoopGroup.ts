import mongoose, { Document, Schema, Types } from 'mongoose';

/**
 * Cooperative group (Round 4, Track D point 9) — deliberately minimal:
 * a name, a district, the creator, a member list, and one shared plan
 * note the creator can edit. No chat, no roles beyond creator/member,
 * no money handling.
 */
export interface ICoopGroupDocument extends Document {
  _id: Types.ObjectId;
  name: string;
  district: string;
  creator: Types.ObjectId;
  members: Types.ObjectId[];
  planNote: string;
  createdAt: Date;
  updatedAt: Date;
}

const coopGroupSchema = new Schema<ICoopGroupDocument>(
  {
    name: { type: String, required: [true, 'Group name is required'], trim: true, maxlength: 80 },
    district: { type: String, required: [true, 'District is required'], trim: true, index: true },
    creator: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    members: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    planNote: { type: String, trim: true, maxlength: 1000, default: '' },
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

export const CoopGroup = mongoose.model<ICoopGroupDocument>('CoopGroup', coopGroupSchema);
