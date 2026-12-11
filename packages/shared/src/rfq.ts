import type { ProductCategory, QuoteStatus, RfqStatus, VerificationStatus } from "./enums";
import type { MarketOrder, Product } from "./types";

/**
 * Supplier RFQ (request for quotes): a buyer sends a list of materials to the
 * verified suppliers within a radius of the plot. Each replies with a sealed
 * quote, priced delivered to the site, that nobody else sees until the
 * deadline. Accepting a quote places its lines as ordinary marketplace orders.
 */

export const RFQ_RADIUS_OPTIONS_KM = [5, 10, 25, 50] as const;
export const MAX_RFQ_ITEMS = 30;
/** Enough for a real choice without messaging half the city. */
export const MAX_RFQ_INVITES = 30;

export interface RfqItem {
  id: string;
  category: ProductCategory;
  /** What is wanted, in the buyer's words: "OPC cement, 50kg bag". */
  description: string;
  quantity: number;
  unit: string;
}

export interface RfqQuoteLine {
  itemId: string;
  /** The supplier's own listing that will be ordered. */
  product: Product;
  /** In the listing's unit, which may differ from the item's (kg against ton). */
  quantity: number;
  /** Delivered to the site; may be lower than the listing's price. */
  unitPriceBdt: number;
  amountBdt: number;
}

export interface RfqQuote {
  id: string;
  supplier: {
    id: string;
    name: string;
    company?: string;
    verificationStatus: VerificationStatus;
  };
  lines: RfqQuoteLine[];
  totalBdt: number;
  /** How many of the request's items this quote covers. */
  itemsCovered: number;
  deliveryDays: number;
  note?: string;
  status: QuoteStatus;
  submittedAt: string;
}

export interface Rfq {
  id: string;
  buyer: { id: string; name: string };
  project: { id: string; title: string; areaName?: string };
  title: string;
  items: RfqItem[];
  radiusKm: number;
  deadlineAt: string;
  deliveryAddress: string;
  note?: string;
  status: RfqStatus;
  invitedCount: number;
  quoteCount: number;
  /** True while quotes are hidden: open and before the deadline. */
  sealed: boolean;
  /** For the buyer once unsealed: every quote, cheapest full cover first. */
  quotes: RfqQuote[];
  /** For a supplier: their own quote, if they sent one. */
  myQuote?: RfqQuote;
  awardedQuoteId?: string;
  createdAt: string;
}

export interface RfqInput {
  projectId: string;
  title: string;
  items: Omit<RfqItem, "id">[];
  radiusKm: number;
  deadlineAt: string;
  deliveryAddress: string;
  phone: string;
  note?: string;
}

export interface RfqQuoteInput {
  lines: { itemId: string; productId: string; quantity: number; unitPriceBdt: number }[];
  deliveryDays: number;
  note?: string;
}

/** What accepting a quote did: the orders placed, and any line that couldn't be. */
export interface RfqAwardResult {
  rfq: Rfq;
  orders: MarketOrder[];
  notOrdered: string[];
}
