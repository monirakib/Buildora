/** When a warranty or a maintenance job counts as running out or due. */
import { describe, expect, it } from "vitest";
import { maintenanceState, warrantyState } from "@buildora/shared";

describe("warrantyState", () => {
  it("is active, then expiring within 30 days, then expired", () => {
    expect(warrantyState("2027-01-01", "2026-06-01")).toBe("ACTIVE");
    expect(warrantyState("2027-01-01", "2026-12-15")).toBe("EXPIRING");
    expect(warrantyState("2027-01-01", "2027-01-01")).toBe("EXPIRING");
    expect(warrantyState("2027-01-01", "2027-01-02")).toBe("EXPIRED");
  });
});

describe("maintenanceState", () => {
  it("is fine, then due within a week, then overdue", () => {
    expect(maintenanceState("2026-05-31", "2026-05-01")).toBe("OK");
    expect(maintenanceState("2026-05-31", "2026-05-25")).toBe("DUE_SOON");
    expect(maintenanceState("2026-05-31", "2026-06-01")).toBe("OVERDUE");
  });
});
