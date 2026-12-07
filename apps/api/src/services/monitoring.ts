/**
 * What the API notes about itself while it runs: how many requests it served,
 * how many failed, and which requests and database commands were slow.
 *
 * Held in memory, so it starts from zero after every restart. That is enough to
 * see what is slow today without adding another service.
 *
 * Only route patterns, collection names and field names are recorded: never
 * ids, search words, request bodies or the values being looked up.
 */
import type { NextFunction, Request, Response } from "express";
import type mongoose from "mongoose";
import type { MonitoringReport, SlowEntry } from "@buildora/shared";
import { env } from "../config/env";

const KEEP = 20; // how many of the newest slow entries are remembered

const since = new Date().toISOString();
const totals = { requests: 0, serverErrors: 0, slowRequests: 0, slowQueries: 0 };
const slowRequests: SlowEntry[] = [];
const slowQueries: SlowEntry[] = [];

function remember(list: SlowEntry[], kind: string, what: string, ms: number) {
  list.unshift({ what, ms: Math.round(ms), at: new Date().toISOString() });
  if (list.length > KEEP) list.pop();
  console.warn(`[slow] ${kind} ${what} took ${Math.round(ms)}ms`);
}

/**
 * The route's pattern, such as "GET /api/projects/:id/contract", and not the
 * address that was asked for, which can hold ids or a private share token.
 * Every router is mounted at /api/<name>, so those two parts are safe to keep.
 */
function routeName(req: Request) {
  const area = req.originalUrl.split("?")[0]!.split("/").slice(0, 3).join("/");
  const pattern: string = req.route?.path ?? "";
  return `${req.method} ${area}${pattern === "/" ? "" : pattern}`;
}

/** Express middleware: times every request. */
export function trackRequests(req: Request, res: Response, next: NextFunction) {
  const start = performance.now();
  // "finish" fires once the response has been sent.
  res.on("finish", () => {
    const ms = performance.now() - start;
    totals.requests += 1;
    if (res.statusCode >= 500) totals.serverErrors += 1;
    if (ms < env.SLOW_REQUEST_MS) return;
    totals.slowRequests += 1;
    remember(slowRequests, "request", `${routeName(req)} → ${res.statusCode}`, ms);
  });
  next();
}

/**
 * Times every database command. The driver announces a command when it starts
 * (with what it is) and again when it ends (with how long it took); the request
 * id pairs the two up.
 */
export function trackQueries(client: mongoose.mongo.MongoClient) {
  const running = new Map<number, string>();

  client.on("commandStarted", ({ commandName, command, requestId }) => {
    const collection = commandName === "getMore" ? command.collection : command[commandName];
    if (typeof collection !== "string") return; // pings, logins and the like

    // The field names searched by, which is what tells you the index to add.
    const filter =
      command.filter ??
      command.query ??
      command.updates?.[0]?.q ??
      command.deletes?.[0]?.q ??
      command.pipeline?.[0]?.$match ??
      {};
    const fields = Object.keys(filter).join(", ");
    running.set(requestId, `${collection}.${commandName}${fields ? ` by ${fields}` : ""}`);
  });

  const ended = ({ requestId, duration }: { requestId: number; duration: number }) => {
    const what = running.get(requestId);
    running.delete(requestId);
    if (what === undefined || duration < env.SLOW_QUERY_MS) return;
    totals.slowQueries += 1;
    remember(slowQueries, "query", what, duration);
  };
  client.on("commandSucceeded", ended);
  client.on("commandFailed", ended);
}

export function monitoringReport(): MonitoringReport {
  return {
    since,
    slowRequestMs: env.SLOW_REQUEST_MS,
    slowQueryMs: env.SLOW_QUERY_MS,
    totals,
    slowRequests,
    slowQueries,
  };
}
