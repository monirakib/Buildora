import { Schema, model, type Types } from "mongoose";
import { ProductCategory } from "@buildora/shared";

/**
 * One user watching one item on the price sheet.
 *
 * The baseline is the price the next alert is measured from. It starts as the
 * price when the watch was set and moves to the new price each time an alert
 * goes out, so a steady climb alerts at every step rather than once and then
 * never again.
 */
export interface PriceWatchDoc {
  user: Types.ObjectId;
  category: ProductCategory;
  itemLabel: string;
  unit: string;
  /** The sheet's own identity for the item: category plus label, case-free. */
  itemKey: string;
  thresholdPct: number;
  baselineBdt: number;
  baselineAt: Date;
  lastAlertAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const priceWatchSchema = new Schema<PriceWatchDoc>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    category: { type: String, enum: Object.values(ProductCategory), required: true },
    itemLabel: { type: String, required: true, trim: true, maxlength: 120 },
    unit: { type: String, required: true, trim: true, maxlength: 30 },
    itemKey: { type: String, required: true, maxlength: 200 },
    thresholdPct: { type: Number, required: true, min: 1, max: 50 },
    baselineBdt: { type: Number, required: true, min: 0 },
    baselineAt: { type: Date, required: true },
    lastAlertAt: { type: Date },
  },
  { timestamps: true }
);

// One watch per item per user; also the "my watches" query.
priceWatchSchema.index({ user: 1, itemKey: 1 }, { unique: true });
// The check after a price change reads every watch on the items that moved.
priceWatchSchema.index({ itemKey: 1 });

export const PriceWatch = model<PriceWatchDoc>("PriceWatch", priceWatchSchema);
