/** Long lists arrive a page at a time, with nothing skipped or repeated. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

let api: TestApi;
let owner: Awaited<ReturnType<TestApi["createUser"]>>;

beforeAll(async () => {
  api = await startTestApi();
  const { MarketOrder } = await import("../models/MarketOrder");
  owner = await api.createUser("owner", UserRole.LAND_OWNER);
  const supplier = await api.createUser("supplier", UserRole.SUPPLIER);

  // All created in the same instant, the hardest case for stable ordering.
  const createdAt = new Date();
  await MarketOrder.collection.insertMany(
    Array.from({ length: 23 }, () => ({
      buyer: owner.id,
      seller: supplier.id,
      product: new Types.ObjectId(),
      productSnapshot: { name: "Cement", unit: "bag", priceBdt: 500 },
      quantity: 1,
      totalBdt: 500,
      status: "PLACED",
      deliveryAddress: "Road 1",
      phone: "01700000000",
      createdAt,
      updatedAt: createdAt,
    }))
  );
}, 120_000);

afterAll(async () => {
  await api?.stop();
});

async function orders(query: string) {
  const res = await api.call("GET", `/marketplace/orders${query}`, owner.token);
  expect(res.status).toBe(200);
  return {
    ids: res.body.data.orders.map((o: { id: string }) => o.id) as string[],
    hasMore: res.body.data.hasMore as boolean,
  };
}

describe("paged lists", () => {
  it("returns 20, then the rest, without overlap", async () => {
    const first = await orders("");
    const second = await orders("?page=2");

    expect([first.ids.length, first.hasMore]).toEqual([20, true]);
    expect([second.ids.length, second.hasMore]).toEqual([3, false]);
    expect(new Set([...first.ids, ...second.ids]).size).toBe(23);
  });

  it("copes with odd page values", async () => {
    expect((await orders("?page=-5&pageSize=5000")).ids).toHaveLength(23);
    expect((await orders("?page=abc&pageSize=2.5")).ids).toHaveLength(2);
    expect((await orders("?page=99")).ids).toHaveLength(0);
  });
});
