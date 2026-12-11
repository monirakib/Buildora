import type { Request, Response } from "express";
import { isValidObjectId, type HydratedDocument, type Types } from "mongoose";
import { z } from "zod";
import {
  BuildContractStatus,
  InspectionVerdict,
  MilestoneStatus,
  NotificationType,
  PaymentKind,
  PaymentMethod,
  PHOTO_CHECK_STALE_MS,
  PhotoCheckStatus,
  ProjectStatus,
  UserRole,
  type BuildContract as BuildContractDto,
  type Inspection as InspectionDto,
  type Milestone as MilestoneDto,
} from "@buildora/shared";
import { BuildContract, type BuildContractDoc } from "../models/BuildContract";
import { InspectionTemplate } from "../models/InspectionTemplate";
import { Milestone, type InspectionDoc, type MilestoneDoc } from "../models/Milestone";
import { Project, type ProjectDoc } from "../models/Project";
import { hasLiveDispute } from "./disputes.controller";
import { isGeminiConfigured } from "../services/geminiVision";
import { ledgerProblem, updateLedger } from "../services/ledgerIntegrity";
import { isOwnUpload } from "../services/nidImage";
import { hasQualityHold, heldStages } from "../services/qualityGate";
import { checkClaimPhotos, MAX_CLAIM_PHOTOS } from "../services/sitePhotoCheck";
import { notify } from "../services/notifications";
import { refId } from "../utils/refId";
import { findProjectOr404 } from "./projects.controller";
import { paging, toPage } from "../utils/paging";

/**
 * Construction: the build contract, its milestone schedule, and the engineer
 * sign-off that opens each tranche.
 *
 * The gate is the point of this module. A contractor claiming a stage is done
 * moves it to AWAITING_INSPECTION and nothing else — no money moves until an
 * engineer files a passing inspection, and even then the owner performs the
 * release. Three different people, each doing the one thing they're placed to
 * judge: the contractor knows when they finished, the engineer knows whether
 * it's built right, the owner owns the money.
 */

type UserRefDoc = { _id: unknown; name: string; username: string; company?: string };

function toUserRef(ref: unknown) {
  const u = ref as UserRefDoc | undefined;
  return u && typeof u === "object" && "name" in u
    ? { id: String(u._id), name: u.name, username: u.username, company: u.company }
    : undefined;
}

function toInspectionDto(doc: InspectionDoc, milestoneId: string): InspectionDto {
  return {
    id: doc._id.toString(),
    milestoneId,
    inspector: toUserRef(doc.inspector) ?? { id: refId(doc.inspector), name: "", username: "" },
    templateName: doc.templateName,
    results: doc.results.map((r) => ({ label: r.label, passed: r.passed, note: r.note })),
    verdict: doc.verdict,
    notes: doc.notes,
    photoUrls: doc.photoUrls,
    signature: doc.signature,
    // Listed field by field: a Mongoose subdocument spread copies its internals
    // rather than its data. Same trap as the site diary's weather snapshot.
    location: doc.location
      ? {
          lat: doc.location.lat,
          lng: doc.location.lng,
          address: doc.location.address,
          distanceFromPlotM: doc.location.distanceFromPlotM,
        }
      : undefined,
    inspectedAt: doc.inspectedAt.toISOString(),
  };
}

