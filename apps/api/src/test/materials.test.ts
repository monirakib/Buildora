/**
 * "Buy this design": the material list comes from the drawn floor area, the
 * quantities are matched to what suppliers actually sell, and only the people
 * on the project can read it.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BuildingType, CostComponentKind, ProductCategory, UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

let api: TestApi;
type User = Awaited<ReturnType<TestApi["createUser"]>>;
let owner: User;
let architect: User;
let stranger: User;
let projectId = "";
let unitsPer: typeof import("../services/materials").unitsPer;

beforeAll(async () => {
  api = await startTestApi();
  ({ unitsPer } = await import("../services/materials"));
  const { Project } = await import("../models/Project");
  const { BoqRate } = await import("../models/BoqRate");
  const { RateComposition } = await import("../models/RateComposition");
  const { Product } = await import("../models/Product");

  owner = await api.createUser("owner", UserRole.LAND_OWNER);
  architect = await api.createUser("architect", UserRole.ARCHITECT);
  stranger = await api.createUser("stranger", UserRole.LAND_OWNER);
  const supplier = await api.createUser("supplier", UserRole.SUPPLIER);

  const rate = await BoqRate.create({
    description: "Everything",
    category: "All work",
    unit: "sqft",
    quantityPerSqft: 1,
    ratePerUnitBdt: 1000,
  });
  // So 1 sqft = 1000 BDT: half bricks at 10 each, a fifth plumbing, the rest labour.
  await RateComposition.create({
    boqRate: rate._id,
    rateDescription: rate.description,
    components: [
      {
        kind: CostComponentKind.MATERIAL,
        category: ProductCategory.BRICKS,
        label: "bricks",
        fraction: 0.5,
        baselinePriceBdt: 10,
        baselineUnit: "nos",
      },
      {
        kind: CostComponentKind.MATERIAL,
        category: ProductCategory.PLUMBING,
        label: "pipes and sanitary ware",
        fraction: 0.2,
        baselinePriceBdt: 55,
        baselineUnit: "ft",
      },
      { kind: CostComponentKind.LABOUR, label: "labour", fraction: 0.3 },
    ],
  });

  const listing = { seller: supplier.id, category: ProductCategory.BRICKS };
  await Product.create([
    // Cheapest sticker price, but the dearest way to buy 5,000 bricks.
    { ...listing, name: "Single bricks", unit: "piece", priceBdt: 14 },
    { ...listing, name: "Pallet bricks", unit: "1000 pcs", priceBdt: 12_000 },
    { ...listing, name: "Mystery bricks", unit: "truck", priceBdt: 1 },
    { ...listing, name: "Withdrawn bricks", unit: "piece", priceBdt: 1, isActive: false },
  ]);

  const project = await Project.create({
    owner: owner.id,
    architect: architect.id,
    title: "House",
    description: "A test house",
    address: "Road 1",
    areaName: "Uttara",
    landAreaKatha: 3,
    buildingType: BuildingType.RESIDENTIAL,
    floors: 1,
  });
  projectId = project.id;
}, 120_000);

afterAll(async () => {
  await api?.stop();
});

const materials = (user: User) => api.call("GET", `/projects/${projectId}/materials`, user.token);

describe("unit conversion", () => {
  it("reads the ways suppliers write units", () => {
    expect(unitsPer("1000 pcs", "nos")).toBe(1000);
    expect(unitsPer("1,000 pcs", "nos")).toBe(1000);
    expect(unitsPer("piece", "nos")).toBe(1);
    expect(unitsPer("ton", "kg")).toBe(1000);
    expect(unitsPer("sqft", "sft")).toBe(1);
    expect(unitsPer("50kg bag", "bag")).toBe(1);
    expect(unitsPer("18 litre", "litre")).toBe(18);
  });

  it("gives up rather than guessing", () => {
    expect(unitsPer("bucket", "litre")).toBeNull();
    expect(unitsPer("set", "sft")).toBeNull();
    expect(unitsPer("piece", "sft")).toBeNull();
  });
});

describe("GET /projects/:id/materials", () => {
  it("lists nothing before anything is drawn", async () => {
    const res = await materials(owner);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ builtAreaSqft: 0, lines: [] });
  });

  it("turns the drawn area into quantities and matching listings", async () => {
    // A 10 ft x 10 ft room: 100 sqft.
    const saved = await api.call("PUT", `/projects/${projectId}/floor-plans/0`, architect.token, {
      walls: [],
      openings: [],
      gridStepFt: 1,
      rooms: [
        {
          id: "r1",
          name: "Room",
          points: [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
            { x: 10, y: 10 },
            { x: 0, y: 10 },
          ],
        },
      ],
    });
    expect(saved.status).toBe(200);

    const res = await materials(owner);
    expect(res.body.data.builtAreaSqft).toBe(100);
    const [bricks, plumbing] = res.body.data.lines;

    // 100 sqft x 1000 BDT x 0.5 = 50,000 BDT of bricks at 10 each.
    expect(bricks).toMatchObject({ category: "BRICKS", quantity: 5000, unit: "nos" });
    expect(bricks.offers.map((o: any) => [o.product.name, o.suggestedQuantity])).toEqual([
      ["Pallet bricks", 5],
      ["Single bricks", 5000],
      ["Mystery bricks", undefined],
    ]);

    // A mixed group is given as money only.
    expect(plumbing).toMatchObject({ category: "PLUMBING", budgetBdt: 20_000, offers: [] });
    expect(plumbing.quantity).toBeUndefined();
  });

  it("is closed to people outside the project", async () => {
    expect((await materials(stranger)).status).toBe(404);
    expect((await api.call("GET", `/projects/${projectId}/materials`)).status).toBe(401);
  });
});
