/**
 * Proves the forgot-password flow: the mailed link works exactly once, signs
 * everyone out, never reveals whether an account exists, and is only sent to a
 * confirmed address. Mail is captured instead of sent.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { UserRole } from "@buildora/shared";
import { startTestApi, TEST_PASSWORD, type TestApi } from "./harness";

const sent: { to: string; link?: string }[] = [];

vi.mock("../services/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/email")>()),
  isEmailConfigured: () => true,
  sendEmailOrThrow: vi.fn(async (input: { to: string; link?: string }) => {
    sent.push({ to: input.to, link: input.link });
  }),
  sendEmail: vi.fn(async () => true),
}));

let api: TestApi;

beforeAll(async () => {
  api = await startTestApi();
}, 120_000);

beforeEach(() => {
  sent.length = 0;
});

afterAll(async () => {
  await api?.stop();
});

const forgot = (identifier: string) =>
  api.call("POST", "/auth/forgot-password", undefined, { identifier });

/** The reset mail is sent after the reply, so wait for it to be captured. */
async function mailFor(address: string) {
  await vi.waitFor(() => expect(sent.some((m) => m.to === address)).toBe(true));
  return sent.filter((m) => m.to === address);
}

const tokenFrom = (link?: string) => new URL(link!).searchParams.get("token")!;

describe("asking for a reset link", () => {
  it("answers the same way for an account that does not exist", async () => {
    const real = await api.createUser("reset-real", UserRole.LAND_OWNER);
    expect(real.token).toBeTruthy();

    const known = await forgot("reset-real");
    const unknown = await forgot("nobody-has-this-name");
    expect(unknown.status).toBe(known.status);
    expect(unknown.body).toEqual(known.body);

    await mailFor("reset-real@example.test");
    expect(sent.every((m) => m.to === "reset-real@example.test")).toBe(true);
  });

  it("mails nothing to an address that was never confirmed", async () => {
    const { User } = await import("../models/User");
    await api.createUser("reset-unconfirmed", UserRole.LAND_OWNER);
    await User.updateOne({ username: "reset-unconfirmed" }, { $unset: { emailVerifiedAt: 1 } });

    expect((await forgot("reset-unconfirmed")).status).toBe(200);
    // Give a wrongly sent mail time to show up before concluding none was sent.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(sent).toHaveLength(0);
  });

  it("sends only one link a minute per account", async () => {
    await api.createUser("reset-twice", UserRole.LAND_OWNER);
    await forgot("reset-twice");
    await mailFor("reset-twice@example.test");
    await forgot("reset-twice@example.test");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(sent.filter((m) => m.to === "reset-twice@example.test")).toHaveLength(1);
  });
});

describe("using the link", () => {
  it("sets the new password, ends every login, and works only once", async () => {
    const user = await api.createUser("reset-use", UserRole.LAND_OWNER);
    // Signed in somewhere before the reset.
    expect((await api.call("GET", "/auth/me", user.token)).status).toBe(200);

    await forgot("reset-use");
    const [mail] = await mailFor("reset-use@example.test");
    const token = tokenFrom(mail!.link);

    const reset = await api.call("POST", "/auth/reset-password", undefined, {
      token,
      newPassword: "a-brand-new-password",
    });
    expect(reset.status).toBe(200);

    // The login from before no longer works.
    expect((await api.call("GET", "/auth/me", user.token)).status).toBe(401);
    // The old password is refused and the new one is accepted.
    const oldLogin = await api.call("POST", "/auth/login", undefined, {
      identifier: "reset-use",
      password: TEST_PASSWORD,
    });
    expect(oldLogin.status).toBe(401);
    const newLogin = await api.call("POST", "/auth/login", undefined, {
      identifier: "reset-use",
      password: "a-brand-new-password",
    });
    expect(newLogin.status).toBe(200);

    // The same link cannot be used a second time.
    const again = await api.call("POST", "/auth/reset-password", undefined, {
      token,
      newPassword: "another-password-123",
    });
    expect(again.status).toBe(400);
  });

  it("refuses an expired link, a made-up one, and a short password", async () => {
    await api.createUser("reset-bad", UserRole.LAND_OWNER);
    await forgot("reset-bad");
    const [mail] = await mailFor("reset-bad@example.test");
    const token = tokenFrom(mail!.link);

    const tooShort = await api.call("POST", "/auth/reset-password", undefined, {
      token,
      newPassword: "short",
    });
    expect(tooShort.status).toBe(400);

    const madeUp = await api.call("POST", "/auth/reset-password", undefined, {
      token: "0".repeat(64),
      newPassword: "a-brand-new-password",
    });
    expect(madeUp.status).toBe(400);

    // Age the real link past its hour.
    const { PasswordReset } = await import("../models/PasswordReset");
    await PasswordReset.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    const expired = await api.call("POST", "/auth/reset-password", undefined, {
      token,
      newPassword: "a-brand-new-password",
    });
    expect(expired.status).toBe(400);
    expect(expired.body.error.message).toMatch(/expired/);
  });
});
