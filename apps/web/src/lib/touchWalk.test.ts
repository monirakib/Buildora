import { describe, expect, it } from "vitest";
import { STICK_RADIUS, dragLook, startingView, stickValue } from "./touchWalk";

describe("the thumbstick", () => {
  it("walks forward when pushed up, and sideways when pushed across", () => {
    expect(stickValue(0, -STICK_RADIUS)).toEqual({ side: 0, forward: 1 });
    expect(stickValue(STICK_RADIUS, 0)).toEqual({ side: 1, forward: 0 });
  });

  it("walks slower for a smaller push", () => {
    expect(stickValue(0, -STICK_RADIUS / 2).forward).toBe(0.5);
    expect(stickValue(0, 0)).toEqual({ side: 0, forward: 0 });
  });

  it("is never faster than full, however far the thumb slides", () => {
    const { side, forward } = stickValue(300, -400);
    expect(Math.hypot(side, forward)).toBeCloseTo(1);
  });
});

describe("dragging to look", () => {
  it("looks the way the finger moves: right and up", () => {
    const view = dragLook(0, 0, 100, -40);
    expect(view.yaw).toBeCloseTo(-0.5); // a smaller yaw is a turn to the right
    expect(view.pitch).toBeCloseTo(0.2); // a bigger pitch looks up
  });

  it("stops before looking straight up or down", () => {
    expect(dragLook(0, 0, 0, -5000).pitch).toBe(1.2);
    expect(dragLook(0, 0, 0, 5000).pitch).toBe(-1.2);
  });
});

describe("where the walk starts", () => {
  it("stands near one end of a wide room and looks along it", () => {
    const room: [number, number][] = [
      [0, 0],
      [20, 0],
      [20, 10],
      [0, 10],
    ];
    expect(startingView(room)).toEqual({ from: [4, 5], to: [20, 5] });
  });

  it("does the same along a deep room", () => {
    const room: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 20],
      [0, 20],
    ];
    expect(startingView(room)).toEqual({ from: [5, 16], to: [5, 0] });
  });
});
