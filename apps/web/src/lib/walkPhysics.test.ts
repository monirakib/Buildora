import { describe, expect, it } from "vitest";
import {
  BODY,
  DOOR_SWING_SECONDS,
  doorAngle,
  doorReach,
  groundUnder,
  slide,
  swingDoor,
  walk,
  wallPieces,
  type Door,
  type Point,
  type Slab,
  type Solid,
  type Walker,
  type World,
} from "./walkPhysics";

/** A square room's floor, `size` feet across, centred on the origin. */
function slab(y: number, size: number, holes: Point[][] = []): Slab {
  const h = size / 2;
  return { y, poly: [[-h, -h], [h, -h], [h, h], [-h, h]], holes };
}

/** A wall along X from x0 to x1 at z, as the studio would hand it over. */
function wallAlongX(x0: number, x1: number, z: number, y0 = 0, y1 = 9.5): Solid {
  return { x: (x0 + x1) / 2, z, hw: (x1 - x0) / 2, hd: 0.21, rot: 0, bottom: y0, top: y1 };
}

const world = (solids: Solid[], slabs: Slab[] = [slab(0, 100)]): World => ({ solids, slabs, groundY: -0.6 });

const standing = (x: number, z: number, feet = 0): Walker => ({ p: [x, z], feet, vy: 0, grounded: true });

/** Walks in small frames, as the render loop does, and returns where the walker ends up. */
function walkFor(w: World, from: Walker, dx: number, dz: number, frames: number) {
  let at = from;
  for (let i = 0; i < frames; i++) at = walk(w, at, dx / frames, dz / frames, 1 / 60);
  return at;
}

describe("bumping into a wall", () => {
  const room = world([wallAlongX(0, 10, 0)]);

  it("stops the body a radius away from the wall's face", () => {
    const [, z] = slide(room, [5, 3], 0, -5, 0);
    expect(z).toBeCloseTo(0.21 + BODY.radius);
  });

  it("slides along the wall instead of sticking to it", () => {
    const [x, z] = slide(room, [5, 3], 2, -5, 0);
    expect(x).toBeCloseTo(7);
    expect(z).toBeCloseTo(0.21 + BODY.radius);
  });

  it("is not skipped over by a fast step", () => {
    const [, z] = slide(room, [5, 1.5], 0, -3, 0);
    expect(z).toBeGreaterThan(0);
  });

  it("does not stop someone on another floor", () => {
    const [, z] = slide(room, [5, 3], 0, -6, 10.5);
    expect(z).toBeCloseTo(-3);
  });
});

describe("cutting a wall into pieces", () => {
  it("leaves a doorway open up to the top of the door", () => {
    const pieces = wallPieces(10, 9.5, [{ centre: 5, width: 3, height: 7, window: false }]);
    expect(pieces).toEqual([
      { x0: 0, x1: 3.5, y0: 0, y1: 9.5 },
      { x0: 3.5, x1: 6.5, y0: 7, y1: 9.5 },
      { x0: 6.5, x1: 10, y0: 0, y1: 9.5 },
    ]);
  });

  it("keeps a window solid, even one that reaches the floor", () => {
    const pieces = wallPieces(10, 9.5, [{ centre: 5, width: 3, height: 9, window: true }]);
    expect(pieces.some((p) => p.x0 === 3.5 && p.x1 === 6.5 && p.y0 === 0)).toBe(true);
  });

  it("lets the walker through a door but not through a window", () => {
    const solidsOf = (window: boolean) =>
      wallPieces(10, 9.5, [{ centre: 5, width: 3, height: 7, window }]).map((p) =>
        wallAlongX(p.x0, p.x1, 0, p.y0, p.y1)
      );
    expect(slide(world(solidsOf(false)), [5, 3], 0, -6, 0)[1]).toBeCloseTo(-3);
    expect(slide(world(solidsOf(true)), [5, 3], 0, -6, 0)[1]).toBeCloseTo(0.21 + BODY.radius);
  });
});

