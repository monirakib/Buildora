import type { ProductCategory } from "./enums";
import type { Product } from "./types";

/**
 * Material price watch, and the delivered-cost compare beside it.
 *
 * A watch follows one item on the platform's price sheet ("OPC cement, 50kg
 * bag") and sends a notification when its price has moved by more than the
 * chosen share since the last alert. The compare ranks the marketplace's
 * listings for a material by what they would cost delivered to the plot.
 */

/** The choices the page offers; the API accepts any whole number in 1-50. */
export const PRICE_WATCH_THRESHOLDS = [2, 5, 10, 15] as const;

/** Enough to cover a build's materials without turning into a feed. */
export const MAX_PRICE_WATCHES = 20;

/**
 * Starting figure for truck hire, per km from the warehouse to the plot. It is
 * only a default for the compare form: the buyer types in what their own
 * transport quote is.
 */
export const DEFAULT_TRUCK_RATE_PER_KM_BDT = 100;

/** The move from `baseline` to `current`, in percent, to one decimal. */
export function priceChangePct(baseline: number, current: number): number {
  if (baseline <= 0) return 0;
  return Math.round(((current - baseline) / baseline) * 1000) / 10;
}

/** Whether a move is big enough to tell the watcher, in either direction. */
export function shouldAlert(baseline: number, current: number, thresholdPct: number): boolean {
  return Math.abs(priceChangePct(baseline, current)) >= thresholdPct;
}

/** One item on the price sheet, as a user sees it. */
export interface WatchablePrice {
  category: ProductCategory;
  itemLabel: string;
  unit: string;
  priceBdt: number;
  /** The price before the latest change, when there was one. */
  previousPriceBdt?: number;
  effectiveFrom: string;
}

export interface PriceWatch {
  id: string;
  category: ProductCategory;
  itemLabel: string;
  unit: string;
  /** Alert when the price moves this many percent from the baseline, either way. */
  thresholdPct: number;
  /** The price when the watch was set, or at the last alert. */
  baselineBdt: number;
  baselineAt: string;
  /** Today's price on the sheet. Missing if the item has been retired. */
  currentBdt?: number;
  /** Today's price against the baseline, in percent. */
  changePct?: number;
  lastAlertAt?: string;
}

export interface PriceWatchInput {
  category: ProductCategory;
  itemLabel: string;
  thresholdPct: number;
}

/** One listing, priced as delivered to the plot. */
export interface DeliveredOffer {
  product: Product;
  /** Road distance from the supplier's warehouse, or an estimate of it. */
  distanceKm?: number;
  /**
   * "road" when OpenRouteService gave a driving route; "estimate" when it is
   * the straight-line distance stretched by a typical road factor.
   */
  distanceKind?: "road" | "estimate";
  deliveryBdt?: number;
  /** Material plus delivery for the quantity asked about. */
  totalBdt?: number;
  /** `totalBdt` divided by the quantity: the price per unit, delivered. */
  perUnitBdt?: number;
  /** Why there is no delivered price, e.g. no warehouse pin. */
  note?: string;
}

export interface DeliveredCompare {
  category: ProductCategory;
  quantity: number;
  ratePerKmBdt: number;
  /**
   * Cheapest delivered first within each selling unit; listings that can't be
   * priced to the plot come last. Different units are never ranked against
   * each other: a bag of cement and a tonne of it are not the same purchase.
   */
  offers: DeliveredOffer[];
}
