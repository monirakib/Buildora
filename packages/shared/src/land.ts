import { LandDocKind, LandReadStatus } from "./enums";
import { toAsciiDigits } from "./digits";

/**
 * The land document vault: the deed, khatian, mutation, tax receipt and map
 * a RAJUK application needs, read by AI, checked against the project and
 * against each other, and scored for how ready they are.
 */

export const LAND_DOC_LABELS: Record<LandDocKind, string> = {
  [LandDocKind.DEED]: "Deed of ownership (dolil)",
  [LandDocKind.KHATIAN]: "Khatian (record of rights)",
  [LandDocKind.MUTATION]: "Mutation (namjari) certificate",
  [LandDocKind.TAX_RECEIPT]: "Land tax receipt",
  [LandDocKind.MOUZA_MAP]: "Mouza map",
  [LandDocKind.NON_ENCUMBRANCE]: "Non-encumbrance certificate",
};

/** The papers every RAJUK application asks for (see permitChecklists.ts). */
export const REQUIRED_LAND_DOCS: LandDocKind[] = [
  LandDocKind.DEED,
  LandDocKind.KHATIAN,
  LandDocKind.MUTATION,
  LandDocKind.TAX_RECEIPT,
  LandDocKind.MOUZA_MAP,
];

/** Most papers one project's vault can hold. */
export const MAX_LAND_DOCS = 30;

/** How many days before a tax receipt stops being current the owner is told. */
export const LAND_TAX_WARNING_DAYS = 30;

/** How far a paper's area may differ from the project's before it is flagged. */
export const LAND_AREA_TOLERANCE = 0.05;

/** The units land is measured in on Bangladeshi papers. */
export type LandAreaUnit = "KATHA" | "DECIMAL" | "BIGHA" | "ACRE" | "SQFT" | "OJUTANGSHO";

/**
 * Katha in one of each unit. A katha is 720 sq ft and a decimal (shotangsho)
 * is 435.6 sq ft, so a decimal is 0.605 katha; an acre is 100 decimals; a
 * bigha is 20 katha; an ojutangsho is a hundredth of a decimal.
 */
export const KATHA_PER_UNIT: Record<LandAreaUnit, number> = {
  KATHA: 1,
  DECIMAL: 0.605,
  BIGHA: 20,
  ACRE: 60.5,
  SQFT: 1 / 720,
  OJUTANGSHO: 0.00605,
};

export function toKatha(value: number, unit: LandAreaUnit): number {
  return value * KATHA_PER_UNIT[unit];
}

/** What a land paper says, read by AI or typed by the owner. */
export interface LandDocFields {
  /** The owner (or buyer, on a deed), in English letters. */
  ownerName?: string;
  /** The plot's dag number. */
  dagNumber?: string;
  khatianNumber?: string;
  mouza?: string;
  areaValue?: number;
  areaUnit?: LandAreaUnit;
  /** Tax receipts only: the last day the payment covers, YYYY-MM-DD. */
  taxPaidThrough?: string;
}

export interface LandDocument {
  id: string;
  kind: LandDocKind;
  title: string;
  fileUrl: string;
  uploadedAt: string;
  fields: LandDocFields;
  readStatus: LandReadStatus;
  /** Why a reading failed, or what the reader noticed. */
  readNote?: string;
  /** The owner corrected the details; the reader won't overwrite them. */
  editedByOwner: boolean;
}

export type LandTaxState = "CURRENT" | "DUE_SOON" | "LAPSED";

/**
 * The last day a land tax receipt pays for, from the tax year printed on it.
 *
 * - A financial year such as "2024-2025" or "2024-25" runs July to June, so
 *   it ends on 30 June of the later year. Land development tax has been
 *   charged by financial year since the 2023 Act.
 * - A Bangla year such as "1431" (older receipts) runs from 14 April, so it
 *   ends on 13 April of the Gregorian year 594 later (1431 ends 2025-04-13).
 *
 * Anything else, including a bare Gregorian year, is too ambiguous to turn
 * into a date, and the owner is asked to type it instead.
 */
