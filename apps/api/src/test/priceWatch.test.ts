/**
 * Price watch and the delivered-cost compare through the real routes. Nothing
 * leaves the machine: notifications go to the test database, and with no
 * OpenRouteService key the compare uses straight-line estimates.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BuildingType,
  NotificationType,
  PriceSource,
  ProductCategory,
  UserRole,
  VerificationStatus,
} from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

const CEMENT = { category: ProductCategory.CEMENT, itemLabel: "OPC cement, 50kg bag" };

describe("price watch and delivered compare", () => {
  let api: TestApi;
  let db: Awaited<ReturnType<typeof loadModels>>;
  const who = {} as Record<
    "owner" | "admin" | "stranger",
    Awaited<ReturnType<TestApi["createUser"]>>
  >;

  async function loadModels() {
    return {
      ...(await import("../models/MarketPrice")),
      ...(await import("../models/Notification")),
      ...(await import("../models/PriceWatch")),
      ...(await import("../models/Product")),
      ...(await import("../models/Project")),
      ...(await import("../models/User")),
    };
  }

  beforeAll(async () => {
    api = await startTestApi();
    db = await loadModels();
    who.owner = await api.createUser("watchowner", UserRole.LAND_OWNER);
    who.admin = await api.createUser("watchadmin", UserRole.ADMIN);
    who.stranger = await api.createUser("watchstranger", UserRole.LAND_OWNER);

    await db.MarketPrice.create({
      ...CEMENT,
      unit: "bag",
      priceBdt: 500,
      source: PriceSource.CURATED,
      sourceName: "Test sheet",
      approved: true,
      effectiveFrom: new Date(Date.now() - 7 * 86_400_000),
    });
  });

  afterAll(async () => {
    await api?.stop();
  });

  /** The newest approved row for the cement item: what an admin edit supersedes. */
  const latestCementRow = async () =>
    (await db.MarketPrice.findOne({ itemLabel: CEMENT.itemLabel }).sort({ effectiveFrom: -1 }))!;

  /** Waits for the background check that follows a price write. */
  async function alertsFor(
    userId: Awaited<ReturnType<TestApi["createUser"]>>["id"],
    expected: number
  ) {
    for (let i = 0; i < 40; i += 1) {
      const n = await db.Notification.countDocuments({
        user: userId,
        type: NotificationType.PRICE_ALERT,
      });
      if (n >= expected) return n;
      await new Promise((r) => setTimeout(r, 50));
    }
    return db.Notification.countDocuments({ user: userId, type: NotificationType.PRICE_ALERT });
  }

  it("watches an item on the sheet at today's price", async () => {
    const items = await api.call("GET", "/pricing/items", who.owner.token);
    expect(items.status).toBe(200);
    expect(items.body.data.items).toContainEqual(
      expect.objectContaining({ ...CEMENT, unit: "bag", priceBdt: 500 })
    );

    const created = await api.call("POST", "/pricing/watches", who.owner.token, {
      ...CEMENT,
      thresholdPct: 5,
    });
    expect(created.status).toBe(201);
    expect(created.body.data.watch).toMatchObject({ baselineBdt: 500, changePct: 0 });

    const again = await api.call("POST", "/pricing/watches", who.owner.token, {
      ...CEMENT,
      thresholdPct: 10,
    });
    expect(again.status).toBe(409);
    const unknown = await api.call("POST", "/pricing/watches", who.owner.token, {
      category: ProductCategory.CEMENT,
      itemLabel: "Gold-plated cement",
      thresholdPct: 5,
    });
    expect(unknown.status).toBe(404);
  });

  it("alerts once when the admin moves the price past the threshold", async () => {
    // A 4% move: under the 5% threshold, so nothing.
    let edit = await api.call(
      "PATCH",
      `/pricing/sheet/items/${(await latestCementRow()).id}`,
      who.admin.token,
      { priceBdt: 520 }
    );
    expect(edit.status).toBe(201);
    expect(await alertsFor(who.owner.id, 1)).toBe(0);

    // 540 is 8% over the 500 baseline.
    edit = await api.call(
      "PATCH",
      `/pricing/sheet/items/${(await latestCementRow()).id}`,
      who.admin.token,
      { priceBdt: 540 }
    );
    expect(edit.status).toBe(201);
    expect(await alertsFor(who.owner.id, 1)).toBe(1);

    const alert = await db.Notification.findOne({
      user: who.owner.id,
      type: NotificationType.PRICE_ALERT,
    });
    expect(alert).toMatchObject({ title: "OPC cement, 50kg bag up 8%" });

    // The baseline moved to 540, so running the check again sends nothing new.
    const { checkPriceWatches } = await import("../services/priceWatch");
    expect(await checkPriceWatches()).toBe(0);
    const mine = await api.call("GET", "/pricing/watches", who.owner.token);
    expect(mine.body.data.watches[0]).toMatchObject({ baselineBdt: 540, currentBdt: 540 });
  });

  it("lets only the owner change or remove a watch", async () => {
    const [watch] = (await api.call("GET", "/pricing/watches", who.owner.token)).body.data.watches;
    expect(
      (
        await api.call("PATCH", `/pricing/watches/${watch.id}`, who.stranger.token, {
          thresholdPct: 2,
        })
      ).status
    ).toBe(404);
    expect(
      (await api.call("DELETE", `/pricing/watches/${watch.id}`, who.stranger.token)).status
    ).toBe(404);
    const changed = await api.call("PATCH", `/pricing/watches/${watch.id}`, who.owner.token, {
      thresholdPct: 2,
    });
    expect(changed.body.data.watch.thresholdPct).toBe(2);
    expect((await api.call("DELETE", `/pricing/watches/${watch.id}`, who.owner.token)).status).toBe(
      200
    );
  });

  it("ranks listings by their cost delivered to the plot", async () => {
    const plot = { lat: 23.8759, lng: 90.3795 }; // Uttara
    const project = await db.Project.create({
      owner: who.owner.id,
      title: "House",
      description: "A test house",
      address: "Road 1",
      areaName: "Uttara",
      landAreaKatha: 3,
      buildingType: BuildingType.RESIDENTIAL,
      floors: 4,
      location: plot,
    });

    const supplier = (username: string, warehouse?: { lat: number; lng: number }) =>
      db.User.create({
        name: username,
        username,
        email: `${username}@example.test`,
        passwordHash: "not-used",
        role: UserRole.SUPPLIER,
        verificationStatus: VerificationStatus.APPROVED,
        profile: warehouse ? { warehouseLocation: warehouse } : undefined,
      });
    const near = await supplier("nearsupplier", { lat: 23.87, lng: 90.39 }); // ~1.3 km
    const far = await supplier("farsupplier", { lat: 23.62, lng: 90.5 }); // Narayanganj, ~31 km
    const nopin = await supplier("nopinsupplier");

    const listing = (seller: typeof near._id, name: string, priceBdt: number, stock?: number) =>
      db.Product.create({
        seller,
        name,
        category: ProductCategory.CEMENT,
        unit: "bag",
        priceBdt,
        stock,
        isActive: true,
      });
    await listing(near._id, "Near cement", 520);
    await listing(far._id, "Far cement", 500);
    await listing(nopin._id, "Unpinned cement", 480);
    await listing(near._id, "Sold out cement", 400, 0);

    const compare = await api.call(
      "GET",
      `/marketplace/compare?category=CEMENT&projectId=${project.id}&quantity=100&ratePerKm=100`,
      who.owner.token
    );
    expect(compare.status).toBe(200);
    const offers = compare.body.data.compare.offers;
    expect(offers.map((o: { product: { name: string } }) => o.product.name)).toEqual([
      "Near cement",
      "Far cement",
      "Unpinned cement",
    ]);
    expect(offers[0]).toMatchObject({ distanceKind: "estimate" });
    expect(offers[0].totalBdt).toBeLessThan(offers[1].totalBdt);
    expect(offers[2]).not.toHaveProperty("totalBdt");

    const stranger = await api.call(
      "GET",
      `/marketplace/compare?category=CEMENT&projectId=${project.id}`,
      who.stranger.token
    );
    expect(stranger.status).toBe(404);

    await db.Project.updateOne({ _id: project._id }, { $unset: { location: 1 } });
    const noPin = await api.call(
      "GET",
      `/marketplace/compare?category=CEMENT&projectId=${project.id}`,
      who.owner.token
    );
    expect(noPin.status).toBe(409);
  });
});