describe("bumping into furniture", () => {
  it("honours an object's rotation", () => {
    // A sofa 7 wide and 3 deep, turned a quarter: on the plan it is 3 across and 7 long.
    const sofa: Solid = { x: 0, z: 0, hw: 3.5, hd: 1.5, rot: Math.PI / 2, bottom: 0, top: 2.6 };
    const [x] = slide(world([sofa]), [5, 0], -5, 0, 0);
    expect(x).toBeCloseTo(1.5 + BODY.radius);
  });

  it("steps over a rug and walks under a split AC", () => {
    const rug: Solid = { x: 0, z: 0, hw: 4, hd: 2.75, rot: 0, bottom: 0, top: 0.06 };
    const ac: Solid = { x: 0, z: 0, hw: 1.5, hd: 0.4, rot: 0, bottom: 7.2, top: 8.3 };
    expect(slide(world([rug, ac]), [6, 0], -12, 0, 0)[0]).toBeCloseTo(-6);
  });

  it("pushes the walker out of something put down on top of them", () => {
    const table: Solid = { x: 0, z: 0, hw: 2, hd: 1, rot: 0, bottom: 0, top: 2.5 };
    const [, z] = slide(world([table]), [0, 0.2], 0, 0, 0);
    expect(z).toBeCloseTo(1 + BODY.radius);
  });
});

describe("stairs", () => {
  // A flight 3.6 wide and 9.2 long climbing 10.5 towards +Z, centred on the
  // origin, under an upper floor with a hole cut over it.
  const stair: Solid = { x: 0, z: 0, hw: 1.8, hd: 4.6, rot: 0, bottom: 0, top: 0, rise: 10.5, walkable: true };
  const hole: Point[] = [[-2.05, -4.85], [2.05, -4.85], [2.05, 4.85], [-2.05, 4.85]];
  const building = world([stair], [slab(0, 60), slab(10.5, 60, [hole])]);

  it("carries the walker up to the floor above", () => {
    const top = walkFor(building, standing(0, -8), 0, 16, 240);
    expect(top.feet).toBeCloseTo(10.5);
    expect(top.p[1]).toBeCloseTo(8);
  });

  it("brings the walker back down without falling", () => {
    let at = standing(0, 8, 10.5);
    let fell = false;
    for (let i = 0; i < 240; i++) {
      at = walk(building, at, 0, -16 / 240, 1 / 60);
      if (!at.grounded) fell = true;
    }
    expect(at.feet).toBeCloseTo(0);
    expect(fell).toBe(false);
  });

  it("is a wall from the side, where the steps are too high to climb", () => {
    const [x] = slide(building, [5, 3], -5, 0, 0);
    expect(x).toBeCloseTo(1.8 + BODY.radius);
  });

  it("can be stepped onto from the side at its lowest step", () => {
    const [x] = slide(building, [5, -4.5], -5, 0, 0);
    expect(x).toBeCloseTo(0);
  });

  it("lets the walker fall down the stairwell from the floor above", () => {
    // Over the bottom of the flight, far below the upper floor.
    const over = walkFor(building, standing(0, -6.5, 10.5), 0, 3, 30);
    expect(over.grounded).toBe(false);
    const landed = walkFor(building, over, 0, 0, 120);
    expect(landed.feet).toBeLessThan(5);
    expect(landed.grounded).toBe(true);
  });
});

