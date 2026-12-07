/** Long lists arrive a page at a time, with nothing skipped or repeated. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Types } from "mongoose";
import {
  BuildContractStatus,
  BuildingType,
  DisputeScope,
  DisputeStatus,
  MeetingMode,
  ProjectStatus,
  ProposalStatus,
  StructuralStatus,
  UserRole,
} from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

let api: TestApi;
let owner: Awaited<ReturnType<TestApi["createUser"]>>;

beforeAll(async () => {
  api = await startTestApi();
  const { MarketOrder } = await import("../models/MarketOrder");
  owner = await api.createUser("owner", UserRole.LAND_OWNER);
  const supplier = await api.createUser("supplier", UserRole.SUPPLIER);

  // All created in the same instant, the hardest case for stable ordering.
  const createdAt = new Date();
  await MarketOrder.collection.insertMany(
    Array.from({ length: 23 }, () => ({
      buyer: owner.id,
      seller: supplier.id,
      product: new Types.ObjectId(),
      productSnapshot: { name: "Cement", unit: "bag", priceBdt: 500 },
      quantity: 1,
      totalBdt: 500,
      status: "PLACED",
      deliveryAddress: "Road 1",
      phone: "01700000000",
      createdAt,
      updatedAt: createdAt,
    }))
  );
}, 120_000);

afterAll(async () => {
  await api?.stop();
});

async function orders(query: string) {
  const res = await api.call("GET", `/marketplace/orders${query}`, owner.token);
  expect(res.status).toBe(200);
  return {
    ids: res.body.data.orders.map((o: { id: string }) => o.id) as string[],
    hasMore: res.body.data.hasMore as boolean,
  };
}

describe("paged lists", () => {
  it("returns 20, then the rest, without overlap", async () => {
    const first = await orders("");
    const second = await orders("?page=2");

    expect([first.ids.length, first.hasMore]).toEqual([20, true]);
    expect([second.ids.length, second.hasMore]).toEqual([3, false]);
    expect(new Set([...first.ids, ...second.ids]).size).toBe(23);
  });

  it("copes with odd page values", async () => {
    expect((await orders("?page=-5&pageSize=5000")).ids).toHaveLength(23);
    expect((await orders("?page=abc&pageSize=2.5")).ids).toHaveLength(2);
    expect((await orders("?page=99")).ids).toHaveLength(0);
  });
});

type User = Awaited<ReturnType<TestApi["createUser"]>>;

/** A saved project belonging to the test's land owner. */
async function newProject() {
  const { Project } = await import("../models/Project");
  return Project.create({
    owner: owner.id,
    title: "Test house",
    description: "A two storey house",
    address: "Road 1",
    areaName: "Uttara",
    landAreaKatha: 3,
    buildingType: BuildingType.RESIDENTIAL,
    floors: 2,
    status: ProjectStatus.BRIEF_POSTED,
  });
}

async function get(path: string, user: User) {
  const res = await api.call("GET", path, user.token);
  expect(res.status, res.text).toBe(200);
  return res.body.data;
}

