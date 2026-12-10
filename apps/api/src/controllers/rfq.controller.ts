import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { isValidObjectId, type HydratedDocument } from "mongoose";
import { z } from "zod";
import {
  MAX_RFQ_INVITES,
  MAX_RFQ_ITEMS,
  NotificationType,
  ProductCategory,
  QuoteStatus,
  RfqStatus,
  UserRole,
  VerificationStatus,
  distanceMetres,
  type MarketOrder as MarketOrderDto,
  type ProfessionalProfile,
  type Rfq as RfqDto,
  type RfqQuote as RfqQuoteDto,
} from "@buildora/shared";
import { Product } from "../models/Product";
import { Project } from "../models/Project";
import { Rfq, type RfqDoc } from "../models/Rfq";
import { RfqQuote, type RfqQuoteDoc } from "../models/RfqQuote";
import { User } from "../models/User";
import { notify, notifyMany } from "../services/notifications";
import { placeOrderFor } from "../services/orders";
import { OutOfStockError } from "../services/stock";
import { sellerSelect, toOrder, toProduct } from "./marketplace.controller";

/**
 * Supplier RFQ: a buyer asks the suppliers near the plot to quote on a list of
 * materials, the quotes stay sealed until the deadline (the same rule as bids
 * on a tender, so nobody can undercut a price they've seen), and accepting one
 * places its lines as ordinary marketplace orders.
 */

const notFound = (res: Response) =>
  res.status(404).json({ error: { message: "Request for quotes not found" } });

/** Quotes are hidden from the buyer while the request is open and before its deadline. */
function isSealed(rfq: RfqDoc): boolean {
  return rfq.status === RfqStatus.OPEN && rfq.deadlineAt.getTime() > Date.now();
}

type QuoteWithParts = HydratedDocument<RfqQuoteDoc>;

/** What a quote needs loaded for toQuoteDto: its supplier, and each line's listing. */
const QUOTE_PARTS = [
  { path: "supplier", select: "name verificationStatus profile.company" },
  { path: "lines.product", populate: { path: "seller", select: sellerSelect } },
];

function toQuoteDto(quote: QuoteWithParts, itemCount: number): RfqQuoteDto {
  const supplier = quote.supplier as unknown as {
    _id: unknown;
    name: string;
    verificationStatus: VerificationStatus;
    profile?: { company?: string };
  };
  const lines = quote.lines
    // A listing deleted since the quote was sent can't be shown or ordered.
    .filter((l) => l.product && typeof l.product === "object" && "name" in l.product)
    .map((l) => ({
      itemId: l.itemId,
      product: toProduct(l.product as unknown as Parameters<typeof toProduct>[0]),
      quantity: l.quantity,
      unitPriceBdt: l.unitPriceBdt,
      amountBdt: Math.round(l.quantity * l.unitPriceBdt * 100) / 100,
    }));
  return {
    id: String(quote._id),
    supplier: {
      id: String(supplier._id),
      name: supplier.name,
      company: supplier.profile?.company,
      verificationStatus: supplier.verificationStatus,
    },
    lines,
    totalBdt: quote.totalBdt,
    itemsCovered: Math.min(itemCount, new Set(lines.map((l) => l.itemId)).size),
    deliveryDays: quote.deliveryDays,
    note: quote.note,
    status: quote.status,
    submittedAt: quote.updatedAt.toISOString(),
  };
}

