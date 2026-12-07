import { afterEach, describe, expect, it, vi } from "vitest";
import { describeCommand, queryShape } from "../db/slowQuery";
import { redact } from "./logger";
import { metricsSnapshot, percentile, recordRequest, resetMetrics } from "./metrics";

/**
 * Monitoring must never become the leak. These pin down that secrets and
 * personal values can't reach a log line, and that the numbers reported are
 * the right numbers.
 */

afterEach(() => {
  resetMetrics();
  vi.restoreAllMocks();
});

describe("redact", () => {
  it("removes credentials and identity numbers at any depth", () => {
    const out = redact({
      email: "owner@example.com",
      password: "hunter2",
      user: { passwordHash: "$argon2id$…", nidNumber: "1234567890", profile: { nidKeyBlind: "x" } },
      headers: { Authorization: "Bearer abc", cookie: "refresh=…" },
      GEMINI_API_KEY: "key",
      sslcz: { store_passwd: "p" },
      bankAccount: "0123",
      refreshToken: "t",
    }) as Record<string, any>;

    expect(out.password).toBe("[redacted]");
    expect(out.user.passwordHash).toBe("[redacted]");
    expect(out.user.nidNumber).toBe("[redacted]");
    expect(out.user.profile.nidKeyBlind).toBe("[redacted]");
    expect(out.headers.Authorization).toBe("[redacted]");
    expect(out.headers.cookie).toBe("[redacted]");
    expect(out.GEMINI_API_KEY).toBe("[redacted]");
    expect(out.sslcz.store_passwd).toBe("[redacted]");
    expect(out.bankAccount).toBe("[redacted]");
    expect(out.refreshToken).toBe("[redacted]");
    // Ordinary fields survive, so the log is still useful.
    expect(out.email).toBe("owner@example.com");
  });

  it("keeps an error's name, message and stack", () => {
    const out = redact(new Error("boom")) as Record<string, unknown>;
    expect(out.message).toBe("boom");
    expect(String(out.stack)).toContain("boom");
  });
});

describe("query shapes", () => {
  it("keeps the fields and operators of a filter but none of its values", () => {
    const shape = queryShape({
      email: "owner@example.com",
      phone: "01711111111",
      status: { $in: ["PLACED", "CONFIRMED"] },
      createdAt: { $gte: new Date() },
      name: /rahim/i,
    });
    expect(shape).toEqual({
      email: "<string>",
      phone: "<string>",
      status: { $in: "[2]" },
      createdAt: { $gte: "<date>" },
      name: "<regex>",
    });
    expect(JSON.stringify(shape)).not.toContain("example.com");
    expect(JSON.stringify(shape)).not.toContain("0171");
  });

  it("describes the common commands by collection and filter shape", () => {
    expect(
      describeCommand("find", { find: "projects", filter: { owner: "x" }, sort: { createdAt: -1 } })
    ).toEqual({
      collection: "projects",
      shape: { filter: { owner: "<string>" }, sort: { createdAt: "<number>" } },
    });
    expect(
      describeCommand("aggregate", {
        aggregate: "proposals",
        pipeline: [{ $match: { status: "PENDING" } }, { $group: { _id: "$project" } }],
      })
    ).toEqual({ collection: "proposals", shape: [{ $match: { status: "<string>" } }, "$group"] });
    expect(
      describeCommand("update", { update: "carts", updates: [{ q: { user: "u" } }] }).shape
    ).toEqual({
      user: "<string>",
    });
  });
});

describe("metrics", () => {
  it("computes nearest-rank percentiles", () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(values, 50)).toBe(50);
    expect(percentile(values, 95)).toBe(95);
    expect(percentile([], 95)).toBe(0);
  });

  it("counts requests, client errors, server errors and slow ones per route", () => {
    recordRequest("GET /api/projects/:id", 200, 40, false);
    recordRequest("GET /api/projects/:id", 404, 10, false);
    recordRequest("GET /api/projects/:id", 500, 2000, true);
    const [row] = metricsSnapshot().routes;
    expect(row).toMatchObject({
      route: "GET /api/projects/:id",
      count: 3,
      clientErrors: 1,
      serverErrors: 1,
      slow: 1,
      maxMs: 2000,
    });
  });
});
