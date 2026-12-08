import type { Browser, Page } from "@playwright/test";
import { expect, test, watch } from "./fixtures";

/**
 * The demo journeys, in the order you'd present them. Each is a real person
 * clicking through the real app. The accounts and starting data come from
 * apps/api/src/test/demo-server.ts and are recreated on every run.
 *
 * Watch them happen in a real window with:
 *   pnpm --filter ./apps/web e2e demo-journeys --headed
 */
const PASSWORD = "demo-password-123";

// One logged-in window per account, reused across journeys (login is rate limited).
const windows = new Map<string, Page>();
// Script errors and security-policy refusals from those windows (see fixtures.ts).
const errors: string[] = [];

async function signIn(browser: Browser, username: string): Promise<Page> {
  const open = windows.get(username);
  if (open) return open;

  const context = await browser.newContext({
    baseURL: "http://localhost:3100",
    viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();
  await watch(page, errors);
  await logIn(page, username);
  windows.set(username, page);
  return page;
}

/** Types the login form and waits for the dashboard. */
async function logIn(page: Page, username: string) {
  await page.goto("/auth");
  await page.locator('input[autocomplete="username"]').fill(username);
  await page.locator('input[autocomplete="current-password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL("**/dashboard");
}

/** Opens a project from the "Your projects" list and returns its path. */
async function openProject(page: Page, title: string) {
  await page.goto("/projects");
  await page.getByRole("link", { name: new RegExp(title) }).click();
  await page.waitForURL(/\/projects\/[a-f0-9]{24}/);
  return new URL(page.url()).pathname;
}

test.afterEach(() => {
  expect(errors.splice(0)).toEqual([]);
});

test("1. a land owner posts a brief, hires an architect and pays the concept fee", async ({
  browser,
}) => {
  const owner = await signIn(browser, "demo_owner");
  await owner.goto("/projects/new");
  await owner.locator("#title").fill("Rooftop Garden Apartments");
  await owner.locator("#description").fill("A six storey family building with a rooftop garden.");
  await owner.locator("#address").fill("House 12, Road 5");
  await owner.locator("#areaName").fill("Dhanmondi");
  await owner.locator("#landAreaKatha").fill("5");
  await owner.getByText("Family homes & apartments").click(); // building type
  await owner.locator("#floors").fill("6");
  await owner.getByRole("button", { name: "Post brief to architects" }).click();
  await owner.waitForURL(/\/projects\/[a-f0-9]{24}/);
  const project = new URL(owner.url()).pathname;

  const architect = await signIn(browser, "demo_architect");
  await architect.goto(`${project}?tab=architect`);
  await architect
    .getByPlaceholder(/Why you're the right fit/)
    .fill("I design family homes with good daylight and cross ventilation.");
  await architect.getByPlaceholder("500–1000").fill("800");
  await architect.getByPlaceholder("1,50,000").fill("150000");
  await architect.getByRole("button", { name: "Send proposal" }).click();
  await expect(architect.getByRole("button", { name: /withdraw/i })).toBeVisible();

  await owner.goto(`${project}?tab=architect`);
  await owner.getByRole("button", { name: "Accept", exact: true }).click();
  await expect(owner.getByText("Awaiting concept fee")).toBeVisible();

  // The concept fee, recorded as a sandbox payment (no real money moves).
  await owner.getByPlaceholder(/TrxID/).fill("DEMO12345");
  await owner.getByRole("button", { name: "Pay now" }).click();
  await expect(owner.getByText("Awaiting concept fee")).toBeHidden();
});

test("2. the architect edits the design in the 3D studio", async ({ browser }) => {
  const architect = await signIn(browser, "demo_architect");
  const project = await openProject(architect, "Lakeview Family House");
  await architect.goto(`${project}/studio`);

  // A floor name that tries to run a script. The studio must show it as plain text.
  const attack = '"><img src=x onerror="window.hacked=true">';
  const nameField = architect.locator(".field", { hasText: "Name" }).locator("input").first();
  const saved = architect.waitForResponse(
    (r) => r.url().includes("/studio") && r.request().method() === "PUT" && r.ok()
  );
  await nameField.fill(attack);
  await nameField.press("Tab");
  await saved;

  // A few seconds later the drawing reaches the floor plans and the cost is
  // worked out again from it.
  await architect.waitForResponse((r) => r.url().includes("/estimate/latest") && r.ok());

  // Reload, so the name now comes back from the database.
  await architect.reload();
  await expect(architect.locator("#floorChip")).toHaveText(attack);
  await expect(nameField).toHaveValue(attack);
  expect(await architect.evaluate(() => (window as { hacked?: boolean }).hacked)).toBeUndefined();

  // The build cost sits in the status bar, with its details one click away.
  await architect.getByRole("button", { name: /^Cost ৳/ }).click();
  const details = architect.getByRole("dialog", { name: "Build cost estimate" });
  await expect(details.getByText("From your floor plans")).toBeVisible();
  await details.getByRole("button", { name: "Close" }).click();
  await expect(details).toBeHidden();
});

test("the architect furnishes a new room with one button", async ({ browser }) => {
  const architect = await signIn(browser, "demo_architect");
  const project = await openProject(architect, "Lakeview Family House");
  await architect.goto(`${project}/studio`);
  await expect(architect.locator("#boot")).toHaveClass(/off/);

  // A new floor, with one room dragged out on the plan.
  await architect.locator("#railFloor").click();
  await architect.locator('#viewSeg [data-view="2d"]').click();
  await architect.locator('#rail [data-tool="room"]').click();
  const plan = (await architect.locator("#c2d").boundingBox())!;
  const x = plan.x + plan.width / 2;
  const y = plan.y + plan.height / 2;
  await architect.mouse.move(x - 150, y - 120);
  await architect.mouse.down();
  await architect.mouse.move(x + 150, y + 120, { steps: 5 });
  await architect.mouse.up();

  const furniture = () =>
    architect.evaluate(() => {
      const studio = window as unknown as {
        BDS: { project: { active: number; floors: { elements: { type: string }[] }[] } };
      };
      const { floors, active } = studio.BDS.project;
      return floors[active]!.elements.filter((e) => e.type === "furniture").length;
    });
  expect(await furniture()).toBe(0);

  // The demo copy has no AI key, so the usual furniture sets are used.
  await architect.locator('.ptab[data-tab="ai"]').click();
  await architect.getByRole("button", { name: "✦ Furnish empty rooms" }).click();
  await expect(architect.locator("#aiMsgs")).toContainText(/Placed \d+ pieces/);
  expect(await furniture()).toBeGreaterThan(0);

  await architect.locator("#undoBtn").click();
  expect(await furniture()).toBe(0);
});

test("3. checking permit rules and estimating the RAJUK fee", async ({ page }) => {
  await page.goto("/permits");
  await page.getByPlaceholder(/Search your area/).fill("Uttara");
  await expect(page.getByText(/FAR/).first()).toBeVisible();

  await page.getByPlaceholder("Proposed floor area (m²)").fill("500");
  await page.getByRole("button", { name: "Estimate fee" }).click();
  await expect(page.getByText("Estimated total")).toBeVisible();
});

test("4. a land owner buys materials and the supplier confirms", async ({ browser }) => {
  const owner = await signIn(browser, "demo_owner");
  await owner.goto("/marketplace");
  await owner.getByRole("button", { name: /: Demo Portland Cement/ }).click();
  await owner.getByRole("button", { name: /^Cart \(1 item\)/ }).click();
  const cart = owner.getByLabel("Your cart");
  await cart.getByRole("button", { name: /Checkout/ }).click();
  await cart.getByPlaceholder("House, road, area, city").fill("Road 7, Sector 4, Uttara");
  await cart.locator('input[type="tel"]').fill("01700000000");
  await cart.getByRole("button", { name: /^Place order/ }).click();
  await expect(cart.getByText("Orders placed")).toBeVisible();

  const supplier = await signIn(browser, "demo_supplier");
  await supplier.goto("/marketplace/orders");
  await supplier.getByRole("button", { name: "Confirm", exact: true }).click();
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  await supplier.locator('input[type="date"]').fill(tomorrow);
  await supplier.getByRole("button", { name: "Confirm order" }).click();
  await expect(supplier.getByText("Confirmed").first()).toBeVisible();
});

test("5. a tender goes out, a contractor bids, the owner awards it", async ({ browser }) => {
  const owner = await signIn(browser, "demo_owner");
  const project = await openProject(owner, "Lakeview Family House");
  await owner.goto(`${project}?tab=contractor`);
  await owner.getByRole("button", { name: "Publish for bidding" }).click();
  await expect(owner.getByRole("button", { name: "Close bidding now" })).toBeVisible();

  const contractor = await signIn(browser, "demo_contractor");
  await contractor.goto("/tenders");
  await contractor.getByRole("link", { name: /Foundation and frame works/ }).click();
  await contractor.locator('table input[type="number"]').first().fill("450");
  await contractor.getByLabel(/How many weeks/).fill("20");
  const bidSent = contractor.waitForResponse(
    (r) => r.url().includes("/bids") && r.request().method() === "POST" && r.ok()
  );
  await contractor.getByRole("button", { name: "Submit sealed bid" }).click();
  await bidSent;

  await owner.goto(`${project}?tab=contractor`);
  await owner.getByRole("button", { name: "Close bidding now" }).click();
  owner.once("dialog", (dialog) => dialog.accept()); // "Award this build to…?"
  await owner.getByRole("button", { name: "Award", exact: true }).click();
  await expect(owner.getByText("Awarded").first()).toBeVisible();
});

test("6. the owner pins a comment on the 3D design and the architect marks it done", async ({
  browser,
}) => {
  const note = "Can this room have a balcony?";
  const owner = await signIn(browser, "demo_owner");
  const project = await openProject(owner, "Green Valley Residence");
  await owner.goto(`${project}/studio`);
  await expect(owner.locator("#boot")).toHaveClass(/off/);

  // Two comments are already open in the demo data.
  await owner.getByRole("button", { name: /^Comments 2/ }).click();
  const panel = owner.getByLabel("Design comments");
  await panel.getByLabel("What is it about?").selectOption({ label: "Ground floor: Bedroom 2" });
  await panel.getByLabel("Your comment").fill(note);
  await panel.getByRole("button", { name: "Add comment" }).click();
  await expect(owner.getByRole("button", { name: /^Comments 3/ })).toBeVisible();

  const architect = await signIn(browser, "demo_architect");
  await architect.goto(`${project}/studio`);
  await expect(architect.locator("#boot")).toHaveClass(/off/);
  await architect.getByRole("button", { name: /^Comments 3/ }).click();
  const item = architect.getByLabel("Design comments").locator("li", { hasText: note });
  await item.getByRole("button", { name: "Mark done" }).click();
  await expect(item.getByRole("button", { name: "Reopen" })).toBeVisible();
});

test("7. the owner puts the materials for a design in the cart", async ({ browser }) => {
  const owner = await signIn(browser, "demo_owner");
  const project = await openProject(owner, "Green Valley Residence");
  await owner.goto(`${project}?tab=architect`);

  const materials = owner.locator("section", {
    has: owner.getByRole("heading", { name: "Buy this design" }),
  });
  // Two floors of 40 ft x 30 ft.
  await expect(materials.getByText(/2,400 ft²/)).toBeVisible();
  await materials.getByRole("button", { name: /^Add \d+ to cart/ }).click();
  await expect(owner.getByLabel("Your cart").getByText("60 grade deformed bar")).toBeVisible();
});

test("8. the owner walks through the design on a phone", async ({ browser }) => {
  // A phone with its own login: copying the desktop's would look like a stolen one.
  const phone = await browser.newContext({
    baseURL: "http://localhost:3100",
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await phone.newPage();
  await watch(page, errors);
  await logIn(page, "demo_owner");
  const project = await openProject(page, "Green Valley Residence");
  await page.goto(`${project}/studio`);
  await expect(page.locator("#boot")).toHaveClass(/off/);

  /** Where the walker stands and which way they face. */
  const view = () =>
    page.evaluate(() => {
      const studio = window as unknown as {
        BDS: {
          camera: { fov: number; position: Record<string, number>; rotation: { y: number } };
        };
      };
      const { fov, position, rotation } = studio.BDS.camera;
      return { fov, x: position.x!, y: position.y!, z: position.z!, yaw: rotation.y };
    });

  await page.locator("#walkStart").tap();
  await expect(page.locator(".topbar")).toBeHidden();
  await expect(page.locator("#walkWhere")).toHaveText("Ground floor · Living & Dining");
  const start = await view();

  // Two fingers at once: one holds the stick forward, the other drags to look.
  const touch = await phone.newCDPSession(page);
  type Finger = { id: number; x: number; y: number };
  const send = (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: Finger[]) =>
    touch.send("Input.dispatchTouchEvent", { type, touchPoints });
  const stick = (await page.locator("#walkStick").boundingBox())!;
  const thumb = { id: 1, x: stick.x + stick.width / 2, y: stick.y + stick.height / 2 };
  const pushed = { ...thumb, y: thumb.y - 44 };
  await send("touchStart", [thumb]);
  await send("touchMove", [pushed]);
  await send("touchStart", [pushed, { id: 2, x: 250, y: 350 }]);
  await send("touchMove", [pushed, { id: 2, x: 310, y: 350 }]);
  await expect
    .poll(async () => Math.hypot((await view()).x - start.x, (await view()).z - start.z))
    .toBeGreaterThan(2);
  await send("touchEnd", []);

  const walked = await view();
  expect(walked.yaw - start.yaw).toBeCloseTo(-0.3); // 60 pixels to the right turns right
  expect(walked.y).toBeCloseTo(start.y); // still at eye height

  // Letting go stops you.
  await page.waitForTimeout(300);
  expect((await view()).x).toBeCloseTo(walked.x);

  await page.locator("#walkUp").tap();
  await expect(page.locator("#walkWhere")).toContainText("First floor");
  expect((await view()).y).toBeCloseTo(start.y + 10.5);

  // Turned sideways, for a phone with rotation lock on.
  expect(start.fov).toBe(90); // wide, because the screen is tall
  await page.locator("#walkRotate").tap();
  await expect.poll(async () => (await view()).fov).toBe(60);
  const turned = await view();

  // Down the screen is now the view's right...
  await send("touchStart", [{ id: 3, x: 200, y: 400 }]);
  await send("touchMove", [{ id: 3, x: 200, y: 460 }]);
  await send("touchEnd", []);
  await expect.poll(async () => (await view()).yaw - turned.yaw).toBeCloseTo(-0.3);

  // ...and a push to the right of the screen walks forward.
  const before = await view();
  const circle = (await page.locator("#walkStick").boundingBox())!;
  const middle = { id: 4, x: circle.x + circle.width / 2, y: circle.y + circle.height / 2 };
  await send("touchStart", [middle]);
  await send("touchMove", [{ ...middle, x: middle.x + 44 }]);
  await expect
    .poll(async () => {
      const now = await view();
      // How far we have gone in the direction we were facing.
      return -(now.x - before.x) * Math.sin(before.yaw) - (now.z - before.z) * Math.cos(before.yaw);
    })
    .toBeGreaterThan(1);
  await send("touchEnd", []);

  await page.locator("#walkDone").tap();
  await expect(page.locator(".topbar")).toBeVisible();
  await expect(page.locator("#bds-root")).not.toHaveClass(/walk-sideways/);
  expect((await view()).fov).toBe(45);
  await phone.close();
});

// Visits the screens the journeys above don't, so the security policy is
// checked on them too, and each one survives being loaded directly.
test("the other signed-in screens load", async ({ browser }) => {
  const owner = await signIn(browser, "demo_owner");
  const project = await openProject(owner, "Lakeview Family House");
  const screens = [
    "/dashboard",
    "/messages",
    "/meetings",
    "/inquiries",
    "/account",
    "/profile",
    "/marketplace/orders",
    "/architects",
    "/engineers",
    "/contractors",
    `${project}?tab=site-diary`,
    `${project}?tab=documents`,
    `${project}/report`,
  ];
  for (const screen of screens) {
    await owner.goto(screen);
    await owner.waitForLoadState("networkidle");
    await expect(owner, `${screen} bounced to the login page`).not.toHaveURL(/\/auth/);
  }

  const supplier = await signIn(browser, "demo_supplier");
  await supplier.goto("/marketplace/sell");
  await supplier.waitForLoadState("networkidle");
  await expect(supplier).toHaveURL("http://localhost:3100/marketplace/sell");

  // The studio's furniture library and 3D kit models.
  const architect = await signIn(browser, "demo_architect");
  await architect.goto(`${project}/studio`);
  await architect.getByText("Library", { exact: true }).click();
  await architect.waitForLoadState("networkidle");
});

test("the admin sees how the server is doing", async ({ browser }) => {
  const admin = await signIn(browser, "demo_admin");
  await admin.goto("/admin");
  await expect(admin.getByText(/Since the server started/)).toBeVisible();

  // Where rule documents are uploaded for the assistant to quote.
  await admin.goto("/admin/rulebook");
  await expect(admin.getByRole("button", { name: "Add document" })).toBeVisible();
});

test("a wrong password is refused", async ({ page }) => {
  await page.goto("/auth");
  await page.locator('input[autocomplete="username"]').fill("demo_owner");
  await page.locator('input[autocomplete="current-password"]').fill("definitely-wrong-pass");
  await page.locator('button[type="submit"]').click();
  await expect(page.getByText(/invalid credentials/i)).toBeVisible();
  await expect(page).toHaveURL(/\/auth/);
});

test("9. the owner changes floors while walking on a computer", async ({ browser }) => {
  const owner = await signIn(browser, "demo_owner");
  const project = await openProject(owner, "Green Valley Residence");
  await owner.goto(`${project}/studio`);
  await expect(owner.locator("#boot")).toHaveClass(/off/);

  /** How high the walker's eyes are. */
  const height = () =>
    owner.evaluate(() => {
      const studio = window as unknown as { BDS: { camera: { position: { y: number } } } };
      return studio.BDS.camera.position.y;
    });

  await expect(owner.locator("#walkUp")).toBeHidden();
  await owner.locator("#btnWalk").click();
  // Walking locks the mouse. Free it, as Esc does, so a button can be clicked.
  await owner.waitForTimeout(300);
  await owner.evaluate(() => document.exitPointerLock());
  await expect(owner.locator("#walkHud")).toBeVisible();
  await expect(owner.locator("#walkDown")).toBeDisabled(); // already on the ground floor
  const start = await height();

  await owner.locator("#walkUp").click();
  await expect.poll(height).toBeCloseTo(start + 10.5);
  await owner.keyboard.press("g");
  await expect.poll(height).toBeCloseTo(start);

  // Leaving the walk and then clicking the picture must not raise a script error.
  await owner.keyboard.press("Escape");
  await expect(owner.locator("#walkUp")).toBeHidden();
  await owner.locator("#c3d").click();
});
