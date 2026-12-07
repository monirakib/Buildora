/**
 * Double submissions: the same request arriving several times at once (a double
 * click, a retry on a slow connection) must take effect only once.
 *
 * Each test sends identical requests in parallel against the real API and then
 * counts what actually landed in the database.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BidStatus,
  BuildingType,
  ChangeOrderStatus,
  ContractStatus,
  DeliverableKind,
  DeliverableStatus,
  DisputeResolution,
  DisputeScope,
  MilestoneStatus,
  PaymentKind,
  PaymentMethod,
  ProductCategory,
  ProjectStatus,
  ProposalStatus,
  StructuralStatus,
  TenderStatus,
  UserRole,
} from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

let api: TestApi;
type Name = "owner" | "architect" | "architect2" | "engineer" | "contractor" | "supplier" | "admin";
const who = {} as Record<Name, Awaited<ReturnType<TestApi["createUser"]>>>;
let db: Awaited<ReturnType<typeof loadModels>>;

async function loadModels() {
  return {
    ...(await import("../models/Project")),
    ...(await import("../models/Proposal")),
    ...(await import("../models/Contract")),
    ...(await import("../models/StructuralEngagement")),
    ...(await import("../models/Tender")),
    ...(await import("../models/Bid")),
    ...(await import("../models/BuildContract")),
    ...(await import("../models/Milestone")),
    ...(await import("../models/ChangeOrder")),
    ...(await import("../models/Dispute")),
    ...(await import("../models/Product")),
    ...(await import("../models/Cart")),
    ...(await import("../models/MarketOrder")),
  };
}

beforeAll(async () => {
  api = await startTestApi();
  db = await loadModels();
  who.owner = await api.createUser("owner", UserRole.LAND_OWNER);
  who.architect = await api.createUser("architect", UserRole.ARCHITECT);
  who.architect2 = await api.createUser("architect2", UserRole.ARCHITECT);
  who.engineer = await api.createUser("engineer", UserRole.STRUCTURAL_ENGINEER);
  who.contractor = await api.createUser("contractor", UserRole.CONTRACTOR);
  who.supplier = await api.createUser("supplier", UserRole.SUPPLIER);
  who.admin = await api.createUser("supervisor", UserRole.ADMIN);
}, 120_000);

afterAll(async () => {
  await api?.stop();
});

const TIMES = 5;

/** Sends the same request TIMES times at once and returns the status codes. */
async function burst(user: Name, path: string, body?: object) {
  const results = await Promise.all(
    Array.from({ length: TIMES }, () => api.call("POST", path, who[user].token, body))
  );
  return results.map((r) => r.status);
}

const succeeded = (statuses: number[]) => statuses.filter((s) => s < 300).length;

const kinds = (payments: { kind: string }[], kind: PaymentKind) =>
  payments.filter((p) => p.kind === kind).length;

const PAYMENT = { method: PaymentMethod.BKASH, reference: "TRX12345" };
const FILE_URL = "https://res.cloudinary.com/demo/image/upload/file.pdf";

function newProject(extra: object = {}) {
  return db.Project.create({
    owner: who.owner.id,
    title: "House",
    description: "A test house",
    address: "Road 1",
    areaName: "Uttara",
    landAreaKatha: 3,
    buildingType: BuildingType.RESIDENTIAL,
    floors: 4,
    ...extra,
  });
}

async function newContract(status: ContractStatus, extra: object = {}) {
  const project = await newProject({ architect: who.architect.id });
  return db.Contract.create({
    project: project._id,
    client: who.owner.id,
    architect: who.architect.id,
    conceptFeeBdt: 1000,
    designFeeBdt: 50_000,
    status,
    ...extra,
  });
}

async function newEngagement(status: StructuralStatus, extra: object = {}) {
  const project = await newProject({ engineer: who.engineer.id });
  return db.StructuralEngagement.create({
    project: project._id,
    client: who.owner.id,
    engineer: who.engineer.id,
    feeBdt: 20_000,
    status,
    ...extra,
  });
}