function toMilestoneDto(doc: HydratedDocument<MilestoneDoc>): MilestoneDto {
  const id = doc._id.toString();
  return {
    id,
    buildContractId: doc.buildContract.toString(),
    projectId: doc.project.toString(),
    order: doc.order,
    title: doc.title,
    description: doc.description,
    amountPct: doc.amountPct,
    amountBdt: doc.amountBdt,
    targetDate: doc.targetDate?.toISOString(),
    status: doc.status,
    claimedAt: doc.claimedAt?.toISOString(),
    claimPhotoUrls: doc.claimPhotoUrls ?? [],
    photoCheck: doc.photoCheck
      ? {
          status: doc.photoCheck.status,
          stageSeen: doc.photoCheck.stageSeen,
          matchesClaim: doc.photoCheck.matchesClaim,
          reason: doc.photoCheck.reason,
          hazards: [...doc.photoCheck.hazards],
          error: doc.photoCheck.error,
          checkedAt: doc.photoCheck.checkedAt?.toISOString(),
        }
      : undefined,
    releasedAt: doc.releasedAt?.toISOString(),
    releasedAmountBdt: doc.releasedAmountBdt,
    inspections: doc.inspections.map((i) => toInspectionDto(i, id)),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toContractDto(
  doc: HydratedDocument<BuildContractDoc>,
  projectTitle: string
): BuildContractDto {
  return {
    id: doc._id.toString(),
    projectId: refId(doc.project),
    projectTitle,
    tenderId: doc.tender.toString(),
    bidId: doc.bid.toString(),
    client: toUserRef(doc.client) ?? { id: refId(doc.client), name: "", username: "" },
    contractor: toUserRef(doc.contractor) ?? { id: refId(doc.contractor), name: "", username: "" },
    engineer: toUserRef(doc.engineer),
    status: doc.status,
    contractSumBdt: doc.contractSumBdt,
    timelineWeeks: doc.timelineWeeks,
    commissionRate: doc.commissionRate,
    payments: doc.payments.map((p) => ({
      kind: p.kind,
      amountBdt: p.amountBdt,
      method: p.method,
      reference: p.reference,
      at: p.at.toISOString(),
    })),
    releasedToContractorBdt: doc.releasedToContractorBdt,
    commissionBdt: doc.commissionBdt,
    cancelReason: doc.cancelReason,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

const withParties = [
  { path: "client", select: "name username company" },
  { path: "contractor", select: "name username company" },
  { path: "engineer", select: "name username company" },
];

/**
 * Everyone with a stake in the build can read it. Exported as `canViewBuild`
 * at the bottom of the file so the assistant's escrow lookup gates on exactly
 * this rule rather than a second copy of it.
 */
function canView(
  contract: HydratedDocument<BuildContractDoc>,
  auth: { sub: string; role: UserRole }
) {
  return (
    refId(contract.client) === auth.sub ||
    refId(contract.contractor) === auth.sub ||
    (contract.engineer && refId(contract.engineer) === auth.sub) ||
    auth.role === UserRole.ADMIN
  );
}

/** Loads a build contract with its parties, or answers 404. */
async function findContractOr404(id: unknown, res: Response) {
  if (typeof id !== "string" || !isValidObjectId(id)) {
    res.status(404).json({ error: { message: "Build contract not found" } });
    return null;
  }
  const contract = await BuildContract.findById(id).populate(withParties);
  if (!contract) {
    res.status(404).json({ error: { message: "Build contract not found" } });
    return null;
  }
  return contract;
}

/** Loads a milestone that really belongs to this contract. */
async function findMilestoneOr404(contractId: Types.ObjectId, milestoneId: unknown, res: Response) {
  if (typeof milestoneId !== "string" || !isValidObjectId(milestoneId)) {
    res.status(404).json({ error: { message: "Milestone not found" } });
    return null;
  }
  const milestone = await Milestone.findOne({
    _id: milestoneId,
    buildContract: contractId,
  }).populate({ path: "inspections.inspector", select: "name username company" });
  if (!milestone) {
    res.status(404).json({ error: { message: "Milestone not found" } });
    return null;
  }
  return milestone;
}

/** Reloads the schedule in build order, with inspectors populated. */
async function loadSchedule(contractId: Types.ObjectId) {
  const [milestones, held] = await Promise.all([
    Milestone.find({ buildContract: contractId })
      .sort({ order: 1 })
      .populate({ path: "inspections.inspector", select: "name username company" }),
    heldStages(contractId),
  ]);
  return milestones.map((m) => ({
    ...toMilestoneDto(m),
    qualityHold: held.has(m._id.toString()) || undefined,
  }));
}

/**
 * GET /api/projects/:id/build — the build contract and its schedule.
 * Answers `{ contract: null }` rather than 404 when there isn't one yet, so the
 * project page can render its empty state without treating it as an error.
 */
export async function getProjectBuild(req: Request, res: Response) {
  const project = await findProjectOr404(req.params.id!, res);
  if (!project) return;

  const contract = await BuildContract.findOne({ project: project._id })
    .sort({ createdAt: -1 })
    .populate(withParties);
  if (!contract) return res.json({ data: { contract: null, milestones: [] } });

  if (!canView(contract, req.auth!)) {
    return res.status(404).json({ error: { message: "Project not found" } });
  }

  return res.json({
    data: {
      contract: toContractDto(contract, project.title),
      milestones: await loadSchedule(contract._id),
    },
  });
}

/**
 * GET /api/build/mine — every build contract the caller is a party to, each
 * with its milestone schedule.
 *
 * The schedules come along because the only question anyone opens this list to
 * answer is "what needs me next", and for an engineer that lives entirely in
 * the milestone statuses — which stages sit in AWAITING_INSPECTION waiting on
 * their signature. Returning contracts alone would force the caller to fetch
 * every project's build panel one at a time just to find that out.
 */
export async function listMyBuildContracts(req: Request, res: Response) {
  const me = req.auth!.sub;
  const mine = { $or: [{ client: me }, { contractor: me }, { engineer: me }] };
  const { skip, limit, pageSize } = paging(req);
  const find = (status: object) =>
    BuildContract.find({ ...mine, status })
      .sort({ createdAt: -1, _id: -1 })
      .populate(withParties)
      .populate({ path: "project", select: "title" });

  // Page 1 carries every site still being built, so no inspection can be
  // missed. Finished and cancelled contracts follow a page at a time.
  const active = skip === 0 ? await find({ $eq: BuildContractStatus.ACTIVE }) : [];
  const found = await find({ $ne: BuildContractStatus.ACTIVE }).skip(skip).limit(limit);
  const { docs, hasMore } = toPage(found, pageSize);
  const contracts = [...active, ...docs];

  // One query for every schedule rather than one per contract. A contract
  // carries about seven stages, so even a busy engineer's list stays small.
  // `milestone.buildContractId` is what the caller groups them back by.
  const milestones = await Milestone.find({
    buildContract: { $in: contracts.map((c) => c._id) },
  })
    .sort({ buildContract: 1, order: 1 })
    .populate({ path: "inspections.inspector", select: "name username company" });

  return res.json({
    data: {
      contracts: contracts.map((c) => {
        const project = c.project as unknown as { title?: string };
        return toContractDto(c, project?.title ?? "");
      }),
      milestones: milestones.map(toMilestoneDto),
      hasMore,
    },
  });
}

const fundSchema = z.object({
  method: z.enum(PaymentMethod, { message: "Pick a payment channel" }),
  reference: z.string().trim().min(4, "Enter the transaction reference").max(120),
});

/**
 * POST /api/build/:id/milestones/:milestoneId/fund — record a tranche deposit
 * made outside the gateway. The gateway path settles through
 * payments.controller.ts instead; both end in `applyMilestoneFunding`.
 */
export async function fundMilestone(req: Request, res: Response) {
  const contract = await findContractOr404(req.params.id, res);
  if (!contract) return;
  if (refId(contract.client) !== req.auth!.sub) {
    return res.status(403).json({ error: { message: "Only the owner funds a milestone" } });
  }

  const milestone = await findMilestoneOr404(contract._id, req.params.milestoneId, res);
  if (!milestone) return;

  const parsed = fundSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid payment" } });
  }

  if (milestone.status !== MilestoneStatus.PENDING) {
    return res.status(409).json({ error: { message: "This milestone is already funded" } });
  }

  const funded = await applyMilestoneFunding(
    contract,
    milestone,
    parsed.data.method,
    parsed.data.reference
  );

  return res.json({
    data: {
      contract: toContractDto(funded, ""),
      milestones: await loadSchedule(contract._id),
    },
  });
}

/**
 * Credits a funded tranche. Shared by the manual form and the gateway callback,
 * so both paths write exactly the same ledger entry and status change.
 */
export async function applyMilestoneFunding(
  contract: HydratedDocument<BuildContractDoc>,
  milestone: HydratedDocument<MilestoneDoc>,
  method: PaymentMethod,
  reference: string
) {
  // `milestone.amountBdt` is about to become a real charge, so its tag is
  // checked before the figure is trusted. Throws rather than returning a
  // response: this runs from the gateway callback as well as from a request,
  // and settling a payment against a doctored amount must stop outright.
  const problem = ledgerProblem(milestone, `milestone ${milestone._id}`);
  if (problem) throw new Error(`${problem.code}: milestone ${milestone._id}`);

  // The milestone is saved first because it is the gate: if the same stage is
  // being funded twice at once, the second save fails here, before any money
  // is written to the ledger.
  milestone.status = MilestoneStatus.FUNDED;
  await milestone.save();

  const updated = await updateLedger(
    () => BuildContract.findById(contract._id).populate(withParties),
    (fresh) => {
      fresh.payments.push({
        kind: PaymentKind.ESCROW_DEPOSIT,
        amountBdt: milestone.amountBdt,
        method,
        reference,
        at: new Date(),
      });
    }
  );

  void notify(refId(contract.contractor), {
    type: NotificationType.MILESTONE,
    title: "Milestone funded",
    body: `"${milestone.title}" is in escrow. You can start this stage.`,
    link: `/projects/${refId(contract.project)}`,
  });

  return updated;
}

const claimSchema = z.object({
  photoUrls: z
    .array(z.url("Each photo must be a valid link"))
    .max(MAX_CLAIM_PHOTOS, `Attach at most ${MAX_CLAIM_PHOTOS} photos`)
    .default([]),
});

/**
 * POST /api/build/:id/milestones/:milestoneId/claim — contractor says it's done.
 *
 * Site photos are optional. When there are some, an AI pre-screen of them
 * starts after the reply (see services/sitePhotoCheck.ts), so the claim itself
 * is never slowed down or blocked by the photo reader.
 */
export async function claimMilestone(req: Request, res: Response) {
  const contract = await findContractOr404(req.params.id, res);
  if (!contract) return;
  if (refId(contract.contractor) !== req.auth!.sub) {
    return res
      .status(403)
      .json({ error: { message: "Only the contractor can mark a stage complete" } });
  }

  const parsed = claimSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid photos" } });
  }
  const photoUrls = parsed.data.photoUrls;
  // Only photos this contractor uploaded. That stops a claim borrowing someone
  // else's pictures, and means the server only ever downloads from our own
  // Cloudinary folder, never from an address somebody typed.
  if (photoUrls.some((url) => !isOwnUpload(url, req.auth!.sub))) {
    return res
      .status(400)
      .json({ error: { message: "Attach photos you uploaded here, not links from elsewhere" } });
  }

  const milestone = await findMilestoneOr404(contract._id, req.params.milestoneId, res);
  if (!milestone) return;

  // FUNDED means the money is waiting; a failed inspection drops back to FUNDED
  // so the contractor can fix the defects and call the engineer again.
  if (milestone.status !== MilestoneStatus.FUNDED) {
    return res.status(409).json({
      error: {
        message:
          milestone.status === MilestoneStatus.PENDING
            ? "The owner hasn't funded this stage yet"
            : "This stage isn't waiting on the contractor",
      },
    });
  }

  milestone.status = MilestoneStatus.AWAITING_INSPECTION;
  milestone.claimedAt = new Date();
  // A new claim replaces the previous claim's photos and their check.
  milestone.claimPhotoUrls = photoUrls;
  const willCheck = photoUrls.length > 0 && isGeminiConfigured();
  milestone.photoCheck = willCheck
    ? { status: PhotoCheckStatus.PENDING, hazards: [], checkedAt: new Date() }
    : undefined;
  await milestone.save();

  if (willCheck) {
    void checkClaimPhotos(milestone._id, milestone.claimedAt).catch((err) =>
      console.error("[photo-check] failed:", err)
    );
  }

  // The engineer is the one who has to act next; the owner is told so nothing
  // happens on their project without them knowing.
  const audience = [contract.engineer, contract.client].filter(Boolean).map(refId);
  for (const userId of new Set(audience)) {
    void notify(userId, {
      type: NotificationType.MILESTONE,
      title: "Stage ready for inspection",
      body: `The contractor says "${milestone.title}" is complete.`,
      link: `/projects/${refId(contract.project)}`,
      actorId: req.auth!.sub,
    });
  }

  return res.json({ data: { milestones: await loadSchedule(contract._id) } });
}

/**
 * POST /api/build/:id/milestones/:milestoneId/photo-check — run the photo
 * pre-screen again, for when the first attempt failed (the reader was busy or
 * unreachable). Open to the contractor and the engineer while the stage is
 * waiting for inspection.
 */
export async function recheckClaimPhotos(req: Request, res: Response) {
  const contract = await findContractOr404(req.params.id, res);
  if (!contract) return;
  const me = req.auth!.sub;
  const isParty =
    refId(contract.contractor) === me || (contract.engineer && refId(contract.engineer) === me);
  if (!isParty) {
    return res.status(403).json({
      error: { message: "Only the contractor or the engineer can re-run the photo check" },
    });
  }

  const milestone = await findMilestoneOr404(contract._id, req.params.milestoneId, res);
  if (!milestone) return;
  if (milestone.status !== MilestoneStatus.AWAITING_INSPECTION || !milestone.claimedAt) {
    return res.status(409).json({ error: { message: "This stage isn't waiting for inspection" } });
  }
  if (milestone.claimPhotoUrls.length === 0) {
    return res.status(409).json({ error: { message: "No photos were attached to this claim" } });
  }
  if (!isGeminiConfigured()) {
    return res.status(503).json({ error: { message: "The photo reader isn't configured" } });
  }
  // A check that is genuinely running is left alone; one that has sat in
  // PENDING for minutes has stalled and may be started again.
  const startedAt = milestone.photoCheck?.checkedAt?.getTime() ?? 0;
  if (
    milestone.photoCheck?.status === PhotoCheckStatus.PENDING &&
    Date.now() - startedAt < PHOTO_CHECK_STALE_MS
  ) {
    return res.status(409).json({ error: { message: "The photos are already being checked" } });
  }

  // Marked pending first with a plain update (not part of the money seal), then
  // checked after the reply, exactly as on the first claim.
  await Milestone.updateOne(
    { _id: milestone._id, claimedAt: milestone.claimedAt },
    {
      $set: {
        photoCheck: { status: PhotoCheckStatus.PENDING, hazards: [], checkedAt: new Date() },
      },
    }
  );
  void checkClaimPhotos(milestone._id, milestone.claimedAt).catch((err) =>
    console.error("[photo-check] failed:", err)
  );

  return res.json({ data: { milestones: await loadSchedule(contract._id) } });
}

const inspectSchema = z.object({
  templateName: z.string().trim().min(1, "Pick a checklist").max(120),
  results: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(200),
        passed: z.boolean(),
        note: z.string().trim().max(500).optional(),
      })
    )
    .min(1, "Work through the checklist"),
  verdict: z.enum(InspectionVerdict, { message: "Give a verdict" }),
  notes: z.string().trim().max(2000).optional(),
  photoUrls: z.array(z.url("Each photo must be a valid link")).max(12).default([]),
  signature: z.string().trim().min(2, "Sign the inspection with your name").max(120),
  location: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      address: z.string().trim().max(300).optional(),
    })
    .optional(),
});

