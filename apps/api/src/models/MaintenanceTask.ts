import { Schema, model, type Types } from "mongoose";

/**
 * One recurring maintenance job on a handed-over building: tank cleaning,
 * the pre-monsoon roof check. Marking it done moves `nextDueAt` on by its
 * interval. `remindedFor` holds the due date a reminder was already sent
 * for, so the daily job sends one reminder per due date.
 */
export interface MaintenanceTaskDoc {
  project: Types.ObjectId;
  /** The default checklist entry it came from; unset for the owner's own jobs. */
  templateKey?: string;
  title: string;
  note?: string;
  intervalMonths: number;
  lastDoneAt?: string;
  nextDueAt: string;
  remindedFor?: string;
  createdAt: Date;
  updatedAt: Date;
}

const maintenanceTaskSchema = new Schema<MaintenanceTaskDoc>(
  {
    project: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    templateKey: { type: String, trim: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    note: { type: String, trim: true, maxlength: 400 },
    intervalMonths: { type: Number, required: true, min: 1, max: 120 },
    lastDoneAt: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    nextDueAt: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    remindedFor: { type: String },
  },
  { timestamps: true }
);

/** A project's checklist, soonest first. */
maintenanceTaskSchema.index({ project: 1, nextDueAt: 1 });
/** The daily reminder looks for jobs falling due. */
maintenanceTaskSchema.index({ nextDueAt: 1 });

export const MaintenanceTask = model<MaintenanceTaskDoc>("MaintenanceTask", maintenanceTaskSchema);
