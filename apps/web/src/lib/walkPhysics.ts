// The sums behind walking through the 3D design without passing through things:
// walls, furniture and stair rails push the walker back, and floors, stairs and
// the ground hold the walker up. The 3D studio turns the design into the boxes
// and floors described here; this file never sees the design itself.
//
// Plan points are [x, z] in feet, and heights are feet, as everywhere in the
// studio.

export type Point = [number, number];

/** The walker's body, in feet. */
export const BODY = {
  /** Half a shoulder width. Small enough to pass a 2'6" bathroom door. */
  radius: 0.75,
  /** Top of the head. */
  height: 5.9,
  /** Where the camera sits above the feet. */
  eye: 5.4,
  /** The highest edge the feet can walk up without jumping. A stair riser is about 0.62. */
  step: 1.1,
};

/** Feet per second per second. */
export const GRAVITY = 32;

/**
 * Something solid, as an upright box on the plan.
 *
 * It is centred on (x, z), runs `hw` either side along its own X and `hd`
 * either side along its own Z, and is turned by `rot` the same way the studio
 * turns objects. It stands from `bottom` up to `top`.
 *
 * A stair, and a stair's handrail, also climb: their top rises by `rise` from
 * the -Z end to the +Z end. A `walkable` solid, which is a stair, can be stood
 * on as well as bumped into.
 *
 * A spiral stair climbs round instead of along. Its solid is a ring of the
 * plan, between `inner` and `outer` feet from (x, z), whose top rises by `rise`
 * over `sweep` radians of turning, starting `start` radians round from the
 * -Z side and going on towards +X (the other way if `flip`). `hw` and `hd` are
 * both `outer` there, and `rot` still turns the whole thing.
 */
export type Spiral = { inner: number; outer: number; start: number; sweep: number; flip: boolean };

export type Solid = {
  x: number;
  z: number;
  hw: number;
  hd: number;
  rot: number;
  bottom: number;
  top: number;
  rise?: number;
  walkable?: boolean;
  spiral?: Spiral;
};

/** A floor slab: a room's outline at height `y`, less its stairwell holes. */
export type Slab = { y: number; poly: Point[]; holes: Point[][] };

/** Everything the walker can touch. `groundY` is the open ground around the building. */
export type World = { solids: Solid[]; slabs: Slab[]; groundY: number };

/** Where the walker is: `p` on the plan, `feet` high, falling at `vy` if not on the ground. */
export type Walker = { p: Point; feet: number; vy: number; grounded: boolean };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** A plan point in the solid's own frame, where the solid is an upright box. */
function toLocal(s: Solid, x: number, z: number): Point {
  const c = Math.cos(s.rot);
  const n = Math.sin(s.rot);
  const dx = x - s.x;
  const dz = z - s.z;
  return [dx * c + dz * n, dz * c - dx * n];
}

/** The other way: a point in the solid's frame, back on the plan. */
function toPlan(s: Solid, lx: number, lz: number): Point {
  const c = Math.cos(s.rot);
  const n = Math.sin(s.rot);
  return [s.x + lx * c - lz * n, s.z + lx * n + lz * c];
}

const TWO_PI = Math.PI * 2;

/**
 * How far round a spiral a point is, in radians from where it starts, or null
 * when the point is off the ring: too near the middle, too far out, or in the
 * part of the circle the stair does not cover.
 */
function turnedBy(sp: Spiral, lx: number, lz: number): number | null {
  const r = Math.hypot(lx, lz);
  if (r < sp.inner || r > sp.outer) return null;
  const angle = Math.atan2(sp.flip ? -lx : lx, -lz) - sp.start;
  const turned = ((angle % TWO_PI) + TWO_PI) % TWO_PI;
  return turned <= sp.sweep ? turned : null;
}

/** How high a spiral's top is once it has turned by `turned` radians. */
function spiralTop(s: Solid, turned: number) {
  return s.top + (s.rise || 0) * (turned / s.spiral!.sweep);
}

/** How high the solid's top is at `lz` along its own Z. Flat unless it climbs. */
export function topAt(s: Solid, lz: number) {
  if (!s.rise) return s.top;
  const along = clamp((lz + s.hd) / (2 * s.hd), 0, 1);
  return s.top + s.rise * along;
}

/**
 * Pushes the body out of one solid. Returns where the body ends up, or null
 * when the solid is not touching it.
 *
 * A solid only counts if it is in the way at the height of the body: something
 * low enough to step over (a rug) or high enough to walk under (a split AC, a
 * lintel over a door) is let through.
 */
