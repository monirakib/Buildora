import type { Types } from "mongoose";
import {
  LAND_DOC_LABELS,
  LAND_TAX_WARNING_DAYS,
  LandDocKind,
  LandReadStatus,
  NotificationType,
  landTaxState,
  taxPeriodEnd,
  toAsciiDigits,
  type LandAreaUnit,
  type LandDocFields,
} from "@buildora/shared";
import { LandDocument } from "../models/LandDocument";
import { Project } from "../models/Project";
import { askGeminiWithImages } from "./geminiVision";
import { notify } from "./notifications";

/**
 * Reads land papers with Gemini, and reminds owners about land tax.
 *
 * The reading is a convenience, not a verification: it saves the owner typing
 * the dag number and area off a faded deed, and lets the vault compare the
 * papers with the project and with each other. It says nothing about whether
 * a deed is genuine; only the land office can. The owner can correct anything
 * it reads, and their correction is final.
 */

const AREA_UNITS: LandAreaUnit[] = ["KATHA", "DECIMAL", "BIGHA", "ACRE", "SQFT", "OJUTANGSHO"];

function buildPrompt(kind: LandDocKind): string {
  return `You are reading a Bangladeshi land document. The owner says it is a ${JSON.stringify(LAND_DOC_LABELS[kind])}.

Return ONLY a JSON object, no markdown fence, with these keys:
{
  "readable": boolean,        // false if the file is unreadable or not a land document
  "documentKind": "DEED"|"KHATIAN"|"MUTATION"|"TAX_RECEIPT"|"MOUZA_MAP"|"NON_ENCUMBRANCE"|"OTHER",
  "ownerName": string|null,   // the current owner; on a deed, the buyer (grantee). In English letters
  "dagNumber": string|null,   // the dag (plot) number, as printed
  "khatianNumber": string|null,
  "mouza": string|null,       // the mouza name, in English letters
  "areaValue": number|null,   // the land area this paper gives the owner
  "areaUnit": "KATHA"|"DECIMAL"|"BIGHA"|"ACRE"|"SQFT"|"OJUTANGSHO"|null,
  "taxYearPaid": string|null, // tax receipts only: the latest tax year paid, as printed,
                              // for example "2024-2025" or "1431"
  "note": string|null         // a short reason when readable is false
}

Rules:
- Transcribe only what you can see. Never guess or complete a number.
- Write names in English letters (transliterate Bangla). Write digits as 0-9.
- Area units: শতাংশ or শতক is DECIMAL, কাঠা is KATHA, বিঘা is BIGHA, একর is ACRE,
  অযুতাংশ is OJUTANGSHO, বর্গফুট is SQFT.
- If several owners are listed, give the first one.
- Use null for anything missing or illegible.`;
}

/** What Gemini sends back. Any field may be missing or the wrong type. */
interface RawRead {
  readable?: unknown;
  documentKind?: unknown;
  ownerName?: unknown;
  dagNumber?: unknown;
  khatianNumber?: unknown;
  mouza?: unknown;
  areaValue?: unknown;
  areaUnit?: unknown;
  taxYearPaid?: unknown;
  note?: unknown;
}

function shortText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text ? text.slice(0, max) : undefined;
}

export interface LandRead {
  status: LandReadStatus;
  fields?: LandDocFields;
  note?: string;
}

/**
 * Turns the model's reply into what we store. Nothing in it is trusted: every
 * field is checked, numbers are converted from Bangla digits, and the tax date
 * is worked out here from the printed year, not taken from the model.
 */
export function normaliseLandRead(raw: RawRead | undefined, kind: LandDocKind): LandRead {
  if (!raw || typeof raw !== "object") {
    return { status: LandReadStatus.FAILED, note: "The reader returned something unexpected" };
  }
  if (raw.readable === false) {
    return {
      status: LandReadStatus.UNREADABLE,
      note: shortText(raw.note, 300) ?? "The paper couldn't be read. Try a clearer scan.",
    };
  }

  const area =
    typeof raw.areaValue === "number"
      ? raw.areaValue
      : Number(toAsciiDigits(String(raw.areaValue ?? "")).replace(/[^0-9.]/g, ""));
  const unit = AREA_UNITS.includes(raw.areaUnit as LandAreaUnit)
    ? (raw.areaUnit as LandAreaUnit)
    : undefined;
  const number = (value: unknown) => {
    const text = shortText(value, 60);
    return text ? toAsciiDigits(text) : undefined;
  };

  const fields: LandDocFields = {
    ownerName: shortText(raw.ownerName, 160),
    dagNumber: number(raw.dagNumber),
    khatianNumber: number(raw.khatianNumber),
    mouza: shortText(raw.mouza, 120),
    // An area only means something with its unit.
    areaValue: unit && area > 0 && area < 1_000_000 ? area : undefined,
    areaUnit: unit && area > 0 && area < 1_000_000 ? unit : undefined,
    taxPaidThrough:
      kind === LandDocKind.TAX_RECEIPT && typeof raw.taxYearPaid === "string"
        ? taxPeriodEnd(raw.taxYearPaid)
        : undefined,
  };

  // Said to be one paper, looks like another: worth telling the owner.
  const seen = raw.documentKind;
  let note: string | undefined;
  if (seen === "OTHER") {
    note = `This doesn't look like a ${LAND_DOC_LABELS[kind].toLowerCase()}.`;
  } else if (typeof seen === "string" && seen !== kind && seen in LAND_DOC_LABELS) {
    note = `This looks like a ${LAND_DOC_LABELS[seen as LandDocKind].toLowerCase()}, not a ${LAND_DOC_LABELS[kind].toLowerCase()}.`;
  } else if (kind === LandDocKind.TAX_RECEIPT && !fields.taxPaidThrough) {
    note = "The tax year couldn't be read. Type the date it is paid up to.";
  }

  return { status: LandReadStatus.READ, fields, note };
}

