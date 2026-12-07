/**
 * "Can one user touch another user's records?"
 *
 * Every row below is a stranger with the RIGHT role (so the role guard lets
 * them through) asking for a record that belongs to someone else. The only
 * acceptable answers are 403 (not yours) and 404 (doesn't exist for you).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BidStatus,
  BuildingType,
  ContractStatus,
  DeliverableKind,
  DisputeScope,
  DocumentCategory,
  MeetingMode,
  NotificationType,
  OrderStatus,
  PermitType,
  ProductCategory,
  ProjectStatus,
  ProposalStatus,
  TenderStatus,
  UserRole,
} from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

const FILE_URL = "https://res.cloudinary.com/demo/image/upload/file.pdf";

let api: TestApi;
// Filled in by beforeAll: logged-in users and the ids of the seeded records.
const who: Record<string, Awaited<ReturnType<TestApi["createUser"]>>> = {};
const id: Record<string, string> = {};
// Mongoose models, loaded after the test database is configured.
let db: Awaited<ReturnType<typeof loadModels>>;

async function loadModels() {
  return {
    ...(await import("../models/Project")),
    ...(await import("../models/Proposal")),
    ...(await import("../models/Contract")),
    ...(await import("../models/Tender")),
    ...(await import("../models/Bid")),
    ...(await import("../models/BuildContract")),
    ...(await import("../models/Product")),
    ...(await import("../models/MarketOrder")),
    ...(await import("../models/PermitApplication")),
    ...(await import("../models/Notification")),
    ...(await import("../models/Conversation")),
    ...(await import("../models/SiteDiaryEntry")),
    ...(await import("../models/ProjectDocument")),
    ...(await import("../models/Dispute")),
    ...(await import("../models/Meeting")),
  };
}

beforeAll(async () => {
  api = await startTestApi();
  db = await loadModels();

  // "owner" etc. own the records; "other..." are the strangers.
  // (Login allows 10 attempts per 15 minutes, so keep this at 10 or fewer.)
  who.owner = await api.createUser("owner", UserRole.LAND_OWNER);
  who.otherOwner = await api.createUser("otherowner", UserRole.LAND_OWNER);
  who.architect = await api.createUser("architect", UserRole.ARCHITECT);
  who.otherArchitect = await api.createUser("otherarchitect", UserRole.ARCHITECT);
  who.contractor = await api.createUser("contractor", UserRole.CONTRACTOR);
  who.otherContractor = await api.createUser("othercontractor", UserRole.CONTRACTOR);
  who.supplier = await api.createUser("supplier", UserRole.SUPPLIER);
  who.otherSupplier = await api.createUser("othersupplier", UserRole.SUPPLIER);

  const owner = who.owner.id;
  const architect = who.architect.id;
  const projectFields = {
    owner,
    description: "A test house",
    address: "Road 1",
    areaName: "Uttara",
    landAreaKatha: 3,
    buildingType: BuildingType.RESIDENTIAL,
    floors: 4,
  };

  const project = await db.Project.create({
    ...projectFields,
    title: "Owner's house",
    status: ProjectStatus.DESIGN_IN_PROGRESS,
    architect, // set by the real app when a proposal is accepted
  });
  const draftProject = await db.Project.create({ ...projectFields, title: "Second plot" });
  id.project = project.id;

  id.proposal = (
    await db.Proposal.create({
      project: project._id,
      architect,
      coverLetter: "I would like to design this",
      conceptFeeBdt: 1000,
      designFeeBdt: 50000,
      status: ProposalStatus.PENDING,
    })
  ).id;
  id.contract = (
    await db.Contract.create({
      project: project._id,
      client: owner,
      architect,
      conceptFeeBdt: 1000,
      designFeeBdt: 50000,
      status: ContractStatus.AWAITING_CONCEPT_FEE,
    })
  ).id;

  const tenderFields = {
    owner,
    scope: "Build it",
    deadlineAt: new Date(Date.now() + 7 * 86_400_000),
    items: [{ id: "a", description: "Concrete", unit: "cft", quantity: 100 }],
  };
  const openTender = await db.Tender.create({
    ...tenderFields,
    project: project._id,
    title: "Open tender",
    status: TenderStatus.OPEN,
  });
  id.tender = openTender.id;
  id.draftTender = (
    await db.Tender.create({
      ...tenderFields,
      project: draftProject._id,
      title: "Draft tender",
      status: TenderStatus.DRAFT,
    })
  ).id;
  const bidFields = {
    contractor: who.contractor.id,
    lines: [{ itemId: "a", ratePerUnitBdt: 10, amountBdt: 1000 }],
    totalBdt: 1000,
    timelineWeeks: 10,
    validityDays: 30,
    status: BidStatus.SUBMITTED,
  };
  const bid = await db.Bid.create({ ...bidFields, tender: openTender._id });
  id.bid = bid.id;

  // Bids are sealed while a tender is open, so reading them needs a closed one.
  const thirdProject = await db.Project.create({ ...projectFields, title: "Third plot" });
  const closedTender = await db.Tender.create({
    ...tenderFields,
    project: thirdProject._id,
    title: "Closed tender",
    status: TenderStatus.CLOSED,
  });
  id.closedTender = closedTender.id;
  await db.Bid.create({ ...bidFields, tender: closedTender._id });

  id.buildContract = (
    await db.BuildContract.create({
      project: project._id,
      tender: openTender._id,
      bid: bid._id,
      client: owner,
      contractor: who.contractor.id,
      contractSumBdt: 1000,
      timelineWeeks: 10,
    })
  ).id;

  const product = await db.Product.create({
    seller: who.supplier.id,
    name: "Test cement",
    category: ProductCategory.CEMENT,
    unit: "bag",
    priceBdt: 500,
  });
  id.product = product.id;
  id.order = (
    await db.MarketOrder.create({
      buyer: owner,
      seller: who.supplier.id,
      product: product._id,
      productSnapshot: { name: "Test cement", unit: "bag", priceBdt: 500 },
      quantity: 2,
      totalBdt: 1000,
      deliveryAddress: "Road 1",
      phone: "01700000000",
    })
  ).id;

  id.permit = (
    await db.PermitApplication.create({
      project: project._id,
      permitType: PermitType.PLANNING_PERMIT,
    })
  ).id;
  id.notification = (
    await db.Notification.create({
      user: owner,
      type: NotificationType.SYSTEM,
      title: "Private",
      body: "For the owner only",
    })
  ).id;
  const [userA, userB] = [owner, architect].map(String).sort();
  id.conversation = (await db.Conversation.create({ userA, userB })).id;
  id.diary = (
    await db.SiteDiaryEntry.create({
      project: project._id,
      author: owner,
      date: "2026-01-01",
      workDone: "Dug the foundation",
    })
  ).id;
  id.document = (
    await db.ProjectDocument.create({
      project: project._id,
      uploader: owner,
      title: "Deed",
      category: Object.values(DocumentCategory)[0],
      fileUrl: "https://res.cloudinary.com/demo/image/upload/deed.pdf",
    })
  ).id;
  id.dispute = (
    await db.Dispute.create({
      project: project._id,
      scope: DisputeScope.DESIGN_CONTRACT,
      target: id.contract,
      targetLabel: "Design contract",
      raisedBy: owner,
      against: architect,
      reason: "Late delivery",
    })
  ).id;
  const startAt = new Date(Date.now() + 3 * 86_400_000);
  id.meeting = (
    await db.Meeting.create({
      landOwner: owner,
      architect,
      startAt,
      endAt: new Date(startAt.getTime() + 3_600_000),
      mode: MeetingMode.ONLINE,
    })
  ).id;
}, 120_000);

afterAll(async () => {
  await api?.stop();
});

/** [who is asking, method, path, body]. `:name` is replaced by the seeded id. */
type Row = [string, string, string, object?];

