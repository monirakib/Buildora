/**
 * Demo data: one land owner with a project at every stage of the journey, plus
 * the people and listings those projects need. Used by the throwaway demo
 * server (test/demo-server.ts) and by `pnpm seed:demo` for a real database.
 *
 * Everything is made through the models, so money records get the same
 * integrity tags as real ones. Everything hangs off the demo accounts, which is
 * what lets `removeDemoData` take it all away again.
 */
import type { Model, Types } from "mongoose";
import {
  BidStatus,
  BuildContractStatus,
  BuildingType,
  ContractStatus,
  DEFAULT_COMMISSION_RATE,
  DeliverableKind,
  DeliverableStatus,
  InspectionVerdict,
  LabourTrade,
  MilestoneStatus,
  PaymentKind,
  PaymentMethod,
  PermitApplicationStatus,
  PermitType,
  ProductCategory,
  ProjectStatus,
  ProposalStatus,
  StructuralStatus,
  TenderStatus,
  UserRole,
  VerificationStatus,
} from "@buildora/shared";
import { allModels } from "../models";
import { Bid } from "../models/Bid";
import { BuildContract } from "../models/BuildContract";
import { Cart } from "../models/Cart";
import { Contract } from "../models/Contract";
import { DesignComment } from "../models/DesignComment";
import { EcpsApplication } from "../models/EcpsApplication";
import { FloorPlan } from "../models/FloorPlan";
import { Handover } from "../models/Handover";
import { MarketOrder } from "../models/MarketOrder";
import { Milestone } from "../models/Milestone";
import { Notification } from "../models/Notification";
import { PermitApplication } from "../models/PermitApplication";
import { Product } from "../models/Product";
import { Project } from "../models/Project";
import { Proposal } from "../models/Proposal";
import { Review } from "../models/Review";
import { Session } from "../models/Session";
import { SiteDiaryEntry } from "../models/SiteDiaryEntry";
import { StructuralEngagement } from "../models/StructuralEngagement";
import { StudioDesign } from "../models/StudioDesign";
import { Tender } from "../models/Tender";
import { User } from "../models/User";
import { hashPassword } from "../services/password";

/** `.test` is a reserved ending, so no mail can ever reach these addresses. */
const EMAIL_END = "@example.test";

const PEOPLE = {
  owner: ["demo_owner", "Rahim Uddin", UserRole.LAND_OWNER],
  architect: ["demo_architect", "Nadia Karim", UserRole.ARCHITECT],
  architect2: ["demo_architect2", "Tanvir Hasan", UserRole.ARCHITECT],
  engineer: ["demo_engineer", "Farhana Ahmed", UserRole.STRUCTURAL_ENGINEER],
  contractor: ["demo_contractor", "Karim Builders", UserRole.CONTRACTOR],
  contractor2: ["demo_contractor2", "Padma Construction", UserRole.CONTRACTOR],
  supplier: ["demo_supplier", "Dhaka Materials", UserRole.SUPPLIER],
} as const;

type People = Record<keyof typeof PEOPLE, Types.ObjectId>;

export const DEMO_USERNAMES: string[] = Object.values(PEOPLE).map(([username]) => username);

const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000);
const day = (days: number) => daysFromNow(days).toISOString().slice(0, 10);
const commissionOn = (amount: number) => Math.round(amount * DEFAULT_COMMISSION_RATE);
/** A placeholder page the web app serves; relative, so it works on any host. */
const SAMPLE_FILE = "/demo/sample-drawing.pdf";

/** The brief fields every demo project shares. */
function brief(
  people: People,
  title: string,
  areaName: string,
  status: ProjectStatus,
  extra: Record<string, unknown> = {}
) {
  return Project.create({
    owner: people.owner,
    title,
    areaName,
    status,
    description: `A family building in ${areaName} with good daylight and parking on the ground floor.`,
    address: `Road 7, ${areaName}`,
    landAreaKatha: 5,
    buildingType: BuildingType.RESIDENTIAL,
    floors: 6,
    budgetMinBdt: 15_000_000,
    budgetMaxBdt: 30_000_000,
    ...extra,
  });
}