/**
 * Great-circle distance in metres. Used only to record how far the inspector
 * stood from the plot pin, so a reader can judge the evidence for themselves —
 * it deliberately does not block filing. GPS is wrong indoors often enough
 * that refusing an inspection over it would punish honest engineers, and the
 * owner still holds the release either way.
 */
function distanceMetres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/**
 * POST /api/build/:id/milestones/:milestoneId/inspect — the engineer signs.
 *
 * A passing verdict opens the release for the owner; a failing one sends the
 * stage back to the contractor. Either way the inspection is kept forever: the
 * history is the point, not just the latest answer.
 */
export async function inspectMilestone(req: Request, res: Response) {
  const contract = await findContractOr404(req.params.id, res);
  if (!contract) return;

  const isEngineer = contract.engineer && refId(contract.engineer) === req.auth!.sub;
  if (!isEngineer && req.auth!.role !== UserRole.ADMIN) {
    return res.status(403).json({
      error: { message: "Only the project's structural engineer can sign off a stage" },
    });
  }

  const milestone = await findMilestoneOr404(contract._id, req.params.milestoneId, res);
  if (!milestone) return;
  if (milestone.status !== MilestoneStatus.AWAITING_INSPECTION) {
    return res
      .status(409)
      .json({ error: { message: "This stage hasn't been submitted for inspection" } });
  }

  const parsed = inspectSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: {
        message: parsed.error.issues[0]?.message ?? "Invalid inspection",
        details: parsed.error.issues,
      },
    });
  }

  // Record how far the inspector was from the plot, when both points are known.
  const project = await Project.findById(contract.project).select("location title");
  let location = parsed.data.location;
  if (location && project?.location) {
    location = {
      ...location,
      ...{
        distanceFromPlotM: distanceMetres(location, {
          lat: project.location.lat,
          lng: project.location.lng,
        }),
      },
    } as typeof location;
  }

  milestone.inspections.push({
    inspector: req.auth!.sub,
    templateName: parsed.data.templateName,
    results: parsed.data.results,
    verdict: parsed.data.verdict,
    notes: parsed.data.notes,
    photoUrls: parsed.data.photoUrls,
    signature: parsed.data.signature,
    location,
    inspectedAt: new Date(),
  } as never);

  const passed = parsed.data.verdict !== InspectionVerdict.FAIL;
  milestone.status = passed ? MilestoneStatus.INSPECTION_PASSED : MilestoneStatus.FUNDED;
  await milestone.save();

  const audience = [contract.client, contract.contractor].map(refId);
  for (const userId of new Set(audience)) {
    void notify(userId, {
      type: NotificationType.MILESTONE,
      title: passed ? "Inspection passed" : "Inspection failed",
      body: passed
        ? `"${milestone.title}" was signed off by the engineer.`
        : `"${milestone.title}" did not pass, see the engineer's notes.`,
      link: `/projects/${refId(contract.project)}`,
      actorId: req.auth!.sub,
    });
  }

  return res.json({ data: { milestones: await loadSchedule(contract._id) } });
}

