import { Schema, model, type Types } from "mongoose";

/**
 * A claim the owner made under one of the handover's warranties.
 *
 * Warranties are stored inside the handover without ids, so a claim points
 * at one by its position. That is safe because claims are only possible once
 * the handover is accepted, and an accepted handover can no longer be edited,
 * so the list never moves. The item, provider and expiry are copied in as
 * well, so the claim still reads correctly on its own.
 */
export interface WarrantyClaimDoc {
  project: Types.ObjectId;
  owner: Types.ObjectId;
  warrantyIndex: number;
  item: string;
  provider: string;
  expiresAt: string;
  description: string;
  photoUrls: string[];
  sentToEmail?: string;
  notifiedContractor: boolean;
  status: "OPEN" | "RESOLVED";
  resolutionNote?: string;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const warrantyClaimSchema = new Schema<WarrantyClaimDoc>(
  {
    project: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
    warrantyIndex: { type: Number, required: true, min: 0 },
    item: { type: String, required: true, trim: true, maxlength: 160 },
    provider: { type: String, required: true, trim: true, maxlength: 160 },
    expiresAt: { type: String, required: true },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    photoUrls: { type: [String], default: [] },
    sentToEmail: { type: String, trim: true, lowercase: true },
    notifiedContractor: { type: Boolean, default: false },
    status: { type: String, enum: ["OPEN", "RESOLVED"], default: "OPEN" },
    resolutionNote: { type: String, trim: true, maxlength: 1000 },
    resolvedAt: { type: Date },
  },
  { timestamps: true }
);

warrantyClaimSchema.index({ project: 1, createdAt: -1 });

export const WarrantyClaim = model<WarrantyClaimDoc>("WarrantyClaim", warrantyClaimSchema);
