import { RfqStatus, type Rfq } from "@buildora/shared";

/** "closes in 2 days", "closed 3 hours ago" — the deadline as a person reads it. */
export function deadlineLabel(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  const hours = Math.round(Math.abs(ms) / 3_600_000);
  const span =
    hours < 48 ? `${hours} hour${hours === 1 ? "" : "s"}` : `${Math.round(hours / 24)} days`;
  return ms > 0 ? `closes in ${span}` : `closed ${span} ago`;
}

/** Where a request stands, as a small coloured chip. */
export function RfqStatusChip({ rfq }: { rfq: Rfq }) {
  const [label, tone] =
    rfq.status === RfqStatus.AWARDED
      ? ["Ordered", "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"]
      : rfq.status === RfqStatus.CANCELLED
        ? ["Cancelled", "bg-stone-500/15 text-stone-600 dark:text-slate-400"]
        : rfq.sealed
          ? ["Taking quotes", "bg-sky-500/15 text-sky-700 dark:text-sky-300"]
          : ["Quotes open", "bg-amber-500/15 text-amber-800 dark:text-amber-300"];
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${tone}`}>{label}</span>;
}