/* ---------- the pieces a project collects on its way ---------- */

const CONCEPT_FEE = 800;
const DESIGN_FEE = 250_000;

/** The design contract, as far along as `status` says. */
function designContract(people: People, project: Types.ObjectId, status: ContractStatus) {
  const done = status === ContractStatus.COMPLETED;
  const designing = done || status === ContractStatus.DESIGN_IN_PROGRESS;

  const payments: Record<string, unknown>[] = [
    {
      kind: PaymentKind.CONCEPT_FEE,
      amountBdt: CONCEPT_FEE,
      method: PaymentMethod.BKASH,
      reference: "DEMO-CONCEPT",
    },
  ];
  if (designing) {
    payments.push({
      kind: PaymentKind.ESCROW_DEPOSIT,
      amountBdt: DESIGN_FEE,
      method: PaymentMethod.BANK,
      reference: "DEMO-ESCROW",
    });
  }
  if (done) {
    payments.push({
      kind: PaymentKind.ESCROW_RELEASE,
      amountBdt: DESIGN_FEE - commissionOn(DESIGN_FEE),
    });
  }

  const deliverables: Record<string, unknown>[] = [
    {
      title: "Concept sketch and room layout",
      kind: DeliverableKind.CONCEPT,
      status: designing ? DeliverableStatus.APPROVED : DeliverableStatus.PENDING_REVIEW,
    },
  ];
  if (done) {
    deliverables.push({
      title: "Full architectural drawing set",
      kind: DeliverableKind.DESIGN,
      status: DeliverableStatus.APPROVED,
    });
  }

  return Contract.create({
    project,
    client: people.owner,
    architect: people.architect,
    status,
    conceptFeeBdt: CONCEPT_FEE,
    designFeeBdt: DESIGN_FEE,
    payments,
    deliverables,
    ...(done
      ? {
          commissionBdt: commissionOn(DESIGN_FEE),
          releasedToArchitectBdt: DESIGN_FEE - commissionOn(DESIGN_FEE),
        }
      : {}),
  });
}

/** Approved structural drawings, paid for. */
function structuralDone(people: People, project: Types.ObjectId) {
  const fee = 120_000;
  return StructuralEngagement.create({
    project,
    client: people.owner,
    engineer: people.engineer,
    status: StructuralStatus.COMPLETED,
    feeBdt: fee,
    payments: [
      {
        kind: PaymentKind.ESCROW_DEPOSIT,
        amountBdt: fee,
        method: PaymentMethod.BANK,
        reference: "DEMO-STRUCT",
      },
      { kind: PaymentKind.ESCROW_RELEASE, amountBdt: fee - commissionOn(fee) },
    ],
    submissions: [
      {
        title: "Foundation, column and slab drawings",
        fileUrl: SAMPLE_FILE,
        status: DeliverableStatus.APPROVED,
        signature: "Farhana Ahmed",
        decidedAt: daysFromNow(-20),
      },
    ],
    commissionBdt: commissionOn(fee),
    releasedToEngineerBdt: fee - commissionOn(fee),
  });
}

/**
 * The RAJUK application, working on `step`. The history lists the steps already
 * finished; `completed` means the last step is finished too.
 */
function permits(project: Types.ObjectId, step: number, completed: boolean) {
  const done = completed ? step : step - 1;
  const history = Array.from({ length: done }, (_, i) => ({
    stepOrder: i + 1,
    at: daysFromNow(-10 * (done - i)),
  }));
  // Step 5 is RAJUK issuing the construction permit.
  const permitted = done >= 5;
  return Promise.all([
    EcpsApplication.create({ project, currentStepOrder: step, completed, history }),
    PermitApplication.create({
      project,
      permitType: PermitType.PLANNING_PERMIT,
      status: PermitApplicationStatus.APPROVED,
      referenceNumber: "DEMO-PP-1024",
      submittedDate: daysFromNow(-60),
      approvedDate: daysFromNow(-35),
    }),
    PermitApplication.create({
      project,
      permitType: PermitType.CONSTRUCTION_PERMIT,
      status: permitted ? PermitApplicationStatus.APPROVED : PermitApplicationStatus.UNDER_REVIEW,
      referenceNumber: "DEMO-CP-2048",
      submittedDate: daysFromNow(-30),
      approvedDate: permitted ? daysFromNow(-5) : undefined,
    }),
  ]);
}

