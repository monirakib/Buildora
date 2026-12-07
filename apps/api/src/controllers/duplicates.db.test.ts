import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  ContractStatus,
  PaymentKind,
  PaymentMethod,
  ProductCategory,
  TenderStatus,
  UserRole,
} from "@buildora/shared";
import { Bid } from "../models/Bid";
import { Cart } from "../models/Cart";
import { Contract } from "../models/Contract";
import { IdempotencyKey } from "../models/IdempotencyKey";
import { MarketOrder } from "../models/MarketOrder";
import { PaymentClaim } from "../models/PaymentClaim";
import { Product } from "../models/Product";
import { Project } from "../models/Project";
import { Tender } from "../models/Tender";
import { User } from "../models/User";
import { idempotent } from "../middleware/idempotency";
import {
  clearTestDb,
  oid,
  post,
  serve,
  startTestDb,
  stopTestDb,
  type TestServer,
} from "../test/harness";

/**
 * Duplicate submissions of the three things people double-click: a cart
 * checkout, a manual payment, and a bid.
 *
 * Each test fires several identical requests at once and then counts what
 * actually landed in the database — orders, ledger entries, bids. The number
 * that matters is always "one", or "one per cart line".
 */

const notify = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("../services/notifications", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/notifications")>()),
  notify,
}));

const { checkoutCart } = await import("./cart.controller");
const { payConceptFee } = await import("./contracts.controller");
const { submitBid } = await import("./bids.controller");

let app: TestServer;

beforeAll(async () => {
  await startTestDb([Bid as never, Cart as never, IdempotencyKey as never, PaymentClaim as never]);
  app = await serve([
    { method: "post", path: "/checkout", handlers: [checkoutCart] },
    {
      method: "post",
      path: "/checkout-keyed",
      handlers: [idempotent("cart-checkout"), checkoutCart],
    },
    { method: "post", path: "/contracts/:id/pay-concept-fee", handlers: [payConceptFee] },
    { method: "post", path: "/tenders/:id/bids", handlers: [submitBid] },
  ]);
});
afterAll(async () => {
  await app.close();
  await stopTestDb();
});
afterEach(async () => {
  notify.mockClear();
  await clearTestDb();
});

/** A user row with just what the handlers read; validation isn't under test. */
async function user(name: string) {
  const _id = oid();
  await User.collection.insertOne({ _id, name, username: name.toLowerCase(), phone: "017" });
  return String(_id);
}

const checkoutBody = {
  deliveryAddress: "House 1, Road 2, Dhanmondi, Dhaka",
  phone: "01700000000",
};

async function cartWithTwoLines(buyer: string) {
  const seller = await user("Seller");
  const [cement, rod] = await Product.create([
    { seller, name: "Cement", category: ProductCategory.CEMENT, unit: "bag", priceBdt: 550 },
    { seller, name: "Rod", category: ProductCategory.STEEL, unit: "ton", priceBdt: 95000 },
  ]);
  await Cart.create({
    user: buyer,
    items: [
      { product: cement!._id, quantity: 10 },
      { product: rod!._id, quantity: 2 },
    ],
  });
}

describe("cart checkout", () => {
  it("turns a cart into one set of orders when checkout is submitted several times at once", async () => {
    const buyer = await user("Buyer");
    await cartWithTwoLines(buyer);

    const results = await Promise.all(
      Array.from({ length: 4 }, () => post(`${app.url}/checkout`, checkoutBody, { user: buyer }))
    );

    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    // The losers find an already-claimed cart — a clear answer, not a 500.
    for (const r of results.filter((x) => x.status !== 201)) {
      expect(r.status).toBe(400);
      expect((r.body.error as { code: string }).code).toBe("CART_EMPTY");
    }
    expect(await MarketOrder.countDocuments({ buyer })).toBe(2);
  });

  it("replays the first checkout's response for a retried request with the same key", async () => {
    const buyer = await user("Buyer");
    await cartWithTwoLines(buyer);

    const first = await post(`${app.url}/checkout-keyed`, checkoutBody, {
      user: buyer,
      key: "checkout-key-1",
    });
    const retry = await post(`${app.url}/checkout-keyed`, checkoutBody, {
      user: buyer,
      key: "checkout-key-1",
    });

    expect(first.status).toBe(201);
    expect(retry.status).toBe(201);
    expect(retry.headers.get("idempotent-replayed")).toBe("true");
    expect(retry.body).toEqual(first.body);
    expect(await MarketOrder.countDocuments({ buyer })).toBe(2);
  });
});

describe("manual payment", () => {
  it("records a concept fee once when the form is submitted several times at once", async () => {
    const client = await user("Client");
    const architect = await user("Architect");
    const project = oid();
    await Project.collection.insertOne({ _id: project, title: "Dhanmondi House" });
    const contract = await Contract.create({
      project,
      client,
      architect,
      conceptFeeBdt: 20000,
      designFeeBdt: 200000,
      status: ContractStatus.AWAITING_CONCEPT_FEE,
    });

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        post(
          `${app.url}/contracts/${contract._id}/pay-concept-fee`,
          { method: PaymentMethod.BKASH, reference: "TRX12345" },
          { user: client }
        )
      )
    );

    const saved = await Contract.findById(contract._id);
    const fees = saved!.payments.filter((p) => p.kind === PaymentKind.CONCEPT_FEE);
    expect(fees).toHaveLength(1);
    expect(saved!.status).toBe(ContractStatus.CONCEPT_IN_PROGRESS);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    // Every other attempt is told plainly that it's already paid.
    for (const r of results.filter((x) => x.status !== 200)) {
      expect([400, 409]).toContain(r.status);
    }
    expect(saved!.integrityVerdict()).toBe("OK");
  });
});

describe("bid submission", () => {
  it("keeps one bid per contractor when the same bid is submitted several times at once", async () => {
    const owner = await user("Owner");
    const contractor = await user("Contractor");
    const project = oid();
    await Project.collection.insertOne({ _id: project, title: "Tower" });
    const tender = await Tender.create({
      project,
      owner,
      title: "Main works",
      scope: "Superstructure",
      deadlineAt: new Date(Date.now() + 7 * 86_400_000),
      status: TenderStatus.OPEN,
      items: [{ id: "i1", description: "RCC", unit: "cum", quantity: 100 }],
    });

    const bid = {
      lines: [{ itemId: "i1", ratePerUnitBdt: 12000 }],
      timelineWeeks: 40,
      validityDays: 30,
    };
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        post(`${app.url}/tenders/${tender._id}/bids`, bid, {
          user: contractor,
          role: UserRole.CONTRACTOR,
        })
      )
    );

    // No request fails with a duplicate-key 500; all of them land on one bid.
    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    expect(await Bid.countDocuments({ tender: tender._id, contractor })).toBe(1);
  });
});
