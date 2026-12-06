import { expect, test } from "@playwright/test";

/**
 * A logged-in land owner. Needs the throwaway account from `pnpm seed:e2e`
 * (apps/api) and the same password in E2E_PASSWORD when running the tests:
 *
 *   $env:E2E_PASSWORD = "..."; pnpm --filter ./apps/web e2e
 *
 * Skipped automatically when E2E_PASSWORD isn't set.
 */
const password = process.env.E2E_PASSWORD;
test.skip(!password, "E2E_PASSWORD not set");

test("land owner can log in, reach the dashboard", async ({ page }) => {
  await page.goto("/auth");
  await page.locator('input[autocomplete="username"]').fill("e2e_landowner");
  await page.locator('input[autocomplete="current-password"]').fill(password!);
  await page.locator('button[type="submit"]').click();

  await page.waitForURL("**/dashboard");
  // The dashboard greets the user by first name: "Good evening, E2E."
  await expect(page.getByRole("heading", { name: /good (morning|afternoon|evening), E2E/i })).toBeVisible();
});

test("a wrong password is refused and stays on the login page", async ({ page }) => {
  await page.goto("/auth");
  await page.locator('input[autocomplete="username"]').fill("e2e_landowner");
  await page.locator('input[autocomplete="current-password"]').fill("definitely-wrong-pass");
  await page.locator('button[type="submit"]').click();

  await expect(page.getByText(/invalid credentials/i)).toBeVisible();
  await expect(page).toHaveURL(/\/auth/);
});