/** [description, unit, quantity, guide rate]: about what a six storey building needs. */
const WORK = [
  ["RCC works including shuttering", "cft", 13_000, 520],
  ["MS deformed bar reinforcement", "kg", 52_000, 105],
  ["Brick work, 5 inch wall", "sft", 20_000, 195],
  ["Plaster work", "sft", 45_000, 45],
  ["Floor tiles laid and grouted", "sft", 12_000, 210],
  ["Doors and windows", "sft", 2300, 850],
  ["Electrical wiring and fittings", "sft", 13_000, 180],
  ["Plumbing and sanitary work", "sft", 13_000, 165],
] as const;

const TENDER_ITEMS = WORK.map(([description, unit, quantity, guideRateBdt], i) => ({
  id: `item-${i + 1}`,
  description,
  unit,
  quantity,
  guideRateBdt,
}));

/** A tender with a sealed bid from each contractor. */
async function tenderWithBids(people: People, project: Types.ObjectId, status: TenderStatus) {
  const awarded = status === TenderStatus.AWARDED;
  const tender = await Tender.create({
    project,
    owner: people.owner,
    title: "Civil works for the six storey building",
    scope: "Frame, masonry, finishes and services to the approved drawings.",
    items: TENDER_ITEMS,
    status,
    deadlineAt: daysFromNow(awarded ? -45 : 10),
  });

  const bid = (contractor: Types.ObjectId, factor: number, weeks: number, wins: boolean) => {
    const lines = TENDER_ITEMS.map((item) => {
      const ratePerUnitBdt = Math.round(item.guideRateBdt * factor);
      return { itemId: item.id, ratePerUnitBdt, amountBdt: ratePerUnitBdt * item.quantity };
    });
    return Bid.create({
      tender: tender._id,
      contractor,
      lines,
      totalBdt: lines.reduce((sum, line) => sum + line.amountBdt, 0),
      timelineWeeks: weeks,
      validityDays: 60,
      coverLetter: "We have finished similar buildings in Dhaka and can start within two weeks.",
      status: !awarded ? BidStatus.SUBMITTED : wins ? BidStatus.AWARDED : BidStatus.REJECTED,
    });
  };
  const winner = await bid(people.contractor, 0.98, 40, true);
  await bid(people.contractor2, 1.07, 36, false);

  if (awarded) {
    tender.awardedBid = winner._id;
    await tender.save();
  }
  return { tender, winner };
}

const STAGES = [
  { title: "Foundation", amountPct: 25 },
  { title: "Columns, beams and slabs", amountPct: 35 },
  { title: "Brick work, plumbing and wiring", amountPct: 25 },
  { title: "Finishing and handover", amountPct: 15 },
];

