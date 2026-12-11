/**
 * Garden, street and vehicles: what stands in a compound or at the gate. See
 * bedroom.js for how a model is written. Vehicles face +Z like everything else.
 */
import { HALF_PI, ball, bar, chair, lathe, rand, ring, rod, turn, twoSided } from "./helpers";

const DARK = "#2b2d31";
const BLACK = "#16181c";

/** A tyre for a car or a van: a fat cylinder on its side with a rim in the middle. */
function tyre(k, g, x, y, z, R, width) {
  g.add(turn(k.cyl(R, R, width, k.solid(BLACK, 0.9, 0), x, y, z, 20), 0, 0, HALF_PI));
  g.add(turn(k.cyl(R * 0.58, R * 0.58, width + 0.02, k.solid("#c8ccd2", 0.3, 0.9), x, y, z, 14), 0, 0, HALF_PI));
  g.add(turn(k.cyl(R * 0.18, R * 0.18, width + 0.05, k.solid("#8d949b", 0.4, 0.8), x, y, z, 8), 0, 0, HALF_PI));
}

/**
 * A cycle wheel: a thin tyre, a rim and spokes, standing on its edge with its
 * axle along x. Built flat in the xy plane, then turned a quarter.
 */
function spokeWheel(k, g, x, y, z, R, tube, spokes = 8) {
  const wheel = new k.THREE.Group();
  wheel.add(ring(k, R - tube, tube, k.solid(BLACK, 0.9, 0), 0, 0, 0, true));
  wheel.add(ring(k, R - tube * 2.2, tube * 0.3, k.solid("#c8ccd2", 0.3, 0.9), 0, 0, 0, true));
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    wheel.add(rod(k, [0, 0, 0], [Math.cos(a) * (R - tube * 2.2), Math.sin(a) * (R - tube * 2.2), 0], 0.008, k.solid("#c8ccd2", 0.3, 0.9), 4));
  }
  wheel.add(turn(k.cyl(tube * 0.9, tube * 0.9, tube * 1.2, k.solid("#8d949b", 0.4, 0.8), 0, 0, 0, 8), HALF_PI));
  wheel.rotation.y = HALF_PI;
  wheel.position.set(x, y, z);
  g.add(wheel);
}