export function pushOut(s: Solid, p: Point, feet: number): Point | null {
  if (s.spiral) return pushOutOfSpiral(s, p, feet);
  const [lx, lz] = toLocal(s, p[0], p[1]);
  // The nearest point of the box to the body's centre.
  const nx = clamp(lx, -s.hw, s.hw);
  const nz = clamp(lz, -s.hd, s.hd);

  const tooHigh = topAt(s, nz) > feet + BODY.step;
  const notOverhead = s.bottom < feet + BODY.height;
  if (!tooHigh || !notOverhead) return null;

  const dx = lx - nx;
  const dz = lz - nz;
  const gap = Math.hypot(dx, dz);
  if (gap >= BODY.radius) return null;

  if (gap > 1e-9) {
    // Outside the box but too close: back off along the line to it.
    return toPlan(s, nx + (dx / gap) * BODY.radius, nz + (dz / gap) * BODY.radius);
  }
  // The centre is inside the box: leave by the nearest side.
  const sideX = s.hw - Math.abs(lx);
  const sideZ = s.hd - Math.abs(lz);
  if (sideX < sideZ) return toPlan(s, (lx < 0 ? -1 : 1) * (s.hw + BODY.radius), lz);
  return toPlan(s, lx, (lz < 0 ? -1 : 1) * (s.hd + BODY.radius));
}

/**
 * The same for a spiral stair. The nearest point of the ring is found the way
 * it is for a box, and the ring counts only if it is too high to step onto
 * there. Someone who has walked in at the bottom is on the stair; someone
 * standing level with the floor beside its higher turns is walking into a wall.
 */
function pushOutOfSpiral(s: Solid, p: Point, feet: number): Point | null {
  const sp = s.spiral!;
  const [lx, lz] = toLocal(s, p[0], p[1]);
  const r = Math.hypot(lx, lz);
  const angle = Math.atan2(sp.flip ? -lx : lx, -lz) - sp.start;
  let turned = ((angle % TWO_PI) + TWO_PI) % TWO_PI;
  // Beyond the end of a stair that does not go all the way round, the nearest
  // edge is whichever end is the closer.
  if (turned > sp.sweep) turned = turned - sp.sweep < TWO_PI - turned ? sp.sweep : 0;
  const rr = clamp(r, sp.inner, sp.outer);
  // The point on the ring at that angle, in the solid's own frame.
  const a = turned + sp.start;
  const nx = (sp.flip ? -1 : 1) * Math.sin(a) * rr;
  const nz = -Math.cos(a) * rr;

  const tooHigh = spiralTop(s, turned) > feet + BODY.step;
  const notOverhead = s.bottom < feet + BODY.height;
  if (!tooHigh || !notOverhead) return null;

  const dx = lx - nx;
  const dz = lz - nz;
  const gap = Math.hypot(dx, dz);
  if (gap >= BODY.radius) return null;
  if (gap > 1e-9) return toPlan(s, nx + (dx / gap) * BODY.radius, nz + (dz / gap) * BODY.radius);
  // Inside the ring: leave by the outside.
  const out = sp.outer + BODY.radius;
  return r > 1e-9 ? toPlan(s, (lx / r) * out, (lz / r) * out) : toPlan(s, out, 0);
}

/**
 * Pushes the body out of everything it overlaps. A corner pushes twice, once
 * for each wall, so this goes round a few times.
 */