const STRANGER_REQUESTS: Row[] = [
  // Projects
  ["otherOwner", "GET", "/projects/:project"],
  ["otherOwner", "PATCH", "/projects/:project", { title: "Hijacked title" }],
  ["otherOwner", "DELETE", "/projects/:project"],
  ["otherOwner", "POST", "/projects/:project/post"],
  ["otherOwner", "GET", "/projects/:project/proposals"],
  ["otherOwner", "GET", "/projects/:project/contract"],
  ["otherOwner", "GET", "/projects/:project/documents"],
  ["otherOwner", "DELETE", "/projects/:project/documents/:document"],
  ["otherOwner", "GET", "/projects/:project/diary"],
  ["otherOwner", "DELETE", "/projects/:project/diary/:diary"],
  ["otherOwner", "GET", "/projects/:project/studio"],
  ["otherOwner", "GET", "/projects/:project/floor-plans"],
  ["otherOwner", "GET", "/projects/:project/share"],
  ["otherOwner", "POST", "/projects/:project/share"],
  ["otherOwner", "DELETE", "/projects/:project/share"],
  ["otherOwner", "GET", "/projects/:project/handover"],
  ["otherOwner", "POST", "/projects/:project/handover/accept"],
  ["otherOwner", "GET", "/projects/:project/ecps"],
  ["otherOwner", "POST", "/projects/:project/ecps"],
  ["otherOwner", "GET", "/projects/:project/disputes"],
  ["otherOwner", "GET", "/projects/:project/attendance"],
  ["otherOwner", "GET", "/projects/:project/build"],
  ["otherArchitect", "GET", "/projects/:project"],
  ["otherArchitect", "GET", "/projects/:project/studio"],
  ["otherArchitect", "GET", "/projects/:project/documents"],
  // Proposals and design contracts
  ["otherOwner", "POST", "/proposals/:proposal/accept"],
  ["otherOwner", "POST", "/proposals/:proposal/decline"],
  ["otherArchitect", "POST", "/proposals/:proposal/withdraw"],
  ["otherOwner", "POST", "/contracts/:contract/pay-concept-fee", { method: "BKASH" }],
  ["otherOwner", "POST", "/contracts/:contract/fund-escrow", { method: "BKASH" }],
  ["otherOwner", "POST", "/contracts/:contract/cancel"],
  ["otherOwner", "GET", "/contracts/:contract/review"],
  // Tenders and bids
  ["otherOwner", "GET", "/tenders/:draftTender"],
  ["otherOwner", "POST", "/tenders/:draftTender/publish"],
  ["otherOwner", "POST", "/tenders/:tender/close"],
  ["otherOwner", "POST", "/tenders/:tender/cancel"],
  ["otherOwner", "GET", "/tenders/:closedTender/bids"],
  ["otherOwner", "POST", "/bids/:bid/shortlist"],
  ["otherOwner", "POST", "/bids/:bid/award"],
  ["otherContractor", "POST", "/bids/:bid/withdraw"],
  // Marketplace
  ["otherSupplier", "PATCH", "/marketplace/products/:product", { priceBdt: 1 }],
  ["otherSupplier", "DELETE", "/marketplace/products/:product"],
  ["otherSupplier", "PATCH", "/marketplace/orders/:order/status", { status: "CONFIRMED" }],
  ["otherOwner", "PATCH", "/marketplace/orders/:order/status", { status: "CANCELLED" }],
  // Permits, messages, notifications, disputes, meetings
  ["otherOwner", "GET", "/permit-applications/:permit"],
  ["otherOwner", "GET", "/structural/project/:project"],
  ["otherOwner", "GET", "/messages/conversations/:conversation"],
  ["otherOwner", "POST", "/messages/conversations/:conversation", { body: "hi" }],
  ["otherOwner", "POST", "/notifications/:notification/read"],
  ["otherOwner", "DELETE", "/notifications/:notification"],
  ["otherOwner", "GET", "/disputes/:dispute"],
  ["otherOwner", "POST", "/disputes/:dispute/withdraw"],
  ["otherOwner", "POST", "/meetings/:meeting/cancel"],
  // Writes that send data
  [
    "otherOwner",
    "POST",
    "/projects/:project/documents",
    { title: "Planted", category: Object.values(DocumentCategory)[0], fileUrl: FILE_URL },
  ],
  ["otherOwner", "POST", "/projects/:project/diary", { date: "2026-01-02", workDone: "Nothing" }],
  ["otherOwner", "PATCH", "/projects/:project/diary/:diary", { workDone: "Changed" }],
  ["otherOwner", "PUT", "/projects/:project/studio", { data: { floors: [] } }],
  ["otherOwner", "PUT", "/projects/:project/handover", {}],
  ["otherOwner", "PATCH", "/tenders/:draftTender", { title: "Hijacked tender" }],
  ["otherOwner", "PATCH", "/permit-applications/:permit", {}],
  ["otherOwner", "GET", "/build/:buildContract/change-orders"],
  [
    "otherOwner",
    "POST",
    "/build/:buildContract/change-orders",
    {
      title: "Extra floor",
      description: "The owner asked for one more floor on top of the building",
      amountDeltaBdt: 1000,
    },
  ],
  ["otherOwner", "POST", "/contracts/:contract/deliverables/0/decide", { decision: "APPROVE" }],
  [
    "otherArchitect",
    "POST",
    "/contracts/:contract/deliverables",
    { title: "Drawing", kind: Object.values(DeliverableKind)[0], fileUrl: FILE_URL },
  ],
];