async function newTender(status: TenderStatus) {
  const project = await newProject();
  const tender = await db.Tender.create({
    project: project._id,
    owner: who.owner.id,
    title: "Tender",
    scope: "Build it",
    deadlineAt: new Date(Date.now() + 7 * 86_400_000),
    items: [{ id: "a", description: "Concrete", unit: "cft", quantity: 100 }],
    status,
  });
  return { project, tender };
}

/** A build contract with two milestones of 600 and 400 taka. */
async function newBuild(first: MilestoneStatus, second = first) {
  const { project, tender } = await newTender(TenderStatus.AWARDED);
  const bid = await db.Bid.create({
    tender: tender._id,
    contractor: who.contractor.id,
    lines: [{ itemId: "a", ratePerUnitBdt: 10, amountBdt: 1000 }],
    totalBdt: 1000,
    timelineWeeks: 10,
    validityDays: 30,
    status: BidStatus.AWARDED,
  });
  const contract = await db.BuildContract.create({
    project: project._id,
    tender: tender._id,
    bid: bid._id,
    client: who.owner.id,
    contractor: who.contractor.id,
    contractSumBdt: 1000,
    timelineWeeks: 10,
  });
  const stage = (order: number, amountBdt: number, status: MilestoneStatus) =>
    db.Milestone.create({
      buildContract: contract._id,
      project: project._id,
      order,
      title: `Stage ${order}`,
      amountPct: amountBdt / 10,
      amountBdt,
      status,
    });
  const milestones = [await stage(1, 600, first), await stage(2, 400, second)] as const;
  return { project, contract, milestones };
}

/** The saved build contract, and whether its tamper-evidence seal still matches. */
async function reload(contractId: unknown) {
  const contract = (await db.BuildContract.findById(contractId))!;
  return { contract, seal: contract.integrityVerdict() };
}

describe("orders", () => {
  it("checks a cart out once", async () => {
    const product = await db.Product.create({
      seller: who.supplier.id,
      name: "Cement",
      category: ProductCategory.CEMENT,
      unit: "bag",
      priceBdt: 500,
    });
    await db.Cart.create({ user: who.owner.id, items: [{ product: product._id, quantity: 3 }] });

    const statuses = await burst("owner", "/marketplace/cart/checkout", {
      deliveryAddress: "Road 1, Uttara",
      phone: "01700000000",
    });

    expect(succeeded(statuses)).toBe(1);
    expect(await db.MarketOrder.countDocuments({ product: product._id })).toBe(1);
  });
});

