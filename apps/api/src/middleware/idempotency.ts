import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { IdempotencyKey } from "../models/IdempotencyKey";
import { log } from "../services/logger";

/**
 * Makes a POST safe to repeat.
 *
 * The web app sends an `Idempotency-Key` header — a random id it generates once
 * per action and re-sends on every retry of that action. The first request with
 * a key runs normally and its response is stored; a repeat gets the stored
 * response back, marked `Idempotent-Replayed: true`, and the handler never runs
 * a second time. So a double-clicked "Place order", or a "Submit bid" retried
 * after the connection dropped mid-response, produces one order and one bid.
 *
 * Three cases a repeat can land in, and what each answers:
 *
 *   - the first attempt **finished** → its stored response, replayed;
 *   - the first attempt is **still running** → 409 DUPLICATE_REQUEST_IN_PROGRESS,
 *     because running it again concurrently is exactly the race this exists
 *     to prevent;
 *   - the key arrives with a **different body** → 422 IDEMPOTENCY_KEY_REUSED,
 *     since replaying an answer to a different question would be a lie.
 *
 * Only successful (2xx) responses are kept. A 4xx means nothing happened — the
 * form had an error, the item was already paid — so the key is released and the
 * user can correct the form and send it again under the same key. A 5xx is
 * released for the same reason: the attempt failed and a retry should run.
 *
 * The header is optional, so callers that don't send one (scripts, older
 * clients) behave exactly as before. The handlers behind it carry their own
 * database-level guards as well (unique indexes, payment claims, an atomic cart
 * claim); this layer is what turns a repeat into a clean replay rather than an
 * error.
 *
 * Mount it after `requireAuth`: keys are scoped to the signed-in user, so one
 * user can never replay — or collide with — another's response.
 */

export const IDEMPOTENCY_HEADER = "Idempotency-Key";

/** Long enough to be unguessable, short enough to index. UUIDs fit. */
const KEY_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

/**
 * A PENDING record older than this belongs to a request that died mid-flight
 * (the instance restarted, say). Without a cut-off that key would answer "in
 * progress" for a day.
 */
const STALE_PENDING_MS = 2 * 60 * 1000;

function hashRequest(req: Request): string {
  return createHash("sha256")
    .update(JSON.stringify({ params: req.params ?? {}, body: req.body ?? {} }))
    .digest("hex");
}

function isDuplicateKey(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: number }).code === 11000;
}

export function idempotent(scope: string) {
  return async function idempotency(req: Request, res: Response, next: NextFunction) {
    const key = req.get(IDEMPOTENCY_HEADER);
    if (!key || !req.auth) return next();

    if (!KEY_PATTERN.test(key)) {
      return res.status(400).json({
        error: {
          code: "INVALID_IDEMPOTENCY_KEY",
          message: "Idempotency-Key must be 8 to 128 letters, digits, dashes or underscores",
        },
      });
    }

    const user = req.auth.sub;
    const requestHash = hashRequest(req);

    let recordId: unknown;
    try {
      const created = await IdempotencyKey.create({ user, scope, key, requestHash });
      recordId = created._id;
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;

      const existing = await IdempotencyKey.findOne({ user, scope, key });
      if (!existing) {
        // Expired between our insert and this read. Vanishingly rare; asking
        // for a retry is honest and the retry will simply run.
        return res.status(409).json({
          error: { code: "DUPLICATE_REQUEST_IN_PROGRESS", message: "Please try that again." },
        });
      }

      if (existing.requestHash !== requestHash) {
        return res.status(422).json({
          error: {
            code: "IDEMPOTENCY_KEY_REUSED",
            message: "This request key was already used for a different request.",
          },
        });
      }

      if (existing.state === "DONE" && existing.status && existing.bodyJson !== undefined) {
        log.info("idempotent_replay", { scope, userId: user, requestId: res.locals.requestId });
        res.setHeader("Idempotent-Replayed", "true");
        return res.status(existing.status).type("application/json").send(existing.bodyJson);
      }

      // Still PENDING. Take it over only if its owner has evidently died, and
      // only atomically — two retries racing for a stale key must not both
      // win, so the filter pins the exact `updatedAt` we read.
      const stale = Date.now() - existing.updatedAt.getTime() > STALE_PENDING_MS;
      const takenOver = stale
        ? await IdempotencyKey.findOneAndUpdate(
            { _id: existing._id, state: "PENDING", updatedAt: existing.updatedAt },
            { $set: { updatedAt: new Date() } },
            { returnDocument: "after", timestamps: false }
          )
        : null;
      if (!takenOver) {
        log.info("idempotent_in_progress", {
          scope,
          userId: user,
          requestId: res.locals.requestId,
        });
        return res.status(409).json({
          error: {
            code: "DUPLICATE_REQUEST_IN_PROGRESS",
            message: "This request is already being processed. Wait a moment before trying again.",
          },
        });
      }
      recordId = takenOver._id;
    }

    /**
     * Store the answer *before* it is sent. Stored after, there would be a
     * window where the client already has its response, retries, and finds the
     * record still PENDING. Every handler behind this middleware answers with
     * `res.json`, and so does the error handler, so this one hook sees every
     * outcome — success, a 4xx, and a thrown error turned into a 500.
     */
    let settled = false;
    const json = res.json.bind(res);
    res.json = (body: unknown) => {
      if (settled) return json(body);
      settled = true;
      const status = res.statusCode;
      const store =
        status >= 200 && status < 300
          ? IdempotencyKey.updateOne(
              { _id: recordId },
              { $set: { state: "DONE", status, bodyJson: JSON.stringify(body) } }
            )
          : IdempotencyKey.deleteOne({ _id: recordId });
      store
        .catch((err: unknown) =>
          log.error("idempotency_store_failed", {
            scope,
            error: err,
            requestId: res.locals.requestId,
          })
        )
        .finally(() => json(body));
      return res;
    };

    // Deliberately no release when the client hangs up: the handler is still
    // running and will finish the action, so freeing the key then would let a
    // retry run it a second time. A request that dies outright is covered by
    // the stale-PENDING takeover above.
    next();
  };
}
