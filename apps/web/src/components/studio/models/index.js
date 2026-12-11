/**
 * Every object the Library draws from numbers rather than loading from a file.
 *
 * The files beside this one each hold one family of models. A model is an
 * object with:
 *
 *   id, name, cat     what it is called and which Library heading it sits under
 *   w, d, h           its default footprint and height, in feet
 *   icon              the inside of a 24 x 24 line icon, for the Library tile
 *   build(g, el, k)   fills the group `g` from the object's own w, d, h
 *   plan(c,x,y,w,h,k) optional: how it is drawn on the 2D plan (see helpers.js)
 *
 * and any of these flags, which the engine reads off the catalogue row:
 *
 *   mountY    hangs on a wall at this height
 *   ceiling   hangs from the ceiling, whatever its height
 *   onTop     small enough to stand on a table, so a click over one puts it there
 *   round     drawn as a circle on the plan
 *   through   something the walker brushes past (a curtain, a net), not a wall
 *   core      the share of the footprint that blocks a walker (a tree's trunk)
 *   free      never snaps to a wall when dragged
 *   auto      may be chosen by "Furnish empty rooms" (the server caps that list)
 *
 * Nothing in these files touches the DOM or the engine, so a test can build
 * every model with plain stand-ins; see models.test.ts.
 */
import { BEDROOM } from "./bedroom";
import { LIVING } from "./living";
import { KITCHEN } from "./kitchen";
import { BATH } from "./bath";
import { WORK } from "./work";
import { DECOR } from "./decor";
import { OUTDOOR } from "./outdoor";

export const MODELS = [...BEDROOM, ...LIVING, ...KITCHEN, ...BATH, ...WORK, ...DECOR, ...OUTDOOR];

export const MODEL_BY_ID = new Map(MODELS.map(m => [m.id, m]));

/**
 * The catalogue row for a model: the same shape as the hand-written rows in
 * the engine's CATALOG, without the drawing code.
 *
 * `grounded` is the opposite of `onTop`. The engine lifts a new object onto a
 * table or desk if it is dropped over one, which is right for a lamp and wrong
 * for a wardrobe, so only things that say `onTop` are lifted.
 */
export function catalogRow(m) {
  const { build, icon, plan, ...row } = m;
  return { auto: false, grounded: !m.onTop, ...row };
}
