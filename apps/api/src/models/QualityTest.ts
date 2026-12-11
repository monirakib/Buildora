import { Schema, model, type Types } from "mongoose";
import { QualityTestKind } from "@buildora/shared";

/**
 * One entry in a build's quality logbook: a slump, strength or cover test the
 * engineer recorded against a stage. `passed` and `reason` are worked out on
 * the server from the readings and the spec (judgeQualityTest), never typed in.
 *
 * A failed test stays a failed test. What changes is `resolution`: the
 * engineer's note on what was done (cores taken, member recast, accepted on a
 * structural check). Until there is one, the stage's tranche is held.
 */
export interface QualityTestDoc {
  buildContract: Types.ObjectId;
  project: Types.ObjectId;
  milestone: Types.ObjectId;
  kind: QualityTestKind;
  element: string;
  testedOn: string;
  readings: number[];
  designStrengthMpa?: number;
  slumpMinMm?: number;
  slumpMaxMm?: number;
  requiredCoverMm?: number;
  labName?: string;
  reportUrl?: string;
  passed: boolean;
  reason: string;
  recordedBy: Types.ObjectId;
  resolutionNote?: string;
  resolvedAt?: Date;
  resolvedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const qualityTestSchema = new Schema<QualityTestDoc>(
  {
    buildContract: { type: Schema.Types.ObjectId, ref: "BuildContract", required: true },
    project: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    milestone: { type: Schema.Types.ObjectId, ref: "Milestone", required: true },
    kind: { type: String, enum: Object.values(QualityTestKind), required: true },
    element: { type: String, required: true, trim: true, maxlength: 160 },
    testedOn: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    readings: { type: [Number], required: true },
    designStrengthMpa: { type: Number, min: 0 },
    slumpMinMm: { type: Number, min: 0 },
    slumpMaxMm: { type: Number, min: 0 },
    requiredCoverMm: { type: Number, min: 0 },
    labName: { type: String, trim: true, maxlength: 120 },
    reportUrl: { type: String, trim: true, maxlength: 500 },
    passed: { type: Boolean, required: true },
    reason: { type: String, required: true, maxlength: 300 },
    recordedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    resolutionNote: { type: String, trim: true, maxlength: 1000 },
    resolvedAt: { type: Date },
    resolvedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

qualityTestSchema.index({ buildContract: 1, testedOn: -1 });
// The release check: "any unresolved failure on this stage?"
qualityTestSchema.index({ milestone: 1, passed: 1 });

export const QualityTest = model<QualityTestDoc>("QualityTest", qualityTestSchema);
