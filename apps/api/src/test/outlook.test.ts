/**
 * The schedule outlook through the real route: the parties to a build can
 * read it, a stranger can't, and it still answers when the weather service
 * is down. The forecast is replaced by a stub; the sums themselves are tested
 * in services/scheduleOutlook.test.ts.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BidStatus,
  BuildingType,
  MilestoneStatus,
  TenderStatus,
  UserRole,
  addDays,
  dhakaDateKey,
} from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

const getForecast = vi.fn();
vi.mock("../services/weather", () => ({
  getForecast: (...args: unknown[]) => getForecast(...args),
  getWeatherForDate: async () => undefined,
}));

describe("schedule outlook", () => {
  let api: TestApi;
  let contractId: string;
  const today = dhakaDateKey(new Date());
  const who = {} as Record<
    "owner" | "contractor" | "stranger",
    Awaited<ReturnType<TestApi["createUser"]>>
  >;

  beforeAll(async () => {
    api = await startTestApi();
    const { Project } = await import("../models/Project");
    const { Tender } = await import("../models/Tender");
    const { Bid } = await import("../models/Bid");
    const { BuildContract } = await import("../models/BuildContract");
    const { Milestone } = await import("../models/Milestone");

    who.owner = await api.createUser("outlookowner", UserRole.LAND_OWNER);
    who.contractor = await api.createUser("outlookcontractor", UserRole.CONTRACTOR);
    who.stranger = await api.createUser("outlookstranger", UserRole.LAND_OWNER);

    const project = await Project.create({
      owner: who.owner.id,
      title: "House",
      description: "A test house",
      address: "Road 1",
      areaName: "Uttara",
      landAreaKatha: 3,
      buildingType: BuildingType.RESIDENTIAL,
      floors: 4,
      location: { lat: 23.87, lng: 90.39 },
    });
    const tender = await Tender.create({
      project: project._id,
      owner: who.owner.id,
      title: "Tender",
      scope: "Build it",
      deadlineAt: new Date(Date.now() + 7 * 86_400_000),
      items: [{ id: "a", description: "Concrete", unit: "cft", quantity: 100 }],
      status: TenderStatus.AWARDED,
    });
    const bid = await Bid.create({
      tender: tender._id,
      contractor: who.contractor.id,
      lines: [{ itemId: "a", ratePerUnitBdt: 10, amountBdt: 1000 }],
      totalBdt: 1000,
      timelineWeeks: 10,
      validityDays: 30,
      status: BidStatus.AWARDED,
    });
    const contract = await BuildContract.create({
      project: project._id,
      tender: tender._id,
      bid: bid._id,
      client: who.owner.id,
      contractor: who.contractor.id,
      contractSumBdt: 1000,
      timelineWeeks: 10,
    });
    contractId = contract.id;
    await Milestone.create([
      {
        buildContract: contract._id,
        project: project._id,
        order: 1,
        title: "Ground floor slab casting",
        amountPct: 50,
        amountBdt: 500,
        status: MilestoneStatus.FUNDED,
        targetDate: new Date(`${addDays(today, 2)}T06:00:00Z`),
      },
      {
        buildContract: contract._id,
        project: project._id,
        order: 2,
        title: "Brickwork",
        amountPct: 50,
        amountBdt: 500,
        status: MilestoneStatus.PENDING,
        targetDate: new Date(`${addDays(today, 40)}T06:00:00Z`),
      },
    ]);
  });

  afterAll(async () => {
    await api?.stop();
  });

  beforeEach(() => {
    getForecast.mockReset();
  });

  const forecastDay = (offset: number, rainfallMm: number, rainChancePct: number) => ({
    date: addDays(today, offset),
    rainfallMm,
    rainChancePct,
    tempMaxC: 30,
    tempMinC: 24,
    windMaxKph: 10,
    weatherCode: 61,
    description: "Rain",
  });

  it("warns that the slab is due on a wet day, for each party to the build", async () => {
    getForecast.mockResolvedValue([
      forecastDay(0, 0, 10),
      forecastDay(1, 0.4, 20),
      forecastDay(2, 22, 85),
    ]);

    for (const party of [who.owner, who.contractor]) {
      const res = await api.call("GET", `/build/${contractId}/outlook`, party.token);
      expect(res.status).toBe(200);
      const { outlook } = res.body.data;
      expect(outlook).toMatchObject({
        contractStart: today,
        basis: "on-plan",
        plannedHandover: addDays(today, 40),
        daysLate: 0,
        forecastAvailable: true,
        forecastRainDays: 1,
      });
      expect(outlook.stages).toHaveLength(2);
      expect(outlook.risks).toEqual([
        expect.objectContaining({
          title: "Ground floor slab casting",
          date: addDays(today, 2),
          rainChancePct: 85,
          concreteWork: true,
          driestDayBefore: { date: today, rainfallMm: 0 },
        }),
      ]);
    }
    expect(getForecast).toHaveBeenCalledWith(23.87, 90.39, 14);
  });

  it("still answers without the weather", async () => {
    getForecast.mockRejectedValue(new Error("Couldn't reach the weather service"));
    const res = await api.call("GET", `/build/${contractId}/outlook`, who.owner.token);
    expect(res.status).toBe(200);
    expect(res.body.data.outlook).toMatchObject({ forecastAvailable: false, risks: [] });
    expect(res.body.data.outlook.stages).toHaveLength(2);
  });

  it("is hidden from people outside the build", async () => {
    const res = await api.call("GET", `/build/${contractId}/outlook`, who.stranger.token);
    expect(res.status).toBe(404);
    expect((await api.call("GET", "/build/not-an-id/outlook", who.owner.token)).status).toBe(404);
  });
});