const fill = (path: string) => path.replace(/:(\w+)/g, (_, name: string) => id[name]!);

describe("a stranger cannot reach another user's records", () => {
  it.each(STRANGER_REQUESTS)("%s: %s %s", async (actor, method, path, body) => {
    const res = await api.call(method, fill(path), who[actor]!.token, body);
    expect([403, 404], `got ${res.status} ${res.text.slice(0, 200)}`).toContain(res.status);
  });

  it("left every record exactly as it was", async () => {
    const project = await db.Project.findById(id.project);
    expect(project?.title).toBe("Owner's house");
    expect((await db.Proposal.findById(id.proposal))?.status).toBe(ProposalStatus.PENDING);
    const contract = await db.Contract.findById(id.contract);
    expect(contract?.status).toBe(ContractStatus.AWAITING_CONCEPT_FEE);
    expect(contract?.payments).toHaveLength(0);
    expect((await db.Tender.findById(id.tender))?.status).toBe(TenderStatus.OPEN);
    expect((await db.Bid.findById(id.bid))?.status).toBe(BidStatus.SUBMITTED);
    expect((await db.Product.findById(id.product))?.priceBdt).toBe(500);
    expect((await db.MarketOrder.findById(id.order))?.status).toBe(OrderStatus.PLACED);
    expect(await db.ProjectDocument.findById(id.document)).not.toBeNull();
    expect(await db.SiteDiaryEntry.findById(id.diary)).not.toBeNull();
    expect(await db.Notification.findById(id.notification)).not.toBeNull();
  });
});

