import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { log } from "../services/logger";
import { recordRequest, requestContext } from "../services/metrics";

/**
 * Times every request and reports the ones worth a look.
 *
 * What is logged is chosen with the same care as error.ts: method, the route
 * *pattern*, status, duration, the caller's user id and a request id. Never the
 * body, never the query string, never the concrete path. The pattern rather
 * than the path because some paths carry a secret — /api/public/p/:token is a
 * share link — and because a pattern groups every project's page into one
 * line of statistics instead of thousands.
 *
 * Every request is counted (services/metrics.ts); only failures and slow
 * requests are printed, unless LOG_ALL_REQUESTS is on.
 */
export function requestLog(req: Request, res: Response, next: NextFunction) {
  const requestId = randomUUID().slice(0, 12);
  const started = process.hrtime.bigint();

  // The id goes back to the caller, so a screenshot of a failure can be
  // matched to its log line. error.ts uses the same id as its reference.
  res.locals.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);

  let done = false;
  const finish = (aborted: boolean) => {
    if (done) return;
    done = true;

    const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    // `req.route` is only set when a handler matched. Unmatched requests share
    // one bucket so a scanner probing random paths can't grow the stats map.
    const route = req.route?.path ? `${req.baseUrl}${String(req.route.path)}` : "unmatched";
    const status = aborted && !res.headersSent ? 499 : res.statusCode;
    const slow = durationMs >= env.SLOW_REQUEST_MS;

    recordRequest(`${req.method} ${route}`, status, durationMs, slow);

    const fields = {
      requestId,
      method: req.method,
      route,
      status,
      durationMs: Math.round(durationMs),
      userId: req.auth?.sub,
      ...(aborted ? { aborted: true } : {}),
    };
    if (status >= 500) log.error("http_request", fields);
    else if (slow) log.warn("http_request_slow", fields);
    else if (env.LOG_ALL_REQUESTS) log.info("http_request", fields);
  };
  res.on("finish", () => finish(false));
  // A client that hangs up before the response is written never fires
  // `finish`; `close` catches it so the request is still counted.
  res.on("close", () => finish(!res.writableFinished));

  requestContext.run({ requestId }, next);
}
