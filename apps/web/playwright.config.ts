import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests: a real browser clicking through the real app.
 *
 * Playwright starts a private copy of the whole thing, so nothing needs to be
 * running first and the real database is never touched:
 *   - the API on port 4100 with a temporary database and demo accounts
 *     (apps/api/src/test/demo-server.ts)
 *   - a production build of the web app on port 3100, pointed at that API
 *
 * Uses the Google Chrome already installed on the machine (channel: "chrome").
 *
 * Run with: pnpm --filter ./apps/web e2e
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1, // the journeys share one database, so run them one at a time
  reporter: "list",
  use: {
    baseURL: "http://localhost:3100",
    channel: "chrome",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    // A phone-sized window: the course requires a mobile-friendly UI.
    {
      name: "mobile",
      testMatch: /public-journeys/,
      use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    },
  ],
  webServer: [
    {
      command: "pnpm --filter @buildora/api demo:server",
      url: "http://localhost:4100/api/health",
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: "pnpm exec next build && pnpm exec next start -p 3100",
      url: "http://localhost:3100",
      reuseExistingServer: false,
      timeout: 400_000,
      env: { NEXT_PUBLIC_API_URL: "http://localhost:4100" },
    },
  ],
});