/**
 * POST /api/build/:id/milestones/:milestoneId/release — the owner pays out.
 *
 * Only reachable after a passing inspection. Releases the tranche minus the
 * platform commission, exactly as the design and structural contracts do, and
 * closes the whole contract once the last stage is paid.
 */
export async function releaseMilestone(req: Request, res: Response) {
  const contract = await findContractOr404(req.params.id, res);
  if (!contract) return;
  if (refId(contract.client) !== req.auth!.sub) {
    return res.status(403).json({ error: { message: "Only the owner can release a tranche" } });
  }

  const milestone = await findMilestoneOr404(contract._id, req.params.milestoneId, res);
  if (!milestone) return;
  if (milestone.status !== MilestoneStatus.INSPECTION_PASSED) {
    return res.status(409).json({
      error: { message: "An engineer has to pass this stage before the money can be released" },
    });
  }

  // An open dispute freezes this tranche. Without the freeze the owner could
  // simply release the moment the contractor raised one, and the dispute would
  // be decoration — only a supervisor's decision reopens the money.
  if (await hasLiveDispute(milestone._id)) {
    return res.status(409).json({
      error: {
        code: "DISPUTE_OPEN",
        message: "This tranche is frozen while the dispute on it is being reviewed",
      },
    });
  }

  // A failed concrete or steel test holds the money the same way, until the
  // engineer writes down what was done about it (see quality.controller.ts).
  if (await hasQualityHold(milestone._id)) {
    return res.status(409).json({
      error: {
        code: "QUALITY_HOLD",
        message:
          "A quality test on this stage failed. The engineer has to add a note on it before the release",
      },
    });
  }

  // Both records are checked before a figure is read off either of them. This
  // is the largest single payout in the app, and the two numbers it multiplies
  // together — the tranche amount and the commission rate — are exactly what
  // someone editing the database directly would change.
  for (const [doc, label] of [
    [contract, `build contract ${contract._id}`],
    [milestone, `milestone ${milestone._id}`],
  ] as const) {
    const problem = ledgerProblem(doc, label);
    if (problem) {
      const { status, ...error } = problem;
      return res.status(status).json({ error });
    }
  }

  const commission = Math.round(milestone.amountBdt * contract.commissionRate);
  const net = milestone.amountBdt - commission;

  // Saved first, as the gate: a second release of this stage fails on this
  // save, before the ledger is touched.
  milestone.status = MilestoneStatus.RELEASED;
  milestone.releasedAt = new Date();
  milestone.releasedAmountBdt = net;
  await milestone.save();

  // The build is over when every stage has been paid out.
  const outstanding = await Milestone.countDocuments({
    buildContract: contract._id,
    status: { $ne: MilestoneStatus.RELEASED },
  });
  const updated = await updateLedger(
    () => BuildContract.findById(contract._id).populate(withParties),
    (fresh) => {
      fresh.payments.push({ kind: PaymentKind.ESCROW_RELEASE, amountBdt: net, at: new Date() });
      fresh.releasedToContractorBdt += net;
      fresh.commissionBdt += commission;
      if (outstanding === 0) fresh.status = BuildContractStatus.COMPLETED;
    }
  );
  if (outstanding === 0) {
    await Project.findByIdAndUpdate(contract.project, { status: ProjectStatus.COMPLETED });
  }

  void notify(refId(contract.contractor), {
    type: NotificationType.MILESTONE,
    title: "Tranche released",
    body: `${net.toLocaleString()} BDT released for "${milestone.title}".`,
    link: `/projects/${refId(contract.project)}`,
    actorId: req.auth!.sub,
  });

  return res.json({
    data: {
      contract: toContractDto(updated, ""),
      milestones: await loadSchedule(contract._id),
      completed: outstanding === 0,
    },
  });
}

const editMilestoneSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional(),
  targetDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), "Invalid date")
    .optional(),
});

/**
 * PATCH /api/build/:id/milestones/:milestoneId — retitle or date a stage.
 *
 * Only while it is still PENDING, and never the amount: once a stage is funded
 * the parties have agreed what that money is for, and the percentages were
 * frozen against the contract sum at award.
 */
export async function updateMilestone(req: Request, res: Response) {
  const contract = await findContractOr404(req.params.id, res);
  if (!contract) return;
  if (refId(contract.client) !== req.auth!.sub) {
    return res.status(403).json({ error: { message: "Only the owner can edit the schedule" } });
  }

  const milestone = await findMilestoneOr404(contract._id, req.params.milestoneId, res);
  if (!milestone) return;
  if (milestone.status !== MilestoneStatus.PENDING) {
    return res
      .status(409)
      .json({ error: { message: "This stage has already been funded and can't be changed" } });
  }

  const parsed = editMilestoneSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid milestone" } });
  }

  milestone.title = parsed.data.title;
  milestone.description = parsed.data.description;
  milestone.targetDate = parsed.data.targetDate ? new Date(parsed.data.targetDate) : undefined;
  await milestone.save();

  return res.json({ data: { milestones: await loadSchedule(contract._id) } });
}

/** GET /api/inspection-templates — the checklists an engineer can work from. */
export async function listInspectionTemplates(_req: Request, res: Response) {
  const templates = await InspectionTemplate.find({ active: true }).sort({ name: 1 });
  return res.json({
    data: {
      templates: templates.map((t) => ({
        id: t._id.toString(),
        name: t.name,
        description: t.description,
        items: t.items,
        active: t.active,
      })),
    },
  });
}

export { canView as canViewBuild };
export type { ProjectDoc };
