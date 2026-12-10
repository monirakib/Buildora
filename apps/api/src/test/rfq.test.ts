/**
 * Supplier RFQ through the real routes: only suppliers near the plot are
 * asked, quotes stay sealed from the buyer until the deadline, a supplier
 * can only quote their own listings, and accepting a quote places its lines
 * as orders at the quoted price, once.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BuildingType,
  OrderStatus,
  ProductCategory,
  QuoteStatus,
  RfqStatus,
  UserRole,
} from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

describe("supplier RFQ", () => {
  let api: TestApi;
  let db: Awaited<ReturnType<typeof loadModels>>;
  type Who = Awaited<ReturnType<TestApi["createUser"]>>;
  const who = {} as Record<"owner" | "near" | "nearToo" | "far", Who>;
  const listing: Record<string, string> = {};
  let projectId: string;

  async function loadModels() {
    return {
      ...(await import("../models/MarketOrder")),
      ...(await import("../models/Product")),
      ...(await import("../models/Project")),
      ...(await import("../models/Rfq")),
      ...(await import("../models/User")),
    };
  }

  const PLOT = { lat: 23.8759, lng: 90.3795 }; // Uttara

  beforeAll(async () => {
    api = await startTestApi();
    db = await loadModels();
    who.owner = await api.createUser("rfqowner", UserRole.LAND_OWNER);
    who.near = await api.createUser("rfqnear", UserRole.SUPPLIER);
    who.nearToo = await api.createUser("rfqneartoo", UserRole.SUPPLIER);
    who.far = await api.createUser("rfqfar", UserRole.SUPPLIER);

    const pin = (id: unknown, lat: number, lng: number) =>
      db.User.updateOne({ _id: id }, { $set: { "profile.warehouseLocation": { lat, lng } } });
    await pin(who.near.id, 23.87, 90.39); // ~1 km
    await pin(who.nearToo.id, 23.81, 90.41); // ~8 km
    await pin(who.far.id, 22.35, 91.78); // Chattogram

    const product = async (seller: Who, name: string, category: ProductCategory, stock?: number) =>
      (
        await db.Product.create({
          seller: seller.id,
          name,
          category,
          unit: "bag",
          priceBdt: 550,
          stock,
          isActive: true,
        })
      ).id as string;
    listing.nearCement = await product(who.near, "Near cement", ProductCategory.CEMENT, 1000);
    listing.nearRod = await product(who.near, "Near rod", ProductCategory.STEEL);
    listing.nearTooCement = await product(who.nearToo, "Other cement", ProductCategory.CEMENT);
    listing.farCement = await product(who.far, "Far cement", ProductCategory.CEMENT);

    projectId = (
      await db.Project.create({
        owner: who.owner.id,
        title: "House",
        description: "A test house",
        address: "Road 1",
        areaName: "Uttara",
        landAreaKatha: 3,
        buildingType: BuildingType.RESIDENTIAL,
        floors: 4,
        location: PLOT,
      })
    ).id;
  });

  afterAll(async () => {
    await api?.stop();
  });

  const request = (overrides: Record<string, unknown> = {}) => ({
    projectId,
    title: "Ground floor slab",
    items: [
      {
        category: ProductCategory.CEMENT,
        description: "OPC cement, 50kg",
        quantity: 200,
        unit: "bag",
      },
      { category: ProductCategory.STEEL, description: "60 grade rod", quantity: 2, unit: "ton" },
    ],
    radiusKm: 10,
    deadlineAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    deliveryAddress: "Road 1, Uttara",
    phone: "01700000000",
    ...overrides,
  });

  let rfqId: string;
  let items: { id: string; category: string }[];

  it("asks only the suppliers of these materials within the radius", async () => {
    const res = await api.call("POST", "/rfqs", who.owner.token, request());
    expect(res.status).toBe(201);
    rfqId = res.body.data.rfq.id;
    items = res.body.data.rfq.items;
    expect(res.body.data.rfq).toMatchObject({ invitedCount: 2, sealed: true, quoteCount: 0 });

    // Chattogram is not within 10 km of Uttara.
    expect((await api.call("GET", `/rfqs/${rfqId}`, who.far.token)).status).toBe(404);
    const tooSmall = await api.call("POST", "/rfqs", who.owner.token, request({ radiusKm: 1 }));
    expect(tooSmall.status).toBe(409);
  });

  it("keeps quotes sealed and refuses listings that aren't the supplier's own", async () => {
    const cement = items.find((i) => i.category === ProductCategory.CEMENT)!;
    const rod = items.find((i) => i.category === ProductCategory.STEEL)!;

    const someoneElses = await api.call("POST", `/rfqs/${rfqId}/quotes`, who.near.token, {
      lines: [
        { itemId: cement.id, productId: listing.nearTooCement, quantity: 200, unitPriceBdt: 500 },
      ],
      deliveryDays: 2,
    });
    expect(someoneElses.status).toBe(400);
    const wrongMaterial = await api.call("POST", `/rfqs/${rfqId}/quotes`, who.near.token, {
      lines: [{ itemId: cement.id, productId: listing.nearRod, quantity: 200, unitPriceBdt: 500 }],
      deliveryDays: 2,
    });
    expect(wrongMaterial.status).toBe(400);

    const full = await api.call("POST", `/rfqs/${rfqId}/quotes`, who.near.token, {
      lines: [
        { itemId: cement.id, productId: listing.nearCement, quantity: 200, unitPriceBdt: 505 },
        { itemId: rod.id, productId: listing.nearRod, quantity: 40, unitPriceBdt: 4600 },
      ],
      deliveryDays: 2,
    });
    expect(full.status).toBe(201);
    expect(full.body.data.rfq.myQuote).toMatchObject({ totalBdt: 285_000, itemsCovered: 2 });

    const partial = await api.call("POST", `/rfqs/${rfqId}/quotes`, who.nearToo.token, {
      lines: [
        { itemId: cement.id, productId: listing.nearTooCement, quantity: 200, unitPriceBdt: 480 },
      ],
      deliveryDays: 1,
    });
    expect(partial.status).toBe(201);

    // The buyer knows two quotes are in, but sees neither.
    const asBuyer = (await api.call("GET", `/rfqs/${rfqId}`, who.owner.token)).body.data.rfq;
    expect(asBuyer).toMatchObject({ sealed: true, quoteCount: 2, quotes: [] });
    // And one supplier never sees the other's.
    const asRival = (await api.call("GET", `/rfqs/${rfqId}`, who.nearToo.token)).body.data.rfq;
    expect(asRival.quotes).toEqual([]);
    expect(asRival.myQuote.totalBdt).toBe(96_000);

    const early = await api.call(
      "POST",
      `/rfqs/${rfqId}/quotes/${asRival.myQuote.id}/accept`,
      who.owner.token
    );
    expect(early.status).toBe(409);
  });

  it("opens the quotes on close and places the accepted one as orders, once", async () => {
    const closed = await api.call("POST", `/rfqs/${rfqId}/close`, who.owner.token);
    expect(closed.status).toBe(200);
    const quotes = closed.body.data.rfq.quotes;
    // The quote covering both items ranks above the cheaper partial one.
    expect(quotes.map((q: { itemsCovered: number }) => q.itemsCovered)).toEqual([2, 1]);

    const late = await api.call("POST", `/rfqs/${rfqId}/quotes`, who.nearToo.token, {
      lines: [
        { itemId: items[0]!.id, productId: listing.nearTooCement, quantity: 1, unitPriceBdt: 1 },
      ],
      deliveryDays: 1,
    });
    expect(late.status).toBe(409);

    const accepted = await api.call(
      "POST",
      `/rfqs/${rfqId}/quotes/${quotes[0].id}/accept`,
      who.owner.token
    );
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.rfq.status).toBe(RfqStatus.AWARDED);
    expect(accepted.body.data.orders).toHaveLength(2);

    const orders = await db.MarketOrder.find({ buyer: who.owner.id }).sort({ totalBdt: 1 });
    expect(
      orders.map((o) => [o.productSnapshot.priceBdt, o.quantity, o.totalBdt, o.status])
    ).toEqual([
      [505, 200, 101_000, OrderStatus.PLACED],
      [4600, 40, 184_000, OrderStatus.PLACED],
    ]);
    // Stock was taken for the counted listing.
    expect((await db.Product.findById(listing.nearCement))!.stock).toBe(800);

    const twice = await api.call(
      "POST",
      `/rfqs/${rfqId}/quotes/${quotes[1].id}/accept`,
      who.owner.token
    );
    expect(twice.status).toBe(409);
    expect(await db.MarketOrder.countDocuments({ buyer: who.owner.id })).toBe(2);

    const loser = (await api.call("GET", `/rfqs/${rfqId}`, who.nearToo.token)).body.data.rfq;
    expect(loser.myQuote.status).toBe(QuoteStatus.NOT_CHOSEN);
  });
});
