import type { BrowserContext, Page } from "@playwright/test";
import { expect, test, watch } from "./fixtures";

/** What the screens do when something goes wrong, and on a phone. */

// Signing in is rate limited, so one signed-in browser serves the whole file.
// Each test opens its own tab in it.
let context: BrowserContext;
let project = ""; // the path of the demo project
const errors: string[] = [];

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext({
    baseURL: "http://localhost:3100",
    viewport: { width: 1280, height: 800 },
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto("/auth");
  await page.locator('input[autocomplete="username"]').fill("demo_architect");
  await page.locator('input[autocomplete="current-password"]').fill("demo-password-123");
  await page.locator('button[type="submit"]').click();
  await page.waitForURL("**/dashboard");
  await page.goto("/projects");
  await page.getByRole("link", { name: /Lakeview Family House/ }).click();
  await page.waitForURL(/\/projects\/[a-f0-9]{24}/);
  project = new URL(page.url()).pathname;
  await page.close();
});

test.afterAll(async () => {
  await context.close();
});

test.afterEach(() => {
  expect(errors.splice(0)).toEqual([]);
});

async function newTab(): Promise<Page> {
  const page = await context.newPage();
  await watch(page, errors);
  return page;
}

/** Opens the studio and waits until the engine has started. */
async function openStudio(page: Page) {
  await page.goto(`${project}/studio`);
  // The loading cover gets the class "off" once the engine is ready for input.
  await expect(page.locator("#boot")).toHaveClass(/off/);
}

test("a part of a project that fails to load says so, and can be retried", async () => {
  const page = await newTab();

  // Make one request fail, as if that part of the API were down.
  let down = true;
  await page.route("**/api/projects/*/contract", (route) =>
    down ? route.abort() : route.continue()
  );
  await page.goto(project);
  const message = page.getByText("Couldn't load the design contract");
  await expect(message).toBeVisible();

  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(message).toBeHidden();
  await page.close();
});

test("the studio says so when the browser can't draw 3D", async () => {
  const page = await newTab();
  // Runs before the page's scripts: this browser now has no WebGL.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string) {
      return type.startsWith("webgl") ? null : original.call(this, type);
    } as typeof original;
  });
  await page.goto(`${project}/studio`);

  await expect(page.getByText("3D can't start in this browser")).toBeVisible();
  // The message's own way out: the toolbar's back arrow is under the message.
  await expect(page.locator("#boot").getByRole("link", { name: "Back to project" })).toBeVisible();
  await page.close();
});

test("a failed autosave is shown and then retried", async () => {
  const page = await newTab();
  let down = true;
  await page.route("**/api/projects/*/studio", (route) =>
    down && route.request().method() === "PUT" ? route.abort() : route.continue()
  );
  await openStudio(page);

  await page.locator("#projName").fill("Lakeview, second draft");
  await expect(page.locator("#saveTxt")).toHaveText("Autosave failed");

  down = false;
  await expect(page.locator("#saveTxt")).toHaveText("All changes saved");
  await page.close();
});

test("on a phone the drawing gets the screen and a finger moves it", async () => {
  const page = await newTab();
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);

  // Nothing is wider than the screen, and the canvas takes most of it.
  const widest = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(widest).toBeLessThanOrEqual(390);
  const stage = (await page.locator("#stage").boundingBox())!;
  expect(stage.width).toBe(390);
  expect(stage.height).toBeGreaterThan(450);

  // The build cost is on screen without scrolling the status bar.
  await expect(page.getByRole("button", { name: /^Cost ৳/ })).toBeInViewport();

  // The side panel opens only when asked for.
  const panel = page.locator(".panel");
  await expect(panel).toBeHidden();
  await page.getByRole("button", { name: "Show or hide the properties panel" }).click();
  await expect(panel).toBeVisible();
  await page.getByRole("button", { name: "Show or hide the properties panel" }).click();

  // Drag one finger across an empty corner of the 2D plan: the view pans.
  await page.locator('#viewSeg [data-view="2d"]').click();
  // The plan is re-fitted on the next frame; wait for that before measuring.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  );
  const plan = (await page.locator("#c2d").boundingBox())!;
  const view = () =>
    page.evaluate(() => {
      const studio = window as unknown as { BDS: { view2d: { cam: { x: number; s: number } } } };
      return { ...studio.BDS.view2d.cam };
    });
  const touch = await context.newCDPSession(page);
  const fingers = (type: "touchStart" | "touchMove" | "touchEnd", ...xs: number[]) =>
    touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: xs.map((x, id) => ({ x, y: plan.y + 40, id })),
    });

  const before = await view();
  await fingers("touchStart", 40);
  await fingers("touchMove", 80);
  await fingers("touchMove", 140);
  await fingers("touchEnd");
  await expect.poll(async () => (await view()).x).toBeGreaterThan(before.x + 50);

  // Spread two fingers apart: the view zooms in.
  await fingers("touchStart", 150, 200);
  await fingers("touchMove", 130, 220);
  await fingers("touchMove", 80, 270);
  await fingers("touchEnd");
  await expect.poll(async () => (await view()).s).toBeGreaterThan(before.s * 1.5);
  await page.close();
});
