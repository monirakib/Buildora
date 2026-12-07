import crypto from "node:crypto";
import type { Request, Response } from "express";
import { isValidObjectId, type HydratedDocument } from "mongoose";
import { z } from "zod";
import {
  ContractStatus,
  MilestoneStatus,
  NotificationType,
  OrderStatus,
  PaymentKind,
  PaymentMethod,
  PaymentPurpose,
  PaymentSessionStatus,
  SSLCOMMERZ_MAX_BDT,
  SSLCOMMERZ_MIN_BDT,
  StructuralStatus,
  VerificationStatus,
  type PaymentConfig,
} from "@buildora/shared";
import { env } from "../config/env";
import { BuildContract } from "../models/BuildContract";
import { Contract } from "../models/Contract";
import { Milestone } from "../models/Milestone";
import { MarketOrder } from "../models/MarketOrder";
import { PaymentSession, type PaymentSessionDoc } from "../models/PaymentSession";
import { StructuralEngagement } from "../models/StructuralEngagement";
import { User } from "../models/User";
import { applyMilestoneFunding } from "./build.controller";
import { log } from "../services/logger";
import { notify } from "../services/notifications";
import { claimPayment, payableKeyForPurpose } from "../services/paymentClaims";
import { createSession, isGatewayConfigured, validate } from "../services/sslcommerz";

/**
 * Gateway payments.
 *
 * Every payable thing funnels through here: the concept fee, the design
 * escrow, the structural escrow, and marketplace orders. `PaymentPurpose` is
 * the discriminator — `describe()` works out what is owed and by whom before a
 * session opens, and `settle()` applies the effect once the money is confirmed.
 *
 * Two invariants hold this together, and most of the code below exists to keep
 * them:
 *
 *   1. **Only SSLCommerz's own validator may authorise a credit.** The payer's
 *      browser comes back with a POST claiming success; that POST is treated as
 *      nothing more than a hint containing a `val_id`.
 *
 *   2. **Settlement runs at most once per session.** The browser return and the
 *      server-to-server IPN both report the same success, so `appliedAt` is
 *      checked before any money moves.
 *
 *   3. **An item is paid at most once, and a payment counts at most once.** A
 *      second session for something already paid (two tabs, both completed)
 *      is flagged for refund instead of crediting it again — see
 *      services/paymentClaims.ts — and one gateway `val_id` can only ever
 *      mark one session PAID (a unique index on PaymentSession).
 */

// ---------------------------------------------------------------------------
// What is being paid for
// ---------------------------------------------------------------------------

interface Payable {
  amountBdt: number;
  /** Shown on the SSLCommerz checkout page. */
  label: string;
  category: string;
  /** Where to send the payer once they're done. */
  returnPath: string;
  /** Non-null when this thing can't be paid for right now, with the reason. */
  blocked?: string;
}

/**
 * Resolves a purpose + reference into "what's owed, by whom, and is it payable
 * right now". Returns null when the caller has no business paying for it, so
 * the endpoint can 404 without leaking whether the object exists.
 */
