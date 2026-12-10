import type { Types } from "mongoose";
import { MarketOrder } from "../models/MarketOrder";
import { Product } from "../models/Product";

/**
 * Marketplace stock.
 *
 * A listing's `stock` is optional. Without it the seller isn't counting units
 * and anyone can order any amount, exactly as before. With it, every order
 * takes its units out of the count in one database step, so two buyers racing
 * for the last bags can't both get them.
 */

export class OutOfStockError extends Error {
  constructor(
    productName: string,
    public available: number
  ) {
    super(
      available > 0 ? `Only ${available} of ${productName} left` : `${productName} is sold out`
    );
  }
}

/** Does this listing count its units? (`stock` is a number only when the seller set one.) */
export function tracksStock(product: { stock?: number | null }): boolean {
  return typeof product.stock === "number";
}

/**
 * Takes `quantity` units out of stock, or throws OutOfStockError if there
 * aren't that many. The filter `stock >= quantity` and the decrement happen as
 * one atomic update, so a count can never go below zero.
 */
export async function reserveStock(
  product: { _id: Types.ObjectId; name: string },
  quantity: number
): Promise<void> {
  const taken = await Product.updateOne(
    { _id: product._id, stock: { $gte: quantity } },
    { $inc: { stock: -quantity } }
  );
  if (taken.modifiedCount === 1) return;
  const latest = await Product.findById(product._id).select("stock");
  throw new OutOfStockError(product.name, latest?.stock ?? 0);
}

/**
 * Puts units back. Does nothing if the seller has since stopped counting stock
 * (`stock >= 0` only matches a listing that has a numeric count).
 */
export async function releaseStock(productId: Types.ObjectId, quantity: number): Promise<void> {
  await Product.updateOne({ _id: productId, stock: { $gte: 0 } }, { $inc: { stock: quantity } });
}

/**
 * Gives a cancelled order's units back to the shelf, once.
 *
 * `stockHeld` on the order is the latch: it is true only while the order is
 * holding units, and flipping it to false is what entitles *this* call to put
 * them back. Two cancellations arriving together both try the flip; only one
 * succeeds, so the units are never returned twice. Orders placed against an
 * uncounted listing never had `stockHeld`, so nothing is returned for them.
 */
export async function returnOrderStock(order: {
  _id: Types.ObjectId;
  product: Types.ObjectId;
  quantity: number;
}): Promise<void> {
  const flipped = await MarketOrder.updateOne(
    { _id: order._id, stockHeld: true },
    { $set: { stockHeld: false } }
  );
  if (flipped.modifiedCount === 1) await releaseStock(order.product, order.quantity);
}
