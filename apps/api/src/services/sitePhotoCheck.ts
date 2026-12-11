import type { Types } from "mongoose";
import { PhotoCheckStatus, PhotoMatch } from "@buildora/shared";
import { Milestone, type SitePhotoCheckDoc } from "../models/Milestone";
import { askGeminiWithImages } from "./geminiVision";

/**
 * The AI pre-screen of a milestone claim.
 *
 * When a contractor says a stage is finished they can attach site photos.
 * Gemini looks at them and answers three questions: what stage do the photos
 * show, is that the stage being claimed, and are there visible hazards. The
 * engineer reads the answer before going to site. It is advice only: the
 * engineer still inspects and signs, and nothing about the money depends on it.
 */

/** At most this many photos are attached to one claim, and all are checked. */
export const MAX_CLAIM_PHOTOS = 6;

function buildPrompt(stage: { title: string; description?: string }) {
  // JSON.stringify quotes the text, so a stage title can't break out of its
  // line and pose as an instruction.
  return `You are helping a structural engineer in Bangladesh pre-screen a contractor's claim
that a construction stage is finished. You are given site photos the contractor attached.

The stage claimed as finished:
- Title: ${JSON.stringify(stage.title)}
- Details: ${JSON.stringify(stage.description ?? "")}

Return ONLY a JSON object, no markdown fence, with these keys:
{
  "photosShowSite": boolean,  // false if the photos are not of a building site under construction
  "stageSeen": string|null,   // the stage the photos show, in a few words, for example
                              // "column reinforcement before casting", "slab shuttering",
                              // "cast RCC slab", "brickwork", "plastering", "tiling"
  "matchesClaim": "YES"|"NO"|"UNCLEAR", // do the photos show the claimed stage, finished?
  "reason": string,           // one or two sentences naming what is visible and why
  "hazards": string[]         // visible safety hazards, each a short phrase, for example
                              // "open slab edge without railing", "workers without helmets";
                              // an empty list if none are visible
}

Rules:
- Describe only what you can see. Never assume work that isn't visible.
- Answer "UNCLEAR" when the photos don't show enough to tell.
- Your answer is a pre-screen for a qualified engineer, who makes the decision.`;
}

/** What Gemini sends back, before it is checked. Any field may be missing or the wrong type. */
interface RawCheck {
  photosShowSite?: unknown;
  stageSeen?: unknown;
  matchesClaim?: unknown;
  reason?: unknown;
  hazards?: unknown;
}

/** Trims a value to a short string, or undefined when it isn't usable text. */
function shortText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text ? text.slice(0, max) : undefined;
}

/**
 * Turns the model's reply into what we store. A model's JSON is not trusted:
 * every field is checked, an unknown verdict becomes UNCLEAR, and the hazard
 * list is capped so a rambling reply can't fill the page.
 */
export function normaliseCheck(raw: RawCheck | undefined): Omit<SitePhotoCheckDoc, "checkedAt"> {
  if (!raw || typeof raw !== "object") {
    return {
      status: PhotoCheckStatus.FAILED,
      hazards: [],
      error: "The photo reader returned something unexpected",
    };
  }

  const hazards = Array.isArray(raw.hazards)
    ? raw.hazards
        .map((h) => shortText(h, 120))
        .filter((h): h is string => h !== undefined)
        .slice(0, 8)
    : [];

  // Photos that aren't of a building site can't support the claim at all.
  if (raw.photosShowSite === false) {
    return {
      status: PhotoCheckStatus.DONE,
      matchesClaim: PhotoMatch.NO,
      reason: shortText(raw.reason, 400) ?? "The photos don't appear to show a building site.",
      hazards,
    };
  }

  const verdicts = Object.values(PhotoMatch) as string[];
  const matchesClaim = verdicts.includes(raw.matchesClaim as string)
    ? (raw.matchesClaim as PhotoMatch)
    : PhotoMatch.UNCLEAR;

  return {
    status: PhotoCheckStatus.DONE,
    stageSeen: shortText(raw.stageSeen, 120),
    matchesClaim,
    reason: shortText(raw.reason, 400),
    hazards,
  };
}

/**
 * Runs the check for one claim and stores the result.
 *
 * `claimedAt` identifies the claim being checked. If the contractor has claimed
 * again since (after a failed inspection, say), the stored claim time differs
 * and this older result is thrown away instead of overwriting the new one.
 *
 * The result is written with `updateOne`, which touches only `photoCheck`. The
 * milestone's money fields and status are sealed (see ledgerIntegrity.ts) and
 * are never changed here.
 */
export async function checkClaimPhotos(milestoneId: Types.ObjectId, claimedAt: Date) {
  const milestone = await Milestone.findById(milestoneId).select(
    "title description claimPhotoUrls claimedAt"
  );
  if (!milestone || milestone.claimedAt?.getTime() !== claimedAt.getTime()) return;
  if (milestone.claimPhotoUrls.length === 0) return;

  let result: Omit<SitePhotoCheckDoc, "checkedAt">;
  try {
    const raw = await askGeminiWithImages<RawCheck>(
      buildPrompt({ title: milestone.title, description: milestone.description }),
      milestone.claimPhotoUrls
    );
    result = normaliseCheck(raw);
  } catch (err) {
    result = {
      status: PhotoCheckStatus.FAILED,
      hazards: [],
      error: err instanceof Error ? err.message : "The photo check failed",
    };
  }

  await Milestone.updateOne(
    { _id: milestoneId, claimedAt },
    { $set: { photoCheck: { ...result, checkedAt: new Date() } } }
  );
}
