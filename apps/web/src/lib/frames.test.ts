import { describe, expect, it } from "vitest";
import { chooseFrameStride, FRAME_COUNT, framesToLoad } from "./frames";

/**
 * The landing hero is a 242-frame image sequence, about 50 MB per theme. These
 * helpers decide how much of that a visitor downloads, and a mistake is quiet:
 * the page still works, it just costs someone on mobile data far more than it
 * should (or leaves the animation with holes at the end).
 */

const DESKTOP = { saveData: false, reducedMotion: false, width: 1440 };

describe("chooseFrameStride", () => {
  it("loads every frame on a wide screen with nothing asking to save data", () => {
    expect(chooseFrameStride(DESKTOP)).toBe(1);
    expect(chooseFrameStride({ ...DESKTOP, effectiveType: "4g" })).toBe(1);
  });

  it("halves the frames on a phone-sized screen", () => {
    expect(chooseFrameStride({ ...DESKTOP, width: 390 })).toBe(2);
  });

  it("loads far fewer on slow connections", () => {
    expect(chooseFrameStride({ ...DESKTOP, effectiveType: "3g" })).toBe(4);
    expect(chooseFrameStride({ ...DESKTOP, effectiveType: "2g" })).toBe(8);
    expect(chooseFrameStride({ ...DESKTOP, effectiveType: "slow-2g" })).toBe(8);
  });

  it("respects the browser's Data Saver setting", () => {
    expect(chooseFrameStride({ ...DESKTOP, saveData: true })).toBeGreaterThanOrEqual(6);
  });

  it("uses key frames only when the visitor asked for reduced motion", () => {
    expect(chooseFrameStride({ ...DESKTOP, reducedMotion: true })).toBeGreaterThanOrEqual(8);
  });

  it("takes the most economical of several reasons, never a mix that loads more", () => {
    const phoneOn2g = { ...DESKTOP, width: 390, effectiveType: "2g" };
    expect(chooseFrameStride(phoneOn2g)).toBe(8);
  });
});

describe("framesToLoad", () => {
  it("lists every frame exactly once when the stride is 1", () => {
    const all = framesToLoad(1);
    expect(all).toHaveLength(FRAME_COUNT);
    expect(new Set(all).size).toBe(FRAME_COUNT);
  });

  it("skips frames by the stride but always keeps the first and the last", () => {
    const some = framesToLoad(8);
    expect(some).toContain(0);
    expect(some).toContain(FRAME_COUNT - 1);
    expect(some.length).toBeLessThan(FRAME_COUNT / 4);
  });

  it("starts from the frame nearest the visitor and works outward", () => {
    const order = framesToLoad(1, 120);
    expect(order[0]).toBe(120);
    expect(Math.abs(order[1]! - 120)).toBe(1);
    // Frame 0 is the furthest, so it arrives near the end.
    expect(order.indexOf(0)).toBeGreaterThan(order.indexOf(100));
  });
});
