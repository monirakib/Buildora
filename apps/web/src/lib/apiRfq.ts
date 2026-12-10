import type { MarketOrder, Rfq, RfqAwardResult, RfqInput, RfqQuoteInput } from "@buildora/shared";
import { request } from "./api";

/** Small helper — every call in this module is authenticated. */
function authed(token: string) {
  return { Authorization: `Bearer ${token}` };
}

/** GET /api/rfqs — my requests (buyer) or the ones sent to me (supplier). */
export async function listRfqs(token: string): Promise<Rfq[]> {
  const res = await request<{ data: { rfqs: Rfq[] } }>("/api/rfqs", { headers: authed(token) });
  return res.data.rfqs;
}

export async function getRfq(token: string, id: string): Promise<Rfq> {
  const res = await request<{ data: { rfq: Rfq } }>(`/api/rfqs/${id}`, {
    headers: authed(token),
  });
  return res.data.rfq;
}

/** POST /api/rfqs — send a material list to the suppliers near the plot. */
export async function createRfq(token: string, input: RfqInput): Promise<Rfq> {
  const res = await request<{ data: { rfq: Rfq } }>("/api/rfqs", {
    method: "POST",
    headers: authed(token),
    body: JSON.stringify(input),
  });
  return res.data.rfq;
}

/** POST /api/rfqs/:id/quotes — send or revise my sealed quote. */
export async function submitQuote(token: string, id: string, input: RfqQuoteInput): Promise<Rfq> {
  const res = await request<{ data: { rfq: Rfq } }>(`/api/rfqs/${id}/quotes`, {
    method: "POST",
    headers: authed(token),
    body: JSON.stringify(input),
  });
  return res.data.rfq;
}

export async function withdrawQuote(token: string, id: string): Promise<Rfq> {
  const res = await request<{ data: { rfq: Rfq } }>(`/api/rfqs/${id}/quotes/mine`, {
    method: "DELETE",
    headers: authed(token),
  });
  return res.data.rfq;
}

/** POST /api/rfqs/:id/close — stop taking quotes and open the ones in. */
export async function closeRfq(token: string, id: string): Promise<Rfq> {
  const res = await request<{ data: { rfq: Rfq } }>(`/api/rfqs/${id}/close`, {
    method: "POST",
    headers: authed(token),
  });
  return res.data.rfq;
}

export async function cancelRfq(token: string, id: string): Promise<Rfq> {
  const res = await request<{ data: { rfq: Rfq } }>(`/api/rfqs/${id}/cancel`, {
    method: "POST",
    headers: authed(token),
  });
  return res.data.rfq;
}

/** POST /api/rfqs/:id/quotes/:quoteId/accept — take a quote; its lines become orders. */
export async function acceptQuote(
  token: string,
  id: string,
  quoteId: string
): Promise<RfqAwardResult> {
  const res = await request<{
    data: { rfq: Rfq; orders: MarketOrder[]; notOrdered: string[] };
  }>(`/api/rfqs/${id}/quotes/${quoteId}/accept`, { method: "POST", headers: authed(token) });
  return res.data;
}
