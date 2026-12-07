import { PaymentPurpose } from "@buildora/shared";
import { PaymentClaim, type PaymentClaimSource } from "../models/PaymentClaim";
import { log } from "./logger";

/**
 * One payment per payable item, enforced by a unique index.
 *
 * Usage, from every handler that credits money:
 *
 *     const claim = await claimPayment(key, { source: "MANUAL", ... });
 *     if (!claim) return 409;           // already paid, or being paid right now
 *     try { ...apply the payment... }
 *     catch (err) { await claim.release(); throw err; }
 *
 * The status checks the handlers already make stay where they are — they give
 * the friendly "already paid" message in the ordinary case. This is the part
 * that holds when two requests pass those checks at the same moment.
 */

export type PayableKind =
  "CONCEPT_FEE" | "DESIGN_ESCROW" | "STRUCTURAL_ESCROW" | "MILESTONE" | "MARKET_ORDER";

export function payableKey(kind: PayableKind, id: unknown): string {
  return `${kind}:${String(id)}`;
}

/** The claim key for whatever a gateway session is paying for. */
export function payableKeyForPurpose(purpose: PaymentPurpose, refId: unknown): string {
  const kind: Record<PaymentPurpose, PayableKind> = {
    [PaymentPurpose.CONTRACT_CONCEPT_FEE]: "CONCEPT_FEE",
    [PaymentPurpose.CONTRACT_ESCROW]: "DESIGN_ESCROW",
    [PaymentPurpose.STRUCTURAL_ESCROW]: "STRUCTURAL_ESCROW",
    [PaymentPurpose.MILESTONE_ESCROW]: "MILESTONE",
    [PaymentPurpose.MARKET_ORDER]: "MARKET_ORDER",
  };
  return payableKey(kind[purpose], refId);
}

export interface Claim {
  /** Gives the item back, for when applying the payment failed partway. */
  release(): Promise<void>;
}

/**
 * Claims an item for payment. Resolves to null when it is already claimed —
 * paid before, or being paid by a concurrent request this very moment.
 */
export async function claimPayment(
  claimKey: string,
  meta: { source: PaymentClaimSource; reference?: string; claimedBy?: string }
): Promise<Claim | null> {
  try {
    const doc = await PaymentClaim.create({ claimKey, ...meta });
    return {
      async release() {
        await PaymentClaim.deleteOne({ _id: doc._id }).catch((err: unknown) =>
          log.error("payment_claim_release_failed", { claimKey, error: err })
        );
      },
    };
  } catch (err) {
    if (typeof err === "object" && err !== null && (err as { code?: number }).code === 11000) {
      log.warn("payment_duplicate_blocked", { claimKey, source: meta.source });
      return null;
    }
    throw err;
  }
}
