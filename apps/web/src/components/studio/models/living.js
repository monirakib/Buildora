/**
 * Living room: seating, tables and storage, with the dining additions, and the
 * small things that go on a sofa, a shelf or a coffee table. See bedroom.js
 * for how a model is written.
 */
import { HALF_PI, ball, bar, chair, drawers, fronts, legs4, lathe, oval, rand, ring, rod, turn, twoSided } from "./helpers";

/** A sofa with `seats` cushions. Leather ones get rolled arms and a buttoned back. */
function sofa(g, el, k, { seats, leather }) {
  const { w, d, h } = el;
  const body = leather ? k.solid("#5a3a2a", 0.45, 0.1) : k.getMat("fabricD");
  const cushion = leather ? k.solid("#6b4631", 0.4, 0.1) : k.getMat("fabric");
  const arm = leather ? 0.7 : 0.55, seatH = 1.35;
  g.add(k.soft(w, seatH - 0.35, d, 0.12, body, 0, (seatH - 0.35) / 2 + 0.12, 0));
  g.add(k.soft(w, h - 0.45, 0.6, 0.16, body, 0, 0.45 + (h - 0.45) / 2, -d / 2 + 0.3));
  for (const s of [-1, 1]) {
    if (leather) {
      const top = h - arm * 0.5;
      g.add(k.soft(arm, top - 0.3, d - 0.1, 0.12, body, s * (w / 2 - arm / 2), 0.3 + (top - 0.3) / 2 - 0.05, 0.05));
      g.add(turn(k.cyl(arm * 0.5, arm * 0.5, d - 0.1, body, s * (w / 2 - arm / 2), top, 0.05, 16), HALF_PI));
    } else {
      g.add(k.soft(arm, h - seatH + 0.55, d - 0.1, 0.14, body, s * (w / 2 - arm / 2), seatH * 0.72 + 0.1, 0.05));
    }
  }
  for (let i = 0; i < seats; i++) {
    const sw = (w - arm * 2 - 0.2) / seats;
    g.add(k.soft(sw - 0.1, 0.34, d - 0.85, 0.1, cushion, -w / 2 + arm + 0.1 + sw * (i + 0.5), seatH + 0.05, 0.18));
  }
  if (leather) {
    // The buttoned back: two rows of buttons on the face of the back cushion.
    const dark = k.solid("#2e1d14", 0.5, 0.2), cols = seats * 3;
    for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
      const x = -w / 2 + arm + 0.25 + ((w - arm * 2 - 0.5) * (c + (r % 2 ? 0.5 : 0))) / cols;
      g.add(ball(k, 0.035, dark, x, seatH + 0.65 + r * 0.45, -d / 2 + 0.6));
    }
  }
  legs4(k, g, k.wood, w, d, 0.4, 0.06, 0.3);
}

