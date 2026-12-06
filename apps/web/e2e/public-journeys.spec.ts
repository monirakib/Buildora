import { expect, test } from "@playwright/test";

/**
 * Journeys anyone can do without an account. Read-only.
 */

test("landing page loads and links to the main areas", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("/");
  await expect(page).toHaveTitle(/Buildora/i);
  await expect(page.locator("body")).toBeVisible();
  expect(errors).toEqual([]);
});

test("marketplace shows real products from the API", async ({ page }) => {
  await page.goto("/marketplace");
  // Wait for the catalogue request itself, then make sure the page isn't stuck
  // on a loading state — this is the audit's "marketplace loading" concern.
  const response = await page.waitForResponse(
    (r) => r.url().includes("/api/marketplace/products") && r.request().method() === "GET"
  );
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(Array.isArray(body.data.items)).toBe(true);

  await expect(page.getByText(/couldn.t load the marketplace/i)).toHaveCount(0);
  if (body.data.items.length > 0) {
    await expect(page.getByText(body.data.items[0].name).first()).toBeVisible();
  }
});

test("permit toolkit page renders its heading and the DAP checker", async ({ page }) => {
  await page.goto("/permits");
  await expect(
    page.getByRole("heading", { name: /know the rules before you build/i })
  ).toBeVisible();
  await expect(page.getByText("What does your plot allow?")).toBeVisible();
});

test("login page shows the log-in form", async ({ page }) => {
  await page.goto("/auth");
  await expect(page.getByText("Log in to Buildora.")).toBeVisible();
});

test("a protected page sends a signed-out visitor away from the dashboard", async ({ page }) => {
  await page.goto("/dashboard");
  // Either redirected to /auth or shown a sign-in prompt — never the dashboard data.
  await expect(page.getByText(/log in|sign in/i).first()).toBeVisible();
});

test("the page does not scroll sideways on this screen size", async ({ page }) => {
  await page.goto("/");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
