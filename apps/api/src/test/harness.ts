/**
 * Shared setup for the integration tests: a real API talking to a real MongoDB
 * that lives only for the length of the test run.
 *
 * Nothing here may import app code at the top of the file. `config/env.ts`
 * reads the settings the moment it is imported, so the safe values below have
 * to be in `process.env` first — hence the `await import(...)` calls.
 * (dotenv never overrides a variable that is already set, so these win over
 * whatever is in apps/api/.env.)
 */
import type { AddressInfo } from "node:net";
// The "-core" package downloads MongoDB the first time a test runs, not on every
// `pnpm install`, so the Render and Vercel builds aren't slowed by it.
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { UserRole, VerificationStatus } from "@buildora/shared";

export const TEST_PASSWORD = "integration-test-password";

/** Empty means "not configured": no email, uploads, AI or payments leave the machine. */
const OFFLINE_SETTINGS = {
  NODE_ENV: "test",
  DNS_SERVERS: "",
  RESEND_API_KEY: "",
  SMTP_USER: "",
  SMTP_PASSWORD: "",
  GROQ_API_KEY: "",
  GEMINI_API_KEY: "",
  CLOUDINARY_CLOUD_NAME: "",
  CLOUDINARY_API_KEY: "",
  CLOUDINARY_API_SECRET: "",
  VAPID_PUBLIC_KEY: "",
  VAPID_PRIVATE_KEY: "",
  ORS_API_KEY: "",
  SSLCZ_STORE_ID: "",
  SSLCZ_STORE_PASSWORD: "",
};

/** Starts a temporary MongoDB and points the app at it. Call before importing app code. */
export async function useThrowawayDb(settings: Record<string, string> = {}) {
  const mongo = await MongoMemoryServer.create();
  const uri = mongo.getUri("buildora_test");
  // Belt and braces: these tests write and delete data, so never a remote database.
  if (!uri.startsWith("mongodb://127.0.0.1")) throw new Error(`Refusing to test against ${uri}`);
  Object.assign(process.env, OFFLINE_SETTINGS, settings, { MONGODB_URI: uri });

  // The settings above only reach the app if config/env.ts hasn't been loaded
  // yet. A test file that imports app code at the top (a model, or a service
  // that uses one) loads it first, from apps/api/.env — which on a developer's
  // machine points at the real database, with the real email and AI keys. That
  // happened once and a test wrote its users into Atlas. So check what the app
  // will actually use, and stop before anything connects if it isn't ours.
  const { env } = await import("../config/env");
  if (env.MONGODB_URI !== uri) {
    await mongo.stop();
    throw new Error(
      "The app's settings were loaded before the test database was set up, so it would use " +
        "the database in .env. Import app code inside the test (await import(...)) after " +
        "startTestApi / useThrowawayDb, never at the top of a test file."
    );
  }
  return mongo;
}

export async function startTestApi(settings: Record<string, string> = {}) {
  const mongo = await useThrowawayDb(settings);

  const { default: mongoose } = await import("mongoose");
  const { connectDb } = await import("../db/mongoose");
  const { createApp } = await import("../app");
  const { User } = await import("../models/User");
  const { hashPassword } = await import("../services/password");

  // The throwaway URI, named outright rather than read back from settings.
  await connectDb({ uri: process.env.MONGODB_URI, autoIndex: true });
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

  /** Sends one request and returns the status plus parsed JSON (if any). */
  async function call(method: string, path: string, token?: string, body?: unknown) {
    const res = await fetch(base + path, {
      method,
      redirect: "manual", // the payment callbacks redirect to the web app, which isn't running
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return { status: res.status, body: json, text };
  }

  /** Creates a verified account and logs it in through the real login route. */
  async function createUser(username: string, role: UserRole) {
    const user = await User.create({
      name: username,
      username,
      email: `${username}@example.test`,
      emailVerifiedAt: new Date(),
      passwordHash: await hashPassword(TEST_PASSWORD),
      role,
      verificationStatus: VerificationStatus.APPROVED,
    });
    const login = await call("POST", "/auth/login", undefined, {
      identifier: username,
      password: TEST_PASSWORD,
    });
    if (login.status !== 200) throw new Error(`Login failed for ${username}: ${login.text}`);
    return { id: user._id, token: login.body.data.token as string };
  }

  async function stop() {
    server.close();
    await mongoose.disconnect();
    await mongo.stop();
  }

  return { base, call, createUser, stop };
}

export type TestApi = Awaited<ReturnType<typeof startTestApi>>;
