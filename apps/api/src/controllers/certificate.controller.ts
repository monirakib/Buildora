import type { Request, Response } from "express";
import { isValidObjectId, type HydratedDocument } from "mongoose";
import { z } from "zod";
import {
  MAX_CERTIFICATE_SENDS,
  type ProgressCertificate as CertificateDto,
  type CertificateSnapshot,
  type PublicCertificate,
} from "@buildora/shared";
import { env } from "../config/env";
import { Project } from "../models/Project";
import { ProgressCertificate, type ProgressCertificateDoc } from "../models/ProgressCertificate";
import {
  checkCertificate,
  currentProgress,
  looksLikeCertificateCode,
  newCertificateCode,
  sealCertificate,
} from "../services/certificate";
import { isEmailConfigured, sendEmailOrThrow } from "../services/email";
import { findProjectOr404 } from "./projects.controller";

/**
 * Progress certificates: the owner issues one for their bank, and the bank's
 * loan officer checks it on a public page by scanning its QR code.
 *
 * Unlike the family share link, this one carries money and names: a loan
 * officer needs the contract sum, what has been paid, and who signed each
 * stage off. That's acceptable because the owner chooses to issue it and to
 * whom it goes, the code is unguessable, and revoking it takes one click.
 */

/** A project can't pile up endless certificates; old ones can be revoked. */
const MAX_CERTIFICATES_PER_PROJECT = 50;

function toDto(doc: HydratedDocument<ProgressCertificateDoc>): CertificateDto {
  return {
    id: doc._id.toString(),
    code: doc.code,
    issuedAt: doc.issuedAt.toISOString(),
    revokedAt: doc.revokedAt?.toISOString(),
    sentTo: doc.sentTo.map((s) => ({ email: s.email, at: s.at.toISOString() })),
    snapshot: JSON.parse(doc.snapshotJson) as CertificateSnapshot,
  };
}

/** The page a QR code on the certificate opens. */
export function certificateUrl(code: string): string {
  return `${env.WEB_BASE_URL.replace(/\/$/, "")}/c/${code}`;
}

/** The project, if the caller owns it; otherwise answers 404 and returns null. */
async function ownProject(req: Request, res: Response) {
  const project = await findProjectOr404(req.params.id, res);
  if (!project) return null;
  if (String(project.owner) !== req.auth!.sub) {
    res.status(404).json({ error: { message: "Project not found" } });
    return null;
  }
  return project;
}

async function ownCertificate(req: Request, res: Response) {
  const project = await ownProject(req, res);
  if (!project) return null;
  const certId = req.params.certId;
  const cert =
    typeof certId === "string" && isValidObjectId(certId)
      ? await ProgressCertificate.findOne({ _id: certId, project: project._id })
      : null;
  if (!cert) {
    res.status(404).json({ error: { message: "Certificate not found" } });
    return null;
  }
  return { project, cert };
}

/** GET /api/projects/:id/certificates — the owner's certificates, newest first. */
export async function listCertificates(req: Request, res: Response) {
  const project = await ownProject(req, res);
  if (!project) return;
  const certs = await ProgressCertificate.find({ project: project._id }).sort({ issuedAt: -1 });
  return res.json({ data: { certificates: certs.map(toDto) } });
}

/** POST /api/projects/:id/certificates — freeze and seal today's progress. */
export async function issueCertificate(req: Request, res: Response) {
  const project = await ownProject(req, res);
  if (!project) return;

  const count = await ProgressCertificate.countDocuments({ project: project._id });
  if (count >= MAX_CERTIFICATES_PER_PROJECT) {
    return res.status(409).json({
      error: { message: "This project has reached its certificate limit" },
    });
  }

  const { snapshot, records } = await currentProgress(project);

  // A certificate built on an edited payment record would put the platform's
  // name to figures nobody can stand behind, so issuing is refused outright.
  if (records.some((r) => r.integrityVerdict() === "TAMPERED")) {
    return res.status(409).json({
      error: {
        code: "LEDGER_INTEGRITY",
        message:
          "A payment record on this project fails its integrity check, so a certificate can't be issued. Contact a supervisor.",
      },
    });
  }

  const code = newCertificateCode();
  const issuedAt = new Date();
  const snapshotJson = JSON.stringify(snapshot);
  const cert = await ProgressCertificate.create({
    project: project._id,
    issuedBy: req.auth!.sub,
    code,
    issuedAt,
    snapshotJson,
    seal: sealCertificate({ code, project: project._id, issuedAt, snapshotJson }),
  });

  return res.status(201).json({ data: { certificate: toDto(cert) } });
}

