import type { Request, Response } from "express";
import { floorAreaSqft, type DesignMaterials } from "@buildora/shared";
import { BoqRate } from "../models/BoqRate";
import { FloorPlan } from "../models/FloorPlan";
import { Product } from "../models/Product";
import { RateComposition } from "../models/RateComposition";
import { materialNeeds, unitsPer } from "../services/materials";
import { canViewPlans } from "./floorplans.controller";
import { sellerSelect, toProduct } from "./marketplace.controller";
import { findProjectOr404 } from "./projects.controller";

/** Enough to compare sellers without turning the card into the whole catalogue. */
const OFFERS_PER_MATERIAL = 4;

/**
 * GET /api/projects/:id/materials — what the drawn building needs, with the
 * marketplace listings that could supply each material. Read-only: buying goes
 * through the ordinary cart.
 */
export async function getDesignMaterials(req: Request, res: Response) {
  const project = await findProjectOr404(req.params.id, res);
  if (!project) return;
  if (!canViewPlans(project, req.auth!)) {
    return res.status(404).json({ error: { message: "Project not found" } });
  }

  const [plans, rates, compositions] = await Promise.all([
    FloorPlan.find({ project: project._id }),
    BoqRate.find({ active: true }),
    RateComposition.find().lean(),
  ]);
  const builtAreaSqft = plans.reduce((sum, p) => sum + floorAreaSqft(p.rooms), 0);
  const needs = materialNeeds(builtAreaSqft, rates, compositions);

  const lines = await Promise.all(
    needs.map(async (need) => {
      const products = await Product.find({ category: need.category, isActive: true })
        .populate("seller", sellerSelect)
        .sort({ priceBdt: 1 });

      const offers = products.map((doc) => {
        const holds = need.unit ? unitsPer(doc.unit, need.unit) : null;
        return {
          product: toProduct(doc),
          suggestedQuantity: holds && need.quantity ? Math.ceil(need.quantity / holds) : undefined,
        };
      });

      // Prices in different units can't be ranked, so listings we can convert
      // come first, ordered by what the whole quantity would cost.
      offers.sort((a, b) => {
        const cost = (o: (typeof offers)[number]) =>
          o.suggestedQuantity ? o.suggestedQuantity * o.product.priceBdt : Infinity;
        return cost(a) === cost(b) ? 0 : cost(a) - cost(b);
      });

      return { ...need, offers: offers.slice(0, OFFERS_PER_MATERIAL) };
    })
  );

  const data: DesignMaterials = { builtAreaSqft: Math.round(builtAreaSqft), lines };
  res.json({ data });
}
