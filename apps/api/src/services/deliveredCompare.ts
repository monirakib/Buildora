import { distanceMetres, type DeliveredOffer, type LatLng, type Product } from "@buildora/shared";
import { isRoutingConfigured, routeBetween } from "./routing";

/**
 * Ranks marketplace listings by what they cost delivered to the plot: the
 * material for the quantity asked about, plus truck hire from the supplier's
 * warehouse at the buyer's own rate per km.
 *
 * The cheapest sticker price is often not the cheapest bag on site: a supplier
 * across the river can add more in transport than they save on price.
 */

/**
 * Roads are longer than the straight line between two points. Across Dhaka
 * the driving distance runs about 1.3 times the straight-line one, which is
 * close enough for a ranking and is always labelled as an estimate.
 */
export const ROAD_FACTOR = 1.3;

/** How many suppliers get a real driving route per request (one ORS call each). */
export const MAX_ROUTED = 6;

/** A listing with whatever is known about getting it to the plot. */
export interface OfferDistance {
  product: Product;
  distanceKm?: number;
  distanceKind?: "road" | "estimate";
  note?: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Prices each listing delivered and sorts them: cheapest delivered first
 * within each selling unit (the unit with the most listings first), and the
 * ones that can't be priced to the plot at the end.
 */
export function priceDelivered(
  offers: OfferDistance[],
  quantity: number,
  ratePerKmBdt: number
): DeliveredOffer[] {
  const priced: DeliveredOffer[] = offers.map((o) => {
    if (o.distanceKm === undefined) return { product: o.product, note: o.note };
    const deliveryBdt = Math.round(o.distanceKm * ratePerKmBdt);
    const totalBdt = Math.round(o.product.priceBdt * quantity + deliveryBdt);
    return {
      product: o.product,
      distanceKm: o.distanceKm,
      distanceKind: o.distanceKind,
      deliveryBdt,
      totalBdt,
      perUnitBdt: round2(totalBdt / quantity),
    };
  });

  const unitOf = (o: DeliveredOffer) => o.product.unit.trim().toLowerCase();
  const perUnit = new Map<string, number>();
  for (const o of priced) perUnit.set(unitOf(o), (perUnit.get(unitOf(o)) ?? 0) + 1);

  return priced.sort((a, b) => {
    // Unpriced listings sink to the bottom whatever their unit.
    if ((a.totalBdt === undefined) !== (b.totalBdt === undefined)) {
      return a.totalBdt === undefined ? 1 : -1;
    }
    const unitA = unitOf(a);
    const unitB = unitOf(b);
    if (unitA !== unitB) {
      return perUnit.get(unitB)! - perUnit.get(unitA)! || unitA.localeCompare(unitB);
    }
    return (a.totalBdt ?? a.product.priceBdt) - (b.totalBdt ?? b.product.priceBdt);
  });
}

// Road distances between a warehouse and a plot don't change, so the answer is
// kept for half a day: reloading the compare shouldn't spend the ORS quota again.
const ROUTE_TTL_MS = 12 * 60 * 60 * 1000;
const routeCache = new Map<string, { at: number; km: number }>();

async function roadKm(from: LatLng, to: LatLng): Promise<number | undefined> {
  const key = [from.lat, from.lng, to.lat, to.lng].map((n) => n.toFixed(4)).join(",");
  const hit = routeCache.get(key);
  if (hit && Date.now() - hit.at < ROUTE_TTL_MS) return hit.km;

  const route = await routeBetween(from, to);
  if (!route) return undefined;
  if (routeCache.size >= 500) routeCache.delete(routeCache.keys().next().value!);
  routeCache.set(key, { at: Date.now(), km: route.distanceKm });
  return route.distanceKm;
}

/**
 * Works out how far each listing has to travel. The nearest few suppliers get
 * a real driving route; the rest, and everyone when routing isn't configured,
 * get the straight-line distance stretched by ROAD_FACTOR.
 */
export async function distancesToPlot(
  listings: { product: Product; warehouse?: LatLng }[],
  plot: LatLng
): Promise<OfferDistance[]> {
  // Distances are per supplier, not per listing: one route serves all of a
  // supplier's listings.
  const bySeller = new Map<string, { warehouse: LatLng; straightKm: number }>();
  for (const { product, warehouse } of listings) {
    if (!warehouse || bySeller.has(product.seller.id)) continue;
    bySeller.set(product.seller.id, {
      warehouse,
      straightKm: distanceMetres(warehouse, plot) / 1000,
    });
  }

  const nearest = [...bySeller.entries()]
    .sort((a, b) => a[1].straightKm - b[1].straightKm)
    .slice(0, isRoutingConfigured() ? MAX_ROUTED : 0);
  const roads = new Map<string, number>();
  await Promise.all(
    nearest.map(async ([sellerId, s]) => {
      const km = await roadKm(s.warehouse, plot);
      if (km !== undefined) roads.set(sellerId, km);
    })
  );

  return listings.map(({ product }) => {
    const seller = bySeller.get(product.seller.id);
    if (!seller) {
      return { product, note: "The supplier hasn't pinned their warehouse on the map" };
    }
    const road = roads.get(product.seller.id);
    return road !== undefined
      ? { product, distanceKm: round2(road), distanceKind: "road" }
      : {
          product,
          distanceKm: round2(seller.straightKm * ROAD_FACTOR),
          distanceKind: "estimate",
        };
  });
}