/** The request as this viewer may see it: the buyer sees every quote once unsealed; a supplier sees their own. */
async function toRfqDto(rfq: HydratedDocument<RfqDoc>, viewerId: string): Promise<RfqDto> {
  const buyer = rfq.buyer as unknown as { _id: unknown; name: string };
  const project = rfq.project as unknown as { _id: unknown; title: string; areaName?: string };
  const isBuyer = String(buyer._id) === viewerId;
  const sealed = isSealed(rfq);

  const quoteCount = await RfqQuote.countDocuments({ rfq: rfq._id });
  let quotes: RfqQuoteDto[] = [];
  let myQuote: RfqQuoteDto | undefined;
  if (isBuyer && !sealed) {
    const docs = await RfqQuote.find({ rfq: rfq._id }).populate(QUOTE_PARTS);
    quotes = docs
      .map((q) => toQuoteDto(q, rfq.items.length))
      // Most of the list covered first, then the cheapest.
      .sort((a, b) => b.itemsCovered - a.itemsCovered || a.totalBdt - b.totalBdt);
  } else if (!isBuyer) {
    const mine = await RfqQuote.findOne({ rfq: rfq._id, supplier: viewerId }).populate(QUOTE_PARTS);
    if (mine) myQuote = toQuoteDto(mine, rfq.items.length);
  }

  return {
    id: String(rfq._id),
    buyer: { id: String(buyer._id), name: buyer.name },
    project: { id: String(project._id), title: project.title, areaName: project.areaName },
    title: rfq.title,
    items: rfq.items.map((i) => ({
      id: i.id,
      category: i.category,
      description: i.description,
      quantity: i.quantity,
      unit: i.unit,
    })),
    radiusKm: rfq.radiusKm,
    deadlineAt: rfq.deadlineAt.toISOString(),
    deliveryAddress: rfq.deliveryAddress,
    note: rfq.note,
    status: rfq.status,
    invitedCount: rfq.invited.length,
    quoteCount,
    sealed,
    quotes,
    myQuote,
    awardedQuoteId: rfq.awardedQuote ? String(rfq.awardedQuote) : undefined,
    createdAt: rfq.createdAt.toISOString(),
  };
}

/** Loads a request the caller may see: its buyer, or a supplier it was sent to. */
async function findRfq(req: Request, res: Response) {
  const { id } = req.params;
  const rfq = isValidObjectId(id)
    ? await Rfq.findById(id).populate("buyer", "name").populate("project", "title areaName")
    : null;
  const me = req.auth!.sub;
  const allowed =
    rfq &&
    (String((rfq.buyer as unknown as { _id: unknown })._id) === me ||
      rfq.invited.some((s) => String(s) === me) ||
      req.auth!.role === UserRole.ADMIN);
  if (!rfq || !allowed) {
    notFound(res);
    return null;
  }
  return rfq;
}

const isBuyerOf = (rfq: HydratedDocument<RfqDoc>, userId: string) =>
  String((rfq.buyer as unknown as { _id: unknown })._id) === userId;

const createSchema = z.object({
  projectId: z.string().refine(isValidObjectId, "Pick a project"),
  title: z.string().trim().min(3, "Give the request a title").max(120),
  items: z
    .array(
      z.object({
        category: z.enum(ProductCategory, { message: "Pick a material" }),
        description: z.string().trim().min(2, "Say what you need").max(120),
        quantity: z.number().positive("Enter a quantity").max(1_000_000),
        unit: z.string().trim().min(1, "Give the unit").max(20),
      })
    )
    .min(1, "Add at least one material")
    .max(MAX_RFQ_ITEMS),
  radiusKm: z.number().min(1).max(100),
  deadlineAt: z.iso.datetime({ offset: true, message: "Pick a deadline" }),
  deliveryAddress: z.string().trim().min(5, "Give the delivery address").max(300),
  phone: z.string().trim().min(6, "Give a phone number for delivery").max(30),
  note: z.string().trim().max(1000).optional(),
});

/**
 * The verified sellers with a warehouse pin within `radiusKm` of the plot who
 * list at least one of the materials asked for, nearest first.
 */
async function suppliersNear(
  plot: { lat: number; lng: number },
  radiusKm: number,
  categories: ProductCategory[]
) {
  const sellerIds = await Product.distinct("seller", {
    category: { $in: categories },
    isActive: true,
  });
  const sellers = await User.find({
    _id: { $in: sellerIds },
    verificationStatus: VerificationStatus.APPROVED,
    "profile.warehouseLocation.lat": { $exists: true },
  }).select("profile.warehouseLocation");

  return sellers
    .map((s) => {
      const pin = (s.profile as ProfessionalProfile | undefined)?.warehouseLocation;
      return { id: s._id, km: pin ? distanceMetres(pin, plot) / 1000 : Infinity };
    })
    .filter((s) => s.km <= radiusKm)
    .sort((a, b) => a.km - b.km)
    .slice(0, MAX_RFQ_INVITES)
    .map((s) => s.id);
}

