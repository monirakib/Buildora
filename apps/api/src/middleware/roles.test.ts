import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { UserRole } from "@buildora/shared";
import { requireRole } from "./roles";

// A tiny fake of Express's `res` — it records the status and body that were sent.
function fakeRes() {
  const res = { statusCode: 200, body: undefined as unknown } as {
    statusCode: number;
    body: unknown;
    status: (code: number) => typeof res;
    json: (body: unknown) => typeof res;
  };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
}

function run(roles: UserRole[], auth?: { role: UserRole }) {
  const req = { auth } as unknown as Request;
  const res = fakeRes();
  const next = vi.fn();
  requireRole(...roles)(req, res as unknown as Response, next);
  return { res, next };
}

describe("requireRole", () => {
  it("answers 401 when nobody is logged in", () => {
    const { res, next } = run([UserRole.ADMIN]);
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("answers 403 when the role is not allowed", () => {
    const { res, next } = run([UserRole.ADMIN], { role: UserRole.LAND_OWNER });
    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("lets an allowed role through", () => {
    const { res, next } = run([UserRole.SUPPLIER, UserRole.CONTRACTOR], {
      role: UserRole.CONTRACTOR,
    });
    expect(next).toHaveBeenCalledOnce();
    expect(res.statusCode).toBe(200);
  });

  it("does not let a land owner act as a seller or admin", () => {
    const owner = { role: UserRole.LAND_OWNER };
    expect(run([UserRole.SUPPLIER, UserRole.CONTRACTOR], owner).res.statusCode).toBe(403);
    expect(run([UserRole.ADMIN], owner).res.statusCode).toBe(403);
  });
});
