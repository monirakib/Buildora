import type { Types } from "mongoose";
import { QualityTest } from "../models/QualityTest";

/**
 * The release gate for the quality logbook: a stage with a failed test that
 * the engineer hasn't written a note on can't have its tranche released.
 */

/** Whether this stage has a failed, unresolved quality test. */
export async function hasQualityHold(milestoneId: Types.ObjectId): Promise<boolean> {
  return Boolean(
    await QualityTest.exists({ milestone: milestoneId, passed: false, resolvedAt: null })
  );
}

/** Of these stages, the ones held by a failed test. */
export async function heldStages(contractId: Types.ObjectId): Promise<Set<string>> {
  const ids = await QualityTest.distinct("milestone", {
    buildContract: contractId,
    passed: false,
    resolvedAt: null,
  });
  return new Set(ids.map(String));
}
