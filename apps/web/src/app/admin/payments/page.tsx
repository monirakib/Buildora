"use client";

import { useCallback, useEffect, useState } from "react";
import { SettlementState, type PaymentNeedingAttention } from "@buildora/shared";
import { listPaymentsNeedingAttention, resolvePayment, retryPayment } from "@/lib/apiAdmin";
import { useSession } from "@/store/useSession";
import { AdminShell } from "@/components/admin/AdminShell";
import { bdtFull, statusLabel, timeAgo } from "@/components/admin/format";

/** Short label and colour for how far a payment got. */
const STATE_STYLES: Record<string, { label: string; className: string }> = {
  [SettlementState.NEEDS_REFUND]: {
    label: "Needs refund",
    className: "bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
  },
  [SettlementState.FAILED]: {
    label: "Failed to apply",
    className: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  },
  [SettlementState.PENDING]: {
    label: "Stuck",
    className: "bg-stone-100 text-stone-600 dark:bg-white/10 dark:text-stone-300",
  },
};

/**
 * Payments that reached us from the gateway but did not become an escrow
 * deposit or a paid order. Each one is a customer who paid and sees nothing, so
 * the list is meant to be empty; anything on it needs a decision.
 */
export default function AdminPaymentsPage() {
  const token = useSession((s) => s.token);
  const [items, setItems] = useState<PaymentNeedingAttention[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // The row whose "mark resolved" note box is open, and what has been typed.
  const [closingId, setClosingId] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      setItems(await listPaymentsNeedingAttention(token));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  async function retry(item: PaymentNeedingAttention) {
    if (!token) return;
    setBusyId(item.id);
    setMessage(null);
    setError(null);
    try {
      const state = await retryPayment(token, item.id);
      setMessage(
        state === SettlementState.APPLIED
          ? `${item.tranId} was applied.`
          : `${item.tranId} is now marked "${statusLabel(state)}".`
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function close(item: PaymentNeedingAttention) {
    if (!token) return;
    setBusyId(item.id);
    setMessage(null);
    setError(null);
    try {
      await resolvePayment(token, item.id, note);
      setMessage(`${item.tranId} was closed.`);
      setClosingId(null);
      setNote("");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AdminShell
      title="Payments to review"
      subtitle="Money the gateway confirmed that was not applied to its escrow or order."
    >
      {error && (
        <div className="mb-5 rounded-2xl border border-red-300/60 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          {error}
        </div>
      )}
      {message && (
        <div className="mb-5 rounded-2xl border border-emerald-300/60 bg-emerald-50 p-4 text-sm text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          {message}
        </div>
      )}

      {loading && items.length === 0 && (
        <div className="h-24 animate-pulse rounded-2xl bg-stone-100 dark:bg-white/5" />
      )}

      {!loading && items.length === 0 && (
        <div className="rounded-2xl border border-stone-200/80 bg-white/70 p-10 text-center text-stone-500 backdrop-blur-xl dark:border-white/10 dark:bg-white/6 dark:text-stone-400">
          Nothing to review. Every confirmed payment has been applied.
        </div>
      )}

      <ul className="space-y-4">
        {items.map((item) => {
          const style = STATE_STYLES[item.settlement] ?? STATE_STYLES[SettlementState.PENDING]!;
          const canRetry = item.settlement !== SettlementState.NEEDS_REFUND;
          return (
            <li
              key={item.id}
              className="rounded-2xl border border-stone-200/80 bg-white/70 p-5 backdrop-blur-xl dark:border-white/10 dark:bg-white/6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-lg font-extrabold">{bdtFull(item.amountBdt)}</p>
                  <p className="text-sm text-stone-500 dark:text-stone-400">
                    {statusLabel(item.purpose)} · paid by {item.payer.name}
                    {item.payer.email ? ` (${item.payer.email})` : ""}
                    {item.paidAt ? ` · ${timeAgo(item.paidAt)}` : ""}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-[0.7rem] font-bold whitespace-nowrap ${style.className}`}
                >
                  {style.label}
                </span>
              </div>

              <p className="mt-3 text-sm text-stone-700 dark:text-stone-200">{item.reason}</p>
              <p className="mt-2 text-xs break-all text-stone-400 dark:text-stone-500">
                Reference {item.tranId}
                {item.bankTranId ? ` · gateway ${item.bankTranId}` : ""}
              </p>

              {closingId === item.id ? (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="What did you do? For example the refund reference"
                    maxLength={400}
                    className="min-w-60 flex-1 rounded-xl border border-stone-300/80 bg-white/70 px-3.5 py-2 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-400/30 dark:border-white/15 dark:bg-white/5"
                  />
                  <button
                    type="button"
                    onClick={() => close(item)}
                    disabled={busyId === item.id || note.trim().length < 3}
                    className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-bold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-amber-400 dark:text-stone-950"
                  >
                    Close it
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setClosingId(null);
                      setNote("");
                    }}
                    className="rounded-xl border border-stone-200 px-4 py-2 text-sm font-bold dark:border-white/10"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2">
                  {canRetry && (
                    <button
                      type="button"
                      onClick={() => retry(item)}
                      disabled={busyId === item.id}
                      className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-stone-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {busyId === item.id ? "Working…" : "Try again"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setClosingId(item.id)}
                    className="rounded-xl border border-stone-200 px-4 py-2 text-sm font-bold transition hover:bg-stone-50 dark:border-white/10 dark:hover:bg-white/5"
                  >
                    I dealt with it
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </AdminShell>
  );
}
