/**
 * Puts a list of furniture into one room of the design studio.
 *
 * The AI chooses *what* a room should hold; this decides *where*, because a
 * language model is poor at geometry. Plain rules: big pieces first and against
 * walls, doorways kept clear, nothing overlapping, and a few pieces that belong
 * beside another one (a nightstand by the bed, a table in front of the sofa).
 *
 * Positions are plan feet, [x, z]. Rotation follows the studio: at 0 a piece's
 * back is towards -z and its front faces +z.
 */

export type Point = [number, number];

export interface Piece {
  sub: string; // the studio's catalogue id, such as "bed-king"
  w: number;
  d: number;
  h: number;
}

export interface Placed extends Piece {
  x: number;
  z: number;
  rot: number;
}

/** An area to keep out of. With `sill`, only pieces taller than that must. */
export interface Blocked {
  corners: Point[];
  sill?: number;
}

const GAP = 0.1; // space between a piece and the wall, or the next piece
const STEP = 0.5; // how finely positions are tried

/** Placed after everything else, since they depend on where the big pieces went. */
const LAST = ["coffee", "tv-unit", "dining", "nightstand", "chair", "plant", "rug"];
/** Look best in the middle of their wall; the rest start from a corner. */
const CENTRED = ["bed-king", "bed-single", "sofa", "sofa-l", "counter"];

/** The four corners of a w by d rectangle centred on (x, z) and turned by rot. */
export function rectAt(x: number, z: number, w: number, d: number, rot: number): Point[] {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const half: Point[] = [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
  ];
  return half.map(([px, pz]) => [x + px * c - pz * s, z + px * s + pz * c]);
}

/** Is the point inside the polygon? Counts the edges a ray to the right crosses. */
export function inside([x, z]: Point, poly: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[i]!;
    const [bx, bz] = poly[j]!;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
  }
  return hit;
}

/** The smallest upright box around some points. */
function box(points: Point[]) {
  const xs = points.map((p) => p[0]);
  const zs = points.map((p) => p[1]);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
  };
}

export function overlap(a: Point[], b: Point[]): boolean {
  const p = box(a);
  const q = box(b);
  return p.minX < q.maxX && q.minX < p.maxX && p.minZ < q.maxZ && q.minZ < p.maxZ;
}

/**
 * The room's walls as straight runs. Room detection puts a corner wherever
 * another wall joins, so points in the middle of a straight line are dropped.
 */
function sides(room: Point[]) {
  const corners = room.filter((point, i) => {
    const before = room[(i + room.length - 1) % room.length]!;
    const after = room[(i + 1) % room.length]!;
    const turn =
      (point[0] - before[0]) * (after[1] - point[1]) -
      (point[1] - before[1]) * (after[0] - point[0]);
    return Math.abs(turn) > 0.01;
  });

  return corners
    .map((a, i) => {
      const b = corners[(i + 1) % corners.length]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dir: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
      let rot = Math.atan2(dir[1], dir[0]);
      let into: Point = [-dir[1], dir[0]]; // where a piece's front points at `rot`
      const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (!inside([middle[0] + into[0] * 0.5, middle[1] + into[1] * 0.5], room)) {
        into = [-into[0], -into[1]];
        rot += Math.PI;
      }
      return { a, dir, into, rot, length };
    })
    .sort((a, b) => b.length - a.length);
}

