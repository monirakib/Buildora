/**
 * Proves a login follows the browser through its own updates but not to a
 * different browser, and that the rate limiter forgets old windows without
 * needing a sweep on every request.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { UserRole } from "@buildora/shared";
import { startTestApi, TEST_PASSWORD, type TestApi } from "./harness";
import { sameBrowser } from "../utils/userAgent";

const CHROME_130 =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const CHROME_131 =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";

describe("sameBrowser", () => {
  it("ignores version numbers, so a browser update is the same browser", () => {
    expect(sameBrowser(CHROME_130, CHROME_131)).toBe(true);
  });

  it("tells a different browser or a different system apart", () => {
    expect(sameBrowser(CHROME_130, FIREFOX)).toBe(false);
    expect(sameBrowser(CHROME_130, ANDROID_CHROME)).toBe(false);
  });

  it("treats a missing User-Agent as different from a real one", () => {
    expect(sameBrowser(undefined, CHROME_130)).toBe(false);
    expect(sameBrowser(undefined, undefined)).toBe(true);
  });
});

describe("a login's browser binding", () => {
  let api: TestApi;
  let username: string;

  beforeAll(async () => {
    api = await startTestApi();
    username = "binder";
    await api.createUser(username, UserRole.LAND_OWNER);
  }, 120_000);

  afterAll(async () => {
    await api?.stop();
  });

  /** Signs in claiming a given browser, then returns a function to call /auth/me as any browser. */
  async function loginAs(userAgent: string) {
    const login = await fetch(api.base + "/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": userAgent },
      body: JSON.stringify({ identifier: username, password: TEST_PASSWORD }),
    });
    const token = ((await login.json()) as { data: { token: string } }).data.token;
    return (as: string) =>
      fetch(api.base + "/auth/me", {
        headers: { authorization: `Bearer ${token}`, "user-agent": as },
      }).then((r) => r.status);
  }

  it("keeps working after the browser updates to a new version", async () => {
    const me = await loginAs(CHROME_130);
    expect(await me(CHROME_130)).toBe(200);
    expect(await me(CHROME_131)).toBe(200);
  });

  it("ends the login when the token turns up in a different browser", async () => {
    const me = await loginAs(CHROME_130);
    expect(await me(FIREFOX)).toBe(401);
    // Revoked, not just refused once: the right browser can't use it any more either.
    expect(await me(CHROME_130)).toBe(401);
  });
});

describe("rateLimit windows", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Runs a request through the limiter and reports whether it was let through. */
  async function allowed(
    limiter: ReturnType<(typeof import("../middleware/rateLimit"))["rateLimit"]>
  ) {
    let passed = false;
    const res = {
      setHeader: () => undefined,
      status: () => ({ json: () => undefined }),
    };
    limiter({ ip: "1.2.3.4" } as never, res as never, () => {
      passed = true;
    });
    return passed;
  }

  it("counts within a window, then starts a fresh one once it has expired", async () => {
    vi.useFakeTimers();
    const { rateLimit } = await import("../middleware/rateLimit");
    const limiter = rateLimit({ windowMs: 1000, max: 2 });

    expect(await allowed(limiter)).toBe(true);
    expect(await allowed(limiter)).toBe(true);
    expect(await allowed(limiter)).toBe(false); // third inside the window

    vi.advanceTimersByTime(1001);
    expect(await allowed(limiter)).toBe(true); // the old window no longer counts
  });
});
