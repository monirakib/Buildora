import { describe, expect, it } from "vitest";
import { boxOf, terraceBlocked, terraceCorners, terraceEdge } from "./terrace";

type Pt = [number, number];

/** A room 10 feet across and 8 deep, with its top-left corner at the origin. */
const room: Pt[] = [[0, 0], [10, 0], [10, 8], [0, 8]];
/** The same room walked the other way round: the walls do not say which way they run. */
const reversed = [...room].reverse();

describe("finding the wall a terrace goes against", () => {
  it("finds each side of a rectangular room", () => {
    expect(terraceEdge(room, "top")).toEqual({ axis: 1, out: -1, at: 0, lo: 0, hi: 10 });
    expect(terraceEdge(room, "bottom")).toEqual({ axis: 1, out: 1, at: 8, lo: 0, hi: 10 });
    expect(terraceEdge(room, "left")).toEqual({ axis: 0, out: -1, at: 0, lo: 0, hi: 8 });
    expect(terraceEdge(room, "right")).toEqual({ axis: 0, out: 1, at: 10, lo: 0, hi: 8 });
  });

  it("does not care which way round the outline runs", () => {
    for (const side of ["top", "right", "bottom", "left"]) {
      expect(terraceEdge(reversed, side)).toEqual(terraceEdge(room, side));
    }
  });

  it("uses the furthest wall of an L-shaped room, and only its own length", () => {
    // 10 wide, but the lower part is only 4 wide.
    const ell: Pt[] = [[0, 0], [10, 0], [10, 5], [4, 5], [4, 9], [0, 9]];
    expect(terraceEdge(ell, "bottom")).toEqual({ axis: 1, out: 1, at: 9, lo: 0, hi: 4 });
    expect(terraceEdge(ell, "right")).toEqual({ axis: 0, out: 1, at: 10, lo: 0, hi: 5 });
  });

  it("finds a wall that is split into pieces by a junction", () => {
    const split: Pt[] = [[0, 0], [6, 0], [10, 0], [10, 8], [0, 8]];
    expect(terraceEdge(split, "top")).toMatchObject({ lo: 0, hi: 10 });
  });

  it("finds nothing on a slanted side or a stub of wall", () => {
    const wedge: Pt[] = [[0, 0], [10, 0], [6, 8]];
    expect(terraceEdge(wedge, "right")).toBeNull();
    expect(terraceEdge(wedge, "left")).toBeNull();
    const stub: Pt[] = [[0, 0], [2, 0], [10, 6], [0, 8]];
    expect(terraceEdge(stub, "top")).toBeNull();
  });
});

describe("laying out the terrace", () => {
  it("puts the new walls out from the room and ends them on its wall", () => {
    const top = terraceEdge(room, "top")!;
    expect(terraceCorners(top, 6)).toEqual([[0, 0], [0, -6], [10, -6], [10, 0]]);
    const right = terraceEdge(room, "right")!;
    expect(terraceCorners(right, 5)).toEqual([[10, 0], [15, 0], [15, 8], [10, 8]]);
  });

  it("boxes the corners", () => {
    expect(boxOf(terraceCorners(terraceEdge(room, "left")!, 4))).toEqual({ x0: -4, x1: 0, z0: 0, z1: 8 });
  });
});

describe("whether there is space for it", () => {
  const wallsOf = (poly: Pt[]): [Pt, Pt][] => poly.map((p, i) => [p, poly[(i + 1) % poly.length]!]);

  it("is free beside a lone room", () => {
    const box = boxOf(terraceCorners(terraceEdge(room, "top")!, 6));
    expect(terraceBlocked(box, [room], wallsOf(room))).toBe(false);
  });

  it("is blocked by a room next door", () => {
    const next: Pt[] = [[10, 0], [20, 0], [20, 8], [10, 8]];
    const box = boxOf(terraceCorners(terraceEdge(room, "right")!, 6));
    expect(terraceBlocked(box, [room, next], [...wallsOf(room), ...wallsOf(next)])).toBe(true);
  });

  it("is blocked by a wall that runs through it", () => {
    const box = boxOf(terraceCorners(terraceEdge(room, "top")!, 6));
    const fence: [Pt, Pt][] = [[[-5, -3], [15, -3]]];
    expect(terraceBlocked(box, [room], [...wallsOf(room), ...fence])).toBe(true);
  });

  it("is not blocked by a wall along its own edge", () => {
    const box = boxOf(terraceCorners(terraceEdge(room, "top")!, 6));
    // The room's top wall and a wall standing exactly where the far parapet would.
    const along: [Pt, Pt][] = [[[0, -6], [10, -6]]];
    expect(terraceBlocked(box, [room], [...wallsOf(room), ...along])).toBe(false);
  });
});