/** POST /api/rfqs — a land owner sends a material list to nearby suppliers. */
export async function createRfq(req: Request, res: Response) {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid request" } });
  }
  const input = parsed.data;
  const me = req.auth!.sub;

  const deadline = new Date(input.deadlineAt);
  const hoursAhead = (deadline.getTime() - Date.now()) / 3_600_000;
  if (hoursAhead < 1 || hoursAhead > 30 * 24) {
    return res
      .status(400)
      .json({ error: { message: "Set a deadline between an hour and 30 days from now" } });
  }

  const project = await Project.findById(input.projectId).select("owner location title");
  if (!project || String(project.owner) !== me) {
    return res.status(404).json({ error: { message: "Project not found" } });
  }
  if (!project.location) {
    return res.status(409).json({
      error: { message: "Add a map pin to the project's plot so suppliers nearby can be found" },
    });
  }

  const categories = [...new Set(input.items.map((i) => i.category))];
  const invited = await suppliersNear(project.location, input.radiusKm, categories);
  if (invited.length === 0) {
    return res.status(409).json({
      error: {
        message: `No verified supplier of these materials has a warehouse within ${input.radiusKm} km. Try a wider radius.`,
      },
    });
  }

  const rfq = await Rfq.create({
    buyer: me,
    project: project._id,
    title: input.title,
    items: input.items.map((i) => ({ ...i, id: randomUUID().slice(0, 8) })),
    radiusKm: input.radiusKm,
    deadlineAt: deadline,
    deliveryAddress: input.deliveryAddress,
    phone: input.phone,
    note: input.note,
    invited,
  });

  void notifyMany(invited.map(String), {
    type: NotificationType.RFQ,
    title: `Request for quotes: ${input.title}`,
    body: `${input.items.length} material${input.items.length === 1 ? "" : "s"} for a site within ${input.radiusKm} km of your warehouse. Quotes close ${deadline.toLocaleDateString("en-GB")}.`,
    link: `/marketplace/rfq/${rfq.id}`,
    actorId: me,
  });

  await rfq.populate([
    { path: "buyer", select: "name" },
    { path: "project", select: "title areaName" },
  ]);
  return res.status(201).json({ data: { rfq: await toRfqDto(rfq, me) } });
}

/** GET /api/rfqs — a buyer's own requests, or the ones sent to a supplier. */
export async function listRfqs(req: Request, res: Response) {
  const me = req.auth!.sub;
  const found = await Rfq.find({ $or: [{ buyer: me }, { invited: me }] })
    .sort({ createdAt: -1 })
    .limit(50)
    .populate("buyer", "name")
    .populate("project", "title areaName");
  const rfqs = await Promise.all(found.map((r) => toRfqDto(r, me)));
  return res.json({ data: { rfqs } });
}

/** GET /api/rfqs/:id */
export async function getRfq(req: Request, res: Response) {
  const rfq = await findRfq(req, res);
  if (!rfq) return;
  return res.json({ data: { rfq: await toRfqDto(rfq, req.auth!.sub) } });
}

const quoteSchema = z.object({
  lines: z
    .array(
      z.object({
        itemId: z.string().min(1),
        productId: z.string().refine(isValidObjectId, "Pick one of your listings"),
        quantity: z.number().int("Quote whole units").min(1).max(100_000),
        unitPriceBdt: z.number().positive("Enter a price").max(10_000_000),
      })
    )
    .min(1, "Quote on at least one item")
    .max(MAX_RFQ_ITEMS),
  deliveryDays: z.number().int().min(0).max(60),
  note: z.string().trim().max(1000).optional(),
});

