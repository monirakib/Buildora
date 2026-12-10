import type { Request, Response } from "express";
import { isValidObjectId } from "mongoose";
import { z } from "zod";
import {
  PaymentSessionStatus,
  SettlementState,
  type PaymentNeedingAttention,
} from "@buildora/shared";
import { PaymentSession } from "../models/PaymentSession";
import { retrySettlement, settle } from "./payments.controller";

/**
 * Payments the gateway confirmed but the platform did not apply.
 *
 * A customer who pays and sees nothing happen has lost money as far as they can
 * tell, so these are never left to a log line. Three kinds end up here:
 *
 *  - NEEDS_REFUND: it arrived but nothing was owed (for example paid twice);
 *  - FAILED: applying it threw an error;
 *  - PENDING for more than a couple of minutes: the server stopped partway.
 *
 * A supervisor can retry the failed ones or close one after fixing it by hand.
 */

/** How long a payment may sit in PENDING before it counts as stuck. */
const STUCK_AFTER_MS = 2 * 60_000;

/** The sessions that need a person, as a database filter. */
function attentionFilter() {
  const stuckBefore = new Date(Date.now() - STUCK_AFTER_MS);
  return {
    status: PaymentSessionStatus.PAID,
    $or: [
      { settlement: { $in: [SettlementState.NEEDS_REFUND, SettlementState.FAILED] } },
      { settlement: SettlementState.PENDING, paidAt: { $lt: stuckBefore } },
    ],
  };
}

/** Why a payment is on the list, in words a supervisor can act on. */
function reasonFor(settlement: SettlementState | undefined, note?: string): string {
  if (note) return note;
  if (settlement === SettlementState.PENDING) {
    return "The gateway confirmed this payment but it was never applied (the server may have stopped partway).";
  }
  return "Needs a supervisor.";
}

type PayerRef = { _id: unknown; name?: string; email?: string } | null;

/** GET /api/admin/payments/attention — payments waiting for a supervisor, oldest first. */
export async function listPaymentsNeedingAttention(_req: Request, res: Response) {
  const sessions = await PaymentSession.find(attentionFilter())
    .sort({ paidAt: 1 })
    .limit(200)
    .populate("payer", "name email");

  const items: PaymentNeedingAttention[] = sessions.map((doc) => {
    const payer = doc.payer as unknown as PayerRef;
    return {
      id: doc._id.toString(),
      tranId: doc.tranId,
      bankTranId: doc.bankTranId,
      purpose: doc.purpose,
      amountBdt: doc.amountBdt,
      settlement: doc.settlement ?? SettlementState.PENDING,
      reason: reasonFor(doc.settlement, doc.settlementNote),
      payer: {
        id: String(payer?._id ?? ""),
        name: payer?.name ?? "Unknown",
        email: payer?.email ?? "",
      },
      paidAt: doc.paidAt?.toISOString(),
    };
  });
  return res.json({ data: { items } });
}

/**
 * POST /api/admin/payments/:id/retry — try to apply the payment again.
 *
 * Safe to repeat: applying a payment first checks that the thing is still
 * waiting for this money, so a payment that has in fact been applied is reported
 * as needing a refund rather than credited a second time.
 */
export async function retryPayment(req: Request, res: Response) {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    return res.status(404).json({ error: { message: "Payment not found" } });
  }
  const session = await PaymentSession.findOne({ _id: id, ...attentionFilter() });
  if (!session) {
    return res.status(404).json({ error: { message: "That payment doesn't need attention" } });
  }
  // A session that was never claimed goes through the normal once-only latch;
  // one that was claimed and failed is re-run directly.
  if (session.appliedAt) await retrySettlement(session);
  else await settle(session);

  const fresh = await PaymentSession.findById(id);
  return res.json({ data: { settlement: fresh?.settlement ?? SettlementState.PENDING } });
}

const resolveSchema = z.object({
  note: z.string().trim().min(3, "Say what you did, for example the refund reference").max(400),
});

/** POST /api/admin/payments/:id/resolve — close one after dealing with it by hand. */
export async function resolvePayment(req: Request, res: Response) {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    return res.status(404).json({ error: { message: "Payment not found" } });
  }
  const parsed = resolveSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid input" } });
  }
  const result = await PaymentSession.updateOne(
    { _id: id, ...attentionFilter() },
    {
      $set: {
        settlement: SettlementState.RESOLVED,
        settlementNote: parsed.data.note,
        resolvedBy: req.auth!.sub,
        resolvedAt: new Date(),
      },
    }
  );
  if (result.matchedCount === 0) {
    return res.status(404).json({ error: { message: "That payment doesn't need attention" } });
  }
  return res.json({ data: { settlement: SettlementState.RESOLVED } });
}
