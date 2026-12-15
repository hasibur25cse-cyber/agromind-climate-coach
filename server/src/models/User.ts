import mongoose, { Document, Schema, Types } from 'mongoose';
import bcrypt from 'bcryptjs';
import { IUser, UserRole, SupportedLanguage } from '@agromind/shared';

export interface IUserDocument extends Omit<IUser, 'id' | '_id'>, Document {
  _id: Types.ObjectId;
  /**
   * True after an admin password reset: the account is on a server-generated
   * temporary password and the client must force a password change before
   * normal use. Cleared by POST /api/auth/change-password. Declared here
   * (server-side) rather than in @agromind/shared so this track stays
   * server-only; the JSON shape carries it either way.
   */
  mustChangePassword: boolean;
  /** Incremented on password change/reset; tokens carry it as `tv` and
   * authenticate rejects mismatches, revoking already-issued tokens. */
  tokenVersion: number;
  comparePassword(candidate: string): Promise<boolean>;
}

const userSchema = new Schema<IUserDocument>(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email address'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
      select: false,
    },
    role: {
      type: String,
      enum: ['farmer', 'officer', 'admin'] as UserRole[],
      default: 'farmer',
      index: true,
    },
    language: {
      type: String,
      enum: ['bn', 'en'] as SupportedLanguage[],
      default: 'bn',
    },
    phone: {
      type: String,
      trim: true,
    },
    district: {
      type: String,
      trim: true,
    },
    consent: {
      dataProcessing: {
        type: Boolean,
        required: [true, 'Explicit consent for data processing is required'],
      },
      acceptedAt: {
        type: Date,
        default: Date.now,
      },
    },
    officerApproved: {
      type: Boolean,
      default: false,
    },
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: any) {
        ret.id = ret._id?.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        // Legacy documents predate the field; login/me responses must always
        // carry an explicit boolean so the client can decide whether to
        // force a password change (absent would read as undefined).
        ret.mustChangePassword = ret.mustChangePassword ?? false;
        delete ret.tokenVersion;
        return ret;
      },
    },
  },
);

userSchema.methods.comparePassword = async function (candidate: string): Promise<boolean> {
  return bcrypt.compare(candidate, this.passwordHash);
};

export const User = mongoose.model<IUserDocument>('User', userSchema);