describe("bids and proposals", () => {
  it("keeps one bid per contractor", async () => {
    const { tender } = await newTender(TenderStatus.OPEN);
    const statuses = await burst("contractor", `/tenders/${tender.id}/bids`, {
      lines: [{ itemId: "a", ratePerUnitBdt: 12 }],
      timelineWeeks: 12,
      validityDays: 30,
      coverLetter: "We can build this to your schedule.",
    });

    expect(statuses.every((s) => s < 500)).toBe(true);
    expect(await db.Bid.countDocuments({ tender: tender._id })).toBe(1);
  });

  it("keeps one live proposal per architect", async () => {
    const project = await newProject({ status: ProjectStatus.BRIEF_POSTED });
    const statuses = await burst("architect", `/projects/${project.id}/proposals`, {
      coverLetter: "I have designed several houses like this one.",
      conceptFeeBdt: 800,
      designFeeBdt: 50_000,
      timelineWeeks: 8,
    });

    expect(statuses.every((s) => s < 500)).toBe(true);
    expect(succeeded(statuses)).toBe(1);
    expect(await db.Proposal.countDocuments({ project: project._id })).toBe(1);
  });

  it("engages one architect when two proposals are accepted at once", async () => {
    const project = await newProject({ status: ProjectStatus.BRIEF_POSTED });
    const proposals = await Promise.all(
      [who.architect, who.architect2].map((a) =>
        db.Proposal.create({
          project: project._id,
          architect: a.id,
          coverLetter: "I would like to design this",
          conceptFeeBdt: 1000,
          designFeeBdt: 50_000,
          status: ProposalStatus.PENDING,
        })
      )
    );

    const results = await Promise.all(
      proposals.map((p) => api.call("POST", `/proposals/${p.id}/accept`, who.owner.token))
    );

    expect(succeeded(results.map((r) => r.status))).toBe(1);
    expect(await db.Contract.countDocuments({ project: project._id })).toBe(1);
    expect(
      await db.Proposal.countDocuments({ project: project._id, status: ProposalStatus.ACCEPTED })
    ).toBe(1);
  });

  it("awards a tender once", async () => {
    const { project, tender } = await newTender(TenderStatus.CLOSED);
    const bid = await db.Bid.create({
      tender: tender._id,
      contractor: who.contractor.id,
      lines: [{ itemId: "a", ratePerUnitBdt: 10, amountBdt: 1000 }],
      totalBdt: 1000,
      timelineWeeks: 10,
      validityDays: 30,
      status: BidStatus.SUBMITTED,
    });

    const statuses = await burst("owner", `/bids/${bid.id}/award`);

    expect(succeeded(statuses)).toBe(1);
    expect(statuses.every((s) => s < 500)).toBe(true);
    expect(await db.BuildContract.countDocuments({ project: project._id })).toBe(1);
  });
});

describe("design and structural money", () => {
  it("records the concept fee once", async () => {
    const contract = await newContract(ContractStatus.AWAITING_CONCEPT_FEE);
    const statuses = await burst("owner", `/contracts/${contract.id}/pay-concept-fee`, PAYMENT);

    expect(succeeded(statuses)).toBe(1);
    const saved = (await db.Contract.findById(contract._id))!;
    expect(kinds(saved.payments, PaymentKind.CONCEPT_FEE)).toBe(1);
  });

  it("records the design escrow deposit once", async () => {
    const contract = await newContract(ContractStatus.AWAITING_ESCROW);
    const statuses = await burst("owner", `/contracts/${contract.id}/fund-escrow`, PAYMENT);

    expect(succeeded(statuses)).toBe(1);
    const saved = (await db.Contract.findById(contract._id))!;
    expect(kinds(saved.payments, PaymentKind.ESCROW_DEPOSIT)).toBe(1);
  });

  it("releases the design fee once", async () => {
    const contract = await newContract(ContractStatus.DESIGN_IN_PROGRESS, {
      payments: [{ kind: PaymentKind.ESCROW_DEPOSIT, amountBdt: 50_000, at: new Date() }],
      deliverables: [
        {
          kind: DeliverableKind.DESIGN,
          title: "Full design",
          status: DeliverableStatus.PENDING_REVIEW,
          submittedAt: new Date(),
        },
      ],
    });

    const statuses = await burst("owner", `/contracts/${contract.id}/deliverables/0/decide`, {
      action: "approve",
    });

    expect(succeeded(statuses)).toBe(1);
    const saved = (await db.Contract.findById(contract._id))!;
    expect(kinds(saved.payments, PaymentKind.ESCROW_RELEASE)).toBe(1);
  });

  it("records the structural escrow deposit once", async () => {
    const engagement = await newEngagement(StructuralStatus.AWAITING_ESCROW);
    const statuses = await burst("owner", `/structural/${engagement.id}/escrow`, PAYMENT);

    expect(succeeded(statuses)).toBe(1);
    const saved = (await db.StructuralEngagement.findById(engagement._id))!;
    expect(kinds(saved.payments, PaymentKind.ESCROW_DEPOSIT)).toBe(1);
  });

  it("refunds a cancelled engagement once", async () => {
    const engagement = await newEngagement(StructuralStatus.DRAWINGS_IN_PROGRESS, {
      payments: [{ kind: PaymentKind.ESCROW_DEPOSIT, amountBdt: 20_000, at: new Date() }],
    });
    const statuses = await burst("owner", `/structural/${engagement.id}/cancel`, {});

    expect(succeeded(statuses)).toBe(1);
    const saved = (await db.StructuralEngagement.findById(engagement._id))!;
    expect(kinds(saved.payments, PaymentKind.REFUND)).toBe(1);
  });
});

