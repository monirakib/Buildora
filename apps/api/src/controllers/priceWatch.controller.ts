import type { Request, Response } from "express";
import { isValidObjectId } from "mongoose";
import { z } from "zod";
import {
  DEFAULT_TRUCK_RATE_PER_KM_BDT,
  MAX_PRICE_WATCHES,
  ProductCategory,
  UserRole,
  priceChangePct,
  type PriceWatch as PriceWatchDto,
  type ProfessionalProfile,
  type WatchablePrice,
} from "@buildora/shared";
import { PriceWatch, type PriceWatchDoc } from "../models/PriceWatch";
import { Product } from "../models/Product";
import { Project } from "../models/Project";
import { currentSheet, itemKey } from "../services/priceSheet";
import { distancesToPlot, priceDelivered } from "../services/deliveredCompare";
import { sellerSelect, toProduct } from "./marketplace.controller";

/**
 * Price watch (follow an item on the price sheet, get told when it moves) and
 * the delivered-cost compare (rank listings by price plus truck hire to the
 * plot). Both are for anyone signed in; the compare also needs a project the
 * caller is building.
 */

/** GET /api/pricing/items — the price sheet as it stands, for picking what to watch. */
export async function listWatchablePrices(_req: Request, res: Response) {
  const sheet = await currentSheet();
  const items: WatchablePrice[] = sheet.map((item) => ({
    category: item.category as ProductCategory,
    itemLabel: item.itemLabel,
    unit: item.unit,
    priceBdt: item.priceBdt,
    previousPriceBdt: item.previousPriceBdt,
    effectiveFrom: item.effectiveFrom,
  }));
  return res.json({ data: { items } });
}

function toWatchDto(doc: PriceWatchDoc & { _id: unknown }, currentBdt?: number): PriceWatchDto {
  return {
    id: String(doc._id),
    category: doc.category,
    itemLabel: doc.itemLabel,
    unit: doc.unit,
    thresholdPct: doc.thresholdPct,
    baselineBdt: doc.baselineBdt,
    baselineAt: doc.baselineAt.toISOString(),
    currentBdt,
    changePct: currentBdt === undefined ? undefined : priceChangePct(doc.baselineBdt, currentBdt),
    lastAlertAt: doc.lastAlertAt?.toISOString(),
  };
}

/** Today's price for each item on the sheet, keyed the way watches are. */
async function priceIndex() {
  const sheet = await currentSheet();
  return new Map(sheet.map((item) => [itemKey(item.category, item.itemLabel), item]));
}

/** GET /api/pricing/watches — my watches, each with today's price. */
export async function listPriceWatches(req: Request, res: Response) {
  const [watches, prices] = await Promise.all([
    PriceWatch.find({ user: req.auth!.sub }).sort({ category: 1, itemLabel: 1 }),
    priceIndex(),
  ]);
  return res.json({
    data: { watches: watches.map((w) => toWatchDto(w, prices.get(w.itemKey)?.priceBdt)) },
  });
}

const thresholdSchema = z
  .number({ message: "Pick how big a move to be told about" })
  .int()
  .min(1, "At least 1%")
  .max(50, "At most 50%");

const createSchema = z.object({
  category: z.enum(ProductCategory),
  itemLabel: z.string().trim().min(1).max(120),
  thresholdPct: thresholdSchema,
});

/** POST /api/pricing/watches — start watching an item on the sheet. */
export async function createPriceWatch(req: Request, res: Response) {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid watch" } });
  }
  const { category, itemLabel, thresholdPct } = parsed.data;

  // Only real items on the sheet can be watched, at the price they are today.
  const key = itemKey(category, itemLabel);
  const item = (await priceIndex()).get(key);
  if (!item) {
    return res.status(404).json({ error: { message: "That item isn't on the price sheet" } });
  }
  if ((await PriceWatch.countDocuments({ user: req.auth!.sub })) >= MAX_PRICE_WATCHES) {
    return res
      .status(409)
      .json({ error: { message: `You can watch up to ${MAX_PRICE_WATCHES} items` } });
  }

  try {
    const watch = await PriceWatch.create({
      user: req.auth!.sub,
      category,
      itemLabel: item.itemLabel,
      unit: item.unit,
      itemKey: key,
      thresholdPct,
      baselineBdt: item.priceBdt,
      baselineAt: new Date(),
    });
    return res.status(201).json({ data: { watch: toWatchDto(watch, item.priceBdt) } });
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && err.code === 11000) {
      return res.status(409).json({ error: { message: "You're already watching this item" } });
    }
    throw err;
  }
}

