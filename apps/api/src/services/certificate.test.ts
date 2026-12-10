/**
 * The comparison behind a certificate check: paid stages must still be paid
 * for the same amount, and stages paid since issue count as progress.
 */
import { describe, expect, it } from "vitest";
import { MilestoneStatus, compareWithLedger, type CertificateStage } from "@buildora/shared";

function stage(order: number, status: MilestoneStatus, paid = 0): CertificateStage {
  return {
    order,
    title: `Stage ${order}`,
    status,
    amountBdt: 1000,
    releasedAmountBdt: paid,
  };
}

describe("compareWithLedger", () => {
  const issued = [
    stage(1, MilestoneStatus.RELEASED, 1000),
    stage(2, MilestoneStatus.FUNDED),
    stage(3, MilestoneStatus.PENDING),
  ];

  it("agrees when nothing has changed", () => {
    expect(compareWithLedger(issued, issued)).toEqual({
      agrees: true,
      releasedSince: 0,
      problems: [],
    });
  });

  it("counts stages paid since issue as progress, not a problem", () => {
    const now = [
      stage(1, MilestoneStatus.RELEASED, 1000),
      stage(2, MilestoneStatus.RELEASED, 1000),
      stage(3, MilestoneStatus.FUNDED),
    ];
    expect(compareWithLedger(issued, now)).toEqual({
      agrees: true,
      releasedSince: 1,
      problems: [],
    });
  });

  it("flags a paid stage that the ledger no longer shows paid", () => {
    const now = [stage(1, MilestoneStatus.FUNDED), ...issued.slice(1)];
    const result = compareWithLedger(issued, now);
    expect(result.agrees).toBe(false);
    expect(result.problems[0]).toMatch(/no longer shows it paid/);
  });

  it("flags a paid stage whose amount changed", () => {
    const now = [stage(1, MilestoneStatus.RELEASED, 900), ...issued.slice(1)];
    const result = compareWithLedger(issued, now);
    expect(result.agrees).toBe(false);
    expect(result.problems[0]).toMatch(/1000 BDT.*900 BDT/);
  });

  it("flags a paid stage that has disappeared", () => {
    const result = compareWithLedger(issued, issued.slice(1));
    expect(result.agrees).toBe(false);
    expect(result.problems[0]).toMatch(/no longer on the schedule/);
  });
});
