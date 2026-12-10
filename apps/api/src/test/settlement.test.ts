/**
 * Proves a paid payment can no longer be lost silently.
 *
 * The payment gateway is replaced with a fake, and a database failure is
 * simulated, so nothing leaves the machine. What is checked is that every way a
 * confirmed payment can go wrong ends up recorded and visible to a supervisor,
 * and that the supervisor's retry actually completes it.
 */
import { Types } from "mongoose";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PaymentPurpose, PaymentSessionStatus, SettlementState, UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

vi.mock("../services/sslcommerz", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/sslcommerz")>()),
  validate: vi.fn(),
}));

let api: TestApi;
let adminToken: string;
let shopperToken: string;
let counter = 0;

beforeAll(async () => {
  api = await startTestApi();
  adminToken = (await api.createUser("settle-admin", UserRole.ADMIN)).token;
  shopperToken = (await api.createUser("settle-shopper", UserRole.LAND_OWNER)).token;
}, 120_000);

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await api?.stop();
});

/** An unpaid ৳1000 order with a payment session open for it. */
async function openPayment() {
  const { MarketOrder } = await import("../models/MarketOrder");
  const { PaymentSession } = await import("../models/PaymentSession");
  const buyer = new Types.ObjectId();
  const order = await MarketOrder.create({
    buyer,
    seller: new Types.ObjectId(),
    product: new Types.ObjectId(),
    productSnapshot: { name: "Cement", unit: "bag", priceBdt: 500 },
    quantity: 2,
    totalBdt: 1000,
    deliveryAddress: "Road 1",
    phone: "01700000000",
  });
  const tranId = `SETTLE-${++counter}`;
  const session = await PaymentSession.create({
    purpose: PaymentPurpose.MARKET_ORDER,
    refId: order._id,
    payer: buyer,
    amountBdt: 1000,
    tranId,
    returnPath: "/marketplace/orders",
  });
  return { order, session, tranId };
}

/** The gateway confirms the payment for this transaction. */
async function gatewayConfirms(tranId: string) {
  const { validate } = await import("../services/sslcommerz");
  vi.mocked(validate).mockResolvedValue({ ok: true, tranId, amountBdt: 1000, currency: "BDT" });
}

const ipn = (tranId: string) =>
  api.call("POST", "/payments/ipn", undefined, { tran_id: tranId, val_id: "val-1" });

const attentionList = async () =>
  (await api.call("GET", "/admin/payments/attention", adminToken)).body.data.items as {
    id: string;
    tranId: string;
    settlement: SettlementState;
  }[];

describe("a payment that fails to apply", () => {
  it("is recorded as FAILED, shown to the supervisor, and completed by a retry", async () => {
    const { order, session, tranId } = await openPayment();
    await gatewayConfirms(tranId);

    // The database fails while the payment is being applied to the order.
    const { MarketOrder } = await import("../models/MarketOrder");
    vi.spyOn(MarketOrder, "findById").mockRejectedValueOnce(new Error("database went away"));

    // The gateway is told it did not work, so it will send the notification again.
    const first = await ipn(tranId);
    expect(first.status).toBe(500);

    const { PaymentSession } = await import("../models/PaymentSession");
    const stored = await PaymentSession.findById(session._id);
    expect(stored?.status).toBe(PaymentSessionStatus.PAID);
    expect(stored?.settlement).toBe(SettlementState.FAILED);
    expect(stored?.settlementNote).toMatch(/database went away/);
    expect((await MarketOrder.findById(order._id))?.paidAt).toBeUndefined();

    // The supervisor can see it...
    const listed = (await attentionList()).find((p) => p.tranId === tranId);
    expect(listed?.settlement).toBe(SettlementState.FAILED);

    // ...and retrying applies it, exactly once.
    const retry = await api.call("POST", `/admin/payments/${session._id}/retry`, adminToken);
    expect(retry.body.data.settlement).toBe(SettlementState.APPLIED);
    expect((await MarketOrder.findById(order._id))?.paidAt).toBeTruthy();
    expect((await attentionList()).some((p) => p.tranId === tranId)).toBe(false);
  });
});

describe("a payment that arrives when nothing is owed", () => {
  it("is listed as needing a refund, and a supervisor can close it with a note", async () => {
    const { order, session, tranId } = await openPayment();
    await gatewayConfirms(tranId);
    // The order was already paid some other way.
    const { MarketOrder } = await import("../models/MarketOrder");
    await MarketOrder.updateOne({ _id: order._id }, { paidAt: new Date() });

    expect((await ipn(tranId)).text).toBe("ok");
    const listed = (await attentionList()).find((p) => p.tranId === tranId);
    expect(listed?.settlement).toBe(SettlementState.NEEDS_REFUND);

    const tooShort = await api.call("POST", `/admin/payments/${session._id}/resolve`, adminToken, {
      note: "",
    });
    expect(tooShort.status).toBe(400);

    const closed = await api.call("POST", `/admin/payments/${session._id}/resolve`, adminToken, {
      note: "Refunded in the SSLCommerz panel, ref R-1",
    });
    expect(closed.status).toBe(200);
    expect((await attentionList()).some((p) => p.tranId === tranId)).toBe(false);
  });
});

describe("a payment confirmed but never applied", () => {
  it("is finished when the gateway sends its notification again", async () => {
    const { order, session, tranId } = await openPayment();
    await gatewayConfirms(tranId);
    // The server stopped after saving PAID and before applying the payment.
    const { PaymentSession } = await import("../models/PaymentSession");
    await PaymentSession.updateOne(
      { _id: session._id },
      { status: PaymentSessionStatus.PAID, valId: "val-1", paidAt: new Date() }
    );

    expect((await ipn(tranId)).text).toBe("already settled");

    const { MarketOrder } = await import("../models/MarketOrder");
    expect((await MarketOrder.findById(order._id))?.paidAt).toBeTruthy();
    expect((await PaymentSession.findById(session._id))?.settlement).toBe(SettlementState.APPLIED);
  });

  it("is listed for the supervisor once it has been stuck for a few minutes", async () => {
    const { session, tranId } = await openPayment();
    const { PaymentSession } = await import("../models/PaymentSession");
    await PaymentSession.updateOne(
      { _id: session._id },
      { status: PaymentSessionStatus.PAID, paidAt: new Date(Date.now() - 10 * 60_000) }
    );
    expect((await attentionList()).some((p) => p.tranId === tranId)).toBe(true);
  });
});

describe("who may see the list", () => {
  it("is for supervisors only", async () => {
    const asShopper = await api.call("GET", "/admin/payments/attention", shopperToken);
    expect(asShopper.status).toBe(403);
    const asGuest = await api.call("GET", "/admin/payments/attention");
    expect(asGuest.status).toBe(401);
  });
});
