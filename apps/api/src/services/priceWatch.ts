import { NotificationType, priceChangePct, shouldAlert } from "@buildora/shared";
import { PriceWatch } from "../models/PriceWatch";
import { notify } from "./notifications";
import { currentSheet, itemKey } from "./priceSheet";

/**
 * Sends the price-watch alerts. Runs after anything that writes prices: the
 * admin's sheet (import, add, edit, approve) and the weekly refresh job.
 */

const bdt = (n: number) => `৳${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/**
 * Compares every watch with the sheet as it stands, alerts the ones that moved
 * far enough, and resets their baseline to the new price. Returns how many
 * alerts went out.
 */
export async function checkPriceWatches(): Promise<number> {
  const sheet = await currentSheet();
  const prices = new Map(sheet.map((item) => [itemKey(item.category, item.itemLabel), item]));
  if (prices.size === 0) return 0;

  const watches = await PriceWatch.find({ itemKey: { $in: [...prices.keys()] } });
  let sent = 0;
  for (const watch of watches) {
    const item = prices.get(watch.itemKey);
    if (!item || !shouldAlert(watch.baselineBdt, item.priceBdt, watch.thresholdPct)) continue;

    const change = priceChangePct(watch.baselineBdt, item.priceBdt);
    const since = watch.baselineAt.toISOString().slice(0, 10);
    // Move the baseline first, and only if no other check already has: two
    // price writes in quick succession must not send the same alert twice.
    const claimed = await PriceWatch.updateOne(
      { _id: watch._id, baselineBdt: watch.baselineBdt },
      { $set: { baselineBdt: item.priceBdt, baselineAt: new Date(), lastAlertAt: new Date() } }
    );
    if (claimed.modifiedCount === 0) continue;

    await notify(String(watch.user), {
      type: NotificationType.PRICE_ALERT,
      title: `${watch.itemLabel} ${change > 0 ? "up" : "down"} ${Math.abs(change)}%`,
      body: `Now ${bdt(item.priceBdt)} per ${item.unit}, from ${bdt(watch.baselineBdt)} on ${since}.`,
      link: "/marketplace/prices",
    });
    sent += 1;
  }
  return sent;
}

/**
 * Starts the check without making the caller wait: an admin saving the price
 * sheet shouldn't sit through every watcher's notification. Never throws.
 */
export function pricesChanged(): void {
  checkPriceWatches()
    .then((sent) => sent > 0 && console.log(`[price-watch] ${sent} alert(s) sent`))
    .catch((err) =>
      console.error("[price-watch] check failed:", err instanceof Error ? err.message : err)
    );
}
