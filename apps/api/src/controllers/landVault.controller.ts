import type { Request, Response } from "express";
import { isValidObjectId, type HydratedDocument } from "mongoose";
import { z } from "zod";
import {
  LAND_DOC_LABELS,
  LandDocKind,
  LandReadStatus,
  MAX_LAND_DOCS,
  UserRole,
  assessLandVault,
  dhakaDateKey,
  type LandDocument as LandDocumentDto,
} from "@buildora/shared";
import { LandDocument, type LandDocumentDoc } from "../models/LandDocument";
import type { ProjectDoc } from "../models/Project";
import { User } from "../models/User";
import { isGeminiConfigured } from "../services/geminiVision";
import { readLandDocument } from "../services/landVault";
import { isOwnUpload } from "../services/nidImage";
import { refId } from "../utils/refId";
import { findProjectOr404 } from "./projects.controller";

/**
 * The land document vault on a project.
 *
 * The owner uploads and corrects; the project's architect and engineer, who
 * prepare the RAJUK application, can read. Land papers name the owner and
 * the plot, so nobody else on the project (the contractor, say) sees them.
 */

function toDto(doc: HydratedDocument<LandDocumentDoc>): LandDocumentDto {
  const f = doc.fields ?? {};
  return {
    id: doc._id.toString(),
    kind: doc.kind,
    title: doc.title,
    fileUrl: doc.fileUrl,
    uploadedAt: doc.createdAt.toISOString(),
    fields: {
      ownerName: f.ownerName,
      dagNumber: f.dagNumber,
      khatianNumber: f.khatianNumber,
      mouza: f.mouza,
      areaValue: f.areaValue,
      areaUnit: f.areaUnit,
      taxPaidThrough: f.taxPaidThrough,
    },
    readStatus: doc.readStatus,
    readNote: doc.readNote,
    editedByOwner: doc.editedByOwner,
  };
}

function isOwner(project: HydratedDocument<ProjectDoc>, userId: string) {
  return refId(project.owner) === userId;
}

function canReadVault(project: HydratedDocument<ProjectDoc>, req: Request) {
  const me = req.auth!.sub;
  return (
    isOwner(project, me) ||
    (project.architect && refId(project.architect) === me) ||
    (project.engineer && refId(project.engineer) === me) ||
    req.auth!.role === UserRole.ADMIN
  );
}

/** The project, if the caller owns it; otherwise answers 404 and returns null. */
async function ownProject(req: Request, res: Response) {
  const project = await findProjectOr404(req.params.id, res);
  if (!project) return null;
  if (!isOwner(project, req.auth!.sub)) {
    res.status(404).json({ error: { message: "Project not found" } });
    return null;
  }
  return project;
}

async function ownDocument(req: Request, res: Response) {
  const project = await ownProject(req, res);
  if (!project) return null;
  const docId = req.params.docId;
  const doc =
    typeof docId === "string" && isValidObjectId(docId)
      ? await LandDocument.findOne({ _id: docId, project: project._id })
      : null;
  if (!doc) {
    res.status(404).json({ error: { message: "Document not found" } });
    return null;
  }
  return { project, doc };
}

/** Starts a reading in the background, if a reader is configured. */
function startReading(doc: HydratedDocument<LandDocumentDoc>) {
  void readLandDocument(doc._id, doc.fileUrl).catch((err) =>
    console.error("[land-vault] reading failed:", err)
  );
}

/** GET /api/projects/:id/land-docs — the papers and how ready they are. */
export async function listLandDocs(req: Request, res: Response) {
  const project = await findProjectOr404(req.params.id, res);
  if (!project) return;
  if (!canReadVault(project, req)) {
    return res.status(404).json({ error: { message: "Project not found" } });
  }

  const [docs, owner] = await Promise.all([
    LandDocument.find({ project: project._id }).sort({ createdAt: -1 }),
    User.findById(project.owner).select("name"),
  ]);
  const documents = docs.map(toDto);
  const assessment = assessLandVault(
    documents,
    { landAreaKatha: project.landAreaKatha, ownerName: owner?.name ?? "" },
    dhakaDateKey(new Date())
  );

  return res.json({
    data: { documents, assessment, canEdit: isOwner(project, req.auth!.sub) },
  });
}

