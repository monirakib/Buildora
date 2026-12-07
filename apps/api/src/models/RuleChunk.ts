import { Schema, model, Types } from "mongoose";

/**
 * One passage of a rule document, with its embedding: a list of numbers that
 * places the passage near others of similar meaning.
 */
export interface RuleChunkDoc {
  document: Types.ObjectId;
  /** The page it came from, so an answer can cite it. */
  page: number;
  text: string;
  embedding: number[];
}

const ruleChunkSchema = new Schema<RuleChunkDoc>({
  document: { type: Schema.Types.ObjectId, ref: "RuleDocument", required: true, index: true },
  page: { type: Number, required: true },
  text: { type: String, required: true },
  embedding: { type: [Number], required: true },
});

export const RuleChunk = model<RuleChunkDoc>("RuleChunk", ruleChunkSchema);
