import type { Request, Response } from "express";
import { isValidObjectId, type HydratedDocument } from "mongoose";
import { z } from "zod";
import {
  MAX_QUALITY_READINGS,
  NotificationType,
  QUALITY_TEST_LABELS,
  QualityTestKind,
  dhakaDateKey,
  judgeQualityTest,
  type QualityTest as QualityTestDto,
} from "@buildora/shared";
import { BuildContract } from "../models/BuildContract";
import { Milestone } from "../models/Milestone";
import { QualityTest, type QualityTestDoc } from "../models/QualityTest";
import { notifyMany } from "../services/notifications";
import { refId } from "../utils/refId";
import { canViewBuild } from "./build.controller";

/**
 * The concrete and steel quality logbook for a build. The engineer on the
 * contract records tests; everyone on the build reads them. A failed test
 * holds its stage's tranche (services/qualityGate.ts) until the engineer adds
 * a note on what was done about it.
 */

type Person = { _id: unknown; name: string };

function toDto(doc: HydratedDocument<QualityTestDoc>): QualityTestDto {
  const milestone = doc.milestone as unknown as { _id: unknown; title: string };
  const recordedBy = doc.recordedBy as unknown as Person;
  const resolvedBy = doc.resolvedBy as unknown as Person | undefined;
  return {
    id: doc._id.toString(),
    milestoneId: String(milestone._id),
    milestoneTitle: milestone.title,
    kind: doc.kind,
    element: doc.element,
    testedOn: doc.testedOn,
    readings: doc.readings,
    designStrengthMpa: doc.designStrengthMpa,
    slumpMinMm: doc.slumpMinMm,
    slumpMaxMm: doc.slumpMaxMm,
    requiredCoverMm: doc.requiredCoverMm,
    labName: doc.labName,
    reportUrl: doc.reportUrl,
    passed: doc.passed,
    reason: doc.reason,
    recordedBy: { id: String(recordedBy._id), name: recordedBy.name },
    resolution:
      doc.resolutionNote && doc.resolvedAt && resolvedBy
        ? {
            note: doc.resolutionNote,
            at: doc.resolvedAt.toISOString(),
            by: { id: String(resolvedBy._id), name: resolvedBy.name },
          }
        : undefined,
    blocking: !doc.passed && !doc.resolvedAt,
    createdAt: doc.createdAt.toISOString(),
  };
}

const PARTS = [
  { path: "milestone", select: "title" },
  { path: "recordedBy", select: "name" },
  { path: "resolvedBy", select: "name" },
];

async function findContract(req: Request, res: Response) {
  const { id } = req.params;
  const contract = isValidObjectId(id) ? await BuildContract.findById(id) : null;
  if (!contract || !canViewBuild(contract, req.auth!)) {
    res.status(404).json({ error: { message: "Build contract not found" } });
    return null;
  }
  return contract;
}

/** GET /api/build/:id/quality — the logbook, newest test first. */
export async function listQualityTests(req: Request, res: Response) {
  const contract = await findContract(req, res);
  if (!contract) return;
  const tests = await QualityTest.find({ buildContract: contract._id })
    .sort({ testedOn: -1, createdAt: -1 })
    .populate(PARTS);
  return res.json({ data: { tests: tests.map(toDto) } });
}

const positive = z.number().positive().max(1000);
const recordSchema = z.object({
  milestoneId: z.string().refine(isValidObjectId, "Pick the stage this test is for"),
  kind: z.enum(QualityTestKind, { message: "Pick a kind of test" }),
  element: z.string().trim().min(2, "Say which part of the building was tested").max(160),
  testedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the test date"),
  readings: z
    .array(positive, { message: "Enter the readings" })
    .min(1, "Enter at least one reading")
    .max(MAX_QUALITY_READINGS),
  designStrengthMpa: positive.optional(),
  slumpMinMm: z.number().min(0).max(300).optional(),
  slumpMaxMm: z.number().min(0).max(300).optional(),
  requiredCoverMm: positive.optional(),
  labName: z.string().trim().max(120).optional(),
  reportUrl: z.url("The report must be a link").max(500).optional(),
});

