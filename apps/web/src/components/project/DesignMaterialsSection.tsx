"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import type { DesignMaterials, MaterialLine } from "@buildora/shared";
import { getDesignMaterials } from "@/lib/apiFloorPlans";
import { categoryLabels, formatBdt } from "@/components/market/market";
import { Button } from "@/components/ui/Button";
import { LoadError } from "@/components/ui/LoadError";
import { surfaceClass } from "@/components/ui/surface";
import { useCart } from "@/store/useCart";
import { toast } from "@/store/useToast";

/** What the owner has chosen for one material. */
interface Pick {
  include: boolean;
  productId: string;
  /** Kept as text so the box can be emptied while typing. */
  quantity: string;
}

const fieldClass =
  "rounded-xl border border-stone-300/80 bg-white/70 px-3 py-2 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-400/30 dark:border-white/15 dark:bg-stone-900";

const number = (n: number) => n.toLocaleString("en-IN");

/** Starts every material on its first listing, ticked when we know how many to buy. */
function firstPicks(lines: MaterialLine[]) {
  const picks: Record<string, Pick> = {};
  for (const line of lines) {
    const offer = line.offers[0];
    if (!offer) continue;
    picks[line.category] = {
      include: offer.suggestedQuantity !== undefined,
      productId: offer.product.id,
      quantity: String(offer.suggestedQuantity ?? ""),
    };
  }
  return picks;
}

/**
 * "Buy this design": the materials the drawn building needs, matched to
 * marketplace listings, added to the cart in one go. The quantities are worked
 * out by the API from the floor area and the platform's bill-of-quantity rates.
 */
export function DesignMaterialsSection({ projectId, token }: { projectId: string; token: string }) {
  const [data, setData] = useState<DesignMaterials | null>(null);
  const [failed, setFailed] = useState(false);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [adding, setAdding] = useState(false);
  const add = useCart((s) => s.add);
  const openCart = useCart((s) => s.openDrawer);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const result = await getDesignMaterials(token, projectId);
      setData(result);
      setPicks(firstPicks(result.lines));
    } catch {
      setFailed(true);
    }
  }, [token, projectId]);

  useEffect(() => {
    load();
  }, [load]);

  if (failed) return <LoadError message="Couldn't work out the materials." onRetry={load} />;
  // Nothing drawn means nothing to buy; the studio card above already says so.
  if (!data || data.builtAreaSqft === 0 || data.lines.length === 0) return null;

  const change = (category: string, patch: Partial<Pick>) =>
    setPicks((all) => ({ ...all, [category]: { ...all[category]!, ...patch } }));

  // The listings and amounts that are ticked and filled in.
  const chosen = data.lines.flatMap((line) => {
    const pick = picks[line.category];
    const offer = line.offers.find((o) => o.product.id === pick?.productId);
    const quantity = Math.floor(Number(pick?.quantity));
    if (!pick?.include || !offer || !(quantity >= 1)) return [];
    return [{ product: offer.product, quantity: Math.min(quantity, 100000) }];
  });
  const total = chosen.reduce((sum, c) => sum + c.quantity * c.product.priceBdt, 0);

  async function addAll() {
    setAdding(true);
    try {
      // One at a time: they all write to the same cart.
      for (const { product, quantity } of chosen) await add(token, product, quantity);
      openCart();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add everything to the cart.");
    } finally {
      setAdding(false);
    }
  }

  return (
    <section className={`${surfaceClass} p-5 sm:p-6`}>
      <h2 className="text-lg font-black tracking-tight">Buy this design</h2>
      <p className="mt-1 text-sm text-stone-600 dark:text-slate-400">
        Estimated from the {number(data.builtAreaSqft)} ft² drawn so far. Have your engineer check
        the quantities before you order.
      </p>

      <ul className="mt-4 divide-y divide-stone-900/10 dark:divide-white/10">
        {data.lines.map((line) => {
          const label = categoryLabels[line.category];
          const pick = picks[line.category];
          const offer = line.offers.find((o) => o.product.id === pick?.productId);
          return (
            <li key={line.category} className="flex flex-col gap-2 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <label className="flex items-center gap-2.5 font-bold">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-amber-500"
                    disabled={!pick}
                    checked={pick?.include ?? false}
                    onChange={(e) => change(line.category, { include: e.target.checked })}
                  />
                  {label}
                </label>
                <span className="text-right text-sm font-bold">
                  {line.quantity !== undefined
                    ? `${number(line.quantity)} ${line.unit}`
                    : `about ${formatBdt(line.budgetBdt)} of items`}
                </span>
              </div>

              {pick && offer ? (
                <div className="flex flex-wrap items-center gap-2 sm:pl-6.5">
                  <select
                    aria-label={`${label} listing`}
                    className={`${fieldClass} w-full min-w-0 sm:w-auto sm:flex-1`}
                    value={pick.productId}
                    onChange={(e) => {
                      const next = line.offers.find((o) => o.product.id === e.target.value)!;
                      change(line.category, {
                        productId: next.product.id,
                        quantity: String(next.suggestedQuantity ?? ""),
                      });
                    }}
                  >
                    {line.offers.map(({ product }) => (
                      <option key={product.id} value={product.id}>
                        {product.name}: {formatBdt(product.priceBdt)} / {product.unit}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    aria-label={`${label} quantity in ${offer.product.unit}`}
                    placeholder="How many?"
                    className={`${fieldClass} w-28`}
                    value={pick.quantity}
                    onChange={(e) =>
                      change(line.category, { quantity: e.target.value, include: true })
                    }
                  />
                  <span className="text-sm text-stone-500 dark:text-slate-400">
                    × {offer.product.unit}
                  </span>
                </div>
              ) : (
                <p className="text-sm text-stone-500 sm:pl-6.5 dark:text-slate-400">
                  No listing for this yet.{" "}
                  <Link href="/marketplace" className="font-bold underline">
                    Browse the marketplace
                  </Link>
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-bold">
          Selected: {formatBdt(total)}
          <span className="font-normal text-stone-500 dark:text-slate-400"> before delivery</span>
        </p>
        <Button
          icon={<ShoppingCart className="h-4 w-4" />}
          loading={adding}
          disabled={chosen.length === 0}
          onClick={addAll}
        >
          Add {chosen.length} to cart
        </Button>
      </div>
    </section>
  );
}
