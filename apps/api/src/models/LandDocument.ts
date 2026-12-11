import { Schema, model, type Types } from "mongoose";
import { LandDocKind, LandReadStatus, type LandAreaUnit } from "@buildora/shared";

/**
 * One land paper in a project's vault. `fields` is what the paper says: first
 * filled by the AI reader, then correctable by the owner. Once the owner has
 * corrected anything (`editedByOwner`), a later reading never overwrites it,
 * because the owner holding the paper knows better than a scan.
 *
 * `reminders` records which tax date a reminder was already sent for, so the
 * daily job tells the owner once per receipt rather than once per day.
 */
export interface LandDocumentDoc {
  project: Types.ObjectId;
  uploader: Types.ObjectId;
  kind: LandDocKind;
  title: string;
  fileUrl: string;
  fields: {
    ownerName?: string;
    dagNumber?: string;
    khatianNumber?: string;
    mouza?: string;
    areaValue?: number;
    areaUnit?: LandAreaUnit;
    taxPaidThrough?: string;
  };
  readStatus: LandReadStatus;
  readNote?: string;
  readAt?: Date;
  editedByOwner: boolean;
  reminders: { dueSoonFor?: string; lapsedFor?: string };
  createdAt: Date;
  updatedAt: Date;
}

const AREA_UNITS: LandAreaUnit[] = ["KATHA", "DECIMAL", "BIGHA", "ACRE", "SQFT", "OJUTANGSHO"];

const landDocumentSchema = new Schema<LandDocumentDoc>(
  {
    project: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    uploader: { type: Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, enum: Object.values(LandDocKind), required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    fileUrl: { type: String, required: true, trim: true },
    fields: {
      ownerName: { type: String, trim: true, maxlength: 160 },
      dagNumber: { type: String, trim: true, maxlength: 60 },
      khatianNumber: { type: String, trim: true, maxlength: 60 },
      mouza: { type: String, trim: true, maxlength: 120 },
      areaValue: { type: Number, min: 0 },
      areaUnit: { type: String, enum: AREA_UNITS },
      taxPaidThrough: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    },
    readStatus: {
      type: String,
      enum: Object.values(LandReadStatus),
      default: LandReadStatus.NOT_READ,
    },
    readNote: { type: String, trim: true, maxlength: 300 },
    readAt: { type: Date },
    editedByOwner: { type: Boolean, default: false },
    reminders: {
      dueSoonFor: { type: String },
      lapsedFor: { type: String },
    },
  },
  { timestamps: true }
);

/** A project's vault, newest first. */
landDocumentSchema.index({ project: 1, createdAt: -1 });
/** The daily tax reminder looks at receipts with a date. */
landDocumentSchema.index({ kind: 1, "fields.taxPaidThrough": 1 });

export const LandDocument = model<LandDocumentDoc>("LandDocument", landDocumentSchema);