describe("money already refunded", () => {
  const paidAndRefunded = (amountBdt: number) => [
    { kind: PaymentKind.ESCROW_DEPOSIT, amountBdt, at: new Date() },
    { kind: PaymentKind.REFUND, amountBdt, at: new Date() },
  ];

  it("can't be released to the architect", async () => {
    const contract = await newContract(ContractStatus.DESIGN_IN_PROGRESS, {
      payments: paidAndRefunded(50_000),
      deliverables: [
        {
          kind: DeliverableKind.DESIGN,
          title: "Full design",
          status: DeliverableStatus.PENDING_REVIEW,
          submittedAt: new Date(),
        },
      ],
    });

    const res = await api.call(
      "POST",
      `/contracts/${contract.id}/deliverables/0/decide`,
      who.owner.token,
      { action: "approve" }
    );

    expect(res.status).toBe(409);
    const saved = (await db.Contract.findById(contract._id))!;
    expect(kinds(saved.payments, PaymentKind.ESCROW_RELEASE)).toBe(0);
  });

  it("isn't refunded again when the engagement is cancelled", async () => {
    const engagement = await newEngagement(StructuralStatus.DRAWINGS_IN_PROGRESS, {
      payments: paidAndRefunded(20_000),
    });

    const res = await api.call("POST", `/structural/${engagement.id}/cancel`, who.owner.token, {});

    expect(res.status).toBe(200);
    const saved = (await db.StructuralEngagement.findById(engagement._id))!;
    expect(kinds(saved.payments, PaymentKind.REFUND)).toBe(1);
  });
});

describe("construction money", () => {
  it("funds a milestone once", async () => {
    const { contract, milestones } = await newBuild(MilestoneStatus.PENDING);
    const statuses = await burst(
      "owner",
      `/build/${contract.id}/milestones/${milestones[0].id}/fund`,
      PAYMENT
    );

    expect(succeeded(statuses)).toBe(1);
    const after = await reload(contract._id);
    expect(kinds(after.contract.payments, PaymentKind.ESCROW_DEPOSIT)).toBe(1);
    expect(after.seal).toBe("OK");
  });

  it("releases a milestone once", async () => {
    const { contract, milestones } = await newBuild(MilestoneStatus.INSPECTION_PASSED);
    const statuses = await burst(
      "owner",
      `/build/${contract.id}/milestones/${milestones[0].id}/release`
    );

    expect(succeeded(statuses)).toBe(1);
    const after = await reload(contract._id);
    expect(kinds(after.contract.payments, PaymentKind.ESCROW_RELEASE)).toBe(1);
  });

  it("records both when two different milestones are released at once", async () => {
    const { contract, milestones } = await newBuild(MilestoneStatus.INSPECTION_PASSED);
    const results = await Promise.all(
      milestones.map((m) =>
        api.call("POST", `/build/${contract.id}/milestones/${m.id}/release`, who.owner.token)
      )
    );

    expect(succeeded(results.map((r) => r.status))).toBe(2);
    const { contract: saved, seal } = await reload(contract._id);
    expect(kinds(saved.payments, PaymentKind.ESCROW_RELEASE)).toBe(2);
    // The running totals must include both tranches, not just the last writer's.
    expect(saved.releasedToContractorBdt + saved.commissionBdt).toBe(1000);
    expect(seal).toBe("OK");
  });

  // A contract saved without names loaded (as the payment gateway and variations
  // do it) used to be rejected as "tampered" on release.
  it("releases a stage whichever way the contract was last saved", async () => {
    const { contract, milestones } = await newBuild(MilestoneStatus.PENDING);
    const base = `/build/${contract.id}/milestones/${milestones[0].id}`;
    await api.call("POST", `${base}/fund`, who.owner.token, PAYMENT);
    await (await db.BuildContract.findById(contract._id))!.save();
    const stage = (await db.Milestone.findById(milestones[0]._id))!;
    stage.status = MilestoneStatus.INSPECTION_PASSED;
    await stage.save();

    const release = await api.call("POST", `${base}/release`, who.owner.token);

    expect(release.status).toBe(200);
    expect((await reload(contract._id)).seal).toBe("OK");
  });

  it("applies an approved variation once", async () => {
    const { project, contract } = await newBuild(MilestoneStatus.PENDING);
    const variation = await db.ChangeOrder.create({
      project: project._id,
      buildContract: contract._id,
      raisedBy: who.contractor.id,
      title: "Extra room",
      description: "Add a room on the roof",
      amountDeltaBdt: 500,
      timelineDeltaWeeks: 1,
      status: ChangeOrderStatus.PROPOSED,
    });

    const statuses = await burst("owner", `/build/change-orders/${variation.id}/decide`, {
      action: "approve",
    });

    expect(succeeded(statuses)).toBe(1);
    expect(statuses.every((s) => s < 500)).toBe(true);
    const after = await reload(contract._id);
    expect(after.contract.contractSumBdt).toBe(1500);
    expect(await db.Milestone.countDocuments({ buildContract: contract._id })).toBe(3);
  });
});

