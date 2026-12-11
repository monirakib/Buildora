/**
 * Bedroom: beds and storage, and the small things that go on and around them.
 *
 * Each model is one entry: its catalogue row (`id`, `name`, `cat`, and the
 * default `w`, `d`, `h` in feet), an `icon` for the Library tile, and `build`,
 * which fills the group `g` from the object's own width, depth and height so
 * that resizing it in the Properties panel reshapes it. The front faces +Z
 * and the back, against the wall, is at -Z. See `index.js` for the flags.
 */
import { HALF_PI, ball, bar, drawers, legs4, oval, ring, turn } from "./helpers";

export const BEDROOM = [
  {
    id: "dresser", name: "Dresser", cat: "Bedroom", w: 4.0, d: 1.6, h: 3.0, auto: true,
    icon: '<rect x="3" y="6" width="18" height="12" rx="1"/><path d="M3 10h18M3 14h18M10 8h4M10 12h4M10 16h4"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const leg = 0.4;
      g.add(k.box(w, h - leg, d - 0.04, k.wood, 0, leg + (h - leg) / 2, -0.02));
      legs4(k, g, k.wood, w, d, leg, 0.06, 0.22);
      drawers(k, g, { w: w - 0.2, y0: leg + 0.05, y1: h - 0.05, z: d / 2, rows: 3, cols: w > 3.2 ? 2 : 1 });
    },
  },
  {
    id: "dressing-table", name: "Dressing Table", cat: "Bedroom", w: 3.5, d: 2.4, h: 5.6,
    icon: '<rect x="6" y="2" width="12" height="9" rx="1.5"/><path d="M4 14h16M6 14v6M18 14v6M9 17h6"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const top = 2.4, tableD = d - 1.0, zc = -d / 2 + tableD / 2;
      const chrome = k.solid("#c8ccd2", 0.25, 0.9);
      g.add(k.box(w, 0.12, tableD, k.wood, 0, top - 0.06, zc));
      const ped = Math.min(1.2, w * 0.34);
      g.add(k.box(ped, top - 0.12, tableD - 0.04, k.wood, -w / 2 + ped / 2, (top - 0.12) / 2, zc));
      drawers(k, g, { w: ped - 0.1, y0: 0.1, y1: top - 0.2, z: zc + (tableD - 0.04) / 2, rows: 3 });
      for (const sz of [-1, 1]) g.add(k.box(0.12, top - 0.12, 0.12, k.wood, w / 2 - 0.1, (top - 0.12) / 2, zc + sz * (tableD / 2 - 0.1)));
      // The mirror stands on the table against the wall.
      const mw = w * 0.72, mh = h - top - 0.15;
      g.add(k.soft(mw, mh, 0.1, 0.06, k.wood, 0, top + 0.1 + mh / 2, -d / 2 + 0.08));
      g.add(k.box(mw - 0.2, mh - 0.2, 0.02, k.solid("#c9d3d8", 0.05, 1), 0, top + 0.1 + mh / 2, -d / 2 + 0.14, false));
      g.add(k.soft(0.7, 0.2, 0.7, 0.05, k.wood, w * 0.2, top + 0.22, zc + 0.3));         // a trinket tray
      // The stool, pulled up to the front.
      g.add(k.cyl(0.5, 0.5, 0.22, k.getMat("fabric"), 0, 1.5, d / 2 - 0.55, 18));
      for (const sx of [-1, 1]) for (const sz of [-1, 1])
        g.add(k.cyl(0.04, 0.035, 1.4, k.wood, sx * 0.28, 0.7, d / 2 - 0.55 + sz * 0.28, 6));
    },
  },
  {
    id: "bunk-bed", name: "Bunk Bed", cat: "Bedroom", w: 3.5, d: 6.5, h: 6.0,
    icon: '<path d="M4 3v18M20 3v18M4 7h16M4 13h16M4 10h16M4 16h16"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const post = 0.22, white = k.solid("#f3f3f1", 0.55, 0), cloth = k.getMat("fabricD");
      for (const sx of [-1, 1]) for (const sz of [-1, 1])
        g.add(k.box(post, h, post, k.wood, sx * (w / 2 - post / 2), h / 2, sz * (d / 2 - post / 2)));
      const bunks = [1.1, 3.5];
      for (const y of bunks) {
        g.add(k.box(w - post * 2, 0.3, d - post * 2, k.wood, 0, y, 0));
        g.add(k.soft(w - post * 2 - 0.06, 0.65, d - post * 2 - 0.06, 0.12, white, 0, y + 0.45, 0));
        g.add(k.soft(w * 0.5, 0.3, 1.1, 0.12, white, 0, y + 0.95, -d / 2 + post + 0.8));
        g.add(k.soft(w - 0.5, 0.1, d * 0.5, 0.05, cloth, 0, y + 0.82, d * 0.15));
      }
      for (const sx of [-1, 1]) g.add(k.box(0.08, 0.7, d * 0.62, k.wood, sx * (w / 2 - 0.1), bunks[1] + 0.95, -d * 0.1)); // guard rails
      g.add(k.box(w - post * 2, 1.2, 0.1, k.wood, 0, bunks[1] + 0.85, -d / 2 + 0.11));                                  // headboard
      // The ladder is at the foot, between the posts.
      for (const sx of [-1, 1]) g.add(k.box(0.08, bunks[1] + 0.2, 0.08, k.wood, sx * 0.55, (bunks[1] + 0.2) / 2, d / 2 - 0.1));
      for (let i = 1; i <= 6; i++) g.add(k.box(1.1, 0.07, 0.1, k.wood, 0, (i * (bunks[1] + 0.2)) / 7, d / 2 - 0.1));
    },
  },
  {
    id: "baby-cot", name: "Baby Cot", cat: "Bedroom", w: 2.3, d: 4.0, h: 3.2,
    icon: '<rect x="3" y="8" width="18" height="9" rx="1"/><path d="M6 8v9M9 8v9M12 8v9M15 8v9M18 8v9M5 17v3M19 17v3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const t = 0.14, base = 1.1, top = h - 0.1;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(k.box(t, h, t, k.wood, sx * (w / 2 - t / 2), h / 2, sz * (d / 2 - t / 2)));
      for (const y of [base, top]) {
        for (const sx of [-1, 1]) g.add(k.box(0.1, 0.1, d - t * 2, k.wood, sx * (w / 2 - t / 2), y, 0));
        for (const sz of [-1, 1]) g.add(k.box(w - t * 2, 0.1, 0.1, k.wood, 0, y, sz * (d / 2 - t / 2)));
      }
      const bars = h - 0.1 - base - 0.1;
      const along = Math.floor((d - 0.5) / 0.26), across = Math.floor((w - 0.4) / 0.26);
      for (let i = 0; i < along; i++) for (const sx of [-1, 1])
        g.add(k.cyl(0.025, 0.025, bars, k.wood, sx * (w / 2 - t / 2), base + 0.05 + bars / 2, -d / 2 + 0.35 + ((d - 0.7) * (i + 0.5)) / along, 6));
      for (let i = 0; i < across; i++) for (const sz of [-1, 1])
        g.add(k.cyl(0.025, 0.025, bars, k.wood, -w / 2 + 0.25 + ((w - 0.5) * (i + 0.5)) / across, base + 0.05 + bars / 2, sz * (d / 2 - t / 2), 6));
      g.add(k.soft(w - 0.35, 0.4, d - 0.35, 0.1, k.solid("#f3f3f1", 0.6, 0), 0, base + 0.25, 0));
      g.add(k.soft(w - 0.45, 0.08, d * 0.5, 0.04, k.solid("#9fc3d6", 0.9, 0), 0, base + 0.5, d * 0.12));
    },
  },
  {
    id: "bed-four-poster", name: "Four-poster Bed", cat: "Bedroom", w: 6.6, d: 7.4, h: 7.0,
    icon: '<path d="M3 21V4M21 21V4M3 4h18M3 15h18M3 18h18"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const white = k.solid("#f3f3f1", 0.55, 0), cloth = k.getMat("fabricD"), post = 0.3;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        g.add(k.box(post, h, post, k.wood, sx * (w / 2 - post / 2), h / 2, sz * (d / 2 - post / 2)));
      }
      g.add(k.box(w - 0.1, 0.55, d - 0.1, k.wood, 0, 0.55, 0));
      g.add(k.soft(w - 0.5, 0.8, d - 0.7, 0.12, white, 0, 1.2, 0.1));
      g.add(k.box(w - post * 2, 3.2, 0.3, k.wood, 0, 1.9, -d / 2 + 0.15));
      const pw = Math.min(w * 0.4, 2.2);
      for (const sx of [-1, 1]) g.add(k.soft(pw, 0.3, 1.35, 0.14, white, sx * (pw / 2 + 0.2), 1.75, -d / 2 + 1.25));
      g.add(k.soft(w - 0.4, 0.12, d * 0.5, 0.05, cloth, 0, 1.65, d * 0.2));
      // The canopy frame, with a valance hanging from it.
      for (const sz of [-1, 1]) g.add(k.box(w, 0.14, 0.14, k.wood, 0, h - 0.07, sz * (d / 2 - post / 2)));
      for (const sx of [-1, 1]) g.add(k.box(0.14, 0.14, d, k.wood, sx * (w / 2 - post / 2), h - 0.07, 0));
      const cream = k.sheer("#f4efe4", 0.55);
      for (const sz of [-1, 1]) g.add(k.box(w - post, 0.9, 0.03, cream, 0, h - 0.6, sz * (d / 2 - post / 2)));
      for (const sx of [-1, 1]) g.add(k.box(0.03, 0.9, d - post, cream, sx * (w / 2 - post / 2), h - 0.6, 0));
    },
  },
  {
    id: "wardrobe-sliding", name: "Sliding Wardrobe", cat: "Bedroom", w: 6.0, d: 2.0, h: 7.5,
    icon: '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M9 3v18M15 3v18M7 12v3M13 9v3M19 12v3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      g.add(k.box(w, h, d - 0.12, k.wood, 0, h / 2, -0.06));
      const n = Math.max(2, Math.round(w / 2.1)), dw = w / n + 0.08;
      const mirror = k.solid("#c9d3d8", 0.08, 0.95), frame = k.solid("#2b2d31", 0.4, 0.7);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + ((w - dw) * i) / (n - 1) + dw / 2;
        const z = d / 2 - (i % 2 ? 0.03 : 0.08);                  // doors run on two tracks
        g.add(k.box(dw - 0.02, h - 0.2, 0.05, frame, x, h / 2, z - 0.01, false));
        g.add(k.box(dw - 0.14, h - 0.34, 0.02, i % 2 ? k.getMat("walnut") : mirror, x, h / 2, z + 0.005, false));
        g.add(k.box(0.04, 1.2, 0.03, k.solid("#c8ccd2", 0.25, 0.9), x + (i % 2 ? -1 : 1) * (dw / 2 - 0.12), h * 0.5, z + 0.02, false));
      }
    },
  },

  // ── Bedroom accessories ──────────────────────────────────────────
  {
    id: "mosquito-net", name: "Mosquito Net", cat: "Bedroom accessories", w: 6.8, d: 7.2, h: 8.0,
    ceiling: true, through: true,
    icon: '<path d="M12 2L3 9v12h18V9z"/><path d="M12 2v19M7.5 5.5L7 21M16.5 5.5L17 21"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const net = k.sheer("#f6f4ee", 0.38);
      const roof = Math.min(2.0, h * 0.28);
      for (const sz of [-1, 1]) g.add(k.box(w, h - roof, 0.02, net, 0, (h - roof) / 2, (sz * d) / 2 - sz * 0.01));
      for (const sx of [-1, 1]) g.add(k.box(0.02, h - roof, d, net, (sx * w) / 2 - sx * 0.01, (h - roof) / 2, 0));
      // A pyramid roof drawn up to the hook it hangs from.
      const cone = new k.THREE.ConeGeometry(Math.SQRT2, roof, 4, 1, true);
      cone.rotateY(Math.PI / 4);                                  // corners at (+-1, +-1), then stretched to the bed
      const pyramid = new k.THREE.Mesh(cone, net);
      pyramid.scale.set(w / 2, 1, d / 2);
      pyramid.position.set(0, h - roof / 2, 0);
      g.add(pyramid);
      const frame = k.solid("#d9d4c9", 0.8, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(k.cyl(0.03, 0.03, h - roof, frame, sx * (w / 2 - 0.03), (h - roof) / 2, sz * (d / 2 - 0.03), 6));
      g.add(k.cyl(0.04, 0.04, 0.25, k.solid("#2b2d31", 0.4, 0.6), 0, h - 0.1, 0, 8));
    },
  },
  {
    id: "laundry-hamper", name: "Laundry Hamper", cat: "Bedroom accessories", w: 1.6, d: 1.3, h: 2.2,
    icon: '<path d="M6 7h12l-1 13H7z"/><path d="M5 7h14M6 11h12M6.6 15h10.8M12 4v3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const cane = k.solid("#b9925f", 0.9, 0), dark = k.solid("#7a5a36", 0.9, 0);
      g.add(oval(k, w, d, (s, r) => {
        s.add(k.cyl(r * 0.92, r * 0.8, h - 0.25, cane, 0, (h - 0.25) / 2, 0, 20));
        for (const y of [0.3, h * 0.5, h - 0.4]) s.add(ring(k, r * (0.8 + 0.12 * (y / (h - 0.25))) + 0.01, 0.03, dark, 0, y, 0));
        s.add(k.cyl(r * 0.96, r * 0.96, 0.2, dark, 0, h - 0.1, 0, 20));
        s.add(ball(k, 0.12, dark, 0, h - 0.04, 0, 1, 0.5, 1));
      }));
    },
  },
  {
    id: "blanket-chest", name: "Blanket Chest", cat: "Bedroom accessories", w: 3.5, d: 1.5, h: 1.6,
    icon: '<rect x="3" y="9" width="18" height="10" rx="1"/><path d="M3 12h18M12 12v3M4 9c0-3 3-4 8-4s8 1 8 4"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const iron = k.solid("#3b3f46", 0.5, 0.6), lidH = 0.3;
      g.add(k.box(w, h - lidH, d, k.wood, 0, (h - lidH) / 2, 0));
      g.add(k.soft(w, lidH, d, 0.1, k.wood, 0, h - lidH / 2, 0));
      for (const sx of [-1, 1]) g.add(k.box(0.12, h, d + 0, iron, sx * (w / 2 - 0.3), h / 2, 0, false));
      g.add(k.box(0.28, 0.4, 0.05, iron, 0, h - lidH - 0.1, d / 2 - 0.02, false));
    },
  },
  {
    id: "suitcase", name: "Suitcase", cat: "Bedroom accessories", w: 1.6, d: 0.9, h: 2.4, onTop: true,
    icon: '<rect x="5" y="7" width="14" height="13" rx="2"/><path d="M9 7V4h6v3M9 10v7M12 10v7M15 10v7"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const shell = k.solid("#2f5d8a", 0.35, 0.1), dark = k.solid("#1d1f24", 0.6, 0.2);
      const body = h - 0.55;
      g.add(k.soft(w, body, d, 0.14, shell, 0, 0.2 + body / 2, 0));
      for (let i = -2; i <= 2; i++) g.add(k.box(0.03, body - 0.2, 0.02, dark, i * (w / 5.5), 0.2 + body / 2, d / 2, false));
      for (const sx of [-1, 1]) {
        g.add(k.cyl(0.07, 0.07, 0.12, dark, sx * (w / 2 - 0.2), 0.06, d / 2 - 0.15, 10));
        g.add(k.cyl(0.07, 0.07, 0.12, dark, sx * (w / 2 - 0.2), 0.06, -d / 2 + 0.15, 10));
        g.add(k.box(0.03, 0.3, 0.03, dark, sx * (w * 0.28), 0.2 + body + 0.15, -d / 2 + 0.12));
      }
      g.add(k.box(w * 0.56 + 0.06, 0.05, 0.05, dark, 0, 0.2 + body + 0.3, -d / 2 + 0.12));
    },
  },
  {
    id: "floor-mirror", name: "Floor Mirror", cat: "Bedroom accessories", w: 1.8, d: 0.6, h: 5.8,
    icon: '<rect x="6" y="2" width="12" height="17" rx="6"/><path d="M12 19v3M8 22h8"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      // It leans back against the wall: the top is nearer the wall than the foot.
      const lean = Math.atan2(d - 0.3, h), yc = h / 2 + 0.05;
      const zc = -d / 2 + 0.08 + (h / 2) * Math.sin(lean);
      const panel = new k.THREE.Group();
      panel.add(k.soft(w, h - 0.2, 0.1, 0.05, k.wood, 0, 0, 0));
      panel.add(k.box(w - 0.22, h - 0.45, 0.02, k.solid("#c9d3d8", 0.05, 1), 0, 0, 0.055, false));
      panel.position.set(0, yc, zc);
      panel.rotation.x = -lean;
      g.add(panel);
      // Two struts from the foot up the back of the frame.
      const t = (h * 0.5 - yc) / Math.cos(lean);
      for (const sx of [-1, 1]) g.add(bar(k, [sx * (w / 2 - 0.1), 0.05, d / 2 - 0.08], [sx * (w / 2 - 0.1), yc + t * Math.cos(lean), zc - t * Math.sin(lean) - 0.06], 0.05, k.wood));
    },
  },
  {
    id: "alarm-clock", name: "Alarm Clock", cat: "Bedroom accessories", w: 0.5, d: 0.35, h: 0.55, onTop: true, round: true,
    icon: '<circle cx="12" cy="13" r="7"/><path d="M12 9v4l3 2M5 6l3-2M19 6l-3-2M7 20l-1 2M17 20l1 2"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const body = k.solid("#2b2d31", 0.4, 0.5), face = k.solid("#f5f2ea", 0.6, 0);
      const r = Math.min(w, h) / 2;
      const clock = new k.THREE.Group();
      clock.add(turn(k.cyl(r, r, d * 0.8, body, 0, 0, 0, 20), HALF_PI));
      clock.add(turn(k.cyl(r * 0.82, r * 0.82, 0.01, face, 0, 0, d * 0.4, 20), HALF_PI));
      clock.add(k.box(0.012, r * 0.5, 0.01, body, 0, r * 0.2, d * 0.41, false));
      clock.add(k.box(r * 0.4, 0.012, 0.01, body, r * 0.15, 0, d * 0.41, false));
      for (const sx of [-1, 1]) clock.add(ball(k, r * 0.28, k.solid("#c8ccd2", 0.3, 0.9), sx * r * 0.6, r * 0.85, 0, 1, 0.6, 0.8));
      clock.position.set(0, h / 2 + 0.03, 0);
      g.add(clock);
      for (const sx of [-1, 1]) g.add(k.cyl(0.02, 0.02, 0.08, body, sx * r * 0.55, 0.04, 0, 6));
    },
  },
  {
    id: "photo-frame", name: "Photo Frame", cat: "Bedroom accessories", w: 0.9, d: 0.3, h: 1.1, onTop: true,
    icon: '<rect x="5" y="4" width="14" height="16" rx="1"/><rect x="8" y="7" width="8" height="10"/><path d="M8 17l3-4 2 2 2-3"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const tilt = 0.2, panel = new k.THREE.Group();
      panel.add(k.box(w, h - 0.1, 0.05, k.wood, 0, 0, 0));
      panel.add(k.box(w - 0.14, h - 0.24, 0.02, k.solid("#f4f1ea", 0.8, 0), 0, 0, 0.03, false));
      panel.add(k.box(w - 0.26, h - 0.36, 0.01, k.solid("#7a9a8a", 0.8, 0), 0, 0.02, 0.04, false));
      panel.add(k.box(w - 0.26, (h - 0.36) * 0.4, 0.012, k.solid("#c9b27c", 0.8, 0), 0, -0.12, 0.042, false));
      panel.position.set(0, h / 2, -0.02);
      panel.rotation.x = -tilt;
      g.add(panel);
      g.add(bar(k, [0, h * 0.35, -0.04], [0, 0.02, -d / 2 + 0.02], 0.03, k.wood));
    },
  },
  {
    id: "jewelry-box", name: "Jewellery Box", cat: "Bedroom accessories", w: 1.0, d: 0.7, h: 0.5, onTop: true,
    icon: '<rect x="4" y="10" width="16" height="9" rx="1"/><path d="M4 10l2-5h12l2 5M12 10v3M10 14h4"/>',
    build(g, el, k) {
      const { w, d, h } = el;
      const gold = k.solid("#c9a24a", 0.3, 0.9), walnut = k.getMat("walnut");
      const base = h * 0.6;
      g.add(k.box(w, base, d, walnut, 0, base / 2, 0));
      g.add(k.soft(w, h - base, d, 0.08, walnut, 0, base + (h - base) / 2, 0));
      g.add(k.box(w + 0, 0.025, d, gold, 0, base, 0, false));
      g.add(k.box(0.12, 0.1, 0.03, gold, 0, base, d / 2 - 0.01, false));
      for (const sx of [-1, 1]) g.add(k.cyl(0.04, 0.04, 0.05, gold, sx * (w / 2 - 0.1), 0.025, d / 2 - 0.1, 8));
    },
  },
];
