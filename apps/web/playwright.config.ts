import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests: a real browser clicking through the real app.
 *
 * - Uses the Google Chrome already installed on the machine (channel: "chrome"),
 *   so there is no separate browser download.
 * - Starts the web app itself if it isn't already running on port 3000.
 * - The API must be running too (`pnpm dev` from the repo root). These tests
 *   only read data — nothing here creates or changes records.
 *
 * Run with: pnpm --filter ./apps/web e2e
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3000",
    channel: "chrome",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    // A phone-sized window: the course requires a mobile-friendly UI.
    { name: "mobile", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
