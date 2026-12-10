import cron, { type ScheduledTask } from "node-cron";
import { dhakaDateKey } from "@buildora/shared";
import { env } from "../config/env";
import { landTaxReminders } from "./landVault";
import { maintenanceReminders, warrantyReminders } from "./aftercare";

/**
 * The daily reminders: land tax receipts about to stop being current,
 * warranties about to run out, and maintenance jobs falling due.
 *
 * Two triggers, for the reason priceCron.ts explains at length: an in-process
 * timer (free, but a sleeping Render instance has no timers) and
 * `POST /api/reminders/run` with REMINDER_SECRET for an external scheduler,
 * whose request also wakes the instance. Every reminder records that it was
 * sent, so running both, or running twice, never sends one twice.
 */

let running: Promise<RemindersRun> | null = null;

export interface RemindersRun {
  day: string;
  landTax: number;
  warranties: number;
  maintenance: number;
}

/** Runs every reminder for today (Dhaka time). A run already going is joined. */
export function runReminders(now = new Date()): Promise<RemindersRun> {
  if (running) return running;
  running = (async () => {
    const day = dhakaDateKey(now);
    const run = {
      day,
      landTax: await landTaxReminders(day),
      warranties: await warrantyReminders(day),
      maintenance: await maintenanceReminders(day),
    };
    const total = run.landTax + run.warranties + run.maintenance;
    if (total > 0) console.log(`[reminders] ${day}: ${total} reminder(s) sent`, run);
    return run;
  })().finally(() => {
    running = null;
  });
  return running;
}

/** 09:00 every day, Dhaka time: a reasonable hour to be told about tax. */
const DAILY = "0 9 * * *";

let task: ScheduledTask | null = null;

export function startReminderCron(): void {
  if (!env.REMINDER_CRON) {
    console.log("[reminders] in-process cron disabled (REMINDER_CRON=false)");
    return;
  }
  if (task) return;
  task = cron.schedule(
    DAILY,
    () => {
      runReminders().catch((err) => console.error("[reminders] run failed:", err));
    },
    { timezone: "Asia/Dhaka" }
  );
  console.log(`[reminders] daily run scheduled (${DAILY} Asia/Dhaka)`);
}
