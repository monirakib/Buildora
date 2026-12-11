import crypto from "node:crypto";
import type { HydratedDocument } from "mongoose";
import {
  BuildContractStatus,
  ContractStatus,
  InspectionVerdict,
  MilestoneStatus,
  StructuralStatus,
  compareWithLedger,
  type CertificateCheck,
  type CertificatePermitStatus,
  type CertificateSnapshot,
  type CertificateStage,
} from "@buildora/shared";
import type { ProjectDoc } from "../models/Project";
import { Contract } from "../models/Contract";
import { StructuralEngagement } from "../models/StructuralEngagement";
import { EcpsApplication } from "../models/EcpsApplication";
import { BuildContract } from "../models/BuildContract";
import { Milestone } from "../models/Milestone";
import { Handover } from "../models/Handover";
import { User } from "../models/User";
import type { ProgressCertificateDoc } from "../models/ProgressCertificate";
import { heldStages } from "./qualityGate";
import { canonicalize, ledgerTag, ledgerTagMatches } from "./crypto";
import type { Sealed } from "./ledgerIntegrity";

/**
 * Builds, seals and checks progress certificates.
 *
 * Two seals are involved and they answer different questions:
 *
 * 1. The certificate's own seal (an HMAC over its frozen statement) proves the
 *    certificate hasn't been edited since it was issued.
 * 2. The ledger seals on each milestone and on the build contract prove the
 *    payment records the certificate was built from haven't been edited
 *    outside the platform.
 *
 * Checking the first alone would prove only that we once said something.
 * Checking both, and comparing the two, proves that what we said is still
 * true of the ledger today.
 */

/** 20 characters, 120 bits of randomness: long enough that guessing is hopeless. */
export function newCertificateCode(): string {
  return crypto.randomBytes(15).toString("base64url");
}

/** The shape check run before a code reaches the database. */
export function looksLikeCertificateCode(code: string): boolean {
  return /^[A-Za-z0-9_-]{20}$/.test(code);
}

/** The string the certificate seal is computed over. */
function sealedText(fields: {
  code: string;
  project: unknown;
  issuedAt: Date;
  snapshotJson: string;
}): string {
  return canonicalize({
    code: fields.code,
    project: String(fields.project),
    issuedAt: fields.issuedAt,
    snapshot: fields.snapshotJson,
  });
}

export function sealCertificate(fields: {
  code: string;
  project: unknown;
  issuedAt: Date;
  snapshotJson: string;
}): { v: string; tag: string } {
  return ledgerTag(sealedText(fields));
}

export function certificateSealMatches(cert: ProgressCertificateDoc): boolean {
  return ledgerTagMatches(sealedText(cert), cert.seal ?? {});
}

/** Who signed a stage off: the latest passing inspection. */
function signOff(
  inspections: { verdict: InspectionVerdict; inspector: unknown; inspectedAt: Date }[]
): { by?: string; at?: string } {
  const passes = inspections.filter((i) => i.verdict !== InspectionVerdict.FAIL);
  const last = passes[passes.length - 1];
  if (!last) return {};
  const inspector = last.inspector as { name?: string } | null;
  return { by: inspector?.name, at: new Date(last.inspectedAt).toISOString() };
}

/**
 * The project's progress as the ledger says it is right now, together with
 * the sealed records it came from so their own seals can be checked.
 */
