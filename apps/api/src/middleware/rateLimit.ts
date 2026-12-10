import type { NextFunction, Request, Response } from "express";

/**
 * A small fixed-window rate limiter, kept in memory.
 *
 * It started life for the one endpoint that has to answer people who aren't
 * signed in yet — the IAB lookup on the signup form — and now backs every
 * ceiling on the platform. There are four kinds, and they exist for different
 * reasons:
 *
 * - guessing:  login and signup, so a password list can't be worked through.
 * - our quota: anything that spends a free tier we don't pay for — the model
 *   providers, Cloudinary, the public geocoder (see aiRateLimit.ts and the
 *   route files).
 * - someone else's service: endpoints that proxy a third party, so Buildora
 *   never becomes the thing hammering them.
 * - flooding:  the baseline in app.ts, which catches the rest.
 *
 * In memory is the right scope here: the API runs as a single process, and the
 * worst case of a restart clearing the counters is that a caller gets a fresh
 * window. Nothing security-critical rests on it.
 */

type Window = { count: number; resetAt: number };

/**
 * Every limiter's counters, so one timer can tidy them all. Expired windows used
 * to be swept on every request, which walked the whole map each time; a timer
 * does the same housekeeping once a minute instead.
 */
const allCounters = new Set<Map<string, Window>>();
let sweeper: NodeJS.Timeout | undefined;

function startSweeper() {
  if (sweeper) return;
  sweeper = setInterval(() => {
    const now = Date.now();
    for (const hits of allCounters) {
      for (const [key, entry] of hits) {
        if (entry.resetAt <= now) hits.delete(key);
      }
    }
  }, 60_000);
  // Don't let this timer be the reason the process stays alive (tests, shutdown).
  sweeper.unref();
}

export function rateLimit({
  windowMs,
  max,
  message = "Too many requests, wait a moment and try again",
  keyBy,
}: {
  windowMs: number;
  max: number;
  message?: string;
  /**
   * What counts as "one caller". Defaults to the IP, which is right for the
   * signed-out endpoints this was written for. Routes that sit behind
   * requireAuth pass a function reading the user id instead — a university lab
   * is one IP, and sharing a bucket across everyone on it would be wrong.
   */
  keyBy?: (req: Request) => string;
}) {
  const hits = new Map<string, Window>();
  allCounters.add(hits);
  startSweeper();

  return function rateLimiter(req: Request, res: Response, next: NextFunction) {
    const now = Date.now();
    const key = keyBy ? keyBy(req) : (req.ip ?? "unknown");

    // An expired window may still be in the map until the next sweep, so it
    // counts as "no window" here: this caller starts a fresh one.
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    entry.count += 1;
    if (entry.count > max) {
      res.setHeader("Retry-After", Math.ceil((entry.resetAt - now) / 1000));
      return res.status(429).json({ error: { message } });
    }
    return next();
  };
}
