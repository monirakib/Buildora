import { Schema, model } from "mongoose";
import { BD_ALL_DISTRICTS, LandUse } from "@buildora/shared";

/**
 * One zone record: which locality or district it covers, who approves building
 * plans there, and the building limits where they are known. Admin-editable —
 * the checker reads these from the database, never from hardcoded tables.
 */
export interface DapZoneDoc {
  areaName: string;
  zoneCode: string;
  district?: string;
  authority?: string;
  // The limits are optional: a record with none means "not on record".
  landUse?: LandUse;
  /** Maximum floor-area ratio allowed on a plot. */
  maxFar?: number;
  /** Maximum ground coverage as a percentage of the plot. */
  maxGroundCoveragePct?: number;
  maxFloors?: number;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const dapZoneSchema = new Schema<DapZoneDoc>(
  {
    areaName: { type: String, required: true, trim: true, maxlength: 80, index: true },
    zoneCode: { type: String, required: true, trim: true, maxlength: 30 },
    district: { type: String, enum: [...BD_ALL_DISTRICTS], index: true },
    authority: { type: String, trim: true, maxlength: 120 },
    landUse: { type: String, enum: Object.values(LandUse) },
    maxFar: { type: Number, min: 0 },
    maxGroundCoveragePct: { type: Number, min: 0, max: 100 },
    maxFloors: { type: Number, min: 1, max: 100 },
    notes: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true }
);

export const DapZone = model<DapZoneDoc>("DapZone", dapZoneSchema);
