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

test("the architect places a generated fridge and a spiral stair, and both are still there after a reload", async ({
  browser,
}) => {
  const architect = await signIn(browser, "demo_architect");
  const project = await openProject(architect, "Lakeview Family House");
  await architect.goto(`${project}/studio`);
  await expect(architect.locator("#boot")).toHaveClass(/off/);

  type Studio = {
    BDS: {
      active: number;
      project: { floors: { elements: { id: string; type: string; sub?: string; shape?: string; flip?: boolean; w?: number; run?: number }[] }[] };
    };
  };
  const placed = () =>
    architect.evaluate(() => {
      const { BDS } = window as unknown as Studio;
      return BDS.project.floors.flatMap((f) => f.elements);
    });
  const known = new Set((await placed()).map((e) => e.id));
  const fresh = async () => (await placed()).filter((e) => !known.has(e.id));

  await architect.locator('[data-view="2d"]').click();
  await architect.locator("#rail").getByText("Select", { exact: true }).waitFor();
  await architect.getByText("Library", { exact: true }).click();

  // The search box narrows the built-in models, and a tile arms one for placing.
  const search = architect.locator("#libSearch");
  await search.fill("french");
  await expect(architect.locator('[data-item="fridge-french"]')).toBeVisible();
  await expect(architect.locator('[data-item="bed-king"]')).toHaveCount(0);
  await architect.locator('[data-item="fridge-french"]').click();
  const canvas = architect.locator("#c2d");
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width * 0.3, y: box.height * 0.5 } });

  // A spiral is a shape of stair, offered beside the models.
  await search.fill("spiral");
  await expect(architect.locator('[data-stair="spiral"]')).toBeVisible();
  await expect(architect.locator('[data-stair="straight"]')).toHaveCount(0);
  await architect.locator('[data-stair="spiral"]').click();
  await canvas.click({ position: { x: box.width * 0.6, y: box.height * 0.5 } });

  const added = await fresh();
  expect(added.map((e) => e.sub || e.type)).toEqual(["fridge-french", "stairs"]);
  expect(added[1]).toMatchObject({ shape: "spiral", w: 5, run: 5 });

  // Its Properties offer what a spiral has: a diameter and a turn.
  await architect.getByText("Properties", { exact: true }).click();
  await expect(architect.locator(".field", { hasText: "Diameter" })).toBeVisible();
  await expect(architect.locator(".field label", { hasText: /^Turn$/ })).toBeVisible();
  await architect.locator(".field", { hasText: "Turns anticlockwise" }).locator(".toggle").click();

  // Saved to the database, and read back from it: the server must keep the new fields.
  const saved = architect.waitForResponse(
    (r) => r.url().includes("/studio") && r.request().method() === "PUT" && r.ok()
  );
  await architect.locator("#saveBtn").click();
  await saved;
  await architect.reload();
  await expect(architect.locator("#boot")).toHaveClass(/off/);
  const after = await fresh();
  expect(after.map((e) => e.sub || e.type)).toEqual(["fridge-french", "stairs"]);
  expect(after[1]).toMatchObject({ shape: "spiral", flip: true });
});

