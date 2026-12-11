"use client";

import { useEffect, useState } from "react";
import { CloudRain, TriangleAlert } from "lucide-react";
import {
  MilestoneStatus,
  dhakaDateLabel,
  type Milestone,
  type ScheduleOutlook,
  type ScheduleStage,
  type StageState,
} from "@buildora/shared";
import { getScheduleOutlook, updateMilestone } from "@/lib/apiBuild";

/** Whole days from `b` to `a`, both "YYYY-MM-DD". */
function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "Thu, 12 Dec" — the year only matters when it isn't this one. */
function shortDate(date: string, today: string): string {
  const label = dhakaDateLabel(`${date}T00:00:00+06:00`);
  return date.slice(0, 4) === today.slice(0, 4) ? label.slice(0, -5) : label;
}

const barColour: Record<StageState, string> = {
  done: "bg-emerald-500",
  "in-progress": "bg-sky-500",
  overdue: "bg-rose-500",
  "not-started": "bg-stone-400/60 dark:bg-slate-500/60",
};

const stateLabel: Record<StageState, string> = {
  done: "Done",
  "in-progress": "In progress",
  overdue: "Overdue",
  "not-started": "Not started",
};

/** The headline: when the building will be handed over, and why we think so. */
function projectionText(o: ScheduleOutlook): string {
  const today = o.today;
  if (o.basis === "no-dates" || !o.plannedHandover || !o.projectedHandover) {
    return "Give the stages target dates to see the timeline and a projected handover.";
  }
  const planned = shortDate(o.plannedHandover, today);
  const projected = shortDate(o.projectedHandover, today);
  const late = o.daysLate ?? 0;

  if (o.stages.every((s) => s.state === "done")) {
    return late > 0
      ? `Finished ${late} days after the planned handover (${planned}).`
      : `Finished on ${projected}, on or ahead of plan.`;
  }
  if (o.basis === "overdue") {
    return `${late} days late: a stage is past its date, which pushes handover to around ${projected} instead of ${planned}.`;
  }
  if (o.basis === "pace" && late > 0) {
    return `${late} days late at this rate: handover around ${projected} instead of ${planned}. Finished work has taken ${o.pace}× the planned time.`;
  }
  if (o.basis === "pace" && late < 0) {
    return `${-late} days ahead at this rate: handover around ${projected} instead of ${planned}.`;
  }
  return `On plan for handover on ${planned}.`;
}

/**
 * The weather-aware schedule: the stages on a timeline against today, the
 * handover projected from the pace so far, and a warning for any stage due on
 * a day the forecast says will be wet.
 *
 * The owner dates the stages here too, while they're unfunded; that's the
 * only input the timeline needs.
 */
