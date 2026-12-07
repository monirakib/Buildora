import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Request, Response } from "express";
import { IdempotencyKey } from "../models/IdempotencyKey";
import {
  clearTestDb,
  oid,
  post,
  serve,
  startTestDb,
  stopTestDb,
  type TestServer,
} from "../test/harness";
import { idempotent } from "./idempotency";

/**
 * The replay rule, against a real unique index.
 *
 * The handler behind the middleware counts how often it actually runs and
 * waits a little before answering, so concurrent duplicates genuinely overlap
 * with the first request instead of arriving after it has finished.
 */

let runs = 0;
let app: TestServer;

async function slowCreate(req: Request, res: Response) {
  runs += 1;
  await new Promise((r) => setTimeout(r, 150));
  if (req.body?.fail === "client") {
    return res.status(400).json({ error: { message: "bad input" } });
  }
  if (req.body?.fail === "server") throw new Error("boom");
  return res.status(201).json({ data: { run: runs, echo: req.body?.item } });
}

beforeAll(async () => {
  await startTestDb([IdempotencyKey as never]);
  app = await serve([
    { method: "post", path: "/things", handlers: [idempotent("thing-create"), slowCreate] },
  ]);
});
afterAll(async () => {
  await app.close();
  await stopTestDb();
});
beforeEach(() => {
  runs = 0;
});
afterEach(clearTestDb);

describe("idempotent()", () => {
  it("runs the handler once and replays the stored response for a repeat", async () => {
    const user = String(oid());
    const first = await post(
      `${app.url}/things`,
      { item: "cement" },
      { user, key: "key-aaaaaaaa" }
    );
    const again = await post(
      `${app.url}/things`,
      { item: "cement" },
      { user, key: "key-aaaaaaaa" }
    );

    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(again.body).toEqual(first.body);
    expect(again.headers.get("idempotent-replayed")).toBe("true");
    expect(runs).toBe(1);
  });

  it("lets exactly one of several concurrent duplicates run", async () => {
    const user = String(oid());
    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        post(`${app.url}/things`, { item: "rod" }, { user, key: "key-concurrent" })
      )
    );

    expect(runs).toBe(1);
    const created = results.filter((r) => r.status === 201);
    const inProgress = results.filter((r) => r.status === 409);
    // The first wins; the rest either arrived while it ran (409, retry later)
    // or after it finished (a replay of the same 201). Never a second run.
    expect(created.length + inProgress.length).toBe(6);
    expect(created.length).toBeGreaterThanOrEqual(1);
    for (const r of inProgress) {
      expect((r.body.error as { code: string }).code).toBe("DUPLICATE_REQUEST_IN_PROGRESS");
    }
  });

  it("refuses a key reused with a different body", async () => {
    const user = String(oid());
    await post(`${app.url}/things`, { item: "brick" }, { user, key: "key-bbbbbbbb" });
    const changed = await post(
      `${app.url}/things`,
      { item: "sand" },
      { user, key: "key-bbbbbbbb" }
    );

    expect(changed.status).toBe(422);
    expect((changed.body.error as { code: string }).code).toBe("IDEMPOTENCY_KEY_REUSED");
    expect(runs).toBe(1);
  });

  it("releases the key after a 4xx so a corrected request can run", async () => {
    const user = String(oid());
    const bad = await post(`${app.url}/things`, { fail: "client" }, { user, key: "key-cccccccc" });
    const fixed = await post(`${app.url}/things`, { item: "tile" }, { user, key: "key-cccccccc" });

    expect(bad.status).toBe(400);
    expect(fixed.status).toBe(201);
    expect(runs).toBe(2);
  });

  it("releases the key after a 5xx so a retry runs again", async () => {
    const user = String(oid());
    const failed = await post(
      `${app.url}/things`,
      { fail: "server" },
      { user, key: "key-dddddddd" }
    );
    expect(failed.status).toBe(500);
    expect(await IdempotencyKey.countDocuments()).toBe(0);
  });

  it("scopes keys to the user — the same key from someone else is a separate request", async () => {
    await post(`${app.url}/things`, { item: "x" }, { user: String(oid()), key: "key-shared01" });
    const other = await post(
      `${app.url}/things`,
      { item: "x" },
      { user: String(oid()), key: "key-shared01" }
    );

    expect(other.status).toBe(201);
    expect(other.headers.get("idempotent-replayed")).toBeNull();
    expect(runs).toBe(2);
  });

  it("does nothing without a key, so existing callers behave as before", async () => {
    const user = String(oid());
    await post(`${app.url}/things`, { item: "y" }, { user });
    await post(`${app.url}/things`, { item: "y" }, { user });
    expect(runs).toBe(2);
  });

  it("rejects a malformed key", async () => {
    const res = await post(
      `${app.url}/things`,
      { item: "z" },
      { user: String(oid()), key: "short" }
    );
    expect(res.status).toBe(400);
    expect(runs).toBe(0);
  });

  it("takes over a PENDING key whose request died, instead of blocking it for a day", async () => {
    const user = oid();
    // Run once so the record holds the real request hash, then wind it back to
    // what a request that crashed mid-flight leaves behind: PENDING, and old.
    await post(`${app.url}/things`, { item: "w" }, { user: String(user), key: "key-stale001" });
    await IdempotencyKey.updateOne(
      { key: "key-stale001" },
      { $set: { state: "PENDING", updatedAt: new Date(Date.now() - 10 * 60_000) } },
      { timestamps: false }
    );

    const retried = await post(
      `${app.url}/things`,
      { item: "w" },
      { user: String(user), key: "key-stale001" }
    );
    expect(retried.status).toBe(201);
    expect(runs).toBe(2);
  });
});
