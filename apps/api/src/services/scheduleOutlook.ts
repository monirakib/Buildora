import {
  MilestoneStatus,
  RAIN_DAY_RAINFALL_MM,
  type ProjectionBasis,
  type ScheduleOutlook,
  type ScheduleStage,
  type StageState,
  type WeatherForecastDay,
  type WeatherRisk,
} from "@buildora/shared";

/**
 * The weather-aware schedule, worked out from plain data so it can be tested
 * without a database or the weather service. The controller gathers the
 * inputs (controllers/outlook.controller.ts) and this file does the sums.
 *
 * Every date is a Dhaka calendar day as "YYYY-MM-DD", which sorts and compares
 * as a plain string.
 */

export interface OutlookMilestone {
  id: string;
  order: number;
  title: string;
  status: MilestoneStatus;
  targetDate?: string;
  /** When an engineer passed it, if one has. */
  finishedDate?: string;
}

export interface OutlookInput {
  today: string;
  contractStart: string;
  milestones: OutlookMilestone[];
  forecast: WeatherForecastDay[];
  diaryDaysLogged: number;
  rainDaysLogged: number;
  hasPlotPin: boolean;
  forecastAvailable: boolean;
}

/** An engineer has passed the work; the money may or may not be out yet. */
const FINISHED = [MilestoneStatus.INSPECTION_PASSED, MilestoneStatus.RELEASED];
/** Paid for, so the contractor is on it. */
const STARTED = [
  MilestoneStatus.FUNDED,
  MilestoneStatus.AWAITING_INSPECTION,
  MilestoneStatus.INSPECTION_FAILED,
];

/** A day counts as wet for planning with a rain day's worth of rain, or a 60% chance of it. */
const WET_CHANCE_PCT = 60;

/**
 * Stages where rain does real damage: fresh concrete loses strength when rain
 * gets into it. Matched on the stage title, in English and Bangla.
 */
const CONCRETE_WORDS =
  /pour|cast|casting|concrete|slab|roof|footing|foundation|column|beam|rcc|ঢালাই|ছাদ|কলাম|বিম|ফাউন্ডেশন/i;

/** A pace beyond these is a sign of bad dates, not a real speed. */
const PACE_MIN = 0.25;
const PACE_MAX = 4;

/** Whole days from `b` to `a` (positive when `a` is later). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function isWetDay(day: WeatherForecastDay): boolean {
  return day.rainfallMm >= RAIN_DAY_RAINFALL_MM || (day.rainChancePct ?? 0) >= WET_CHANCE_PCT;
}

/** Each stage on the timeline, with where it stands today. */
function toStages(input: OutlookInput): ScheduleStage[] {
  const sorted = [...input.milestones].sort((a, b) => a.order - b.order);
  let previousTarget = input.contractStart;

  return sorted.map((m) => {
    const plannedStart = previousTarget;
    // Stages run one after another, so the next one starts where this one is due.
    if (m.targetDate && m.targetDate > previousTarget) previousTarget = m.targetDate;

    let state: StageState;
    if (FINISHED.includes(m.status)) state = "done";
    else if (m.targetDate && m.targetDate < input.today) state = "overdue";
    else if (STARTED.includes(m.status)) state = "in-progress";
    else state = "not-started";

    let daysLate: number | undefined;
    if (state === "done" && m.targetDate && m.finishedDate) {
      daysLate = daysBetween(m.finishedDate, m.targetDate);
    } else if (state === "overdue" && m.targetDate) {
      daysLate = daysBetween(input.today, m.targetDate);
    }

    return {
      milestoneId: m.id,
      order: m.order,
      title: m.title,
      status: m.status,
      state,
      plannedStart,
      targetDate: m.targetDate,
      finishedDate: m.finishedDate,
      daysLate,
    };
  });
}

/**
 * When the building will really be handed over, judged two ways:
 *
 * 1. Pace. Take the last finished stage: if it was planned to finish 60 days
 *    after the start and it took 75, the work is going at 1.25 times the
 *    planned time, and the whole plan is stretched by the same factor.
 * 2. Overdue. An open stage already 10 days past its date pushes everything
 *    after it back by at least those 10 days, whatever the pace says.
 *
 * The later of the two is the projection, since both delays are real.
 */
