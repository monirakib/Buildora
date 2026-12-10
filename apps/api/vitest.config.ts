import { defineConfig } from "vitest/config";

/**
 * Two kinds of test live here.
 *
 * Unit tests (src/services, src/middleware): no database, no network. Given the
 * same inputs they return the same output, which is what makes them worth
 * having — the logic they cover (a repricing sanity band, a unit alias table, a
 * similarity threshold, a coordinate order) fails silently and correctly-looking.
 *
 * Integration tests (src/test): the real API against a throwaway MongoDB on this
 * machine (see src/test/harness.ts). They never touch Atlas or any outside
 * service. The first run downloads MongoDB once.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    /* Downloads the MongoDB program once, before the test files race to. */
    globalSetup: ["./src/test/globalSetup.ts"],
    /* Each file gets a clean module registry, so a service that memoises
       something at module scope can't leak it into the next file. */
    isolate: true,
    /* Every integration file starts its own MongoDB, and a laptop that starts
       more than two at once can refuse the connections (ECONNREFUSED), which
       looks like a real failure. Two at a time keeps runs repeatable. */
    maxWorkers: 2,
    /* The first request in a file can wait on that database starting up. */
    testTimeout: 15_000,
  },
});
