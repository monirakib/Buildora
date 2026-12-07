/**
 * Proves the payment-replay and NID SSRF fixes. The payment gateway and the
 * card reader are replaced with fakes, so nothing leaves the machine.
 */
import { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PaymentPurpose, PaymentSessionStatus } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

vi.mock("../services/sslcommerz", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/sslcommerz")>()),
  validate: vi.fn(),
}));
vi.mock("../services/nidOcr", () => ({
  readNidCard: vi.fn(async () => ({ readable: false })),
  readNidCardBack: vi.fn(async () => ({ readable: false })),
}));

let api: TestApi;

beforeAll(async () => {
  api = await startTestApi();
}, 120_000);

afterAll(async () => {
  await api?.stop();
});

describe("payment notification (IPN)", () => {
  let orderId: Types.ObjectId;
  let tranId: string;
  let counter = 0;

  // A fresh unpaid ৳1000 order and its payment session for every test.
  beforeEach(async () => {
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
    orderId = order._id;
    tranId = `TEST-${++counter}`;
    await PaymentSession.create({
      purpose: PaymentPurpose.MARKET_ORDER,
      refId: order._id,
      payer: buyer,
      amountBdt: 1000,
      tranId,
      returnPath: "/marketplace/orders",
    });
  });

  /** What the fake gateway says when asked about the val_id. */
  async function gatewaySays(answer: object) {
    const { validate } = await import("../services/sslcommerz");
    vi.mocked(validate).mockResolvedValue({
      ok: true,
      tranId,
      amountBdt: 1000,
      currency: "BDT",
      ...answer,
    });
  }

  const sendIpn = () =>
    api.call("POST", "/payments/ipn", undefined, { tran_id: tranId, val_id: "val-1" });

  async function state() {
    const { MarketOrder } = await import("../models/MarketOrder");
    const { PaymentSession } = await import("../models/PaymentSession");
    return {
      session: (await PaymentSession.findOne({ tranId }))!.status,
      orderPaidAt: (await MarketOrder.findById(orderId))!.paidAt,
    };
  }

  it("settles a genuine payment", async () => {
    await gatewaySays({});
    expect((await sendIpn()).text).toBe("ok");
    const after = await state();
    expect(after.session).toBe(PaymentSessionStatus.PAID);
    expect(after.orderPaidAt).toBeDefined();
  });

  it("settles only once when the same notification is repeated", async () => {
    await gatewaySays({});
    await sendIpn();
    const first = (await state()).orderPaidAt;
    expect((await sendIpn()).text).toBe("already settled");
    expect((await state()).orderPaidAt).toEqual(first);
  });

  it("refuses a val_id that belongs to a different payment", async () => {
    await gatewaySays({ tranId: "SOMEONE-ELSES-PAYMENT" });
    expect((await sendIpn()).status).toBe(400);
    const after = await state();
    expect(after.session).toBe(PaymentSessionStatus.INITIATED);
    expect(after.orderPaidAt).toBeUndefined();
  });

  it("refuses another currency", async () => {
    await gatewaySays({ currency: "USD" });
    expect((await sendIpn()).status).toBe(400);
    expect((await state()).orderPaidAt).toBeUndefined();
  });

  it("refuses a short payment", async () => {
    await gatewaySays({ amountBdt: 10 });
    await sendIpn();
    expect((await state()).orderPaidAt).toBeUndefined();
  });

  it("applies the same check to the browser callback", async () => {
    await gatewaySays({ tranId: "SOMEONE-ELSES-PAYMENT" });
    await api.call("POST", "/payments/callback/success", undefined, {
      tran_id: tranId,
      val_id: "val-1",
    });
    expect((await state()).orderPaidAt).toBeUndefined();
  });
});

describe("NID card reading", () => {
  const userId = new Types.ObjectId().toString();
  const claim = { name: "Test Person", nid: "5983274610" };

  async function reader() {
    const { readNidCard, readNidCardBack } = await import("../services/nidOcr");
    return { front: vi.mocked(readNidCard), back: vi.mocked(readNidCardBack) };
  }

  beforeEach(async () => {
    const { front, back } = await reader();
    front.mockClear();
    back.mockClear();
  });

  it.each([
    "http://127.0.0.1:27017/",
    "http://169.254.169.254/latest/meta-data/",
    "https://example.com/image/upload/card.jpg",
    "https://res.cloudinary.com/demo/image/upload/v1/buildora/another-user/card.jpg",
  ])("never fetches %s", async (url) => {
    const { runNidCheck } = await import("../controllers/nid.controller");
    await runNidCheck(userId, { ...claim, nidFrontUrl: url, nidBackUrl: url });
    const { front, back } = await reader();
    expect(front).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
  });

  it("still reads the user's own upload", async () => {
    const { runNidCheck } = await import("../controllers/nid.controller");
    const url = `https://res.cloudinary.com/demo/image/upload/v1/buildora/${userId}/card.jpg`;
    await runNidCheck(userId, { ...claim, nidFrontUrl: url, nidBackUrl: url });
    const { front, back } = await reader();
    expect(front).toHaveBeenCalledOnce();
    expect(back).toHaveBeenCalledOnce();
  });
});