/** POST /api/build/:id/quality — the engineer records a test. */
export async function recordQualityTest(req: Request, res: Response) {
  const contract = await findContract(req, res);
  if (!contract) return;
  const me = req.auth!.sub;
  if (!contract.engineer || refId(contract.engineer) !== me) {
    return res
      .status(403)
      .json({ error: { message: "Only the engineer on this build records quality tests" } });
  }

  const parsed = recordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid test" } });
  }
  const input = parsed.data;
  if (input.testedOn > dhakaDateKey(new Date())) {
    return res.status(400).json({ error: { message: "A test date can't be in the future" } });
  }

  const milestone = await Milestone.findOne({
    _id: input.milestoneId,
    buildContract: contract._id,
  });
  if (!milestone) return res.status(404).json({ error: { message: "Stage not found" } });

  const verdict = judgeQualityTest(input.kind, input.readings, input);
  if (!verdict) {
    const needs =
      input.kind === QualityTestKind.SLUMP
        ? "the specified slump range"
        : input.kind === QualityTestKind.REBAR_COVER
          ? "the required cover"
          : "the design strength";
    return res.status(400).json({ error: { message: `Enter ${needs} to judge the test against` } });
  }

  const test = await QualityTest.create({
    ...input,
    buildContract: contract._id,
    project: contract.project,
    milestone: milestone._id,
    passed: verdict.passed,
    reason: verdict.reason,
    recordedBy: me,
  });
  await test.populate(PARTS);

  if (!verdict.passed) {
    // The owner pays and the contractor fixes: both need to know straight away.
    void notifyMany([refId(contract.client), refId(contract.contractor)], {
      type: NotificationType.MILESTONE,
      title: `${QUALITY_TEST_LABELS[input.kind]} failed on "${milestone.title}"`,
      body: `${verdict.reason}. The tranche is held until the engineer adds a note on it.`,
      link: `/projects/${refId(contract.project)}`,
      actorId: me,
    });
  }
  return res.status(201).json({ data: { test: toDto(test) } });
}

const resolveSchema = z.object({
  note: z
    .string()
    .trim()
    .min(10, "Say what was done about it: cores taken, member recast, accepted on a check")
    .max(1000),
});

/**
 * POST /api/build/:id/quality/:testId/resolve — the engineer's note on a
 * failed test. The test stays failed; the note is what lifts the hold.
 */
export async function resolveQualityTest(req: Request, res: Response) {
  const contract = await findContract(req, res);
  if (!contract) return;
  const me = req.auth!.sub;
  if (!contract.engineer || refId(contract.engineer) !== me) {
    return res
      .status(403)
      .json({ error: { message: "Only the engineer on this build can resolve a test" } });
  }

  const parsed = resolveSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid note" } });
  }

  const test = isValidObjectId(req.params.testId)
    ? await QualityTest.findOneAndUpdate(
        { _id: req.params.testId, buildContract: contract._id, passed: false, resolvedAt: null },
        { $set: { resolutionNote: parsed.data.note, resolvedAt: new Date(), resolvedBy: me } },
        { returnDocument: "after" }
      ).populate(PARTS)
    : null;
  if (!test) {
    return res.status(404).json({ error: { message: "No unresolved failed test with that id" } });
  }

  void notifyMany([refId(contract.client), refId(contract.contractor)], {
    type: NotificationType.MILESTONE,
    title: `Failed ${QUALITY_TEST_LABELS[test.kind].toLowerCase()} resolved`,
    body: parsed.data.note,
    link: `/projects/${refId(contract.project)}`,
    actorId: me,
  });
  return res.json({ data: { test: toDto(test) } });
}
