import { Schema, model, Types } from "mongoose";

/**
 * One client-supplied `Idempotency-Key`, and what the request carrying it
 * answered.
 *
 * The protection against a double-clicked "Place order" or a "Submit bid"
 * retried over a flaky connection. The browser sends the same key for every
 * attempt at one action; the first attempt runs and its response is kept here,
 * and every repeat gets that stored response back instead of running again.
 * See middleware/idempotency.ts for the flow.
 *
 * The unique index is what makes it safe under concurrency: two requests that
 * arrive in the same millisecond both try to insert, and MongoDB lets exactly
 * one of them win. Everything else is bookkeeping around that one fact.
 */
export type IdempotencyState = "PENDING" | "DONE";

export interface IdempotencyKeyDoc {
  user: Types.ObjectId;
  /** Which action the key belongs to, e.g. "cart-checkout" — keys are per action. */
  scope: string;
  key: string;
  /** SHA-256 of the request, so one key can't be reused for a different body. */
  requestHash: string;
  state: IdempotencyState;
  /**
   * The stored answer, once there is one. Kept as the exact JSON text that was
   * sent rather than as a document: BSON turns every `undefined` field into
   * `null`, and a replay should be indistinguishable from the original.
   */
  status?: number;
  bodyJson?: string;
  createdAt: Date;
  updatedAt: Date;
}

const idempotencyKeySchema = new Schema<IdempotencyKeyDoc>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    scope: { type: String, required: true, maxlength: 60 },
    key: { type: String, required: true, maxlength: 128 },
    requestHash: { type: String, required: true },
    state: { type: String, enum: ["PENDING", "DONE"], required: true, default: "PENDING" },
    status: { type: Number },
    bodyJson: { type: String },
  },
  { timestamps: true }
);

/** The guard itself: one record per user, per action, per key. */
idempotencyKeySchema.index({ user: 1, scope: 1, key: 1 }, { unique: true });

/**
 * A day is far longer than any retry, and short enough that the collection
 * stays small. MongoDB's TTL monitor deletes expired records on its own.
 */
idempotencyKeySchema.index({ createdAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

export const IdempotencyKey = model<IdempotencyKeyDoc>("IdempotencyKey", idempotencyKeySchema);
