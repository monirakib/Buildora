/**
 * Work, lighting and utility: the office furniture and desk things, every kind
 * of light fitting (the fan counts), and the machines a house runs on. See
 * bedroom.js for how a model is written.
 */
import { HALF_PI, ball, bar, chair, lathe, oval, ring, rod, turn, twoSided } from "./helpers";

const WHITE = "#f3f3f1";
const CHROME = "#c8ccd2";
const DARK = "#1d1f24";

export const WORK = [
  {
    id: "office-chair", name: "Office Chair", cat: "Work", w: 2.2, d: 2.2, h: 3.7, round: true, free: true,
    icon: '<rect x="7" y="3" width="10" height="8" rx="2"/><path d="M6 12h12v3H6zM12 15v3M7 20h10M8 21l-1 1M16 21l1 1"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const R = Math.min(w, d) / 2 - 0.12, dark = k.solid("#2b2d31", 0.5, 0.4), cloth = k.getMat("fabricD");
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5;
        g.add(rod(k, [0, 0.3, 0], [Math.cos(a) * R, 0.22, Math.sin(a) * R], 0.05, dark));
        g.add(ball(k, 0.1, k.solid("#101216", 0.6, 0.2), Math.cos(a) * (R + 0.02), 0.1, Math.sin(a) * (R + 0.02)));
      }
      g.add(k.cyl(0.08, 0.1, h * 0.3, k.solid(CHROME, 0.25, 0.9), 0, 0.3 + (h * 0.3) / 2, 0, 10));
      const seatY = h * 0.42;
      g.add(k.soft(R * 1.7, 0.3, R * 1.7, 0.12, cloth, 0, seatY, 0.02));
      const back = k.soft(R * 1.55, h - seatY - 0.7, 0.25, 0.1, cloth, 0, seatY + 0.3 + (h - seatY - 0.7) / 2 + 0.2, -R * 0.78);
      back.rotation.x = 0.1;
      g.add(back);
      for (const s of [-1, 1]) {
        g.add(k.box(0.08, 0.5, 0.08, dark, s * R * 0.92, seatY + 0.35, -0.1, false));
        g.add(k.soft(0.18, 0.08, 0.8, 0.03, dark, s * R * 0.92, seatY + 0.62, 0.1));
      }
    },
  },
  {
    id: "l-desk", name: "L-shaped Desk", cat: "Work", w: 5.5, d: 5.0, h: 2.5,
    icon: '<path d="M3 5h18v5H10v9H3z"/>',
    plan: (c, x, y, w, h, k) => {
      c.beginPath();
      c.moveTo(x, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h); c.lineTo(x + w - w * 0.4, y + h); c.lineTo(x + w - w * 0.4, y + h * 0.44); c.lineTo(x, y + h * 0.44);
      c.closePath(); k.line();
    },
    build(g, el, k) {
      const { w, d, h } = el;
      const dark = k.solid("#2b2d31", 0.5, 0.4), run = Math.min(2.2, d * 0.44), ret = Math.min(2.0, w * 0.4);
      g.add(k.box(w, 0.14, run, k.wood, 0, h - 0.07, -d / 2 + run / 2));
      g.add(k.box(ret, 0.14, d - run, k.wood, w / 2 - ret / 2, h - 0.07, -d / 2 + run + (d - run) / 2));
      g.add(k.box(0.12, h - 0.14, run - 0.1, dark, -w / 2 + 0.1, (h - 0.14) / 2, -d / 2 + run / 2));
      g.add(k.box(ret - 0.1, h - 0.14, 0.12, dark, w / 2 - ret / 2, (h - 0.14) / 2, d / 2 - 0.1));
      g.add(k.box(0.12, h - 0.14, 0.12, dark, w / 2 - ret + 0.1, (h - 0.14) / 2, -d / 2 + run + 0.1));
      g.add(k.box(ret * 0.6, h - 0.3, run - 0.2, dark, w / 2 - ret * 0.35, (h - 0.3) / 2 + 0.1, -d / 2 + run / 2));
    },
  },
  {
    id: "filing-cabinet", name: "Filing Cabinet", cat: "Work", w: 1.6, d: 2.2, h: 4.2,
    icon: '<rect x="6" y="2" width="12" height="20" rx="1"/><path d="M6 8.5h12M6 15h12M10 5h4M10 11.5h4M10 18h4"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const steel = k.solid("#8d949b", 0.45, 0.6), n = 4;
      g.add(k.box(w, h, d - 0.04, steel, 0, h / 2, -0.02));
      for (let i = 0; i < n; i++) {
        const y = 0.1 + ((h - 0.2) * (i + 0.5)) / n;
        g.add(k.box(w - 0.08, (h - 0.2) / n - 0.05, 0.04, k.solid("#9aa1a8", 0.45, 0.6), 0, y, d / 2 - 0.02, false));
        g.add(k.box(w * 0.4, 0.06, 0.05, k.solid(CHROME, 0.25, 0.9), 0, y + 0.1, d / 2 - 0.0 - 0.0, false));
        g.add(k.box(w * 0.3, 0.12, 0.02, k.solid("#f1efe8", 0.8, 0), 0, y - 0.18, d / 2 + 0.0 - 0.0, false));
      }
    },
  },
  {
    id: "conference-table", name: "Meeting Table", cat: "Work", w: 9.0, d: 4.8, h: 3.0,
    icon: '<rect x="3" y="8" width="18" height="8" rx="3"/><path d="M6 6h2M11 6h2M16 6h2M6 18h2M11 18h2M16 18h2"/>',
    plan: (c, x, y, w, h, k) => {
      k.rr(x + w * 0.08, y + h * 0.18, w * 0.84, h * 0.64, h * 0.3); k.line();
      c.beginPath();
      for (let i = 0; i < 3; i++) for (const yy of [y + h * 0.04, y + h * 0.82]) c.rect(x + w * (0.22 + i * 0.22), yy, w * 0.1, h * 0.14);
      c.stroke();
    },
    build(g, el, k) {
      const { w, d, h } = el;
      const cs = 1.4, cloth = k.getMat("fabricD"), seatY = 1.45, back = Math.max(0.6, Math.min(1.4, h - 1.6));
      const tl = w - cs, td = d - cs * 1.15, topH = Math.min(2.5, h - 0.4);
      g.add(k.soft(tl, 0.16, td, 0.4, k.getMat("walnut"), 0, topH - 0.08, 0));
      for (const s of [-1, 1]) g.add(k.box(0.14, topH - 0.16, td * 0.6, k.solid("#2b2d31", 0.5, 0.4), s * (tl / 2 - 1.0), (topH - 0.16) / 2, 0));
      g.add(k.box(tl - 2.0, 0.1, 0.12, k.solid("#2b2d31", 0.5, 0.4), 0, 0.4, 0));
      const per = Math.max(2, Math.floor((tl - 1.6) / 2.0));
      for (let i = 0; i < per; i++) {
        const x = -tl / 2 + 1.0 + ((tl - 2.0) * (i + 0.5)) / per;
        for (const s of [-1, 1]) {
          const c = chair(k, cs, seatY, k.solid("#2b2d31", 0.5, 0.4), cloth, back);
          c.position.set(x, 0, s * (d / 2 - cs / 2));
          c.rotation.y = s > 0 ? Math.PI : 0;
          g.add(c);
        }
      }
      for (const s of [-1, 1]) {
        const c = chair(k, cs, seatY, k.solid("#2b2d31", 0.5, 0.4), cloth, back);
        c.position.set(s * (w / 2 - cs / 2), 0, 0);
        c.rotation.y = s > 0 ? -HALF_PI : HALF_PI;
        g.add(c);
      }
    },
  },
  {
    id: "drafting-table", name: "Drafting Table", cat: "Work", w: 4.0, d: 3.0, h: 3.4,
    icon: '<path d="M3 8l18-3v5L3 13z"/><path d="M6 12v9M18 9v12M6 17h12"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const dark = k.solid("#2b2d31", 0.5, 0.5), tilt = 0.22;
      const board = new k.THREE.Group();
      board.add(k.box(w, 0.1, d * 0.88, k.solid("#e9e6df", 0.6, 0), 0, 0, 0));
      board.add(k.box(w, 0.14, 0.08, k.wood, 0, 0.04, d * 0.44 - 0.04));
      board.add(k.box(w * 0.9, 0.04, 0.2, k.solid(CHROME, 0.3, 0.8), 0, 0.07, -d * 0.1, false));
      board.position.set(0, h - 0.55, -0.05);
      board.rotation.x = tilt;
      g.add(board);
      for (const s of [-1, 1]) {
        g.add(bar(k, [s * (w / 2 - 0.2), 0.05, d / 2 - 0.3], [s * (w / 2 - 0.2), h - 0.7, d / 2 - 0.55], 0.1, dark));
        g.add(bar(k, [s * (w / 2 - 0.2), 0.05, -d / 2 + 0.3], [s * (w / 2 - 0.2), h - 0.5, -d / 2 + 0.55], 0.1, dark));
      }
      g.add(k.box(w - 0.4, 0.06, 0.06, dark, 0, 0.9, d / 2 - 0.42));
      g.add(k.box(w - 0.4, 0.06, 0.06, dark, 0, 0.9, -d / 2 + 0.42));
    },
  },
  {
    id: "laptop", name: "Laptop", cat: "Work", w: 1.2, d: 0.9, h: 0.9, onTop: true,
    icon: '<rect x="5" y="5" width="14" height="10" rx="1"/><path d="M2 18h20l-2-3H4z"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const alu = k.solid("#b8bcc2", 0.3, 0.8), dark = k.solid("#101216", 0.2, 0.6), lean = -1.75;
      g.add(k.box(w, 0.06, d, alu, 0, 0.03, 0));
      g.add(k.box(w * 0.8, 0.012, d * 0.3, dark, 0, 0.065, -d * 0.1, false));
      g.add(k.box(w * 0.3, 0.012, d * 0.2, k.solid("#9aa0a6", 0.4, 0.6), 0, 0.065, d * 0.3, false));
      const L = Math.min(d * 0.95, h / Math.sin(-lean) - 0.1);
      const lid = new k.THREE.Group();
      lid.add(k.box(w, 0.03, L, alu, 0, 0, L / 2));
      lid.add(k.box(w - 0.1, 0.01, L - 0.1, dark, 0, 0.018, L / 2, false));
      lid.position.set(0, 0.06, -d / 2 + L * 0.178 + 0.04);
      lid.rotation.x = lean;
      g.add(lid);
    },
  },
  {
    id: "monitor", name: "Monitor", cat: "Work", w: 1.8, d: 0.7, h: 1.5, onTop: true,
    icon: '<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M12 16v3M8 21h8"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const dark = k.solid("#2b2d31", 0.4, 0.5);
      const ph = h * 0.72, top = h - ph / 2;
      g.add(k.cyl(d * 0.3, d * 0.34, 0.05, dark, 0, 0.025, 0, 20));
      g.add(k.box(0.12, h - ph + 0.1, 0.06, dark, 0, 0.05 + (h - ph + 0.1) / 2 - 0.05, -0.05));
      g.add(k.box(w, ph, 0.06, k.solid("#101216", 0.25, 0.5), 0, top, -0.05));
      g.add(k.box(w - 0.1, ph - 0.1, 0.01, k.solid("#1b2a3d", 0.1, 0.6), 0, top, -0.015, false));
    },
  },
  {
    id: "printer", name: "Printer", cat: "Work", w: 1.5, d: 1.3, h: 0.8, onTop: true,
    icon: '<rect x="4" y="9" width="16" height="8" rx="1.5"/><path d="M7 9V4h10v5M7 14h10v6H7z"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const body = k.solid("#d9dbde", 0.5, 0.2), dark = k.solid("#2b2d31", 0.4, 0.4);
      g.add(k.soft(w, h * 0.62, d, 0.06, body, 0, h * 0.31, 0));
      g.add(k.soft(w * 0.86, h * 0.14, d * 0.9, 0.04, k.solid("#c3c6ca", 0.5, 0.2), 0, h * 0.62 + h * 0.07 - 0.02, -0.02));
      g.add(k.box(w * 0.6, h * 0.2, 0.02, k.solid(WHITE, 0.9, 0), 0, h * 0.76 + h * 0.1 - 0.04, -d * 0.36, false));
      g.add(k.box(w * 0.7, 0.07, 0.05, dark, 0, h * 0.4, d / 2 - 0.03, false));
      g.add(k.box(w * 0.18, 0.01, d * 0.15, k.glow("#6fd1c1", 0.7), w * 0.3, h * 0.76 - 0.02, d * 0.28, false));
    },
  },
  {
    id: "whiteboard", name: "Whiteboard", cat: "Work", w: 4.0, d: 0.2, h: 3.0, mountY: 3.0,
    icon: '<rect x="3" y="4" width="18" height="13" rx="1"/><path d="M6 8h6M6 11h9M8 20h8"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const alu = k.solid(CHROME, 0.35, 0.8);
      g.add(k.box(w, h, d * 0.4, alu, 0, h / 2, -d / 2 + d * 0.2));
      g.add(k.box(w - 0.12, h - 0.12, 0.02, k.solid("#fbfbf9", 0.15, 0.05), 0, h / 2, -d / 2 + d * 0.4 + 0.005, false));
      g.add(k.box(w * 0.7, 0.07, d * 0.55, alu, 0, 0.06, -d / 2 + d * 0.45));
      ["#c0392b", "#3f6b8c", "#2b2d31"].forEach((c, i) => g.add(turn(k.cyl(0.035, 0.035, 0.45, k.solid(c, 0.4, 0), -w * 0.12 + i * 0.4, 0.14, -d / 2 + d * 0.5, 8), 0, 0, HALF_PI)));
    },
  },

  // ── Lighting ─────────────────────────────────────────────────────
  {
    id: "ceiling-fan", name: "Ceiling Fan", cat: "Lighting", w: 4.0, d: 4.0, h: 1.5, ceiling: true, round: true,
    icon: '<circle cx="12" cy="12" r="1.8"/><path d="M12 10.2C12 6 14 3 17 3c0 3-2 6-5 7zM13.7 13C17 15 18 18 16 21c-3-1-5-4-4-7zM10.3 13C8 16 5 17 3 15c1-3 4-5 7-4z"/>',
    plan: (c, x, y, w, h, k) => {
      c.beginPath(); c.arc(0, 0, Math.min(w, h) * 0.08, 0, 7); k.line();
      c.beginPath();
      for (let i = 0; i < 3; i++) { const a = (i * Math.PI * 2) / 3; c.moveTo(0, 0); c.ellipse(Math.cos(a) * w * 0.27, Math.sin(a) * h * 0.27, w * 0.2, h * 0.07, a, 0, 7); }
      c.stroke();
    },
    build(g, el, k) {
      const { w, d, h } = el;
      const dark = k.solid("#2b2d31", 0.5, 0.5), R = Math.min(w, d) / 2;
      g.add(k.cyl(0.28, 0.22, 0.15, dark, 0, h - 0.075, 0, 14));
      g.add(k.cyl(0.04, 0.04, Math.max(0.05, h - 0.9), dark, 0, 0.75 + Math.max(0.05, h - 0.9) / 2, 0, 8));
      g.add(k.cyl(0.42, 0.46, 0.34, dark, 0, 0.6, 0, 18));
      g.add(ball(k, 0.34, k.glow("#fff4d8", 0.7), 0, 0.3, 0, 1, 0.55, 1));
      const len = R - 0.5;
      for (let i = 0; i < 3; i++) {
        const pivot = new k.THREE.Group();
        const blade = k.box(len, 0.025, 0.4, k.wood, 0.46 + len / 2, 0, 0);
        blade.rotation.z = -0.1;
        pivot.add(blade);
        pivot.rotation.y = (i * Math.PI * 2) / 3;
        pivot.position.y = 0.62;
        g.add(pivot);
      }
    },
  },
  {
    id: "pendant-light", name: "Pendant Light", cat: "Lighting", w: 1.6, d: 1.6, h: 3.0, ceiling: true, round: true,
    icon: '<path d="M12 2v7M6 17c0-4 2.5-8 6-8s6 4 6 8z"/><path d="M10 20h4"/>',
    plan: (c, x, y, w, h, k) => { c.beginPath(); c.ellipse(0, 0, w / 2, h / 2, 0, 0, 7); k.line(); c.beginPath(); c.arc(0, 0, 2, 0, 7); c.stroke(); },
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2, dark = k.solid("#2b2d31", 0.4, 0.6), shade = 0.75;
      g.add(k.cyl(0.2, 0.2, 0.06, dark, 0, h - 0.03, 0, 12));
      g.add(k.cyl(0.012, 0.012, h - shade - 0.06, dark, 0, shade + (h - shade - 0.06) / 2, 0, 5));
      g.add(k.cyl(r * 0.18, r, shade, twoSided(k, "#c9a24a", 0.35, 0.8), 0, shade / 2, 0, 24));
      g.add(ball(k, 0.15, k.glow("#fff4d8", 1.2), 0, 0.25, 0));
    },
  },
  {
    id: "chandelier", name: "Chandelier", cat: "Lighting", w: 3.0, d: 3.0, h: 2.8, ceiling: true, round: true,
    icon: '<path d="M12 2v5M5 9h14M7 9v3M12 9v3M17 9v3"/><path d="M5 14h14M12 14v5M9 21h6"/>',
    plan: (c, x, y, w, h, k) => { c.beginPath(); c.ellipse(0, 0, w / 2, h / 2, 0, 0, 7); k.line(); c.beginPath(); c.ellipse(0, 0, w * 0.3, h * 0.3, 0, 0, 7); c.stroke(); },
    build(g, el, k) {
      const { w, d, h } = el;
      const R = Math.min(w, d) / 2 - 0.1, gold = k.solid("#c9a24a", 0.3, 0.9), flame = k.glow("#fff0c4", 1.4);
      g.add(k.cyl(0.2, 0.2, 0.08, gold, 0, h - 0.04, 0, 12));
      g.add(k.cyl(0.02, 0.02, h * 0.45, gold, 0, h - 0.08 - (h * 0.45) / 2, 0, 6));
      const y1 = h * 0.38, y2 = h * 0.62;
      g.add(ball(k, 0.14, gold, 0, y1 + 0.2, 0));
      g.add(k.cyl(0.03, 0.03, y2 - 0.1, gold, 0, (y2 - 0.1) / 2 + 0.05, 0, 8));
      for (const [y, rr] of [[y1, R], [y2, R * 0.55]]) {
        g.add(ring(k, rr, 0.03, gold, 0, y, 0));
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          g.add(rod(k, [0, y + 0.1, 0], [Math.cos(a) * rr, y, Math.sin(a) * rr], 0.012, gold, 5));
          g.add(k.cyl(0.035, 0.035, 0.3, k.solid("#f4efe4", 0.7, 0), Math.cos(a) * rr, y + 0.18, Math.sin(a) * rr, 8));
          g.add(ball(k, 0.04, flame, Math.cos(a) * rr, y + 0.36, Math.sin(a) * rr, 1, 1.6, 1));
          g.add(rod(k, [Math.cos(a) * rr, y, Math.sin(a) * rr], [Math.cos(a) * rr, y - 0.35 - (i % 2) * 0.15, Math.sin(a) * rr], 0.008, k.sheer("#e8f4ff", 0.7), 4));
        }
      }
      g.add(ball(k, 0.1, k.sheer("#e8f4ff", 0.8), 0, 0.1, 0));
    },
  },
  {
    id: "floor-lamp", name: "Floor Lamp", cat: "Lighting", w: 1.3, d: 1.3, h: 5.5, round: true, free: true,
    icon: '<path d="M8 3h8l2 6H6zM12 9v11M8 21h8"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2, chrome = k.solid(CHROME, 0.25, 0.9), sh = Math.min(1.1, h * 0.2);
      g.add(k.cyl(r * 0.6, r * 0.65, 0.06, k.solid("#2b2d31", 0.4, 0.6), 0, 0.03, 0, 24));
      g.add(k.cyl(0.03, 0.03, h - sh, chrome, 0, (h - sh) / 2 + 0.05, 0, 8));
      g.add(k.cyl(r * 0.8, r * 0.95, sh, twoSided(k, "#f3e6c4", 0.9), 0, h - sh / 2, 0, 28));
      g.add(ball(k, 0.15, k.glow("#fff4d8", 1.4), 0, h - sh * 0.5, 0));
    },
  },
  {
    id: "table-lamp", name: "Table Lamp", cat: "Lighting", w: 1.0, d: 1.0, h: 1.7, onTop: true, round: true,
    icon: '<path d="M8 4h8l2 6H6z"/><path d="M12 10v3"/><path d="M9 21h6c1-4 .5-8-3-8s-4 4-3 8z"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const r = Math.min(w, d) / 2, sh = h * 0.4;
      g.add(lathe(k, k.solid("#3f6b8c", 0.2, 0.1), [[0.02, 0], [r * 0.45, 0], [r * 0.5, h * 0.12], [r * 0.4, h * 0.3], [r * 0.18, h * 0.46], [r * 0.08, h * 0.52], [r * 0.05, h * 0.6]], 0, 0, 0, 20));
      g.add(k.cyl(r * 0.55, r * 0.95, sh, twoSided(k, "#f3e6c4", 0.9), 0, h - sh / 2, 0, 24));
      g.add(ball(k, 0.1, k.glow("#fff4d8", 1.4), 0, h - sh * 0.55, 0));
    },
  },
  {
    id: "wall-sconce", name: "Wall Light", cat: "Lighting", w: 0.7, d: 0.5, h: 1.0, mountY: 5.6,
    icon: '<rect x="4" y="5" width="3" height="14" rx="1"/><path d="M7 12h4M11 12l2-6h6l2 6z"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const gold = k.solid("#c9a24a", 0.3, 0.9);
      const r = Math.min(w, d) * 0.42, arm = d * 0.5 - 0.06;
      g.add(k.soft(0.14, h * 0.7, 0.06, 0.03, gold, 0, h * 0.5, -d / 2 + 0.03));
      g.add(turn(k.cyl(0.02, 0.02, arm, gold, 0, h * 0.5, -d / 2 + 0.06 + arm / 2, 6), HALF_PI));
      g.add(k.cyl(r, r * 0.7, h * 0.45, twoSided(k, "#f3e6c4", 0.9), 0, h * 0.72, 0, 20));
      g.add(ball(k, 0.07, k.glow("#fff4d8", 1.3), 0, h * 0.7, 0));
    },
  },
  {
    id: "tube-light", name: "Tube Light", cat: "Lighting", w: 4.0, d: 0.3, h: 0.3, mountY: 7.0,
    icon: '<rect x="2" y="9" width="20" height="5" rx="2"/><path d="M6 17v2M12 17v3M18 17v2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.box(w, h * 0.7, d * 0.7, k.solid(WHITE, 0.5, 0.2), 0, h * 0.5, -d / 2 + d * 0.35));
      g.add(turn(k.cyl(0.055, 0.055, w - 0.3, k.glow("#fffbe8", 1.3), 0, h * 0.5, -d / 2 + d * 0.78, 12), 0, 0, HALF_PI));
      for (const s of [-1, 1]) g.add(k.box(0.12, h * 0.6, 0.1, k.solid("#2b2d31", 0.5, 0.3), s * (w / 2 - 0.1), h * 0.5, -d / 2 + d * 0.75, false));
    },
  },
  {
    id: "ceiling-panel", name: "LED Panel Light", cat: "Lighting", w: 2.0, d: 2.0, h: 0.2, ceiling: true,
    icon: '<rect x="3" y="7" width="18" height="10" rx="1"/><rect x="6" y="10" width="12" height="4" fill="currentColor" opacity=".25"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.box(w, h, d, k.solid("#d9dbde", 0.5, 0.4), 0, h / 2, 0));
      g.add(k.box(w - 0.12, 0.02, d - 0.12, k.glow("#fffbe8", 1.0), 0, 0.01, 0, false));
    },
  },
  {
    id: "desk-lamp", name: "Desk Lamp", cat: "Lighting", w: 1.2, d: 0.8, h: 1.8, onTop: true,
    icon: '<path d="M6 21h8M10 21V12l5-7"/><path d="M13 3l6 3-3 5-6-3z"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const dark = k.solid("#2b2d31", 0.4, 0.6), br = Math.min(0.3, d * 0.4, w * 0.2);
      g.add(k.cyl(br * 0.9, br, 0.06, dark, -w * 0.22, 0.03, 0, 20));
      const p0 = [-w * 0.22, 0.06, 0], p1 = [-w * 0.05, h * 0.55, -d * 0.1], p2 = [w * 0.12, h * 0.72, d * 0.05];
      g.add(rod(k, p0, p1, 0.025, dark));
      g.add(rod(k, p1, p2, 0.025, dark));
      g.add(ball(k, 0.05, dark, ...p1));
      const head = new k.THREE.Group();
      head.add(k.cyl(0.06, 0.22, 0.34, twoSided(k, "#e8e4d6", 0.5, 0.2), 0, 0, 0, 20));
      head.add(ball(k, 0.08, k.glow("#fff4d8", 1.3), 0, -0.1, 0));
      head.position.set(p2[0] + 0.12, p2[1] - 0.1, p2[2] + 0.1);
      head.rotation.set(0.6, 0, -0.5);
      g.add(head);
    },
  },

  // ── Utility ──────────────────────────────────────────────────────
  {
    id: "washing-machine", name: "Washing Machine", cat: "Utility", w: 2.2, d: 2.2, h: 3.2,
    icon: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><circle cx="12" cy="13" r="4.5"/><path d="M7 6.5h2M13 6.5h4"/>',
    plan: (c, x, y, w, h, k) => { k.rr(x, y, w, h, 2); k.line(); c.beginPath(); c.arc(0, h * 0.1, Math.min(w, h) * 0.3, 0, 7); c.stroke(); },
    build(g, el, k) {
      const { w, d, h } = el;
      const white = k.solid(WHITE, 0.35, 0.1), chrome = k.solid(CHROME, 0.25, 0.9);
      g.add(k.box(w, h, d - 0.04, white, 0, h / 2, -0.02));
      g.add(k.box(w - 0.1, 0.4, 0.04, k.solid("#e1e3e6", 0.4, 0.2), 0, h - 0.3, d / 2 - 0.02, false));
      g.add(turn(k.cyl(0.12, 0.12, 0.07, chrome, w * 0.3, h - 0.3, d / 2 - 0.035, 14), HALF_PI));
      g.add(k.box(w * 0.25, 0.14, 0.03, k.glow("#7fd6ff", 0.9), -w * 0.1, h - 0.3, d / 2 - 0.0, false));
      const R = Math.min(w, d) * 0.3, cy = (h - 0.5) * 0.48;
      g.add(ring(k, R, 0.07, chrome, 0, cy, d / 2 - 0.08, true));
      g.add(turn(k.cyl(R, R, 0.05, k.solid("#1b2a3d", 0.08, 0.5), 0, cy, d / 2 - 0.1, 24), HALF_PI));
    },
  },
  {
    id: "water-tank", name: "Water Tank", cat: "Utility", w: 4.0, d: 4.0, h: 5.0, round: true,
    icon: '<ellipse cx="12" cy="6" rx="6" ry="2.2"/><path d="M6 6v12c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2V6M6 12c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(oval(k, w, d, (s, r) => {
        const black = k.solid("#1d1f24", 0.55, 0.1), body = r - 0.08;
        s.add(k.cyl(body, body, h * 0.86, black, 0, (h * 0.86) / 2, 0, 32));
        for (const y of [0.15, h * 0.3, h * 0.55, h * 0.78]) s.add(ring(k, body + 0.01, 0.05, black, 0, y, 0));
        s.add(ball(k, body, black, 0, h * 0.86, 0, 1, (h * 0.12) / body, 1));
        s.add(k.cyl(body * 0.32, body * 0.32, 0.12, k.solid("#3f7bbf", 0.5, 0.1), 0, h - 0.06, 0, 18));
        s.add(k.cyl(0.1, 0.1, 0.5, k.solid("#3f7bbf", 0.5, 0.1), body * 0.55, 0.3, 0, 10));
      }));
    },
  },
  {
    id: "generator", name: "Generator", cat: "Utility", w: 2.5, d: 1.6, h: 2.2,
    icon: '<rect x="3" y="7" width="18" height="11" rx="1.5"/><path d="M6 10h8M6 13h8M6 16h8M17 10v5M8 4h3v3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const dark = k.solid("#2b2d31", 0.5, 0.4), body = k.solid("#d9d4c9", 0.5, 0.2), orange = k.solid("#d9732b", 0.45, 0.2);
      g.add(k.box(w, 0.2, d, dark, 0, 0.1, 0));
      g.add(k.soft(w - 0.1, h - 0.55, d - 0.1, 0.1, body, 0, 0.2 + (h - 0.55) / 2, 0));
      g.add(k.box(w - 0.1, 0.12, d - 0.1, orange, 0, 0.2 + (h - 0.55) + 0.0, 0));
      for (let i = 0; i < 6; i++) g.add(k.box(w * 0.42, 0.05, 0.03, dark, -w * 0.2, 0.55 + i * 0.16, d / 2 - 0.04, false));
      g.add(k.box(w * 0.26, h * 0.3, 0.05, k.solid("#101216", 0.3, 0.3), w * 0.3, h * 0.55, d / 2 - 0.04, false));
      g.add(k.box(w * 0.14, 0.12, 0.02, k.glow("#6fd16f", 0.9), w * 0.3, h * 0.55, d / 2 - 0.0, false));
      g.add(k.cyl(0.1, 0.1, 0.25, dark, -w * 0.38, h - 0.165, -d * 0.2, 10));
    },
  },
  {
    id: "solar-panel", name: "Solar Panel", cat: "Utility", w: 5.5, d: 3.0, h: 2.6,
    icon: '<path d="M5 7h16l-3 9H2z"/><path d="M9 7l-2 9M13 7l-1.4 9M17 7l-.8 9M3.7 11.5h16M2.8 14h16"/><path d="M10 16v4M6 20h8"/>',
    plan: (c, x, y, w, h, k) => {
      k.rr(x, y, w, h, 1); k.line();
      c.beginPath();
      for (let i = 1; i < 6; i++) { c.moveTo(x + (w * i) / 6, y); c.lineTo(x + (w * i) / 6, y + h); }
      for (let i = 1; i < 4; i++) { c.moveTo(x, y + (h * i) / 4); c.lineTo(x + w, y + (h * i) / 4); }
      c.stroke();
    },
    build(g, el, k) {
      const { w, d, h } = el;
      const tilt = 0.45, run = d - 0.25, L = run / Math.cos(tilt), rise = L * Math.sin(tilt);
      const low = Math.max(0.5, h - rise - 0.15);
      const frame = k.solid("#b9bec4", 0.35, 0.8), cell = k.solid("#1d2f4d", 0.2, 0.6);
      const panel = new k.THREE.Group();
      panel.add(k.box(w, 0.1, L, frame, 0, 0, 0));
      panel.add(k.box(w - 0.14, 0.02, L - 0.14, cell, 0, 0.055, 0, false));
      for (let i = 1; i < 6; i++) panel.add(k.box(0.02, 0.025, L - 0.14, k.solid("#9fb4d0", 0.4, 0.8), -w / 2 + (w * i) / 6, 0.06, 0, false));
      for (let i = 1; i < 10; i++) panel.add(k.box(w - 0.14, 0.025, 0.02, k.solid("#9fb4d0", 0.4, 0.8), 0, 0.06, -L / 2 + (L * i) / 10, false));
      panel.position.set(0, low + rise / 2, 0);
      panel.rotation.x = tilt;
      g.add(panel);
      const front = run / 2 - 0.15, back = -run / 2 + 0.15;
      for (const s of [-0.38, 0.38]) {
        g.add(bar(k, [s * w, 0.04, front], [s * w, low + 0.02, front - 0.05], 0.07, frame));
        g.add(bar(k, [s * w, 0.04, back], [s * w, low + rise - 0.05, back + 0.1], 0.07, frame));
        g.add(k.box(0.1, 0.06, run - 0.2, frame, s * w, 0.03, 0));
      }
    },
  },
  {
    id: "ips-battery", name: "IPS and Battery", cat: "Utility", w: 2.6, d: 1.3, h: 2.2,
    icon: '<rect x="3" y="4" width="9" height="12" rx="1"/><rect x="13" y="9" width="8" height="7" rx="1"/><path d="M5 8h5M16 9V7M19 9V7M3 19h18"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const dark = k.solid("#2b2d31", 0.5, 0.4);
      g.add(k.box(w, 0.1, d, dark, 0, 0.45, 0));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(k.cyl(0.08, 0.08, 0.4, dark, sx * (w / 2 - 0.15), 0.2 - 0.0, sz * (d / 2 - 0.15), 8));
      const ipsH = h - 0.5;
      g.add(k.box(w * 0.46, ipsH, d - 0.1, k.solid("#e7e9ec", 0.45, 0.2), -w * 0.24, 0.5 + ipsH / 2, 0));
      g.add(k.box(w * 0.3, 0.3, 0.03, k.solid("#101216", 0.2, 0.5), -w * 0.24, 0.5 + ipsH * 0.7, d / 2 - 0.06, false));
      g.add(k.box(w * 0.12, 0.08, 0.02, k.glow("#6fd16f", 0.9), -w * 0.24, 0.5 + ipsH * 0.7, d / 2 - 0.03, false));
      const bh = ipsH * 0.62;
      g.add(k.box(w * 0.42, bh, d - 0.2, k.solid("#16181c", 0.55, 0.3), w * 0.25, 0.5 + bh / 2, 0));
      for (const [s, c] of [[-1, "#b3261e"], [1, "#2b2d31"]]) g.add(k.cyl(0.07, 0.07, 0.12, k.solid(c, 0.5, 0.4), w * 0.25 + s * 0.3, 0.5 + bh + 0.06, 0, 10));
      g.add(k.box(w * 0.3, 0.02, 0.01, k.solid(CHROME, 0.4, 0.8), w * 0.25, 0.5 + bh * 0.6, d / 2 - 0.09, false));
    },
  },
  {
    id: "drying-rack", name: "Clothes Drying Rack", cat: "Utility", w: 4.0, d: 2.0, h: 3.6,
    icon: '<path d="M4 20L8 4l4 16M12 20l4-16 4 16M5 12h14"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const steel = k.solid(CHROME, 0.3, 0.9), colours = ["#3f6b8c", "#c0392b", "#f1efe8", "#c9a24a", "#4f7a3f"];
      for (const sx of [-1, 1]) {
        const x = sx * (w / 2 - 0.1);
        g.add(bar(k, [x, 0.03, -d / 2 + 0.08], [x, h - 0.05, -0.0], 0.04, steel));
        g.add(bar(k, [x, 0.03, d / 2 - 0.08], [x, h - 0.05, 0.0], 0.04, steel));
        g.add(k.box(0.04, 0.04, d - 0.1, steel, x, 0.04, 0));
      }
      for (const [y, z] of [[h - 0.05, 0], [h * 0.62, d * 0.28 * -1 * 0], [h * 0.36, 0]]) g.add(turn(k.cyl(0.02, 0.02, w - 0.2, steel, 0, y, z, 6), 0, 0, HALF_PI));
      const per = 5;
      for (let i = 0; i < per; i++) {
        const ch = 1.1 + (i % 3) * 0.25, x = -w / 2 + 0.55 + ((w - 1.1) * i) / (per - 1);
        g.add(k.box(0.5, ch, 0.04, k.solid(colours[i], 0.95, 0), x, h - 0.05 - ch / 2, 0.03));
      }
    },
  },
  {
    id: "ironing-board", name: "Ironing Board", cat: "Utility", w: 4.2, d: 1.2, h: 3.0,
    icon: '<path d="M3 9h12c4 0 6 1 6 2s-2 2-6 2H3z"/><path d="M7 13l5 7M13 13l-5 7"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const steel = k.solid(CHROME, 0.3, 0.9), top = h - 0.4;
      g.add(k.soft(w, 0.08, d, 0.3, k.solid("#c9cfd6", 0.85, 0), 0, top, 0));
      g.add(k.soft(w - 0.1, 0.06, d - 0.1, 0.25, k.solid("#d9a0a0", 0.9, 0), 0, top + 0.05, 0));
      for (const x of [-w * 0.22, w * 0.22]) {
        g.add(bar(k, [x - 0.4, top - 0.04, -d * 0.3], [x + 0.4, 0.03, d * 0.3], 0.05, steel));
        g.add(bar(k, [x + 0.4, top - 0.04, -d * 0.3], [x - 0.4, 0.03, d * 0.3], 0.05, steel));
      }
      g.add(k.soft(0.55, 0.3, 0.3, 0.1, k.solid("#c0c4c9", 0.3, 0.7), w * 0.3, top + 0.23, 0));
      g.add(k.box(0.4, 0.06, 0.06, k.solid("#2b2d31", 0.5, 0.3), w * 0.3, top + 0.33, 0));
    },
  },
  {
    id: "ac-cassette", name: "Ceiling AC", cat: "Utility", w: 2.0, d: 2.0, h: 0.7, ceiling: true,
    icon: '<rect x="3" y="3" width="18" height="18" rx="2"/><rect x="7" y="7" width="10" height="10" rx="1"/><path d="M9 12h6M12 9v6"/>',
    plan: (c, x, y, w, h, k) => { k.rr(x, y, w, h, 2); k.line(); k.rr(x + w * 0.22, y + h * 0.22, w * 0.56, h * 0.56, 2); c.stroke(); c.beginPath(); c.moveTo(x + w * 0.22, y + h * 0.22); c.lineTo(x + w * 0.78, y + h * 0.78); c.moveTo(x + w * 0.78, y + h * 0.22); c.lineTo(x + w * 0.22, y + h * 0.78); c.stroke(); },
    build(g, el, k) {
      const { w, d, h } = el;
      const white = k.solid(WHITE, 0.4, 0.1);
      g.add(k.box(w, h * 0.35, d, white, 0, h * 0.82, 0));
      g.add(k.box(w * 0.9, h * 0.25, d * 0.9, white, 0, h * 0.5, 0));
      g.add(k.box(w * 0.36, 0.04, d * 0.36, k.solid("#2b2d31", 0.5, 0.2), 0, 0.2, 0, false));
      for (const s of [-1, 1]) {
        g.add(k.box(w * 0.7, 0.04, 0.12, k.solid("#cfd2d6", 0.5, 0.2), 0, 0.3, s * d * 0.35, false));
        g.add(k.box(0.12, 0.04, d * 0.7, k.solid("#cfd2d6", 0.5, 0.2), s * w * 0.35, 0.3, 0, false));
      }
    },
  },
  {
    id: "ac-standing", name: "Standing AC", cat: "Utility", w: 1.3, d: 1.0, h: 5.8,
    icon: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M8 5h8M8 8h8M9 14h6M9 17h6"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const white = k.solid(WHITE, 0.4, 0.1);
      g.add(k.soft(w, h - 0.1, d, 0.14, white, 0, 0.1 + (h - 0.1) / 2, 0));
      for (let i = 0; i < 5; i++) g.add(k.box(w * 0.7, 0.04, 0.04, k.solid("#cfd2d6", 0.5, 0.2), 0, h * 0.88 - i * 0.12, d / 2 - 0.0, false));
      g.add(k.box(w * 0.5, 0.2, 0.03, k.solid("#101216", 0.3, 0.4), 0, h * 0.66, d / 2 - 0.0, false));
      g.add(k.box(w * 0.2, 0.06, 0.02, k.glow("#7fd6ff", 0.9), w * 0.1, h * 0.66, d / 2 + 0.0, false));
      for (let i = 0; i < 9; i++) g.add(k.box(w * 0.7, 0.025, 0.03, k.solid("#cfd2d6", 0.5, 0.2), 0, h * 0.5 - i * 0.14, d / 2 - 0.0, false));
    },
  },
  {
    id: "ac-window", name: "Window AC", cat: "Utility", w: 2.0, d: 1.6, h: 1.4, mountY: 5.5,
    icon: '<rect x="3" y="6" width="18" height="12" rx="1.5"/><path d="M6 10h12M6 12h12M6 14h12M17 8h2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const white = k.solid("#e8e6df", 0.45, 0.1);
      g.add(k.box(w, h, d - 0.12, k.solid("#c9cdd1", 0.5, 0.4), 0, h / 2, -0.06));
      g.add(k.soft(w, h, 0.14, 0.05, white, 0, h / 2, d / 2 - 0.07));
      for (let i = 0; i < 6; i++) g.add(k.box(w * 0.62, 0.04, 0.03, k.solid("#9aa0a6", 0.5, 0.3), -w * 0.12, h * 0.8 - i * 0.12, d / 2 - 0.0, false));
      g.add(k.box(w * 0.16, h * 0.55, 0.03, k.solid("#cfd2d6", 0.5, 0.2), w * 0.34, h * 0.5, d / 2 - 0.0, false));
      for (const y of [h * 0.7, h * 0.35]) g.add(turn(k.cyl(0.07, 0.07, 0.05, k.solid("#2b2d31", 0.4, 0.3), w * 0.34, y, d / 2 + 0.0 - 0.02, 10), HALF_PI));
    },
  },
];
