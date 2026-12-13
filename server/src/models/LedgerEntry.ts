import mongoose, { Document, Schema, Types } from 'mongoose';

// Full cost/income category set (fix track D, issue 7). 'sale' is kept as
// the crop-sale income category so existing entries stay valid.
export const LEDGER_EXPENSE_CATEGORIES = [
  'land_preparation',
  'ploughing',
  'seed',
  'fertilizer',
  'pesticide',
  'irrigation',
  'labour',
  'transport',
  'land_rent',
  'other',
] as const;

export const LEDGER_INCOME_CATEGORIES = ['sale', 'straw_sale', 'other'] as const;

export const LEDGER_ALL_CATEGORIES = [
  ...LEDGER_EXPENSE_CATEGORIES,
  'sale',
  'straw_sale',
] as const;

export type LedgerEntryType = 'expense' | 'income';
export type LedgerExpenseCategory = (typeof LEDGER_EXPENSE_CATEGORIES)[number];
export type LedgerIncomeCategory = (typeof LEDGER_INCOME_CATEGORIES)[number];
export type LedgerCategory = LedgerExpenseCategory | LedgerIncomeCategory;

export interface ILedgerEntryDocument extends Document {
  _id: Types.ObjectId;
  farm: Types.ObjectId;
  cropKey?: string;
  type: LedgerEntryType;
  category: LedgerCategory;
  amountTk: number;
  date: Date;
  note?: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

// Farm expense–income ledger (খরচ-আয় হিসাব): only amounts the farmer
// entered themselves are stored — no estimated or seeded figures anywhere.
const ledgerEntrySchema = new Schema<ILedgerEntryDocument>(
  {
    farm: {
      type: Schema.Types.ObjectId,
      ref: 'Farm',
      required: [true, 'Farm reference is required'],
      index: true,
    },
    cropKey: {
      type: String,
      trim: true,
      maxlength: 80,
    },
    type: {
      type: String,
      enum: ['expense', 'income'],
      required: [true, 'Entry type is required'],
    },
    category: {
      type: String,
      enum: [...LEDGER_ALL_CATEGORIES],
      required: [true, 'Category is required'],
    },
    amountTk: {
      type: Number,
      required: [true, 'Amount is required'],
      min: [0.01, 'Amount must be positive'],
      max: [100_000_000, 'Amount is too large'],
    },
    date: {
      type: Date,
      required: [true, 'Entry date is required'],
      default: Date.now,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Creator reference is required'],
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: any) {
        ret.id = ret._id?.toString();
        ret.farm = ret.farm?.toString();
        ret.createdBy = ret.createdBy?.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

ledgerEntrySchema.index({ farm: 1, date: -1 });

export const LedgerEntry = mongoose.model<ILedgerEntryDocument>('LedgerEntry', ledgerEntrySchema);
