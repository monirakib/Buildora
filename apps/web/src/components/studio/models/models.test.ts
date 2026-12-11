import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { MODELS as ALL_MODELS, MODEL_BY_ID, catalogRow } from "./index";

/** What a model file may say about a model; the .js files are not typed, so this is the contract. */
type Model = {
  id: string;
  name: string;
  cat: string;
  w: number;
  d: number;
  h: number;
  icon: string;
  mountY?: number;
  ceiling?: boolean;
  onTop?: boolean;
  auto?: boolean;
  build: (g: THREE.Group, el: { w: number; d: number; h: number }, k: unknown) => void;
};
const MODELS = ALL_MODELS as Model[];

/**
 * Builds every generated model with plain stand-ins for the engine's drawing
 * helpers, and checks what a person would notice if one were wrong: it comes
 * out empty, it floats, it sticks out of the box it is selected and walked
 * around by, or it stops following its width, depth and height.
 */

const materials = new Map<string, THREE.MeshStandardMaterial>();
const material = (key: string, extra: THREE.MeshStandardMaterialParameters = {}) => {
  if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial(extra));
  return materials.get(key)!;
};
function mesh(geometry: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, mat);
  m.position.set(x, y, z);
  return m;
}
const kit = {
  THREE,
  box: (w: number, h: number, d: number, m: THREE.Material, x?: number, y?: number, z?: number) =>
    mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z),
  cyl: (rt: number, rb: number, h: number, m: THREE.Material, x?: number, y?: number, z?: number, seg?: number) =>
    mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 20), m, x, y, z),
  soft: (w: number, h: number, d: number, r: number, m: THREE.Material, x?: number, y?: number, z?: number) =>
    mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, Math.min(w, h, d) / 2.05)), m, x, y, z),
  solid: (hex: string) => material("solid" + hex),
  shade: (op: number) => material("shade" + op, { transparent: true, opacity: op }),
  getMat: (id: string) => material("mat" + id),
  glow: (hex: string) => material("glow" + hex),
  sheer: (hex: string) => material("sheer" + hex),
  wood: material("wood"),
};

/** How far a model may stray outside its box, in feet: about half an inch. */
const SLACK = 0.05 + 1e-6;

function build(model: (typeof MODELS)[number], w: number, d: number, h: number) {
  const g = new THREE.Group();
  model.build(g, { w, d, h }, kit);
  g.updateMatrixWorld(true);
  return { g, box: new THREE.Box3().setFromObject(g, true) };
}

describe("the generated models", () => {
  it("has at least one model", () => {
    expect(MODELS.length).toBeGreaterThan(0);
  });

  it("gives every model a unique id the server will accept", () => {
    const ids = MODELS.map(m => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    // The furnish endpoint takes letters and hyphens only, up to thirty.
    for (const id of ids) expect(id).toMatch(/^[a-z-]{2,30}$/);
  });

  it("gives every model a name, a heading, a size and an icon", () => {
    for (const m of MODELS) {
      expect(m.name, m.id).toBeTruthy();
      expect(m.cat, m.id).toBeTruthy();
      expect(m.icon, m.id).toMatch(/</);
      for (const n of [m.w, m.d, m.h]) expect(n, m.id).toBeGreaterThan(0);
    }
  });

  it("keeps the list offered to 'Furnish empty rooms' inside the server's limit", () => {
    // The server accepts forty; twenty-two of those are the original catalogue.
    expect(MODELS.filter(m => m.auto).length).toBeLessThanOrEqual(18);
    for (const m of MODELS.filter(m => m.auto)) {
      expect(m.mountY, m.id).toBeUndefined();
      expect(m.ceiling, m.id).toBeUndefined();
      expect(m.onTop, m.id).toBeUndefined();
    }
  });

  it("looks models up by id and writes catalogue rows without the drawing code", () => {
    for (const m of MODELS) expect(MODEL_BY_ID.get(m.id)).toBe(m);
    const row = catalogRow(MODELS[0]!);
    expect(row).not.toHaveProperty("build");
    expect(row).not.toHaveProperty("icon");
    expect(row.id).toBe(MODELS[0]!.id);
  });

  describe.each(MODELS.map(m => [m.id, m] as const))("%s", (_id, m) => {
    it("draws something at its default size, inside its own box, standing on its base", () => {
      const { g, box } = build(m, m.w, m.d, m.h);
      expect(g.children.length).toBeGreaterThan(0);
      for (const n of [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z]) expect(Number.isFinite(n)).toBe(true);
      expect(box.min.x).toBeGreaterThanOrEqual(-m.w / 2 - SLACK);
      expect(box.max.x).toBeLessThanOrEqual(m.w / 2 + SLACK);
      expect(box.min.z).toBeGreaterThanOrEqual(-m.d / 2 - SLACK);
      expect(box.max.z).toBeLessThanOrEqual(m.d / 2 + SLACK);
      expect(box.min.y).toBeGreaterThanOrEqual(-SLACK);
      expect(box.max.y).toBeLessThanOrEqual(m.h + SLACK);
      // Something resting on the floor (or hanging by its top) fills most of its height.
      expect(box.max.y - box.min.y).toBeGreaterThan(m.h * 0.45);
    });

    it("follows a new width, depth and height", () => {
      const w = m.w * 1.4, d = m.d * 0.8, h = m.h * 1.2;
      const { box } = build(m, w, d, h);
      expect(box.max.x - box.min.x).toBeLessThanOrEqual(w + SLACK * 2);
      expect(box.max.z - box.min.z).toBeLessThanOrEqual(d + SLACK * 2);
      expect(box.max.y).toBeLessThanOrEqual(h + SLACK);
      expect(box.max.x - box.min.x).toBeGreaterThan(w * 0.3);
    });
  });
});