export function settle(world: World, p: Point, feet: number): Point {
  let at = p;
  for (let round = 0; round < 4; round++) {
    let moved = false;
    for (const s of world.solids) {
      const out = pushOut(s, at, feet);
      if (out) {
        at = out;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return at;
}

/**
 * The longest move made in one go. A wall can only stop the body if the body
 * lands on it, so a long move is cut into short ones: no box is thinner than
 * the body is wide, and this is far shorter than that.
 */
const MAX_MOVE = 0.25;

/** Moves the body by (dx, dz), sliding along whatever it runs into. */
export function slide(world: World, from: Point, dx: number, dz: number, feet: number): Point {
  const parts = Math.max(1, Math.ceil(Math.hypot(dx, dz) / MAX_MOVE));
  let at = from;
  for (let i = 0; i < parts; i++) {
    at = settle(world, [at[0] + dx / parts, at[1] + dz / parts], feet);
  }
  return at;
}

function inside(p: Point, poly: Point[]) {
  let hit = false;
  // Both indices stay inside the outline, so neither corner can be missing.
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[i]!;
    const [bx, bz] = poly[j]!;
    if (az > p[1] !== bz > p[1] && p[0] < ((bx - ax) * (p[1] - az)) / (bz - az) + ax) hit = !hit;
  }
  return hit;
}

/** The highest thing to stand on at one point, no higher than `reach`. */
export function supportAt(world: World, x: number, z: number, reach: number) {
  let best = world.groundY;
  for (const slab of world.slabs) {
    if (slab.y > reach || slab.y <= best) continue;
    if (!inside([x, z], slab.poly)) continue;
    if (slab.holes.some((hole) => inside([x, z], hole))) continue;
    best = slab.y;
  }
  for (const s of world.solids) {
    if (!s.walkable) continue;
    const [lx, lz] = toLocal(s, x, z);
    if (s.spiral) {
      const turned = turnedBy(s.spiral, lx, lz);
      if (turned === null) continue;
      const above = spiralTop(s, turned);
      if (above <= reach && above > best) best = above;
      continue;
    }
    if (Math.abs(lx) > s.hw || Math.abs(lz) > s.hd) continue;
    const y = topAt(s, lz);
    if (y <= reach && y > best) best = y;
  }
  return best;
}

/**
 * Points under the body that are checked for something to stand on. Using a
 * few rather than only the middle means a hairline gap, such as the margin
 * round a stairwell hole, is not a hole to fall through.
 */
const FOOTPRINT: Point[] = [
  [0, 0],
  [0.4, 0],
  [-0.4, 0],
  [0, 0.4],
  [0, -0.4],
];

/** What the feet rest on: the highest support under the body within a step of the feet. */
export function groundUnder(world: World, p: Point, feet: number) {
  const reach = feet + BODY.step;
  let best = -Infinity;
  for (const [ox, oz] of FOOTPRINT) best = Math.max(best, supportAt(world, p[0] + ox, p[1] + oz, reach));
  return best;
}

/**
 * One frame of walking: move by (dx, dz), then stand on whatever is below, or
 * fall towards it.
 */
export function walk(world: World, w: Walker, dx: number, dz: number, dt: number): Walker {
  const p = slide(world, w.p, dx, dz, w.feet);
  const ground = groundUnder(world, p, w.feet);

  // Level ground, or a step up: stand on it.
  if (ground >= w.feet) return { p, feet: ground, vy: 0, grounded: true };
  // A step down while walking: stay on the stairs rather than hopping down them.
  if (w.grounded && w.feet - ground <= BODY.step) return { p, feet: ground, vy: 0, grounded: true };

  // Nothing close underneath: fall.
  const vy = w.vy - GRAVITY * dt;
  const feet = Math.max(ground, w.feet + vy * dt);
  if (feet === ground) return { p, feet, vy: 0, grounded: true };
  return { p, feet, vy, grounded: false };
}

/**
 * A door that opens as the walker comes near: how far open it is, from 0
 * (shut) to 1 (open), and `way`, the side of its wall the door swings into
 * (+1 or -1).
 */
export type Door = { open: number; way: number };

/** Seconds a door takes to swing fully open, or fully shut. */
export const DOOR_SWING_SECONDS = 0.4;

/**
 * How near the middle of a doorway the walker has to be for its door to open.
 *
 * Far enough that a walker reaches an open door rather than a shut one, and
 * that a door swinging shut behind someone never sweeps through them: the far
 * edge of a door never gets further than one and a half door widths from the
 * middle of its doorway.
 */
export function doorReach(doorWidth: number) {
  return doorWidth * 1.5 + BODY.radius + 0.5;
}

/** A door's turn on its hinge, in radians, at `open`: slow to start, slow to stop. */
export function doorAngle(open: number) {
  return (Math.PI / 2) * open * open * (3 - 2 * open);
}

/**
 * One frame of a door: it swings open while the walker is near and shut once
 * they have gone.
 *
 * `side` is the side of the wall the walker is on (its sign is what counts). A
 * shut door picks its way from it, so it always swings away from the walker,
 * as a door you push does. Once moving it keeps that way until it is shut
 * again, so walking through the doorway does not flip it round.
 */
export function swingDoor(door: Door, near: boolean, side: number, dt: number): Door {
  const way = door.open === 0 ? (side < 0 ? 1 : -1) : door.way;
  const step = (near ? dt : -dt) / DOOR_SWING_SECONDS;
  return { open: clamp(door.open + step, 0, 1), way };
}

/** A door or window in a wall: where its middle is along the wall, its width and height. */
export type Opening = { centre: number; width: number; height: number; window: boolean };

/** A solid piece of a wall: from `x0` to `x1` along it, from `y0` to `y1` up it. */
export type WallPiece = { x0: number; x1: number; y0: number; y1: number };

/**
 * Cuts a wall into the solid pieces the walker can bump into.
 *
 * A doorway is open from the floor up to the top of the door, so the walker
 * fits through it. A window is not a way through, even one that reaches the
 * floor, because its glass is as solid as the brick around it.
 */
export function wallPieces(length: number, height: number, openings: Opening[]): WallPiece[] {
  const pieces: WallPiece[] = [];
  const add = (x0: number, x1: number, y0: number, y1: number) => {
    if (x1 - x0 > 0.02 && y1 - y0 > 0.02) pieces.push({ x0, x1, y0, y1 });
  };
  const sorted = openings.slice().sort((a, b) => a.centre - b.centre);
  let done = 0;
  for (const o of sorted) {
    const start = clamp(o.centre - o.width / 2, 0, length);
    const end = clamp(o.centre + o.width / 2, 0, length);
    add(done, start, 0, height);
    if (o.window) add(start, end, 0, height);
    else add(start, end, o.height, height);
    done = Math.max(done, end);
  }
  add(done, length, 0, height);
  return pieces;
}
