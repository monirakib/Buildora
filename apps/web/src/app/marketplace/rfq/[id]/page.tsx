"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2, Lock } from "lucide-react";
import { QuoteStatus, RfqStatus, type Product, type Rfq, type RfqQuote } from "@buildora/shared";
import { useSession } from "@/store/useSession";
import { Navbar } from "@/components/landing/Navbar";
import { PageHeader } from "@/components/ui/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { ListSkeleton } from "@/components/ui/Skeleton";
import { surfaceClass } from "@/components/ui/surface";
import { VerifiedBadge } from "@/components/app/VerifiedBadge";
import { categoryLabels, formatBdt } from "@/components/market/market";
import { RfqStatusChip, deadlineLabel } from "@/components/market/rfq";
import { listMyProducts } from "@/lib/apiMarket";
import { acceptQuote, cancelRfq, closeRfq, getRfq, submitQuote, withdrawQuote } from "@/lib/apiRfq";

const cardClass = `${surfaceClass} p-5 sm:p-6`;
const inputClass =
  "block w-full rounded-lg border border-stone-300/80 bg-white/70 px-2.5 py-1.5 text-sm text-stone-900 outline-none focus:border-amber-500 dark:border-white/15 dark:bg-white/5 dark:text-slate-100";

/** One request for quotes: the buyer compares and accepts; a supplier quotes. */
export default function RfqPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const user = useSession((s) => s.user);
  const token = useSession((s) => s.token);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [rfq, setRfq] = useState<Rfq | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!mounted) return;
    if (!user) {
      router.replace("/auth");
      return;
    }
    if (!token) return;
    getRfq(token, params.id)
      .then(setRfq)
      .catch((err) => setError(err instanceof Error ? err.message : "Couldn't load the request"));
  }, [mounted, user, token, params.id, router]);

  async function run(fn: () => Promise<Rfq>) {
    setBusy(true);
    setError(null);
    try {
      setRfq(await fn());
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work");
    } finally {
      setBusy(false);
    }
  }

  async function accept(quote: RfqQuote) {
    if (!token || !rfq) return;
    const who = quote.supplier.company || quote.supplier.name;
    if (
      !window.confirm(
        `Accept ${who}'s quote of ${formatBdt(quote.totalBdt)}? Its lines become orders.`
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await acceptQuote(token, rfq.id, quote.id);
      setRfq(result.rfq);
      setNotice(
        `${result.orders.length} order${result.orders.length === 1 ? "" : "s"} placed.` +
          (result.notOrdered.length ? ` Not ordered: ${result.notOrdered.join("; ")}.` : "")
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't accept the quote");
    } finally {
      setBusy(false);
    }
  }

  if (!rfq) {
    return (
      <div className="flex min-h-screen flex-col">
        <Navbar />
        <main className="mx-auto w-full max-w-5xl flex-1 px-5 pt-28 pb-16 sm:px-8">
          {error ? <Alert>{error}</Alert> : <ListSkeleton rows={4} />}
        </main>
      </div>
    );
  }

  const isBuyer = rfq.buyer.id === user?.id;
  const open = rfq.status === RfqStatus.OPEN;
  const itemName = (id: string) => rfq.items.find((i) => i.id === id)?.description ?? "Item";

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1 px-5 pt-28 pb-16 sm:px-8">
        <div className="mx-auto w-full max-w-5xl">
          <PageHeader
            back={{ href: "/marketplace/rfq", label: "Requests for quotes" }}
            eyebrow={`For ${rfq.project.title}${rfq.project.areaName ? `, ${rfq.project.areaName}` : ""}`}
            title={rfq.title}
            description={`${isBuyer ? "Sent" : `From ${rfq.buyer.name}, sent`} to ${rfq.invitedCount} supplier${rfq.invitedCount === 1 ? "" : "s"} within ${rfq.radiusKm} km · ${deadlineLabel(rfq.deadlineAt)}`}
            actions={<RfqStatusChip rfq={rfq} />}
          />
          {error && <Alert className="mt-6">{error}</Alert>}
          {notice && (
            <p className="mt-6 alert alert-success">
              {notice}{" "}
              <Link href="/marketplace/orders" className="font-bold underline">
                See your orders
              </Link>
            </p>
          )}

          {/* What is wanted ------------------------------------------------- */}
          <section className={`mt-6 ${cardClass}`}>
            <h2 className="font-bold">Materials</h2>
            <ul className="mt-2 divide-y divide-black/5 text-sm dark:divide-white/10">
              {rfq.items.map((i) => (
                <li key={i.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>
                    <b>{i.description}</b>{" "}
                    <span className="text-stone-500 dark:text-slate-400">
                      ({categoryLabels[i.category]})
                    </span>
                  </span>
                  <span>
                    {i.quantity.toLocaleString()} {i.unit}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-stone-500 dark:text-slate-400">
              Deliver to {rfq.deliveryAddress}
              {rfq.note ? ` · ${rfq.note}` : ""}
            </p>
          </section>

          {/* The buyer's side ------------------------------------------------ */}
          {isBuyer && rfq.sealed && (
            <section className={`mt-6 ${cardClass}`}>
              <p className="flex items-center gap-2 font-bold">
                <Lock className="h-4 w-4" /> {rfq.quoteCount} sealed quote
                {rfq.quoteCount === 1 ? "" : "s"} in
              </p>
              <p className="mt-1 text-sm text-stone-600 dark:text-slate-400">
                Quotes open when the request closes ({deadlineLabel(rfq.deadlineAt)}). Closing early
                stops any more coming in.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || rfq.quoteCount === 0}
                  onClick={() => token && run(() => closeRfq(token, rfq.id))}
                  className="btn-primary px-4 py-2 text-sm"
                >
                  Close now and open quotes
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    token &&
                    window.confirm("Cancel this request? Suppliers can no longer quote.") &&
                    run(() => cancelRfq(token, rfq.id))
                  }
                  className="btn-ghost px-4 py-2 text-sm"
                >
                  Cancel request
                </button>
              </div>
            </section>
          )}
          {isBuyer && !rfq.sealed && (
            <section className="mt-6 space-y-3">
              <h2 className="text-lg font-bold">
                {rfq.quotes.length === 0 ? "No quotes came in" : `${rfq.quotes.length} quotes`}
              </h2>
              {rfq.quotes.map((q, index) => (
                <QuoteCard
                  key={q.id}
                  quote={q}
                  itemCount={rfq.items.length}
                  itemName={itemName}
                  best={index === 0}
                  action={
                    open ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => accept(q)}
                        className="btn-primary px-4 py-2 text-sm"
                      >
                        Accept and order
                      </button>
                    ) : null
                  }
                />
              ))}
            </section>
          )}

          {/* The supplier's side --------------------------------------------- */}
          {!isBuyer && token && (
            <SupplierQuote
              token={token}
              rfq={rfq}
              busy={busy}
              itemName={itemName}
              onSubmit={(input) => run(() => submitQuote(token, rfq.id, input))}
              onWithdraw={() => run(() => withdrawQuote(token, rfq.id))}
            />
          )}
        </div>
      </main>
    </div>
  );
}