describe("lists where open work must not hide behind Load more", () => {
  let architect: User;
  let engineer: User;

  beforeAll(async () => {
    architect = await api.createUser("architect", UserRole.ARCHITECT);
    engineer = await api.createUser("engineer", UserRole.STRUCTURAL_ENGINEER);
  });

  it("meetings: every upcoming one first, then past ones newest first", async () => {
    const { Meeting } = await import("../models/Meeting");
    const days = [-3, -2, -1, 1, 2, 3];
    const start = (day: number) => new Date(Date.now() + day * 86_400_000);
    await Meeting.create(
      days.map((day) => ({
        landOwner: owner.id,
        architect: architect.id,
        mode: MeetingMode.ONLINE,
        startAt: start(day),
        endAt: new Date(start(day).getTime() + 3_600_000),
      }))
    );
    const when = (m: { startAt: string }) =>
      Math.round((Date.parse(m.startAt) - Date.now()) / 86_400_000);

    const first = await get("/meetings?pageSize=2", owner);
    expect(first.meetings.map(when)).toEqual([1, 2, 3, -1, -2]);
    expect(first.hasMore).toBe(true);
    const second = await get("/meetings?pageSize=2&page=2", owner);
    expect(second.meetings.map(when)).toEqual([-3]);
    expect(second.hasMore).toBe(false);
  });

  it("structural jobs: open ones on page 1, money totalled over every page", async () => {
    const { StructuralEngagement } = await import("../models/StructuralEngagement");
    for (const released of [1000, 2000, 3000, undefined]) {
      await StructuralEngagement.create({
        project: (await newProject())._id,
        client: owner.id,
        engineer: engineer.id,
        feeBdt: 5000,
        status: released ? StructuralStatus.COMPLETED : StructuralStatus.AWAITING_ESCROW,
        releasedToEngineerBdt: released,
      });
    }

    const first = await get("/structural/mine?pageSize=2", engineer);
    expect(first.engagements.map((e: { status: string }) => e.status)).toEqual([
      StructuralStatus.AWAITING_ESCROW,
      StructuralStatus.COMPLETED,
      StructuralStatus.COMPLETED,
    ]);
    expect([first.hasMore, first.releasedToMeBdt]).toEqual([true, 6000]);
    const second = await get("/structural/mine?pageSize=2&page=2", engineer);
    expect([second.engagements.length, second.hasMore]).toEqual([1, false]);
  });

  it("build contracts and disputes: the live ones are always on page 1", async () => {
    const { BuildContract } = await import("../models/BuildContract");
    const { Dispute } = await import("../models/Dispute");
    const project = await newProject();
    const { ACTIVE, COMPLETED } = BuildContractStatus;
    // The active one is the oldest, so plain newest-first paging would bury it.
    // (A project has one build contract, so each of these gets its own.)
    for (const status of [ACTIVE, COMPLETED, COMPLETED]) {
      await BuildContract.create({
        project: (await newProject())._id,
        tender: new Types.ObjectId(),
        bid: new Types.ObjectId(),
        client: owner.id,
        contractor: engineer.id,
        contractSumBdt: 100000,
        timelineWeeks: 10,
        status,
      });
    }
    for (const status of [DisputeStatus.OPEN, DisputeStatus.RESOLVED, DisputeStatus.WITHDRAWN]) {
      await Dispute.create({
        project: project._id,
        scope: DisputeScope.STRUCTURAL,
        target: new Types.ObjectId(),
        targetLabel: "Drawings",
        raisedBy: owner.id,
        against: engineer.id,
        reason: "Not delivered",
        status,
      });
    }
    const statuses = (list: { status: string }[]) => list.map((item) => item.status);

    const build = await get("/build/mine?pageSize=1", owner);
    expect(statuses(build.contracts)).toEqual([ACTIVE, COMPLETED]);
    expect(build.hasMore).toBe(true);

    const disputes = await get(`/projects/${project._id}/disputes?pageSize=1`, owner);
    expect(statuses(disputes.disputes)).toEqual([DisputeStatus.OPEN, DisputeStatus.WITHDRAWN]);
    expect(disputes.hasMore).toBe(true);
  });

  it("site diary and proposals: totals cover the pages not shown", async () => {
    const { SiteDiaryEntry } = await import("../models/SiteDiaryEntry");
    const { Proposal } = await import("../models/Proposal");
    const project = await newProject();
    await SiteDiaryEntry.create(
      ["2026-01-01", "2026-01-02", "2026-01-03"].map((date) => ({
        project: project._id,
        author: owner.id,
        date,
        workDone: "Foundation work",
      }))
    );
    for (const [who, status] of [
      [architect, ProposalStatus.WITHDRAWN],
      [architect, ProposalStatus.PENDING],
      [engineer, ProposalStatus.PENDING],
    ] as const) {
      await Proposal.create({
        project: project._id,
        architect: who.id,
        status,
        coverLetter: "I would like to design this house for you.",
        conceptFeeBdt: 800,
        designFeeBdt: 150000,
      });
    }

    const diary = await get(`/projects/${project._id}/diary?pageSize=2`, owner);
    expect(diary.entries.map((e: { date: string }) => e.date)).toEqual([
      "2026-01-03",
      "2026-01-02",
    ]);
    expect([diary.hasMore, diary.summary.entryCount]).toEqual([true, 3]);

    const proposals = await get(`/projects/${project._id}/proposals?pageSize=1`, owner);
    expect([proposals.proposals.length, proposals.hasMore, proposals.pendingCount]).toEqual([
      1,
      true,
      2,
    ]);
  });
});