const createSchema = z.object({
  kind: z.enum(LandDocKind),
  fileUrl: z.url("Upload the file first").max(500),
  title: z.string().trim().max(160).optional(),
});

/** POST /api/projects/:id/land-docs — add one paper and start reading it. */
export async function addLandDoc(req: Request, res: Response) {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid input" } });
  }
  const project = await ownProject(req, res);
  if (!project) return;

  // Only the owner's own uploads: the reader downloads the file, and it must
  // never be pointed at an address someone typed.
  if (!isOwnUpload(parsed.data.fileUrl, req.auth!.sub)) {
    return res.status(400).json({ error: { message: "Upload the file through Buildora first" } });
  }
  if ((await LandDocument.countDocuments({ project: project._id })) >= MAX_LAND_DOCS) {
    return res.status(409).json({ error: { message: "The vault is full; remove an old paper" } });
  }

  const reading = isGeminiConfigured();
  const doc = await LandDocument.create({
    project: project._id,
    uploader: req.auth!.sub,
    kind: parsed.data.kind,
    title: parsed.data.title || LAND_DOC_LABELS[parsed.data.kind],
    fileUrl: parsed.data.fileUrl,
    readStatus: reading ? LandReadStatus.READING : LandReadStatus.NOT_READ,
  });
  if (reading) startReading(doc);

  return res.status(201).json({ data: { document: toDto(doc) } });
}

/** Optional text: an empty string clears the field. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || undefined)
    .optional();

const fieldsSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  ownerName: optionalText(160),
  dagNumber: optionalText(60),
  khatianNumber: optionalText(60),
  mouza: optionalText(120),
  areaValue: z.number().positive().max(1_000_000).nullable().optional(),
  areaUnit: z
    .enum(["KATHA", "DECIMAL", "BIGHA", "ACRE", "SQFT", "OJUTANGSHO"])
    .nullable()
    .optional(),
  taxPaidThrough: z.iso.date("Use a date like 2026-06-30").nullable().optional(),
});

/**
 * PATCH /api/projects/:id/land-docs/:docId — the owner corrects what was read.
 * Their correction is final: the reader never overwrites it afterwards.
 */
export async function updateLandDoc(req: Request, res: Response) {
  const parsed = fieldsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid input" } });
  }
  const found = await ownDocument(req, res);
  if (!found) return;
  const { doc } = found;
  const input = parsed.data;

  if (input.title) doc.title = input.title;
  const fields = doc.fields ?? {};
  for (const key of ["ownerName", "dagNumber", "khatianNumber", "mouza"] as const) {
    if (key in input) fields[key] = input[key];
  }
  if ("areaValue" in input) fields.areaValue = input.areaValue ?? undefined;
  if ("areaUnit" in input) fields.areaUnit = input.areaUnit ?? undefined;
  if ("taxPaidThrough" in input) fields.taxPaidThrough = input.taxPaidThrough ?? undefined;
  doc.fields = fields;
  doc.editedByOwner = true;
  await doc.save();

  return res.json({ data: { document: toDto(doc) } });
}

/** POST /api/projects/:id/land-docs/:docId/read — read it again. */
export async function rereadLandDoc(req: Request, res: Response) {
  const found = await ownDocument(req, res);
  if (!found) return;
  const { doc } = found;
  if (!isGeminiConfigured()) {
    return res.status(503).json({ error: { message: "The document reader isn't configured" } });
  }
  // Asking again means wanting the reader's answer, so earlier corrections
  // stop protecting the fields.
  doc.readStatus = LandReadStatus.READING;
  doc.readNote = undefined;
  doc.editedByOwner = false;
  await doc.save();
  startReading(doc);
  return res.json({ data: { document: toDto(doc) } });
}

/** DELETE /api/projects/:id/land-docs/:docId */
export async function removeLandDoc(req: Request, res: Response) {
  const found = await ownDocument(req, res);
  if (!found) return;
  await found.doc.deleteOne();
  return res.json({ data: { ok: true } });
}