/**
 * POST /api/rfqs/:id/quotes — a supplier sends or revises their sealed quote.
 * Each line names one of the supplier's own listings in the item's material,
 * so accepting the quote can place it as a normal order.
 */
export async function submitQuote(req: Request, res: Response) {
  const rfq = await findRfq(req, res);
  if (!rfq) return;
  const me = req.auth!.sub;
  if (!rfq.invited.some((s) => String(s) === me)) return notFound(res);
  if (!isSealed(rfq)) {
    return res.status(409).json({ error: { message: "Quotes for this request have closed" } });
  }

  const parsed = quoteSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid quote" } });
  }
  const { lines, deliveryDays, note } = parsed.data;

  const items = new Map(rfq.items.map((i) => [i.id, i]));
  if (new Set(lines.map((l) => l.itemId)).size !== lines.length) {
    return res.status(400).json({ error: { message: "Quote each item once" } });
  }
  const products = await Product.find({
    _id: { $in: lines.map((l) => l.productId) },
    seller: me,
    isActive: true,
  });
  const byId = new Map(products.map((p) => [p.id as string, p]));
  for (const line of lines) {
    const item = items.get(line.itemId);
    const product = byId.get(line.productId);
    if (!item)
      return res.status(400).json({ error: { message: "That item isn't on the request" } });
    if (!product || product.category !== item.category) {
      return res.status(400).json({
        error: { message: `Pick one of your own ${item.category.toLowerCase()} listings` },
      });
    }
  }

  const totalBdt =
    Math.round(lines.reduce((sum, l) => sum + l.quantity * l.unitPriceBdt, 0) * 100) / 100;
  const isNew = !(await RfqQuote.exists({ rfq: rfq._id, supplier: me }));
  await RfqQuote.findOneAndUpdate(
    { rfq: rfq._id, supplier: me },
    {
      $set: {
        lines: lines.map((l) => ({ ...l, product: l.productId })),
        totalBdt,
        deliveryDays,
        note,
        status: QuoteStatus.SUBMITTED,
      },
    },
    { upsert: true }
  );

  if (isNew) {
    // The buyer hears that a quote arrived, but nothing about it: it's sealed.
    void notify(String((rfq.buyer as unknown as { _id: unknown })._id), {
      type: NotificationType.RFQ,
      title: `A sealed quote arrived on "${rfq.title}"`,
      body: `Quotes open on ${rfq.deadlineAt.toLocaleDateString("en-GB")}, or when you close the request.`,
      link: `/marketplace/rfq/${rfq.id}`,
    });
  }
  return res.status(isNew ? 201 : 200).json({ data: { rfq: await toRfqDto(rfq, me) } });
}

/** DELETE /api/rfqs/:id/quotes/mine — withdraw before the deadline. */
export async function withdrawQuote(req: Request, res: Response) {
  const rfq = await findRfq(req, res);
  if (!rfq) return;
  if (!isSealed(rfq)) {
    return res.status(409).json({ error: { message: "Quotes for this request have closed" } });
  }
  await RfqQuote.deleteOne({ rfq: rfq._id, supplier: req.auth!.sub });
  return res.json({ data: { rfq: await toRfqDto(rfq, req.auth!.sub) } });
}

/**
 * POST /api/rfqs/:id/close — the buyer stops taking quotes now and opens the
 * ones in. Done by bringing the deadline forward, so "sealed" keeps one rule.
 */
export async function closeRfq(req: Request, res: Response) {
  const rfq = await findRfq(req, res);
  if (!rfq) return;
  if (!isBuyerOf(rfq, req.auth!.sub)) return notFound(res);
  if (!isSealed(rfq)) {
    return res.status(409).json({ error: { message: "This request is already closed" } });
  }
  rfq.deadlineAt = new Date();
  await rfq.save();
  return res.json({ data: { rfq: await toRfqDto(rfq, req.auth!.sub) } });
}

