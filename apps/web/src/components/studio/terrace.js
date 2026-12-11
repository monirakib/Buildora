/**
 * The geometry behind "Add a terrace" on a room.
 *
 * A terrace is an open-air floor built against one straight wall of a room:
 * three new walls (a parapet, or a glass railing) close off a rectangle whose
 * fourth side is the room's own wall. The studio finds the rectangle as a new
 * room by itself, so all this has to work out is where those three walls go,
 * and whether there is free space for them.
 *
 * Plan points are [x, z] in feet, with z growing down the page, so the "top"
 * of a room is the side with the smallest z. Nothing here touches the DOM or
 * the engine, so terrace.test.ts can check it on its own.
 */

/** The four sides a terrace can go on, as the plan shows them. */
export const TERRACE_SIDES = [
  ["top", "Top"],
  ["right", "Right"],
  ["bottom", "Bottom"],
  ["left", "Left"],
];

/** How far off square a wall can be and still count as running along a side. */
const FLAT = 0.06;
/** The shortest stretch of wall worth building a terrace on. */
const MIN_SPAN = 3;

/**
 * The stretch of a room's outline that faces `side`: the straight wall (or
 * walls in a line) furthest out that way. Returns null when there is none,
 * as when that side of the room is slanted or only a few inches long.
 *
 * `axis` is the coordinate that stays the same along the wall (1 for the top
 * and bottom, which have a fixed z), `out` is 1 or -1 for which way is away
 * from the room, `at` is where the wall stands on that axis, and `lo`/`hi`
 * are where it starts and ends along the other.
 */
export function terraceEdge(poly, side) {
  const axis = side === "top" || side === "bottom" ? 1 : 0;
  const out = side === "bottom" || side === "right" ? 1 : -1;
  const along = 1 - axis;
  const values = poly.map((p) => p[axis]);
  const at = out > 0 ? Math.max(...values) : Math.min(...values);
  const ends = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    if (Math.abs(p[axis] - at) < FLAT && Math.abs(q[axis] - at) < FLAT) ends.push(p[along], q[along]);
  }
  if (!ends.length) return null;
  const lo = Math.min(...ends);
  const hi = Math.max(...ends);
  return hi - lo >= MIN_SPAN ? { axis, out, at, lo, hi } : null;
}

/**
 * The four corners of a terrace `depth` feet deep, going round from one end of
 * the room's wall: the two on the wall itself come first and last, so the
 * three new walls run corner 0 to 1, 1 to 2 and 2 to 3.
 */
export function terraceCorners(edge, depth) {
  const far = edge.at + edge.out * depth;
  return edge.axis === 1
    ? [[edge.lo, edge.at], [edge.lo, far], [edge.hi, far], [edge.hi, edge.at]]
    : [[edge.at, edge.lo], [far, edge.lo], [far, edge.hi], [edge.at, edge.hi]];
}

/** The box round a list of corners. */
export function boxOf(corners) {
  const xs = corners.map((p) => p[0]);
  const zs = corners.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

function inside(p, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}

/**
 * True when something is already standing where a terrace would go: another
 * room, or a wall running through it. The terrace's own edges are left out
 * (the box is shrunk a little first), because the room's wall lies on one of
 * them and the new walls on the rest.
 *
 * `roomPolys` are the outlines of every room on the level, and `wallSegs` are
 * every wall as a pair of end points.
 */
export function terraceBlocked(box, roomPolys, wallSegs) {
  const m = 0.3;
  const x0 = box.x0 + m;
  const x1 = box.x1 - m;
  const z0 = box.z0 + m;
  const z1 = box.z1 - m;
  if (x1 <= x0 || z1 <= z0) return false;
  const within = (p) => p[0] > x0 && p[0] < x1 && p[1] > z0 && p[1] < z1;
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 4; j++) {
      const p = [x0 + ((x1 - x0) * i) / 4, z0 + ((z1 - z0) * j) / 4];
      if (roomPolys.some((poly) => inside(p, poly))) return true;
    }
  }
  for (const [a, b] of wallSegs) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(len / 0.5));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      if (within([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])) return true;
    }
  }
  return false;
}
