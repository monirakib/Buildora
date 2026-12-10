import { QualityTestKind } from "./enums";

/**
 * The concrete and steel quality logbook: slump, 7- and 28-day strength and
 * rebar cover, each judged against what the design asks for. A failed test
 * holds the stage's tranche until the engineer writes what was done about it.
 *
 * The pass rules are plain and written out here so anyone can check them:
 *
 * - Slump: the reading (or the average of several) inside the range the
 *   engineer specified, e.g. 75-100 mm.
 * - 7-day strength: the average at least 65% of the design strength. Concrete
 *   usually reaches about two thirds of its 28-day strength in a week, so a
 *   lower figure is an early warning, not proof of failure.
 * - 28-day strength: the ACI 318 acceptance rule, which BNBC follows. The
 *   average of the set reaches the design strength, and no single specimen is
 *   more than 3.5 MPa below it (10% below, for concrete over 35 MPa).
 * - Rebar cover: every reading at least the cover the drawing requires.
 */

export const SEVEN_DAY_SHARE = 0.65;
export const MAX_QUALITY_READINGS = 12;

export const QUALITY_TEST_LABELS: Record<QualityTestKind, string> = {
  [QualityTestKind.SLUMP]: "Slump test",
  [QualityTestKind.STRENGTH_7]: "7-day strength",
  [QualityTestKind.STRENGTH_28]: "28-day strength",
  [QualityTestKind.REBAR_COVER]: "Rebar cover",
};

/** What a test is measured against. Only the fields for its kind are used. */
export interface QualitySpec {
  /** Design (characteristic) strength, MPa: the strength tests. */
  designStrengthMpa?: number;
  /** Specified slump range, mm. */
  slumpMinMm?: number;
  slumpMaxMm?: number;
  /** Minimum concrete cover the drawing requires, mm. */
  requiredCoverMm?: number;
}

export interface QualityTestInput extends QualitySpec {
  milestoneId: string;
  kind: QualityTestKind;
  /** Which part of the building, e.g. "First floor slab, grid A1-C4". */
  element: string;
  /** "YYYY-MM-DD" */
  testedOn: string;
  /** Slump in mm, strength in MPa, cover in mm. */
  readings: number[];
  labName?: string;
  reportUrl?: string;
}

export interface QualityTest extends QualityTestInput {
  id: string;
  milestoneTitle: string;
  passed: boolean;
  /** One sentence on why it passed or failed, with the figures. */
  reason: string;
  recordedBy: { id: string; name: string };
  /** The engineer's note on a failed test: what was done about it. */
  resolution?: { note: string; at: string; by: { id: string; name: string } };
  /** Failed and not yet resolved: the stage's tranche is held. */
  blocking: boolean;
  createdAt: string;
}

const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const oneDp = (n: number) => Math.round(n * 10) / 10;

/**
 * Judges a test against its spec. Returns undefined when the spec needed for
 * this kind of test is missing.
 */
export function judgeQualityTest(
  kind: QualityTestKind,
  readings: number[],
  spec: QualitySpec
): { passed: boolean; reason: string } | undefined {
  if (readings.length === 0) return undefined;
  const avg = oneDp(average(readings));
  const low = Math.min(...readings);

  switch (kind) {
    case QualityTestKind.SLUMP: {
      const { slumpMinMm: min, slumpMaxMm: max } = spec;
      if (min === undefined || max === undefined || min > max) return undefined;
      if (avg < min)
        return { passed: false, reason: `Slump ${avg} mm is below the ${min}-${max} mm specified` };
      if (avg > max)
        return { passed: false, reason: `Slump ${avg} mm is above the ${min}-${max} mm specified` };
      return { passed: true, reason: `Slump ${avg} mm, within the ${min}-${max} mm specified` };
    }
    case QualityTestKind.STRENGTH_7: {
      const design = spec.designStrengthMpa;
      if (!design) return undefined;
      const share = Math.round((avg / design) * 100);
      const expected = Math.round(SEVEN_DAY_SHARE * 100);
      return avg >= SEVEN_DAY_SHARE * design
        ? {
            passed: true,
            reason: `7-day average ${avg} MPa is ${share}% of the ${design} MPa design strength (${expected}% expected)`,
          }
        : {
            passed: false,
            reason: `7-day average ${avg} MPa is only ${share}% of the ${design} MPa design strength (${expected}% expected)`,
          };
    }
    case QualityTestKind.STRENGTH_28: {
      const design = spec.designStrengthMpa;
      if (!design) return undefined;
      const floor = oneDp(design > 35 ? design * 0.9 : design - 3.5);
      if (avg < design) {
        return {
          passed: false,
          reason: `28-day average ${avg} MPa is below the ${design} MPa design strength`,
        };
      }
      if (low < floor) {
        return {
          passed: false,
          reason: `One specimen broke at ${low} MPa, under the ${floor} MPa any single result must reach`,
        };
      }
      return {
        passed: true,
        reason: `28-day average ${avg} MPa meets the ${design} MPa design strength; lowest specimen ${low} MPa`,
      };
    }
    case QualityTestKind.REBAR_COVER: {
      const required = spec.requiredCoverMm;
      if (!required) return undefined;
      return low >= required
        ? { passed: true, reason: `Thinnest cover ${low} mm, at least the ${required} mm required` }
        : {
            passed: false,
            reason: `Thinnest cover ${low} mm is under the ${required} mm required`,
          };
    }
  }
}