describe("disputes", () => {
  async function disputeOnMilestone() {
    const build = await newBuild(MilestoneStatus.PENDING);
    const [milestone] = build.milestones;
    const base = `/build/${build.contract.id}/milestones/${milestone.id}`;
    await api.call("POST", `${base}/fund`, who.owner.token, PAYMENT);
    const dispute = await db.Dispute.create({
      project: build.project._id,
      scope: DisputeScope.BUILD_MILESTONE,
      target: milestone._id,
      targetLabel: "Stage 1",
      raisedBy: who.owner.id,
      against: who.contractor.id,
      reason: "Work stopped",
    });
    return { ...build, milestone, dispute, base };
  }

  const REFUND = {
    resolution: DisputeResolution.REFUND_TO_CLIENT,
    note: "The work was never started.",
  };

  it("raises one dispute", async () => {
    const { contract, milestones } = await newBuild(MilestoneStatus.FUNDED);
    const statuses = await burst("owner", "/disputes", {
      scope: DisputeScope.BUILD_MILESTONE,
      targetId: milestones[0].id,
      reason: "Work stopped on this stage two weeks ago.",
    });

    expect(succeeded(statuses)).toBe(1);
    expect(statuses.every((s) => s < 500)).toBe(true);
    expect(await db.Dispute.countDocuments({ target: milestones[0]._id })).toBe(1);
    expect((await reload(contract._id)).seal).toBe("OK");
  });

  it("refunds once and leaves the ledger seal intact", async () => {
    const { contract, dispute } = await disputeOnMilestone();
    const statuses = await burst("admin", `/disputes/${dispute.id}/resolve`, REFUND);

    expect(succeeded(statuses)).toBe(1);
    const after = await reload(contract._id);
    expect(kinds(after.contract.payments, PaymentKind.REFUND)).toBe(1);
    expect(after.seal).toBe("OK");
  });

  it("can't release money that was already refunded", async () => {
    const { contract, milestone, dispute, base } = await disputeOnMilestone();
    const inspected = (await db.Milestone.findById(milestone._id))!;
    inspected.status = MilestoneStatus.INSPECTION_PASSED;
    await inspected.save();
    await api.call("POST", `/disputes/${dispute.id}/resolve`, who.admin.token, REFUND);

    const release = await api.call("POST", `${base}/release`, who.owner.token);

    expect(release.status).toBe(409);
    const after = await reload(contract._id);
    expect(kinds(after.contract.payments, PaymentKind.ESCROW_RELEASE)).toBe(0);
  });
});