export function furnishRoom(
  room: Point[],
  pieces: Piece[],
  blocked: Blocked[],
  wallHalf: number
): { placed: Placed[]; left: Piece[] } {
  const placed: Placed[] = [];
  const left: Piece[] = [];
  const keepOut = [...blocked]; // grows as the layout takes shape
  const walls = sides(room);
  const outline = box(room);
  const centre: Point = [(outline.minX + outline.maxX) / 2, (outline.minZ + outline.maxZ) / 2];

  /** The piece at this spot, if it is inside the room and in nobody's way. */
  function tryAt(piece: Piece, x: number, z: number, rot: number): Placed | null {
    const corners = rectAt(x, z, piece.w, piece.d, rot);
    // Corners and the middle of each side, so a notch in the room is noticed.
    const outer = corners.flatMap((c, i): Point[] => {
      const next = corners[(i + 1) % 4]!;
      return [c, [(c[0] + next[0]) / 2, (c[1] + next[1]) / 2]];
    });
    if (!outer.every((p) => inside(p, room))) return null;

    const rug = piece.sub === "rug"; // flat: furniture and feet go over it
    if (!rug) {
      const inTheWay = keepOut.some(
        (b) => (b.sill === undefined || piece.h > b.sill) && overlap(corners, b.corners)
      );
      const taken = placed.some(
        (p) => p.sub !== "rug" && overlap(corners, rectAt(p.x, p.z, p.w + GAP, p.d + GAP, p.rot))
      );
      if (inTheWay || taken) return null;
    }
    return { ...piece, x, z, rot };
  }

  /** A spot at (right, forward) as seen from another piece, facing like it. */
  function beside(piece: Piece, anchor: Placed, right: number, forward: number, turn = 0) {
    const c = Math.cos(anchor.rot);
    const s = Math.sin(anchor.rot);
    return tryAt(
      piece,
      anchor.x + right * c - forward * s,
      anchor.z + right * s + forward * c,
      anchor.rot + turn
    );
  }

  /** Back to a wall. `near` picks which positions are tried first. */
  function againstWall(piece: Piece, order = walls, near?: Point): Placed | null {
    const margin = piece.w / 2 + wallHalf + GAP;
    const depth = piece.d / 2 + wallHalf + GAP;
    for (const wall of order) {
      const spots: number[] = [];
      for (let t = margin; t <= wall.length - margin; t += STEP) spots.push(t);
      if (wall.length >= margin * 2) spots.push(wall.length - margin, wall.length / 2);

      const at = (t: number): Point => [
        wall.a[0] + wall.dir[0] * t + wall.into[0] * depth,
        wall.a[1] + wall.dir[1] * t + wall.into[1] * depth,
      ];
      const preference = (t: number) => {
        if (near) return Math.hypot(at(t)[0] - near[0], at(t)[1] - near[1]);
        if (CENTRED.includes(piece.sub)) return Math.abs(t - wall.length / 2);
        return Math.min(t, wall.length - t); // closest to a corner
      };
      for (const t of spots.sort((a, b) => preference(a) - preference(b))) {
        const found = tryAt(piece, ...at(t), wall.rot);
        if (found) return found;
      }
    }
    return null;
  }

  /** As close to the middle of the room as it will fit, either way round. */
  function inTheMiddle(piece: Piece): Placed | null {
    const spots: Point[] = [];
    for (let x = outline.minX; x <= outline.maxX; x += STEP) {
      for (let z = outline.minZ; z <= outline.maxZ; z += STEP) spots.push([x, z]);
    }
    const away = (p: Point) => Math.hypot(p[0] - centre[0], p[1] - centre[1]);
    for (const [x, z] of [centre, ...spots.sort((a, b) => away(a) - away(b))]) {
      const found = tryAt(piece, x, z, 0) ?? tryAt(piece, x, z, Math.PI / 2);
      if (found) return found;
    }
    return null;
  }

  function place(piece: Piece): Placed | null {
    const find = (...subs: string[]) => placed.find((p) => subs.includes(p.sub));
    const bed = find("bed-king", "bed-single");
    const sofa = find("sofa", "sofa-l");
    const desk = find("desk");

    if (piece.sub === "nightstand" && bed) {
      const right = bed.w / 2 + piece.w / 2 + GAP;
      const forward = piece.d / 2 - bed.d / 2; // level with the head of the bed
      return (
        beside(piece, bed, -right, forward) ??
        beside(piece, bed, right, forward) ??
        againstWall(piece)
      );
    }
    if (piece.sub === "coffee" && sofa) {
      return beside(piece, sofa, 0, sofa.d / 2 + piece.d / 2 + 1) ?? inTheMiddle(piece);
    }
    if (piece.sub === "chair" && desk) {
      const forward = desk.d / 2 + piece.d / 2 + 0.2;
      return beside(piece, desk, 0, forward, Math.PI) ?? inTheMiddle(piece);
    }
    if (piece.sub === "tv-unit" && sofa) {
      // The wall the sofa looks at first, as close to straight ahead as possible.
      const facing: Point = [-Math.sin(sofa.rot), Math.cos(sofa.rot)];
      const toSofa = (w: (typeof walls)[number]) => w.into[0] * facing[0] + w.into[1] * facing[1];
      const ahead: Point = [sofa.x + facing[0] * 100, sofa.z + facing[1] * 100];
      const screen = againstWall(
        piece,
        [...walls].sort((a, b) => toSofa(a) - toSofa(b)),
        ahead
      );
      if (screen) {
        // Nothing placed later, such as a dining table, may block the view.
        const gap = Math.hypot(screen.x - sofa.x, screen.z - sofa.z);
        const middle: Point = [(sofa.x + screen.x) / 2, (sofa.z + screen.z) / 2];
        keepOut.push({ corners: rectAt(...middle, sofa.w, gap, sofa.rot) });
      }
      return screen;
    }
    if (piece.sub === "rug") {
      const table = find("coffee");
      const [x, z] = table ? [table.x, table.z] : centre;
      return tryAt(piece, x, z, sofa?.rot ?? 0);
    }
    if (["dining", "island", "coffee"].includes(piece.sub)) return inTheMiddle(piece);
    return againstWall(piece);
  }

  const rank = (p: Piece) => (LAST.includes(p.sub) ? LAST.indexOf(p.sub) + 1 : 0);
  // Biggest first, while there is still room for them.
  for (const piece of [...pieces].sort((a, b) => rank(a) - rank(b) || b.w * b.d - a.w * a.d)) {
    const spot = place(piece);
    if (spot) placed.push(spot);
    else left.push(piece);
  }
  return { placed, left };
}