/**
 * Reads one paper and stores what it says.
 *
 * `fileUrl` identifies the upload being read: if the paper was replaced while
 * this was running, the late answer is thrown away. The read details only
 * land if the owner hasn't corrected the paper by hand in the meantime.
 */
export async function readLandDocument(id: Types.ObjectId, fileUrl: string): Promise<void> {
  const doc = await LandDocument.findById(id).select("kind fileUrl");
  if (!doc || doc.fileUrl !== fileUrl) return;

  let read: LandRead;
  try {
    const raw = await askGeminiWithImages<RawRead>(buildPrompt(doc.kind), [fileUrl], {
      allowPdf: true,
    });
    read = normaliseLandRead(raw, doc.kind);
  } catch (err) {
    read = {
      status: LandReadStatus.FAILED,
      note: err instanceof Error ? err.message : "The paper couldn't be read",
    };
  }

  const status = { readStatus: read.status, readNote: read.note, readAt: new Date() };
  if (read.fields) {
    const withFields = await LandDocument.updateOne(
      { _id: id, fileUrl, editedByOwner: false },
      { $set: { ...status, fields: read.fields } }
    );
    if (withFields.matchedCount === 1) return;
  }
  await LandDocument.updateOne({ _id: id, fileUrl }, { $set: status });
}

/** Adds days to a YYYY-MM-DD date. */
function addDays(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

/**
 * Tells each owner, once per receipt, when their newest land tax receipt is
 * about to stop being current, and again once it has.
 *
 * Only the newest receipt per project counts: an old receipt that lapsed
 * years ago means nothing if a current one sits next to it. The reminder is
 * claimed with a conditional update before it is sent, so two runs at once
 * (the daily job and the endpoint, say) still send it only once.
 */
export async function landTaxReminders(today: string): Promise<number> {
  const horizon = addDays(today, LAND_TAX_WARNING_DAYS);
  const newest = await LandDocument.aggregate<{
    _id: Types.ObjectId;
    docId: Types.ObjectId;
    paidThrough: string;
  }>([
    { $match: { kind: LandDocKind.TAX_RECEIPT, "fields.taxPaidThrough": { $type: "string" } } },
    { $sort: { "fields.taxPaidThrough": -1 } },
    {
      $group: {
        _id: "$project",
        docId: { $first: "$_id" },
        paidThrough: { $first: "$fields.taxPaidThrough" },
      },
    },
    { $match: { paidThrough: { $lte: horizon } } },
  ]);

  let sent = 0;
  for (const row of newest) {
    const state = landTaxState(row.paidThrough, today);
    if (state === "CURRENT") continue;

    const marker = state === "DUE_SOON" ? "reminders.dueSoonFor" : "reminders.lapsedFor";
    const claimed = await LandDocument.updateOne(
      { _id: row.docId, [marker]: { $ne: row.paidThrough } },
      { $set: { [marker]: row.paidThrough } }
    );
    if (claimed.modifiedCount !== 1) continue;

    const project = await Project.findById(row._id).select("owner title");
    if (!project) continue;
    await notify(String(project.owner), {
      type: NotificationType.LAND_TAX,
      title:
        state === "DUE_SOON"
          ? `Land tax for ${project.title} runs out on ${row.paidThrough}`
          : `Land tax for ${project.title} is no longer up to date`,
      body:
        state === "DUE_SOON"
          ? "Your newest receipt stops being current soon. RAJUK asks for an up-to-date receipt, so pay this year's tax and upload the new receipt."
          : `Your newest receipt covers up to ${row.paidThrough}. Pay this year's tax and upload the new receipt before you apply to RAJUK.`,
      link: `/projects/${String(row._id)}?tab=rajuk`,
    });
    sent++;
  }
  return sent;
}