/** POST /api/rfqs/:id/cancel — the buyer calls it off without choosing anyone. */
export async function cancelRfq(req: Request, res: Response) {
  const rfq = await findRfq(req, res);
  if (!rfq) return;
  if (!isBuyerOf(rfq, req.auth!.sub)) return notFound(res);
  if (rfq.status !== RfqStatus.OPEN) {
    return res.status(409).json({ error: { message: "This request can't be cancelled now" } });
  }
  rfq.status = RfqStatus.CANCELLED;
  await rfq.save();
  return res.json({ data: { rfq: await toRfqDto(rfq, req.auth!.sub) } });
}

/**
 * POST /api/rfqs/:id/quotes/:quoteId/accept — the buyer takes a quote. Each
 * line becomes an ordinary marketplace order at the quoted price, which the
 * supplier then confirms and delivers as any other.
 */
export async function acceptQuote(req: Request, res: Response) {
  const rfq = await findRfq(req, res);
  if (!rfq) return;
  const me = req.auth!.sub;
  if (!isBuyerOf(rfq, me)) return notFound(res);
  if (isSealed(rfq)) {
    return res
      .status(409)
      .json({ error: { message: "Quotes are still sealed. Close the request to open them" } });
  }

  const quote = isValidObjectId(req.params.quoteId)
    ? await RfqQuote.findOne({ _id: req.params.quoteId, rfq: rfq._id })
    : null;
  if (!quote) return res.status(404).json({ error: { message: "Quote not found" } });

  // Claim the award in one step, so a double click can't place the orders twice.
  const claimed = await Rfq.updateOne(
    { _id: rfq._id, status: RfqStatus.OPEN },
    { $set: { status: RfqStatus.AWARDED, awardedQuote: quote._id } }
  );
  if (claimed.modifiedCount === 0) {
    return res.status(409).json({ error: { message: "A quote has already been accepted" } });
  }

  const orders: MarketOrderDto[] = [];
  const notOrdered: string[] = [];
  for (const line of quote.lines) {
    const product = await Product.findOne({
      _id: line.product,
      seller: quote.supplier,
      isActive: true,
    });
    if (!product) {
      notOrdered.push("A listing in the quote has been taken down");
      continue;
    }
    try {
      const order = await placeOrderFor({
        buyerId: me,
        product,
        quantity: line.quantity,
        unitPriceBdt: line.unitPriceBdt,
        deliveryAddress: rfq.deliveryAddress,
        phone: rfq.phone,
        note: `From request for quotes "${rfq.title}"`,
        projectId: String(rfq.project._id ?? rfq.project),
      });
      orders.push(toOrder(order));
    } catch (err) {
      if (!(err instanceof OutOfStockError)) throw err;
      notOrdered.push(err.message);
    }
  }

  await RfqQuote.updateOne({ _id: quote._id }, { $set: { status: QuoteStatus.ACCEPTED } });
  const others = await RfqQuote.find({ rfq: rfq._id, _id: { $ne: quote._id } }).select("supplier");
  await RfqQuote.updateMany(
    { rfq: rfq._id, _id: { $ne: quote._id } },
    { $set: { status: QuoteStatus.NOT_CHOSEN } }
  );
  void notify(String(quote.supplier), {
    type: NotificationType.RFQ,
    title: `Your quote on "${rfq.title}" was accepted`,
    body: `${orders.length} order${orders.length === 1 ? "" : "s"} placed. Confirm them to start delivery.`,
    link: "/marketplace/orders",
    actorId: me,
  });
  if (others.length > 0) {
    void notifyMany(
      others.map((q) => String(q.supplier)),
      {
        type: NotificationType.RFQ,
        title: `"${rfq.title}" went to another supplier`,
        body: "Thanks for quoting. The buyer accepted a different quote.",
        link: `/marketplace/rfq/${rfq.id}`,
      }
    );
  }

  const fresh = (await Rfq.findById(rfq._id)
    .populate("buyer", "name")
    .populate("project", "title areaName"))!;
  return res.json({ data: { rfq: await toRfqDto(fresh, me), orders, notOrdered } });
}