export async function currentProgress(
  project: HydratedDocument<ProjectDoc>
): Promise<{ snapshot: CertificateSnapshot; records: Sealed[] }> {
  const [owner, designDone, structuralDone, ecps, build, handover] = await Promise.all([
    User.findById(project.owner).select("name"),
    Contract.exists({ project: project._id, status: ContractStatus.COMPLETED }),
    StructuralEngagement.exists({ project: project._id, status: StructuralStatus.COMPLETED }),
    EcpsApplication.findOne({ project: project._id }).select("completed"),
    BuildContract.findOne({
      project: project._id,
      status: { $in: [BuildContractStatus.ACTIVE, BuildContractStatus.COMPLETED] },
    }).populate<{ contractor: { name?: string } }>("contractor", "name"),
    Handover.findOne({ project: project._id }).select("acceptedByOwner"),
  ]);

  const milestones = build
    ? await Milestone.find({ buildContract: build._id })
        .sort({ order: 1 })
        .populate("inspections.inspector", "name")
    : [];
  const held = build ? await heldStages(build._id) : new Set<string>();

  const stages: CertificateStage[] = milestones.map((m) => {
    const signed = signOff(m.inspections);
    return {
      order: m.order,
      title: m.title,
      status: m.status,
      amountBdt: m.amountBdt,
      releasedAmountBdt: m.status === MilestoneStatus.RELEASED ? (m.releasedAmountBdt ?? 0) : 0,
      releasedAt: m.releasedAt?.toISOString(),
      signedOffBy: signed.by,
      signedOffAt: signed.at,
    };
  });

  const permit: CertificatePermitStatus = !ecps
    ? "NOT_STARTED"
    : ecps.completed
      ? "ISSUED"
      : "IN_PROGRESS";

  const snapshot: CertificateSnapshot = {
    projectTitle: project.title,
    areaName: project.areaName,
    buildingType: project.buildingType,
    floors: project.floors,
    landAreaKatha: project.landAreaKatha,
    ownerName: owner?.name ?? "Owner",
    designApproved: Boolean(designDone),
    structuralApproved: Boolean(structuralDone),
    permit,
    contractorName: build?.contractor?.name,
    contractSumBdt: build?.contractSumBdt ?? 0,
    releasedBdt: stages.reduce((sum, s) => sum + s.releasedAmountBdt, 0),
    stages,
    qualityHolds: held.size,
    handedOver: handover?.acceptedByOwner === true,
  };

  const records: Sealed[] = [...milestones];
  if (build) records.push(build);
  return { snapshot, records };
}

/** Checks an issued certificate against itself and against today's ledger. */
export async function checkCertificate(
  cert: ProgressCertificateDoc,
  project: HydratedDocument<ProjectDoc> | null
): Promise<{ snapshot: CertificateSnapshot; check: CertificateCheck }> {
  const snapshot = JSON.parse(cert.snapshotJson) as CertificateSnapshot;
  const sealIntact = certificateSealMatches(cert);
  const problems: string[] = [];

  if (!sealIntact) {
    problems.push("This certificate's contents don't match its seal: it was changed after issue.");
  }
  if (!project) {
    problems.push("The project this certificate belongs to no longer exists.");
  }

  let ledgerIntact = true;
  let agreesWithLedger = !!project;
  let releasedSince = 0;
  let releasedBdtNow = 0;

  if (project) {
    const now = await currentProgress(project);
    releasedBdtNow = now.snapshot.releasedBdt;

    // An UNSEALED record predates the seals and is let through, as it is
    // everywhere else (see ledgerProblem). Only a wrong tag counts.
    ledgerIntact = now.records.every((r) => r.integrityVerdict() !== "TAMPERED");
    if (!ledgerIntact) {
      problems.push("A payment record behind this certificate fails its integrity check.");
    }

    const compared = compareWithLedger(snapshot.stages, now.snapshot.stages);
    agreesWithLedger = compared.agrees;
    releasedSince = compared.releasedSince;
    problems.push(...compared.problems);
  }

  const revoked = !!cert.revokedAt;
  const verdict = revoked
    ? "REVOKED"
    : sealIntact && ledgerIntact && agreesWithLedger
      ? "VALID"
      : "INVALID";

  return {
    snapshot,
    check: {
      verdict,
      sealIntact,
      ledgerIntact,
      agreesWithLedger,
      releasedSince,
      releasedBdtNow,
      problems,
    },
  };
}
