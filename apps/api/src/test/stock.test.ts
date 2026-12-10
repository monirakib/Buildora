/**
 * Proves marketplace stock: an order takes units off the listing, the last
 * units can't be sold twice, cancelling puts them back exactly once, and a
 * listing without a stock figure still sells without limit.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OrderStatus, ProductCategory, UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

let api: TestApi;
let seller: { token: string };
let buyerA: { token: string };
let buyerB: { token: string };

beforeAll(async () => {
  api = await startTestApi();
  seller = await api.createUser("stockseller", UserRole.SUPPLIER);
  buyerA = await api.createUser("stockbuyera", UserRole.LAND_OWNER);
  buyerB = await api.createUser("stockbuyerb", UserRole.LAND_OWNER);
}, 120_000);

afterAll(async () => {
  await api?.stop();
});

const delivery = {
  deliveryAddress: "House 12, Road 3, Dhanmondi, Dhaka",
  phone: "01700000000",
};

async function makeProduct(name: string, stock?: number | null) {
  const res = await api.call("POST", "/marketplace/products", seller.token, {
    name,
    category: ProductCategory.CEMENT,
    unit: "bag",
    priceBdt: 600,
    ...(stock === undefined ? {} : { stock }),
  });
  expect(res.status).toBe(201);
  return { ...(res.body.data.product as { id: string; stock?: number }), name };
}

const order = (token: string, productId: string, quantity: number) =>
  api.call("POST", "/marketplace/orders", token, { productId, quantity, ...delivery });

// Read back through the public catalogue, as a buyer would see it. The name is
// unique per test, so searching for it finds exactly that listing.
const stockOf = async (product: { id: string; name: string }) => {
  const res = await api.call(
    "GET",
    `/marketplace/products?search=${encodeURIComponent(product.name)}`,
    seller.token
  );
  const found = (res.body.data.items as { id: string; stock?: number }[]).find(
    (p) => p.id === product.id
  );
  return found?.stock;
};

describe("marketplace stock", () => {
  it("takes ordered units off the listing", async () => {
    const product = await makeProduct("Cement A", 10);
    expect(product.stock).toBe(10);

    expect((await order(buyerA.token, product.id, 4)).status).toBe(201);
    expect(await stockOf(product)).toBe(6);
  });

  it("refuses an order for more than is left, and leaves the stock alone", async () => {
    const product = await makeProduct("Cement B", 3);

    const tooMany = await order(buyerA.token, product.id, 5);
    expect(tooMany.status).toBe(409);
    expect(tooMany.body.error.code).toBe("OUT_OF_STOCK");
    expect(tooMany.body.error.message).toMatch(/only 3/i);
    expect(await stockOf(product)).toBe(3);
  });

  it("sells the last units to only one of two buyers who ask at the same moment", async () => {
    const product = await makeProduct("Cement C", 5);

    const [first, second] = await Promise.all([
      order(buyerA.token, product.id, 5),
      order(buyerB.token, product.id, 5),
    ]);
    expect([first.status, second.status].sort()).toEqual([201, 409]);
    expect(await stockOf(product)).toBe(0);

    const soldOut = await order(buyerA.token, product.id, 1);
    expect(soldOut.status).toBe(409);
    expect(soldOut.body.error.message).toMatch(/sold out/i);
  });

  it("gives the units back once when an order is cancelled", async () => {
    const product = await makeProduct("Cement D", 8);
    const placed = await order(buyerA.token, product.id, 3);
    const orderId = placed.body.data.order.id as string;
    expect(await stockOf(product)).toBe(5);

    const cancel = () =>
      api.call("PATCH", `/marketplace/orders/${orderId}/status`, buyerA.token, {
        status: OrderStatus.CANCELLED,
      });
    expect((await cancel()).status).toBe(200);
    expect(await stockOf(product)).toBe(8);

    // Cancelling again is refused, and must not add the units a second time.
    expect((await cancel()).status).toBe(403);
    expect(await stockOf(product)).toBe(8);
  });

  it("sells without limit when the seller isn't counting stock", async () => {
    const product = await makeProduct("Cement E");
    expect(product.stock).toBeUndefined();
    expect((await order(buyerA.token, product.id, 50_000)).status).toBe(201);
    expect(await stockOf(product)).toBeUndefined();
  });

  it("lets the seller set, change and stop counting stock", async () => {
    const product = await makeProduct("Cement F");
    const patch = (body: object) =>
      api.call("PATCH", `/marketplace/products/${product.id}`, seller.token, body);

    expect((await patch({ stock: 20 })).body.data.product.stock).toBe(20);
    expect((await patch({ priceBdt: 650 })).body.data.product.stock).toBe(20); // untouched
    expect((await patch({ stock: 0 })).body.data.product.stock).toBe(0); // sold out
    expect((await patch({ stock: null })).body.data.product.stock).toBeUndefined(); // uncounted
    expect((await patch({ stock: -2 })).status).toBe(400);
    expect((await patch({ stock: 2.5 })).status).toBe(400);
  });

  it("checks out what is in stock and keeps the rest in the cart with the reason", async () => {
    const plenty = await makeProduct("Cement G", 100);
    const scarce = await makeProduct("Cement H", 2);

    for (const [id, quantity] of [
      [plenty.id, 10],
      [scarce.id, 5],
    ] as const) {
      const added = await api.call("POST", "/marketplace/cart/items", buyerB.token, {
        productId: id,
        quantity,
      });
      expect(added.status).toBe(201);
    }

    const checkout = await api.call("POST", "/marketplace/cart/checkout", buyerB.token, delivery);
    expect(checkout.status).toBe(201);
    expect(checkout.body.data.orders).toHaveLength(1);
    expect(checkout.body.data.notOrdered[0]).toMatch(/only 2/i);
    // The line that couldn't be filled is still in the cart.
    expect(checkout.body.data.cart.items).toHaveLength(1);
    expect(await stockOf(plenty)).toBe(90);
    expect(await stockOf(scarce)).toBe(2);
  });
});