async function describe(
  purpose: PaymentPurpose,
  refId: string,
  userId: string
): Promise<Payable | null> {
  switch (purpose) {
    case PaymentPurpose.CONTRACT_CONCEPT_FEE:
    case PaymentPurpose.CONTRACT_ESCROW: {
      const contract = await Contract.findById(refId).populate({
        path: "project",
        select: "title",
      });
      if (!contract || String(contract.client) !== userId) return null;

      const project = contract.project as unknown as { _id: unknown; title: string };
      const returnPath = `/projects/${String(project._id)}`;
      const isConcept = purpose === PaymentPurpose.CONTRACT_CONCEPT_FEE;

      const needed = isConcept
        ? ContractStatus.AWAITING_CONCEPT_FEE
        : ContractStatus.AWAITING_ESCROW;
      return {
        amountBdt: isConcept ? contract.conceptFeeBdt : contract.designFeeBdt,
        label: `${isConcept ? "Concept fee" : "Design fee (escrow)"}, ${project.title}`,
        category: "design-services",
        returnPath,
        blocked:
          contract.status === needed
            ? undefined
            : isConcept
              ? "The concept fee has already been paid"
              : "The design escrow is already funded",
      };
    }

    case PaymentPurpose.STRUCTURAL_ESCROW: {
      const engagement = await StructuralEngagement.findById(refId).populate({
        path: "project",
        select: "title",
      });
      if (!engagement || String(engagement.client) !== userId) return null;

      const project = engagement.project as unknown as { _id: unknown; title: string };
      return {
        amountBdt: engagement.feeBdt,
        label: `Structural engineering fee (escrow), ${project.title}`,
        category: "engineering-services",
        returnPath: `/projects/${String(project._id)}`,
        blocked:
          engagement.status === StructuralStatus.AWAITING_ESCROW
            ? undefined
            : "This engagement is already funded",
      };
    }

    case PaymentPurpose.MILESTONE_ESCROW: {
      // The ref is the milestone; the contract behind it says who may pay.
      const milestone = await Milestone.findById(refId);
      if (!milestone) return null;
      const contract = await BuildContract.findById(milestone.buildContract).populate({
        path: "project",
        select: "title",
      });
      if (!contract || String(contract.client) !== userId) return null;

      const project = contract.project as unknown as { _id: unknown; title: string };
      return {
        amountBdt: milestone.amountBdt,
        label: `${milestone.title} (escrow), ${project.title}`,
        category: "construction-services",
        returnPath: `/projects/${String(project._id)}`,
        blocked:
          milestone.status === MilestoneStatus.PENDING ? undefined : "This stage is already funded",
      };
    }

    case PaymentPurpose.MARKET_ORDER: {
      const order = await MarketOrder.findById(refId);
      if (!order || String(order.buyer) !== userId) return null;
      return {
        amountBdt: order.totalBdt,
        label: `${order.productSnapshot.name} × ${order.quantity}`,
        category: "construction-materials",
        returnPath: "/marketplace/orders",
        blocked: order.paidAt
          ? "This order is already paid"
          : order.status === OrderStatus.CANCELLED
            ? "This order was cancelled"
            : undefined,
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Settlement
// ---------------------------------------------------------------------------

/**
 * Applies a confirmed payment to whatever it was for. Runs at most once per
 * session — the `appliedAt` guard is set before the work, so a second callback
 * arriving mid-flight finds it already claimed.
 *
 * Uses a conditional update rather than a read-then-write: two callbacks can
 * arrive milliseconds apart, and `findOneAndUpdate` with `appliedAt: null` in
 * the filter is atomic where an `if (!doc.appliedAt)` check is not.
 */
async function settle(session: HydratedDocument<PaymentSessionDoc>): Promise<void> {
  const claimed = await PaymentSession.findOneAndUpdate(
    { _id: session._id, appliedAt: null },
    { $set: { appliedAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!claimed) return; // Another callback already settled this one.
  // `appliedAt` is one of the sealed ledger fields and a conditional update
  // bypasses the pre-save hook, so re-sign it — otherwise every settled
  // session would read as TAMPERED to `pnpm seal:ledger`.
  await claimed.save();

  /**
   * The item-level guard. The `appliedAt` latch above stops *this session*
   * settling twice; this stops *the item* being paid twice — by a second
   * session opened in another tab, or by the manual form at the same moment.
   */
  const claimKey = payableKeyForPurpose(session.purpose, session.refId);
  const itemClaim = await claimPayment(claimKey, {
    source: "GATEWAY",
    reference: session.tranId,
    claimedBy: String(session.payer),
  });
  if (!itemClaim) {
    await flagForRefund(claimed, "The item was already paid for; this payment was not applied");
    return;
  }

  let applied: boolean;
  try {
    applied = await applySettlement(session);
  } catch (err) {
    await itemClaim.release();
    log.error("payment_settlement_failed", { tranId: session.tranId, claimKey, error: err });
    throw err;
  }
  if (!applied) {
    // Paid before claims existed, or moved on some other way: the money
    // arrived but there was nothing left to apply it to.
    await itemClaim.release();
    await flagForRefund(claimed, "The item was no longer awaiting this payment when it arrived");
  }
}

/**
 * Marks a session whose money could not be applied, and says so loudly. The
 * gateway has the payer's money either way; the record is what lets an admin
 * find and refund it rather than discover it on a statement.
 */
async function flagForRefund(session: HydratedDocument<PaymentSessionDoc>, note: string) {
  session.needsRefund = true;
  session.settlementNote = note;
  await session.save();
  log.error("payment_needs_refund", {
    tranId: session.tranId,
    purpose: session.purpose,
    refId: String(session.refId),
    amountBdt: session.amountBdt,
    note,
  });
}

/**
 * Credits the item a session paid for. Returns false when the item was no
 * longer in the state that payment was for, so the caller can flag it.
 */
async function applySettlement(session: HydratedDocument<PaymentSessionDoc>): Promise<boolean> {
  const ledgerEntry = {
    amountBdt: session.amountBdt,
    method: PaymentMethod.SSLCOMMERZ,
    reference: session.bankTranId ?? session.tranId,
    at: new Date(),
  };

  switch (session.purpose) {
    case PaymentPurpose.CONTRACT_CONCEPT_FEE: {
      const contract = await Contract.findById(session.refId);
      if (!contract || contract.status !== ContractStatus.AWAITING_CONCEPT_FEE) return false;
      contract.payments.push({ kind: PaymentKind.CONCEPT_FEE, ...ledgerEntry });
      contract.status = ContractStatus.CONCEPT_IN_PROGRESS;
      await contract.save();
      await notify(String(contract.architect), {
        type: NotificationType.PAYMENT,
        title: "Concept fee received",
        body: `৳${contract.conceptFeeBdt.toLocaleString("en-BD")} paid. You can start the concept brief.`,
        link: `/projects/${String(contract.project)}`,
      });
      return true;
    }

    case PaymentPurpose.CONTRACT_ESCROW: {
      const contract = await Contract.findById(session.refId);
      if (!contract || contract.status !== ContractStatus.AWAITING_ESCROW) return false;
      contract.payments.push({ kind: PaymentKind.ESCROW_DEPOSIT, ...ledgerEntry });
      contract.status = ContractStatus.DESIGN_IN_PROGRESS;
      await contract.save();
      await notify(String(contract.architect), {
        type: NotificationType.PAYMENT,
        title: "Design fee is in escrow",
        body: `৳${contract.designFeeBdt.toLocaleString("en-BD")} is held. You can start the design.`,
        link: `/projects/${String(contract.project)}`,
      });
      return true;
    }

    case PaymentPurpose.STRUCTURAL_ESCROW: {
      const engagement = await StructuralEngagement.findById(session.refId);
      if (!engagement || engagement.status !== StructuralStatus.AWAITING_ESCROW) return false;
      engagement.payments.push({ kind: PaymentKind.ESCROW_DEPOSIT, ...ledgerEntry });
      engagement.status = StructuralStatus.DRAWINGS_IN_PROGRESS;
      await engagement.save();
      await notify(String(engagement.engineer), {
        type: NotificationType.PAYMENT,
        title: "Structural fee is in escrow",
        body: `৳${engagement.feeBdt.toLocaleString("en-BD")} is held. You can start submitting drawings.`,
        link: `/projects/${String(engagement.project)}`,
      });
      return true;
    }

    case PaymentPurpose.MILESTONE_ESCROW: {
      const milestone = await Milestone.findById(session.refId);
      if (!milestone || milestone.status !== MilestoneStatus.PENDING) return false;
      const contract = await BuildContract.findById(milestone.buildContract);
      if (!contract) return false;
      // Same helper the manual form uses, so both paths write one ledger entry
      // and one status change rather than two versions of the same rule.
      await applyMilestoneFunding(contract, milestone, ledgerEntry.method, ledgerEntry.reference);
      return true;
    }

    case PaymentPurpose.MARKET_ORDER: {
      const order = await MarketOrder.findById(session.refId);
      if (!order || order.paidAt) return false;
      order.paidAt = new Date();
      order.paymentRef = session.bankTranId ?? session.tranId;
      await order.save();
      await notify(String(order.seller), {
        type: NotificationType.PAYMENT,
        title: "Order paid",
        body: `৳${order.totalBdt.toLocaleString("en-BD")} received for ${order.productSnapshot.name}.`,
        link: "/marketplace/orders",
      });
      return true;
    }
  }
}

/**
 * Moves a session to a new state — unless it is already PAID.
 *
 * The browser return and the IPN race each other, and each spends a network
 * round trip validating before it writes. Read-then-save let the loser of that
 * race overwrite the winner: an IPN marks the session PAID and settles it, then
 * a browser callback whose own validation timed out saves FAILED over the top.
 * The money is applied, the session says it failed. The filter makes PAID
 * final; everything else can still move (a FAILED session can become PAID when
 * the IPN confirms a payment the browser couldn't).
 *
 * Returns the updated session, or null when it was already PAID. Throws the
 * driver's duplicate-key error when the `val_id` already paid another session.
 */
async function transitionUnlessPaid(
  sessionId: unknown,
  set: Partial<
    Pick<PaymentSessionDoc, "status" | "valId" | "bankTranId" | "channel" | "paidAt" | "failReason">
  >
): Promise<HydratedDocument<PaymentSessionDoc> | null> {
  const updated = await PaymentSession.findOneAndUpdate(
    { _id: sessionId, status: { $ne: PaymentSessionStatus.PAID } },
    { $set: set },
    { returnDocument: "after" }
  );
  // Re-seal: the conditional update skipped the hook that signs the ledger
  // fields, and status and valId are among them.
  if (updated) await updated.save();
  return updated;
}

function isDuplicateKey(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: number }).code === 11000;
}

/**
 * Records a validated payment and settles it. Shared by the browser return
 * and the IPN so the two can't drift apart.
 *
 * Returns "duplicate" when the gateway's `val_id` already paid a different
 * session — the same payment presented twice.
 */
async function recordPaid(
  session: HydratedDocument<PaymentSessionDoc>,
  valId: string,
  result: { bankTranId?: string; cardType?: string }
): Promise<"settled" | "duplicate"> {
  try {
    await transitionUnlessPaid(session._id, {
      status: PaymentSessionStatus.PAID,
      valId,
      bankTranId: result.bankTranId,
      channel: result.cardType,
      paidAt: new Date(),
    });
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    log.error("payment_validation_reused", { tranId: session.tranId });
    return "duplicate";
  }

  // Settle from a fresh read, whichever path won the transition above: if the
  // other one marked it PAID and then died before settling, this still
  // finishes the job, and the `appliedAt` latch keeps it to once.
  const fresh = await PaymentSession.findById(session._id);
  if (fresh?.status === PaymentSessionStatus.PAID) await settle(fresh);
  return "settled";
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

/** GET /api/payments/config — can this server take gateway payments? */
export function getConfig(_req: Request, res: Response) {
  return res.json({
    data: {
      configured: isGatewayConfigured(),
      sandbox: env.SSLCZ_SANDBOX,
    } satisfies PaymentConfig,
  });
}

const checkoutSchema = z.object({
  purpose: z.enum(PaymentPurpose, { message: "Unknown payment purpose" }),
  refId: z.string().min(1, "Missing reference"),
});

/**
 * The one payment an unverified account may make.
 *
 * Checkout is a single funnel for every kind of payment on the platform, so
 * the verification gate can't live on the route — putting `requireVerified` in
 * front of it would block marketplace buying, which is precisely the thing
 * unverified land owners are meant to keep. It's decided per purpose instead.
 */
const PURPOSES_WITHOUT_VERIFICATION: PaymentPurpose[] = [PaymentPurpose.MARKET_ORDER];

/** POST /api/payments/checkout — open a gateway session and hand back its URL. */
export async function startCheckout(req: Request, res: Response) {
  // Validate the request before checking whether the server can take payments.
  // A caller asking to pay for something that isn't theirs, or isn't due,
  // should hear that regardless of how this server happens to be configured —
  // and it's what makes these guards testable without live store credentials.
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid input" } });
  }
  const { purpose, refId } = parsed.data;
  if (!isValidObjectId(refId)) {
    return res.status(400).json({ error: { message: "Invalid reference" } });
  }

  const payable = await describe(purpose, refId, req.auth!.sub);
  if (!payable) return res.status(404).json({ error: { message: "Nothing to pay for here" } });
  if (payable.blocked) return res.status(400).json({ error: { message: payable.blocked } });

  // Escrow, concept fees and milestone tranches all wait for the badge; a
  // marketplace order doesn't. See PURPOSES_WITHOUT_VERIFICATION above.
  if (!PURPOSES_WITHOUT_VERIFICATION.includes(purpose)) {
    const account = await User.findById(req.auth!.sub).select("verificationStatus");
    if (account && account.verificationStatus !== VerificationStatus.APPROVED) {
      return res.status(403).json({
        error: {
          code: "NOT_VERIFIED",
          status: account.verificationStatus,
          message: "Verify your account before making this payment.",
        },
      });
    }
  }

  // SSLCommerz refuses anything outside this band, so say so plainly rather
  // than letting the gateway reject it with its own wording.
  if (payable.amountBdt < SSLCOMMERZ_MIN_BDT) {
    return res.status(400).json({
      error: { message: `Online payment starts at ৳${SSLCOMMERZ_MIN_BDT}` },
    });
  }
  if (payable.amountBdt > SSLCOMMERZ_MAX_BDT) {
    return res.status(400).json({
      error: {
        message: `Online payment is capped at ৳${SSLCOMMERZ_MAX_BDT.toLocaleString("en-BD")} per transaction, pay this one by bank transfer and record it manually`,
      },
    });
  }

  if (!isGatewayConfigured()) {
    return res
      .status(503)
      .json({ error: { message: "Online payment isn't configured on this server yet" } });
  }

  const payer = await User.findById(req.auth!.sub).select("name email phone");
  if (!payer) return res.status(401).json({ error: { message: "Authentication required" } });

  // Unique per store, forever — a timestamp plus real randomness.
  const tranId = `BLD-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;

  const session = await PaymentSession.create({
    purpose,
    refId,
    payer: req.auth!.sub,
    amountBdt: payable.amountBdt,
    tranId,
    returnPath: payable.returnPath,
  });

  const base = `${env.API_BASE_URL}/api/payments`;
  try {
    const gatewayUrl = await createSession({
      tranId,
      amountBdt: payable.amountBdt,
      productName: payable.label,
      productCategory: payable.category,
      customer: { name: payer.name, email: payer.email, phone: payer.phone },
      successUrl: `${base}/callback/success`,
      failUrl: `${base}/callback/fail`,
      cancelUrl: `${base}/callback/cancel`,
      ipnUrl: `${base}/ipn`,
    });
    return res.json({
      data: { gatewayUrl, tranId, amountBdt: payable.amountBdt },
    });
  } catch (err) {
    session.status = PaymentSessionStatus.FAILED;
    session.failReason = err instanceof Error ? err.message : "Gateway error";
    await session.save();
    return res
      .status(502)
      .json({ error: { message: err instanceof Error ? err.message : "Gateway error" } });
  }
}

/** Sends the payer back into the web app with a flag the page can read. */
function backToApp(res: Response, path: string, outcome: string, detail?: string) {
  const query = new URLSearchParams({ payment: outcome });
  if (detail) query.set("reason", detail);
  return res.redirect(`${env.WEB_BASE_URL}${path}?${query.toString()}`);
}

/**
 * POST /api/payments/callback/success — where SSLCommerz returns the payer.
 *
 * Unauthenticated by necessity: it's a cross-site form POST from the gateway,
 * carrying no session cookie or token. That's precisely why nothing here is
 * trusted — the body is used only to find our session and to read the
 * `val_id`, and the credit is authorised by the validator call.
 */
export async function callbackSuccess(req: Request, res: Response) {
  const tranId = String(req.body?.tran_id ?? req.query?.tran_id ?? "");
  const valId = String(req.body?.val_id ?? req.query?.val_id ?? "");

  const session = await PaymentSession.findOne({ tranId });
  if (!session) {
    console.error(`[payments] success callback for unknown tran_id ${tranId}`);
    return backToApp(res, "/dashboard", "error", "We couldn't find that payment");
  }
  // Already settled (the IPN beat the browser here) — just show success.
  if (session.status === PaymentSessionStatus.PAID) {
    return backToApp(res, session.returnPath, "success");
  }
  if (!valId)
    return backToApp(res, session.returnPath, "error", "The gateway sent no validation id");

  const result = await validate(valId);

  // Guard the three things a forged or mismatched callback would get wrong.
  if (!result.ok) {
    // Conditional: if the IPN confirmed this payment while we were waiting on
    // the validator, PAID stands and the payer is told so.
    const failed = await transitionUnlessPaid(session._id, {
      status: PaymentSessionStatus.FAILED,
      failReason: result.reason ?? result.status ?? "Not validated",
    });
    if (!failed) return backToApp(res, session.returnPath, "success");
    return backToApp(
      res,
      session.returnPath,
      "failed",
      "The gateway couldn't confirm that payment"
    );
  }
  if (result.tranId && result.tranId !== session.tranId) {
    log.error("payment_tran_id_mismatch", { expected: session.tranId, got: result.tranId });
    return backToApp(res, session.returnPath, "error", "That payment doesn't match this order");
  }
  // Never settle for less than was owed.
  if (result.amountBdt !== undefined && result.amountBdt + 0.01 < session.amountBdt) {
    log.error("payment_amount_short", {
      tranId: session.tranId,
      paidBdt: result.amountBdt,
      owedBdt: session.amountBdt,
    });
    await transitionUnlessPaid(session._id, {
      status: PaymentSessionStatus.FAILED,
      failReason: `Paid ৳${result.amountBdt} of ৳${session.amountBdt}`,
    });
    return backToApp(res, session.returnPath, "failed", "The amount paid didn't match");
  }

  if ((await recordPaid(session, valId, result)) === "duplicate") {
    return backToApp(res, session.returnPath, "error", "That payment has already been used");
  }
  return backToApp(res, session.returnPath, "success");
}

/** POST /api/payments/callback/fail and /cancel — nothing moved; note and return. */
export async function callbackEnded(req: Request, res: Response) {
  const cancelled = req.path.endsWith("cancel");
  const tranId = String(req.body?.tran_id ?? req.query?.tran_id ?? "");
  const session = await PaymentSession.findOne({ tranId });
  if (!session) return backToApp(res, "/dashboard", cancelled ? "cancelled" : "failed");

  // Don't overwrite a payment that already succeeded. Only an INITIATED
  // session moves, and the update is conditional on that, so an IPN marking
  // it PAID in the same instant wins rather than being overwritten.
  if (session.status === PaymentSessionStatus.INITIATED) {
    const ended = await PaymentSession.findOneAndUpdate(
      { _id: session._id, status: PaymentSessionStatus.INITIATED },
      {
        $set: {
          status: cancelled ? PaymentSessionStatus.CANCELLED : PaymentSessionStatus.FAILED,
          failReason: cancelled
            ? "Cancelled by the payer"
            : String(req.body?.error ?? "Failed at the gateway").slice(0, 300),
        },
      },
      { returnDocument: "after" }
    );
    if (ended) await ended.save(); // re-seal, as in transitionUnlessPaid
  }
  return backToApp(res, session.returnPath, cancelled ? "cancelled" : "failed");
}

/**
 * POST /api/payments/ipn — SSLCommerz's server-to-server notification.
 *
 * The reliable half of the pair: it arrives even if the payer closes their
 * browser on the gateway's page. Same validation, same idempotent settlement,
 * and it answers in plain text because nobody is reading the response.
 */
export async function handleIpn(req: Request, res: Response) {
  const tranId = String(req.body?.tran_id ?? "");
  const valId = String(req.body?.val_id ?? "");
  if (!tranId || !valId) return res.status(400).send("missing tran_id or val_id");

  const session = await PaymentSession.findOne({ tranId });
  if (!session) return res.status(404).send("unknown transaction");
  if (session.status === PaymentSessionStatus.PAID) return res.send("already settled");

  const result = await validate(valId);
  if (!result.ok) {
    await transitionUnlessPaid(session._id, {
      status: PaymentSessionStatus.FAILED,
      failReason: result.reason ?? result.status ?? "Not validated",
    });
    return res.send("not valid");
  }
  if (result.amountBdt !== undefined && result.amountBdt + 0.01 < session.amountBdt) {
    await transitionUnlessPaid(session._id, {
      status: PaymentSessionStatus.FAILED,
      failReason: `Paid ৳${result.amountBdt} of ৳${session.amountBdt}`,
    });
    return res.send("amount mismatch");
  }

  if ((await recordPaid(session, valId, result)) === "duplicate") {
    return res.status(409).send("validation already used");
  }
  return res.send("ok");
}