test("the architect adds a terrace to a room, and it is still open to the sky after a reload", async ({
  browser,
}) => {
  const architect = await signIn(browser, "demo_architect");
  const project = await openProject(architect, "Lakeview Family House");
  await architect.goto(`${project}/studio`);
  await expect(architect.locator("#boot")).toHaveClass(/off/);

  type Element = { id: string; type: string; host?: string };
  type Studio = {
    BDS: {
      project: { active: number; floors: { elements: Element[]; roomMeta: { name?: string; open?: boolean }[] }[] };
      refreshAll(): void;
      view2d: { fit2D(): void; w2s(p: number[]): number[] };
    };
  };
  // A new room well away from the rest of the drawing, so nothing is in the way.
  await architect.locator('[data-view="2d"]').click();
  await architect.evaluate(() => {
    const { BDS } = window as unknown as Studio;
    const floor = BDS.project.floors[BDS.project.active]!;
    const corners = [[200, 200], [212, 200], [212, 208], [200, 208]];
    corners.forEach((a, i) =>
      floor.elements.push({ id: `terrace-test-${i}`, type: "wall", a, b: corners[(i + 1) % 4], t: 0.4, h: 10, mat: "plaster" } as never)
    );
    BDS.refreshAll();
    BDS.view2d.fit2D();
  });
  const canvas = architect.locator("#c2d");
  const [sx, sy] = await architect.evaluate(() => (window as unknown as Studio).BDS.view2d.w2s([206, 204]));
  await canvas.click({ position: { x: sx!, y: sy! } });
  await architect.getByText("Properties", { exact: true }).click();

  const floorNow = () =>
    architect.evaluate(() => {
      const { BDS } = window as unknown as Studio;
      const f = BDS.project.floors[BDS.project.active]!;
      return { elements: f.elements, roomMeta: f.roomMeta };
    });
  const before = (await floorNow()).elements.length;

  // The room offers a terrace, on a side with a straight wall, with a door by default.
  await expect(architect.locator("#terSide")).toBeVisible();
  await architect.locator("#terSide").selectOption("bottom");
  await architect.locator("#terDepth").fill("8");
  await architect.locator("#terEdge").selectOption("glass");
  await architect.locator("#addTerrace").click();
  await expect(architect.locator("#toast")).toContainText("Terrace added");

  // Three walls and a door, and a roofless room called Terrace.
  const built = await floorNow();
  const added = built.elements.slice(before);
  expect(added.map((e) => e.type).sort()).toEqual(["door", "wall", "wall", "wall"]);
  expect(built.roomMeta).toContainEqual(expect.objectContaining({ name: "Terrace", open: true }));

  // Saved, and read back from the database with the flag kept.
  const saved = architect.waitForResponse(
    (r) => r.url().includes("/studio") && r.request().method() === "PUT" && r.ok()
  );
  await architect.locator("#saveBtn").click();
  await saved;
  await architect.reload();
  await expect(architect.locator("#boot")).toHaveClass(/off/);
  expect((await floorNow()).roomMeta).toContainEqual(expect.objectContaining({ name: "Terrace", open: true }));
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

test("10. the architect walks into the furniture and fixes it without leaving the walk", async ({
  browser,
}) => {
  const phone = await browser.newContext({
    baseURL: "http://localhost:3100",
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await phone.newPage();
  await watch(page, errors);
  await logIn(page, "demo_architect");
  const project = await openProject(page, "Green Valley Residence");
  await page.goto(`${project}/studio`);
  await expect(page.locator("#boot")).toHaveClass(/off/);

  type Studio = {
    BDS: {
      THREE: { Vector3: new (x: number, y: number, z: number) => { project(camera: unknown): { x: number; y: number } } };
      camera: { position: { x: number; y: number; z: number } };
      selection: { id: string; x: number; rot: number } | null;
      project: { floors: { elements: { id: string }[] }[] };
    };
  };
  /** Where the walker's eyes are. */
  const view = () =>
    page.evaluate(() => {
      const { x, y, z } = (window as unknown as Studio).BDS.camera.position;
      return { x, y, z };
    });
  const picked = () => page.evaluate(() => (window as unknown as Studio).BDS.selection);
  const counterIsThere = () =>
    page.evaluate(() =>
      (window as unknown as Studio).BDS.project.floors[0]!.elements.some((e) => e.id === "f0-6")
    );
  /** Where a point of the drawing shows on the screen. */
  const onScreen = (point: [number, number, number]) =>
    page.evaluate(([x, y, z]) => {
      const { BDS } = window as unknown as Studio;
      const p = new BDS.THREE.Vector3(x, y, z).project(BDS.camera);
      const box = document.querySelector("#c3d")!.getBoundingClientRect();
      return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height };
    }, point);

  await page.locator("#walkStart").tap();
  await expect(page.locator("#walkWhere")).toHaveText("Ground floor · Living & Dining");

  const touch = await phone.newCDPSession(page);
  const stick = (await page.locator("#walkStick").boundingBox())!;
  const thumb = { id: 1, x: stick.x + stick.width / 2, y: stick.y + stick.height / 2 };
  const walkOn = async () => {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ ...thumb, y: thumb.y - 44 }],
    });
  };
  const stop = () => touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  /** Taps the front of the kitchen counter, which stands against the kitchen's far wall. */
  const tapCounter = async () => {
    const counter = await onScreen([37.6, 2, 8]);
    await page.touchscreen.tap(counter.x, counter.y);
  };

  // Straight ahead is the kitchen, but its door is shut: the tap lands on the
  // door, and a door is not something to pick.
  await tapCounter();
  await page.waitForTimeout(300);
  await expect(page.locator("#walkEdit")).toBeHidden();
  expect(await picked()).toBeNull();

  // Walking up to it opens it. Through the doorway, the counter can be picked.
  await walkOn();
  await expect.poll(async () => (await view()).x, { timeout: 15_000 }).toBeGreaterThan(26);
  await stop();
  await tapCounter();
  await expect(page.locator("#walkEditName")).toHaveText("Counter Run");
  expect(await picked()).toMatchObject({ id: "f0-6", x: 38.6 });

  // Knocked askew, then set straight: back against the wall it stood on.
  await page.locator("#walkTurn").tap();
  await expect.poll(async () => (await picked())!.rot).toBeCloseTo(Math.PI);
  await page.locator("#walkAlign").tap();
  await expect(page.locator("#toast")).toHaveText("Set back against the wall");
  const fixed = (await picked())!;
  expect(fixed.rot).toBeCloseTo(Math.PI / 2);
  expect(fixed.x).toBeCloseTo(40 - 0.83 / 2 - 1); // the wall's inside face, less half the counter's depth

  // Taken away, and put back with undo.
  await page.locator("#walkRemove").tap();
  await expect(page.locator("#walkEdit")).toBeHidden();
  expect(await counterIsThere()).toBe(false);
  await page.keyboard.press("Control+z");
  expect(await counterIsThere()).toBe(true);

  // Walking on stops at the counter's front, instead of going through it.
  await walkOn();
  const front = fixed.x - 1 - 0.75; // the counter's front face, less the walker's radius
  await expect.poll(async () => (await view()).x, { timeout: 15_000 }).toBeCloseTo(front, 1);
  await page.waitForTimeout(500); // still pushing
  const stopped = await view();
  await stop();
  expect(stopped.x).toBeCloseTo(front, 1);
  expect(stopped.z).toBeCloseTo(8, 1); // straight through the middle of the doorway
  expect(stopped.y).toBeCloseTo(5.4); // feet still on the floor
  await expect(page.locator("#walkWhere")).toHaveText("Ground floor · Kitchen");
  await page.locator("#walkDone").tap();

  // The way out of the studio. A name typed just before leaving is saved on
  // the way out, rather than lost in the autosave's half-second wait.
  await page.locator("#projName").fill("Green Valley Residence, walked through");
  await page.getByRole("link", { name: "Back to project" }).tap();
  await page.waitForURL(`**${project}`);
  await page.goto(`${project}/studio`);
  await expect(page.locator("#boot")).toHaveClass(/off/);
  await expect(page.locator("#projName")).toHaveValue("Green Valley Residence, walked through");
  await phone.close();
});