export const LIVING = [
  {
    id: "loveseat", name: "Loveseat", cat: "Living", w: 5.0, d: 3.0, h: 2.6,
    icon: '<path d="M5 12V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4"/><path d="M3 12h18v6H3z"/><path d="M12 12v6M6 18v2M18 18v2"/>',
    build: (g, el, k) => sofa(g, el, k, { seats: 2, leather: false }),
  },
  {
    id: "sofa-chesterfield", name: "Chesterfield Sofa", cat: "Living", w: 7.0, d: 3.2, h: 2.7,
    icon: '<path d="M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4"/><path d="M2 11h20v6H2z"/><circle cx="9" cy="8" r=".6"/><circle cx="12" cy="8" r=".6"/><circle cx="15" cy="8" r=".6"/><path d="M5 17v2M19 17v2"/>',
    build: (g, el, k) => sofa(g, el, k, { seats: 3, leather: true }),
  },
  {
    id: "recliner", name: "Recliner", cat: "Living", w: 3.0, d: 3.2, h: 3.4, auto: true,
    icon: '<path d="M7 11V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v5"/><path d="M5 11h10v5H5zM15 14h5v3h-5"/><path d="M7 16v3M13 16v3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const body = k.getMat("fabricD"), cushion = k.getMat("fabric"), arm = 0.75;
      g.add(k.soft(w, 0.9, d - 1.1, 0.12, body, 0, 0.75, -d / 2 + (d - 1.1) / 2));
      g.add(k.soft(w - arm * 2, 0.45, d - 1.5, 0.14, cushion, 0, 1.35, -0.45));
      const back = k.soft(w - arm * 2 + 0.1, h - 1.2, 0.7, 0.22, cushion, 0, 1.15 + (h - 1.2) / 2, -d / 2 + 0.6);
      back.rotation.x = -0.14;
      g.add(back);
      for (const s of [-1, 1]) g.add(k.soft(arm, 2.1, d - 1.1, 0.2, body, s * (w / 2 - arm / 2), 1.45, -d / 2 + (d - 1.1) / 2));
      const foot = k.soft(w - arm * 2 - 0.1, 0.4, 1.1, 0.12, cushion, 0, 1.2, d / 2 - 0.62);
      foot.rotation.x = -0.1;                                // the footrest, raised at the front
      g.add(foot);
      g.add(k.cyl(0.5, 0.55, 0.12, k.solid("#2b2d31", 0.4, 0.6), 0, 0.06, -0.3, 18));
    },
  },
  {
    id: "divan", name: "Divan", cat: "Living", w: 6.5, d: 3.2, h: 2.6,
    icon: '<path d="M3 11h18v5H3z"/><path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3"/><ellipse cx="5" cy="12" rx="1.5" ry="1"/><path d="M5 16v2M19 16v2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const cloth = k.getMat("fabric"), clothD = k.getMat("fabricD");
      g.add(k.box(w - 0.1, 0.7, d - 0.1, k.wood, 0, 0.45, 0));
      g.add(k.soft(w - 0.1, 0.6, d - 0.1, 0.15, cloth, 0, 1.1, 0));
      const n = Math.max(2, Math.round(w / 2.2)), bh = h - 1.5;
      for (let i = 0; i < n; i++) {
        const c = k.soft(w / n - 0.12, bh, 0.55, 0.18, i % 2 ? clothD : cloth, -w / 2 + (w / n) * (i + 0.5), 1.3 + bh / 2, -d / 2 + 0.45);
        c.rotation.x = -0.18;
        g.add(c);
      }
      for (const s of [-1, 1]) g.add(turn(k.cyl(0.3, 0.3, d * 0.55, clothD, s * (w / 2 - 0.5), 1.7, d * 0.08, 14), HALF_PI));
      legs4(k, g, k.wood, w, d, 0.2, 0.08, 0.25);
    },
  },
  {
    id: "ottoman", name: "Ottoman", cat: "Living", w: 1.8, d: 1.8, h: 1.4, round: true, free: true, onTop: false,
    icon: '<ellipse cx="12" cy="9" rx="7" ry="3"/><path d="M5 9v6c0 1.7 3.1 3 7 3s7-1.3 7-3V9"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(oval(k, w, d, (s, r) => {
        s.add(k.cyl(r * 0.95, r * 0.95, h - 0.3, k.getMat("fabric"), 0, 0.2 + (h - 0.3) / 2, 0, 24));
        s.add(k.cyl(r * 0.8, r * 0.95, 0.2, k.getMat("fabric"), 0, h - 0.1, 0, 24));
        s.add(k.cyl(r * 0.9, r * 0.9, 0.08, k.getMat("fabricD"), 0, 0.2, 0, 24));
        for (const a of [0, 2.1, 4.2]) s.add(k.cyl(0.06, 0.04, 0.2, k.wood, Math.cos(a) * r * 0.6, 0.1, Math.sin(a) * r * 0.6, 8));
      }));
    },
  },
  {
    id: "bean-bag", name: "Bean Bag", cat: "Living", w: 2.6, d: 2.6, h: 2.2, round: true, free: true,
    icon: '<path d="M5 18c-1-6 1-12 7-12s8 6 7 12c-4 2-10 2-14 0z"/><path d="M9 8c1-2 5-2 6 0"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const cover = k.solid("#c8553d", 0.95, 0);
      const ry = (h / 2) * 0.96;
      g.add(oval(k, w, d, (s, rr) => {
        s.add(ball(k, rr, cover, 0, ry, 0, 1, ry / rr, 1));
        s.add(ball(k, rr * 0.55, cover, 0, h * 0.8, -rr * 0.35, 1, 0.55, 1));      // the slump at the back
        s.add(ring(k, 0.18, 0.04, k.solid("#3b3f46", 0.6, 0.2), 0, ry * 1.9, rr * 0.1, true));
      }));
    },
  },
  {
    id: "rocking-chair", name: "Rocking Chair", cat: "Living", w: 2.2, d: 3.2, h: 3.6,
    icon: '<path d="M8 3l1 9h7M9 12v4M16 12v4"/><path d="M4 19c4 3 12 3 16 0"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const R = 3.1, a = Math.asin(Math.min(0.98, (d / 2 - 0.1) / R)), lowest = 0.1;
      for (const sx of [-1, 1]) {
        let prev;
        for (let i = 0; i <= 10; i++) {
          const t = -a + (2 * a * i) / 10;
          const pt = [sx * (w / 2 - 0.12), lowest + R - R * Math.cos(t), R * Math.sin(t)];
          if (prev) g.add(bar(k, prev, pt, 0.1, k.wood));
          prev = pt;
        }
        const at = z => lowest + R - Math.sqrt(R * R - z * z);
        g.add(bar(k, [sx * (w / 2 - 0.12), at(-d * 0.3) + 0.05, -d * 0.3], [sx * (w / 2 - 0.2), 1.35, -d * 0.28], 0.08, k.wood));
        g.add(bar(k, [sx * (w / 2 - 0.12), at(d * 0.3) + 0.05, d * 0.3], [sx * (w / 2 - 0.2), 1.45, d * 0.3], 0.08, k.wood));
        g.add(k.box(0.12, 0.1, d * 0.62, k.wood, sx * (w / 2 - 0.2), 2.1, 0.0));
        g.add(bar(k, [sx * (w / 2 - 0.2), 1.45, d * 0.3], [sx * (w / 2 - 0.2), 2.1, d * 0.28], 0.07, k.wood));
      }
      g.add(k.box(w - 0.4, 0.1, d * 0.6, k.wood, 0, 1.4, 0.05));
      g.add(k.soft(w - 0.6, 0.18, d * 0.55, 0.06, k.getMat("fabric"), 0, 1.52, 0.05));
      const back = k.box(w - 0.5, h - 1.5, 0.1, k.wood, 0, 1.45 + (h - 1.5) / 2, -d * 0.3);
      back.rotation.x = -0.18;
      g.add(back);
      for (let i = 0; i < 4; i++) g.add(k.box(0.06, h - 2.2, 0.06, k.wood, -w / 2 + 0.5 + ((w - 1.0) * i) / 3, 1.5 + (h - 2.2) / 2 + 0.3, -d * 0.3 + 0.03));
    },
  },
  {
    id: "side-table", name: "Side Table", cat: "Living", w: 1.6, d: 1.6, h: 1.9, round: true, auto: true,
    icon: '<ellipse cx="12" cy="7" rx="7" ry="2.5"/><path d="M12 9.5V19M8 20h8"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(oval(k, w, d, (s, r) => {
        s.add(k.cyl(r, r, 0.1, k.getMat("marble"), 0, h - 0.05, 0, 28));
        s.add(k.cyl(0.07, 0.07, h - 0.15, k.solid("#2b2d31", 0.4, 0.7), 0, (h - 0.15) / 2 + 0.06, 0, 10));
        s.add(k.cyl(r * 0.6, r * 0.65, 0.06, k.solid("#2b2d31", 0.4, 0.7), 0, 0.03, 0, 24));
      }));
    },
  },
  {
    id: "coffee-round", name: "Round Coffee Table", cat: "Living", w: 3.0, d: 3.0, h: 1.4, round: true, free: true,
    icon: '<ellipse cx="12" cy="9" rx="8" ry="3"/><path d="M6 11l-1 8M18 11l1 8M12 12v7"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(oval(k, w, d, (s, r) => {
        s.add(k.cyl(r, r, 0.12, k.wood, 0, h - 0.06, 0, 32));
        s.add(k.cyl(r * 0.62, r * 0.62, 0.08, k.wood, 0, h * 0.35, 0, 28));
        for (const a of [0, 2.094, 4.189]) s.add(k.cyl(0.07, 0.05, h - 0.12, k.solid("#2b2d31", 0.4, 0.6), Math.cos(a) * r * 0.66, (h - 0.12) / 2, Math.sin(a) * r * 0.66, 8));
      }));
    },
  },
  {
    id: "console-table", name: "Console Table", cat: "Living", w: 4.0, d: 1.0, h: 2.8, auto: true,
    icon: '<rect x="2" y="8" width="20" height="3"/><path d="M4 11v9M20 11v9M7 14h10"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.box(w, 0.12, d, k.wood, 0, h - 0.06, 0));
      g.add(k.box(w - 0.5, 0.3, d - 0.08, k.wood, 0, h - 0.27, 0));
      legs4(k, g, k.wood, w, d, h - 0.12, 0.06, 0.12);
      g.add(k.box(w - 0.3, 0.07, d - 0.2, k.wood, 0, 0.7, 0));
      drawers(k, g, { w: w * 0.4, y0: h - 0.42, y1: h - 0.12, z: d / 2 - 0.04, rows: 1 });
    },
  },
  {
    id: "sideboard", name: "Sideboard", cat: "Living", w: 5.5, d: 1.5, h: 2.7, auto: true,
    icon: '<rect x="2" y="7" width="20" height="10" rx="1"/><path d="M8.5 7v10M15.5 7v10M5 17v3M19 17v3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const leg = 0.5, body = h - leg - 0.1;
      g.add(k.box(w, body, d, k.wood, 0, leg + body / 2, 0));
      g.add(k.box(w, 0.1, d, k.getMat("walnut"), 0, h - 0.05, 0));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(k.cyl(0.06, 0.04, leg, k.getMat("walnut"), sx * (w / 2 - 0.3), leg / 2, sz * (d / 2 - 0.25), 8));
      fronts(k, g, { w: w - 0.1, y0: leg + 0.05, y1: h - 0.15, z: d / 2, n: Math.max(2, Math.round(w / 1.9)) });
    },
  },
  {
    id: "showcase", name: "Display Cabinet", cat: "Living", w: 4.0, d: 1.4, h: 6.5, auto: true,
    icon: '<rect x="5" y="2" width="14" height="20" rx="1"/><path d="M5 14h14M12 2v12M5 8h14M9 18h6"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const low = h * 0.34, glass = k.getMat("glass"), t = 0.06;
      g.add(k.box(w, h, 0.05, k.wood, 0, h / 2, -d / 2 + 0.025));
      for (const sx of [-1, 1]) g.add(k.box(t, h, d, k.wood, sx * (w / 2 - t / 2), h / 2, 0));
      g.add(k.box(w, 0.1, d, k.wood, 0, h - 0.05, 0));
      g.add(k.box(w, 0.25, d, k.wood, 0, 0.125, 0));
      g.add(k.box(w - t * 2, 0.06, d - 0.05, k.wood, 0, low, 0));
      fronts(k, g, { w: w - t * 2, y0: 0.25, y1: low, z: d / 2, n: 2 });
      // Three glass shelves, with plates, bowls and vases on them.
      const shelfAt = i => low + ((h - 0.1 - low) * (i + 1)) / 4;
      const china = [k.solid("#f1efe8", 0.3, 0), k.solid("#3f6b8c", 0.3, 0), k.solid("#c9a24a", 0.35, 0.6)];
      for (let i = 0; i < 3; i++) {
        const y = shelfAt(i);
        g.add(k.box(w - t * 2, 0.04, d - 0.15, glass, 0, y, -0.02));
        const items = Math.max(2, Math.round(w / 1.1));
        for (let j = 0; j < items; j++) {
          const x = -w / 2 + 0.4 + ((w - 0.8) * (j + 0.5)) / items, m = china[(i + j) % 3];
          if ((i + j) % 3 === 0) g.add(turn(k.cyl(0.38, 0.38, 0.03, m, x, y + 0.44, -d / 2 + 0.2, 18), HALF_PI - 0.12));
          else if ((i + j) % 3 === 1) g.add(lathe(k, m, [[0.02, 0], [0.24, 0.02], [0.34, 0.2], [0.12, 0.28], [0.1, 0.27], [0.3, 0.19], [0.22, 0.04], [0.02, 0.02]], x, y + 0.02, -0.05));
          else g.add(lathe(k, m, [[0.01, 0], [0.18, 0.02], [0.2, 0.25], [0.08, 0.42], [0.1, 0.55], [0.14, 0.58], [0.13, 0.52], [0.06, 0.4], [0.17, 0.24], [0.15, 0.04]], x, y + 0.02, -0.05));
        }
      }
      // The glass doors, with a bar down the middle.
      g.add(k.box(w - t * 2, h - 0.2 - low - 0.06, 0.025, glass, 0, (low + h - 0.1) / 2, d / 2 - 0.03));
      g.add(k.box(0.05, h - 0.2 - low, 0.04, k.wood, 0, (low + h - 0.1) / 2, d / 2 - 0.03));
    },
  },
  {
    id: "shoe-rack", name: "Shoe Rack", cat: "Living", w: 3.0, d: 1.1, h: 3.6, auto: true,
    icon: '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M3 9h18M3 15h18M6 8c1-2 3-2 4 0M6 14c1-2 3-2 4 0M6 20c1-2 3-2 4 0"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      for (const sx of [-1, 1]) g.add(k.box(0.06, h, d, k.wood, sx * (w / 2 - 0.03), h / 2, 0));
      g.add(k.box(w, 0.06, d, k.wood, 0, h - 0.03, 0));
      g.add(k.box(w - 0.12, h - 0.1, 0.04, k.wood, 0, h / 2, -d / 2 + 0.02));
      const rows = 4, colours = ["#8c5a4a", "#2f3a4a", "#7a7f52", "#4a4a4a", "#b0866a", "#a33a3a"];
      for (let r = 0; r < rows; r++) {
        const y = 0.3 + (r * (h - 0.5)) / rows;
        g.add(k.box(w - 0.12, 0.05, d - 0.04, k.wood, 0, y, 0.0));
        const pairs = Math.floor((w - 0.3) / 0.62);
        for (let i = 0; i < pairs; i++) {
          const x = -w / 2 + 0.15 + ((w - 0.3) * (i + 0.5)) / pairs, c = k.solid(colours[Math.floor(rand(r * 9 + i) * colours.length)], 0.7, 0);
          for (const s of [-1, 1]) g.add(k.soft(0.24, 0.26, 0.85, 0.09, c, x + s * 0.14, y + 0.15, 0.0));
        }
      }
    },
  },
  {
    id: "piano", name: "Upright Piano", cat: "Living", w: 5.0, d: 2.2, h: 4.0,
    icon: '<rect x="2" y="5" width="20" height="10" rx="1"/><path d="M2 12h20M6 12v3M10 12v3M14 12v3M18 12v3M4 15v5M20 15v5"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const black = k.solid("#17181b", 0.25, 0.2), ivory = k.solid("#f4f1e8", 0.4, 0), bodyD = d * 0.68;
      g.add(k.box(w, h - 0.3, bodyD, black, 0, 0.3 + (h - 0.3) / 2, -d / 2 + bodyD / 2));
      g.add(k.box(w, 0.1, bodyD + 0.05, black, 0, h - 0.05, -d / 2 + bodyD / 2));
      for (const sx of [-1, 1]) g.add(k.box(0.35, 2.5, d - bodyD + 0.1, black, sx * (w / 2 - 0.175), 1.25, d / 2 - (d - bodyD + 0.1) / 2));
      const ledge = 2.55, kd = d - bodyD;
      g.add(k.box(w - 0.7, 0.2, kd, black, 0, ledge, d / 2 - kd / 2));
      g.add(k.box(w - 0.8, 0.07, kd * 0.8, ivory, 0, ledge + 0.12, d / 2 - kd * 0.4 - 0.05, false));
      const whites = Math.floor((w - 0.8) / 0.16);
      for (let i = 0; i < whites - 1; i++) {
        if (![0, 1, 3, 4, 5].includes(i % 7)) continue;
        g.add(k.box(0.1, 0.07, kd * 0.45, black, -(w - 0.8) / 2 + ((i + 1) * (w - 0.8)) / whites, ledge + 0.2, d / 2 - kd * 0.65, false));
      }
      g.add(k.box(w * 0.6, 0.7, 0.06, black, 0, ledge + 0.55, -d / 2 + bodyD + 0.02));          // the music desk
      g.add(k.box(0.5, 0.05, 0.4, k.solid("#c9a24a", 0.3, 0.9), 0, 0.5, d / 2 - 0.4));          // pedals
      g.add(k.box(0.06, 0.4, 0.06, k.solid("#c9a24a", 0.3, 0.9), 0, 0.5, d / 2 - 0.4));
    },
  },
  {
    id: "wall-tv", name: "Wall-mounted TV", cat: "Living", w: 4.0, d: 0.3, h: 2.3, mountY: 3.0,
    icon: '<rect x="2" y="5" width="20" height="12" rx="1"/><path d="M9 20h6M12 17v3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const frame = k.solid("#15171c", 0.28, 0.5);
      g.add(k.box(w, h, 0.1, frame, 0, h / 2, d / 2 - 0.05));                                    // the set
      g.add(k.box(w - 0.14, h - 0.14, 0.01, k.solid("#0c0e14", 0.08, 0.7), 0, h / 2, d / 2 - 0.005, false));   // its screen
      g.add(k.box(w * 0.25, h * 0.35, d - 0.1, k.solid("#2b2d31", 0.5, 0.5), 0, h / 2, -d / 2 + (d - 0.1) / 2));   // the wall bracket
    },
  },
  {
    id: "hanging-chair", name: "Hanging Egg Chair", cat: "Living", w: 3.0, d: 3.0, h: 6.0, ceiling: true, round: true,
    icon: '<path d="M12 2v5"/><path d="M5 14a7 7 0 0 1 14 0c0 4-3 7-7 7s-7-3-7-7z"/><path d="M8 14h8"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const wicker = twoSided(k, "#c9a77a", 0.9);
      const r = Math.min(w, d) / 2, cy = 2.2 + r * 0.15;
      const shell = new k.THREE.Mesh(new k.THREE.SphereGeometry(r, 28, 18, 0.75 * Math.PI, 1.5 * Math.PI), wicker);
      shell.scale.set(1, 1.15, 1);
      shell.position.set(0, cy, 0);
      shell.castShadow = shell.receiveShadow = true;
      g.add(shell);
      g.add(k.soft(r * 1.5, 0.4, r * 1.4, 0.15, k.getMat("fabric"), 0, cy - r * 0.45, 0.1));
      g.add(k.soft(r * 1.2, r * 0.9, 0.25, 0.1, k.getMat("fabricD"), 0, cy + 0.1, -r * 0.5));
      const top = cy + r * 1.15;
      g.add(k.cyl(0.015, 0.015, h - top - 0.05, k.solid("#8a8d92", 0.4, 0.8), 0, top + (h - top - 0.05) / 2, 0, 6));
      g.add(k.cyl(0.14, 0.14, 0.05, k.solid("#2b2d31", 0.4, 0.6), 0, h - 0.025, 0, 12));
    },
  },

  // ── Dining ───────────────────────────────────────────────────────
  {
    id: "dining-round", name: "Round Dining Table", cat: "Dining", w: 4.5, d: 4.5, h: 3.0, round: true, free: true,
    icon: '<circle cx="12" cy="12" r="6"/><path d="M12 6V3M12 21v-3M3 12h3M18 12h3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const S = Math.min(w, d) / 2, cs = Math.min(1.35, S * 0.6), R = S - cs / 2, topH = 2.45;
      const cloth = k.getMat("fabricD");
      g.add(k.cyl(R * 0.95, R * 0.95, 0.14, k.wood, 0, topH, 0, 36));
      g.add(k.cyl(0.18, 0.28, topH - 0.14, k.wood, 0, (topH - 0.14) / 2, 0, 14));
      g.add(k.cyl(R * 0.5, R * 0.55, 0.1, k.wood, 0, 0.05, 0, 28));
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2, c = chair(k, cs, 1.45, k.wood, cloth, Math.max(0.6, Math.min(1.4, h - 1.6)));
        c.position.set(Math.sin(a) * R, 0, Math.cos(a) * R);
        c.rotation.y = a + Math.PI;                  // facing the table
        g.add(c);
      }
    },
  },
  {
    id: "dining-bench", name: "Dining Bench", cat: "Dining", w: 4.5, d: 1.4, h: 1.5,
    icon: '<rect x="2" y="9" width="20" height="4" rx="1"/><path d="M5 13v6M19 13v6M5 16h14"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.box(w, 0.14, d, k.wood, 0, h - 0.27, 0));
      g.add(k.soft(w - 0.1, 0.16, d - 0.1, 0.06, k.getMat("fabricD"), 0, h - 0.08, 0));
      for (const sx of [-1, 1]) {
        g.add(bar(k, [sx * (w / 2 - 0.4), 0.05, -d / 2 + 0.2], [sx * (w / 2 - 0.4), h - 0.34, -d / 2 + 0.3], 0.1, k.wood));
        g.add(bar(k, [sx * (w / 2 - 0.4), 0.05, d / 2 - 0.2], [sx * (w / 2 - 0.4), h - 0.34, d / 2 - 0.3], 0.1, k.wood));
      }
      g.add(k.box(w - 1.0, 0.08, 0.08, k.wood, 0, 0.5, 0));
    },
  },
  {
    id: "bar-stool", name: "Bar Stool", cat: "Dining", w: 1.4, d: 1.4, h: 2.6, round: true, free: true,
    icon: '<ellipse cx="12" cy="6" rx="5" ry="1.8"/><path d="M8 8l-2 12M16 8l2 12M9 14h6"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const chrome = k.solid("#c8ccd2", 0.25, 0.9);
      g.add(oval(k, w, d, (s, r) => {
        s.add(k.cyl(r * 0.8, r * 0.8, 0.2, k.solid("#3b3f46", 0.5, 0.2), 0, h - 0.1, 0, 22));
        for (const a of [0.78, 2.36, 3.93, 5.5]) s.add(rod(k, [Math.cos(a) * r * 0.55, h - 0.2, Math.sin(a) * r * 0.55], [Math.cos(a) * r * 0.8, 0, Math.sin(a) * r * 0.8], 0.035, chrome));
        s.add(ring(k, r * 0.68, 0.03, chrome, 0, 0.95, 0));
      }));
    },
  },
  {
    id: "fruit-bowl", name: "Fruit Bowl", cat: "Dining", w: 1.1, d: 1.1, h: 0.6, onTop: true, round: true,
    icon: '<path d="M3 11h18c0 5-4 8-9 8s-9-3-9-8z"/><circle cx="9" cy="8" r="2"/><circle cx="14" cy="8" r="2"/><circle cx="12" cy="5.5" r="1.7"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2;
      g.add(lathe(k, k.solid("#b9925f", 0.6, 0), [[0.02, 0], [r * 0.4, 0.01], [r, h * 0.45], [r, h * 0.5], [r * 0.95, h * 0.5], [r * 0.9, h * 0.4], [r * 0.4, 0.05]], 0, 0, 0));
      const fruit = [["#d9482b", -0.12, 0.0, 0.1], ["#e5b73b", 0.15, 0.05, 0.1], ["#7aa33a", 0.02, -0.18, 0.1], ["#e8892f", 0.0, 0.15, 0.09], ["#c0392b", 0.0, 0.0, 0.13]];
      fruit.forEach(([c, x, z, s], i) => g.add(ball(k, s * (r / 0.55), k.solid(c, 0.5, 0), x * (r / 0.55), h * 0.4 + (i === 4 ? 0.12 : 0.05), z * (r / 0.55))));
    },
  },
  {
    id: "tea-set", name: "Tea Set", cat: "Dining", w: 1.6, d: 1.0, h: 0.55, onTop: true,
    icon: '<path d="M4 12h9v3a4 4 0 0 1-9 0z"/><path d="M13 13h2a2 2 0 0 1 0 4h-1M7 10c0-2 2-2 2-4"/><path d="M17 17h4"/>',
    build(g, el, k) {
      const { w, d } = el;
      const tray = k.solid("#2b2d31", 0.4, 0.6), china = k.solid("#f1efe8", 0.3, 0);
      g.add(k.soft(w, 0.05, d, 0.04, tray, 0, 0.025, 0));
      g.add(lathe(k, china, [[0.02, 0], [0.22, 0.02], [0.28, 0.2], [0.2, 0.3], [0.1, 0.34], [0.11, 0.37], [0.23, 0.31], [0.3, 0.2], [0.24, 0.02]], -w * 0.22, 0.05, 0));
      g.add(ball(k, 0.06, china, -w * 0.22, 0.05 + 0.4, 0));
      g.add(rod(k, [-w * 0.22 + 0.3, 0.05 + 0.25, 0], [-w * 0.22 + 0.45, 0.05 + 0.15, 0], 0.025, china));
      for (const [x, z] of [[w * 0.12, d * 0.22], [w * 0.28, -d * 0.2], [w * 0.12, -d * 0.22]])
        g.add(lathe(k, china, [[0.02, 0], [0.1, 0.01], [0.15, 0.15], [0.14, 0.16], [0.09, 0.03]], x, 0.05, z));
    },
  },

  // ── Living room accessories ──────────────────────────────────────
  {
    id: "cushion", name: "Scatter Cushion", cat: "Living accessories", w: 1.4, d: 0.5, h: 1.4, onTop: true,
    icon: '<path d="M4 6c5-2 11-2 16 0-1 4-1 8 0 12-5 2-11 2-16 0 1-4 1-8 0-12z"/><path d="M12 6v12"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const c = k.solid("#b8482f", 0.95, 0);
      const pillow = k.soft(w, h, d, d * 0.45, c, 0, h / 2, 0);
      pillow.rotation.z = 0.0;
      g.add(pillow);
      g.add(k.box(0.04, h * 0.9, 0.02, k.solid("#e8c47a", 0.9, 0), 0, h / 2, d / 2 - 0.02, false));
    },
  },
  {
    id: "throw-blanket", name: "Throw Blanket", cat: "Living accessories", w: 3.0, d: 2.0, h: 0.2, onTop: true,
    icon: '<path d="M3 8c6-3 12 3 18 0v9c-6 3-12-3-18 0z"/><path d="M3 12c6-3 12 3 18 0"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const wool = k.solid("#6f8f86", 0.98, 0);
      const strip = k.solid("#e8dcc2", 0.98, 0);
      g.add(k.soft(w, h * 0.7, d, 0.06, wool, 0, h * 0.35, 0));
      for (const z of [-d * 0.28, 0, d * 0.28]) g.add(k.box(w + 0, h * 0.75, 0.12, strip, 0, h * 0.37, z, false));
    },
  },
  {
    id: "magazine-rack", name: "Magazine Rack", cat: "Living accessories", w: 1.4, d: 0.8, h: 1.1,
    icon: '<path d="M5 6l3 14h8l3-14z"/><path d="M8 11h8M7 6c1-2 9-2 10 0"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const wire = k.solid("#2b2d31", 0.4, 0.7);
      g.add(k.box(w, 0.04, d, wire, 0, 0.3, 0));
      for (const sx of [-1, 1]) g.add(bar(k, [sx * (w / 2 - 0.03), 0.3, 0], [sx * (w / 2 - 0.03), h, -d / 2 + 0.1], 0.04, wire));
      for (const sx of [-1, 1]) g.add(bar(k, [sx * (w / 2 - 0.03), 0.3, 0], [sx * (w / 2 - 0.03), 0.8, d / 2 - 0.04], 0.04, wire));
      legs4(k, g, wire, w, d, 0.3, 0.03, 0.06);
      const tints = ["#b8482f", "#3f6b8c", "#c9a24a", "#6f8f86"];
      for (let i = 0; i < 4; i++) {
        const m = k.box(w * 0.7, h * 0.62, 0.025, k.solid(tints[i], 0.7, 0), 0, h * 0.62, -d / 2 + 0.16 + i * 0.12, false);
        m.rotation.x = -0.35;
        g.add(m);
      }
    },
  },
  {
    id: "speaker", name: "Tower Speaker", cat: "Living accessories", w: 1.0, d: 1.0, h: 3.6, auto: false,
    icon: '<rect x="7" y="2" width="10" height="20" rx="1.5"/><circle cx="12" cy="8" r="2"/><circle cx="12" cy="16" r="3.2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const cab = k.solid("#1d1f24", 0.5, 0.2), cone = k.solid("#3b3f46", 0.4, 0.4);
      g.add(k.soft(w, h - 0.1, d, 0.06, cab, 0, 0.1 + (h - 0.1) / 2, 0));
      for (const sx of [-1, 1]) g.add(k.cyl(0.05, 0.06, 0.1, cab, sx * (w / 2 - 0.15), 0.05, 0, 8));
      for (const [y, r] of [[h * 0.82, w * 0.14], [h * 0.62, w * 0.22], [h * 0.3, w * 0.3]]) {
        g.add(turn(k.cyl(r * 1.15, r * 1.15, 0.03, k.solid("#c8ccd2", 0.3, 0.8), 0, y, d / 2, 22), HALF_PI));
        g.add(turn(k.cyl(r, r * 0.4, 0.05, cone, 0, y, d / 2 - 0.0, 22), HALF_PI));
      }
    },
  },
  {
    id: "candle-set", name: "Candle Set", cat: "Living accessories", w: 1.1, d: 0.6, h: 0.65, onTop: true,
    icon: '<path d="M7 20V10h3v10zM14 20V6h3v14z"/><path d="M8.5 10c-1-1.5 0-2.5.5-3.5.5 1 1.5 2 .5 3.5M15.5 6c-1-1.5 0-2.5.5-3.5.5 1 1.5 2 .5 3.5M4 20h16"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const wax = k.solid("#f1e7d0", 0.8, 0), brass = k.solid("#c9a24a", 0.3, 0.9), flame = k.glow("#ffb347", 1.4);
      g.add(k.box(w, 0.04, d, brass, 0, 0.02, 0));
      [[-w * 0.3, 0.1, h * 0.55], [0, -0.05, h * 0.85], [w * 0.3, 0.05, h * 0.7]].forEach(([x, z, ch]) => {
        const cr = Math.min(d, w) * 0.15;
        g.add(k.cyl(cr, cr, ch - 0.1, wax, x, 0.04 + (ch - 0.1) / 2, z, 12));
        g.add(ball(k, 0.035, flame, x, 0.04 + ch - 0.06, z, 1, 1.8, 1));
      });
    },
  },
  {
    id: "decor-bowl", name: "Decorative Bowl", cat: "Living accessories", w: 1.0, d: 1.0, h: 0.4, onTop: true, round: true,
    icon: '<path d="M3 10h18c0 5-4 8-9 8s-9-3-9-8z"/><path d="M7 7h10"/>',
    build(g, el, k) {
      const { w, d, h } = el, r = Math.min(w, d) / 2;
      g.add(lathe(k, k.solid("#3f6b8c", 0.3, 0.1), [[0.02, 0], [r * 0.45, 0.01], [r * 0.95, h * 0.9], [r, h], [r * 0.94, h], [r * 0.88, h * 0.88], [r * 0.4, 0.05]], 0, 0, 0, 28));
      g.add(ring(k, r * 0.5, 0.012, k.solid("#c9a24a", 0.3, 0.9), 0, h * 0.5, 0));
    },
  },
  {
    id: "books-stack", name: "Stack of Books", cat: "Living accessories", w: 0.9, d: 0.7, h: 0.5, onTop: true,
    icon: '<rect x="4" y="15" width="16" height="4" rx=".5"/><rect x="5" y="11" width="13" height="4" rx=".5"/><rect x="6" y="7" width="12" height="4" rx=".5"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const colours = ["#8c5a4a", "#3f6b8c", "#7a7f52", "#a33a3a", "#c9a24a", "#4a4a4a"];
      const n = Math.max(3, Math.round(h / 0.11));
      let y = 0;
      for (let i = 0; i < n; i++) {
        const th = h / n, jitter = (rand(i + 3) - 0.5) * 0.08;
        const bw = (w - 0.2) * (0.9 + rand(i) * 0.1), bd = (d - 0.2) * (0.9 + rand(i + 9) * 0.1);
        const b = k.box(bw, th * 0.92, bd, k.solid(colours[i % colours.length], 0.8, 0), jitter, y + th / 2, 0);
        b.rotation.y = (rand(i + 5) - 0.5) * 0.25;
        g.add(b);
        g.add(k.box(bw * 0.97, th * 0.55, bd * 0.96, k.solid("#efe9da", 0.9, 0), jitter, y + th / 2, 0.02, false));
        y += th;
      }
    },
  },
  {
    id: "statue", name: "Sculpture", cat: "Living accessories", w: 1.2, d: 1.2, h: 2.6, round: true,
    icon: '<path d="M8 21h8M9 21v-3h6v3"/><path d="M12 18c-3-2-3-6 0-8-2-1-2-4 0-5 3 1 3 4 0 5 3 2 3 6 0 8z"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const stone = k.solid("#cfc8bb", 0.7, 0.05), plinth = k.solid("#4a4640", 0.6, 0);
      const ph = h * 0.3;
      g.add(k.box(w * 0.9, ph, d * 0.9, plinth, 0, ph / 2, 0));
      const top = ph;
      const rest = h - ph;
      g.add(ball(k, w * 0.3, stone, 0, top + rest * 0.2, 0, 1, rest * 0.2 / (w * 0.3), 1));
      g.add(ball(k, w * 0.22, stone, 0, top + rest * 0.5, 0, 1, rest * 0.22 / (w * 0.22), 1));
      g.add(ball(k, w * 0.15, stone, 0, top + rest * 0.85, 0, 1, rest * 0.13 / (w * 0.15), 1));
    },
  },
  {
    id: "floor-vase", name: "Floor Vase", cat: "Living accessories", w: 1.3, d: 1.3, h: 3.4, round: true, free: true,
    icon: '<path d="M9 21h6c2-5 2-9-1-12l-.5-3h-3L10 9c-3 3-3 7-1 12z"/><path d="M12 6C12 4 13 3 14 2M12 6c-1-1-3-1-4-3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const vh = h * 0.62, r = Math.min(w, d) / 2;
      g.add(lathe(k, k.solid("#2f5d8a", 0.25, 0.1), [[0.02, 0], [r * 0.55, 0.01], [r * 0.95, vh * 0.35], [r * 0.8, vh * 0.7], [r * 0.4, vh * 0.92], [r * 0.45, vh], [r * 0.38, vh], [r * 0.34, vh * 0.9]], 0, 0, 0, 26));
      const green = k.solid("#5b6b3a", 0.9, 0);
      for (let i = 0; i < 5; i++) {
        const a = i * 1.26, lean = 0.2 + rand(i) * 0.3, len = h - vh - 0.12;
        const tip = [Math.sin(a) * lean * len * 0.6, vh + len, Math.cos(a) * lean * len * 0.6];
        g.add(rod(k, [0, vh - 0.1, 0], tip, 0.015, green, 5));
        g.add(ball(k, 0.1, k.solid(["#d9482b", "#e5b73b", "#c0392b"][i % 3], 0.6, 0), tip[0], tip[1] - 0.06, tip[2], 1, 0.7, 1));
      }
    },
  },
  {
    id: "wall-shelf", name: "Floating Shelf", cat: "Living accessories", w: 3.0, d: 0.8, h: 1.2, mountY: 5.0,
    icon: '<path d="M3 14h18v2H3z"/><path d="M6 14V9h3v5M12 14v-3h4v3"/><path d="M4 4v4M20 4v4"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.box(w, 0.1, d, k.wood, 0, 0.05, 0));
      g.add(k.box(w - 0.2, 0.08, 0.04, k.solid("#2b2d31", 0.4, 0.6), 0, 0.14, -d / 2 + 0.03, false));
      const colours = ["#8c5a4a", "#3f6b8c", "#7a7f52", "#a33a3a", "#c9a24a"];
      for (let i = 0; i < 6; i++) {
        const bh = Math.min(h - 0.12, 0.6 + rand(i) * 0.4);
        g.add(k.box(0.12, bh, d * 0.6, k.solid(colours[i % 5], 0.8, 0), -w / 2 + 0.25 + i * 0.14, 0.1 + bh / 2, -0.04, false));
      }
      g.add(lathe(k, k.solid("#f1efe8", 0.35, 0), [[0.02, 0], [0.14, 0.01], [0.2, 0.25], [0.1, 0.45], [0.12, 0.5], [0.17, 0.5]], w * 0.1, 0.1, 0));
      g.add(ball(k, 0.2, k.solid("#c9a24a", 0.3, 0.8), w * 0.34, 0.3, 0));
    },
  },
  {
    id: "pedestal-fan", name: "Pedestal Fan", cat: "Living accessories", w: 1.6, d: 1.6, h: 4.6, round: true, free: true,
    icon: '<circle cx="12" cy="8" r="6"/><circle cx="12" cy="8" r="1.4"/><path d="M12 14v6M8 21h8M12 8l4-3M12 8l-4-2M12 8v4"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const white = k.solid("#eceae4", 0.45, 0), steel = k.solid("#c8ccd2", 0.3, 0.9), r = Math.min(w, d) / 2;
      g.add(k.cyl(r * 0.5, r * 0.55, 0.1, white, 0, 0.05, 0, 20));
      g.add(k.cyl(0.04, 0.04, h * 0.5, steel, 0, 0.1 + h * 0.25, 0, 10));
      const cageY = h - r * 0.95, cageR = r * 0.95;
      const head = new k.THREE.Group();
      head.add(turn(k.cyl(0.2, 0.2, 0.45, white, 0, 0, -0.1, 16), HALF_PI));
      for (let i = 0; i < 3; i++) {
        const blade = k.box(cageR * 0.8, 0.02, 0.28, k.solid("#9fb8c9", 0.5, 0), 0, 0, 0.18, false);
        const pivot = new k.THREE.Group();
        blade.position.set(cageR * 0.45, 0, 0);
        pivot.add(blade);
        pivot.rotation.z = (i * Math.PI * 2) / 3;
        pivot.position.set(0, 0, 0.2);
        head.add(pivot);
      }
      head.add(ring(k, cageR, 0.018, steel, 0, 0, 0.3, true));
      head.add(ring(k, cageR * 0.6, 0.012, steel, 0, 0, 0.3, true));
      head.add(ring(k, cageR * 0.3, 0.012, steel, 0, 0, 0.3, true));
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        head.add(rod(k, [0, 0, 0.3], [Math.cos(a) * cageR, Math.sin(a) * cageR, 0.3], 0.01, steel, 4));
      }
      head.position.set(0, cageY, -0.2);
      g.add(head);
    },
  },
  {
    id: "table-fan", name: "Table Fan", cat: "Living accessories", w: 1.3, d: 0.9, h: 1.5, onTop: true,
    icon: '<circle cx="12" cy="10" r="6"/><circle cx="12" cy="10" r="1.2"/><path d="M12 16v3M8 20h8M12 10l4-2M12 10l-3-2M12 10v4"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const white = k.solid("#eceae4", 0.45, 0), steel = k.solid("#c8ccd2", 0.3, 0.9), r = Math.min(w / 2, h * 0.38, d * 0.7);
      const base = Math.min(w * 0.33, d / 2 - 0.02);
      g.add(k.cyl(base * 0.85, base, 0.1, white, 0, 0.05, 0, 18));
      g.add(k.cyl(0.05, 0.05, h * 0.4, steel, 0, 0.1 + h * 0.2, 0, 8));
      const head = new k.THREE.Group();
      head.add(turn(k.cyl(0.14, 0.14, 0.3, white, 0, 0, -0.08, 14), HALF_PI));
      for (let i = 0; i < 3; i++) {
        const pivot = new k.THREE.Group();
        pivot.add(k.box(r * 0.75, 0.02, 0.2, k.solid("#9fb8c9", 0.5, 0), r * 0.42, 0, 0, false));
        pivot.rotation.z = (i * Math.PI * 2) / 3;
        pivot.position.z = 0.1;
        head.add(pivot);
      }
      head.add(ring(k, r, 0.015, steel, 0, 0, 0.22, true));
      head.add(ring(k, r * 0.5, 0.01, steel, 0, 0, 0.22, true));
      head.position.set(0, h - r - 0.02, -0.1);
      g.add(head);
    },
  },
  {
    id: "air-purifier", name: "Air Purifier", cat: "Living accessories", w: 1.2, d: 0.8, h: 2.2,
    icon: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M9 6h6M9 9h6M9 12h6M12 16v3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const white = k.solid("#f1f1ee", 0.5, 0);
      g.add(k.soft(w, h - 0.1, d, 0.12, white, 0, 0.1 + (h - 0.1) / 2, 0));
      for (let i = 0; i < 6; i++) g.add(k.box(w * 0.7, 0.02, 0.02, k.solid("#cfd2d6", 0.5, 0), 0, h * 0.55 + i * 0.07, d / 2, false));
      g.add(k.box(w * 0.5, 0.12, 0.02, k.glow("#6fd1c1", 0.9), 0, h - 0.35, d / 2, false));
      g.add(k.box(w * 0.7, 0.04, d * 0.7, k.solid("#2b2d31", 0.5, 0.3), 0, h - 0.02, 0, false));
    },
  },
];
