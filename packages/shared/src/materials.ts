import type { ProductCategory } from "./enums";
import type { Product } from "./types";

/** A listing that could supply one material. */
export interface MaterialOffer {
  product: Product;
  /**
   * How many of the supplier's own units cover what the drawing needs. Missing
   * when their unit can't be converted ("bucket", "set"), so the buyer types it.
   */
  suggestedQuantity?: number;
}

/** One kind of material the drawn building calls for. */
export interface MaterialLine {
  category: ProductCategory;
  /**
   * How much of it, in `unit`. Missing for mixed groups such as plumbing, where
   * pipes and basins can't be added up into one count.
   */
  quantity?: number;
  unit?: string;
  /** What the bill of quantities allows for this material. */
  budgetBdt: number;
  /** Matching listings, cheapest first. */
  offers: MaterialOffer[];
}

export interface DesignMaterials {
  /** Total floor area of the drawing the figures come from; 0 means nothing is drawn. */
  builtAreaSqft: number;
  lines: MaterialLine[];
}
