import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";

/**
 * Boots the real Express app (no database connection needed) and checks that
 * protected routes refuse anonymous and forged requests. Both are rejected
 * before any database query runs, so this stays a fast, offline test.
 */
let server: Server;
let base: string;

beforeAll(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

// [method, path] for routes that must need a login.
const PROTECTED: [string, string][] = [
  ["POST", "/api/payments/checkout"],
  ["GET", "/api/marketplace/products/mine"],
  ["POST", "/api/marketplace/products"],
  ["GET", "/api/admin/overview"],
  ["GET", "/api/admin/users"],
  ["PATCH", "/api/admin/users/abc/role"],
  ["POST", "/api/admin/broadcasts"],
];

describe("protected routes", () => {
  it.each(PROTECTED)("%s %s refuses a request with no token", async (method, path) => {
    const res = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json" },
      body: method === "GET" ? undefined : "{}",
    });
    expect(res.status).toBe(401);
  });

  it("refuses a token signed with the wrong secret", async () => {
    const forged = await new SignJWT({ sub: "1", role: "ADMIN", sid: "x" })
      .setProtectedHeader({ alg: "HS256" })
      .sign(new TextEncoder().encode("not-the-real-secret"));
    const res = await fetch(`${base}/api/admin/overview`, {
      headers: { authorization: `Bearer ${forged}` },
    });
    expect(res.status).toBe(401);
  });

  it("refuses a malformed Authorization header", async () => {
    const res = await fetch(`${base}/api/admin/overview`, {
      headers: { authorization: "Token abc" },
    });
    expect(res.status).toBe(401);
  });
});

describe("public routes", () => {
  it("serves the health check without a token", async () => {
    const res = await fetch(`${base}/api/health`);
    expect(res.status).toBe(200);
  });
});
