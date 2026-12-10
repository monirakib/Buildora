import type { HydratedDocument, Types } from "mongoose";
import {
  DEFAULT_MAINTENANCE_TASKS,
  MAINTENANCE_WARNING_DAYS,
  NotificationType,
  WARRANTY_WARNING_DAYS,
  addDays,
  warrantyExpiry,
} from "@buildora/shared";
import { Handover, type HandoverDoc } from "../models/Handover";
import { MaintenanceTask } from "../models/MaintenanceTask";
import { Project, type ProjectDoc } from "../models/Project";
import { notify } from "./notifications";

/**
 * Aftercare once a building is handed over: the maintenance checklist and
 * the reminders for it and for warranties.
 *
 * Every reminder is claimed with a conditional update before it is sent, the
 * same way the land tax reminder is, so the daily job and the scheduler
 * endpoint can both run without anyone hearing twice.
 */

/**
 * Adds the default checklist to a handed-over building, once.
 *
 * The first due date of each job is counted from the handover date. The
 * `maintenanceSeededAt` stamp is claimed first, so two requests arriving
 * together can't both add the list.
 */
export async function seedMaintenance(
  handover: HydratedDocument<HandoverDoc>,
  project: HydratedDocument<ProjectDoc>,
  today: string
): Promise<void> {
  if (!handover.acceptedByOwner || handover.maintenanceSeededAt) return;
  const claimed = await Handover.updateOne(
    { _id: handover._id, maintenanceSeededAt: null },
    { $set: { maintenanceSeededAt: new Date() } }
  );
  if (claimed.modifiedCount !== 1) return;

  const start = handover.handedOverAt?.slice(0, 10) ?? today;
  const tasks = DEFAULT_MAINTENANCE_TASKS.filter((t) => t.needs !== "lift" || project.hasLift);
  await MaintenanceTask.insertMany(
    tasks.map((t) => ({
      project: project._id,
      templateKey: t.key,
      title: t.title,
      note: t.note,
      intervalMonths: t.intervalMonths,
      nextDueAt: warrantyExpiry(start, t.intervalMonths),
    }))
  );
}

/** Tells owners, once per warranty, that one runs out within 30 days. */
export async function warrantyReminders(today: string): Promise<number> {
  const horizon = addDays(today, WARRANTY_WARNING_DAYS);
  const handovers = await Handover.find({
    acceptedByOwner: true,
    warranties: { $elemMatch: { expiresAt: { $gte: today, $lte: horizon } } },
  }).select("project warranties");

  let sent = 0;
  for (const handover of handovers) {
    for (const [index, w] of handover.warranties.entries()) {
      if (w.expiresAt < today || w.expiresAt > horizon) continue;

      const key = `${index}:${w.expiresAt}`;
      const claimed = await Handover.updateOne(
        { _id: handover._id, warrantyReminders: { $ne: key } },
        { $push: { warrantyReminders: key } }
      );
      if (claimed.modifiedCount !== 1) continue;

      const project = await Project.findById(handover.project).select("owner title");
      if (!project) continue;
      await notify(String(project.owner), {
        type: NotificationType.AFTERCARE,
        title: `The ${w.item} warranty runs out on ${w.expiresAt}`,
        body: `${w.provider} covers it until then. If anything it covers needs fixing at ${project.title}, make a claim before it runs out.`,
        link: `/projects/${String(project._id)}?tab=documents`,
      });
      sent++;
    }
  }
  return sent;
}

/**
 * Tells owners which maintenance jobs fall due within a week (or are
 * overdue), once per due date, in one notification per building.
 */
export async function maintenanceReminders(today: string): Promise<number> {
  const horizon = addDays(today, MAINTENANCE_WARNING_DAYS);
  const due = await MaintenanceTask.find({
    nextDueAt: { $lte: horizon },
    $expr: { $ne: ["$remindedFor", "$nextDueAt"] },
  }).select("project title nextDueAt");

  const byProject = new Map<string, { id: Types.ObjectId; titles: string[] }>();
  for (const task of due) {
    const claimed = await MaintenanceTask.updateOne(
      { _id: task._id, nextDueAt: task.nextDueAt, remindedFor: { $ne: task.nextDueAt } },
      { $set: { remindedFor: task.nextDueAt } }
    );
    if (claimed.modifiedCount !== 1) continue;
    const key = String(task.project);
    const entry = byProject.get(key) ?? { id: task.project, titles: [] };
    entry.titles.push(task.title);
    byProject.set(key, entry);
  }

  let sent = 0;
  for (const { id, titles } of byProject.values()) {
    const project = await Project.findById(id).select("owner title");
    if (!project) continue;
    await notify(String(project.owner), {
      type: NotificationType.AFTERCARE,
      title:
        titles.length === 1
          ? `${titles[0]} is due at ${project.title}`
          : `${titles.length} maintenance jobs are due at ${project.title}`,
      body: `Due now or within a week: ${titles.join(", ")}. Mark each one done when it's finished and it comes round again on schedule.`,
      link: `/projects/${String(id)}?tab=documents`,
    });
    sent++;
  }
  return sent;
}
