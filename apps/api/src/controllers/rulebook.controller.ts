import type { NextFunction, Request, Response } from "express";
import { isValidObjectId, type HydratedDocument } from "mongoose";
import multer from "multer";
import { z } from "zod";
import type { RuleDocumentSummary } from "@buildora/shared";
import { RuleDocument, type RuleDocumentDoc } from "../models/RuleDocument";
import { addRuleDocument, removeRuleDocument, RulebookError } from "../services/rulebook";

const upload = multer({
  storage: multer.memoryStorage(), // read, not kept: only the text is stored
  limits: { fileSize: 10 * 1024 * 1024 },
}).single("file");

/** Reads the uploaded file, turning multer's "too big" into a readable 400. */
export function readRuleFile(req: Request, res: Response, next: NextFunction) {
  upload(req, res, (err) => {
    if (err) return res.status(400).json({ error: { message: "The file must be 10 MB or less" } });
    next();
  });
}

const detailsSchema = z.object({
  title: z.string().trim().min(3, "Give the document a title").max(160),
  authority: z.string().trim().max(80).optional(),
  effectiveDate: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2025-01-31")
      .optional()
  ),
});

function toSummary(doc: HydratedDocument<RuleDocumentDoc>): RuleDocumentSummary {
  return {
    id: String(doc._id),
    title: doc.title,
    authority: doc.authority,
    effectiveDate: doc.effectiveDate,
    pageCount: doc.pageCount,
    passageCount: doc.passageCount,
    createdAt: doc.createdAt.toISOString(),
  };
}

/** GET /api/admin/rulebook — every uploaded document. */
export async function listRuleDocuments(_req: Request, res: Response) {
  const docs = await RuleDocument.find().sort({ createdAt: -1 });
  return res.json({ data: { documents: docs.map(toSummary) } });
}

/** POST /api/admin/rulebook — add a PDF or text file (multipart field "file"). */
export async function uploadRuleDocument(req: Request, res: Response) {
  const parsed = detailsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { message: parsed.error.issues[0]!.message } });
  }
  if (!req.file || !/\.(pdf|txt|md)$/i.test(req.file.originalname)) {
    return res.status(400).json({ error: { message: "Choose a PDF, .txt or .md file" } });
  }

  try {
    const doc = await addRuleDocument(req.file.buffer, req.file.originalname, {
      ...parsed.data,
      uploadedBy: req.auth!.sub,
    });
    return res.status(201).json({ data: { document: toSummary(doc) } });
  } catch (err) {
    if (err instanceof RulebookError) {
      return res.status(422).json({ error: { message: err.message } });
    }
    throw err;
  }
}

/** DELETE /api/admin/rulebook/:id — remove a document and its passages. */
export async function deleteRuleDocument(req: Request, res: Response) {
  const { id } = req.params;
  const doc = typeof id === "string" && isValidObjectId(id) && (await RuleDocument.findById(id));
  if (!doc) return res.status(404).json({ error: { message: "Document not found" } });
  await removeRuleDocument(doc._id);
  return res.json({ data: { ok: true } });
}
