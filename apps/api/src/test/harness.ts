import type { AddressInfo } from "node:net";
import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import type { UserRole } from "@buildora/shared";
import { errorHandler } from "../middleware/error";

/**
 * Integration-test plumbing: a throwaway MongoDB and a tiny HTTP server.
 *
 * The duplicate-submission guards this suite covers only mean anything against
 * a real database — a unique index or a conditional update is the whole
 * mechanism, and a mock would just agree with whatever the test assumed. So
 * each file gets its own mongod from mongodb-memory-server, which is never the
 * Atlas cluster: vitest.config.ts also points MONGODB_URI at a dead port so
 * nothing can reach it by accident.
 */

let server: MongoMemoryServer | undefined;

export async function startTestDb(models: mongoose.Model<never>[] = []) {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { autoIndex: false });
  // Build the indexes up front: the guards under test *are* indexes, and a
  // race against a background build would make the tests flaky.
  for (const m of models) await m.createIndexes();
}

export async function stopTestDb() {
  await mongoose.disconnect();
  await server?.stop();
  server = undefined;
}

export async function clearTestDb() {
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
}

/**
 * Stands in for requireAuth: the test names the caller in headers, so a
 * handler sees exactly the `req.auth` the real middleware would give it.
 */
function fakeAuth(req: Request, _res: Response, next: NextFunction) {
  const sub = req.get("x-test-user");
  if (sub) {
    req.auth = {
      sub,
      role: (req.get("x-test-role") ?? "LAND_OWNER") as UserRole,
    } as Request["auth"];
  }
  next();
}

export interface TestServer {
  url: string;
  close(): Promise<void>;
}

/** Mounts `handlers` at `method path` behind fake auth and the real error handler. */
export async function serve(
  routes: { method: "get" | "post"; path: string; handlers: RequestHandler[] }[]
): Promise<TestServer> {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));
  app.use(fakeAuth);
  for (const r of routes) app[r.method](r.path, ...r.handlers);
  app.use(errorHandler);

  const listener = app.listen(0);
  await new Promise<void>((resolve) => listener.once("listening", () => resolve()));
  const { port } = listener.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => listener.close(() => resolve())),
  };
}

/** A POST as a given user. Returns status, parsed body and headers. */
export async function post(
  url: string,
  body: unknown,
  opts: { user?: string; role?: string; key?: string; form?: boolean } = {}
) {
  const headers: Record<string, string> = {
    "Content-Type": opts.form ? "application/x-www-form-urlencoded" : "application/json",
  };
  if (opts.user) headers["x-test-user"] = opts.user;
  if (opts.role) headers["x-test-role"] = opts.role;
  if (opts.key) headers["Idempotency-Key"] = opts.key;
  const res = await fetch(url, {
    method: "POST",
    headers,
    body: opts.form
      ? new URLSearchParams(body as Record<string, string>).toString()
      : JSON.stringify(body),
    redirect: "manual",
  });
  const text = await res.text();
  let json: unknown = text;
  try {
    json = JSON.parse(text);
  } catch {
    // plain-text responses (the IPN) stay as text
  }
  return { status: res.status, body: json as Record<string, unknown>, headers: res.headers };
}

/** A fresh ObjectId, or the ObjectId for an id string the test already has. */
export const oid = (id?: string) => new mongoose.Types.ObjectId(id);
