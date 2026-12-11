"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, Info, TrendingDown, TrendingUp, Truck, X } from "lucide-react";
import {
  DEFAULT_TRUCK_RATE_PER_KM_BDT,
  PRICE_WATCH_THRESHOLDS,
  ProductCategory,
  UserRole,
  priceChangePct,
  type DeliveredCompare,
  type PriceWatch,
  type Project,
  type WatchablePrice,
} from "@buildora/shared";
import { useSession } from "@/store/useSession";
import { Navbar } from "@/components/landing/Navbar";
import { PageHeader } from "@/components/ui/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { ListSkeleton } from "@/components/ui/Skeleton";
import { surfaceClass } from "@/components/ui/surface";
import { VerifiedBadge } from "@/components/app/VerifiedBadge";
import { AddToCartButton } from "@/components/market/AddToCartButton";
import { categoryLabels, formatBdt } from "@/components/market/market";
import { listMyProjects } from "@/lib/apiProjects";
import {
  compareDelivered,
  createPriceWatch,
  deletePriceWatch,
  listPriceWatches,
  listWatchablePrices,
  updatePriceWatch,
} from "@/lib/apiPriceWatch";

const cardClass = `${surfaceClass} p-5 sm:p-6`;
const inputClass =
  "block w-full rounded-xl border border-stone-300/80 bg-white/70 px-3 py-2 text-sm text-stone-900 transition outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-400/30 dark:border-white/15 dark:bg-white/5 dark:text-slate-100";

const itemId = (i: { category: string; itemLabel: string }) => `${i.category}::${i.itemLabel}`;

/** "+8%" in red for a rise, "−3%" in green for a fall: a rise costs the buyer. */
function Change({ pct }: { pct: number }) {
  if (pct === 0) return <span className="text-stone-500 dark:text-slate-400">no change</span>;
  const up = pct > 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span
      className={`inline-flex items-center gap-1 font-semibold ${up ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"}`}
    >
      <Icon className="h-3.5 w-3.5" />
      {up ? "+" : "−"}
      {Math.abs(pct)}%
    </span>
  );
}

/**
 * Price watch: follow items on the platform's price sheet and get a
 * notification when one moves by more than a chosen share. Below it, the
 * delivered-price compare ranks every listing of a material by what it would
 * cost at the plot, truck hire included.
 */