/** The build contract and its four payment stages, one status per stage. */
async function construction(people: People, project: Types.ObjectId, statuses: MilestoneStatus[]) {
  const { tender, winner } = await tenderWithBids(people, project, TenderStatus.AWARDED);
  const sum = winner.totalBdt;
  const finished = statuses.every((s) => s === MilestoneStatus.RELEASED);

  const amounts = STAGES.map((stage) => Math.round((sum * stage.amountPct) / 100));
  const payments: Record<string, unknown>[] = [];
  let released = 0;
  let commission = 0;
  statuses.forEach((status, i) => {
    if (status === MilestoneStatus.PENDING) return;
    payments.push({
      kind: PaymentKind.ESCROW_DEPOSIT,
      amountBdt: amounts[i],
      method: PaymentMethod.BANK,
      reference: `DEMO-STAGE-${i + 1}`,
    });
    if (status !== MilestoneStatus.RELEASED) return;
    const fee = commissionOn(amounts[i]!);
    payments.push({ kind: PaymentKind.ESCROW_RELEASE, amountBdt: amounts[i]! - fee });
    released += amounts[i]! - fee;
    commission += fee;
  });

  const build = await BuildContract.create({
    project,
    tender: tender._id,
    bid: winner._id,
    client: people.owner,
    contractor: people.contractor,
    engineer: people.engineer,
    status: finished ? BuildContractStatus.COMPLETED : BuildContractStatus.ACTIVE,
    contractSumBdt: sum,
    timelineWeeks: winner.timelineWeeks,
    payments,
    releasedToContractorBdt: released,
    commissionBdt: commission,
  });

  for (const [i, stage] of STAGES.entries()) {
    const status = statuses[i]!;
    const passed = status === MilestoneStatus.RELEASED;
    await Milestone.create({
      buildContract: build._id,
      project,
      order: i + 1,
      title: stage.title,
      amountPct: stage.amountPct,
      amountBdt: amounts[i],
      targetDate: daysFromNow(finished ? -120 + i * 25 : -20 + i * 40),
      status,
      claimedAt:
        passed || status === MilestoneStatus.AWAITING_INSPECTION ? daysFromNow(-3) : undefined,
      releasedAt: passed ? daysFromNow(-2) : undefined,
      releasedAmountBdt: passed ? amounts[i]! - commissionOn(amounts[i]!) : undefined,
      inspections: passed
        ? [
            {
              inspector: people.engineer,
              templateName: "Default checklist",
              results: [{ label: "Work matches the approved drawings", passed: true }],
              verdict: InspectionVerdict.PASS,
              signature: "Farhana Ahmed",
              inspectedAt: daysFromNow(-4),
            },
          ]
        : [],
    });
  }
}

/* ---------- the drawing used by the design-stage project ---------- */

/** Rooms of a 40 ft x 30 ft floor: [name, left, top, right, bottom]. */
const ROOMS = [
  ["Living & Dining", 0, 0, 24, 16],
  ["Kitchen", 24, 0, 40, 16],
  ["Master Bedroom", 0, 16, 20, 30],
  ["Bedroom 2", 20, 16, 40, 30],
] as const;

/** Walls as [from x, from z, to x, to z, thickness in feet]. */
const WALLS = [
  [0, 0, 40, 0, 0.83],
  [40, 0, 40, 30, 0.83],
  [40, 30, 0, 30, 0.83],
  [0, 30, 0, 0, 0.83],
  [0, 16, 40, 16, 0.42],
  [24, 0, 24, 16, 0.42],
  [20, 16, 20, 30, 0.42],
] as const;

/**
 * [catalogue id, x, z, quarter turns, width, depth, height], in the studio's feet.
 * The turns say where the front faces on the plan: 0 down, 1 left, 2 up, -1 right.
 */
const FURNITURE = [
  ["dining", 6, 3.5, 0, 5.5, 3, 2.5],
  ["tv-unit", 19, 1.2, 0, 5, 1.4, 1.7],
  ["rug", 19, 8.5, 0, 8, 5.5, 0.06],
  ["coffee", 19, 9.8, 0, 3.6, 2, 1.35],
  ["sofa", 19, 13.8, 2, 7, 3, 2.6],
  ["plant", 1.5, 14.5, 0, 1.8, 1.8, 4.5],
  ["counter", 38.6, 8, 1, 8, 2, 3],
  ["fridge", 37, 1.8, 0, 2.5, 2.4, 6],
  ["bed-king", 3.9, 24, -1, 6.6, 7, 2.3],
  ["wardrobe", 15, 17.4, 0, 5, 2, 7],
  ["bed-king", 36.1, 24, 1, 6.6, 7, 2.3],
  ["desk", 22.5, 28.6, 2, 4, 2, 2.5],
] as const;