function project(stages: ScheduleStage[], contractStart: string) {
  const dated = stages.filter((s) => s.targetDate);
  if (dated.length === 0) return { basis: "no-dates" as ProjectionBasis };

  const plannedHandover = dated
    .map((s) => s.targetDate!)
    .sort()
    .at(-1)!;

  // Everything finished: the projection is simply what happened.
  if (stages.every((s) => s.state === "done")) {
    const finished = stages.map((s) => s.finishedDate).filter(Boolean) as string[];
    const actual = finished.sort().at(-1) ?? plannedHandover;
    return {
      plannedHandover,
      projectedHandover: actual,
      daysLate: daysBetween(actual, plannedHandover),
      basis: "pace" as ProjectionBasis,
    };
  }

  const plannedDays = daysBetween(plannedHandover, contractStart);

  let pace: number | undefined;
  let paceLate: number | undefined;
  const lastDone = [...stages]
    .reverse()
    .find((s) => s.state === "done" && s.targetDate && s.finishedDate);
  if (lastDone) {
    const planned = daysBetween(lastDone.targetDate!, contractStart);
    const actual = daysBetween(lastDone.finishedDate!, contractStart);
    if (planned > 0 && actual > 0) {
      pace = Math.min(PACE_MAX, Math.max(PACE_MIN, actual / planned));
      paceLate = Math.round(plannedDays * pace) - plannedDays;
    }
  }

  const overdueLate = stages
    .filter((s) => s.state === "overdue")
    .reduce<number | undefined>((most, s) => Math.max(most ?? 0, s.daysLate ?? 0), undefined);

  let daysLate = 0;
  let basis: ProjectionBasis = "on-plan";
  if (paceLate !== undefined) {
    daysLate = paceLate;
    basis = "pace";
  }
  if (overdueLate !== undefined && overdueLate > daysLate) {
    daysLate = overdueLate;
    basis = "overdue";
  }

  return {
    plannedHandover,
    projectedHandover: addDays(plannedHandover, daysLate),
    daysLate,
    pace: pace === undefined ? undefined : Math.round(pace * 100) / 100,
    basis,
  };
}

/** Open stages due on a day the forecast says will be wet. */
function weatherRisks(
  stages: ScheduleStage[],
  forecast: WeatherForecastDay[],
  today: string
): WeatherRisk[] {
  const risks: WeatherRisk[] = [];
  for (const stage of stages) {
    if (stage.state === "done" || !stage.targetDate || stage.targetDate < today) continue;
    const day = forecast.find((d) => d.date === stage.targetDate);
    if (!day || !isWetDay(day)) continue;

    // A drier day between now and the due date is a day the work could move to.
    const before = forecast
      .filter((d) => d.date >= today && d.date < stage.targetDate!)
      .sort((a, b) => a.rainfallMm - b.rainfallMm)[0];

    risks.push({
      milestoneId: stage.milestoneId,
      title: stage.title,
      date: day.date,
      rainfallMm: day.rainfallMm,
      rainChancePct: day.rainChancePct,
      concreteWork: CONCRETE_WORDS.test(stage.title),
      driestDayBefore:
        before && before.rainfallMm < day.rainfallMm
          ? { date: before.date, rainfallMm: before.rainfallMm }
          : undefined,
    });
  }
  return risks;
}

export function buildOutlook(input: OutlookInput): ScheduleOutlook {
  const stages = toStages(input);
  return {
    contractStart: input.contractStart,
    today: input.today,
    stages,
    ...project(stages, input.contractStart),
    diaryDaysLogged: input.diaryDaysLogged,
    rainDaysLogged: input.rainDaysLogged,
    forecastRainDays: input.forecast.filter(isWetDay).length,
    forecastDays: input.forecast.length,
    risks: weatherRisks(stages, input.forecast, input.today),
    hasPlotPin: input.hasPlotPin,
    forecastAvailable: input.forecastAvailable,
  };
}