export function ScheduleOutlookPanel({
  token,
  contractId,
  milestones,
  timelineWeeks,
  canPlan,
  onChanged,
}: {
  token: string;
  contractId: string;
  milestones: Milestone[];
  timelineWeeks: number;
  /** The owner may date stages that haven't been funded. */
  canPlan: boolean;
  onChanged: () => void;
}) {
  const [outlook, setOutlook] = useState<ScheduleOutlook | null>(null);
  const [planning, setPlanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Worked out fresh whenever a stage moves on or is re-dated.
  const scheduleKey = milestones.map((m) => `${m.id}:${m.status}:${m.targetDate}`).join("|");
  useEffect(() => {
    let current = true;
    getScheduleOutlook(token, contractId)
      .then((o) => current && setOutlook(o))
      .catch(() => current && setOutlook(null));
    return () => {
      current = false;
    };
  }, [token, contractId, scheduleKey]);

  if (!outlook) return null;

  async function setTargetDate(m: Milestone, date: string) {
    setError(null);
    try {
      await updateMilestone(token, contractId, m.id, {
        title: m.title,
        description: m.description,
        // Midday Dhaka time, so the date reads the same in every timezone.
        targetDate: date ? `${date}T12:00:00+06:00` : undefined,
      });
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the date");
    }
  }

  // The time axis runs from the contract start to the latest date we know of.
  const { contractStart: start, today } = outlook;
  const known = [
    today,
    outlook.plannedHandover,
    outlook.projectedHandover,
    ...outlook.stages.flatMap((s) => [s.targetDate, s.finishedDate]),
  ].filter(Boolean) as string[];
  const latest = known.sort().at(-1)!;
  const end = outlook.basis === "no-dates" ? addDays(start, timelineWeeks * 7) : latest;
  const span = Math.max(14, daysBetween(end, start) + 3);
  const at = (date: string) =>
    `${Math.max(0, Math.min(100, (daysBetween(date, start) / span) * 100))}%`;
  const width = (from: string, to: string) =>
    `${Math.max(1, (daysBetween(to, from) / span) * 100)}%`;

  return (
    <div className="mt-5 rounded-xl border border-stone-200/80 bg-white/50 p-4 dark:border-white/10 dark:bg-white/5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-sm font-bold">Schedule outlook</p>
        {canPlan && milestones.some((m) => m.status === MilestoneStatus.PENDING) && (
          <button
            type="button"
            onClick={() => setPlanning((p) => !p)}
            className="rounded-lg px-3 py-1 text-xs font-bold text-amber-800 hover:bg-amber-400/15 dark:text-amber-300"
          >
            {planning ? "Done planning" : "Plan dates"}
          </button>
        )}
      </div>
      <p
        className={`mt-1 text-sm ${(outlook.daysLate ?? 0) > 0 ? "font-semibold text-rose-700 dark:text-rose-300" : "text-stone-700 dark:text-slate-300"}`}
      >
        {projectionText(outlook)}
      </p>
      {outlook.diaryDaysLogged > 0 && (
        <p className="mt-1 text-xs text-stone-500 dark:text-slate-400">
          {outlook.rainDaysLogged} of {outlook.diaryDaysLogged} days logged in the site diary since
          the start were rain days.
          {outlook.forecastDays > 0 &&
            ` ${outlook.forecastRainDays} wet days in the next ${outlook.forecastDays}.`}
        </p>
      )}
      {error && <p className="mt-2 alert alert-danger">{error}</p>}

      {/* Rain warnings ---------------------------------------------------- */}
      {outlook.risks.length > 0 && (
        <ul className="mt-3 space-y-2">
          {outlook.risks.map((r) => (
            <li
              key={r.milestoneId}
              className="flex gap-2 rounded-lg bg-rose-100 px-3 py-2 text-sm text-rose-900 dark:bg-rose-400/15 dark:text-rose-200"
            >
              <CloudRain className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <b>{r.title}</b> is due {shortDate(r.date, today)}:{" "}
                {r.rainChancePct !== undefined && `${r.rainChancePct}% chance of rain, `}
                {r.rainfallMm} mm forecast.
                {r.concreteWork &&
                  " Rain on fresh concrete weakens it: pour on a dry day or have covers ready."}
                {r.driestDayBefore &&
                  ` Driest day before it: ${shortDate(r.driestDayBefore.date, today)} (${r.driestDayBefore.rainfallMm} mm).`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {outlook.hasPlotPin && !outlook.forecastAvailable && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-stone-500 dark:text-slate-400">
          <TriangleAlert className="h-3.5 w-3.5" />
          The forecast didn&apos;t load, so there are no rain warnings right now.
        </p>
      )}
      {!outlook.hasPlotPin && (
        <p className="mt-2 text-xs text-stone-500 dark:text-slate-400">
          Add a map pin to the project brief to get rain warnings for each stage.
        </p>
      )}

      {/* The timeline ----------------------------------------------------- */}
      <div className="relative mt-4">
        {/* Today, across every row. */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 z-10 w-px bg-amber-500"
          style={{ left: at(today) }}
          title={`Today, ${shortDate(today, today)}`}
        />
        {outlook.projectedHandover &&
          outlook.projectedHandover !== outlook.plannedHandover &&
          outlook.stages.some((s) => s.state !== "done") && (
            <div
              className="pointer-events-none absolute top-0 bottom-0 z-10 border-l-2 border-dashed border-rose-500/70"
              style={{ left: at(outlook.projectedHandover) }}
              title={`Projected handover, ${shortDate(outlook.projectedHandover, today)}`}
            />
          )}
        <ul className="space-y-3">
          {outlook.stages.map((s) => (
            <StageRow
              key={s.milestoneId}
              stage={s}
              today={today}
              at={at}
              width={width}
              planning={planning}
              milestone={milestones.find((m) => m.id === s.milestoneId)}
              onDate={setTargetDate}
            />
          ))}
        </ul>
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-x-4 text-[11px] text-stone-500 dark:text-slate-400">
        <span>Start {shortDate(start, today)}</span>
        <span>
          <span className="text-amber-700 dark:text-amber-300">Solid line: today</span>
          {" · "}
          <span className="text-rose-700 dark:text-rose-300">dashed: projected handover</span>
        </span>
        <span>{shortDate(addDays(start, span), today)}</span>
      </div>
    </div>
  );
}

function StageRow({
  stage: s,
  today,
  at,
  width,
  planning,
  milestone,
  onDate,
}: {
  stage: ScheduleStage;
  today: string;
  at: (date: string) => string;
  width: (from: string, to: string) => string;
  planning: boolean;
  milestone?: Milestone;
  onDate: (m: Milestone, date: string) => void;
}) {
  const editable = planning && milestone?.status === MilestoneStatus.PENDING;
  // Saved with a button rather than on every change: typing a date into the
  // field passes through several valid-looking dates (year 0002, 0020...).
  const [date, setDate] = useState(s.targetDate ?? "");
  return (
    <li>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
        <span className="font-semibold">
          {s.order}. {s.title}
        </span>
        <span className="text-stone-500 dark:text-slate-400">
          {stateLabel[s.state]}
          {s.targetDate ? ` · due ${shortDate(s.targetDate, today)}` : " · no date yet"}
          {s.daysLate !== undefined && s.daysLate > 0 && (
            <span className="font-semibold text-rose-700 dark:text-rose-300">
              {" "}
              · {s.daysLate} days late
            </span>
          )}
        </span>
      </div>
      <div className="relative mt-1 h-3 rounded-full bg-black/5 dark:bg-white/10">
        {s.targetDate && (
          <div
            className={`absolute top-0 h-full rounded-full ${barColour[s.state]}`}
            style={{ left: at(s.plannedStart), width: width(s.plannedStart, s.targetDate) }}
          />
        )}
        {/* An overdue stage runs on past its date, up to today. */}
        {s.state === "overdue" && s.targetDate && (
          <div
            className="absolute top-0 h-full rounded-r-full bg-rose-500/35"
            style={{ left: at(s.targetDate), width: width(s.targetDate, today) }}
          />
        )}
        {s.finishedDate && (
          <div
            className="absolute -top-0.5 h-4 w-1 rounded bg-emerald-700 dark:bg-emerald-300"
            style={{ left: at(s.finishedDate) }}
            title={`Passed ${shortDate(s.finishedDate, today)}`}
          />
        )}
      </div>
      {editable && milestone && (
        <label className="mt-1 flex items-center gap-2 text-xs">
          <span className="text-stone-500 dark:text-slate-400">Target date</span>
          <input
            type="date"
            value={date}
            min={s.plannedStart}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg border border-stone-300/80 bg-white/70 px-2 py-1 text-xs dark:border-white/15 dark:bg-white/5"
          />
          {date !== (s.targetDate ?? "") && (
            <button
              type="button"
              onClick={() => onDate(milestone, date)}
              className="rounded-lg btn-primary px-3 py-1 text-xs"
            >
              Save
            </button>
          )}
        </label>
      )}
    </li>
  );
}
