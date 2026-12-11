/**
 * Kitchen: units and appliances, the variations of a fridge and an oven, and
 * the things that stand on a counter. See bedroom.js for how a model is written.
 */
import { HALF_PI, ball, bar, drawers, fronts, lathe, oval, ring, rod, turn } from "./helpers";

const colours = {
  steel: "#b9bec4",
  dark: "#1d1f24",
  chrome: "#c8ccd2",
  white: "#f3f3f1",
};

/** The body of a fridge or freezer, with the door gap lines every variation shares. */
function fridgeBody(g, el, k) {
  const { w, d, h } = el;
  g.add(k.box(w, h - 0.1, d - 0.04, k.getMat("steel"), 0, 0.1 + (h - 0.1) / 2, -0.02));
  for (const s of [-1, 1]) g.add(k.box(0.3, 0.08, 0.3, k.solid(colours.dark, 0.5, 0.3), s * (w / 2 - 0.3), 0.04, d / 2 - 0.4, false));
}

const handle = (k, x, y, len, z) => k.box(0.05, len, 0.06, k.solid("#8f959c", 0.3, 0.8), x, y, z - 0.03, false);

export const KITCHEN = [
  // ── Units ─────────────────────────────────────────────────────────
  {
    id: "stove", name: "Gas Range", cat: "Kitchen", w: 2.6, d: 2.2, h: 3.0,
    icon: '<rect x="3" y="3" width="18" height="18" rx="1.5"/><circle cx="8" cy="8" r="2"/><circle cx="16" cy="8" r="2"/><rect x="6" y="13" width="12" height="6" rx="1"/>',
    plan: (c, x, y, w, h, k) => {
      k.rr(x, y, w, h, 2); k.line();
      c.beginPath();
      for (const [fx, fy] of [[0.28, 0.3], [0.72, 0.3], [0.28, 0.7], [0.72, 0.7]]) {
        c.moveTo(x + w * fx + Math.min(w, h) * 0.12, y + h * fy);
        c.arc(x + w * fx, y + h * fy, Math.min(w, h) * 0.12, 0, 7);
      }
      c.stroke();
    },
    build(g, el, k) {
      const { w, d, h } = el;
      const steel = k.getMat("steel"), dark = k.solid(colours.dark, 0.4, 0.4), chrome = k.solid(colours.chrome, 0.25, 0.9);
      g.add(k.box(w, h - 0.1, d - 0.08, steel, 0, (h - 0.1) / 2, -0.04));
      g.add(k.box(w, 0.08, d, dark, 0, h - 0.04, 0));
      for (const [fx, fz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const x = fx * w * 0.22, z = fz * d * 0.2;
        g.add(k.cyl(0.3, 0.3, 0.05, chrome, x, h + 0.0, z, 20));
        g.add(k.cyl(0.14, 0.14, 0.07, dark, x, h, z, 16));
        g.add(k.box(0.7, 0.03, 0.04, dark, x, h + 0.03, z));
        g.add(k.box(0.04, 0.03, 0.7, dark, x, h + 0.03, z));
      }
      g.add(k.box(w - 0.3, h * 0.5, 0.05, k.solid("#101216", 0.1, 0.7), 0, h * 0.4, d / 2 - 0.06, false));
      g.add(turn(k.cyl(0.03, 0.03, w - 0.5, chrome, 0, h * 0.67, d / 2 - 0.0, 8), 0, 0, HALF_PI));
      for (let i = 0; i < 5; i++) g.add(turn(k.cyl(0.07, 0.07, 0.08, chrome, -w * 0.36 + i * (w * 0.18), h - 0.28, d / 2 - 0.04, 12), HALF_PI));
    },
  },
  {
    id: "kitchen-sink", name: "Sink Unit", cat: "Kitchen", w: 4.0, d: 2.0, h: 3.7,
    icon: '<rect x="2" y="8" width="20" height="10" rx="1"/><rect x="5" y="10" width="6" height="4" rx="1.5"/><rect x="13" y="10" width="6" height="4" rx="1.5"/><path d="M12 4v4M12 4h3"/>',
    plan: (c, x, y, w, h, k) => {
      k.rr(x, y, w, h, 1.5); k.line();
      k.rr(x + w * 0.08, y + h * 0.2, w * 0.36, h * 0.6, 3); c.stroke();
      k.rr(x + w * 0.5, y + h * 0.2, w * 0.2, h * 0.6, 3); c.stroke();
    },
    build(g, el, k) {
      const { w, d } = el;
      const h = Math.max(2, el.h - 0.7);                 // the counter; the tap stands above it
      const steel = k.getMat("steel"), chrome = k.solid(colours.chrome, 0.25, 0.9);
      g.add(k.box(w, h - 0.14, d, k.solid(colours.white, 0.55, 0), 0, (h - 0.14) / 2, 0));
      g.add(k.box(w, 0.14, d, k.getMat("marble"), 0, h - 0.07, 0));
      g.add(k.box(w * 0.36, 0.03, d * 0.6, steel, -w * 0.25, h + 0.0, 0));
      g.add(k.box(w * 0.2, 0.03, d * 0.6, steel, w * 0.02, h + 0.0, 0));
      for (let i = 1; i < 6; i++) g.add(k.box(w * 0.14, 0.015, 0.02, steel, w * 0.3, h + 0.012, -d * 0.22 + i * 0.12, false));    // the drainer's grooves
      g.add(k.cyl(0.035, 0.035, 0.6, chrome, -w * 0.05, h + 0.3, -d * 0.36, 10));
      g.add(turn(k.cyl(0.03, 0.03, 0.45, chrome, -w * 0.05, h + 0.6, -d * 0.36 + 0.2, 8), HALF_PI));
      fronts(k, g, { w: w - 0.1, y0: 0.1, y1: h - 0.2, z: d / 2, n: Math.max(2, Math.round(w / 1.5)) });
    },
  },
  {
    id: "base-cabinet", name: "Base Cabinet", cat: "Kitchen", w: 2.0, d: 2.0, h: 3.0,
    icon: '<rect x="4" y="6" width="16" height="13" rx="1"/><path d="M4 10h16M12 10v9M10 8h4"/>',
    plan: (c, x, y, w, h, k) => { k.rr(x, y, w, h, 1.5); k.line(); c.beginPath(); c.moveTo(x, y + h * 0.15); c.lineTo(x + w, y + h * 0.15); c.stroke(); },
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.box(w, h - 0.14, d - 0.04, k.wood, 0, (h - 0.14) / 2, -0.02));
      g.add(k.box(w, 0.14, d, k.getMat("marble"), 0, h - 0.07, 0));
      drawers(k, g, { w: w - 0.1, y0: h - 0.8, y1: h - 0.16, z: d / 2, rows: 1 });
      fronts(k, g, { w: w - 0.1, y0: 0.1, y1: h - 0.8, z: d / 2, n: w > 2.6 ? 2 : 1 });
    },
  },
  {
    id: "wall-cabinet", name: "Wall Cabinet", cat: "Kitchen", w: 3.0, d: 1.1, h: 2.4, mountY: 4.8,
    icon: '<rect x="3" y="4" width="18" height="10" rx="1"/><path d="M12 4v10M10 9h.5M13.5 9h.5"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.box(w, h, d - 0.02, k.wood, 0, h / 2, -0.01));
      g.add(k.box(w + 0, 0.06, d, k.wood, 0, 0.03, 0));
      fronts(k, g, { w: w - 0.1, y0: 0.08, y1: h - 0.05, z: d / 2, n: Math.max(1, Math.round(w / 1.5)) });
    },
  },
  {
    id: "range-hood", name: "Range Hood", cat: "Kitchen", w: 2.6, d: 1.7, h: 2.4, mountY: 5.4,
    icon: '<path d="M3 15h18l-4-5H7z"/><path d="M10 10V3h4v7M7 18h10"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const steel = k.getMat("steel");
      const canopyH = h * 0.28;
      const frustum = new k.THREE.CylinderGeometry(0.3 * Math.SQRT2, Math.SQRT2, canopyH * 1.6, 4, 1);
      frustum.rotateY(Math.PI / 4);                  // square corners at (+-1, +-1) below, (+-.3, +-.3) above
      const roof = new k.THREE.Mesh(frustum, steel);
      roof.scale.set(w / 2, 1, d / 2);
      roof.position.set(0, canopyH * 0.8, 0);
      roof.castShadow = true;
      g.add(roof);
      g.add(k.box(w * 0.3, h - canopyH * 1.4, d * 0.35, steel, 0, canopyH * 1.4 + (h - canopyH * 1.4) / 2, -d * 0.25));
      g.add(k.box(w * 0.8, 0.03, d * 0.7, k.glow("#fff4d8", 0.6), 0, 0.01, 0, false));
    },
  },
  {
    id: "microwave", name: "Microwave Oven", cat: "Kitchen", w: 1.9, d: 1.4, h: 1.1, onTop: true,
    icon: '<rect x="2" y="6" width="20" height="12" rx="1.5"/><rect x="4.5" y="8.5" width="11" height="7" rx="1"/><path d="M18 9h2M18 12h2M18 15h2"/>',
    plan: (c, x, y, w, h, k) => { k.rr(x, y, w, h, 2); k.line(); k.rr(x + w * 0.1, y + h * 0.2, w * 0.55, h * 0.7, 2); c.stroke(); },
    build(g, el, k) {
      const { w, d, h } = el;
      const dark = k.solid(colours.dark, 0.2, 0.5);
      g.add(k.box(w, h, d - 0.04, k.getMat("steel"), 0, h / 2, -0.02));
      g.add(k.box(w * 0.66, h * 0.74, 0.04, dark, -w * 0.12, h / 2, d / 2 - 0.02, false));
      g.add(k.box(0.04, h * 0.6, 0.05, k.solid(colours.chrome, 0.25, 0.9), w * 0.24, h / 2, d / 2 - 0.025, false));
      g.add(k.box(w * 0.2, h * 0.16, 0.03, k.glow("#7fd6ff", 0.9), w * 0.37, h * 0.78, d / 2 - 0.015, false));
      for (let i = 0; i < 3; i++) g.add(k.box(w * 0.14, h * 0.1, 0.03, dark, w * 0.37, h * 0.5 - i * h * 0.17, d / 2 - 0.015, false));
    },
  },
  {
    id: "pantry-cabinet", name: "Pantry Cabinet", cat: "Kitchen", w: 3.0, d: 2.0, h: 7.0,
    icon: '<rect x="5" y="2" width="14" height="20" rx="1"/><path d="M12 2v20M5 13h14M10 8h.5M13.5 8h.5M10 17h.5M13.5 17h.5"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.box(w, h, d - 0.04, k.wood, 0, h / 2, -0.02));
      g.add(k.box(w + 0, 0.1, d, k.wood, 0, h - 0.05, 0));
      fronts(k, g, { w: w - 0.1, y0: 0.1, y1: h * 0.58, z: d / 2, n: 2 });
      fronts(k, g, { w: w - 0.1, y0: h * 0.58 + 0.04, y1: h - 0.12, z: d / 2, n: 2 });
    },
  },

  // ── Fridges and freezers ─────────────────────────────────────────
  {
    id: "fridge-double", name: "Double-door Fridge", cat: "Kitchen", w: 3.2, d: 2.5, h: 6.2,
    icon: '<rect x="3" y="2" width="18" height="20" rx="1.5"/><path d="M12 2v20M10 8v4M14 8v4"/><rect x="5" y="6" width="4" height="6" rx=".5"/>',
    plan: (c, x, y, w, h, k) => { k.rr(x, y, w, h, 1.5); k.line(); c.beginPath(); c.moveTo(x + w / 2, y + h * 0.5); c.lineTo(x + w / 2, y + h); c.stroke(); },
    build(g, el, k) {
      const { w, d, h } = el;
      fridgeBody(g, el, k);
      const steel = k.getMat("steel");
      for (const s of [-1, 1]) {
        g.add(k.box(w / 2 - 0.03, h - 0.25, 0.04, steel, s * (w / 4), 0.15 + (h - 0.25) / 2, d / 2 - 0.02, false));
        g.add(handle(k, s * 0.12, h * 0.55, h * 0.3, d / 2));
      }
      g.add(k.box(w * 0.2, 1.5, 0.02, k.solid(colours.dark, 0.2, 0.5), -w / 4, h * 0.62, d / 2 - 0.01, false));
      g.add(k.box(w * 0.12, 0.08, 0.02, k.glow("#7fd6ff", 0.9), -w / 4, h * 0.62 + 0.55, d / 2 - 0.0, false));
    },
  },
  {
    id: "fridge-french", name: "French-door Fridge", cat: "Kitchen", w: 3.0, d: 2.5, h: 5.8,
    icon: '<rect x="3" y="2" width="18" height="20" rx="1.5"/><path d="M12 2v12M3 14h18M10 6v3M14 6v3M8 18h8"/>',
    plan: (c, x, y, w, h, k) => { k.rr(x, y, w, h, 1.5); k.line(); c.beginPath(); c.moveTo(x + w / 2, y + h * 0.4); c.lineTo(x + w / 2, y + h); c.stroke(); },
    build(g, el, k) {
      const { w, d, h } = el;
      fridgeBody(g, el, k);
      const steel = k.getMat("steel"), split = h * 0.38;
      for (const s of [-1, 1]) {
        g.add(k.box(w / 2 - 0.03, h - split - 0.25, 0.04, steel, s * (w / 4), split + 0.15 + (h - split - 0.25) / 2, d / 2 - 0.02, false));
        g.add(handle(k, s * 0.12, split + (h - split) * 0.4, (h - split) * 0.3, d / 2));
      }
      g.add(k.box(w - 0.04, split - 0.08, 0.04, steel, 0, 0.15 + (split - 0.08) / 2, d / 2 - 0.02, false));
      g.add(turn(k.cyl(0.03, 0.03, w * 0.6, k.solid("#8f959c", 0.3, 0.8), 0, split - 0.3, d / 2 - 0.0, 8), 0, 0, HALF_PI));
    },
  },
  {
    id: "fridge-mini", name: "Mini Fridge", cat: "Kitchen", w: 1.7, d: 1.8, h: 2.8,
    icon: '<rect x="6" y="5" width="12" height="15" rx="1.5"/><path d="M6 9h12M9 6.5v1M9 12v3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const steel = k.solid("#e7e9ec", 0.35, 0.3);
      g.add(k.box(w, h - 0.08, d - 0.04, steel, 0, 0.08 + (h - 0.08) / 2, -0.02));
      g.add(k.box(w - 0.06, h * 0.22, 0.04, steel, 0, h - h * 0.11 - 0.04, d / 2 - 0.02, false));
      g.add(k.box(w - 0.06, h * 0.68, 0.04, steel, 0, 0.12 + h * 0.34, d / 2 - 0.02, false));
      g.add(handle(k, w / 2 - 0.15, h * 0.6, h * 0.25, d / 2));
      g.add(handle(k, w / 2 - 0.15, h * 0.88, h * 0.1, d / 2));
      for (const s of [-1, 1]) g.add(k.cyl(0.06, 0.06, 0.08, k.solid(colours.dark, 0.5, 0.3), s * (w / 2 - 0.2), 0.04, d / 2 - 0.2, 8));
    },
  },
  {
    id: "freezer-chest", name: "Chest Freezer", cat: "Kitchen", w: 3.6, d: 2.2, h: 2.8,
    icon: '<rect x="2" y="9" width="20" height="9" rx="1.5"/><path d="M2 12h20M10 9V7h4v2M5 18v2M19 18v2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const white = k.solid(colours.white, 0.4, 0.1);
      g.add(k.box(w, h - 0.35, d, white, 0, 0.2 + (h - 0.35) / 2, 0));
      g.add(k.soft(w - 0.04, 0.18, d - 0.04, 0.05, white, 0, h - 0.12, 0));
      g.add(k.box(w - 0.1, 0.04, 0.06, k.solid("#8f959c", 0.3, 0.8), 0, h - 0.2, d / 2 - 0.05, false));
      g.add(k.box(0.6, 0.1, 0.1, k.solid("#8f959c", 0.3, 0.8), 0, h - 0.05, d / 2 - 0.15, false));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(k.cyl(0.08, 0.08, 0.2, k.solid(colours.dark, 0.5, 0.3), sx * (w / 2 - 0.2), 0.1, sz * (d / 2 - 0.2), 8));
    },
  },

  // ── Ovens and hobs ───────────────────────────────────────────────
  {
    id: "oven-builtin", name: "Built-in Oven", cat: "Kitchen", w: 2.0, d: 2.0, h: 2.0,
    icon: '<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M3 8h18"/><rect x="6" y="11" width="12" height="7" rx="1"/><circle cx="7" cy="5.5" r=".8"/><circle cx="12" cy="5.5" r=".8"/><circle cx="17" cy="5.5" r=".8"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      ovenFront(g, el, k, 0, h);
      g.add(k.box(w, h, d - 0.1, k.solid("#2b2d31", 0.5, 0.4), 0, h / 2, -0.05));
    },
  },
  {
    id: "oven-double", name: "Double Oven", cat: "Kitchen", w: 2.0, d: 2.0, h: 4.0,
    icon: '<rect x="3" y="2" width="18" height="20" rx="1.5"/><path d="M3 6h18M3 14h18"/><rect x="6" y="8" width="12" height="4" rx="1"/><rect x="6" y="16" width="12" height="4" rx="1"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.box(w, h, d - 0.1, k.solid("#2b2d31", 0.5, 0.4), 0, h / 2, -0.05));
      ovenFront(g, el, k, h / 2, h / 2);        // the upper oven, with the controls
      ovenFront(g, el, k, 0, h / 2, true);      // the lower, without
    },
  },
  {
    id: "oven-countertop", name: "Countertop Oven", cat: "Kitchen", w: 1.9, d: 1.3, h: 1.1, onTop: true,
    icon: '<rect x="3" y="6" width="18" height="13" rx="1.5"/><rect x="5" y="9" width="10" height="7" rx="1"/><circle cx="18" cy="10" r="1"/><circle cx="18" cy="14" r="1"/>',
    plan: (c, x, y, w, h, k) => { k.rr(x, y, w, h, 2); k.line(); k.rr(x + w * 0.1, y + h * 0.15, w * 0.65, h * 0.75, 2); c.stroke(); },
    build(g, el, k) {
      const { w, d, h } = el;
      const body = k.solid("#2b2d31", 0.35, 0.5), chrome = k.solid(colours.chrome, 0.25, 0.9);
      g.add(k.box(w, h - 0.08, d - 0.04, body, 0, 0.08 + (h - 0.08) / 2, -0.02));
      g.add(k.box(w * 0.68, h * 0.62, 0.03, k.solid("#101216", 0.1, 0.7), -w * 0.12, h * 0.52, d / 2 - 0.015, false));
      g.add(k.box(w * 0.68, 0.03, 0.05, chrome, -w * 0.12, h * 0.88, d / 2 - 0.0, false));
      for (const y of [h * 0.7, h * 0.35]) g.add(turn(k.cyl(0.08, 0.08, 0.07, chrome, w * 0.38, y, d / 2 - 0.035, 12), HALF_PI));
      for (const sx of [-1, 1]) g.add(k.cyl(0.05, 0.05, 0.08, k.solid(colours.dark, 0.5, 0.3), sx * (w / 2 - 0.15), 0.04, d / 2 - 0.15, 8));
    },
  },
  {
    id: "tandoor", name: "Clay Tandoor", cat: "Kitchen", w: 2.2, d: 2.2, h: 3.0, round: true, free: true,
    icon: '<path d="M7 21h10M6 21c-1-5-1-9 2-11l1-2h6l1 2c3 2 3 6 2 11"/><path d="M9 8c0-2 6-2 6 0"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const R = Math.min(w, d) / 2, clay = k.solid("#b9683f", 0.9, 0);
      g.add(lathe(k, clay, [[0.02, 0], [R * 0.85, 0], [R * 0.95, h * 0.12], [R, h * 0.45], [R * 0.9, h * 0.78], [R * 0.58, h * 0.93], [R * 0.5, h], [R * 0.4, h], [R * 0.4, h * 0.9]], 0, 0, 0, 28));
      g.add(ring(k, R * 0.99, 0.035, k.solid("#c9803a", 0.4, 0.8), 0, h * 0.5, 0));
      g.add(k.cyl(R * 0.36, R * 0.36, 0.02, k.glow("#ff6a2b", 0.9), 0, h * 0.9, 0, 18));
    },
  },
  {
    id: "cooktop", name: "Gas Hob", cat: "Kitchen", w: 2.0, d: 1.8, h: 0.25, onTop: true,
    icon: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><circle cx="8.5" cy="9.5" r="2"/><circle cx="15.5" cy="9.5" r="2"/><circle cx="8.5" cy="15" r="1.4"/><circle cx="15.5" cy="15" r="1.4"/>',
    plan: (c, x, y, w, h, k) => {
      k.rr(x, y, w, h, 2); k.line();
      c.beginPath();
      for (const [fx, fy, r] of [[0.3, 0.3, 0.16], [0.7, 0.3, 0.12], [0.3, 0.72, 0.12], [0.7, 0.72, 0.16]]) {
        c.moveTo(x + w * fx + Math.min(w, h) * r, y + h * fy);
        c.arc(x + w * fx, y + h * fy, Math.min(w, h) * r, 0, 7);
      }
      c.stroke();
    },
    build(g, el, k) {
      const { w, d, h } = el;
      const glass = k.solid("#15171c", 0.08, 0.6), chrome = k.solid(colours.chrome, 0.25, 0.9), dark = k.solid("#2b2d31", 0.4, 0.6);
      g.add(k.box(w, h * 0.5, d, glass, 0, h * 0.25, 0));
      [[-0.27, -0.27, 0.17], [0.27, -0.27, 0.12], [-0.27, 0.27, 0.12], [0.27, 0.27, 0.17]].forEach(([fx, fz, r]) => {
        const rr = Math.min(w, d) * r, x = fx * w, z = fz * d;
        g.add(k.cyl(rr, rr, h * 0.25, chrome, x, h * 0.5 + h * 0.12, z, 20));
        g.add(k.cyl(rr * 0.55, rr * 0.55, h * 0.4, dark, x, h * 0.5 + h * 0.2, z, 16));
        g.add(k.box(rr * 2.8, h * 0.12, 0.05, dark, x, h * 0.9, z));
        g.add(k.box(0.05, h * 0.12, rr * 2.8, dark, x, h * 0.9, z));
      });
    },
  },
  {
    id: "dishwasher", name: "Dishwasher", cat: "Kitchen", w: 2.0, d: 2.2, h: 3.0,
    icon: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M4 7h16"/><circle cx="12" cy="14" r="4"/><path d="M8 5h2M13 5h3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const steel = k.getMat("steel"), dark = k.solid(colours.dark, 0.3, 0.5);
      g.add(k.box(w, h - 0.1, d - 0.04, steel, 0, 0.1 + (h - 0.1) / 2, -0.02));
      g.add(k.box(w - 0.1, 0.35, 0.04, dark, 0, h - 0.3, d / 2 - 0.02, false));
      g.add(k.box(w * 0.2, 0.1, 0.02, k.glow("#7fd6ff", 0.9), w * 0.3, h - 0.3, d / 2 - 0.0, false));
      g.add(turn(k.cyl(0.035, 0.035, w * 0.7, k.solid("#8f959c", 0.3, 0.8), 0, h - 0.62, d / 2 - 0.0, 8), 0, 0, HALF_PI));
    },
  },
  {
    id: "gas-cylinder", name: "LPG Cylinder", cat: "Kitchen", w: 1.1, d: 1.1, h: 2.3, round: true, free: true,
    icon: '<path d="M9 5h6M10 5V3h4v2M7 8c0-2 2-3 5-3s5 1 5 3v11c0 1-2 2-5 2s-5-1-5-2z"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const R = Math.min(w, d) / 2, red = k.solid("#b3261e", 0.45, 0.2), chrome = k.solid(colours.chrome, 0.25, 0.9);
      g.add(lathe(k, red, [[0.02, 0.0], [R * 0.85, 0], [R * 0.9, 0.1], [R, h * 0.2], [R, h * 0.72], [R * 0.8, h * 0.86], [R * 0.34, h * 0.92], [R * 0.3, h * 0.93]], 0, 0.0, 0));
      g.add(ring(k, R * 0.9, 0.04, red, 0, 0.05, 0));
      g.add(k.cyl(R * 0.3, R * 0.3, h * 0.07, chrome, 0, h * 0.945, 0, 12));
      g.add(k.cyl(R * 0.12, R * 0.12, h * 0.04, k.solid("#2b2d31", 0.4, 0.5), 0, h * 0.995 - 0.0, 0, 10));
      for (const s of [-1, 1]) g.add(k.box(0.04, h * 0.05, 0.2, red, s * R * 0.35, h * 0.9, 0));
    },
  },
  {
    id: "water-dispenser", name: "Water Dispenser", cat: "Kitchen", w: 1.2, d: 1.2, h: 4.4,
    icon: '<path d="M9 2h6l1 5H8zM8 7h8v14H8z"/><path d="M10 11h4M10 14h1M13 14h1"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const white = k.solid(colours.white, 0.45, 0.1), bodyH = h * 0.66;
      g.add(k.box(w, bodyH, d, white, 0, bodyH / 2, 0));
      g.add(k.box(w - 0.2, 0.7, 0.06, k.solid(colours.dark, 0.3, 0.4), 0, bodyH * 0.66, d / 2 - 0.03, false));
      g.add(k.cyl(0.04, 0.04, 0.2, k.solid("#c0392b", 0.4, 0.3), -w * 0.15, bodyH * 0.66, d / 2 + 0.0 - 0.0, 8));
      g.add(k.cyl(0.04, 0.04, 0.2, k.solid("#3f6b8c", 0.4, 0.3), w * 0.15, bodyH * 0.66, d / 2 + 0.0 - 0.0, 8));
      g.add(k.box(w * 0.7, 0.1, d * 0.25, k.solid("#8f959c", 0.4, 0.6), 0, bodyH * 0.3, d / 2 - d * 0.125 - 0.02, false));
      // The bottle sits upside down on top.
      const r = Math.min(w, d) * 0.34;
      g.add(lathe(k, k.sheer("#7fc4e8", 0.45), [[0.04, bodyH + 0.02], [r * 0.4, bodyH + 0.02], [r, bodyH + 0.5], [r, h - 0.45], [r * 0.7, h - 0.12], [r * 0.2, h - 0.04], [0.04, h - 0.04]], 0, 0, 0));
    },
  },
  {
    id: "kitchen-trolley", name: "Kitchen Trolley", cat: "Kitchen", w: 2.0, d: 1.4, h: 2.8,
    icon: '<path d="M4 6h16M4 12h16M4 18h16M6 6v14M18 6v14"/><circle cx="6" cy="21" r="1"/><circle cx="18" cy="21" r="1"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const steel = k.solid(colours.chrome, 0.3, 0.9);
      for (const y of [0.45, h * 0.5, h - 0.03]) g.add(k.box(w, 0.06, d, k.wood, 0, y, 0));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        g.add(k.cyl(0.04, 0.04, h - 0.25, steel, sx * (w / 2 - 0.08), 0.25 + (h - 0.25) / 2, sz * (d / 2 - 0.08), 8));
        g.add(k.cyl(0.1, 0.1, 0.08, k.solid(colours.dark, 0.6, 0.3), sx * (w / 2 - 0.1), 0.1, sz * (d / 2 - 0.1), 12));
      }
      g.add(turn(k.cyl(0.03, 0.03, w, steel, 0, h - 0.1, d / 2 + 0.0 - 0.04, 8), 0, 0, HALF_PI));
    },
  },
  {
    id: "kitchen-bin", name: "Pedal Bin", cat: "Kitchen", w: 1.2, d: 1.2, h: 2.0, round: true, free: true,
    icon: '<path d="M7 7h10l-1 14H8z"/><path d="M5 7h14M10 4h4v3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(oval(k, w, d, (s, r) => {
        const steel = k.getMat("steel");
        s.add(k.cyl(r * 0.94, r * 0.82, h - 0.2, steel, 0, (h - 0.2) / 2, 0, 24));
        s.add(k.cyl(r, r, 0.14, k.solid(colours.dark, 0.4, 0.4), 0, h - 0.17, 0, 24));
        s.add(k.cyl(r * 0.2, r * 0.2, 0.06, k.solid(colours.dark, 0.4, 0.4), 0, h - 0.07, 0, 12));
        s.add(k.box(r * 0.4, 0.04, r * 0.3, k.solid(colours.dark, 0.5, 0.3), 0, 0.06, r * 0.85, false));
      }));
    },
  },

  // ── Kitchen accessories ──────────────────────────────────────────
  {
    id: "kettle", name: "Electric Kettle", cat: "Kitchen accessories", w: 0.9, d: 0.7, h: 0.95, onTop: true, round: true,
    icon: '<path d="M6 21h10l1-11c0-3-2-4-6-4S5 7 5 10z"/><path d="M17 10l3-2M5 12H3v3h2M9 4h4"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) * 0.38, steel = k.getMat("steel"), black = k.solid(colours.dark, 0.4, 0.3);
      g.add(k.cyl(r * 1.05, r * 1.05, 0.06, black, 0, 0.03, 0, 20));
      g.add(lathe(k, steel, [[0.02, 0.06], [r, 0.06], [r * 0.95, h * 0.78], [r * 0.7, h * 0.9], [r * 0.45, h * 0.93], [r * 0.3, h * 0.97], [0.02, h * 0.97]], 0, 0, 0));
      g.add(k.cyl(r * 0.2, r * 0.25, 0.06, black, 0, h * 0.97, 0, 12));
      g.add(bar(k, [r * 0.6, h * 0.5, 0], [w / 2 - 0.03, h * 0.82, 0], 0.07, steel));
      const hdl = ring(k, 0.17, 0.035, black, -r + 0.02, h * 0.55, 0, true);
      hdl.rotation.y = HALF_PI;
      g.add(hdl);
    },
  },
  {
    id: "toaster", name: "Toaster", cat: "Kitchen accessories", w: 1.1, d: 0.7, h: 0.7, onTop: true,
    icon: '<rect x="3" y="9" width="18" height="9" rx="3"/><path d="M7 9V6M12 9V6M17 12h1"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const steel = k.getMat("steel"), dark = k.solid(colours.dark, 0.5, 0.3);
      g.add(k.soft(w, h * 0.72, d, 0.12, steel, 0, h * 0.36, 0));
      for (const s of [-1, 1]) {
        g.add(k.box(w * 0.38, 0.03, 0.08, dark, s * w * 0.22, h * 0.72, 0, false));
        g.add(k.box(w * 0.34, h * 0.26, 0.05, k.solid("#e8d3a1", 0.9, 0), s * w * 0.22, h * 0.78, 0, false));
      }
      g.add(k.box(0.05, 0.1, 0.12, dark, w / 2 - 0.02, h * 0.4, 0, false));
      g.add(k.cyl(0.05, 0.05, 0.04, dark, -w * 0.4, h * 0.3, d / 2 - 0.0, 10));
    },
  },
  {
    id: "blender", name: "Blender", cat: "Kitchen accessories", w: 0.7, d: 0.7, h: 1.6, onTop: true, round: true,
    icon: '<path d="M8 3h8l-1 11H9z"/><rect x="7" y="14" width="10" height="7" rx="1.5"/><path d="M16 5h2v6h-2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2, dark = k.solid(colours.dark, 0.4, 0.3);
      g.add(k.cyl(r * 0.85, r, h * 0.3, dark, 0, h * 0.15, 0, 20));
      g.add(k.cyl(r * 0.06, r * 0.06, 0.04, k.solid("#c0392b", 0.4, 0.2), r * 0.3, h * 0.2, r * 0.82, 8));
      g.add(lathe(k, k.getMat("glass"), [[r * 0.3, h * 0.3], [r * 0.7, h * 0.3], [r * 0.9, h * 0.9], [r * 0.88, h * 0.9], [r * 0.7, h * 0.32]], 0, 0, 0));
      g.add(k.cyl(r * 0.92, r * 0.92, 0.08, dark, 0, h * 0.93, 0, 20));
      g.add(k.cyl(r * 0.3, r * 0.3, h * 0.06, dark, 0, h * 0.99 - 0.0, 0, 12));
    },
  },
  {
    id: "rice-cooker", name: "Rice Cooker", cat: "Kitchen accessories", w: 1.2, d: 1.0, h: 1.0, onTop: true, round: true,
    icon: '<path d="M5 10c0-3 3-5 7-5s7 2 7 5v8H5z"/><path d="M5 12h14M10 5V3h4v2M18 14h2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2 - 0.02, white = k.solid(colours.white, 0.4, 0.1);
      g.add(lathe(k, white, [[0.02, 0], [r * 0.95, 0], [r, h * 0.2], [r, h * 0.55], [r * 0.96, h * 0.6]], 0, 0, 0));
      g.add(lathe(k, k.solid("#c8ccd2", 0.3, 0.8), [[r * 0.96, h * 0.6], [r * 0.95, h * 0.78], [r * 0.7, h * 0.93], [r * 0.2, h], [0.02, h]], 0, 0, 0));
      g.add(k.cyl(0.06, 0.08, 0.1, k.solid(colours.dark, 0.4, 0.3), 0, h + 0.0 - 0.0, 0, 10));
      g.add(k.box(r * 0.5, 0.12, 0.03, k.glow("#ff7a3d", 0.7), 0, h * 0.35, r - 0.0, false));
      for (const s of [-1, 1]) g.add(k.box(0.06, 0.1, 0.2, k.solid(colours.dark, 0.4, 0.3), s * (r + 0.0 - 0.03), h * 0.5, 0));
    },
  },
  {
    id: "coffee-maker", name: "Coffee Maker", cat: "Kitchen accessories", w: 1.0, d: 0.9, h: 1.4, onTop: true,
    icon: '<rect x="5" y="3" width="12" height="4" rx="1"/><path d="M8 7v13h8V7M8 12h8M18 12h2v4h-2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const dark = k.solid(colours.dark, 0.4, 0.3);
      g.add(k.box(w, 0.1, d, dark, 0, 0.05, 0));
      g.add(k.box(w * 0.25, h, d * 0.35, dark, -w * 0.37, h / 2, -d * 0.3));
      g.add(k.box(w, h * 0.22, d * 0.5, dark, 0, h * 0.86, -d * 0.2));
      const r = Math.min(w, d) * 0.28;
      g.add(lathe(k, k.getMat("glass"), [[r * 0.3, 0.12], [r * 0.85, 0.12], [r, h * 0.38], [r * 0.9, h * 0.52], [r * 0.85, h * 0.52], [r * 0.9, h * 0.38], [r * 0.8, 0.14]], w * 0.1, 0, d * 0.2));
      g.add(k.cyl(r * 0.9, r * 0.9, 0.12, k.solid("#3b2a1c", 0.5, 0), w * 0.1, 0.18, d * 0.2, 16));
    },
  },
  {
    id: "cutting-board", name: "Chopping Board", cat: "Kitchen accessories", w: 1.6, d: 1.0, h: 0.15, onTop: true,
    icon: '<rect x="3" y="7" width="15" height="10" rx="1.5"/><circle cx="15" cy="12" r="1"/><path d="M18 5l3 8"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.soft(w * 0.72, h, d * 0.9, 0.04, k.getMat("wood"), -w * 0.12, h / 2, 0));
      g.add(k.box(w * 0.28, h * 0.5, d * 0.14, k.getMat("wood"), w * 0.36, h * 0.25, 0));
      g.add(k.box(0.5, 0.02, 0.12, k.solid(colours.chrome, 0.2, 0.9), -w * 0.12, h + 0.01, -d * 0.1, false));
      g.add(k.box(0.3, 0.04, 0.09, k.solid(colours.dark, 0.5, 0.3), -w * 0.12 - 0.4, h + 0.02, -d * 0.1, false));
    },
  },
  {
    id: "cooking-pot", name: "Cooking Pot", cat: "Kitchen accessories", w: 1.4, d: 1.0, h: 0.8, onTop: true, round: true,
    icon: '<path d="M5 9h14v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z"/><path d="M3 11h2M19 11h2M5 9c0-2 3-3 7-3s7 1 7 3M12 4v2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w * 0.36, d / 2), steel = k.getMat("steel");
      g.add(lathe(k, steel, [[0.02, 0], [r * 0.98, 0], [r, h * 0.1], [r, h * 0.78], [r * 0.95, h * 0.78], [r * 0.95, h * 0.12], [0.02, h * 0.06]], 0, 0, 0));
      g.add(lathe(k, steel, [[r * 1.02, h * 0.78], [r * 0.5, h * 0.9], [r * 0.15, h * 0.93], [0.02, h * 0.93]], 0, 0, 0));
      g.add(ball(k, 0.07, k.solid(colours.dark, 0.4, 0.3), 0, h * 0.97, 0));
      for (const s of [-1, 1]) g.add(k.box(w * 0.18, 0.05, 0.14, k.solid(colours.dark, 0.5, 0.3), s * (r + w * 0.07), h * 0.6, 0));
    },
  },
  {
    id: "frying-pan", name: "Frying Pan", cat: "Kitchen accessories", w: 1.7, d: 1.0, h: 0.28, onTop: true,
    icon: '<circle cx="9" cy="12" r="6"/><path d="M15 12h7"/>',
    plan: (c, x, y, w, h, k) => {
      c.beginPath(); c.ellipse(x + h / 2, 0, h / 2, h / 2, 0, 0, 7); k.line();
      k.rr(x + h, -h * 0.06, w - h, h * 0.12, 2); k.line();
    },
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(d / 2, w * 0.3), x0 = -w / 2 + r, dark = k.solid("#1d1f24", 0.4, 0.4);
      g.add(lathe(k, dark, [[0.02, 0], [r * 0.85, 0], [r, h * 0.85], [r, h], [r * 0.96, h], [r * 0.93, h * 0.7], [r * 0.82, 0.04], [0.02, 0.04]], x0, 0, 0));
      g.add(k.box(w - 2 * r - 0.04, 0.05, 0.1, k.solid("#3b3f46", 0.5, 0.5), x0 + r + (w - 2 * r) / 2 - 0.02, h * 0.8, 0));
    },
  },
  {
    id: "dish-rack", name: "Dish Rack", cat: "Kitchen accessories", w: 1.6, d: 1.1, h: 0.75, onTop: true,
    icon: '<path d="M3 14h18v4H3z"/><path d="M6 14V6M10 14V6M14 14V6M18 14V6"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const wire = k.solid(colours.chrome, 0.3, 0.9), tray = k.solid("#9aa0a6", 0.5, 0.4);
      g.add(k.box(w, 0.06, d, tray, 0, 0.03, 0));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(k.cyl(0.04, 0.04, 0.1, wire, sx * (w / 2 - 0.1), 0.11, sz * (d / 2 - 0.1), 6));
      g.add(k.box(w, 0.02, d, wire, 0, 0.16, 0, false));
      for (let i = 0; i < 6; i++) g.add(k.box(0.025, h - 0.2, 0.025, wire, -w * 0.38 + (i * w * 0.76) / 5, 0.16 + (h - 0.2) / 2, -d * 0.12, false));
      const plate = k.solid("#f1efe8", 0.3, 0);
      for (let i = 0; i < 4; i++) g.add(turn(k.cyl(h * 0.42, h * 0.42, 0.02, plate, -w * 0.33 + i * w * 0.2, 0.16 + h * 0.42, -d * 0.12, 18), HALF_PI, 0, HALF_PI));
      g.add(k.cyl(0.14, 0.12, 0.3, k.solid("#3f6b8c", 0.4, 0), w * 0.35, 0.3, d * 0.28, 12));
      g.add(k.cyl(0.14, 0.12, 0.3, k.solid("#c9a24a", 0.4, 0), w * 0.35, 0.3, d * 0.0 + 0.0, 12));
    },
  },
  {
    id: "utensil-holder", name: "Utensil Holder", cat: "Kitchen accessories", w: 0.55, d: 0.55, h: 1.0, onTop: true, round: true,
    icon: '<path d="M7 11h10l-1 9H8z"/><path d="M9 11V4M12 11V3M15 11V5M8 4h2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2, steel = k.getMat("steel");
      g.add(lathe(k, steel, [[0.02, 0], [r * 0.85, 0], [r, h * 0.5], [r * 0.95, h * 0.5], [r * 0.8, 0.02]], 0, 0, 0));
      [["#8c5a4a", -0.1, 0.05, 0.9], ["#c8ccd2", 0.08, -0.05, 1.0], ["#2b2d31", 0.02, 0.12, 0.85], ["#b9925f", -0.04, -0.1, 0.95]].forEach(([c, x, z, f], i) => {
        const len = (h - 0.2) * f;
        g.add(rod(k, [x * r * 3, 0.1, z * r * 3], [x * r * 3 + (i - 1.5) * 0.04, 0.1 + len, z * r * 3], 0.025, k.solid(c, 0.5, 0.2), 6));
        g.add(ball(k, 0.07, k.solid(c, 0.5, 0.2), x * r * 3 + (i - 1.5) * 0.04, 0.1 + len, z * r * 3, 1, 1.3, 0.6));
      });
    },
  },
  {
    id: "water-filter", name: "Water Filter", cat: "Kitchen accessories", w: 1.1, d: 1.0, h: 1.7, onTop: true,
    icon: '<rect x="6" y="3" width="12" height="9" rx="2"/><rect x="6" y="12" width="12" height="9" rx="1.5"/><path d="M12 17v2M10 21h4"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const white = k.solid(colours.white, 0.4, 0.1);
      g.add(k.soft(w, h * 0.45, d, 0.1, white, 0, h * 0.225, 0));
      g.add(k.soft(w * 0.92, h * 0.5, d * 0.92, 0.1, k.sheer("#a8d6ee", 0.55), 0, h * 0.7, 0));
      g.add(k.soft(w * 0.96, h * 0.06, d * 0.96, 0.04, white, 0, h - 0.03, 0));
      g.add(k.cyl(0.04, 0.04, 0.2, k.solid("#3f6b8c", 0.4, 0.3), 0, h * 0.2, d / 2 - 0.0, 8));
      g.add(k.box(w * 0.4, 0.2, 0.03, k.glow("#6fd1c1", 0.7), 0, h * 0.34, d / 2 - 0.0, false));
    },
  },
  {
    id: "spice-rack", name: "Spice Rack", cat: "Kitchen accessories", w: 2.0, d: 0.5, h: 1.0, mountY: 4.4,
    icon: '<path d="M3 8h18M3 16h18"/><path d="M6 8V4h3v4M11 8V3h3v5M16 8V5h3v3M6 16v-4h3v4M11 16v-5h3v5M16 16v-3h3v3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const caps = ["#b3261e", "#c9a24a", "#3f6b8c", "#4f7a3f", "#7a4a2a"];
      for (const y of [0.04, h * 0.52]) g.add(k.box(w, 0.06, d, k.wood, 0, y, 0));
      for (const [row, y] of [[0, 0.07], [1, h * 0.52 + 0.03]]) {
        const jars = Math.floor(w / 0.38);
        for (let i = 0; i < jars; i++) {
          const x = -w / 2 + (w * (i + 0.5)) / jars, jh = h * 0.38;
          g.add(k.cyl(0.13, 0.13, jh, k.sheer("#d9d4c9", 0.6), x, y + jh / 2, 0.02, 12));
          g.add(k.cyl(0.14, 0.14, 0.05, k.solid(caps[(i + row) % 5], 0.5, 0.2), x, y + jh + 0.02, 0.02, 12));
        }
      }
      g.add(k.box(w, h, 0.03, k.wood, 0, h / 2, -d / 2 + 0.015));
    },
  },
];

