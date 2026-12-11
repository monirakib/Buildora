import type { Request, Response } from "express";
import { isValidObjectId, type HydratedDocument } from "mongoose";
import { z } from "zod";
import {
  MAX_CLAIM_PHOTOS,
  NotificationType,
  daysBetween,
  dhakaDateKey,
  maintenanceState,
  warrantyExpiry,
  warrantyState,
  type Aftercare,
  type MaintenanceTask as MaintenanceTaskDto,
  type WarrantyClaim as WarrantyClaimDto,
} from "@buildora/shared";
import { Handover } from "../models/Handover";
import { MaintenanceTask, type MaintenanceTaskDoc } from "../models/MaintenanceTask";
import { User } from "../models/User";
import { WarrantyClaim, type WarrantyClaimDoc } from "../models/WarrantyClaim";
import { seedMaintenance } from "../services/aftercare";
import { isEmailConfigured, sendEmail, sendEmailOrThrow } from "../services/email";
import { isOwnUpload } from "../services/nidImage";
import { notify } from "../services/notifications";
import { refId } from "../utils/refId";
import { findProjectOr404 } from "./projects.controller";

/**
 * Aftercare on a handed-over building: warranties with their claims, and the
 * maintenance checklist. It's the owner's building now, so only the owner
 * sees it, and only once they've accepted the handover.
 */

/** Claims one project can send in a day: enough for real use, not for spam. */
const MAX_CLAIMS_PER_DAY = 10;

function today(): string {
  return dhakaDateKey(new Date());
}

function taskDto(doc: HydratedDocument<MaintenanceTaskDoc>, day: string): MaintenanceTaskDto {
  return {
    id: doc._id.toString(),
    title: doc.title,
    note: doc.note,
    intervalMonths: doc.intervalMonths,
    lastDoneAt: doc.lastDoneAt,
    nextDueAt: doc.nextDueAt,
    state: maintenanceState(doc.nextDueAt, day),
  };
}

function claimDto(doc: HydratedDocument<WarrantyClaimDoc>): WarrantyClaimDto {
  return {
    id: doc._id.toString(),
    warrantyIndex: doc.warrantyIndex,
    item: doc.item,
    provider: doc.provider,
    description: doc.description,
    photoUrls: doc.photoUrls,
    sentToEmail: doc.sentToEmail,
    notifiedContractor: doc.notifiedContractor,
    status: doc.status,
    resolutionNote: doc.resolutionNote,
    createdAt: doc.createdAt.toISOString(),
    resolvedAt: doc.resolvedAt?.toISOString(),
  };
}

/**
 * The owner's project and its accepted handover, or an answer saying why not:
 * 404 to anyone but the owner, 409 before the handover is accepted.
 */
async function loadAftercare(req: Request, res: Response) {
  const project = await findProjectOr404(req.params.id, res);
  if (!project) return null;
  if (refId(project.owner) !== req.auth!.sub) {
    res.status(404).json({ error: { message: "Project not found" } });
    return null;
  }
  const handover = await Handover.findOne({ project: project._id });
  if (!handover?.acceptedByOwner) {
    res.status(409).json({
      error: { code: "NOT_HANDED_OVER", message: "Aftercare starts once you accept the handover" },
    });
    return null;
  }
  return { project, handover };
}

/** GET /api/projects/:id/aftercare */
export async function getAftercare(req: Request, res: Response) {
  const loaded = await loadAftercare(req, res);
  if (!loaded) return;
  const { project, handover } = loaded;
  const day = today();

  await seedMaintenance(handover, project, day);
  const [tasks, claims] = await Promise.all([
    MaintenanceTask.find({ project: project._id }).sort({ nextDueAt: 1 }),
    WarrantyClaim.find({ project: project._id }).sort({ createdAt: -1 }),
  ]);

  const body: Aftercare = {
    handedOverAt: handover.handedOverAt,
    warranties: handover.warranties.map((w, index) => ({
      index,
      item: w.item,
      provider: w.provider,
      months: w.months,
      startsAt: w.startsAt,
      expiresAt: w.expiresAt,
      documentUrl: w.documentUrl,
      state: warrantyState(w.expiresAt, day),
      daysLeft: daysBetween(day, w.expiresAt),
    })),
    claims: claims.map(claimDto),
    tasks: tasks.map((t) => taskDto(t, day)),
    hasContractor: Boolean(project.contractor),
  };
  return res.json({ data: { aftercare: body } });
}

