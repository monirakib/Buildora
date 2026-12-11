/**
 * Decor: what goes on the walls and floors to make a room look lived in, plus
 * plants and the aquarium. See bedroom.js for how a model is written.
 */
import { HALF_PI, ball, lathe, oval, rand, ring, rod, turn } from "./helpers";

const GOLD = "#c9a24a";
const DARK = "#2b2d31";

export const DECOR = [
  {
    id: "wall-art", name: "Wall Art", cat: "Decor", w: 3.0, d: 0.15, h: 2.2, mountY: 4.4,
    icon: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M6 17l4-5 3 3 2-2 3 4zM15 8.5h.01"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const front = -d / 2 + d * 0.6;
      g.add(k.soft(w, h, d * 0.6, 0.04, k.solid(DARK, 0.5, 0.3), 0, h / 2, -d / 2 + d * 0.3));
      g.add(k.box(w - 0.2, h - 0.2, 0.02, k.solid("#f3efe6", 0.9, 0), 0, h / 2, front + 0.002, false));
      // An abstract canvas: blocks of colour, each given as fractions of the canvas.
      const cw = w - 0.5, ch = h - 0.5;
      const blocks = [
        [0.0, 0.0, 1.0, 0.55, "#e7d9bd"], [0.0, 0.55, 1.0, 1.0, "#3f6b8c"],
        [0.12, 0.2, 0.46, 0.8, "#c0392b"], [0.56, 0.1, 0.88, 0.5, "#c9a24a"], [0.62, 0.62, 0.8, 0.9, "#f1efe8"],
      ];
      blocks.forEach(([x0, y0, x1, y1, hex], i) =>
        g.add(k.box((x1 - x0) * cw, (y1 - y0) * ch, 0.012, k.solid(hex, 0.85, 0), ((x0 + x1) / 2 - 0.5) * cw, h / 2 + (0.5 - (y0 + y1) / 2) * ch, front + 0.012 + i * 0.002, false)));
    },
  },
  {
    id: "wall-mirror", name: "Round Mirror", cat: "Decor", w: 2.4, d: 0.2, h: 2.4, mountY: 3.0,
    icon: '<circle cx="12" cy="12" r="8"/><path d="M8 9c1-1.5 2-2 3.5-2.2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const z = -d / 2 + 0.08, tube = 0.05;
      // Built as a unit circle and stretched, so the mirror can be an oval.
      const frame = ring(k, 1 - tube / Math.min(w, h) * 2, tube / Math.min(w, h) * 2, k.solid(GOLD, 0.3, 0.9), 0, 0, 0, true);
      frame.scale.set(w / 2, h / 2, 1);
      frame.position.set(0, h / 2, z);
      g.add(frame);
      const glass = turn(k.cyl(1, 1, 0.03, k.solid("#c9d3d8", 0.05, 1), 0, h / 2, z - 0.01, 36), HALF_PI);
      glass.scale.set(w / 2 - 0.06, 1, h / 2 - 0.06);
      g.add(glass);
    },
  },
  {
    id: "wall-clock", name: "Wall Clock", cat: "Decor", w: 1.2, d: 0.2, h: 1.2, mountY: 6.6,
    icon: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const R = Math.min(w, h) / 2, z = -d / 2 + 0.1, dark = k.solid(DARK, 0.4, 0.5);
      g.add(turn(k.cyl(R, R, 0.1, dark, 0, h / 2, -d / 2 + 0.05, 32), HALF_PI));
      g.add(turn(k.cyl(R - 0.07, R - 0.07, 0.02, k.solid("#f6f4ee", 0.7, 0), 0, h / 2, z + 0.0, 32), HALF_PI));
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6, big = i % 3 === 0;
        g.add(turn(k.box(0.025, big ? 0.1 : 0.06, 0.012, dark, Math.sin(a) * (R - 0.16), h / 2 + Math.cos(a) * (R - 0.16), z + 0.014, false), 0, 0, -a));
      }
      const hand = (len, ang, t) => {
        const m = k.box(t, len, 0.012, dark, Math.sin(ang) * len * 0.5, h / 2 + Math.cos(ang) * len * 0.5, z + 0.025, false);
        m.rotation.z = -ang;
        return m;
      };
      g.add(hand(R * 0.5, 2.6, 0.04));
      g.add(hand(R * 0.75, -0.9, 0.025));
      g.add(turn(k.cyl(0.03, 0.03, 0.03, k.solid(GOLD, 0.3, 0.8), 0, h / 2, z + 0.035, 10), HALF_PI));
    },
  },
  {
    id: "curtain", name: "Curtain", cat: "Decor", w: 5.0, d: 0.5, h: 7.0, through: true,
    icon: '<path d="M3 4h18M5 4c-1 5-1 10 0 16M9 4c-1 5-1 10 0 16M19 4c1 5 1 10 0 16M15 4c1 5 1 10 0 16"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const cloth = k.solid("#a85a64", 0.95, 0), sheerCloth = k.sheer("#f6f4ee", 0.4), steel = k.solid(GOLD, 0.3, 0.9);
      g.add(rod(k, [-w / 2, h - 0.12, 0], [w / 2, h - 0.12, 0], 0.035, steel));
      for (const s of [-1, 1]) g.add(ball(k, 0.07, steel, s * (w / 2 - 0.02), h - 0.12, 0));
      g.add(k.box(w - 0.3, h - 0.3, 0.015, sheerCloth, 0, (h - 0.3) / 2 + 0.05, 0, false));
      // Each curtain is a row of folds, alternately forward and back.
      const panel = Math.min(1.5, w * 0.3), folds = Math.max(4, Math.round(panel / 0.2)), fw = panel / folds;
      for (const s of [-1, 1]) {
        for (let i = 0; i < folds; i++) {
          const x = s * (w / 2 - 0.1 - fw * (i + 0.5)), z = (i % 2 ? 1 : -1) * (d / 2 - 0.1);
          g.add(k.box(fw * 0.95, h - 0.3, 0.08, cloth, x, (h - 0.3) / 2 + 0.05, z * (0.6 + 0.4 * rand(i + s)), false));
        }
        // The tie that holds it back.
        g.add(k.box(panel + 0.05, 0.08, d - 0.1, k.solid("#e7d9bd", 0.8, 0), s * (w / 2 - 0.1 - panel / 2), h * 0.45, 0, false));
      }
    },
  },
  {
    id: "flower-vase", name: "Flower Vase", cat: "Decor", w: 0.9, d: 0.9, h: 2.0, onTop: true, round: true,
    icon: '<path d="M10 21h4c2-4 2-6 1-8h-6c-1 2-1 4 1 8zM9 13l-3-8M12 13V3M15 13l3-8"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2, vase = h * 0.4;
      g.add(lathe(k, k.solid("#3f7bbf", 0.2, 0.1), [[0.02, 0], [r * 0.5, 0], [r * 0.58, vase * 0.4], [r * 0.34, vase * 0.82], [r * 0.38, vase], [r * 0.3, vase], [r * 0.26, vase * 0.8], [0.02, vase * 0.3]], 0, 0, 0, 20));
      const heads = ["#c0392b", "#f1c40f", "#e8e4d6", "#d96a8a", "#c0392b"];
      heads.forEach((hex, i) => {
        const a = (i / heads.length) * Math.PI * 2, lean = r * 0.55 * (i % 2 ? 1 : 0.7);
        const top = [Math.cos(a) * lean, h - 0.2 - 0.08 * (i % 3), Math.sin(a) * lean];
        g.add(rod(k, [0, vase - 0.05, 0], top, 0.012, k.solid("#4f7a3f", 0.8, 0), 5));
        g.add(ball(k, Math.min(0.17, r * 0.4), k.solid(hex, 0.7, 0), top[0], top[1], top[2], 1, 0.75, 1));
        g.add(ball(k, 0.1, k.solid("#4f7a3f", 0.8, 0), top[0] * 0.5, vase + (top[1] - vase) * 0.4, top[2] * 0.5, 1.5, 0.35, 1));
      });
    },
  },
  {
    id: "aquarium", name: "Aquarium", cat: "Decor", w: 3.2, d: 1.4, h: 3.6,
    icon: '<rect x="3" y="6" width="18" height="10" rx="1"/><path d="M5 16v4M19 16v4M7 11c2-2 4-2 6 0-2 2-4 2-6 0zM13 11l2-1.5v3zM16 13h.01"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const stand = Math.min(2.0, h * 0.5), tank = h - stand - 0.1, dark = k.solid("#2b2d31", 0.5, 0.3);
      g.add(k.box(w, stand - 0.08, d, k.getMat("walnut"), 0, (stand - 0.08) / 2, 0));
      g.add(k.box(w - 0.2, stand - 0.3, 0.03, dark, 0, stand / 2 - 0.05, d / 2 - 0.005, false));
      g.add(k.box(w, 0.08, d, dark, 0, stand - 0.04, 0));
      const base = stand;
      g.add(k.box(w - 0.1, tank, d - 0.1, k.sheer("#bfe3f2", 0.28), 0, base + tank / 2, 0, false));
      g.add(k.box(w - 0.14, tank * 0.82, d - 0.14, k.sheer("#5fa8d3", 0.4), 0, base + tank * 0.41, 0, false));
      g.add(k.box(w - 0.14, 0.14, d - 0.14, k.solid("#d9c9a3", 0.95, 0), 0, base + 0.07, 0));
      // Weed, a rock, and fish: orange bodies with a tail.
      for (let i = 0; i < 7; i++) {
        const x = -w / 2 + 0.4 + ((w - 0.8) * i) / 6, hh = 0.5 + rand(i) * 0.7;
        g.add(ball(k, 0.09, k.solid("#2f8a4f", 0.8, 0), x, base + 0.14 + hh / 2, -d * 0.25 + rand(i + 9) * 0.3, 0.7, hh / 0.09 / 2, 0.7));
      }
      g.add(ball(k, 0.28, k.solid("#7d7468", 0.95, 0), w * 0.22, base + 0.3, d * 0.1, 1.3, 0.8, 1));
      for (let i = 0; i < 4; i++) {
        const x = -w * 0.3 + i * (w * 0.2), y = base + tank * (0.4 + 0.12 * i % 0.4), z = (i % 2 ? 1 : -1) * d * 0.12;
        g.add(ball(k, 0.1, k.solid(i % 2 ? "#e8812b" : "#e8c12b", 0.5, 0.1), x, y, z, 1.5, 0.8, 0.6));
        g.add(turn(k.cyl(0.0, 0.07, 0.1, k.solid("#e8812b", 0.5, 0.1), x - 0.17, y, z, 3), 0, 0, HALF_PI));
      }
      g.add(k.box(w - 0.06, 0.07, d - 0.06, dark, 0, base + tank + 0.035, 0));
      g.add(k.box(w * 0.7, 0.02, 0.1, k.glow("#fff4d8", 0.9), 0, base + tank - 0.005, 0, false));
    },
  },
  {
    id: "plant-tall", name: "Tall Plant", cat: "Decor", w: 1.8, d: 1.8, h: 5.4, round: true, free: true,
    icon: '<path d="M12 3c4 2 5 6 0 10-5-4-4-8 0-10zM12 13v5M7 21h10l-1-3H8zM12 9c-4 0-6 1-7 3M12 9c4 0 6 1 7 3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2, pot = Math.min(1.3, h * 0.26), leaf = k.solid("#2f6b3a", 0.7, 0), leafL = k.solid("#4f8a45", 0.7, 0);
      g.add(lathe(k, k.solid("#b86a3b", 0.8, 0), [[0.02, 0], [r * 0.48, 0], [r * 0.6, pot], [r * 0.56, pot], [r * 0.46, 0.1]], 0, 0, 0, 20));
      g.add(k.cyl(r * 0.52, r * 0.52, 0.04, k.solid("#3b2c1f", 1, 0), 0, pot - 0.12, 0, 18));
      g.add(k.cyl(0.06, 0.09, h * 0.55, k.solid("#6b4a2e", 0.9, 0), 0, pot + (h * 0.55) / 2 - 0.1, 0, 7));
      // Leaves fan out from a few heights up the stem, each a flattened ball.
      const rows = [[0.5, 0.9], [0.7, 0.8], [0.88, 0.65], [1.0, 0.4]];
      rows.forEach(([f, spread], row) => {
        const y = pot + (h - pot - 0.25) * f - 0.1, n = 5 - row;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + row * 0.7, x = Math.cos(a) * r * spread * 0.55, z = Math.sin(a) * r * spread * 0.55;
          g.add(rod(k, [0, y - 0.1, 0], [x * 0.8, y + 0.05, z * 0.8], 0.012, k.solid("#6b4a2e", 0.9, 0), 4));
          const lf = ball(k, r * 0.28, row % 2 ? leaf : leafL, x, y + 0.08, z, 1, 0.22, 1.5);
          lf.rotation.y = -a;
          g.add(lf);
        }
      });
      g.add(ball(k, r * 0.4, leafL, 0, h - 0.4, 0, 1, 0.5, 1));
    },
  },
  {
    id: "plant-small", name: "Potted Plant", cat: "Decor", w: 1.0, d: 1.0, h: 1.3, onTop: true, round: true,
    icon: '<path d="M8 21h8l1-6H7zM12 15c-4-1-5-5-2-9 3 2 4 5 2 9zM12 15c4-1 5-4 3-7-3 1-4 4-3 7z"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2, pot = h * 0.38;
      g.add(lathe(k, k.solid("#c4673a", 0.8, 0), [[0.02, 0], [r * 0.5, 0], [r * 0.62, pot], [r * 0.57, pot], [r * 0.48, 0.05]], 0, 0, 0, 18));
      g.add(k.cyl(r * 0.54, r * 0.54, 0.03, k.solid("#3b2c1f", 1, 0), 0, pot - 0.06, 0, 16));
      const n = 7;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, len = (h - pot) * (0.7 + 0.3 * rand(i)), lean = r * 0.6 * (0.4 + 0.6 * rand(i + 4));
        const tip = [Math.cos(a) * lean, pot + len - 0.05, Math.sin(a) * lean];
        g.add(rod(k, [0, pot - 0.05, 0], tip, 0.012, k.solid("#4f7a3f", 0.8, 0), 4));
        const lf = ball(k, 0.18, k.solid(i % 2 ? "#2f6b3a" : "#4f8a45", 0.7, 0), tip[0], tip[1] - 0.04, tip[2], 1, 0.3, 1.5);
        lf.rotation.y = -a;
        g.add(lf);
      }
    },
  },
  {
    id: "rug-round", name: "Round Rug", cat: "Decor", w: 6.0, d: 6.0, h: 0.06, round: true, free: true,
    icon: '<circle cx="12" cy="12" r="9" stroke-dasharray="3 2"/><circle cx="12" cy="12" r="5"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(oval(k, w, d, (s, r) => {
        [["#7a3b3b", 1], ["#e7d9bd", 0.86], ["#3f6b8c", 0.7], ["#e7d9bd", 0.52], ["#c9a24a", 0.36]].forEach(([hex, f], i) =>
          s.add(k.cyl(r * f, r * f, h - 0.02 + i * 0.004, k.solid(hex, 1, 0), 0, (h - 0.02 + i * 0.004) / 2, 0, 36)));
      }));
    },
  },
  {
    id: "doormat", name: "Door Mat", cat: "Decor", w: 2.4, d: 1.5, h: 0.05, free: true,
    icon: '<rect x="3" y="8" width="18" height="8" rx="1"/><path d="M6 11h12M6 13h12"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.soft(w, h - 0.01, d, 0.02, k.solid("#6b4a2e", 1, 0), 0, (h - 0.01) / 2, 0));
      g.add(k.box(w - 0.3, 0.012, d - 0.3, k.solid("#8a6a45", 1, 0), 0, h - 0.004, 0, false));
      for (let i = 0; i < 4; i++) g.add(k.box(w - 0.5, 0.012, 0.04, k.solid("#4a3320", 1, 0), 0, h - 0.002, -d * 0.25 + i * (d * 0.5) / 3, false));
    },
  },
  {
    id: "room-divider", name: "Folding Screen", cat: "Decor", w: 5.0, d: 0.5, h: 5.5,
    icon: '<path d="M3 5l4 1v14l-4-1zM7 6l5-1v14l-5 1zM12 5l5 1v14l-5-1zM17 6l4-1v14l-4 1z"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const panels = Math.max(3, Math.round(w / 1.3)), pw = w / panels, wood = k.getMat("walnut");
      // A zig-zag: each panel leans a little forward, then back.
      const lean = Math.min(d / 2 - 0.04, pw * 0.2);
      for (let i = 0; i < panels; i++) {
        const x = -w / 2 + pw * (i + 0.5), z = (i % 2 ? 1 : -1) * lean * 0.5, ang = (i % 2 ? 1 : -1) * Math.asin(Math.min(1, lean / pw));
        const p = new k.THREE.Group();
        p.add(k.box(pw - 0.06, 0.1, 0.06, wood, 0, 0.05, 0));
        p.add(k.box(pw - 0.06, 0.1, 0.06, wood, 0, h - 0.05, 0));
        for (const s of [-1, 1]) p.add(k.box(0.08, h, 0.06, wood, s * (pw / 2 - 0.07), h / 2, 0));
        p.add(k.box(pw - 0.2, h - 0.5, 0.025, k.solid("#e7d9bd", 0.9, 0), 0, h / 2, 0, false));
        // A lattice of thin bars across the upper half, like a jali.
        for (let j = 1; j < 4; j++) p.add(k.box(pw - 0.2, 0.025, 0.04, wood, 0, h * 0.55 + j * ((h * 0.35) / 4), 0.0, false));
        p.add(k.box(0.025, h * 0.35, 0.04, wood, 0, h * 0.72, 0, false));
        p.position.set(x, 0, z);
        p.rotation.y = ang;
        g.add(p);
      }
    },
  },
  {
    id: "grandfather-clock", name: "Grandfather Clock", cat: "Decor", w: 1.6, d: 1.0, h: 6.6, free: true,
    icon: '<rect x="7" y="2" width="10" height="20" rx="1.5"/><circle cx="12" cy="8" r="3"/><path d="M12 6.5V8l1.2 1M10 14h4v5h-4z"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const wood = k.getMat("walnut"), gold = k.solid(GOLD, 0.3, 0.9);
      g.add(k.box(w, 0.5, d, wood, 0, 0.25, 0));
      g.add(k.box(w * 0.78, h * 0.5, d * 0.82, wood, 0, 0.5 + (h * 0.5) / 2, 0));
      g.add(k.box(w * 0.5, h * 0.36, 0.03, k.sheer("#bfe3f2", 0.35), 0, 0.5 + h * 0.25, d * 0.41 + 0.01, false));
      g.add(turn(k.cyl(0.07, 0.07, 0.05, gold, 0, 0.5 + h * 0.18, d * 0.41, 14), HALF_PI));
      g.add(k.cyl(0.03, 0.03, h * 0.28, gold, 0, 0.5 + h * 0.3, d * 0.38, 6));
      g.add(k.soft(w * 0.92, h * 0.22, d * 0.9, 0.08, wood, 0, 0.5 + h * 0.5 + (h * 0.22) / 2 - 0.05, 0));
      const cy = 0.5 + h * 0.5 + (h * 0.22) / 2 - 0.05, cr = Math.min(w * 0.34, h * 0.09);
      g.add(turn(k.cyl(cr, cr, 0.04, k.solid("#f6f4ee", 0.7, 0), 0, cy, d * 0.45 + 0.0, 24), HALF_PI));
      g.add(ring(k, cr, 0.025, gold, 0, cy, d * 0.45 + 0.0, true));
      g.add(k.box(0.025, cr * 0.8, 0.02, k.solid(DARK, 0.5, 0.3), 0, cy + cr * 0.4, d * 0.45 + 0.03, false));
      g.add(k.box(cr * 0.6, 0.02, 0.02, k.solid(DARK, 0.5, 0.3), cr * 0.3, cy, d * 0.45 + 0.03, false));
      g.add(k.soft(w * 1.0, 0.16, d, 0.06, wood, 0, h - 0.08, 0));
    },
  },
];
