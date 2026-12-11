/**
 * Bathroom and toilet: fixtures in a few more forms (a squat pan, a wall-hung
 * toilet, a pedestal basin, a freestanding tub, a corner shower) and the
 * accessories that go with them. See bedroom.js for how a model is written.
 */
import { HALF_PI, ball, fronts, lathe, oval, ring, rod, turn } from "./helpers";

const WHITE = "#f3f3f1";
const CHROME = "#c8ccd2";

export const BATH = [
  {
    id: "vanity-unit", name: "Vanity Unit", cat: "Bath", w: 2.6, d: 1.7, h: 3.2,
    icon: '<rect x="3" y="11" width="18" height="9" rx="1"/><ellipse cx="12" cy="9" rx="4.5" ry="2"/><path d="M12 3v4M12 3h2M12 15v5"/>',
    plan: (c, x, y, w, h, k) => { k.rr(x, y, w, h, 2); k.line(); c.beginPath(); c.ellipse(0, h * 0.04, w * 0.3, h * 0.3, 0, 0, 7); c.stroke(); },
    build(g, el, k) {
      const { w, d } = el;
      const top = Math.max(2, el.h - 0.65);
      const white = k.solid(WHITE, 0.2, 0), chrome = k.solid(CHROME, 0.25, 0.9);
      g.add(k.box(w, top - 0.14, d, k.wood, 0, (top - 0.14) / 2, 0));
      g.add(k.box(w, 0.14, d, k.getMat("marble"), 0, top - 0.07, 0));
      fronts(k, g, { w: w - 0.1, y0: 0.1, y1: top - 0.2, z: d / 2, n: Math.max(1, Math.round(w / 1.3)) });
      const r = Math.min(w * 0.22, d * 0.3);
      g.add(lathe(k, white, [[0.02, 0], [r * 0.55, 0], [r, 0.3], [r, 0.38], [r * 0.9, 0.38], [r * 0.85, 0.3], [r * 0.5, 0.05], [0.02, 0.05]], 0, top, d * 0.04));
      g.add(k.cyl(0.035, 0.035, 0.5, chrome, 0, top + 0.25, -d * 0.3, 10));
      g.add(turn(k.cyl(0.03, 0.03, 0.3, chrome, 0, top + 0.5, -d * 0.3 + 0.12, 8), HALF_PI));
    },
  },
  {
    id: "basin-pedestal", name: "Pedestal Basin", cat: "Bath", w: 1.8, d: 1.5, h: 3.2,
    icon: '<path d="M4 6h16v3c0 3-3 5-8 5S4 12 4 9z"/><path d="M10 14v7h4v-7M12 3v3"/>',
    plan: (c, x, y, w, h, k) => { k.rr(x, y, w, h, 3); k.line(); c.beginPath(); c.ellipse(0, h * 0.06, w * 0.3, h * 0.28, 0, 0, 7); c.stroke(); },
    build(g, el, k) {
      const { w, d, h } = el;
      const white = k.solid(WHITE, 0.2, 0), chrome = k.solid(CHROME, 0.25, 0.9);
      const rim = h - 0.7;
      g.add(k.cyl(w * 0.14, w * 0.2, rim - 0.4, white, 0, (rim - 0.4) / 2, -d * 0.1, 16));
      g.add(k.soft(w * 0.5, 0.08, d * 0.5, 0.03, white, 0, 0.04, -d * 0.1));
      g.add(k.soft(w, 0.38, d, 0.16, white, 0, rim - 0.05, 0));
      g.add(k.soft(w * 0.78, 0.1, d * 0.64, 0.05, k.solid("#e4ecef", 0.15, 0), 0, rim + 0.15, d * 0.05));
      g.add(k.cyl(0.035, 0.035, 0.45, chrome, 0, rim + 0.4, -d * 0.32, 10));
      g.add(turn(k.cyl(0.03, 0.03, 0.3, chrome, 0, rim + 0.62, -d * 0.32 + 0.12, 8), HALF_PI));
    },
  },
  {
    id: "toilet-squat", name: "Squat Toilet", cat: "Bath", w: 1.7, d: 2.6, h: 0.45,
    icon: '<rect x="4" y="3" width="16" height="18" rx="2"/><ellipse cx="12" cy="14" rx="3" ry="4"/><rect x="5.5" y="7" width="4" height="3" rx="1"/><rect x="14.5" y="7" width="4" height="3" rx="1"/>',
    plan: (c, x, y, w, h, k) => {
      k.rr(x, y, w, h, 3); k.line();
      c.beginPath(); c.ellipse(0, h * 0.18, w * 0.16, h * 0.24, 0, 0, 7); c.stroke();
      k.rr(x + w * 0.12, y + h * 0.5, w * 0.24, h * 0.18, 2); c.stroke();
      k.rr(x + w * 0.64, y + h * 0.5, w * 0.24, h * 0.18, 2); c.stroke();
    },
    build(g, el, k) {
      const { w, d, h } = el;
      const white = k.solid(WHITE, 0.2, 0);
      g.add(k.soft(w, h * 0.7, d, 0.06, white, 0, (h * 0.7) / 2, 0));
      g.add(k.cyl(Math.min(w, d) * 0.19, Math.min(w, d) * 0.14, 0.04, k.solid("#26292e", 0.4, 0.2), 0, h * 0.7 + 0.01, d * 0.18, 18));
      for (const s of [-1, 1]) g.add(k.soft(w * 0.26, h * 0.3, d * 0.2, 0.04, white, s * w * 0.26, h * 0.7 + h * 0.15 - 0.01, -d * 0.12));
      g.add(k.box(w * 0.5, h * 0.3, 0.1, white, 0, h * 0.7 + h * 0.15 - 0.01, d * 0.18 - d * 0.5 + 0.1));
    },
  },
  {
    id: "toilet-wall-hung", name: "Wall-hung Toilet", cat: "Bath", w: 1.4, d: 2.0, h: 3.0,
    icon: '<rect x="8" y="2" width="8" height="8" rx="1"/><path d="M7 12h10l-1 5H8z"/><path d="M11 5h2"/>',
    plan: (c, x, y, w, h, k) => { k.rr(x + w * 0.1, y, w * 0.8, h * 0.28, 1); k.line(); c.beginPath(); c.ellipse(0, y + h * 0.62, w * 0.42, h * 0.32, 0, 0, 7); k.line(); },
    build(g, el, k) {
      const { w, d, h } = el;
      const white = k.solid(WHITE, 0.2, 0), chrome = k.solid(CHROME, 0.25, 0.9);
      g.add(k.box(w, h - 0.55, 0.14, white, 0, 0.55 + (h - 0.55) / 2, -d / 2 + 0.07));         // the wall unit that hides the cistern
      g.add(k.box(w * 0.5, 0.35, 0.03, chrome, 0, h - 0.7, -d / 2 + 0.155, false));              // the flush plate
      const bowlD = d - 0.2;
      g.add(k.soft(w * 0.8, 0.9, bowlD, 0.28, white, 0, 0.55 + 0.45, -d / 2 + 0.2 + bowlD / 2));
      const sr = Math.min(w * 0.34, bowlD * 0.36);
      g.add(k.cyl(sr, sr, 0.06, white, 0, 1.47, -d / 2 + 0.2 + bowlD * 0.55, 20));
      g.add(ring(k, sr, 0.05, white, 0, 1.5, -d / 2 + 0.2 + bowlD * 0.55));
    },
  },
  {
    id: "bathtub-freestanding", name: "Freestanding Bathtub", cat: "Bath", w: 2.6, d: 5.6, h: 2.2, round: true,
    icon: '<path d="M4 9h16c0 5-3 8-8 8s-8-3-8-8z"/><path d="M7 17l-1 3M17 17l1 3M17 5v4M17 5h-3"/>',
    plan: (c, x, y, w, h, k) => { c.beginPath(); c.ellipse(0, 0, w / 2, h / 2, 0, 0, 7); k.line(); c.beginPath(); c.ellipse(0, 0, w * 0.38, h * 0.4, 0, 0, 7); c.stroke(); },
    build(g, el, k) {
      const { w, d, h } = el;
      const white = k.solid(WHITE, 0.2, 0), chrome = k.solid(CHROME, 0.25, 0.9), body = h * 0.72;
      g.add(oval(k, w, d, (s, r) => {
        s.add(lathe(k, white, [[0.02, 0.28], [r * 0.5, 0.26], [r * 0.85, body * 0.45], [r, body * 0.9], [r, body], [r * 0.92, body], [r * 0.9, body * 0.9], [r * 0.7, body * 0.45], [r * 0.4, 0.4], [0.02, 0.4]], 0, 0, 0, 30));
        for (const a of [0.8, 2.4, 3.9, 5.5]) s.add(ball(k, 0.14, k.solid("#c9a24a", 0.3, 0.8), Math.cos(a) * r * 0.55, 0.16, Math.sin(a) * r * 0.55, 1, 1.1, 1));
      }));
      g.add(k.cyl(0.04, 0.04, h - 0.4, chrome, 0, 0.2 + (h - 0.4) / 2, -d / 2 + 0.55, 10));
      g.add(turn(k.cyl(0.035, 0.035, 0.5, chrome, 0, h - 0.25, -d / 2 + 0.55 + 0.2, 8), HALF_PI));
      g.add(ball(k, 0.07, chrome, 0, h - 0.25, -d / 2 + 0.55));
    },
  },
  {
    id: "shower-corner", name: "Corner Shower", cat: "Bath", w: 3.0, d: 3.0, h: 6.8,
    icon: '<path d="M4 4v16h16C12 20 4 14 4 4z"/><path d="M8 4v3M8 7h2"/>',
    plan: (c, x, y, w, h, k) => {
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.arc(x, y, w, 0, Math.PI / 2); c.closePath(); k.line();
      c.beginPath(); c.arc(x + w * 0.22, y + h * 0.22, Math.min(w, h) * 0.06, 0, 7); c.stroke();
    },
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(oval(k, w, d, (s, r) => {
        // The arc is centred on the back-left corner, so the whole thing sits in its footprint.
        const quad = (rad, height, mat, open) => {
          const m = new k.THREE.Mesh(new k.THREE.CylinderGeometry(rad, rad, height, 28, 1, open, 0, HALF_PI), mat);
          m.position.set(-r, height / 2, -r);
          m.castShadow = m.receiveShadow = true;
          return m;
        };
        s.add(quad(2 * r, 0.18, k.getMat("tile"), false));
        const glass = quad(2 * r - 0.03, h - 0.3, k.getMat("glass"), true);
        glass.position.y = 0.18 + (h - 0.3) / 2;
        s.add(glass);
        const frame = k.solid("#8f959c", 0.3, 0.8);
        s.add(k.cyl(0.03, 0.03, h - 0.3, frame, -r + 2 * r - 0.03, 0.18 + (h - 0.3) / 2, -r, 8));
        s.add(k.cyl(0.03, 0.03, h - 0.3, frame, -r, 0.18 + (h - 0.3) / 2, -r + 2 * r - 0.03, 8));
        s.add(k.cyl(0.04, 0.04, h - 0.9, frame, -r + 0.2, 0.18 + (h - 0.9) / 2 + 0.2, -r + 0.2, 8));
        s.add(ball(k, 0.28, frame, -r + 0.55, h - 0.8, -r + 0.55, 1, 0.3, 1));
      }));
    },
  },
  {
    id: "water-heater", name: "Geyser", cat: "Bath", w: 1.3, d: 1.3, h: 2.0, mountY: 5.5, round: true,
    icon: '<rect x="7" y="2" width="10" height="17" rx="5"/><path d="M10 19v3M14 19v3M10 8h4"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2, white = k.solid(WHITE, 0.35, 0.1), chrome = k.solid(CHROME, 0.25, 0.9);
      g.add(k.cyl(r, r, h - 0.45, white, 0, 0.2 + (h - 0.45) / 2 + 0.05, 0, 24));
      g.add(ball(k, r, white, 0, h - 0.25 - 0.0, 0, 1, 0.22, 1));
      g.add(ball(k, r, white, 0, 0.3, 0, 1, 0.2, 1));
      for (const [x, c] of [[-0.18, "#3f6b8c"], [0.18, "#b3261e"]]) {
        g.add(k.cyl(0.05, 0.05, 0.2, chrome, x, 0.1, 0, 8));
        g.add(k.cyl(0.07, 0.07, 0.04, k.solid(c, 0.5, 0.2), x, 0.2, 0, 8));
      }
      g.add(turn(k.cyl(r * 0.28, r * 0.28, 0.06, k.solid("#2b2d31", 0.4, 0.4), 0, h * 0.55, r - 0.02, 14), HALF_PI));
      g.add(ball(k, 0.05, k.glow("#6fd16f", 1.0), r * 0.4, h * 0.78, r * 0.9));
    },
  },
  {
    id: "towel-rail", name: "Towel Rail", cat: "Bath", w: 2.2, d: 0.5, h: 2.4, mountY: 2.8,
    icon: '<path d="M5 3v18M19 3v18M5 7h14M5 12h14M5 17h14"/><path d="M8 7v6h4V7"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const chrome = k.solid(CHROME, 0.25, 0.9);
      for (const s of [-1, 1]) g.add(k.cyl(0.03, 0.03, h, chrome, s * (w / 2 - 0.05), h / 2, -d / 2 + 0.15, 8));
      const bars = 5;
      for (let i = 0; i < bars; i++) g.add(turn(k.cyl(0.025, 0.025, w - 0.1, chrome, 0, 0.2 + ((h - 0.4) * i) / (bars - 1), -d / 2 + 0.15, 8), 0, 0, HALF_PI));
      const cols = ["#3f6b8c", "#f1efe8", "#b8482f"];
      [1, 3].forEach((i, n) => {
        const y = 0.2 + ((h - 0.4) * i) / (bars - 1);
        g.add(k.soft(w * 0.5, 0.75, 0.1, 0.04, k.solid(cols[n], 0.95, 0), -w * 0.1 + n * w * 0.2, y - 0.3, -d / 2 + 0.28));
        g.add(k.soft(w * 0.5, 0.1, 0.18, 0.04, k.solid(cols[n], 0.95, 0), -w * 0.1 + n * w * 0.2, y + 0.04, -d / 2 + 0.15));
      });
    },
  },

  // ── Bathroom and toilet accessories ──────────────────────────────
  {
    id: "bucket-mug", name: "Bucket and Mug", cat: "Bath accessories", w: 1.6, d: 1.0, h: 1.2, round: false,
    icon: '<path d="M4 8h10l-1 12H5z"/><path d="M3 8h12M5 8c0-3 8-3 8 0M16 14h5v6h-5z"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const R = Math.min(d / 2, w * 0.33), blue = k.solid("#3f7bbf", 0.5, 0), red = k.solid("#c0392b", 0.5, 0);
      const bx = -w / 2 + R;
      g.add(lathe(k, blue, [[0.02, 0], [R * 0.75, 0], [R, h], [R * 0.95, h], [R * 0.72, 0.04], [0.02, 0.04]], bx, 0, 0));
      g.add(ring(k, R, 0.03, blue, bx, h - 0.02, 0));
      g.add(ring(k, R * 0.95, 0.025, k.solid("#2b2d31", 0.5, 0.5), bx, h - R * 0.95 + 0.02, 0, true));
      const mr = Math.min(0.24, (w - 2 * R) / 2 - 0.05);
      g.add(lathe(k, red, [[0.02, 0], [mr * 0.8, 0], [mr, 0.5], [mr * 0.92, 0.5], [mr * 0.74, 0.03]], w / 2 - mr - 0.05, 0, 0.0));
    },
  },
  {
    id: "toilet-brush", name: "Toilet Brush", cat: "Bath accessories", w: 0.5, d: 0.5, h: 1.3, round: true,
    icon: '<path d="M9 21h6l1-8H8z"/><path d="M12 13V3M10 3h4"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2 - 0.02;
      g.add(lathe(k, k.solid(WHITE, 0.3, 0), [[0.02, 0], [r * 0.9, 0], [r, h * 0.5], [r * 0.9, h * 0.5], [r * 0.8, 0.03]], 0, 0, 0));
      g.add(k.cyl(0.02, 0.02, h - 0.2 - h * 0.35, k.solid("#c8ccd2", 0.3, 0.8), 0, (h * 0.35 + h - 0.2) / 2, 0, 6));
      g.add(k.cyl(0.1, 0.07, 0.22, k.solid("#2b2d31", 0.7, 0), 0, h - 0.11, 0, 10));
    },
  },
  {
    id: "tissue-holder", name: "Tissue Roll Holder", cat: "Bath accessories", w: 0.7, d: 0.4, h: 0.7, mountY: 2.8,
    icon: '<rect x="5" y="6" width="14" height="12" rx="3"/><circle cx="12" cy="12" r="2.5"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const chrome = k.solid(CHROME, 0.25, 0.9);
      g.add(k.box(w * 0.2, h * 0.7, 0.04, chrome, -w * 0.4, h / 2, -d / 2 + 0.02, false));
      g.add(turn(k.cyl(0.02, 0.02, w * 0.85, chrome, 0, h / 2, -d / 2 + 0.12, 8), 0, 0, HALF_PI));
      const r = Math.min(h / 2 - 0.02, d / 2 - 0.1);
      g.add(turn(k.cyl(r, r, w * 0.6, k.solid(WHITE, 0.9, 0), w * 0.08, h / 2, -d / 2 + 0.12, 18), 0, 0, HALF_PI));
      g.add(k.box(w * 0.5, h * 0.5, 0.01, k.solid(WHITE, 0.9, 0), w * 0.08, h / 2 - h * 0.25 - 0.02, -d / 2 + 0.12 + r, false));
    },
  },
  {
    id: "towel-stack", name: "Folded Towels", cat: "Bath accessories", w: 1.1, d: 0.8, h: 0.6, onTop: true,
    icon: '<rect x="4" y="16" width="16" height="4" rx="1"/><rect x="5" y="12" width="14" height="4" rx="1"/><rect x="6" y="8" width="12" height="4" rx="1"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const cols = ["#3f6b8c", "#f1efe8", "#b8482f", "#7a9a8a"];
      const n = Math.max(2, Math.round(h / 0.15));
      for (let i = 0; i < n; i++) {
        const th = h / n;
        g.add(k.soft(w * (1 - i * 0.02), th * 0.94, d * (1 - i * 0.02), 0.05, k.solid(cols[i % 4], 0.98, 0), (i % 2 ? 0.02 : -0.02), th * (i + 0.5), 0));
      }
    },
  },
  {
    id: "soap-dispenser", name: "Soap Dispenser", cat: "Bath accessories", w: 0.35, d: 0.35, h: 0.9, onTop: true, round: true,
    icon: '<rect x="8" y="9" width="8" height="12" rx="2"/><path d="M12 9V5h4M10 3h4"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2;
      g.add(k.cyl(r, r, h * 0.7, k.solid("#9fc3d6", 0.25, 0), 0, (h * 0.7) / 2, 0, 16));
      g.add(k.cyl(r * 0.4, r * 0.4, h * 0.1, k.solid(CHROME, 0.25, 0.9), 0, h * 0.75, 0, 10));
      g.add(k.cyl(0.025, 0.025, h * 0.1, k.solid(CHROME, 0.25, 0.9), 0, h * 0.85, 0, 6));
      g.add(turn(k.cyl(0.03, 0.03, r, k.solid(CHROME, 0.25, 0.9), r * 0.5, h * 0.92, 0, 6), 0, 0, HALF_PI));
    },
  },
  {
    id: "bath-mat", name: "Bath Mat", cat: "Bath accessories", w: 2.2, d: 1.5, h: 0.06, through: true,
    icon: '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M6 10h12M6 12h12M6 14h12" stroke-dasharray="2 2"/>',
    plan: (c, x, y, w, h, k) => { c.setLineDash([5, 4]); k.rr(x, y, w, h, 3); k.line(); c.setLineDash([]); },
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.soft(w, h, d, 0.025, k.solid("#7a9a8a", 0.98, 0), 0, h / 2, 0));
      for (let i = 0; i < 6; i++) g.add(k.box(w - 0.2, 0.01, 0.05, k.solid("#e8efe9", 0.98, 0), 0, h + 0.002, -d / 2 + 0.15 + (i * (d - 0.3)) / 5, false));
    },
  },
  {
    id: "bathroom-shelf", name: "Glass Shelf", cat: "Bath accessories", w: 2.0, d: 0.5, h: 0.9, mountY: 4.2,
    icon: '<path d="M3 14h18"/><path d="M5 14v4M19 14v4"/><path d="M7 14V9h3v5M13 14v-7h3v7"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.box(w, 0.05, d, k.getMat("glass"), 0, 0.03, 0));
      for (const s of [-1, 1]) g.add(k.box(0.05, 0.12, d * 0.8, k.solid(CHROME, 0.25, 0.9), s * (w / 2 - 0.05), 0.06, 0, false));
      const bottles = [["#9fc3d6", 0.7], ["#f1efe8", 0.55], ["#c9a24a", 0.85], ["#7a9a8a", 0.6]];
      bottles.forEach(([c, f], i) => {
        const bh = Math.min(h - 0.1, f), r = Math.min(0.12, d * 0.25);
        g.add(k.cyl(r, r, bh, k.solid(c, 0.35, 0), -w * 0.3 + i * w * 0.2, 0.06 + bh / 2, 0, 12));
      });
    },
  },
  {
    id: "mirror-cabinet", name: "Mirror Cabinet", cat: "Bath accessories", w: 2.0, d: 0.5, h: 2.4, mountY: 4.0,
    icon: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M12 3v18M8 8l3-3M8 13l5-5"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const mirror = k.solid("#c9d3d8", 0.05, 1);
      g.add(k.box(w, h, d - 0.04, k.solid(WHITE, 0.4, 0.1), 0, h / 2, -0.02));
      for (const s of [-1, 1]) {
        g.add(k.box(w / 2 - 0.05, h - 0.12, 0.03, mirror, s * (w / 4), h / 2, d / 2 - 0.015, false));
        g.add(k.box(0.03, 0.5, 0.04, k.solid(CHROME, 0.25, 0.9), s * 0.1, h / 2, d / 2 - 0.0, false));
      }
      g.add(k.box(w * 0.7, 0.08, 0.1, k.glow("#fff4d8", 0.7), 0, h + 0.0 - 0.04, d / 2 - 0.05, false));
    },
  },
  {
    id: "bathroom-scale", name: "Bathroom Scale", cat: "Bath accessories", w: 1.0, d: 1.0, h: 0.15,
    icon: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 8h6v3H9zM8 15h3M13 15h3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.soft(w, h, d, 0.08, k.solid("#2b2d31", 0.3, 0.3), 0, h / 2, 0));
      g.add(k.box(w - 0.1, 0.01, d - 0.1, k.getMat("glass"), 0, h + 0.0, 0, false));
      g.add(k.box(w * 0.4, 0.015, d * 0.18, k.glow("#7fd6ff", 0.8), 0, h + 0.005 - 0.0, -d * 0.3, false));
      for (const s of [-1, 1]) g.add(k.box(w * 0.3, 0.012, d * 0.28, k.solid("#9aa0a6", 0.5, 0.5), s * w * 0.2, h + 0.005, d * 0.2, false));
    },
  },
  {
    id: "bidet-spray", name: "Hand Bidet Spray", cat: "Bath accessories", w: 0.4, d: 0.35, h: 1.0, mountY: 2.4,
    icon: '<rect x="9" y="3" width="6" height="5" rx="1"/><path d="M12 8v6M10 14h4l-1 4h-2z"/><path d="M5 20c3-3 6 0 9-2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const chrome = k.solid(CHROME, 0.25, 0.9), black = k.solid("#2b2d31", 0.5, 0.3);
      g.add(k.box(w * 0.7, 0.2, 0.06, chrome, 0, h - 0.1, -d / 2 + 0.03, false));
      g.add(k.cyl(0.035, 0.035, h * 0.5, chrome, 0, h * 0.55, -d / 2 + 0.1, 8));
      g.add(k.cyl(0.06, 0.05, h * 0.4, black, 0, h * 0.34, -d / 2 + 0.2, 10));
      g.add(k.cyl(0.05, 0.07, 0.1, chrome, 0, h * 0.1, -d / 2 + 0.2, 10));
      g.add(rod(k, [0, h * 0.5, -d / 2 + 0.14], [-w * 0.35, h * 0.3, d * 0.0], 0.015, chrome, 5));
    },
  },
  {
    id: "bathroom-bin", name: "Bathroom Bin", cat: "Bath accessories", w: 1.0, d: 1.0, h: 1.4, round: true,
    icon: '<path d="M7 8h10l-1 12H8z"/><path d="M6 8h12M10 5h4"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(oval(k, w, d, (s, r) => {
        s.add(k.cyl(r * 0.95, r * 0.82, h - 0.15, k.solid(WHITE, 0.4, 0.1), 0, (h - 0.15) / 2, 0, 20));
        s.add(k.cyl(r, r, 0.12, k.solid("#c8ccd2", 0.3, 0.8), 0, h - 0.09, 0, 20));
        s.add(ball(k, 0.07, k.solid("#c8ccd2", 0.3, 0.8), 0, h - 0.02, 0));
      }));
    },
  },
  {
    id: "toothbrush-holder", name: "Toothbrush Holder", cat: "Bath accessories", w: 0.4, d: 0.3, h: 0.7, onTop: true, round: true,
    icon: '<path d="M8 11h8l-1 9H9z"/><path d="M10 11V3M13 11V4M15 11V5"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2 - 0.01;
      g.add(lathe(k, k.solid("#f1efe8", 0.3, 0), [[0.02, 0], [r * 0.85, 0], [r, h * 0.42], [r * 0.9, h * 0.42], [r * 0.75, 0.02]], 0, 0, 0));
      ["#3f6b8c", "#c0392b", "#4f7a3f"].forEach((c, i) => {
        const tip = [(i - 1) * r * 0.5, h - 0.05, (i % 2 ? -1 : 1) * r * 0.2];
        g.add(rod(k, [(i - 1) * r * 0.2, 0.1, 0], tip, 0.018, k.solid(c, 0.5, 0), 5));
        g.add(k.box(0.05, 0.1, 0.04, k.solid("#f1efe8", 0.9, 0), tip[0], tip[1], tip[2], false));
      });
    },
  },
];