const taskSchema = z.object({
  title: z.string().trim().min(3, "Name the job").max(120),
  note: z.string().trim().max(400).optional(),
  intervalMonths: z.coerce.number().int().min(1).max(120),
});

/** POST /api/projects/:id/aftercare/tasks — the owner's own recurring job. */
export async function addMaintenanceTask(req: Request, res: Response) {
  const parsed = taskSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid input" } });
  }
  const loaded = await loadAftercare(req, res);
  if (!loaded) return;
  if ((await MaintenanceTask.countDocuments({ project: loaded.project._id })) >= 40) {
    return res.status(409).json({ error: { message: "The checklist is full" } });
  }

  const day = today();
  const task = await MaintenanceTask.create({
    project: loaded.project._id,
    title: parsed.data.title,
    note: parsed.data.note || undefined,
    intervalMonths: parsed.data.intervalMonths,
    nextDueAt: warrantyExpiry(day, parsed.data.intervalMonths),
  });
  return res.status(201).json({ data: { task: taskDto(task, day) } });
}

async function ownTask(req: Request, res: Response) {
  const loaded = await loadAftercare(req, res);
  if (!loaded) return null;
  const taskId = req.params.taskId;
  const task =
    typeof taskId === "string" && isValidObjectId(taskId)
      ? await MaintenanceTask.findOne({ _id: taskId, project: loaded.project._id })
      : null;
  if (!task) {
    res.status(404).json({ error: { message: "Task not found" } });
    return null;
  }
  return task;
}

const doneSchema = z.object({ doneOn: z.iso.date("Use a date like 2026-05-01").optional() });

/**
 * POST /api/projects/:id/aftercare/tasks/:taskId/done — the job was done, so
 * the next one is due an interval after the day it was done.
 */
export async function completeMaintenanceTask(req: Request, res: Response) {
  const parsed = doneSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid input" } });
  }
  const task = await ownTask(req, res);
  if (!task) return;

  const day = today();
  const doneOn = parsed.data.doneOn ?? day;
  if (doneOn > day) {
    return res.status(400).json({ error: { message: "That date hasn't happened yet" } });
  }
  task.lastDoneAt = doneOn;
  task.nextDueAt = warrantyExpiry(doneOn, task.intervalMonths);
  task.remindedFor = undefined;
  await task.save();
  return res.json({ data: { task: taskDto(task, day) } });
}

/** DELETE /api/projects/:id/aftercare/tasks/:taskId */
export async function removeMaintenanceTask(req: Request, res: Response) {
  const task = await ownTask(req, res);
  if (!task) return;
  await task.deleteOne();
  return res.json({ data: { ok: true } });
}

const claimSchema = z.object({
  warrantyIndex: z.number().int().min(0),
  description: z.string().trim().min(10, "Describe the problem in a sentence or two").max(2000),
  photoUrls: z
    .array(z.url())
    .max(MAX_CLAIM_PHOTOS, `At most ${MAX_CLAIM_PHOTOS} photos`)
    .default([]),
  notifyContractor: z.boolean().default(false),
  toEmail: z.preprocess(
    (v) => (v === "" || v == null ? undefined : v),
    z.email("Enter a valid email address").max(200).optional()
  ),
});

/**
 * POST /api/projects/:id/aftercare/claims — sends a claim to whoever honours
 * the warranty: the project's contractor on the platform, an email address,
 * or both. An email that can't be sent stops the claim, so the owner never
 * believes a provider was told when they weren't.
 */
