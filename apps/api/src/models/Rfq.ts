import { Schema, model, type Types } from "mongoose";
import { ProductCategory, RfqStatus } from "@buildora/shared";

/**
 * A buyer's request for quotes: a list of materials for one project, sent to
 * the verified suppliers within `radiusKm` of the plot. The quotes live in
 * RfqQuote and stay sealed until `deadlineAt`.
 */
export interface RfqItemDoc {
  id: string;
  category: ProductCategory;
  description: string;
  quantity: number;
  unit: string;
}

export interface RfqDoc {
  buyer: Types.ObjectId;
  project: Types.ObjectId;
  title: string;
  items: RfqItemDoc[];
  radiusKm: number;
  deadlineAt: Date;
  deliveryAddress: string;
  phone: string;
  note?: string;
  status: RfqStatus;
  /** The suppliers it was sent to, fixed when it was posted. */
  invited: Types.ObjectId[];
  awardedQuote?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const itemSchema = new Schema<RfqItemDoc>(
  {
    // A short id of our own, so a quote line can point at an item.
    id: { type: String, required: true },
    category: { type: String, enum: Object.values(ProductCategory), required: true },
    description: { type: String, required: true, trim: true, maxlength: 120 },
    quantity: { type: Number, required: true, min: 0.01, max: 1_000_000 },
    unit: { type: String, required: true, trim: true, maxlength: 20 },
  },
  { _id: false }
);

const rfqSchema = new Schema<RfqDoc>(
  {
    buyer: { type: Schema.Types.ObjectId, ref: "User", required: true },
    project: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    items: { type: [itemSchema], required: true },
    radiusKm: { type: Number, required: true, min: 1, max: 100 },
    deadlineAt: { type: Date, required: true },
    deliveryAddress: { type: String, required: true, trim: true, maxlength: 300 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    note: { type: String, trim: true, maxlength: 1000 },
    status: { type: String, enum: Object.values(RfqStatus), default: RfqStatus.OPEN },
    invited: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: [] },
    awardedQuote: { type: Schema.Types.ObjectId, ref: "RfqQuote" },
  },
  { timestamps: true }
);

// "My requests" for a buyer, and "requests sent to me" for a supplier.
rfqSchema.index({ buyer: 1, createdAt: -1 });
rfqSchema.index({ invited: 1, createdAt: -1 });

export const Rfq = model<RfqDoc>("Rfq", rfqSchema);