export function taxPeriodEnd(yearText: string): string | undefined {
  const text = toAsciiDigits(yearText).trim();

  const financial = /^(\d{4})\s*[-\u2013/]\s*(\d{2}|\d{4})$/.exec(text);
  if (financial) {
    const start = Number(financial[1]);
    const end =
      financial[2]!.length === 2
        ? Math.floor(start / 100) * 100 + Number(financial[2])
        : Number(financial[2]);
    if (end !== start + 1) return undefined;
    return `${end}-06-30`;
  }

  const bangla = /^(1[34]\d{2})$/.exec(text);
  if (bangla) return `${Number(bangla[1]) + 594}-04-13`;

  return undefined;
}

/** Days from one YYYY-MM-DD date to another (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return Math.round((Date.UTC(ty!, tm! - 1, td!) - Date.UTC(fy!, fm! - 1, fd!)) / 86_400_000);
}

/**
 * Whether a tax receipt still counts as up to date on `today`. LAPSED means
 * the period it paid for has ended, so RAJUK will ask for a newer receipt.
 */
export function landTaxState(paidThrough: string, today: string): LandTaxState {
  const daysLeft = daysBetween(today, paidThrough);
  if (daysLeft < 0) return "LAPSED";
  if (daysLeft <= LAND_TAX_WARNING_DAYS) return "DUE_SOON";
  return "CURRENT";
}

/** Common spellings of the same name part, folded into one. */
const NAME_VARIANTS: Record<string, string> = {
  mohammad: "md",
  mohammed: "md",
  muhammad: "md",
  muhammed: "md",
  mohd: "md",
  mosammat: "mst",
  mosammet: "mst",
  mossammat: "mst",
};

function nameWords(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .map((w) => NAME_VARIANTS[w] ?? w)
    .filter((w) => w.length > 1);
}

/**
 * Loose enough to survive a reading of a scanned paper: most of the words in
 * the shorter name must appear in the longer one, so "Md. Rahim Uddin" and
 * "Mohammad Rahim Uddin Ahmed" agree, while a different person doesn't.
 */
export function namesAgree(a: string, b: string): boolean {
  const wordsA = nameWords(a);
  const wordsB = nameWords(b);
  if (wordsA.length === 0 || wordsB.length === 0) return false;
  const [shorter, longer] = wordsA.length <= wordsB.length ? [wordsA, wordsB] : [wordsB, wordsA];
  const longerSet = new Set(longer);
  const shared = shorter.filter((w) => longerSet.has(w)).length;
  return shared / shorter.length >= 0.6;
}

/** "দাগ নং ১২৩/৪" and "123 / 4" are the same dag number. */
export function sameNumber(a: string, b: string): boolean {
  const clean = (s: string) => toAsciiDigits(s).replace(/[^0-9/]/g, "");
  return clean(a) !== "" && clean(a) === clean(b);
}

export type LandCheckStatus = "PASS" | "FAIL" | "UNKNOWN";

export interface LandCheck {
  key: string;
  label: string;
  status: LandCheckStatus;
  detail: string;
}

export interface LandAssessment {
  /** Checks passed out of all checks, as a percentage. */
  score: number;
  checks: LandCheck[];
  /** The newest tax receipt's state, when one has been read. */
  tax?: { paidThrough: string; state: LandTaxState };
}

/**
 * Scores how ready a vault is for a RAJUK application.
 *
 * Each check is pass, fail or unknown, and the score is the share that pass,
 * so an unread paper costs points until it is read or typed in. Kept as a
 * list rather than a single number so the owner can see what to fix.
 */