export async function makeWarrantyClaim(req: Request, res: Response) {
  const parsed = claimSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid input" } });
  }
  const loaded = await loadAftercare(req, res);
  if (!loaded) return;
  const { project, handover } = loaded;
  const input = parsed.data;
  const me = req.auth!.sub;

  const warranty = handover.warranties[input.warrantyIndex];
  if (!warranty) {
    return res.status(404).json({ error: { message: "Warranty not found" } });
  }
  const day = today();
  if (warrantyState(warranty.expiresAt, day) === "EXPIRED") {
    return res
      .status(409)
      .json({ error: { message: `This warranty ran out on ${warranty.expiresAt}` } });
  }
  if (input.photoUrls.some((url) => !isOwnUpload(url, me))) {
    return res.status(400).json({ error: { message: "Upload the photos through Buildora" } });
  }
  const notifyContractor = input.notifyContractor && Boolean(project.contractor);
  if (!notifyContractor && !input.toEmail) {
    return res.status(400).json({ error: { message: "Choose who to send the claim to" } });
  }
  const since = new Date(Date.now() - 86_400_000);
  if (
    (await WarrantyClaim.countDocuments({ project: project._id, createdAt: { $gte: since } })) >=
    MAX_CLAIMS_PER_DAY
  ) {
    return res.status(429).json({ error: { message: "Too many claims today, try tomorrow" } });
  }

  const owner = await User.findById(me).select("name email phone");
  const photoLines = input.photoUrls.map((url, i) => `Photo ${i + 1}: ${url}`).join("\n");
  const text =
    `${owner?.name ?? "The owner"} is claiming under the warranty for ` +
    `"${warranty.item}" at ${project.title}, ${project.address}, ${project.areaName}. ` +
    `It was given by ${warranty.provider} and runs until ${warranty.expiresAt}.\n\n` +
    `The problem:\n${input.description}\n\n` +
    (photoLines ? `${photoLines}\n\n` : "") +
    `Contact the owner: ${owner?.email ?? ""}${owner?.phone ? `, ${owner.phone}` : ""}`;
  const subject = `Warranty claim: ${warranty.item}`;

  if (input.toEmail) {
    if (!isEmailConfigured()) {
      return res.status(503).json({ error: { message: "Email isn't set up on this server" } });
    }
    try {
      await sendEmailOrThrow({
        to: input.toEmail,
        subject,
        accent: warranty.item,
        text,
        category: NotificationType.AFTERCARE,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "The email couldn't be sent";
      return res.status(502).json({ error: { message } });
    }
  }

  const claim = await WarrantyClaim.create({
    project: project._id,
    owner: me,
    warrantyIndex: input.warrantyIndex,
    item: warranty.item,
    provider: warranty.provider,
    expiresAt: warranty.expiresAt,
    description: input.description,
    photoUrls: input.photoUrls,
    sentToEmail: input.toEmail,
    notifiedContractor: notifyContractor,
  });

  if (notifyContractor) {
    const contractorId = refId(project.contractor!);
    await notify(contractorId, {
      type: NotificationType.AFTERCARE,
      title: subject,
      body: `${owner?.name ?? "The owner"} reports a problem at ${project.title}: ${input.description.slice(0, 200)}`,
      link: `/projects/${String(project._id)}`,
      actorId: me,
    });
    // Email as well, best effort: the in-app notice is the one that counts.
    const contractor = await User.findById(contractorId).select("name email");
    if (contractor?.email) {
      void sendEmail({
        to: contractor.email,
        toName: contractor.name,
        subject,
        accent: warranty.item,
        text,
        category: NotificationType.AFTERCARE,
      });
    }
  }

  return res.status(201).json({ data: { claim: claimDto(claim) } });
}

const resolveSchema = z.object({
  note: z.string().trim().min(3, "Say what was done").max(1000),
});

/** POST /api/projects/:id/aftercare/claims/:claimId/resolve */
export async function resolveWarrantyClaim(req: Request, res: Response) {
  const parsed = resolveSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid input" } });
  }
  const loaded = await loadAftercare(req, res);
  if (!loaded) return;
  const claimId = req.params.claimId;
  const claim =
    typeof claimId === "string" && isValidObjectId(claimId)
      ? await WarrantyClaim.findOne({ _id: claimId, project: loaded.project._id })
      : null;
  if (!claim) return res.status(404).json({ error: { message: "Claim not found" } });

  claim.status = "RESOLVED";
  claim.resolutionNote = parsed.data.note;
  claim.resolvedAt = new Date();
  await claim.save();
  return res.json({ data: { claim: claimDto(claim) } });
}
