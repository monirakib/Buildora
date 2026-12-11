/**
 * The land vault's rules: tax years into dates, names and dag numbers that
 * survive a scan, and the readiness score.
 */
import { describe, expect, it } from "vitest";
import {
  LandDocKind,
  assessLandVault,
  landTaxState,
  namesAgree,
  sameNumber,
  taxPeriodEnd,
  toKatha,
} from "@buildora/shared";

describe("taxPeriodEnd", () => {
  it("ends a financial year on 30 June of the later year", () => {
    expect(taxPeriodEnd("2024-2025")).toBe("2025-06-30");
    expect(taxPeriodEnd("2024-25")).toBe("2025-06-30");
    expect(taxPeriodEnd("২০২৪-২০২৫")).toBe("2025-06-30");
    expect(taxPeriodEnd("2024 – 2025")).toBe("2025-06-30");
  });

  it("ends a Bangla year on 13 April, 594 years on", () => {
    expect(taxPeriodEnd("1431")).toBe("2025-04-13");
    expect(taxPeriodEnd("১৪৩০")).toBe("2024-04-13");
  });

  it("refuses anything ambiguous", () => {
    expect(taxPeriodEnd("2025")).toBeUndefined();
    expect(taxPeriodEnd("2024-2026")).toBeUndefined();
    expect(taxPeriodEnd("paid")).toBeUndefined();
  });
});

describe("landTaxState", () => {
  it("is current, due soon within 30 days, then lapsed", () => {
    expect(landTaxState("2026-06-30", "2026-01-01")).toBe("CURRENT");
    expect(landTaxState("2026-06-30", "2026-06-01")).toBe("DUE_SOON");
    expect(landTaxState("2026-06-30", "2026-06-30")).toBe("DUE_SOON");
    expect(landTaxState("2026-06-30", "2026-07-01")).toBe("LAPSED");
  });
});

describe("matching what a scan says", () => {
  it("treats common spellings of a name as the same", () => {
    expect(namesAgree("Md. Rahim Uddin", "Mohammad Rahim Uddin Ahmed")).toBe(true);
    expect(namesAgree("Karim Hossain", "Rahim Uddin")).toBe(false);
  });

  it("compares dag numbers across Bangla and Western digits", () => {
    expect(sameNumber("দাগ নং ১২৩/৪", "123 / 4")).toBe(true);
    expect(sameNumber("123", "124")).toBe(false);
  });

  it("converts decimals to katha", () => {
    expect(toKatha(4.96, "DECIMAL")).toBeCloseTo(3.0, 1);
    expect(toKatha(1, "BIGHA")).toBe(20);
  });
});

describe("assessLandVault", () => {
  const project = { landAreaKatha: 3, ownerName: "Rahim Uddin" };
  const today = "2026-01-15";

  it("scores an empty vault at zero with every check explained", () => {
    const result = assessLandVault([], project, today);
    expect(result.score).toBe(0);
    expect(result.checks.map((c) => c.status)).toEqual([
      "FAIL",
      "FAIL",
      "FAIL",
      "FAIL",
      "FAIL",
      "UNKNOWN",
      "UNKNOWN",
      "UNKNOWN",
      "UNKNOWN",
    ]);
  });

  it("passes a complete, consistent set", () => {
    const docs = [
      {
        kind: LandDocKind.DEED,
        title: "Deed",
        fields: {
          ownerName: "Md Rahim Uddin",
          dagNumber: "123",
          areaValue: 4.96,
          areaUnit: "DECIMAL" as const,
        },
      },
      { kind: LandDocKind.KHATIAN, title: "Khatian", fields: { dagNumber: "১২৩" } },
      { kind: LandDocKind.MUTATION, title: "Mutation", fields: { ownerName: "Rahim Uddin" } },
      { kind: LandDocKind.TAX_RECEIPT, title: "Receipt", fields: { taxPaidThrough: "2026-06-30" } },
      { kind: LandDocKind.MOUZA_MAP, title: "Map", fields: {} },
    ];
    const result = assessLandVault(docs, project, today);
    expect(result.score).toBe(100);
    expect(result.tax).toEqual({ paidThrough: "2026-06-30", state: "CURRENT" });
  });

  it("flags a different owner, a different area and clashing dag numbers", () => {
    const docs = [
      {
        kind: LandDocKind.DEED,
        title: "Deed",
        fields: {
          ownerName: "Karim Hossain",
          dagNumber: "123",
          areaValue: 5,
          areaUnit: "KATHA" as const,
        },
      },
      { kind: LandDocKind.KHATIAN, title: "Khatian", fields: { dagNumber: "321" } },
    ];
    const byKey = Object.fromEntries(
      assessLandVault(docs, project, today).checks.map((c) => [c.key, c])
    );
    expect(byKey.owner_name!.status).toBe("FAIL");
    expect(byKey.area!.status).toBe("FAIL");
    expect(byKey.dag!.status).toBe("FAIL");
  });

  it("counts only the newest tax receipt", () => {
    const docs = [
      { kind: LandDocKind.TAX_RECEIPT, title: "Old", fields: { taxPaidThrough: "2020-06-30" } },
      { kind: LandDocKind.TAX_RECEIPT, title: "New", fields: { taxPaidThrough: "2026-06-30" } },
    ];
    const tax = assessLandVault(docs, project, today).checks.find((c) => c.key === "tax");
    expect(tax!.status).toBe("PASS");
  });
});