/** A two-floor drawing, saved both as the studio keeps it and as measured plans. */
async function drawing(people: People, project: Types.ObjectId) {
  const floorNames = ["Ground floor", "First floor"];

  const floors = floorNames.map((name, level) => {
    const walls = WALLS.map(([x1, z1, x2, z2, t], i) => ({
      id: `w${level}-${i}`,
      type: "wall" as const,
      a: [x1, z1],
      b: [x2, z2],
      t,
      h: 10,
      mat: "plaster",
    }));
    const opening = (type: "door" | "window", wall: number, off: number, w: number) => ({
      id: `${type}${level}-${wall}-${off}`,
      type,
      host: `w${level}-${wall}`,
      off,
      w,
      h: type === "door" ? 7 : 4.5,
      sill: type === "door" ? 0 : 3,
    });
    return {
      id: `floor-${level}`,
      name,
      elevation: level * 10.5,
      height: 10,
      elements: [
        ...walls,
        opening("door", 0, 12, 3.6),
        opening("window", 0, 32, 5),
        opening("window", 2, 10, 6),
        opening("window", 2, 30, 6),
        opening("door", 4, 8, 3),
        opening("door", 4, 28, 3),
        opening("door", 5, 8, 4),
        ...FURNITURE.map(([sub, x, z, turns, w, d, h], i) => ({
          id: `f${level}-${i}`,
          type: "furniture" as const,
          sub,
          x,
          z,
          rot: (turns * Math.PI) / 2,
          w,
          d,
          h,
        })),
      ],
      roomMeta: ROOMS.map(([room, left, top, right, bottom]) => ({
        c: [(left + right) / 2, (top + bottom) / 2],
        name: room,
        mat: room === "Kitchen" ? "tile" : "oak",
      })),
    };
  });

  await StudioDesign.create({
    project,
    name: "Green Valley Residence",
    floors,
    updatedBy: people.architect,
  });

  // What the studio would have copied across: the rooms the platform measures.
  await FloorPlan.create(
    floorNames.map((_, level) => ({
      project,
      level,
      updatedBy: people.architect,
      rooms: ROOMS.map(([name, left, top, right, bottom], i) => ({
        id: `r${level}-${i}`,
        name,
        points: [
          { x: left, y: top },
          { x: right, y: top },
          { x: right, y: bottom },
          { x: left, y: bottom },
        ],
      })),
    }))
  );

  const note = (room: number, author: Types.ObjectId, text: string, resolved: boolean) => {
    const [roomName, left, top, right, bottom] = ROOMS[room]!;
    return {
      project,
      floorId: "floor-0",
      x: (left + right) / 2,
      z: (top + bottom) / 2,
      roomName,
      author,
      text,
      resolved,
    };
  };
  await DesignComment.create([
    note(1, people.owner, "Can the kitchen window be wider? We cook with the door shut.", false),
    note(2, people.owner, "Please leave space here for a wardrobe along one wall.", false),
    note(0, people.owner, "The front door felt narrow, can it be wider?", true),
  ]);
}

/* ---------- listings ---------- */

const PRODUCTS = [
  ["OPC cement, 50 kg", ProductCategory.CEMENT, "bag", 540],
  ["60 grade deformed bar", ProductCategory.STEEL, "ton", 93_000],
  ["First class bricks", ProductCategory.BRICKS, "1000 pcs", 12_500],
  ["Sylhet coarse sand", ProductCategory.SAND_AGGREGATE, "cft", 58],
  ["Homogeneous floor tile, 24 x 24 in", ProductCategory.TILES, "sft", 135],
  ["Interior plastic paint", ProductCategory.PAINT, "18 litre", 6900],
  ["Mahogany door shutter", ProductCategory.WOOD, "sft", 650],
  ["uPVC water pipe, 1 inch", ProductCategory.PLUMBING, "ft", 55],
  ["Copper wire coil, 100 yards", ProductCategory.ELECTRICAL, "coil", 2900],
] as const;

