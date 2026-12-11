/**
 * The model's reply is not trusted: these pin down how a raw Gemini answer is
 * turned into the stored pre-screen. No database and no network.
 */
import { describe, expect, it } from "vitest";
import { PhotoCheckStatus, PhotoMatch } from "@buildora/shared";
import { normaliseCheck } from "./sitePhotoCheck";

describe("normaliseCheck", () => {
  it("keeps a well-formed answer", () => {
    const check = normaliseCheck({
      photosShowSite: true,
      stageSeen: "slab shuttering",
      matchesClaim: "NO",
      reason: "Shuttering is up but no concrete has been poured.",
      hazards: ["open slab edge without railing"],
    });
    expect(check).toEqual({
      status: PhotoCheckStatus.DONE,
      stageSeen: "slab shuttering",
      matchesClaim: PhotoMatch.NO,
      reason: "Shuttering is up but no concrete has been poured.",
      hazards: ["open slab edge without railing"],
    });
  });

  it("treats an unknown verdict as unclear and drops junk hazards", () => {
    const check = normaliseCheck({
      matchesClaim: "PROBABLY",
      hazards: ["", 42, "  no helmets  ", ...Array(20).fill("loose rebar")],
    });
    expect(check.matchesClaim).toBe(PhotoMatch.UNCLEAR);
    expect(check.hazards[0]).toBe("no helmets");
    expect(check.hazards).toHaveLength(8);
  });

  it("says the claim isn't supported when the photos aren't of a site", () => {
    const check = normaliseCheck({ photosShowSite: false, matchesClaim: "YES" });
    expect(check.matchesClaim).toBe(PhotoMatch.NO);
    expect(check.reason).toMatch(/building site/);
  });

  it("records a failure when the reply wasn't JSON", () => {
    expect(normaliseCheck(undefined).status).toBe(PhotoCheckStatus.FAILED);
  });
});