/**
 * The front of an oven: a control strip with knobs and a display, a glass door,
 * and a handle. `y` is where the oven's bottom is and `height` how tall it is;
 * `plain` leaves off the control strip, for the lower of a double oven.
 */
function ovenFront(g, el, k, y, height, plain) {
  const { w, d } = el;
  const steel = k.getMat("steel"), dark = k.solid("#101216", 0.1, 0.7), chrome = k.solid(colours.chrome, 0.25, 0.9);
  const strip = plain ? 0 : Math.min(0.5, height * 0.22);
  g.add(k.box(w - 0.06, height - 0.06, 0.04, steel, 0, y + height / 2, d / 2 - 0.02, false));
  if (!plain) {
    g.add(k.box(w - 0.3, strip * 0.5, 0.02, k.glow("#ff7a3d", 0.5), 0, y + height - strip * 0.5, d / 2 + 0.0 - 0.0, false));
    for (const s of [-1, 1]) g.add(turn(k.cyl(0.08, 0.08, 0.07, chrome, s * (w / 2 - 0.3), y + height - strip * 0.5, d / 2 - 0.035, 12), HALF_PI));
  }
  const doorH = height - strip - 0.3;
  g.add(k.box(w - 0.4, doorH, 0.03, dark, 0, y + 0.12 + doorH / 2, d / 2 - 0.0, false));
  g.add(turn(k.cyl(0.03, 0.03, w - 0.5, chrome, 0, y + 0.12 + doorH + 0.08, d / 2 - 0.0, 8), 0, 0, HALF_PI));
}
