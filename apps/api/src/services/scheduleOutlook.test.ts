/**
 * The schedule outlook's sums: where each stage stands, the projected
 * handover date and the rain warnings. Plain data in, plain data out; no
 * database and no weather service.
 */
import { describe, expect, it } from "vitest";
import { MilestoneStatus, type WeatherForecastDay } from "@buildora/shared";
import { buildOutlook, type OutlookInput, type OutlookMilestone } from "./scheduleOutlook";

const START = "2026-01-01";

function input(milestones: OutlookMilestone[], extra: Partial<OutlookInput> = {}): OutlookInput {
  return {
    today: "2026-02-20",
    contractStart: START,
    milestones,
    forecast: [],
    diaryDaysLogged: 0,
    rainDaysLogged: 0,
    hasPlotPin: true,
    forecastAvailable: true,
    ...extra,
  };
}

const stage = (
  order: number,
  status: MilestoneStatus,
  targetDate?: string,
  finishedDate?: string,
  title = `Stage ${order}`
): OutlookMilestone => ({ id: `m${order}`, order, title, status, targetDate, finishedDate });

const day = (date: string, rainfallMm: number, rainChancePct?: number): WeatherForecastDay => ({
  date,
  rainfallMm,
  rainChancePct,
  tempMaxC: 30,
  tempMinC: 24,
  windMaxKph: 10,
  weatherCode: rainfallMm > 0 ? 61 : 0,
  description: "",
});

describe("buildOutlook — projecting the handover", () => {
  it("has nothing to project when no stage is dated", () => {
    const outlook = buildOutlook(input([stage(1, MilestoneStatus.PENDING)]));
    expect(outlook.basis).toBe("no-dates");
    expect(outlook.projectedHandover).toBeUndefined();
    expect(outlook.stages[0]).toMatchObject({ state: "not-started", plannedStart: START });
  });

  it("stretches the plan by the pace of the finished work", () => {
    // Stage 1 was planned for 30 days and took 45: 1.5 times the plan. The
    // whole build is 90 days, so at that pace it takes 135: 45 days late.
    const outlook = buildOutlook(
      input([
        stage(1, MilestoneStatus.RELEASED, "2026-01-31", "2026-02-15"),
        stage(2, MilestoneStatus.FUNDED, "2026-03-01"),
        stage(3, MilestoneStatus.PENDING, "2026-04-01"),
      ])
    );
    expect(outlook).toMatchObject({
      basis: "pace",
      pace: 1.5,
      plannedHandover: "2026-04-01",
      projectedHandover: "2026-05-16",
      daysLate: 45,
    });
    expect(outlook.stages.map((s) => [s.state, s.plannedStart, s.daysLate])).toEqual([
      ["done", START, 15],
      ["in-progress", "2026-01-31", undefined],
      ["not-started", "2026-03-01", undefined],
    ]);
  });

  it("lets an overdue stage push the date when the pace looks fine", () => {
    const outlook = buildOutlook(
      input([
        stage(1, MilestoneStatus.RELEASED, "2026-01-20", "2026-01-20"),
        stage(2, MilestoneStatus.AWAITING_INSPECTION, "2026-02-10"),
        stage(3, MilestoneStatus.PENDING, "2026-04-01"),
      ])
    );
    expect(outlook).toMatchObject({ basis: "overdue", daysLate: 10, pace: 1 });
    expect(outlook.projectedHandover).toBe("2026-04-11");
    expect(outlook.stages[1]).toMatchObject({ state: "overdue", daysLate: 10 });
  });

  it("is on plan when nothing has finished late and nothing is overdue", () => {
    const outlook = buildOutlook(
      input([stage(1, MilestoneStatus.FUNDED, "2026-03-01"), stage(2, MilestoneStatus.PENDING)])
    );
    expect(outlook).toMatchObject({
      basis: "on-plan",
      daysLate: 0,
      projectedHandover: "2026-03-01",
    });
  });

  it("shows early work as negative lateness", () => {
    const outlook = buildOutlook(
      input([
        stage(1, MilestoneStatus.INSPECTION_PASSED, "2026-02-10", "2026-01-31"),
        stage(2, MilestoneStatus.PENDING, "2026-03-22"),
      ])
    );
    // Planned 40 days, took 30: pace 0.75 over an 80-day plan is 60 days.
    expect(outlook).toMatchObject({ basis: "pace", pace: 0.75, daysLate: -20 });
  });

  it("reports what happened once every stage is finished", () => {
    const outlook = buildOutlook(
      input([
        stage(1, MilestoneStatus.RELEASED, "2026-01-20", "2026-01-25"),
        stage(2, MilestoneStatus.RELEASED, "2026-02-10", "2026-02-14"),
      ])
    );
    expect(outlook).toMatchObject({ projectedHandover: "2026-02-14", daysLate: 4 });
  });

  it("caps an absurd pace from a stage dated the day the contract started", () => {
    const outlook = buildOutlook(
      input([
        stage(1, MilestoneStatus.RELEASED, "2026-01-02", "2026-02-01"),
        stage(2, MilestoneStatus.PENDING, "2026-12-31"),
      ])
    );
    expect(outlook.pace).toBe(4);
  });
});

describe("buildOutlook — rain warnings", () => {
  const forecast = [
    day("2026-02-20", 0, 5),
    day("2026-02-21", 1.2, 20),
    day("2026-02-22", 14, 90),
    day("2026-02-23", 0.5, 70),
    day("2026-02-24", 0, 10),
  ];

  it("warns about open stages due on a wet day and offers a drier one", () => {
    const outlook = buildOutlook(
      input(
        [
          stage(1, MilestoneStatus.FUNDED, "2026-02-22", undefined, "First floor slab casting"),
          stage(2, MilestoneStatus.PENDING, "2026-02-23", undefined, "Brickwork"),
          stage(3, MilestoneStatus.PENDING, "2026-02-24", undefined, "Plaster"),
        ],
        { forecast }
      )
    );
    expect(outlook.risks).toEqual([
      {
        milestoneId: "m1",
        title: "First floor slab casting",
        date: "2026-02-22",
        rainfallMm: 14,
        rainChancePct: 90,
        concreteWork: true,
        driestDayBefore: { date: "2026-02-20", rainfallMm: 0 },
      },
      // Little rain in mm, but a 70% chance is still a wet day to plan around.
      expect.objectContaining({ milestoneId: "m2", concreteWork: false }),
    ]);
    expect(outlook.forecastRainDays).toBe(2);
    expect(outlook.forecastDays).toBe(5);
  });

  it("recognises a pour named in Bangla and ignores finished stages", () => {
    const outlook = buildOutlook(
      input(
        [
          stage(1, MilestoneStatus.RELEASED, "2026-02-22", "2026-02-19", "Roof"),
          stage(2, MilestoneStatus.PENDING, "2026-02-22", undefined, "ছাদ ঢালাই"),
        ],
        { forecast }
      )
    );
    expect(outlook.risks).toHaveLength(1);
    expect(outlook.risks[0]).toMatchObject({ milestoneId: "m2", concreteWork: true });
  });
});
