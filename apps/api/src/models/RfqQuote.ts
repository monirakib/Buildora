import { Schema, model, type Types } from "mongoose";
import { QuoteStatus } from "@buildora/shared";

/** One supplier's sealed answer to an RFQ. One per supplier per RFQ. */
export interface RfqQuoteLineDoc {
  itemId: string;
  /** The supplier's own listing that gets ordered if this quote wins. */
  product: Types.ObjectId;
  quantity: number;
  unitPriceBdt: number;
}

export interface RfqQuoteDoc {
  rfq: Types.ObjectId;
  supplier: Types.ObjectId;
  lines: RfqQuoteLineDoc[];
  totalBdt: number;
  deliveryDays: number;
  note?: string;
  status: QuoteStatus;
  createdAt: Date;
  updatedAt: Date;
}

const lineSchema = new Schema<RfqQuoteLineDoc>(
  {
    itemId: { type: String, required: true },
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    quantity: { type: Number, required: true, min: 1, max: 100_000 },
    unitPriceBdt: { type: Number, required: true, min: 0.01, max: 10_000_000 },
  },
  { _id: false }
);

const rfqQuoteSchema = new Schema<RfqQuoteDoc>(
  {
    rfq: { type: Schema.Types.ObjectId, ref: "Rfq", required: true },
    supplier: { type: Schema.Types.ObjectId, ref: "User", required: true },
    lines: { type: [lineSchema], required: true },
    totalBdt: { type: Number, required: true, min: 0 },
    deliveryDays: { type: Number, required: true, min: 0, max: 60 },
    note: { type: String, trim: true, maxlength: 1000 },
    status: { type: String, enum: Object.values(QuoteStatus), default: QuoteStatus.SUBMITTED },
  },
  { timestamps: true }
);

rfqQuoteSchema.index({ rfq: 1, supplier: 1 }, { unique: true });

export const RfqQuote = model<RfqQuoteDoc>("RfqQuote", rfqQuoteSchema);