/** POST /api/projects/:id/certificates/:certId/revoke — stops it verifying. */
export async function revokeCertificate(req: Request, res: Response) {
  const found = await ownCertificate(req, res);
  if (!found) return;
  const { cert } = found;
  if (!cert.revokedAt) {
    cert.revokedAt = new Date();
    await cert.save();
  }
  return res.json({ data: { certificate: toDto(cert) } });
}

const sendSchema = z.object({
  email: z.email("Enter a valid email address").max(200),
  name: z.string().trim().max(120).optional(),
});

/** POST /api/projects/:id/certificates/:certId/send — email the link to someone. */
export async function sendCertificate(req: Request, res: Response) {
  const parsed = sendSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: { message: parsed.error.issues[0]?.message ?? "Invalid input" } });
  }

  const found = await ownCertificate(req, res);
  if (!found) return;
  const { cert } = found;

  if (cert.revokedAt) {
    return res.status(409).json({ error: { message: "This certificate has been revoked" } });
  }
  if (cert.sentTo.length >= MAX_CERTIFICATE_SENDS) {
    return res.status(409).json({
      error: { message: "This certificate has been sent as many times as it can be" },
    });
  }
  if (!isEmailConfigured()) {
    return res.status(503).json({ error: { message: "Email isn't set up on this server" } });
  }

  const snapshot = JSON.parse(cert.snapshotJson) as CertificateSnapshot;
  const issued = cert.issuedAt.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Dhaka",
  });

  try {
    await sendEmailOrThrow({
      to: parsed.data.email,
      toName: parsed.data.name,
      subject: `Progress certificate for ${snapshot.projectTitle}`,
      accent: snapshot.projectTitle,
      text:
        `${snapshot.ownerName} has shared a Buildora progress certificate for ` +
        `${snapshot.projectTitle} in ${snapshot.areaName}, issued on ${issued}.\n\n` +
        `The link below checks it against the project's escrow ledger at the moment ` +
        `you open it, so it shows whether every stage it lists as paid is still paid.\n\n` +
        `Certificate code: ${cert.code}`,
      link: certificateUrl(cert.code),
      linkLabel: "Check the certificate",
      meta: "The owner can revoke this certificate at any time, after which the link says so.",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "The email couldn't be sent";
    return res.status(502).json({ error: { message } });
  }

  cert.sentTo.push({ email: parsed.data.email.toLowerCase(), at: new Date() });
  await cert.save();
  return res.json({ data: { certificate: toDto(cert) } });
}

/**
 * GET /api/public/certificates/:code — the loan officer's check. No login.
 *
 * Every figure is re-checked on each request, so the answer is about the
 * ledger as it is now, not as it was when the certificate was printed.
 */
export async function getPublicCertificate(req: Request, res: Response) {
  const code = String(req.params.code ?? "");
  if (!looksLikeCertificateCode(code)) {
    return res.status(404).json({ error: { message: "No certificate has this code" } });
  }

  const cert = await ProgressCertificate.findOne({ code });
  if (!cert) {
    return res.status(404).json({ error: { message: "No certificate has this code" } });
  }

  const project = await Project.findById(cert.project);
  const { snapshot, check } = await checkCertificate(cert, project);

  const body: PublicCertificate = {
    code: cert.code,
    issuedAt: cert.issuedAt.toISOString(),
    revokedAt: cert.revokedAt?.toISOString(),
    snapshot,
    check,
    checkedAt: new Date().toISOString(),
  };
  return res.json({ data: { certificate: body } });
}
