/**
 * The quality logbook through the real routes: only the build's engineer
 * records tests, a failed one holds the stage's tranche, and the engineer's
 * note lifts the hold.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BidStatus,
  BuildingType,
  MilestoneStatus,
  QualityTestKind,
  TenderStatus,
  UserRole,
  dhakaDateKey,
} from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

describe("quality logbook", () => {
  let api: TestApi;
  type Who = Awaited<ReturnType<TestApi["createUser"]>>;
  const who = {} as Record<"owner" | "contractor" | "engineer", Who>;
  let contractId: string;
  let milestoneId: string;
  let projectId: string;
  const today = dhakaDateKey(new Date());

  beforeAll(async () => {
    api = await startTestApi();
    const { Project } = await import("../models/Project");
    const { Tender } = await import("../models/Tender");
    const { Bid } = await import("../models/Bid");
    const { BuildContract } = await import("../models/BuildContract");
    const { Milestone } = await import("../models/Milestone");

    who.owner = await api.createUser("qualityowner", UserRole.LAND_OWNER);
    who.contractor = await api.createUser("qualitycontractor", UserRole.CONTRACTOR);
    who.engineer = await api.createUser("qualityengineer", UserRole.STRUCTURAL_ENGINEER);

    const project = await Project.create({
      owner: who.owner.id,
      title: "House",
      description: "A test house",
      address: "Road 1",
      areaName: "Uttara",
      landAreaKatha: 3,
      buildingType: BuildingType.RESIDENTIAL,
      floors: 4,
    });
    projectId = project.id;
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
      engineer: who.engineer.id,
      contractSumBdt: 1000,
      timelineWeeks: 10,
    });
    contractId = contract.id;
    milestoneId = (
      await Milestone.create({
        buildContract: contract._id,
        project: project._id,
        order: 1,
        title: "First floor slab",
        amountPct: 100,
        amountBdt: 1000,
        // An engineer has passed the work: the next step is the release.
        status: MilestoneStatus.INSPECTION_PASSED,
      })
    ).id;
  });

  afterAll(async () => {
    await api?.stop();
  });

  const cubes = (readings: number[]) => ({
    milestoneId,
    kind: QualityTestKind.STRENGTH_28,
    element: "First floor slab, grid A1-C4",
    testedOn: today,
    readings,
    designStrengthMpa: 25,
  });

  it("lets only the engineer record, and judges the test itself", async () => {
    const byContractor = await api.call(
      "POST",
      `/build/${contractId}/quality`,
      who.contractor.token,
      cubes([26, 27, 26])
    );
    expect(byContractor.status).toBe(403);

    const noSpec = await api.call("POST", `/build/${contractId}/quality`, who.engineer.token, {
      ...cubes([26, 27, 26]),
      designStrengthMpa: undefined,
    });
    expect(noSpec.status).toBe(400);

    const passed = await api.call(
      "POST",
      `/build/${contractId}/quality`,
      who.engineer.token,
      cubes([26, 27, 26])
    );
    expect(passed.status).toBe(201);
    expect(passed.body.data.test).toMatchObject({ passed: true, blocking: false });
  });

  it("holds the tranche on a failed test until the engineer adds a note", async () => {
    const failed = await api.call(
      "POST",
      `/build/${contractId}/quality`,
      who.engineer.token,
      cubes([22, 23, 22])
    );
    expect(failed.body.data.test).toMatchObject({
      passed: false,
      blocking: true,
      milestoneTitle: "First floor slab",
    });
    const testId = failed.body.data.test.id;

    // The build panel shows the stage as held.
    const build = await api.call("GET", `/projects/${projectId}/build`, who.owner.token);
    expect(build.body.data.milestones[0].qualityHold).toBe(true);

    const held = await api.call(
      "POST",
      `/build/${contractId}/milestones/${milestoneId}/release`,
      who.owner.token
    );
    expect(held.status).toBe(409);
    expect(held.body.error.code).toBe("QUALITY_HOLD");

    const tooShort = await api.call(
      "POST",
      `/build/${contractId}/quality/${testId}/resolve`,
      who.engineer.token,
      { note: "ok" }
    );
    expect(tooShort.status).toBe(400);
    const byOwner = await api.call(
      "POST",
      `/build/${contractId}/quality/${testId}/resolve`,
      who.owner.token,
      { note: "Cores taken from the slab tested at 26 MPa, accepted." }
    );
    expect(byOwner.status).toBe(403);

    const resolved = await api.call(
      "POST",
      `/build/${contractId}/quality/${testId}/resolve`,
      who.engineer.token,
      { note: "Cores taken from the slab tested at 26 MPa, accepted." }
    );
    expect(resolved.body.data.test).toMatchObject({ passed: false, blocking: false });
    expect(resolved.body.data.test.resolution.note).toContain("Cores taken");

    const released = await api.call(
      "POST",
      `/build/${contractId}/milestones/${milestoneId}/release`,
      who.owner.token
    );
    expect(released.status).toBe(200);
  });

  it("shows the logbook to everyone on the build", async () => {
    const list = await api.call("GET", `/build/${contractId}/quality`, who.contractor.token);
    expect(list.status).toBe(200);
    expect(list.body.data.tests).toHaveLength(2);
  });
});
