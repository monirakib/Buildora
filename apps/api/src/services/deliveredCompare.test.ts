/**
 * The two sums behind feature #6: when a price move is worth an alert, and
 * how listings rank once delivery is added. No database and no network.
 */
import { describe, expect, it } from "vitest";
import {
  ProductCategory,
  UserRole,
  VerificationStatus,
  priceChangePct,
  shouldAlert,
  type Product,
} from "@buildora/shared";
import { priceDelivered } from "./deliveredCompare";

describe("price watch thresholds", () => {
  it("measures the move from the baseline, to one decimal", () => {
    expect(priceChangePct(500, 540)).toBe(8);
    expect(priceChangePct(520, 505)).toBe(-2.9);
    expect(priceChangePct(0, 100)).toBe(0);
  });

  it("alerts on a big enough move in either direction", () => {
    expect(shouldAlert(500, 525, 5)).toBe(true);
    expect(shouldAlert(500, 475, 5)).toBe(true);
    expect(shouldAlert(500, 524, 5)).toBe(false);
  });
});

describe("priceDelivered", () => {
  const product = (id: string, priceBdt: number, unit = "bag"): Product => ({
    id,
    seller: {
      id: `seller-${id}`,
      name: id,
      role: UserRole.SUPPLIER,
      verificationStatus: VerificationStatus.APPROVED,
    },
    name: `Cement ${id}`,
    category: ProductCategory.CEMENT,
    unit,
    priceBdt,
    isActive: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  });

  it("ranks by the delivered total, not the sticker price", () => {
    const offers = priceDelivered(
      [
        // Cheapest bag, but 40 km away: 100 bags x 500 + 40 km x 100.
        { product: product("far", 500), distanceKm: 40, distanceKind: "road" },
        // Dearer bag, 5 km away: 100 x 520 + 5 x 100.
        { product: product("near", 520), distanceKm: 5, distanceKind: "estimate" },
      ],
      100,
      100
    );
    expect(offers.map((o) => [o.product.id, o.deliveryBdt, o.totalBdt, o.perUnitBdt])).toEqual([
      ["near", 500, 52_500, 525],
      ["far", 4000, 54_000, 540],
    ]);
  });

  it("never ranks different units against each other, and puts unpriced listings last", () => {
    const offers = priceDelivered(
      [
        { product: product("nopin", 400), note: "No warehouse pin" },
        { product: product("tonne", 9000, "ton"), distanceKm: 1 },
        { product: product("a", 510), distanceKm: 2 },
        { product: product("b", 505, "Bag"), distanceKm: 1 },
      ],
      10,
      50
    );
    // "bag" has the most listings, so it comes first; "Bag" counts as "bag".
    expect(offers.map((o) => o.product.id)).toEqual(["b", "a", "tonne", "nopin"]);
    expect(offers[3]).toEqual({ product: offers[3]!.product, note: "No warehouse pin" });
  });
});
