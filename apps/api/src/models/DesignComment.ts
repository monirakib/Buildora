import { Schema, model, Types } from "mongoose";

/**
 * A note pinned on the 3D design. Kept apart from `StudioDesign` on purpose:
 * the architect's autosave rewrites the whole design, which would wipe a note
 * the owner added a moment earlier.
 */
export interface DesignCommentDoc {
  project: Types.ObjectId;
  floorId: string;
  /** Plan coordinates in feet, the same ones the studio draws in. */
  x: number;
  z: number;
  roomName?: string;
  text: string;
  author: Types.ObjectId;
  resolved: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const designCommentSchema = new Schema<DesignCommentDoc>(
  {
    project: { type: Schema.Types.ObjectId, ref: "Project", required: true },
    floorId: { type: String, required: true, maxlength: 40 },
    x: { type: Number, required: true },
    z: { type: Number, required: true },
    roomName: { type: String, trim: true, maxlength: 80 },
    text: { type: String, required: true, trim: true, maxlength: 500 },
    author: { type: Schema.Types.ObjectId, ref: "User", required: true },
    resolved: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// The one query: every note on a project, oldest first.
designCommentSchema.index({ project: 1, createdAt: 1 });

export const DesignComment = model<DesignCommentDoc>("DesignComment", designCommentSchema);
