import type { ChatMessage, Conversation } from "@buildora/shared";
import { request } from "./api";

function authed(token: string) {
  return { Authorization: `Bearer ${token}` };
}

/** POST /api/messages/conversations — open (or reuse) the thread with a user. */
export async function openConversation(token: string, userId: string): Promise<Conversation> {
  const res = await request<{ data: { conversation: Conversation } }>(
    "/api/messages/conversations",
    { method: "POST", headers: authed(token), body: JSON.stringify({ userId }) }
  );
  return res.data.conversation;
}

/** GET /api/messages/conversations — the inbox, newest activity first. */
export async function listConversations(token: string): Promise<Conversation[]> {
  const res = await request<{ data: { conversations: Conversation[] } }>(
    "/api/messages/conversations",
    { headers: authed(token) }
  );
  return res.data.conversations;
}

/**
 * GET /api/messages/conversations/:id — the thread and its newest messages
 * (marks them read). Pass `before` (the oldest message id you hold) to fetch
 * the page above it; `hasMore` says whether there is one.
 */
export async function getConversationMessages(
  token: string,
  id: string,
  before?: string
): Promise<{ conversation: Conversation; messages: ChatMessage[]; hasMore: boolean }> {
  const query = before ? `?before=${encodeURIComponent(before)}` : "";
  const res = await request<{
    data: { conversation: Conversation; messages: ChatMessage[]; hasMore?: boolean };
  }>(`/api/messages/conversations/${id}${query}`, { headers: authed(token) });
  return { ...res.data, hasMore: res.data.hasMore ?? false };
}

/**
 * Combines loaded messages with a freshly fetched page: one copy of each id,
 * oldest first. Used for both directions — a poll bringing the newest page,
 * and "load earlier" bringing the one above.
 */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort(
    (a, b) =>
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

/** POST /api/messages/conversations/:id — send a message into the thread. */
export async function sendMessage(token: string, id: string, body: string): Promise<ChatMessage> {
  const res = await request<{ data: { message: ChatMessage } }>(
    `/api/messages/conversations/${id}`,
    { method: "POST", headers: authed(token), body: JSON.stringify({ body }) }
  );
  return res.data.message;
}

/** GET /api/messages/unread-count — total unread messages for the nav badge. */
export async function getUnreadCount(token: string): Promise<number> {
  const res = await request<{ data: { count: number } }>("/api/messages/unread-count", {
    headers: authed(token),
  });
  return res.data.count;
}
