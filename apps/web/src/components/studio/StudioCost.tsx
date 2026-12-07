"use client";

import { useEffect, useRef, useState } from "react";
import { ESTIMATE_TIER_LABELS, EstimateTier, type LiveEstimate } from "@buildora/shared";
import { bdtFull } from "@/components/admin/format";
import { getLiveEstimate } from "@/lib/apiEstimator";
import { useSession } from "@/store/useSession";

/** Sent on `window` once the drawing has been copied into the floor plans. */
export const PLANS_SAVED_EVENT = "studio:plans-saved";

const NOTES: Record<EstimateTier, string> = {
  [EstimateTier.PLOT_ONLY]:
    "No drawn rooms are saved yet, so this assumes a typical building on the plot.",
  [EstimateTier.FLOOR_PLAN]:
    "It follows the floor area. Furniture and finishes are not priced one by one.",
  // A published BOQ or real bids set the price from here on.
  [EstimateTier.BOQ]: "Drawing changes no longer move this figure.",
  [EstimateTier.BID_BACKED]: "Drawing changes no longer move this figure.",
};

/** 12500000 → "1.25 crore", 8500000 → "85 lakh". */
function short(amount: number): string {
  if (amount >= 10_000_000) return `${(amount / 10_000_000).toFixed(2)} crore`;
  return `${Math.round(amount / 100_000)} lakh`;
}

/** How the estimate compares with the most the owner said they would spend. */
function budgetCheck(estimate: LiveEstimate): { tone: string; text: string } {
  const max = estimate.budgetMaxBdt;
  if (!max) return { tone: "", text: "The brief gives no budget to compare with." };
  if (estimate.totalBdt > max) {
    return { tone: "over", text: `Over budget by about ৳${short(estimate.totalBdt - max)}.` };
  }
  if (estimate.rangeHighBdt > max) {
    return { tone: "tight", text: "Within budget, but the top of the range goes over it." };
  }
  return { tone: "within", text: "Within budget." };
}

/**
 * The build cost in the studio's status bar. It reloads each time the drawing is
 * saved to the floor plans, a few seconds after the architect stops drawing.
 */
export function StudioCost({ projectId }: { projectId: string }) {
  const token = useSession((s) => s.token);
  const [estimate, setEstimate] = useState<LiveEstimate | null>(null);
  const [failed, setFailed] = useState(false);
  const [reloads, setReloads] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const reload = () => setReloads((n) => n + 1);
    window.addEventListener(PLANS_SAVED_EVENT, reload);
    return () => window.removeEventListener(PLANS_SAVED_EVENT, reload);
  }, []);

  useEffect(() => {
    if (!token) return;
    // Ignore a slow answer that arrives after a newer one was asked for.
    let outdated = false;
    getLiveEstimate(token, projectId)
      .then((found) => {
        if (outdated) return;
        setEstimate(found);
        setFailed(false);
      })
      .catch(() => {
        if (!outdated) setFailed(true);
      });
    return () => {
      outdated = true;
    };
  }, [token, projectId, reloads]);

  if (failed) {
    return (
      <button type="button" className="sb-btn cost" onClick={() => setReloads((n) => n + 1)}>
        Cost unavailable. Try again
      </button>
    );
  }
  if (!estimate) return null;

  const check = budgetCheck(estimate);
  const range = `৳${short(estimate.rangeLowBdt)} – ${short(estimate.rangeHighBdt)}`;

  return (
    <>
      <button
        type="button"
        className={`sb-btn cost ${check.tone}`}
        title={check.text}
        onClick={() => dialog.current?.showModal()}
      >
        Cost <b>{range}</b>
      </button>
      <dialog ref={dialog} className="cost-dialog" aria-label="Build cost estimate">
        <h3>Build cost estimate</h3>
        <p className="cost-range">{range}</p>
        <p className={check.tone}>{check.text}</p>
        <dl>
          <dt>Floor area, all floors</dt>
          <dd>{estimate.areaSqft.toLocaleString("en-IN")} ft²</dd>
          <dt>Per ft²</dt>
          <dd>{bdtFull(estimate.perSqftBdt)}</dd>
          <dt>Owner&apos;s budget</dt>
          <dd>
            {estimate.budgetMaxBdt
              ? `${bdtFull(estimate.budgetMinBdt ?? 0)} to ${bdtFull(estimate.budgetMaxBdt)}`
              : "Not given"}
          </dd>
          <dt>Worked out</dt>
          <dd>{ESTIMATE_TIER_LABELS[estimate.tier]}</dd>
        </dl>
        <p className="cost-note">{NOTES[estimate.tier]}</p>
        <form method="dialog">
          <button className="btn">Close</button>
        </form>
      </dialog>
    </>
  );
}
