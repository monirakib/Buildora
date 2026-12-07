/** Slow requests and queries are reported, without anything private in them. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

let api: TestApi;

beforeAll(async () => {
  // Zero makes everything count as slow. Set before the app reads its settings.
  process.env.SLOW_REQUEST_MS = "0";
  process.env.SLOW_QUERY_MS = "0";
  vi.spyOn(console, "warn").mockImplementation(() => {});
  api = await startTestApi();
}, 120_000);

afterAll(async () => {
  await api?.stop();
});

describe("monitoring", () => {
  it("is for admins only and records patterns, never values", async () => {
    const admin = await api.createUser("boss", UserRole.ADMIN);
    const owner = await api.createUser("owner", UserRole.LAND_OWNER);
    const id = "0123456789abcdef01234567";
    await api.call("GET", `/projects/${id}?search=secret-words`, owner.token);
    await api.call("GET", "/public/progress/private-share-token");

    expect((await api.call("GET", "/admin/monitoring", owner.token)).status).toBe(403);
    const res = await api.call("GET", "/admin/monitoring", admin.token);
    expect(res.status).toBe(200);

    const names = (list: { what: string }[]) => list.map((entry) => entry.what);
    expect(names(res.body.data.slowRequests)).toEqual(
      expect.arrayContaining([
        "GET /api/projects/:id → 404",
        "GET /api/public/progress/:token → 404",
      ])
    );
    expect(names(res.body.data.slowQueries)).toContain("projects.find by _id");
    expect(res.body.data.totals.requests).toBeGreaterThan(4);

    for (const secret of [id, "secret-words", "private-share-token", "boss", "owner@"]) {
      expect(res.text).not.toContain(secret);
    }
  });
});