test("11. the architect climbs the stairs to the first floor and comes back down", async ({
  browser,
}) => {
  const phone = await browser.newContext({
    baseURL: "http://localhost:3100",
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await phone.newPage();
  await watch(page, errors);
  await logIn(page, "demo_architect");
  const project = await openProject(page, "Green Valley Residence");
  await page.goto(`${project}/studio`);
  await expect(page.locator("#boot")).toHaveClass(/off/);

  type Studio = {
    BDS: {
      camera: { position: { x: number; y: number } };
      project: { floors: { elements: object[] }[] };
      refreshAll(): void;
    };
  };
  // A railed flight in the living room, climbing the way the walk starts out
  // facing: 10.5 ft up to the first floor over 9.2 ft, as the Stairs tool draws
  // one. Put straight into the drawing, so nothing is saved. The first floor's
  // rug reaches over the top of the stairwell, and must not stop the climb.
  await page.evaluate(() => {
    const { BDS } = window as unknown as Studio;
    BDS.project.floors[0]!.elements.push({
      id: "walk-test-stairs",
      type: "stairs",
      x: 12,
      z: 8,
      rot: -Math.PI / 2,
      w: 3.6,
      rise: 10.5,
      run: 9.2,
      mat: "oak",
      rail: true,
    });
    BDS.refreshAll();
  });
  const view = () =>
    page.evaluate(() => {
      const { x, y } = (window as unknown as Studio).BDS.camera.position;
      return { x, y };
    });

  await page.locator("#walkStart").tap();
  await expect(page.locator("#walkWhere")).toHaveText("Ground floor · Living & Dining");

  const touch = await phone.newCDPSession(page);
  const stick = (await page.locator("#walkStick").boundingBox())!;
  const thumb = { id: 1, x: stick.x + stick.width / 2, y: stick.y + stick.height / 2 };
  const hold = async (dy: number) => {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ ...thumb, y: thumb.y + dy }],
    });
  };
  const letGo = () => touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  // Up the flight, off the top, and on to the first floor's kitchen counter.
  await hold(-44);
  await expect(page.locator("#walkWhere")).toHaveText("First floor · Living & Dining", { timeout: 15_000 });
  // The counter's front is at 37.6; the walker's middle stops its radius short.
  await expect.poll(async () => (await view()).x, { timeout: 15_000 }).toBeCloseTo(37.6 - 0.75, 1);
  await letGo();
  expect((await view()).y).toBeCloseTo(10.5 + 5.4); // standing on the first floor

  // Back the way we came: down the flight to the ground floor's far wall.
  await hold(44);
  await expect(page.locator("#walkWhere")).toHaveText("Ground floor · Living & Dining", { timeout: 15_000 });
  await expect.poll(async () => (await view()).x, { timeout: 15_000 }).toBeCloseTo(0.83 / 2 + 0.75, 1);
  await letGo();
  expect((await view()).y).toBeCloseTo(5.4);

  await page.locator("#walkDone").tap();
  await phone.close();
});
