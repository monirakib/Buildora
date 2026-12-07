import type { mongo } from "mongoose";
import { env } from "../config/env";
import { log } from "../services/logger";
import { recordQuery, requestContext } from "../services/metrics";

/**
 * Slow-query reporting, from the driver's own command monitoring.
 *
 * Hooked at the driver rather than as a Mongoose plugin for two reasons. A
 * plugin only sees queries made through models, and a good number of the hot
 * paths here are `updateOne` / `aggregate` / `countDocuments` straight on the
 * collection; the driver sees every command whatever issued it. And a plugin
 * has to be registered before the 41 schemas compile, which is an import-order
 * trap waiting for the next person to add a model.
 *
 * **What is logged is the query's shape, never its values.** `{ owner: "<id>",
 * status: { $in: "[3]" } }` says which fields were filtered and therefore which
 * index should have been used, which is everything needed to fix a slow query.
 * The values themselves would be email addresses, phone numbers and encrypted
 * NID blobs, and they have no business in a log.
 */

type CommandStartedEvent = mongo.CommandStartedEvent;
type CommandSucceededEvent = mongo.CommandSucceededEvent;
type CommandFailedEvent = mongo.CommandFailedEvent;

/** Housekeeping commands nobody needs timed. */
const IGNORED = new Set([
  "hello",
  "ismaster",
  "isMaster",
  "ping",
  "saslStart",
  "saslContinue",
  "endSessions",
  "killCursors",
  "buildInfo",
  "getParameter",
]);

/** Started commands waiting for their outcome. Capped so a lost event can't leak. */
const MAX_IN_FLIGHT = 5000;

interface InFlight {
  collection: string;
  command: string;
  shape: unknown;
  requestId?: string;
}

/**
 * Replaces every value in a filter with its type, keeping the keys and the
 * operators. Exported for tests.
 */
export function queryShape(value: unknown, depth = 0): unknown {
  if (value == null) return value === null ? "<null>" : undefined;
  if (depth > 4) return "<…>";
  if (Array.isArray(value)) return `[${value.length}]`;
  if (value instanceof Date) return "<date>";
  if (value instanceof RegExp) return "<regex>";
  if (typeof value === "object") {
    // ObjectIds and other BSON values carry a `_bsontype`; they are values.
    const bson = (value as { _bsontype?: string })._bsontype;
    if (bson) return bson === "ObjectId" || bson === "ObjectID" ? "<id>" : `<${bson}>`;
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      out[key] = queryShape(inner, depth + 1);
    }
    return out;
  }
  return `<${typeof value}>`;
}

/** Pulls the collection and the part of the command worth describing. */
export function describeCommand(name: string, command: Record<string, unknown>) {
  const collection =
    name === "getMore"
      ? String(command.collection ?? "?")
      : typeof command[name] === "string"
        ? (command[name] as string)
        : "?";

  let shape: unknown;
  switch (name) {
    case "find":
      shape = { filter: queryShape(command.filter), sort: queryShape(command.sort) };
      break;
    case "aggregate":
      // Stage names, plus the shape of any $match — the stage an index serves.
      shape = Array.isArray(command.pipeline)
        ? (command.pipeline as Record<string, unknown>[]).map((stage) => {
            const op = Object.keys(stage)[0] ?? "?";
            return op === "$match" ? { $match: queryShape(stage.$match) } : op;
          })
        : undefined;
      break;
    case "count":
    case "distinct":
    case "findAndModify":
      shape = queryShape(command.query);
      break;
    case "update":
      shape = queryShape((command.updates as { q?: unknown }[] | undefined)?.[0]?.q);
      break;
    case "delete":
      shape = queryShape((command.deletes as { q?: unknown }[] | undefined)?.[0]?.q);
      break;
    default:
      shape = undefined;
  }
  return { collection, shape };
}

export function attachSlowQueryMonitor(client: mongo.MongoClient, thresholdMs = env.SLOW_QUERY_MS) {
  const inFlight = new Map<number, InFlight>();

  client.on("commandStarted", (event: CommandStartedEvent) => {
    if (IGNORED.has(event.commandName)) return;
    if (inFlight.size >= MAX_IN_FLIGHT) inFlight.clear();
    const { collection, shape } = describeCommand(
      event.commandName,
      event.command as Record<string, unknown>
    );
    inFlight.set(event.requestId, {
      collection,
      command: event.commandName,
      shape,
      // The driver starts the command inside the caller's async context, so
      // the HTTP request that issued it is still visible here.
      requestId: requestContext.getStore()?.requestId,
    });
  });

  const finish = (event: CommandSucceededEvent | CommandFailedEvent, failed: boolean) => {
    const started = inFlight.get(event.requestId);
    if (!started) return;
    inFlight.delete(event.requestId);

    const durationMs = Math.round(event.duration);
    const slow = durationMs >= thresholdMs;
    recordQuery(
      failed ? "failed" : "ok",
      slow
        ? {
            at: new Date().toISOString(),
            collection: started.collection,
            command: started.command,
            durationMs,
            requestId: started.requestId,
          }
        : undefined
    );

    if (slow) {
      log.warn("slow_query", {
        collection: started.collection,
        command: started.command,
        durationMs,
        thresholdMs,
        shape: started.shape,
        requestId: started.requestId,
      });
    }
    const failure = failed ? (event as CommandFailedEvent).failure : undefined;
    const code = (failure as { code?: unknown } | undefined)?.code;
    // A duplicate-key rejection is how the idempotency and payment-claim
    // guards say "already done" — expected, and already answered by the
    // handler, so it is counted but not reported as a failure.
    if (failed && code !== 11000) {
      log.error("query_failed", {
        collection: started.collection,
        command: started.command,
        durationMs,
        // The driver's message names the problem (duplicate key, timeout), not
        // the data; the key values of a duplicate-key error are dropped.
        error: failure?.name,
        code,
        requestId: started.requestId,
      });
    }
  };

  client.on("commandSucceeded", (event: CommandSucceededEvent) => finish(event, false));
  client.on("commandFailed", (event: CommandFailedEvent) => finish(event, true));
}