export const OUTDOOR = [
  {
    id: "tree", name: "Shade Tree", cat: "Garden", w: 8.0, d: 8.0, h: 16.0, round: true, free: true, core: 0.15,
    icon: '<circle cx="12" cy="9" r="6.5"/><path d="M12 15.5V22M12 18l-3-2M12 19l3-2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const R = Math.min(w, d) / 2, bark = k.solid("#5b4129", 0.95, 0), trunk = h * 0.62, rb = Math.min(R * 0.55, h * 0.2);
      const greens = ["#2f6b3a", "#3d7d44", "#4f8a45"].map(c => k.solid(c, 0.85, 0));
      g.add(k.cyl(R * 0.06, R * 0.1, trunk, bark, 0, trunk / 2, 0, 9));
      // One ball on top and five round it, low enough that they all touch.
      g.add(ball(k, rb, greens[1], 0, h - rb, 0));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.4, off = R - rb, y = h - rb * (1.9 - 0.4 * rand(i));
        g.add(rod(k, [0, trunk * 0.8, 0], [Math.cos(a) * off * 0.6, y - rb * 0.4, Math.sin(a) * off * 0.6], R * 0.025, bark, 5));
        g.add(ball(k, rb, greens[i % 3], Math.cos(a) * off, y, Math.sin(a) * off, 1, 0.9, 1));
      }
    },
  },
  {
    id: "palm", name: "Coconut Palm", cat: "Garden", w: 5.0, d: 5.0, h: 16.0, round: true, free: true, core: 0.12,
    icon: '<path d="M12 22c0-6 1-10 0-15M12 7C9 4 6 4 3 6M12 7c3-3 6-3 9-1M12 7C10 3 9 2 7 1M12 7c2-4 3-5 5-6"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const R = Math.min(w, d) / 2, bark = k.solid("#7a6347", 0.95, 0), leaf = k.solid("#3d7d44", 0.8, 0), lean = R * 0.2;
      const top = [lean, h * 0.9, 0], segs = 6;
      for (let i = 0; i < segs; i++) {
        const t0 = i / segs, t1 = (i + 1) / segs;
        g.add(rod(k, [lean * t0 * t0, h * 0.9 * t0, 0], [lean * t1 * t1, h * 0.9 * t1, 0], R * (0.075 - 0.03 * t0), bark, 7));
      }
      // The crown: fronds arch out and droop at the tips.
      const L = R * 0.7;
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const p1 = [top[0] + c * L * 0.5, top[1] + h * 0.05, top[2] + s * L * 0.5];
        const p2 = [top[0] + c * L, top[1] - h * 0.03, top[2] + s * L];
        g.add(bar(k, top, p1, 0.1, leaf));
        g.add(bar(k, p1, p2, 0.1, leaf));
      }
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1;
        g.add(ball(k, R * 0.1, k.solid("#8a7a3a", 0.8, 0), top[0] + Math.cos(a) * R * 0.1, top[1] - R * 0.1, top[2] + Math.sin(a) * R * 0.1));
      }
    },
  },
  {
    id: "tree-conifer", name: "Cypress Tree", cat: "Garden", w: 4.5, d: 4.5, h: 14.0, round: true, free: true, core: 0.2,
    icon: '<path d="M12 2l5 7h-3l4 6h-4l5 6H5l5-6H6l4-6H7z"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const R = Math.min(w, d) / 2, greens = ["#2a5f3a", "#337042", "#2a5f3a", "#3a7a4a"];
      g.add(k.cyl(R * 0.08, R * 0.1, h * 0.25, k.solid("#5b4129", 0.95, 0), 0, h * 0.125, 0, 8));
      for (let i = 0; i < 4; i++)
        g.add(k.cyl(0.02, R * (0.95 - i * 0.22), h * 0.3, k.solid(greens[i], 0.85, 0), 0, h * (0.18 + i * 0.17) + h * 0.15, 0, 18));
    },
  },
  {
    id: "shrub", name: "Flowering Shrub", cat: "Garden", w: 3.0, d: 3.0, h: 2.6, round: true, free: true,
    icon: '<circle cx="8" cy="15" r="4.5"/><circle cx="16" cy="15" r="4.5"/><circle cx="12" cy="10" r="4.5"/><path d="M9 8h.01M14 9h.01M16 14h.01M7 15h.01"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const R = Math.min(w, d) / 2, rb = Math.min(R * 0.5, h * 0.4), leaf = k.solid("#3d7d44", 0.85, 0);
      g.add(ball(k, rb, k.solid("#2f6b3a", 0.85, 0), 0, h - rb, 0));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2, off = R - rb;
        g.add(ball(k, rb, i % 2 ? leaf : k.solid("#2f6b3a", 0.85, 0), Math.cos(a) * off, rb, Math.sin(a) * off));
        g.add(ball(k, rb * 0.14, k.solid(i % 2 ? "#e0527a" : "#f1c40f", 0.6, 0), Math.cos(a) * (off + rb * 0.78), rb * 1.2, Math.sin(a) * (off + rb * 0.78)));
      }
    },
  },
  {
    id: "hedge", name: "Hedge", cat: "Garden", w: 6.0, d: 1.6, h: 3.5, free: true,
    icon: '<path d="M2 20V9c1-2 3-2 4 0 1-2 3-2 4 0 1-2 3-2 4 0 1-2 3-2 4 0 1-2 3-2 4 0v11z"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.soft(w, h * 0.85, d, 0.3, k.solid("#2f6b3a", 0.9, 0), 0, h * 0.425, 0));
      const n = Math.max(3, Math.round(w / 0.9)), rb = Math.min(d * 0.4, (h * 0.18) / 0.8);
      for (let i = 0; i < n; i++)
        g.add(ball(k, rb, k.solid(i % 2 ? "#3d7d44" : "#2f6b3a", 0.9, 0), -w / 2 + rb + ((w - rb * 2) * i) / (n - 1), h * 0.82, 0, 1, 0.8, 1));
    },
  },
  {
    id: "garden-bench", name: "Garden Bench", cat: "Garden", w: 5.0, d: 1.8, h: 2.8,
    icon: '<path d="M3 11h18M3 14h18M4 8h16M5 14v6M19 14v6M3 11v3M21 11v3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const wood = k.getMat("oak"), iron = k.solid("#2b2d31", 0.5, 0.6), seat = 1.4;
      // Four slats from the front edge back to the foot of the backrest.
      const zf = d / 2 - 0.2, zr = -d / 2 + 0.55, step = (zf - zr) / 3;
      for (let i = 0; i < 4; i++) g.add(k.box(w, 0.08, Math.min(0.34, step - 0.02), wood, 0, seat, zf - step * i));
      for (let i = 0; i < 3; i++) {
        const y = seat + 0.5 + i * 0.4, z = -d / 2 + 0.2 - 0.0 + i * 0.0;
        g.add(k.box(w, 0.3, 0.07, wood, 0, Math.min(y, h - 0.15), z + 0.0));
      }
      for (const s of [-1, 1]) {
        const x = s * (w / 2 - 0.12);
        g.add(bar(k, [x, 0.03, d / 2 - 0.25], [x, seat - 0.04, d / 2 - 0.3], 0.07, iron));
        g.add(bar(k, [x, 0.03, -d / 2 + 0.25], [x, seat - 0.04, -d / 2 + 0.3], 0.07, iron));
        g.add(bar(k, [x, seat, -d / 2 + 0.2], [x, h - 0.15, -d / 2 + 0.2], 0.07, iron));
        g.add(bar(k, [x, seat + 0.55, d / 2 - 0.3], [x, seat + 0.55, -d / 2 + 0.2], 0.07, iron));
        g.add(bar(k, [x, seat + 0.55, d / 2 - 0.3], [x, seat - 0.04, d / 2 - 0.3], 0.06, iron));
      }
    },
  },
  {
    id: "patio-set", name: "Patio Set with Umbrella", cat: "Garden", w: 7.0, d: 7.0, h: 7.5, round: true,
    icon: '<path d="M3 9c3-5 15-5 18 0zM12 9v12M8 21h8"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const R = Math.min(w, d) / 2, cs = Math.min(1.5, R * 0.45), steel = k.solid("#2b2d31", 0.5, 0.6), tableR = Math.max(0.8, R - cs - 0.5);
      const cushion = k.solid("#3f6b8c", 0.9, 0), tableH = 2.5;
      g.add(k.cyl(tableR, tableR, 0.08, k.solid("#d9d4c9", 0.5, 0.2), 0, tableH - 0.04, 0, 28));
      g.add(k.cyl(0.07, 0.07, tableH - 0.08, steel, 0, (tableH - 0.08) / 2, 0, 8));
      g.add(k.cyl(tableR * 0.5, tableR * 0.5, 0.06, steel, 0, 0.03, 0, 18));
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2, c = chair(k, cs, 1.5, steel, cushion, Math.min(1.3, h * 0.17));
        c.position.set(Math.sin(a) * (R - cs / 2), 0, Math.cos(a) * (R - cs / 2));
        c.rotation.y = a + Math.PI;
        g.add(c);
      }
      // The umbrella: a pole through the table and a canopy of eight wedges.
      g.add(k.cyl(0.04, 0.04, h - 0.05, k.solid("#c8ccd2", 0.3, 0.8), 0, h / 2, 0, 8));
      const canopy = Math.min(h * 0.16, 1.2);
      for (let i = 0; i < 8; i++) {
        const wedge = new k.THREE.Mesh(new k.THREE.CylinderGeometry(0.03, R * 0.98, canopy, 1, 1, true, (i * Math.PI) / 4, Math.PI / 4), twoSided(k, i % 2 ? "#f1efe8" : "#c0392b", 0.8, 0));
        wedge.position.set(0, h - canopy / 2 - 0.02, 0);
        g.add(wedge);
      }
    },
  },
  {
    id: "garden-swing", name: "Garden Swing", cat: "Garden", w: 5.5, d: 3.0, h: 6.5,
    icon: '<path d="M3 21L12 3l9 18M5 8h14M8 12v6h8v-6"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const steel = k.solid("#2f6b3a", 0.5, 0.5), wood = k.getMat("oak"), top = h - 0.12;
      for (const s of [-1, 1]) for (const sz of [-1, 1])
        g.add(bar(k, [s * (w / 2 - 0.15), 0.04, sz * (d / 2 - 0.1)], [s * (w / 2 - 0.15), top, 0], 0.12, steel));
      g.add(k.box(w - 0.1, 0.14, 0.14, steel, 0, top, 0));
      g.add(k.soft(w, 0.08, d * 0.95, 0.04, k.solid("#c0392b", 0.9, 0), 0, h - 0.04, 0));
      const sw = w * 0.62, sd = Math.min(1.6, d * 0.55), seatY = h * 0.26;
      for (const s of [-1, 1]) for (const sz of [-1, 1])
        g.add(rod(k, [s * (sw / 2 - 0.1), top, 0], [s * (sw / 2 - 0.1), seatY + 0.05, sz * (sd / 2 - 0.1)], 0.012, k.solid("#8d949b", 0.4, 0.8), 4));
      g.add(k.box(sw, 0.1, sd, wood, 0, seatY, 0));
      g.add(k.soft(sw - 0.2, 0.18, sd - 0.25, 0.06, k.solid("#e7d9bd", 0.95, 0), 0, seatY + 0.14, 0.05));
      g.add(k.box(sw, 0.8, 0.08, wood, 0, seatY + 0.5, -sd / 2 + 0.06));
      for (const s of [-1, 1]) g.add(k.box(0.08, 0.1, sd, wood, s * (sw / 2 - 0.04), seatY + 0.5, 0));
    },
  },
  {
    id: "fence-panel", name: "Fence Panel", cat: "Garden", w: 6.0, d: 0.25, h: 4.0,
    icon: '<path d="M3 20V8l1.5-2L6 8v12M9 20V8l1.5-2L12 8v12M15 20V8l1.5-2L18 8v12M2 11h20M2 16h20"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const wood = k.solid("#e7d9bd", 0.9, 0), post = k.getMat("oak");
      for (const s of [-1, 1]) g.add(k.box(0.3, h, d, post, s * (w / 2 - 0.15), h / 2, 0));
      for (const y of [h * 0.28, h * 0.72]) g.add(k.box(w - 0.3, 0.16, 0.05, post, 0, y, -d / 2 + 0.03));
      const n = Math.max(4, Math.round((w - 0.4) / 0.42));
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + 0.3 + ((w - 0.6) * (i + 0.5)) / n, ph = h * (0.92 - 0.04 * (i % 2));
        g.add(k.box(((w - 0.6) / n) * 0.82, ph, 0.05, wood, x, ph / 2 + 0.05, d / 2 - 0.04));
      }
    },
  },
  {
    id: "bbq-grill", name: "Charcoal Grill", cat: "Garden", w: 2.4, d: 2.4, h: 3.6, round: true,
    icon: '<path d="M4 10h16c0 5-3 8-8 8s-8-3-8-8zM12 18v3M8 21l1-3M16 21l-1-3M7 8c0-2 1-2 1-4M12 8c0-2 1-2 1-4M17 8c0-2 1-2 1-4"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2 - 0.05, rim = h * 0.68, steel = k.solid("#2b2d31", 0.5, 0.6);
      g.add(lathe(k, k.solid("#1d1f24", 0.5, 0.5), [[0.02, rim - h * 0.2], [r * 0.5, rim - h * 0.17], [r * 0.85, rim - h * 0.08], [r, rim], [r * 0.94, rim], [r * 0.8, rim - h * 0.08], [r * 0.45, rim - h * 0.15], [0.02, rim - h * 0.17]], 0, 0, 0, 24));
      g.add(ball(k, r * 0.85, k.glow("#ff7a2b", 0.8), 0, rim - h * 0.1, 0, 1, 0.12, 1));
      for (let i = -3; i <= 3; i++) g.add(k.box(0.03, 0.03, r * 1.55 * Math.cos((i * 0.28)), k.solid("#8d949b", 0.4, 0.8), (i * r * 0.85) / 3, rim + 0.04, 0, false));
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3 + 0.5;
        g.add(rod(k, [Math.cos(a) * r * 0.5, rim - h * 0.17, Math.sin(a) * r * 0.5], [Math.cos(a) * r * 0.7, 0.03, Math.sin(a) * r * 0.7], 0.04, steel, 6));
      }
      g.add(k.cyl(r * 0.55, r * 0.55, 0.05, steel, 0, h * 0.2, 0, 16));
      g.add(rod(k, [r * 0.97, rim - 0.1, 0], [r * 0.97, rim + 0.0, 0.0], 0.05, steel, 4));
    },
  },
  {
    id: "street-lamp", name: "Street Lamp", cat: "Garden", w: 1.2, d: 1.2, h: 12.0, round: true, free: true, core: 0.5,
    icon: '<path d="M9 3h6l1 5H8zM12 8v12M9 21h6M10 3l2-2 2 2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2, iron = k.solid("#1d1f24", 0.5, 0.6), head = Math.min(1.7, h * 0.2);
      g.add(lathe(k, iron, [[0.02, 0], [r * 0.85, 0], [r * 0.8, 0.3], [r * 0.3, 0.8], [r * 0.2, 1.1], [0.02, 1.1]], 0, 0, 0, 14));
      g.add(k.cyl(r * 0.14, r * 0.22, h - head - 0.5, iron, 0, 1.0 + (h - head - 1.0) / 2 - 0.0, 0, 10));
      const y = h - head;
      g.add(k.cyl(r * 0.5, r * 0.28, 0.2, iron, 0, y + 0.1, 0, 4));
      g.add(turn(k.cyl(r * 0.78, r * 0.55, head * 0.62, k.sheer("#fff4d8", 0.55), 0, y + 0.2 + head * 0.31, 0, 4), 0, Math.PI / 4, 0));
      g.add(ball(k, 0.2, k.glow("#fff4d8", 1.6), 0, y + 0.2 + head * 0.3, 0));
      g.add(k.cyl(0.02, r * 0.92, head * 0.2, iron, 0, h - head * 0.2 / 2 - 0.0, 0, 4));
    },
  },
  {
    id: "hand-pump", name: "Hand Tube-well", cat: "Garden", w: 1.4, d: 1.8, h: 3.4,
    icon: '<path d="M12 3v10M7 3h9M5 13h14v3H5zM9 16v3M15 16v3M17 5l3 4"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const concrete = k.solid("#a9a79f", 0.95, 0), body = k.solid("#2f6b8c", 0.5, 0.4), iron = k.solid("#2b2d31", 0.5, 0.6);
      g.add(k.box(w, 0.35, d, concrete, 0, 0.175, 0));
      g.add(k.box(w - 0.3, 0.06, d * 0.3, k.solid("#6b6a64", 1, 0), 0, 0.36, d * 0.3, false));
      g.add(k.cyl(0.22, 0.28, 1.1, body, 0, 0.35 + 0.55, -d * 0.2, 14));
      g.add(k.cyl(0.14, 0.18, 0.75, body, 0, 1.45 + 0.37, -d * 0.2, 14));
      g.add(k.box(0.34, 0.5, 0.34, body, 0, 2.55, -d * 0.2));
      g.add(turn(k.cyl(0.07, 0.09, 0.7, iron, 0, 1.2, -d * 0.2 + 0.4, 8), HALF_PI));
      // The handle lifts to the right, a counterweight on its end.
      g.add(rod(k, [0, 2.7, -d * 0.2], [Math.min(0.6, w / 2 - 0.1), h - 0.45, -d * 0.2 + 0.0], 0.05, iron, 6));
      g.add(rod(k, [0, 2.7, -d * 0.2], [-0.35, 2.7 - 0.1, -d * 0.2], 0.05, iron, 6));
      g.add(ball(k, 0.14, iron, Math.min(0.6, w / 2 - 0.14), h - 0.4, -d * 0.2));
      g.add(ball(k, 0.1, iron, 0, 2.7, -d * 0.2));
    },
  },
  // ── Vehicles ─────────────────────────────────────────────────────
  {
    id: "car", name: "Car", cat: "Vehicles", w: 5.8, d: 14.5, h: 4.8, free: true,
    icon: '<path d="M3 15l2-5c.5-1.2 1.5-2 3-2h8c1.5 0 2.5.8 3 2l2 5v3H3z"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/><path d="M5.5 11h13"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const paint = k.solid("#b8322a", 0.3, 0.55), glass = k.solid("#1b2a3d", 0.08, 0.7), black = k.solid(BLACK, 0.8, 0.1);
      const wr = Math.min(1.15, h * 0.23), ww = Math.min(0.8, w * 0.14), sill = wr * 0.9, bodyH = h * 0.38;
      g.add(k.soft(w - 0.2, bodyH, d, 0.5, paint, 0, sill + bodyH / 2, 0));
      const cabBottom = sill + bodyH - 0.1, cabTop = h - 0.14, cabLen = d * 0.5, cabZ = -d * 0.05;
      g.add(k.soft(w * 0.82, cabTop - cabBottom, cabLen, 0.4, glass, 0, (cabTop + cabBottom) / 2, cabZ));
      g.add(k.soft(w * 0.78, 0.16, cabLen - 0.2, 0.08, paint, 0, h - 0.08, cabZ));
      for (const sx of [-1, 1]) for (const sz of [-1, 0, 1])
        g.add(k.box(0.1, cabTop - cabBottom + 0.1, 0.12, paint, sx * (w * 0.41 - 0.05), (cabTop + cabBottom) / 2 + 0.03, cabZ + sz * (cabLen / 2 - 0.15)));
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) tyre(k, g, sx * (w / 2 - ww / 2), wr, sz * d * 0.3, wr, ww);
        g.add(k.box(0.06, 0.05, 0.4, paint, sx * (w * 0.42), cabBottom - 0.1, cabZ + cabLen * 0.38 + 0.2));       // a mirror
        g.add(k.box(0.5, 0.26, 0.08, k.glow("#fff4d8", 1.0), sx * (w / 2 - 0.85), sill + bodyH * 0.72, d / 2 - 0.02, false));
        g.add(k.box(0.5, 0.2, 0.08, k.glow("#ff3b30", 0.9), sx * (w / 2 - 0.85), sill + bodyH * 0.72, -d / 2 + 0.02, false));
      }
      g.add(k.box(w - 0.6, 0.3, 0.1, black, 0, sill + bodyH * 0.4, d / 2 - 0.04, false));
      g.add(k.box(w - 0.4, 0.22, 0.12, black, 0, sill + 0.1, d / 2 - 0.06));
      g.add(k.box(w - 0.4, 0.22, 0.12, black, 0, sill + 0.1, -d / 2 + 0.06));
      g.add(k.box(1.1, 0.35, 0.03, k.solid("#f6f4ee", 0.5, 0), 0, sill + 0.5, -d / 2 + 0.0, false));
    },
  },
  {
    id: "motorbike", name: "Motorbike", cat: "Vehicles", w: 2.2, d: 6.0, h: 3.8, free: true,
    icon: '<circle cx="5.5" cy="16" r="3.5"/><circle cx="18.5" cy="16" r="3.5"/><path d="M5.5 16l4-6h4l5 6M13.5 10l2-3h3M9 10l-1-2h-3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const R = Math.min(1.0, h * 0.27), tube = R * 0.2, fz = d / 2 - R - 0.1, rz = -d / 2 + R + 0.1;
      const paint = k.solid("#1f4f8f", 0.3, 0.5), steel = k.solid("#8d949b", 0.35, 0.8), black = k.solid(BLACK, 0.7, 0.2), hy = h * 0.8;
      spokeWheel(k, g, 0, R, fz, R, tube, 10);
      spokeWheel(k, g, 0, R, rz, R, tube, 10);
      const head = [0, hy, fz - R * 0.3];
      for (const s of [-1, 1]) {
        g.add(rod(k, [s * 0.2, hy - 0.1, head[2]], [s * 0.2, R, fz], 0.05, steel, 6));
        g.add(rod(k, [s * 0.22, R * 1.2, 0.2], [s * 0.22, R, rz], 0.045, black, 6));
      }
      g.add(rod(k, head, [0, R * 1.5, 0.1], 0.08, paint, 8));
      g.add(rod(k, [0, R * 1.5, 0.1], [0, h * 0.58, rz + 0.6], 0.08, paint, 8));
      g.add(k.soft(0.9, 0.9, 1.0, 0.18, black, 0, R * 1.15, 0.2));
      g.add(ball(k, 0.5, paint, 0, h * 0.7, d * 0.08, 0.6, 0.5, 1.15));
      g.add(k.soft(0.6, 0.22, 1.9, 0.1, black, 0, h * 0.6, -d * 0.2));
      g.add(rod(k, [-Math.min(0.62, w / 2 - 0.05), hy + 0.12, head[2] - 0.05], [Math.min(0.62, w / 2 - 0.05), hy + 0.12, head[2] - 0.05], 0.04, black, 6));
      g.add(ball(k, 0.22, k.glow("#fff4d8", 1.2), 0, hy - 0.05, head[2] + 0.28));
      g.add(rod(k, [0.32, R * 0.75, 0.5], [0.32, R * 0.85, rz - 0.1], 0.1, steel, 8));
      g.add(k.box(0.3, 0.12, 0.12, k.glow("#ff3b30", 0.9), 0, h * 0.6, rz - R * 0.5 - 0.0, false));
    },
  },
  {
    id: "bicycle", name: "Bicycle", cat: "Vehicles", w: 1.6, d: 5.6, h: 3.4, free: true,
    icon: '<circle cx="6" cy="16" r="4"/><circle cx="18" cy="16" r="4"/><path d="M6 16l4-8h6l2 8M10 8l3 8h-7M15 5h3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const R = Math.min(1.35, h * 0.4), tube = 0.06, fz = d / 2 - R, rz = -d / 2 + R, frame = k.solid("#3f7bbf", 0.35, 0.6), black = k.solid(BLACK, 0.7, 0.2);
      spokeWheel(k, g, 0, R, fz, R, tube, 12);
      spokeWheel(k, g, 0, R, rz, R, tube, 12);
      const seatTop = Math.min(h - 0.2, R * 2.0), headTop = Math.min(h - 0.25, R * 2.05);
      const BB = [0, R * 0.55, (fz + rz) / 2 - 0.1], ST = [0, seatTop, rz + R * 0.55], HT = [0, headTop, fz - R * 0.25];
      const bars = [[BB, ST], [ST, HT], [BB, HT], [BB, [0, R, rz]], [ST, [0, R, rz]], [HT, [0, R, fz]]];
      for (const [a, b] of bars) g.add(rod(k, a, b, 0.04, frame, 6));
      g.add(rod(k, HT, [0, Math.min(h - 0.1, headTop + 0.35), HT[2] - 0.05], 0.03, black, 6));
      const bw = Math.min(0.5, w / 2 - 0.05);
      g.add(rod(k, [-bw, Math.min(h - 0.1, headTop + 0.35), HT[2] - 0.05], [bw, Math.min(h - 0.1, headTop + 0.35), HT[2] - 0.05], 0.03, black, 6));
      g.add(k.soft(0.28, 0.1, 0.6, 0.04, black, 0, seatTop + 0.08, ST[2] - 0.05));
      g.add(k.cyl(0.08, 0.08, 0.2, k.solid("#8d949b", 0.4, 0.8), 0, BB[1], BB[2], 8));
      for (const s of [-1, 1]) g.add(k.box(0.06, 0.04, 0.3, black, s * Math.min(0.3, w / 2 - 0.05), BB[1] - s * 0.1, BB[2] + s * 0.25));
    },
  },
  {
    id: "rickshaw", name: "Cycle Rickshaw", cat: "Vehicles", w: 3.8, d: 8.0, h: 6.6, free: true,
    icon: '<circle cx="5" cy="17" r="3.5"/><circle cx="17" cy="17" r="3.5"/><path d="M5 17l3-7h4l3 7M12 10c0-4 3-6 8-6v13M3 10h3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const R = Math.min(1.3, h * 0.2), tube = 0.07, fz = d / 2 - R, rz = -d / 2 + R + 0.2;
      const frame = k.solid("#2b2d31", 0.5, 0.6), hood = twoSided(k, "#c0392b", 0.8, 0), seat = k.solid("#3f6b8c", 0.9, 0);
      // One wheel in front, two behind, each pair held by an axle.
      spokeWheel(k, g, 0, R, fz, R, tube, 12);
      for (const s of [-1, 1]) spokeWheel(k, g, s * (w / 2 - 0.25), R, rz, R, tube, 12);
      g.add(turn(k.cyl(0.04, 0.04, w - 0.5, frame, 0, R, rz, 8), 0, 0, HALF_PI));
      // The rider's end is a cycle: saddle, pedals, handlebars and a fork.
      const saddleY = R * 1.95, headY = Math.min(h - 1.9, R * 2.0), saddleZ = fz - R * 1.05;
      const HT = [0, headY, fz - R * 0.2], BB = [0, R * 0.55, saddleZ + 0.2], ST = [0, saddleY, saddleZ - 0.1];
      for (const [a, b] of [[BB, ST], [ST, HT], [BB, HT], [HT, [0, R, fz]]]) g.add(rod(k, a, b, 0.045, frame, 6));
      g.add(rod(k, ST, [0, R * 1.2, rz + 0.8], 0.045, frame, 6));
      g.add(rod(k, HT, [0, headY + 0.4, HT[2] - 0.05], 0.035, frame, 6));
      g.add(rod(k, [-0.55, headY + 0.4, HT[2] - 0.05], [0.55, headY + 0.4, HT[2] - 0.05], 0.035, frame, 6));
      g.add(k.soft(0.3, 0.1, 0.6, 0.04, k.solid(BLACK, 0.7, 0), 0, saddleY + 0.08, ST[2] - 0.1));
      // The passenger's bench between the rear wheels, and the folding hood over it.
      const bw = w - 0.9, sz0 = rz + 1.2, sl = 2.5, benchY = R * 1.25;
      g.add(k.box(bw + 0.2, 0.12, sl, frame, 0, benchY - 0.12, sz0 + sl / 2 - 0.3));
      g.add(k.soft(bw, 0.35, sl - 0.1, 0.12, seat, 0, benchY + 0.1, sz0 + sl / 2 - 0.3));
      g.add(k.soft(bw, 1.1, 0.3, 0.12, seat, 0, benchY + 0.75, sz0 - 0.25));
      const hoodR = bw / 2 + 0.25, hoodLen = sl + 0.5, hoodY = benchY + 1.7;
      // Half a pipe lying along z: the arc runs from 90 to 270 degrees so that it
      // is the top half once the pipe is turned onto its side. Its local z
      // becomes up, so scaling z lowers the arch if the model is short.
      const arch = new k.THREE.Mesh(new k.THREE.CylinderGeometry(hoodR, hoodR, hoodLen, 20, 1, true, HALF_PI, Math.PI), hood);
      arch.rotation.x = HALF_PI;
      arch.scale.set(1, 1, Math.max(0.2, Math.min(1, (h - hoodY) / hoodR)));
      arch.position.set(0, hoodY, sz0 + sl / 2 - 0.3);
      g.add(arch);
      for (const s of [-1, 1]) g.add(rod(k, [s * (hoodR - 0.02), hoodY, sz0 + sl - 0.55], [s * (hoodR - 0.02), benchY + 0.3, sz0 + sl - 0.55], 0.03, frame, 5));
    },
  },
];
