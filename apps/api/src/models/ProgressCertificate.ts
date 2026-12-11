import { Schema, model, type Types } from "mongoose";

/**
 * A progress certificate the owner issued, usually for a bank.
 *
 * The statement itself is kept as the exact JSON text that was sealed
 * (`snapshotJson`) rather than as nested fields. The seal is an HMAC over
 * that text, and keeping the text means there's no question of key order or
 * date formatting changing between the day it was sealed and the day it is
 * checked: the bytes that were signed are the bytes that get verified.
 *
 * Nothing here is ever edited after issue. Revoking only sets `revokedAt`,
 * which the seal deliberately doesn't cover, so a revoked certificate still
 * proves what it said at the time.
 */
export interface ProgressCertificateDoc {
  project: Types.ObjectId;
  issuedBy: Types.ObjectId;
  /** The unguessable code in the QR link. */
  code: string;
  issuedAt: Date;
  snapshotJson: string;
  seal: { v: string; tag: string };
  revokedAt?: Date;
  sentTo: { email: string; at: Date }[];
  createdAt: Date;
  updatedAt: Date;
}

const certificateSchema = new Schema<ProgressCertificateDoc>(
  {
    project: { type: Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    issuedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    code: { type: String, required: true, unique: true },
    issuedAt: { type: Date, required: true },
    snapshotJson: { type: String, required: true, maxlength: 200_000 },
    seal: {
      v: { type: String, required: true },
      tag: { type: String, required: true },
    },
    revokedAt: { type: Date },
    sentTo: {
      type: [
        {
          email: { type: String, required: true, trim: true, lowercase: true },
          at: { type: Date, required: true },
        },
      ],
      default: [],
      _id: false,
    },
  },
  { timestamps: true }
);

export const ProgressCertificate = model<ProgressCertificateDoc>(
  "ProgressCertificate",
  certificateSchema
);
