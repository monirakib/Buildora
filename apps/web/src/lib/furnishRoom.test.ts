import { describe, expect, it } from "vitest";
import {
  furnishRoom,
  inside,
  overlap,
  rectAt,
  type Blocked,
  type Piece,
  type Placed,
  type Point,
} from "./furnishRoom";

const piece = (sub: string, w: number, d: number, h: number): Piece => ({ sub, w, d, h });
const bed = piece("bed-king", 6.6, 7, 2.3);
const wardrobe = piece("wardrobe", 5, 2, 7);
const nightstand = piece("nightstand", 1.6, 1.4, 2);
const sofa = piece("sofa", 7, 3, 2.6);
const coffee = piece("coffee", 3.6, 2, 1.35);
const tv = piece("tv-unit", 5, 1.4, 1.7);

const room = (w: number, d: number): Point[] => [
  [0, 0],
  [w, 0],
  [w, d],
  [0, d],
];
const corners = (p: Placed) => rectAt(p.x, p.z, p.w, p.d, p.rot);

/** Nothing sticks out of the room and no two pieces share floor. */
function expectTidy(placed: Placed[], shape: Point[]) {
  placed.forEach((p, i) => {
    for (const c of corners(p)) expect(inside(c, shape), `${p.sub} is outside`).toBe(true);
    for (const other of placed.slice(i + 1)) {
      expect(overlap(corners(p), corners(other)), `${p.sub} on ${other.sub}`).toBe(false);
    }
  });
}

describe("furnishing a room", () => {
  it("puts a bedroom together with nightstands beside the bed", () => {
    const shape = room(14, 13);
    const { placed, left } = furnishRoom(shape, [nightstand, wardrobe, bed, nightstand], [], 0.2);

    expect(left).toEqual([]);
    expectTidy(placed, shape);
    const [first] = placed;
    expect(first!.sub).toBe("bed-king");
    for (const n of placed.filter((p) => p.sub === "nightstand")) {
      const apart = Math.hypot(n.x - first!.x, n.z - first!.z);
      expect(apart).toBeLessThan(6);
    }
  });

  it("sits the table in front of the sofa and the TV across from it", () => {
    const shape = room(16, 14);
    const { placed } = furnishRoom(shape, [tv, coffee, sofa], [], 0.2);
    expectTidy(placed, shape);

    const [seat, table, screen] = placed;
    expect([seat!.sub, table!.sub, screen!.sub]).toEqual(["sofa", "coffee", "tv-unit"]);
    // Both are straight ahead of the sofa, the table nearer than the TV.
    const ahead = (p: Placed) =>
      -(p.x - seat!.x) * Math.sin(seat!.rot) + (p.z - seat!.z) * Math.cos(seat!.rot);
    expect(ahead(table!)).toBeGreaterThan(2);
    expect(ahead(screen!)).toBeGreaterThan(ahead(table!));
  });

  it("keeps the dining table out of the way of the TV", () => {
    const shape = room(26, 18);
    const dining = piece("dining", 5.5, 3, 2.5);
    const { placed, left } = furnishRoom(shape, [dining, tv, coffee, sofa], [], 0.2);
    expect(left).toEqual([]);
    expectTidy(placed, shape);

    const find = (sub: string) => placed.find((p) => p.sub === sub)!;
    const [seat, screen] = [find("sofa"), find("tv-unit")];
    const view = rectAt(
      (seat.x + screen.x) / 2,
      (seat.z + screen.z) / 2,
      seat.w,
      Math.hypot(screen.x - seat.x, screen.z - seat.z),
      seat.rot
    );
    expect(overlap(corners(find("dining")), view)).toBe(false);
  });

  it("keeps doorways clear and tall pieces off windows", () => {
    const shape = room(14, 13);
    const door: Blocked = { corners: rectAt(7, 0, 3.4, 6, 0) };
    const window: Blocked = { corners: rectAt(7, 13, 14, 2.4, 0), sill: 3 };
    const { placed } = furnishRoom(shape, [bed, wardrobe, nightstand], [door, window], 0.2);

    expect(placed).toHaveLength(3);
    for (const p of placed) expect(overlap(corners(p), door.corners)).toBe(false);
    const tall = placed.find((p) => p.sub === "wardrobe")!;
    expect(overlap(corners(tall), window.corners)).toBe(false);
  });

  it("leaves out what does not fit", () => {
    const { placed, left } = furnishRoom(room(6, 6), [bed, nightstand], [], 0.2);
    expect(left.map((p) => p.sub)).toEqual(["bed-king"]);
    expect(placed.map((p) => p.sub)).toEqual(["nightstand"]);
  });

  it("works in an L-shaped room", () => {
    const shape: Point[] = [
      [0, 0],
      [18, 0],
      [18, 9],
      [9, 9],
      [9, 18],
      [0, 18],
    ];
    const { placed, left } = furnishRoom(shape, [bed, wardrobe, sofa], [], 0.2);
    expect(left).toEqual([]);
    expectTidy(placed, shape);
  });
});
