import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { requestLog } from "../middleware/requestLog";
import { metricsSnapshot } from "../services/metrics";
import { attachSlowQueryMonitor } from "./slowQuery";

/**
 * The slow-query report and the request log, end to end: a real query through
 * a real driver, timed by the real command monitor, tied back to the HTTP
 * request that made it — and with no request value anywhere in the output.
 */

let server: MongoMemoryServer;
let url: string;
let close: () => void;
const lines: string[] = [];

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { monitorCommands: true });
  // Threshold 0: every query counts as slow, so the test doesn't depend on
  // how fast this machine is.
  attachSlowQueryMonitor(mongoose.connection.getClient(), 0);

  const capture = (line: unknown) => lines.push(String(line));
  vi.spyOn(console, "log").mockImplementation(capture);
  vi.spyOn(console, "error").mockImplementation(capture);

  const app = express();
  app.use(requestLog);
  app.get("/api/people/:id", async (req, res) => {
    await mongoose.connection.collection("people").findOne({ email: req.query.email });
    res.status(500).json({ error: { message: "Internal server error" } });
  });
  const listener = app.listen(0);
  await new Promise<void>((r) => listener.once("listening", () => r()));
  url = `http://127.0.0.1:${(listener.address() as AddressInfo).port}`;
  close = () => listener.close();
});

afterAll(async () => {
  close();
  vi.restoreAllMocks();
  await mongoose.disconnect();
  await server.stop();
});

describe("slow-query reporting", () => {
  it("reports a slow query with its shape, tied to the request, and logs no values", async () => {
    const res = await fetch(
      `${url}/api/people/abc123?email=secret.person%40example.com&token=t0k3n`
    );
    const requestId = res.headers.get("x-request-id");
    expect(requestId).toBeTruthy();

    const events = lines.map((l) => JSON.parse(l) as Record<string, any>);
    const slow = events.find((e) => e.event === "slow_query" && e.collection === "people");
    expect(slow).toMatchObject({
      command: "find",
      shape: { filter: { email: "<string>" } },
      requestId,
    });

    const request = events.find((e) => e.event === "http_request" && e.requestId === requestId);
    // The route pattern, never the concrete path or the query string.
    expect(request).toMatchObject({ method: "GET", route: "/api/people/:id", status: 500 });

    const everything = lines.join("\n");
    expect(everything).not.toContain("secret.person");
    expect(everything).not.toContain("t0k3n");
    expect(everything).not.toContain("abc123");

    const snapshot = metricsSnapshot();
    expect(snapshot.queries.slow).toBeGreaterThan(0);
    expect(snapshot.routes.find((r) => r.route === "GET /api/people/:id")?.serverErrors).toBe(1);
  });
});