function QuoteCard({
  quote: q,
  itemCount,
  itemName,
  best,
  action,
}: {
  quote: RfqQuote;
  itemCount: number;
  itemName: (id: string) => string;
  best?: boolean;
  action?: React.ReactNode;
}) {
  return (
    <div
      className={`${cardClass} ${q.status === QuoteStatus.ACCEPTED ? "border-emerald-500/60" : ""}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 font-bold">
            {q.supplier.company || q.supplier.name}
            <VerifiedBadge status={q.supplier.verificationStatus} />
            {q.status === QuoteStatus.ACCEPTED && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" /> Accepted
              </span>
            )}
          </p>
          <p className="text-xs text-stone-500 dark:text-slate-400">
            Covers {q.itemsCovered} of {itemCount} materials · delivery in {q.deliveryDays} day
            {q.deliveryDays === 1 ? "" : "s"}
            {best && q.status === QuoteStatus.SUBMITTED ? " · best cover and price" : ""}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-xl font-extrabold text-amber-700 dark:text-amber-400">
            {formatBdt(q.totalBdt)}
          </p>
          {action}
        </div>
      </div>
      <ul className="mt-3 space-y-1 text-sm">
        {q.lines.map((l) => (
          <li key={l.itemId} className="flex flex-wrap justify-between gap-2">
            <span>
              {itemName(l.itemId)}:{" "}
              <span className="text-stone-500 dark:text-slate-400">{l.product.name}</span>
            </span>
            <span>
              {l.quantity.toLocaleString()} {l.product.unit} × {formatBdt(l.unitPriceBdt)} ={" "}
              <b>{formatBdt(l.amountBdt)}</b>
            </span>
          </li>
        ))}
      </ul>
      {q.note && <p className="mt-2 text-xs text-stone-600 dark:text-slate-400">{q.note}</p>}
    </div>
  );
}

type LineDraft = { include: boolean; productId: string; quantity: number; unitPriceBdt: number };

/** A supplier's sealed quote: one of their own listings, quantity and price per item. */
function SupplierQuote({
  token,
  rfq,
  busy,
  itemName,
  onSubmit,
  onWithdraw,
}: {
  token: string;
  rfq: Rfq;
  busy: boolean;
  itemName: (id: string) => string;
  onSubmit: (input: Parameters<typeof submitQuote>[2]) => void;
  onWithdraw: () => void;
}) {
  const [listings, setListings] = useState<Product[]>([]);
  const [lines, setLines] = useState<Record<string, LineDraft>>({});
  const [deliveryDays, setDeliveryDays] = useState(rfq.myQuote?.deliveryDays ?? 2);
  const [note, setNote] = useState(rfq.myQuote?.note ?? "");

  // All of the supplier's listings, a few pages at most, to pick from per item.
  useEffect(() => {
    (async () => {
      const all: Product[] = [];
      for (let page = 1; page <= 5; page += 1) {
        const { products, hasMore } = await listMyProducts(token, page);
        all.push(...products.filter((p) => p.isActive));
        if (!hasMore) break;
      }
      setListings(all);
      // Start from the quote already sent, or from each item's first matching listing.
      const start: Record<string, LineDraft> = {};
      for (const item of rfq.items) {
        const sent = rfq.myQuote?.lines.find((l) => l.itemId === item.id);
        const first = all.find((p) => p.category === item.category);
        start[item.id] = sent
          ? {
              include: true,
              productId: sent.product.id,
              quantity: sent.quantity,
              unitPriceBdt: sent.unitPriceBdt,
            }
          : {
              include: Boolean(first),
              productId: first?.id ?? "",
              quantity: Math.ceil(item.quantity),
              unitPriceBdt: first?.priceBdt ?? 0,
            };
      }
      setLines(start);
    })().catch(() => setListings([]));
  }, [token, rfq.id, rfq.items, rfq.myQuote]);

  if (!rfq.sealed) {
    return rfq.myQuote ? (
      <section className="mt-6">
        <h2 className="mb-3 text-lg font-bold">Your quote</h2>
        <QuoteCard quote={rfq.myQuote} itemCount={rfq.items.length} itemName={itemName} />
        {rfq.myQuote.status === QuoteStatus.NOT_CHOSEN && (
          <p className="mt-2 text-sm text-stone-600 dark:text-slate-400">
            The buyer accepted another quote this time.
          </p>
        )}
      </section>
    ) : (
      <p className={`mt-6 ${cardClass} text-sm`}>This request has closed.</p>
    );
  }

  const set = (itemId: string, patch: Partial<LineDraft>) =>
    setLines((all) => ({ ...all, [itemId]: { ...all[itemId]!, ...patch } }));
  const chosen = Object.entries(lines).filter(([, l]) => l.include && l.productId);
  const total = chosen.reduce((sum, [, l]) => sum + l.quantity * l.unitPriceBdt, 0);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({
          lines: chosen.map(([itemId, l]) => ({
            itemId,
            productId: l.productId,
            quantity: l.quantity,
            unitPriceBdt: l.unitPriceBdt,
          })),
          deliveryDays,
          note: note.trim() || undefined,
        });
      }}
      className={`mt-6 space-y-3 ${cardClass}`}
    >
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Lock className="h-4 w-4" /> {rfq.myQuote ? "Your sealed quote" : "Send a sealed quote"}
      </h2>
      <p className="text-xs text-stone-500 dark:text-slate-400">
        Price each item delivered to the site. Quote only what you can supply; nobody sees your
        prices until the request closes. If you win, each line becomes an order on that listing.
      </p>
      {rfq.items.map((item) => {
        const own = listings.filter((p) => p.category === item.category);
        const line = lines[item.id];
        if (!line) return null;
        return (
          <div
            key={item.id}
            className="rounded-xl border border-stone-200/80 p-3 dark:border-white/10"
          >
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={line.include}
                disabled={own.length === 0}
                onChange={(e) => set(item.id, { include: e.target.checked })}
              />
              {item.description} · {item.quantity.toLocaleString()} {item.unit}
            </label>
            {own.length === 0 ? (
              <p className="mt-1 text-xs text-stone-500 dark:text-slate-400">
                You have no {categoryLabels[item.category].toLowerCase()} listing to quote from.
              </p>
            ) : (
              line.include && (
                <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_7rem_8rem]">
                  <select
                    value={line.productId}
                    onChange={(e) => {
                      const p = own.find((x) => x.id === e.target.value);
                      set(item.id, {
                        productId: e.target.value,
                        unitPriceBdt: p?.priceBdt ?? line.unitPriceBdt,
                      });
                    }}
                    className={inputClass}
                    aria-label="Your listing"
                  >
                    {own.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatBdt(p.priceBdt)} / {p.unit})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={line.quantity}
                    onChange={(e) => set(item.id, { quantity: Number(e.target.value) })}
                    className={inputClass}
                    aria-label="Quantity in your listing's unit"
                  />
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    value={line.unitPriceBdt}
                    onChange={(e) => set(item.id, { unitPriceBdt: Number(e.target.value) })}
                    className={inputClass}
                    aria-label="Delivered price per unit"
                  />
                </div>
              )
            )}
          </div>
        );
      })}
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <label className="text-xs font-semibold">
          Delivery in (days)
          <input
            type="number"
            min={0}
            max={60}
            value={deliveryDays}
            onChange={(e) => setDeliveryDays(Number(e.target.value))}
            className={`${inputClass} mt-1`}
          />
        </label>
        <label className="text-xs font-semibold">
          Note (optional)
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={`${inputClass} mt-1`}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy || chosen.length === 0}
          className="btn-primary px-5 py-2 text-sm"
        >
          {rfq.myQuote ? "Update quote" : "Send quote"} · {formatBdt(Math.round(total))}
        </button>
        {rfq.myQuote && (
          <button
            type="button"
            disabled={busy}
            onClick={onWithdraw}
            className="btn-ghost px-4 py-2 text-sm"
          >
            Withdraw
          </button>
        )}
      </div>
    </form>
  );
}
