import { Schema, model, Types } from "mongoose";

/**
 * "This thing has been paid for." One row per payable item, ever.
 *
 * Every payable on the platform — a concept fee, a design escrow, a structural
 * escrow, a milestone tranche, a marketplace order — is paid exactly once in
 * its life: the statuses only move forward. The handlers that take payment
 * check that status before writing, but a check followed by a write is two
 * steps, and two requests (a double-submitted manual payment, or two gateway
 * sessions opened in two tabs and both paid) can each pass the check before
 * either writes. Both then credit the ledger.
 *
 * This collection closes that gap at the database. Before money is applied the
 * handler inserts `claimKey`, and the unique index lets only one insert
 * succeed; the loser is told the item is already paid. It works the same for
 * the manual form and the gateway, so the two paths cannot both pay one item
 * either. See services/paymentClaims.ts.
 */
export type PaymentClaimSource = "GATEWAY" | "MANUAL";

export interface PaymentClaimDoc {
  /** "<KIND>:<id>", e.g. "MILESTONE:66f1…". */
  claimKey: string;
  source: PaymentClaimSource;
  /** Our tran_id for gateway payments, the payer's reference for manual ones. */
  reference?: string;
  /** Who paid, when a person did (gateway callbacks have no session). */
  claimedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const paymentClaimSchema = new Schema<PaymentClaimDoc>(
  {
    claimKey: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
    source: { type: String, enum: ["GATEWAY", "MANUAL"], required: true },
    reference: { type: String, trim: true, maxlength: 120 },
    claimedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

export const PaymentClaim = model<PaymentClaimDoc>("PaymentClaim", paymentClaimSchema);
