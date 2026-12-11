import { MilestoneStatus } from "./enums";

/**
 * A progress certificate: a dated, sealed statement of how far a project has
 * got, for a bank loan officer deciding whether to release the next part of a
 * loan. The officer scans its QR code and the public page re-checks every
 * figure against the escrow ledger as it stands at that moment.
 */

/** Where the RAJUK permit had got to. */
export type CertificatePermitStatus = "NOT_STARTED" | "IN_PROGRESS" | "ISSUED";

/** One construction stage as the certificate recorded it. */
export interface CertificateStage {
  order: number;
  title: string;
  status: MilestoneStatus;
  amountBdt: number;
  /** What the contractor was paid for this stage; 0 until it's released. */
  releasedAmountBdt: number;
  releasedAt?: string;
  /** The engineer who signed the latest passing inspection, and when. */
  signedOffBy?: string;
  signedOffAt?: string;
}

/** Everything the certificate states, frozen when it was issued. */
export interface CertificateSnapshot {
  projectTitle: string;
  areaName: string;
  buildingType: string;
  floors: number;
  landAreaKatha: number;
  ownerName: string;
  designApproved: boolean;
  structuralApproved: boolean;
  permit: CertificatePermitStatus;
  contractorName?: string;
  /** 0 when construction hasn't been contracted yet. */
  contractSumBdt: number;
  releasedBdt: number;
  stages: CertificateStage[];
  /** Stages held back by a failed concrete or steel test. */
  qualityHolds: number;
  handedOver: boolean;
}

/** VALID: sealed, not revoked, and the ledger still backs every paid stage. */
export type CertificateVerdict = "VALID" | "REVOKED" | "INVALID";

export interface CertificateCheck {
  verdict: CertificateVerdict;
  /** The certificate itself is exactly as it was issued. */
  sealIntact: boolean;
  /** No payment record behind it has been edited outside the platform. */
  ledgerIntact: boolean;
  /** Each stage paid at issue is still paid, for the same amount. */
  agreesWithLedger: boolean;
  /** Stages paid after the certificate was issued: progress, not a problem. */
  releasedSince: number;
  /** Released total right now, for comparing with the certified figure. */
  releasedBdtNow: number;
  problems: string[];
}

/** A certificate as its owner sees it. */
export interface ProgressCertificate {
  id: string;
  code: string;
  issuedAt: string;
  revokedAt?: string;
  sentTo: { email: string; at: string }[];
  snapshot: CertificateSnapshot;
}

/** What the public verify page receives. */
export interface PublicCertificate {
  code: string;
  issuedAt: string;
  revokedAt?: string;
  snapshot: CertificateSnapshot;
  check: CertificateCheck;
  checkedAt: string;
}

/** How many times one certificate can be emailed out. */
export const MAX_CERTIFICATE_SENDS = 10;

/**
 * Compares the stages a certificate recorded with the stages as they stand now.
 *
 * Only the paid stages can disagree. Payments on this platform only ever move
 * forward, so a stage that was paid at issue and isn't paid now, or was paid a
 * different amount, means someone changed the record. A stage paid since issue
 * is ordinary progress and is counted, not flagged.
 */
export function compareWithLedger(
  issued: CertificateStage[],
  now: CertificateStage[]
): { agrees: boolean; releasedSince: number; problems: string[] } {
  const problems: string[] = [];
  let releasedSince = 0;

  for (const stage of issued) {
    const current = now.find((s) => s.order === stage.order);
    const label = `Stage ${stage.order} (${stage.title})`;

    if (stage.status !== MilestoneStatus.RELEASED) {
      if (current?.status === MilestoneStatus.RELEASED) releasedSince++;
      continue;
    }

    if (!current) {
      problems.push(`${label} was paid when this was issued but is no longer on the schedule.`);
    } else if (current.status !== MilestoneStatus.RELEASED) {
      problems.push(
        `${label} was paid when this was issued but the ledger no longer shows it paid.`
      );
    } else if (current.releasedAmountBdt !== stage.releasedAmountBdt) {
      problems.push(
        `${label} was paid ${stage.releasedAmountBdt} BDT when this was issued; the ledger now says ${current.releasedAmountBdt} BDT.`
      );
    }
  }

  return { agrees: problems.length === 0, releasedSince, problems };
}