/** PATCH /api/pricing/watches/:id — change how big a move to be told about. */
export async function updatePriceWatch(req: Request, res: Response) {
  const parsed = z.object({ thresholdPct: thresholdSchema }).safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid watch" } });
  }
  const watch = isValidObjectId(req.params.id)
    ? await PriceWatch.findOneAndUpdate(
        { _id: req.params.id, user: req.auth!.sub },
        { $set: { thresholdPct: parsed.data.thresholdPct } },
        { returnDocument: "after" }
      )
    : null;
  if (!watch) return res.status(404).json({ error: { message: "Watch not found" } });
  const current = (await priceIndex()).get(watch.itemKey)?.priceBdt;
  return res.json({ data: { watch: toWatchDto(watch, current) } });
}

/** DELETE /api/pricing/watches/:id — stop watching. */
export async function deletePriceWatch(req: Request, res: Response) {
  const result = isValidObjectId(req.params.id)
    ? await PriceWatch.deleteOne({ _id: req.params.id, user: req.auth!.sub })
    : { deletedCount: 0 };
  if (result.deletedCount === 0) {
    return res.status(404).json({ error: { message: "Watch not found" } });
  }
  return res.json({ data: { deleted: true } });
}

const compareSchema = z.object({
  category: z.enum(ProductCategory, { message: "Pick a material" }),
  projectId: z.string().refine(isValidObjectId, "Pick a project"),
  quantity: z.coerce.number().positive("Enter a quantity").max(1_000_000).default(1),
  ratePerKm: z.coerce.number().min(0).max(10_000).default(DEFAULT_TRUCK_RATE_PER_KM_BDT),
});

/** How many listings one compare looks at, cheapest sticker price first. */
const MAX_LISTINGS = 40;

/**
 * GET /api/marketplace/compare?category=&projectId=&quantity=&ratePerKm= —
 * every in-stock listing of a material, ranked by its delivered cost to the
 * plot of one of the caller's projects.
 */
export async function compareDelivered(req: Request, res: Response) {
  const parsed = compareSchema.safeParse(req.query);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid compare" } });
  }
  const { category, projectId, quantity, ratePerKm } = parsed.data;

  // The owner, or the contractor building it: the people who buy materials for it.
  const project = await Project.findById(projectId);
  const me = req.auth!.sub;
  const mine =
    project &&
    (String(project.owner) === me ||
      (project.contractor && String(project.contractor) === me) ||
      req.auth!.role === UserRole.ADMIN);
  if (!project || !mine) {
    return res.status(404).json({ error: { message: "Project not found" } });
  }
  if (!project.location) {
    return res.status(409).json({
      error: { message: "Add a map pin to the project's plot to compare delivered prices" },
    });
  }

  const products = await Product.find({
    category,
    isActive: true,
    // Sold-out listings can't be delivered; a listing without a count is unlimited.
    $or: [{ stock: { $exists: false } }, { stock: null }, { stock: { $gt: 0 } }],
  })
    .sort({ priceBdt: 1 })
    .limit(MAX_LISTINGS)
    .populate("seller", `${sellerSelect} profile.warehouseLocation`);

  const listings = products.map((doc) => {
    const seller = doc.seller as unknown as { profile?: ProfessionalProfile };
    const pin = seller.profile?.warehouseLocation;
    return {
      product: toProduct(doc),
      warehouse: pin?.lat && pin?.lng ? { lat: pin.lat, lng: pin.lng } : undefined,
    };
  });

  const plot = { lat: project.location.lat, lng: project.location.lng };
  const offers = priceDelivered(await distancesToPlot(listings, plot), quantity, ratePerKm);
  return res.json({
    data: { compare: { category, quantity, ratePerKmBdt: ratePerKm, offers } },
  });
}