// Without this, a typo in a path above would "pass" with a 404.
const RIGHTFUL_REQUESTS: Row[] = [
  ["owner", "GET", "/projects/:project"],
  ["owner", "GET", "/projects/:project/proposals"],
  ["owner", "GET", "/projects/:project/contract"],
  ["owner", "GET", "/projects/:project/documents"],
  ["owner", "GET", "/projects/:project/diary"],
  ["owner", "GET", "/projects/:project/studio"],
  ["owner", "GET", "/projects/:project/share"],
  ["owner", "GET", "/projects/:project/disputes"],
  ["owner", "GET", "/tenders/:draftTender"],
  ["owner", "GET", "/tenders/:closedTender/bids"],
  ["owner", "GET", "/projects/:project/build"],
  ["owner", "GET", "/permit-applications/:permit"],
  ["owner", "GET", "/messages/conversations/:conversation"],
  ["owner", "GET", "/disputes/:dispute"],
  ["architect", "GET", "/projects/:project"],
];

describe("the rightful user still gets in", () => {
  it.each(RIGHTFUL_REQUESTS)("%s: %s %s", async (actor, method, path) => {
    const res = await api.call(method, fill(path), who[actor]!.token);
    expect(res.status, res.text.slice(0, 200)).toBe(200);
  });
});

// This route answers 200 either way, with `tender: null` for people it isn't for.
describe("a project's published tender", () => {
  const read = async (actor: string) => {
    const res = await api.call("GET", fill("/projects/:project/tender"), who[actor]!.token);
    return res.body.data.tender;
  };

  it.each(["otherOwner", "otherArchitect", "otherSupplier"])("is hidden from %s", async (actor) => {
    expect(await read(actor)).toBeNull();
  });

  it.each(["owner", "architect", "otherContractor"])("is visible to %s", async (actor) => {
    expect(await read(actor)).not.toBeNull();
  });
});
