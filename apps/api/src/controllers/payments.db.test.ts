import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Types } from "mongoose";
import { OrderStatus, PaymentPurpose, PaymentSessionStatus } from "@buildora/shared";
import { MarketOrder } from "../models/MarketOrder";
import { PaymentClaim } from "../models/PaymentClaim";
import { PaymentSession } from "../models/PaymentSession";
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
 * Gateway settlement under duplicates and races.
 *
 * Only the two things that leave the process are mocked: SSLCommerz's
 * validator (so a test decides what the gateway "says") and notifications (so
 * a test can count how many times a seller was told an order was paid —
 * the visible symptom of a double settlement). Everything else — the
 * conditional updates, the unique indexes, the claims — is the real thing.
 */

const validate = vi.hoisted(() => vi.fn());
vi.mock("../services/sslcommerz", () => ({
  validate,
  createSession: vi.fn(),
  isGatewayConfigured: () => true,
}));
const notify = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("../services/notifications", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/notifications")>()),
  notify,
}));

const { callbackSuccess, handleIpn } = await import("./payments.controller");

let app: TestServer;

beforeAll(async () => {
  await startTestDb([PaymentSession as never, PaymentClaim as never, MarketOrder as never]);
  app = await serve([
    { method: "post", path: "/ipn", handlers: [handleIpn] },
    { method: "post", path: "/success", handlers: [callbackSuccess] },
  ]);
});
afterAll(async () => {
  await app.close();
  await stopTestDb();
});
beforeEach(() => {
  validate.mockReset();
  notify.mockClear();
  // Default gateway answer: whatever val_id is asked about is a valid payment
  // of the full amount.
  validate.mockImplementation(async () => ({ ok: true, amountBdt: 5000, bankTranId: "BANK-1" }));
});
afterEach(clearTestDb);

async function makeOrder() {
  return MarketOrder.create({
    buyer: oid(),
    seller: oid(),
    product: oid(),
    productSnapshot: { name: "Cement", unit: "bag", priceBdt: 500 },
    quantity: 10,
    totalBdt: 5000,
    deliveryAddress: "House 1, Road 2, Dhanmondi, Dhaka",
    phone: "01700000000",
    status: OrderStatus.PLACED,
  });
}

async function makeSession(orderId: Types.ObjectId, tranId: string) {
  return PaymentSession.create({
    purpose: PaymentPurpose.MARKET_ORDER,
    refId: orderId,
    payer: oid(),
    amountBdt: 5000,
    tranId,
    returnPath: "/marketplace/orders",
  });
}

const ipn = (tranId: string, valId: string) =>
  post(`${app.url}/ipn`, { tran_id: tranId, val_id: valId }, { form: true });
const browserReturn = (tranId: string, valId: string) =>
  post(`${app.url}/success`, { tran_id: tranId, val_id: valId }, { form: true });

describe("gateway settlement", () => {
  it("settles once when the IPN and the browser return arrive together", async () => {
    const order = await makeOrder();
    await makeSession(order._id, "BLD-race");

    await Promise.all([
      ipn("BLD-race", "VAL-race"),
      browserReturn("BLD-race", "VAL-race"),
      ipn("BLD-race", "VAL-race"),
    ]);

    const session = await PaymentSession.findOne({ tranId: "BLD-race" });
    expect(session?.status).toBe(PaymentSessionStatus.PAID);
    expect(session?.appliedAt).toBeInstanceOf(Date);
    expect(session?.needsRefund).toBeUndefined();
    // One "Order paid" message to the seller is one settlement.
    expect(notify).toHaveBeenCalledTimes(1);
    expect(await PaymentClaim.countDocuments({ claimKey: `MARKET_ORDER:${order._id}` })).toBe(1);
  });

  it("flags the second of two paid sessions for one order instead of crediting it twice", async () => {
    const order = await makeOrder();
    await makeSession(order._id, "BLD-tab-a");
    await makeSession(order._id, "BLD-tab-b");

    await ipn("BLD-tab-a", "VAL-a");
    await ipn("BLD-tab-b", "VAL-b");

    const [a, b] = await Promise.all([
      PaymentSession.findOne({ tranId: "BLD-tab-a" }),
      PaymentSession.findOne({ tranId: "BLD-tab-b" }),
    ]);
    expect(a?.needsRefund).toBeUndefined();
    // B's money really did arrive, so it is PAID — and marked as owed back.
    expect(b?.status).toBe(PaymentSessionStatus.PAID);
    expect(b?.needsRefund).toBe(true);
    expect(b?.settlementNote).toMatch(/already paid/);

    const paid = await MarketOrder.findById(order._id);
    expect(paid?.paymentRef).toBe("BANK-1");
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("refuses a val_id that already paid a different session", async () => {
    const orderA = await makeOrder();
    const orderB = await makeOrder();
    await makeSession(orderA._id, "BLD-first");
    await makeSession(orderB._id, "BLD-second");

    await ipn("BLD-first", "VAL-once");
    const replay = await ipn("BLD-second", "VAL-once");

    expect(replay.status).toBe(409);
    const second = await PaymentSession.findOne({ tranId: "BLD-second" });
    expect(second?.status).toBe(PaymentSessionStatus.INITIATED);
    expect((await MarketOrder.findById(orderB._id))?.paidAt).toBeUndefined();
  });

  it("never lets a slow failed validation overwrite a payment the IPN confirmed", async () => {
    const order = await makeOrder();
    await makeSession(order._id, "BLD-slow");

    validate.mockImplementation(async (valId: string) => {
      if (valId === "VAL-slow") {
        // The browser's validator call hangs, then fails...
        await new Promise((r) => setTimeout(r, 300));
        return { ok: false, reason: "Couldn't reach the payment gateway to confirm" };
      }
      return { ok: true, amountBdt: 5000, bankTranId: "BANK-1" };
    });

    // ...while the IPN confirms the same payment in the meantime.
    const browser = browserReturn("BLD-slow", "VAL-slow");
    await new Promise((r) => setTimeout(r, 50));
    await ipn("BLD-slow", "VAL-ipn");
    const redirected = await browser;

    const session = await PaymentSession.findOne({ tranId: "BLD-slow" });
    expect(session?.status).toBe(PaymentSessionStatus.PAID);
    // And the payer is told the truth.
    expect(redirected.headers.get("location")).toContain("payment=success");
  });

  it("keeps the session's ledger tag valid through settlement", async () => {
    const order = await makeOrder();
    await makeSession(order._id, "BLD-sealed");
    await ipn("BLD-sealed", "VAL-sealed");

    const session = await PaymentSession.findOne({ tranId: "BLD-sealed" });
    expect(session?.integrityVerdict()).toBe("OK");
  });
});
