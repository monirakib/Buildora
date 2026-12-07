/**
 * The cost figure the design studio shows: it follows the drawing, only the
 * people on the project can read it, and it never gives away a sealed bid.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BidStatus, BuildingType, EstimateTier, TenderStatus, UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

let api: TestApi;
type User = Awaited<ReturnType<TestApi["createUser"]>>;
let owner: User;
let architect: User;
let stranger: User;
let contractor: User;
let projectId = "";

async function loadModels() {
  return {
    ...(await import("../models/Project")),
    ...(await import("../models/BoqRate")),
    ...(await import("../models/Tender")),
    ...(await import("../models/Bid")),
  };
}
let db: Awaited<ReturnType<typeof loadModels>>;

beforeAll(async () => {
  api = await startTestApi();
  db = await loadModels();
  owner = await api.createUser("owner", UserRole.LAND_OWNER);
  architect = await api.createUser("architect", UserRole.ARCHITECT);
  stranger = await api.createUser("stranger", UserRole.ARCHITECT);
  contractor = await api.createUser("contractor", UserRole.CONTRACTOR);

  await db.BoqRate.create({
    description: "Everything",
    category: "All work",
    unit: "sqft",
    quantityPerSqft: 1,
    ratePerUnitBdt: 3000,
  });
  const project = await db.Project.create({
    owner: owner.id,
    architect: architect.id,
    title: "House",
    description: "A test house",
    address: "Road 1",
    areaName: "Uttara",
    landAreaKatha: 3,
    buildingType: BuildingType.RESIDENTIAL,
    floors: 2,
    budgetMaxBdt: 5_000_000,
  });
  projectId = project.id;
}, 120_000);

afterAll(async () => {
  await api?.stop();
});

const latest = (user: User) =>
  api.call("GET", `/projects/${projectId}/estimate/latest`, user.token);

/** Saves a floor holding one room of the given size, in feet. */
const draw = (width: number, depth: number) =>
  api.call("PUT", `/projects/${projectId}/floor-plans/0`, architect.token, {
    walls: [],
    openings: [],
    rooms: [
      {
        id: "r1",
        name: "Room",
        points: [
          { x: 0, y: 0 },
          { x: width, y: 0 },
          { x: width, y: depth },
          { x: 0, y: depth },
        ],
      },
    ],
    gridStepFt: 1,
  });

describe("the live cost estimate", () => {
  it("starts from the plot, then follows what is drawn", async () => {
    const before = await latest(architect);
    expect(before.status, before.text).toBe(200);
    expect(before.body.data.estimate.tier).toBe(EstimateTier.PLOT_ONLY);
    expect(before.body.data.estimate.budgetMaxBdt).toBe(5_000_000);

    expect((await draw(30, 40)).status).toBe(200);
    const small = (await latest(owner)).body.data.estimate;
    expect([small.tier, small.areaSqft, small.totalBdt]).toEqual([
      EstimateTier.FLOOR_PLAN,
      1200,
      3_600_000,
    ]);

    await draw(40, 50);
    expect((await latest(architect)).body.data.estimate.totalBdt).toBe(6_000_000);
  });

  it("is hidden from someone who isn't on the project", async () => {
    expect((await latest(stranger)).status).toBe(404);
    expect((await latest(contractor)).status).toBe(404);
  });

  it("does not use bids while they are sealed", async () => {
    const item = { id: "a", description: "Concrete", unit: "cft", quantity: 100 };
    const tender = await db.Tender.create({
      project: projectId,
      owner: owner.id,
      title: "Tender",
      scope: "Build it",
      deadlineAt: new Date(Date.now() + 7 * 86_400_000),
      items: [item],
      status: TenderStatus.DRAFT,
    });
    // A draft with no prices yet must not wipe out the floor-plan figure.
    expect((await latest(owner)).body.data.estimate.tier).toBe(EstimateTier.FLOOR_PLAN);

    await db.Tender.updateOne(
      { _id: tender._id },
      { status: TenderStatus.OPEN, items: [{ ...item, guideRateBdt: 500 }] }
    );
    await db.Bid.create({
      tender: tender._id,
      contractor: contractor.id,
      lines: [{ itemId: "a", ratePerUnitBdt: 777, amountBdt: 77_700 }],
      totalBdt: 77_700,
      timelineWeeks: 10,
      validityDays: 30,
      status: BidStatus.SUBMITTED,
    });

    const sealed = (await latest(owner)).body.data.estimate;
    expect([sealed.tier, sealed.totalBdt]).toEqual([EstimateTier.BOQ, 50_000]);

    await db.Tender.updateOne({ _id: tender._id }, { status: TenderStatus.CLOSED });
    const opened = (await latest(owner)).body.data.estimate;
    expect([opened.tier, opened.totalBdt]).toEqual([EstimateTier.BID_BACKED, 77_700]);
  });
});
