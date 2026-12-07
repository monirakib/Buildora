import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { OrderStatus, UserRole } from "@buildora/shared";
import { Conversation, sortPair } from "../models/Conversation";
import { MarketOrder } from "../models/MarketOrder";
import { Message } from "../models/Message";
import { User } from "../models/User";
import { clearTestDb, oid, serve, startTestDb, stopTestDb, type TestServer } from "../test/harness";
import { pageInfo, parsePage } from "./pagination";

/**
 * Pagination: the arithmetic, and the two lists where getting it wrong loses
 * or repeats data — a long chat thread, and orders created in the same
 * millisecond by one cart checkout.
 */

// Presence lookups touch the socket server; nothing here needs it.
vi.mock("../realtime/signaling", () => ({ isUserOnline: () => false }));

const { getConversationMessages } = await import("../controllers/messages.controller");
const { listOrders } = await import("../controllers/marketplace.controller");

let app: TestServer;

beforeAll(async () => {
  await startTestDb([Message as never, MarketOrder as never]);
  app = await serve([
    { method: "get", path: "/conversations/:id", handlers: [getConversationMessages as never] },
    { method: "get", path: "/orders", handlers: [listOrders as never] },
  ]);
});
afterAll(async () => {
  await app.close();
  await stopTestDb();
});
afterEach(clearTestDb);

/** A user row with just what the populated views read. */
async function user() {
  const _id = oid();
  await User.collection.insertOne({ _id, name: "User", username: "user" });
  return String(_id);
}

async function get(path: string, user: string, role: string = UserRole.LAND_OWNER) {
  const res = await fetch(`${app.url}${path}`, {
    headers: { "x-test-user": user, "x-test-role": role },
  });
  return { status: res.status, body: (await res.json()) as { data: Record<string, unknown> } };
}

describe("parsePage", () => {
  it("defaults, clamps and computes the skip", () => {
    expect(parsePage({}, { defaultSize: 20, maxSize: 50 })).toEqual({
      page: 1,
      pageSize: 20,
      skip: 0,
    });
    expect(parsePage({ page: "3", pageSize: "10" }, { defaultSize: 20, maxSize: 50 })).toEqual({
      page: 3,
      pageSize: 10,
      skip: 20,
    });
    expect(parsePage({ page: "-4", pageSize: "9999" }, { defaultSize: 20, maxSize: 50 })).toEqual({
      page: 1,
      pageSize: 50,
      skip: 0,
    });
    expect(
      parsePage({ page: "abc", pageSize: "0" }, { defaultSize: 20, maxSize: 50 }).pageSize
    ).toBe(20);
  });

  it("says whether there is more", () => {
    expect(pageInfo({ page: 1, pageSize: 20, skip: 0 }, 21).hasMore).toBe(true);
    expect(pageInfo({ page: 2, pageSize: 20, skip: 20 }, 40).hasMore).toBe(false);
  });
});

describe("message thread", () => {
  it("returns the newest messages first and walks back through the whole thread", async () => {
    const [a, b] = sortPair(await user(), await user());
    const convo = await Conversation.create({ userA: a, userB: b });
    const start = Date.now() - 1_000_000;
    await Message.insertMany(
      Array.from({ length: 250 }, (_, i) => ({
        conversation: convo._id,
        sender: i % 2 ? a : b,
        body: `m${i}`,
        createdAt: new Date(start + i * 1000),
      }))
    );

    const first = await get(`/conversations/${convo._id}`, a);
    const firstPage = first.body.data.messages as { id: string; body: string }[];
    // The newest 50, in reading order. The old code returned m0..m199 here.
    expect(firstPage).toHaveLength(50);
    expect(firstPage[0]!.body).toBe("m200");
    expect(firstPage.at(-1)!.body).toBe("m249");
    expect(first.body.data.hasMore).toBe(true);

    const seen = [...firstPage];
    let cursor = firstPage[0]!.id;
    for (;;) {
      const page = await get(`/conversations/${convo._id}?before=${cursor}`, a);
      const msgs = page.body.data.messages as { id: string; body: string }[];
      seen.unshift(...msgs);
      if (!page.body.data.hasMore) break;
      cursor = msgs[0]!.id;
    }
    expect(seen.map((m) => m.body)).toEqual(Array.from({ length: 250 }, (_, i) => `m${i}`));
  });

  it("rejects a cursor from another conversation", async () => {
    const [a, b] = sortPair(await user(), await user());
    const convo = await Conversation.create({ userA: a, userB: b });
    const res = await get(`/conversations/${convo._id}?before=${oid()}`, a);
    expect(res.status).toBe(400);
  });
});

describe("orders", () => {
  it("pages through orders sharing one timestamp without repeating or skipping any", async () => {
    const buyer = await user();
    const seller = await user();
    const same = new Date();
    await MarketOrder.insertMany(
      Array.from({ length: 45 }, (_, i) => ({
        buyer,
        seller,
        product: oid(),
        productSnapshot: { name: `p${i}`, unit: "bag", priceBdt: 1 },
        quantity: 1,
        totalBdt: 1,
        deliveryAddress: "somewhere in Dhaka",
        phone: "017",
        status: OrderStatus.PLACED,
        createdAt: same,
      }))
    );

    const ids: string[] = [];
    for (let page = 1; page <= 3; page += 1) {
      const res = await get(`/orders?page=${page}&pageSize=20`, buyer);
      const orders = res.body.data.orders as { id: string }[];
      ids.push(...orders.map((o) => o.id));
      const info = res.body.data.pagination as { total: number; hasMore: boolean };
      expect(info.total).toBe(45);
      expect(info.hasMore).toBe(page < 3);
    }
    expect(ids).toHaveLength(45);
    expect(new Set(ids).size).toBe(45);
  });

  it("caps the page size", async () => {
    const res = await get(`/orders?pageSize=5000`, String(oid()));
    expect((res.body.data.pagination as { pageSize: number }).pageSize).toBe(50);
  });
});
