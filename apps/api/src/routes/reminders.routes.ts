import { Router, type Request, type Response } from "express";
import { timingSafeEqual } from "node:crypto";
import { env } from "../config/env";
import { runReminders } from "../services/reminders";

/**
 * POST /api/reminders/run — for an external scheduler, which keeps the daily
 * reminders going on a host whose in-process timer sleeps.
 *
 * The secret travels in a header, not the query string, for the reason the
 * price refresh endpoint gives: query strings end up in access logs.
 */
export const remindersRouter = Router();

function secretMatches(presented: string, expected: string): boolean {
  const a = Buffer.from(presented);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

remindersRouter.post("/run", async (req: Request, res: Response) => {
  const expected = env.REMINDER_SECRET;
  if (!expected) {
    return res.status(503).json({
      error: { message: "Scheduled reminders aren't configured (REMINDER_SECRET is unset)" },
    });
  }
  if (!secretMatches(req.get("x-reminder-secret") ?? "", expected)) {
    return res.status(401).json({ error: { message: "Bad reminder secret" } });
  }

  // Awaited: a run is a handful of indexed queries, and the scheduler's log
  // is more useful with the count in it.
  const run = await runReminders();
  return res.json({ data: run });
});
