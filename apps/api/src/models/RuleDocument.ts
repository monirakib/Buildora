import { Schema, model, Types } from "mongoose";

/**
 * One building-rule document an admin uploaded. Its text lives in RuleChunk,
 * one record per passage.
 */
export interface RuleDocumentDoc {
  title: string;
  authority?: string;
  /** yyyy-mm-dd */
  effectiveDate?: string;
  pageCount: number;
  passageCount: number;
  uploadedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ruleDocumentSchema = new Schema<RuleDocumentDoc>(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    authority: { type: String, trim: true, maxlength: 80 },
    effectiveDate: { type: String },
    pageCount: { type: Number, required: true },
    passageCount: { type: Number, required: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

export const RuleDocument = model<RuleDocumentDoc>("RuleDocument", ruleDocumentSchema);
