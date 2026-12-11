import type { MilestoneStatus } from "./enums";

/**
 * The weather-aware schedule: the build's stages on a timeline, a projected
 * handover date from the pace so far, and warnings for stages due on days the
 * forecast says will be wet.
 */

/** A stage counts as finished once an engineer has passed it. */
export type StageState = "done" | "in-progress" | "overdue" | "not-started";

export interface ScheduleStage {
  milestoneId: string;
  order: number;
  title: string;
  status: MilestoneStatus;
  state: StageState;
  /** Planned start: the previous stage's target date, or the contract start. */
  plannedStart: string;
  /** "YYYY-MM-DD". Missing when the owner hasn't dated this stage yet. */
  targetDate?: string;
  /** When an engineer passed the work, "YYYY-MM-DD". */
  finishedDate?: string;
  /**
   * Days behind its target: for a finished stage, how late it finished; for an
   * open one past its date, how late it is today. Negative means early.
   */
  daysLate?: number;
}

/** A stage due on a day the forecast says will be wet. */
export interface WeatherRisk {
  milestoneId: string;
  title: string;
  date: string;
  rainfallMm: number;
  rainChancePct?: number;
  /** The stage looks like a concrete pour, which rain actually spoils. */
  concreteWork: boolean;
  /** The driest day in the forecast before the due date, if it is drier. */
  driestDayBefore?: { date: string; rainfallMm: number };
}

/**
 * How the handover projection was worked out, so the page can say it plainly:
 * - `pace`: from how long the finished stages took against their plan;
 * - `overdue`: an open stage is already past its date, which pushes the rest;
 * - `on-plan`: nothing finished late and nothing is overdue yet;
 * - `no-dates`: the stages have no target dates, so there is nothing to project.
 */
export type ProjectionBasis = "pace" | "overdue" | "on-plan" | "no-dates";

export interface ScheduleOutlook {
  contractStart: string;
  today: string;
  stages: ScheduleStage[];
  /** The last stage's target date. */
  plannedHandover?: string;
  projectedHandover?: string;
  /** Projected minus planned handover. Negative means early. */
  daysLate?: number;
  /** Time taken over time planned for the finished work: 1.2 is 20% slower. */
  pace?: number;
  basis: ProjectionBasis;
  /** From the site diary since the contract started. */
  diaryDaysLogged: number;
  rainDaysLogged: number;
  /** Wet days in the forecast window (rain day by amount, or a 60%+ chance). */
  forecastRainDays: number;
  forecastDays: number;
  risks: WeatherRisk[];
  /** False when the brief has no map pin, so there is no forecast to read. */
  hasPlotPin: boolean;
  /** False when the weather service didn't answer this time. */
  forecastAvailable: boolean;
}