export default function PriceWatchPage() {
  const router = useRouter();
  const user = useSession((s) => s.user);
  const token = useSession((s) => s.token);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [items, setItems] = useState<WatchablePrice[]>([]);
  const [watches, setWatches] = useState<PriceWatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [threshold, setThreshold] = useState<number>(5);

  useEffect(() => {
    if (!mounted) return;
    if (!user) {
      router.replace("/auth");
      return;
    }
    if (!token) return;
    Promise.all([listWatchablePrices(token), listPriceWatches(token)])
      .then(([sheet, mine]) => {
        setItems(sheet);
        setWatches(mine);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Couldn't load prices"))
      .finally(() => setLoading(false));
  }, [mounted, user, token, router]);

  const watched = new Set(watches.map(itemId));
  const shown = items.filter((i) =>
    `${i.itemLabel} ${categoryLabels[i.category]}`.toLowerCase().includes(filter.toLowerCase())
  );

  async function watch(item: WatchablePrice) {
    if (!token) return;
    setError(null);
    try {
      const created = await createPriceWatch(token, {
        category: item.category,
        itemLabel: item.itemLabel,
        thresholdPct: threshold,
      });
      setWatches((list) => [...list, created]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't start watching");
    }
  }

  async function changeThreshold(w: PriceWatch, pct: number) {
    if (!token) return;
    try {
      const updated = await updatePriceWatch(token, w.id, pct);
      setWatches((list) => list.map((x) => (x.id === w.id ? updated : x)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't change the watch");
    }
  }

  async function unwatch(w: PriceWatch) {
    if (!token) return;
    try {
      await deletePriceWatch(token, w.id);
      setWatches((list) => list.filter((x) => x.id !== w.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't stop watching");
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1 px-5 pt-28 pb-16 sm:px-8">
        <div className="mx-auto w-full max-w-5xl">
          <PageHeader
            back={{ href: "/marketplace", label: "Marketplace" }}
            eyebrow="Marketplace"
            title="Price watch"
            description="Get told when cement, rod or bricks move, and see which supplier is cheapest once delivery to your plot is added."
          />
          {error && <Alert className="mt-6">{error}</Alert>}

          {/* Your watches -------------------------------------------------- */}
          <section className={`mt-6 ${cardClass}`}>
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <BellRing className="h-5 w-5 text-amber-600" /> Your watches
            </h2>
            {loading ? (
              <ListSkeleton rows={2} />
            ) : watches.length === 0 ? (
              <p className="mt-2 text-sm text-stone-600 dark:text-slate-400">
                Watch an item below and you&apos;ll get a notification (and a push, if it&apos;s on)
                when its price moves by more than the share you pick.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-black/5 dark:divide-white/10">
                {watches.map((w) => (
                  <li key={w.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                    <div className="min-w-48 flex-1">
                      <p className="font-semibold">{w.itemLabel}</p>
                      <p className="text-xs text-stone-500 dark:text-slate-400">
                        {formatBdt(w.baselineBdt)} per {w.unit} on{" "}
                        {new Date(w.baselineAt).toLocaleDateString()} · now{" "}
                        {w.currentBdt === undefined ? (
                          "no longer on the sheet"
                        ) : (
                          <>
                            {formatBdt(w.currentBdt)} <Change pct={w.changePct ?? 0} />
                          </>
                        )}
                      </p>
                    </div>
                    <label className="flex items-center gap-2 text-xs">
                      Tell me at
                      <select
                        value={w.thresholdPct}
                        onChange={(e) => changeThreshold(w, Number(e.target.value))}
                        className="rounded-lg border border-stone-300/80 bg-white/70 px-2 py-1 dark:border-white/15 dark:bg-white/5"
                      >
                        {[...new Set([...PRICE_WATCH_THRESHOLDS, w.thresholdPct])].map((p) => (
                          <option key={p} value={p}>
                            ±{p}%
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      onClick={() => unwatch(w)}
                      aria-label={`Stop watching ${w.itemLabel}`}
                      className="rounded-lg p-1.5 text-stone-500 hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* The sheet ----------------------------------------------------- */}
          <section className={`mt-6 ${cardClass}`}>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">Material prices</h2>
                <p className="text-xs text-stone-500 dark:text-slate-400">
                  The platform&apos;s price sheet, updated weekly from suppliers&apos; listings and
                  published rates.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Find an item"
                  className={`${inputClass} w-44`}
                />
                <label className="flex items-center gap-2 text-xs">
                  New watches at
                  <select
                    value={threshold}
                    onChange={(e) => setThreshold(Number(e.target.value))}
                    className="rounded-lg border border-stone-300/80 bg-white/70 px-2 py-1 dark:border-white/15 dark:bg-white/5"
                  >
                    {PRICE_WATCH_THRESHOLDS.map((p) => (
                      <option key={p} value={p}>
                        ±{p}%
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
            {loading ? (
              <ListSkeleton rows={4} />
            ) : shown.length === 0 ? (
              <p className="mt-3 text-sm text-stone-600 dark:text-slate-400">
                {items.length === 0 ? "The price sheet is empty for now." : "Nothing matches."}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-black/5 dark:divide-white/10">
                {shown.map((i) => (
                  <li
                    key={itemId(i)}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5"
                  >
                    <div className="min-w-48 flex-1">
                      <p className="text-sm font-semibold">{i.itemLabel}</p>
                      <p className="text-xs text-stone-500 dark:text-slate-400">
                        {categoryLabels[i.category]} · since{" "}
                        {new Date(i.effectiveFrom).toLocaleDateString()}
                      </p>
                    </div>
                    <p className="text-sm">
                      <b>{formatBdt(i.priceBdt)}</b>
                      <span className="text-stone-500 dark:text-slate-400"> / {i.unit}</span>
                      {i.previousPriceBdt !== undefined && (
                        <span className="ml-2 text-xs">
                          <Change pct={priceChangePct(i.previousPriceBdt, i.priceBdt)} />
                        </span>
                      )}
                    </p>
                    <button
                      type="button"
                      disabled={watched.has(itemId(i))}
                      onClick={() => watch(i)}
                      className="rounded-lg border border-amber-500/40 px-3 py-1 text-xs font-bold text-amber-800 transition hover:bg-amber-400/15 disabled:border-transparent disabled:text-stone-400 dark:text-amber-300"
                    >
                      {watched.has(itemId(i)) ? "Watching" : "Watch"}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {token && (
            <DeliveredCompareSection token={token} isOwner={user?.role === UserRole.LAND_OWNER} />
          )}
        </div>
      </main>
    </div>
  );
}

/** The delivered-price ranking, for anyone with a pinned project to deliver to. */
function DeliveredCompareSection({ token, isOwner }: { token: string; isOwner: boolean }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [form, setForm] = useState({
    category: ProductCategory.CEMENT,
    projectId: "",
    quantity: 100,
    ratePerKm: DEFAULT_TRUCK_RATE_PER_KM_BDT,
  });
  const [result, setResult] = useState<DeliveredCompare | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listMyProjects(token, 1, 100)
      .then(({ projects: all }) => {
        const pinned = all.filter((p) => p.location?.lat && p.location?.lng);
        setProjects(pinned);
        if (pinned[0]) setForm((f) => ({ ...f, projectId: pinned[0]!.id }));
      })
      .catch(() => setProjects([]));
  }, [token]);

  // When the listings come in more than one unit, each unit gets its own heading.
  const units = useMemo(
    () => new Set(result?.offers.map((o) => o.product.unit.trim().toLowerCase())).size,
    [result]
  );

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setResult(await compareDelivered(token, form));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't compare just now");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`mt-6 ${cardClass}`}>
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Truck className="h-5 w-5 text-amber-600" /> Cheapest delivered to your plot
      </h2>
      <p className="text-xs text-stone-500 dark:text-slate-400">
        The lowest price per bag isn&apos;t always the cheapest on site. This adds truck hire from
        each supplier&apos;s warehouse at your own rate per km.
      </p>

      {projects.length === 0 ? (
        <p className="mt-3 text-sm text-stone-600 dark:text-slate-400">
          Add a map pin to one of your projects to compare delivered prices.
        </p>
      ) : (
        <form onSubmit={run} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs font-semibold">
            Material
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as ProductCategory })}
              className={`${inputClass} mt-1`}
            >
              {Object.values(ProductCategory).map((c) => (
                <option key={c} value={c}>
                  {categoryLabels[c]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Deliver to
            <select
              value={form.projectId}
              onChange={(e) => setForm({ ...form, projectId: e.target.value })}
              className={`${inputClass} mt-1`}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}, {p.areaName}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Quantity
            <input
              type="number"
              min={1}
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
              className={`${inputClass} mt-1`}
            />
          </label>
          <label className="text-xs font-semibold">
            Truck hire, ৳ per km
            <input
              type="number"
              min={0}
              value={form.ratePerKm}
              onChange={(e) => setForm({ ...form, ratePerKm: Number(e.target.value) })}
              className={`${inputClass} mt-1`}
            />
          </label>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={busy || form.quantity <= 0}
              className="w-full rounded-xl btn-primary px-4 py-2 text-sm"
            >
              {busy ? "Comparing…" : "Compare"}
            </button>
          </div>
        </form>
      )}
      {error && <Alert className="mt-3">{error}</Alert>}

      {result && result.offers.length === 0 && (
        <p className="mt-4 text-sm text-stone-600 dark:text-slate-400">
          No one has {categoryLabels[result.category].toLowerCase()} in stock right now.
        </p>
      )}
      {result && result.offers.length > 0 && (
        <ol className="mt-4 space-y-2">
          {result.offers.map((o, i) => {
            const unit = o.product.unit.trim().toLowerCase();
            const newUnit =
              units > 1 &&
              (i === 0 || result.offers[i - 1]!.product.unit.trim().toLowerCase() !== unit);
            return (
              <li key={o.product.id}>
                {newUnit && o.totalBdt !== undefined && (
                  <p className="mt-3 mb-1 text-xs font-bold text-stone-500 uppercase dark:text-slate-400">
                    Sold per {unit}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-stone-200/80 bg-white/50 px-3 py-2.5 dark:border-white/10 dark:bg-white/5">
                  <div className="min-w-48 flex-1">
                    <p className="text-sm font-semibold">{o.product.name}</p>
                    <p className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-slate-400">
                      {o.product.seller.company || o.product.seller.name}
                      <VerifiedBadge status={o.product.seller.verificationStatus} />·{" "}
                      {formatBdt(o.product.priceBdt)} / {o.product.unit}
                    </p>
                  </div>
                  {o.totalBdt !== undefined ? (
                    <>
                      <p className="text-xs text-stone-600 dark:text-slate-400">
                        {o.distanceKind === "estimate" ? "about " : ""}
                        {o.distanceKm} km · delivery {formatBdt(o.deliveryBdt!)}
                      </p>
                      <p className="text-right">
                        <span className="block text-base font-extrabold text-amber-700 dark:text-amber-400">
                          {formatBdt(o.totalBdt)}
                        </span>
                        <span className="text-xs text-stone-500 dark:text-slate-400">
                          {formatBdt(o.perUnitBdt!)} / {o.product.unit} delivered
                        </span>
                      </p>
                    </>
                  ) : (
                    <p className="inline-flex items-center gap-1 text-xs text-stone-500 dark:text-slate-400">
                      <Info className="h-3.5 w-3.5" /> {o.note}
                    </p>
                  )}
                  {isOwner && (
                    <AddToCartButton
                      product={o.product}
                      quantity={Math.max(1, Math.round(result.quantity))}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {result && result.offers.some((o) => o.distanceKind === "estimate") && (
        <p className="mt-3 text-xs text-stone-500 dark:text-slate-400">
          &quot;About&quot; distances are the straight line stretched by a typical road factor; the
          nearest suppliers get a real driving route.
        </p>
      )}
    </section>
  );
}