/* ---------- everything ---------- */

/**
 * Creates the demo accounts, listings and projects. `nameSuffix` is added to
 * every person's name, so a shared site shows plainly that they aren't real.
 */
export async function seedDemoData(password: string, nameSuffix = "") {
  if (await User.exists({ username: { $in: DEMO_USERNAMES } })) {
    throw new Error("Demo accounts already exist. Remove them first.");
  }

  const passwordHash = await hashPassword(password);
  const people = {} as People;
  for (const [key, [username, name, role]] of Object.entries(PEOPLE)) {
    const user = await User.create({
      name: name + nameSuffix,
      username,
      email: username + EMAIL_END,
      emailVerifiedAt: new Date(),
      passwordHash,
      role,
      verificationStatus: VerificationStatus.APPROVED,
    });
    people[key as keyof People] = user._id;
  }

  await Product.create(
    PRODUCTS.map(([name, category, unit, priceBdt]) => ({
      seller: people.supplier,
      name,
      category,
      unit,
      priceBdt,
    }))
  );

  const { architect, engineer, contractor } = people;

  // 1. Still being written.
  await brief(people, "Bashundhara Corner Plot", "Bashundhara", ProjectStatus.DRAFT);

  // 2. Posted, with two architects pitching.
  const posted = await brief(people, "Mirpur Duplex Home", "Mirpur", ProjectStatus.BRIEF_POSTED);
  await Proposal.create(
    [architect, people.architect2].map((who, i) => ({
      project: posted._id,
      architect: who,
      coverLetter: "I design family homes with good daylight and cross ventilation.",
      conceptFeeBdt: 700 + i * 200,
      designFeeBdt: 220_000 + i * 40_000,
      estimatedWeeks: 8 + i * 2,
    }))
  );

  // Every later project began with an accepted proposal.
  const hired = async (title: string, area: string, status: ProjectStatus, extra = {}) => {
    const project = await brief(people, title, area, status, { architect, ...extra });
    await Proposal.create({
      project: project._id,
      architect,
      coverLetter: "I would be glad to design this one.",
      conceptFeeBdt: CONCEPT_FEE,
      designFeeBdt: DESIGN_FEE,
      status: ProposalStatus.ACCEPTED,
    });
    return project._id;
  };

  // 3. The concept is waiting for the owner's decision.
  const concept = await hired("Banani Rooftop Studio", "Banani", ProjectStatus.CONCEPT_STAGE);
  await designContract(people, concept, ContractStatus.CONCEPT_IN_PROGRESS);

  // 4. Being designed, with a drawing the owner has commented on.
  const designing = await hired(
    "Green Valley Residence",
    "Uttara",
    ProjectStatus.DESIGN_IN_PROGRESS,
    { floors: 2 }
  );
  await designContract(people, designing, ContractStatus.DESIGN_IN_PROGRESS);
  await drawing(people, designing);

  // 5. Design and structure approved, waiting on RAJUK.
  const permit = await hired("Uttara Family Apartments", "Uttara", ProjectStatus.PERMIT_STAGE, {
    engineer,
  });
  await designContract(people, permit, ContractStatus.COMPLETED);
  await structuralDone(people, permit);
  await permits(permit, 3, false);

  // 6. Permitted and out to contractors.
  const bidding = await hired("Mohammadpur Corner Block", "Mohammadpur", ProjectStatus.BIDDING, {
    engineer,
  });
  await designContract(people, bidding, ContractStatus.COMPLETED);
  await structuralDone(people, bidding);
  await permits(bidding, 6, false); // only the occupancy certificate is left
  await tenderWithBids(people, bidding, TenderStatus.OPEN);

  // 7. Going up, one stage paid and the next waiting to be inspected.
  const building = await hired(
    "Dhanmondi Lake House",
    "Dhanmondi",
    ProjectStatus.UNDER_CONSTRUCTION,
    { engineer, contractor }
  );
  await designContract(people, building, ContractStatus.COMPLETED);
  await structuralDone(people, building);
  await permits(building, 6, false);
  await construction(people, building, [
    MilestoneStatus.RELEASED,
    MilestoneStatus.AWAITING_INSPECTION,
    MilestoneStatus.PENDING,
    MilestoneStatus.PENDING,
  ]);
  await SiteDiaryEntry.create(
    [
      "Column casting finished on the second floor.",
      "Shuttering removed from the first floor slab. Curing continues.",
      "Rod binding for the second floor beams.",
    ].map((workDone, i) => ({
      project: building,
      author: contractor,
      date: day(-3 + i),
      workDone,
      labour: [
        { trade: LabourTrade.MASON, count: 6 },
        { trade: LabourTrade.HELPER, count: 10 },
        { trade: LabourTrade.STEEL_FIXER, count: 4 },
      ],
      materials: [{ item: "Cement", quantity: 40 + i * 5, unit: "bag" }],
    }))
  );

  // 8. Finished, handed over and reviewed.
  const finished = await hired("Baridhara Garden Villa", "Baridhara", ProjectStatus.COMPLETED, {
    engineer,
    contractor,
  });
  const contract = await designContract(people, finished, ContractStatus.COMPLETED);
  await structuralDone(people, finished);
  await permits(finished, 6, true);
  await construction(
    people,
    finished,
    STAGES.map(() => MilestoneStatus.RELEASED)
  );
  await Handover.create({
    project: finished,
    occupancyCertificateNo: "DEMO-OC-0001",
    handedOverAt: day(-1),
    notes: "Keys, meter documents and the as-built drawings handed to the owner.",
    warranties: [
      {
        item: "Roof waterproofing",
        provider: "Karim Builders",
        months: 60,
        startsAt: day(-1),
        expiresAt: day(60 * 30),
      },
      {
        item: "Water pump",
        provider: "Dhaka Materials",
        months: 12,
        startsAt: day(-1),
        expiresAt: day(12 * 30),
      },
    ],
    acceptedByOwner: true,
    acceptedAt: new Date(),
  });
  await Review.create({
    contract: contract._id,
    project: finished,
    architect,
    author: people.owner,
    rating: 5,
    comment: "Listened carefully and the house is bright all day.",
  });

  return people;
}

