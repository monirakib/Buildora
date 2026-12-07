import { defineConfig } from "vitest/config";

/**
 * Mostly unit tests — no database, no network, no server.
 *
 * Everything under src/services that this suite covers is pure: given the same
 * inputs it returns the same output. That is deliberate, and it is what makes
 * the tests worth having, because the logic they cover (a repricing sanity
 * band, a unit alias table, a similarity threshold, a coordinate order) is
 * exactly the kind that fails silently and correctly-looking.
 *
 * The exception is the duplicate-submission suite (`*.db.test.ts`), whose
 * guards are unique indexes and conditional updates and so only mean anything
 * against a real database. Those start a throwaway mongod through
 * mongodb-memory-server (see src/test/harness.ts) — never the Atlas cluster.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    /* Each file gets a clean module registry, so a service that memoises
       something at module scope can't leak it into the next file. */
    isolate: true,
    /* dotenv never overrides a variable that is already set, so this keeps
       apps/api/.env's real connection string out of every test process. A
       test that tried to use it would hit a closed port, not a database. */
    env: { MONGODB_URI: "mongodb://127.0.0.1:9/tests-must-not-use-this" },
    /* The first run downloads mongod for the in-memory server. */
    hookTimeout: 120_000,
    testTimeout: 30_000,
  },
});
