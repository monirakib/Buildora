/**
 * The pass rules of the quality logbook, written out in packages/shared
 * (judgeQualityTest). Pure sums: no database, no network.
 */
import { describe, expect, it } from "vitest";
import { QualityTestKind, judgeQualityTest } from "@buildora/shared";

describe("judgeQualityTest", () => {
  it("passes a slump inside the specified range and fails one outside it", () => {
    const spec = { slumpMinMm: 75, slumpMaxMm: 100 };
    expect(judgeQualityTest(QualityTestKind.SLUMP, [90], spec)?.passed).toBe(true);
    expect(judgeQualityTest(QualityTestKind.SLUMP, [140], spec)).toEqual({
      passed: false,
      reason: "Slump 140 mm is above the 75-100 mm specified",
    });
  });

  it("expects about two thirds of the design strength at 7 days", () => {
    const spec = { designStrengthMpa: 25 };
    // 16.4 is 66% of 25: fine. 14 is 56%: an early warning.
    expect(judgeQualityTest(QualityTestKind.STRENGTH_7, [16, 16.5, 16.7], spec)?.passed).toBe(true);
    expect(judgeQualityTest(QualityTestKind.STRENGTH_7, [14, 14, 14], spec)?.passed).toBe(false);
  });

  it("applies both halves of the 28-day rule", () => {
    const spec = { designStrengthMpa: 25 };
    expect(judgeQualityTest(QualityTestKind.STRENGTH_28, [26, 27, 25.5], spec)?.passed).toBe(true);
    // Average 24.3: below 25.
    expect(judgeQualityTest(QualityTestKind.STRENGTH_28, [24, 24, 25], spec)?.passed).toBe(false);
    // Average 26.3 is fine, but one specimen at 21 is under 25 - 3.5.
    expect(judgeQualityTest(QualityTestKind.STRENGTH_28, [29, 29, 21], spec)).toEqual({
      passed: false,
      reason: "One specimen broke at 21 MPa, under the 21.5 MPa any single result must reach",
    });
    // Over 35 MPa the allowance is 10% instead: 40 allows 36, not 36.5.
    expect(
      judgeQualityTest(QualityTestKind.STRENGTH_28, [42, 42, 36.2], { designStrengthMpa: 40 })
        ?.passed
    ).toBe(true);
  });

  it("fails cover when any reading is under the requirement", () => {
    const spec = { requiredCoverMm: 40 };
    expect(judgeQualityTest(QualityTestKind.REBAR_COVER, [45, 42, 40], spec)?.passed).toBe(true);
    expect(judgeQualityTest(QualityTestKind.REBAR_COVER, [45, 32, 41], spec)?.passed).toBe(false);
  });

  it("can't judge without the spec for its kind", () => {
    expect(judgeQualityTest(QualityTestKind.STRENGTH_28, [25], {})).toBeUndefined();
    expect(
      judgeQualityTest(QualityTestKind.SLUMP, [80], { slumpMinMm: 100, slumpMaxMm: 75 })
    ).toBeUndefined();
    expect(
      judgeQualityTest(QualityTestKind.REBAR_COVER, [], { requiredCoverMm: 40 })
    ).toBeUndefined();
  });
});