describe("a spiral stair", () => {
  // Three feet out from the middle, climbing 10 feet over 330 degrees, starting
  // on the -Z side and turning towards +X. The upper floor has a round hole.
  const sweep = (330 * Math.PI) / 180;
  const spiral = (flip: boolean): Solid => ({
    x: 0, z: 0, hw: 3, hd: 3, rot: 0, bottom: 0, top: 0, rise: 10, walkable: true,
    spiral: { inner: 0.3, outer: 3, start: 0, sweep, flip },
  });
  const sides = 24;
  const hole: Point[] = Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2;
    return [Math.cos(a) * 3.3, Math.sin(a) * 3.3] as Point;
  });
  const building = (flip: boolean) => world([spiral(flip)], [slab(0, 60), slab(10, 60, [hole])]);
  /** The plan point `r` feet from the middle after turning by `a`. */
  const at = (a: number, r: number, flip = false): Point => [(flip ? -1 : 1) * Math.sin(a) * r, -Math.cos(a) * r];

  /** Follows the stair round to angle `to`, a few hundredths of a radian at a time. */
  function climb(w: World, flip: boolean, to: number) {
    let me = standing(...at(0.02, 2.2, flip), 0);
    for (let a = 0.02; a < to; a += 0.03) {
      const [nx, nz] = at(a + 0.03, 2.2, flip);
      me = walk(w, me, nx - me.p[0], nz - me.p[1], 1 / 60);
    }
    return me;
  }

  it("holds the walker higher the further round they are", () => {
    const w = building(false);
    expect(groundUnder(w, at(Math.PI, 2), 4.5)).toBeCloseTo((10 * Math.PI) / sweep, 1);
  });

  it("carries the walker round and up to the floor above", () => {
    const w = building(false);
    const top = climb(w, false, sweep - 0.1);
    expect(top.feet).toBeGreaterThan(9.5);
    // Then straight out over the edge of the hole onto the floor.
    const out = walkFor(w, top, ...[at(sweep - 0.1, 5)[0] - top.p[0], at(sweep - 0.1, 5)[1] - top.p[1]] as [number, number], 60);
    expect(out.feet).toBeCloseTo(10);
    expect(out.grounded).toBe(true);
  });

  it("turns the other way when flipped", () => {
    const w = building(true);
    const top = climb(w, true, sweep - 0.1);
    expect(top.feet).toBeGreaterThan(9.5);
    // Walking the unflipped way round finds only the low end of the stair.
    expect(groundUnder(w, at(1.5, 2), 3)).toBeLessThan(0.5);
  });

  it("is a wall from outside where it has climbed too high to step onto", () => {
    const w = building(false);
    const [x] = slide(w, [6, 0], -6, 0, 0);
    expect(x).toBeCloseTo(3 + BODY.radius);
  });

  it("can be walked onto at its lowest step", () => {
    const w = building(false);
    const [, z] = slide(w, at(0.1, 6), 0, 3.5, 0);
    expect(z).toBeGreaterThan(-3);
  });

  it("lets the walker fall down the middle from the floor above", () => {
    const w = building(false);
    const over = walkFor(w, standing(...at(Math.PI, 1.5), 10), 0, 0, 5);
    const landed = walkFor(w, over, 0, 0, 120);
    expect(landed.feet).toBeLessThan(7);
    expect(landed.grounded).toBe(true);
  });
});

describe("doors", () => {
  const shut: Door = { open: 0, way: 1 };
  /** Runs a door for `seconds` at 60 frames a second. */
  function run(door: Door, near: boolean, side: number, seconds: number) {
    let d = door;
    for (let i = 0; i < seconds * 60; i++) d = swingDoor(d, near, side, 1 / 60);
    return d;
  }

  it("opens while the walker is near, and shuts once they have gone", () => {
    const open = run(shut, true, 1, DOOR_SWING_SECONDS + 0.1);
    expect(open.open).toBe(1);
    expect(run(open, false, 1, DOOR_SWING_SECONDS + 0.1).open).toBe(0);
  });

  it("stays shut while nobody is near", () => {
    expect(run(shut, false, 1, 2).open).toBe(0);
  });

  it("swings away from the walker, from whichever side they come", () => {
    expect(run(shut, true, 3, 0.1).way).toBe(-1);
    expect(run(shut, true, -3, 0.1).way).toBe(1);
  });

  it("keeps swinging the same way while the walker goes through", () => {
    const opening = run(shut, true, 3, 0.2);
    expect(run(opening, true, -3, 0.5).way).toBe(opening.way);
  });

  it("turns square to the wall when open, and starts and stops gently", () => {
    expect(doorAngle(0)).toBe(0);
    expect(doorAngle(1)).toBeCloseTo(Math.PI / 2);
    expect(doorAngle(0.1)).toBeLessThan((Math.PI / 2) * 0.1);
  });

  it("never sweeps through a walker standing outside its reach", () => {
    // The far edge of a door hung at one side of its doorway, swung any amount.
    const width = 3.76;
    let furthest = 0;
    for (let a = 0; a <= 90; a += 1) {
      const turn = (a * Math.PI) / 180;
      furthest = Math.max(furthest, Math.hypot(-width / 2 + width * Math.cos(turn), width * Math.sin(turn)));
    }
    expect(furthest + BODY.radius).toBeLessThan(doorReach(width));
  });
});

describe("the ground", () => {
  it("is the open ground outside the building", () => {
    expect(groundUnder(world([], [slab(0, 10)]), [20, 20], 0)).toBe(-0.6);
  });

  it("is a floor the walker is standing on", () => {
    expect(groundUnder(world([], [slab(0, 10), slab(10.5, 10)]), [0, 0], 10.5)).toBe(10.5);
  });

  it("does not reach up to a floor overhead", () => {
    expect(groundUnder(world([], [slab(0, 10), slab(10.5, 10)]), [0, 0], 0)).toBe(0);
  });

  it("steps up from the ground through a front door", () => {
    const inside = walkFor(world([], [slab(0, 10)]), standing(0, 10, -0.6), 0, -10, 60);
    expect(inside.feet).toBe(0);
  });
});
