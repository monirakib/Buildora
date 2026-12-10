import { Schema, model, Types } from "mongoose";

/**
 * One outstanding "choose a new password" link.
 *
 * Built the same way as an email confirmation link (see EmailVerification): the
 * mailed token is 32 random bytes, only its SHA-256 hash is stored so a leaked
 * database cannot be used to take over accounts, and MongoDB deletes the row by
 * itself once `expiresAt` passes.
 */
export interface PasswordResetDoc {
  user: Types.ObjectId;
  /** SHA-256 of the token that went out in the link, hex-encoded. */
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
}

const passwordResetSchema = new Schema<PasswordResetDoc>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    // `expires: 0` makes this a TTL index: the document is deleted when the clock
    // passes the stored date.
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const PasswordReset = model<PasswordResetDoc>("PasswordReset", passwordResetSchema);