export function assessLandVault(
  docs: Pick<LandDocument, "kind" | "fields" | "title">[],
  project: { landAreaKatha: number; ownerName: string },
  today: string
): LandAssessment {
  const checks: LandCheck[] = [];

  for (const kind of REQUIRED_LAND_DOCS) {
    const has = docs.some((d) => d.kind === kind);
    checks.push({
      key: `has_${kind.toLowerCase()}`,
      label: `${LAND_DOC_LABELS[kind]} uploaded`,
      status: has ? "PASS" : "FAIL",
      detail: has ? "In the vault." : "Not uploaded yet.",
    });
  }

  // Names: the papers that say who owns the land.
  const named = docs.filter(
    (d) =>
      [LandDocKind.DEED, LandDocKind.KHATIAN, LandDocKind.MUTATION].includes(d.kind) &&
      d.fields.ownerName
  );
  const wrongName = named.filter((d) => !namesAgree(d.fields.ownerName!, project.ownerName));
  checks.push({
    key: "owner_name",
    label: "Owner's name matches your account",
    status: named.length === 0 ? "UNKNOWN" : wrongName.length === 0 ? "PASS" : "FAIL",
    detail:
      named.length === 0
        ? "No name has been read from the deed, khatian or mutation yet."
        : wrongName.length === 0
          ? `Matches ${project.ownerName}.`
          : wrongName.map((d) => `${d.title} says "${d.fields.ownerName}".`).join(" ") +
            ` Your account name is "${project.ownerName}".`,
  });

  // Area: the deed and the mutation record the owner's own share. A khatian
  // can record the whole dag, so it isn't compared.
  const measured = docs.filter(
    (d) =>
      [LandDocKind.DEED, LandDocKind.MUTATION].includes(d.kind) &&
      d.fields.areaValue !== undefined &&
      d.fields.areaUnit !== undefined
  );
  const wrongArea = measured.filter((d) => {
    const katha = toKatha(d.fields.areaValue!, d.fields.areaUnit!);
    return Math.abs(katha - project.landAreaKatha) > project.landAreaKatha * LAND_AREA_TOLERANCE;
  });
  checks.push({
    key: "area",
    label: "Land area matches the project",
    status: measured.length === 0 ? "UNKNOWN" : wrongArea.length === 0 ? "PASS" : "FAIL",
    detail:
      measured.length === 0
        ? "No area has been read from the deed or mutation yet."
        : wrongArea.length === 0
          ? `Agrees with the project's ${project.landAreaKatha} katha.`
          : wrongArea
              .map(
                (d) =>
                  `${d.title} says ${d.fields.areaValue} ${d.fields.areaUnit!.toLowerCase()} (${toKatha(d.fields.areaValue!, d.fields.areaUnit!).toFixed(2)} katha).`
              )
              .join(" ") + ` The project says ${project.landAreaKatha} katha.`,
  });

  // Dag number: every paper that names one must name the same one.
  const withDag = docs.filter((d) => d.fields.dagNumber);
  const firstDag = withDag[0]?.fields.dagNumber;
  const dagsAgree = withDag.every((d) => sameNumber(d.fields.dagNumber!, firstDag!));
  checks.push({
    key: "dag",
    label: "Dag number is the same on every paper",
    status: withDag.length < 2 ? "UNKNOWN" : dagsAgree ? "PASS" : "FAIL",
    detail:
      withDag.length < 2
        ? "Needs a dag number from at least two papers to compare."
        : dagsAgree
          ? `All say dag ${toAsciiDigits(firstDag!)}.`
          : withDag.map((d) => `${d.title}: ${d.fields.dagNumber}`).join("; ") + ".",
  });

  // Tax: the newest receipt is the one that counts.
  const receipts = docs
    .filter((d) => d.kind === LandDocKind.TAX_RECEIPT && d.fields.taxPaidThrough)
    .map((d) => d.fields.taxPaidThrough!)
    .sort();
  const paidThrough = receipts[receipts.length - 1];
  const taxState = paidThrough ? landTaxState(paidThrough, today) : undefined;
  checks.push({
    key: "tax",
    label: "Land tax is paid up",
    status: !taxState ? "UNKNOWN" : taxState === "LAPSED" ? "FAIL" : "PASS",
    detail: !paidThrough
      ? "No tax receipt has been read yet."
      : taxState === "LAPSED"
        ? `The newest receipt covers up to ${paidThrough}. Pay this year's tax and upload the new receipt.`
        : `Paid up to ${paidThrough}.`,
  });

  const passed = checks.filter((c) => c.status === "PASS").length;
  return {
    score: Math.round((passed / checks.length) * 100),
    checks,
    tax: paidThrough && taxState ? { paidThrough, state: taxState } : undefined,
  };
}