/**
 * Deletes the demo accounts and everything on their projects. Someone else's
 * records are left alone, even ones that mention a demo account.
 */
export async function removeDemoData() {
  // Both the name and the reserved email ending must match, so a real person who
  // picked a "demo_" username is never touched.
  const users = await User.find({
    username: { $in: DEMO_USERNAMES },
    email: { $in: DEMO_USERNAMES.map((name) => name + EMAIL_END) },
  });
  const ids = users.map((u) => u._id);
  const projects = await Project.find({ owner: { $in: ids } }).distinct("_id");
  const tenders = await Tender.find({ project: { $in: projects } }).distinct("_id");

  // Bids point at the tender, not the project.
  await Bid.deleteMany({ tender: { $in: tenders } });
  // Every other collection that points at a project. The check on the schema
  // matters: a filter on a field a model lacks could match everything.
  for (const model of allModels as unknown as Model<{ project: Types.ObjectId }>[]) {
    if (model.schema.path("project")) {
      await model.deleteMany({ project: { $in: projects } });
    }
  }
  await Project.deleteMany({ _id: { $in: projects } });

  await Product.deleteMany({ seller: { $in: ids } });
  await Cart.deleteMany({ user: { $in: ids } });
  await MarketOrder.deleteMany({ buyer: { $in: ids } });
  await Notification.deleteMany({ user: { $in: ids } });
  await Session.deleteMany({ user: { $in: ids } });
  await User.deleteMany({ _id: { $in: ids } });
  return { users: ids.length, projects: projects.length };
}
