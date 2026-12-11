import type {
  DeliveredCompare,
  PriceWatch,
  PriceWatchInput,
  ProductCategory,
  WatchablePrice,
} from "@buildora/shared";
import { request } from "./api";

/** Small helper — every call in this module is authenticated. */
function authed(token: string) {
  return { Authorization: `Bearer ${token}` };
}

/** GET /api/pricing/items — the price sheet as it stands today. */
export async function listWatchablePrices(token: string): Promise<WatchablePrice[]> {
  const res = await request<{ data: { items: WatchablePrice[] } }>("/api/pricing/items", {
    headers: authed(token),
  });
  return res.data.items;
}

/** GET /api/pricing/watches — my watches, each with today's price. */
export async function listPriceWatches(token: string): Promise<PriceWatch[]> {
  const res = await request<{ data: { watches: PriceWatch[] } }>("/api/pricing/watches", {
    headers: authed(token),
  });
  return res.data.watches;
}

/** POST /api/pricing/watches — start watching an item. */
export async function createPriceWatch(token: string, input: PriceWatchInput): Promise<PriceWatch> {
  const res = await request<{ data: { watch: PriceWatch } }>("/api/pricing/watches", {
    method: "POST",
    headers: authed(token),
    body: JSON.stringify(input),
  });
  return res.data.watch;
}

/** PATCH /api/pricing/watches/:id — change how big a move to be told about. */
export async function updatePriceWatch(
  token: string,
  id: string,
  thresholdPct: number
): Promise<PriceWatch> {
  const res = await request<{ data: { watch: PriceWatch } }>(`/api/pricing/watches/${id}`, {
    method: "PATCH",
    headers: authed(token),
    body: JSON.stringify({ thresholdPct }),
  });
  return res.data.watch;
}

/** DELETE /api/pricing/watches/:id — stop watching. */
export async function deletePriceWatch(token: string, id: string): Promise<void> {
  await request(`/api/pricing/watches/${id}`, { method: "DELETE", headers: authed(token) });
}

/** GET /api/marketplace/compare — listings ranked by cost delivered to a plot. */
export async function compareDelivered(
  token: string,
  query: { category: ProductCategory; projectId: string; quantity: number; ratePerKm: number }
): Promise<DeliveredCompare> {
  const params = new URLSearchParams({
    category: query.category,
    projectId: query.projectId,
    quantity: String(query.quantity),
    ratePerKm: String(query.ratePerKm),
  });
  const res = await request<{ data: { compare: DeliveredCompare } }>(
    `/api/marketplace/compare?${params.toString()}`,
    { headers: authed(token) }
  );
  return res.data.compare;
}
