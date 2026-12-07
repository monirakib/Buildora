import { CostComponentKind, ProductCategory } from "@buildora/shared";

// Turns a floor area into a shopping list, using the same tables the cost
// estimate uses: BoqRate says how much work a square foot needs and what it
// costs, RateComposition says which share of that cost is which material.

/** Groups that are really many different items, so money can't become one count. */
const MIXED_GROUPS: ProductCategory[] = [
  ProductCategory.ELECTRICAL,
  ProductCategory.PLUMBING,
  ProductCategory.OTHER,
];

interface Rate {
  _id: unknown;
  quantityPerSqft: number;
  ratePerUnitBdt: number;
}

interface Composition {
  boqRate: unknown;
  components: {
    kind: CostComponentKind;
    category?: ProductCategory | null;
    fraction: number;
    baselinePriceBdt?: number | null;
    baselineUnit?: string | null;
  }[];
}

export interface MaterialNeed {
  category: ProductCategory;
  quantity?: number;
  unit?: string;
  budgetBdt: number;
}

/**
 * Adds up each material across every BOQ line that uses it.
 *
 * A material's money is its share of the line (area × quantity per sqft × rate ×
 * fraction). Dividing that money by the price the rate was built on
 * (`baselinePriceBdt`) gives the physical quantity, so today's market prices
 * don't change how many bags the building needs.
 */
export function materialNeeds(
  builtAreaSqft: number,
  rates: Rate[],
  compositions: Composition[]
): MaterialNeed[] {
  const byRate = new Map(compositions.map((c) => [String(c.boqRate), c.components]));
  const totals = new Map<
    ProductCategory,
    { budget: number; quantity: number; unit?: string; countable: boolean }
  >();

  for (const rate of rates) {
    const lineCost = builtAreaSqft * rate.quantityPerSqft * rate.ratePerUnitBdt;
    for (const part of byRate.get(String(rate._id)) ?? []) {
      if (part.kind !== CostComponentKind.MATERIAL || !part.category) continue;
      const money = lineCost * part.fraction;
      if (money <= 0) continue;

      const total = totals.get(part.category) ?? {
        budget: 0,
        quantity: 0,
        countable: !MIXED_GROUPS.includes(part.category),
      };
      total.budget += money;

      // One missing price, or two different units, and the count would be wrong.
      const { baselinePriceBdt: price, baselineUnit: unit } = part;
      if (!price || !unit || (total.unit && total.unit !== unit)) total.countable = false;
      else {
        total.unit = unit;
        total.quantity += money / price;
      }
      totals.set(part.category, total);
    }
  }

  return [...totals]
    .map(([category, total]) => ({
      category,
      budgetBdt: Math.round(total.budget),
      ...(total.countable ? { quantity: Math.ceil(total.quantity), unit: total.unit } : {}),
    }))
    .sort((a, b) => b.budgetBdt - a.budgetBdt);
}

/** The different ways suppliers write the same unit. */
const UNIT_NAMES: Record<string, string> = {
  bags: "bag",
  pc: "nos",
  pcs: "nos",
  piece: "nos",
  pieces: "nos",
  sqft: "sft",
  "sq ft": "sft",
  l: "litre",
  ltr: "litre",
  liter: "litre",
  litres: "litre",
  liters: "litre",
};

/**
 * How much of `materialUnit` one of the supplier's units holds, or null when it
 * can't be told. "1000 pcs" of bricks holds 1000 nos; "ton" of rod holds 1000 kg.
 */
export function unitsPer(supplierUnit: string, materialUnit: string): number | null {
  const text = supplierUnit.toLowerCase().replace(/,/g, "").trim();
  // "50kg bag" is still one bag.
  if (materialUnit === "bag" && /\bbags?$/.test(text)) return 1;

  // An optional count in front, then the unit's name.
  const match = /^(\d+(?:\.\d+)?)?\s*(.+)$/.exec(text);
  if (!match) return null;
  const count = match[1] ? Number(match[1]) : 1;
  const name = UNIT_NAMES[match[2]!] ?? match[2];

  if (name === materialUnit) return count;
  if (materialUnit === "kg" && (name === "ton" || name === "tonne")) return count * 1000;
  return null;
}
