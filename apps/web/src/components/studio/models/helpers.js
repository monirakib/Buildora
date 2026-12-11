/**
 * Small pieces the model files share: ways to place a mesh, a few shapes the
 * engine's own `box`, `cyl` and `soft` do not make, and the plan symbols.
 *
 * Every function that makes geometry takes `k`, the kit the engine hands each
 * model. It holds the engine's drawing helpers (`box`, `cyl`, `soft`, `solid`,
 * `shade`, `getMat`, `glow`) and `THREE`, so this folder never imports the
 * engine and a test can build a model with plain stand-ins.
 */

export const HALF_PI = Math.PI / 2;

/**
 * A number between 0 and 1 that depends only on `n`. Books, shoes and leaves use
 * it instead of Math.random so a model looks the same every time it is rebuilt,
 * which the studio does on every edit.
 */
export const rand = n => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Sets a mesh's rotation (radians about x, y, z) and hands it back, so it can sit inside `g.add(...)`. */
export const turn = (m, x = 0, y = 0, z = 0) => {
  m.rotation.set(x, y, z);
  return m;
};

/** A square-section bar from point `a` to point `b` (each [x, y, z]), `t` thick. */
export function bar(k, a, b, t, mat) {
  const { THREE } = k;
  const from = new THREE.Vector3(...a);
  const to = new THREE.Vector3(...b);
  const dir = to.clone().sub(from);
  const m = k.box(t, dir.length(), t, mat, 0, 0, 0, false);
  m.position.copy(from).add(to).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

/** A round rod from point `a` to point `b`, radius `r`. */
export function rod(k, a, b, r, mat, seg = 8) {
  const { THREE } = k;
  const from = new THREE.Vector3(...a);
  const to = new THREE.Vector3(...b);
  const dir = to.clone().sub(from);
  const m = k.cyl(r, r, dir.length(), mat, 0, 0, 0, seg);
  m.position.copy(from).add(to).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

function shadowed(m, x, y, z) {
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** A sphere, optionally squashed or stretched (`sx`, `sy`, `sz`). */
export function ball(k, r, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = shadowed(new k.THREE.Mesh(new k.THREE.SphereGeometry(r, 16, 12), mat), x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
}

/** A torus (a ring with a round section). Flat on the floor unless `upright` is set. */
export function ring(k, r, tube, mat, x = 0, y = 0, z = 0, upright = false) {
  const m = shadowed(new k.THREE.Mesh(new k.THREE.TorusGeometry(r, tube, 8, 28), mat), x, y, z);
  if (!upright) m.rotation.x = HALF_PI;
  return m;
}

/**
 * A round vessel turned from a profile: a list of [radius, height] pairs.
 *
 * List the outside going up, then the inside coming back down, and a cup, a
 * bowl or a pot comes out hollow with its inner wall facing the right way.
 */
export function lathe(k, mat, profile, x = 0, y = 0, z = 0, seg = 22) {
  const pts = profile.map(([r, h]) => new k.THREE.Vector2(r, h));
  return shadowed(new k.THREE.Mesh(new k.THREE.LatheGeometry(pts, seg), mat), x, y, z);
}

/**
 * A solid colour that shows from both sides, for thin shells such as wicker,
 * a lampshade or a net. Cached, because the studio rebuilds every model on
 * every edit and a new material each time would never be let go.
 */
const _twoSided = new Map();
export function twoSided(k, hex, rough = 0.9, metal = 0) {
  const key = hex + "|" + rough + "|" + metal;
  if (!_twoSided.has(key))
    _twoSided.set(key, new k.THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal, side: k.THREE.DoubleSide }));
  return _twoSided.get(key);
}

/**
 * Builds something round and lets the footprint be an oval: `build(group, r)`
 * draws as if the footprint were a circle of radius `r`, then the group is
 * stretched to the real depth.
 */
export function oval(k, w, d, build) {
  const s = new k.THREE.Group();
  build(s, w / 2);
  s.scale.z = d / w;
  return s;
}

/** Four legs, one at each corner, `inset` in from the edges. */
export function legs4(k, g, mat, w, d, height, r = 0.05, inset = 0.2, seg = 8) {
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      g.add(k.cyl(r, r * 0.8, height, mat, sx * (w / 2 - inset), height / 2, sz * (d / 2 - inset), seg));
}

/** A simple chair that faces +Z: seat, back and four legs. `s` is the seat's side. */
export function chair(k, s, seatY, frame, cushion, back = 1.4) {
  const g = new k.THREE.Group();
  g.add(k.box(s, 0.1, s, frame, 0, seatY, 0));
  if (cushion) g.add(k.soft(s - 0.12, 0.16, s - 0.12, 0.06, cushion, 0, seatY + 0.12, 0.02));
  g.add(k.box(s - 0.06, back, 0.1, frame, 0, seatY + back / 2 + 0.05, -s / 2 + 0.05));
  legs4(k, g, frame, s, s, seatY, 0.04, 0.08);
  return g;
}

/** Doors across the front of a cabinet. `z` is the front face; `y0`..`y1` the height they cover. */
export function fronts(k, g, { w, y0, y1, z, n, handle = true }) {
  const chrome = k.solid('#c8ccd2', 0.25, 0.9);
  const dw = w / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + dw * (i + 0.5);
    g.add(k.box(dw - 0.06, y1 - y0 - 0.06, 0.04, k.shade(0.1), x, (y0 + y1) / 2, z - 0.02, false));
    if (handle) {
      const side = i % 2 === 0 ? 1 : -1;
      g.add(k.box(0.035, Math.min(0.5, (y1 - y0) * 0.4), 0.05, chrome, x + side * (dw / 2 - 0.14), (y0 + y1) / 2, z - 0.025, false));
    }
  }
}

/** Drawer fronts in `rows` by `cols`, each with a knob. */
export function drawers(k, g, { w, y0, y1, z, rows, cols = 1 }) {
  const chrome = k.solid('#c8ccd2', 0.25, 0.9);
  const fw = w / cols;
  const fh = (y1 - y0) / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = -w / 2 + fw * (c + 0.5);
      const y = y0 + fh * (r + 0.5);
      g.add(k.box(fw - 0.06, fh - 0.06, 0.04, k.shade(0.1), x, y, z - 0.02, false));
      g.add(turn(k.cyl(0.04, 0.04, 0.07, chrome, x, y, z - 0.035, 10), HALF_PI));
    }
  }
}

// ── The plan symbols ──────────────────────────────────────────────
// Each draws one object seen from above, inside the box (x, y, w, h) centred
// on the origin of the drawing context `c`. `k` carries the engine's `rr` (a
// rounded rectangle path), `line` (fill, then stroke) and `S` (pixels per foot).

const outline = (k, x, y, w, h, r = 2) => {
  k.rr(x, y, w, h, r);
  k.line();
};

export const plan = {
  /** A plain rounded rectangle, which is what most things look like from above. */
  box: (c, x, y, w, h, k) => outline(k, x, y, w, h),
  /** A circle, or an oval if the footprint is not square. */
  round: (c, x, y, w, h, k) => {
    c.beginPath();
    c.ellipse(0, 0, w / 2, h / 2, 0, 0, 7);
    k.line();
  },
  /** A rectangle split into `n` doors side by side. */
  doors: n => (c, x, y, w, h, k) => {
    outline(k, x, y, w, h, 1);
    c.beginPath();
    for (let i = 1; i < n; i++) {
      c.moveTo(x + (w * i) / n, y + h * 0.15);
      c.lineTo(x + (w * i) / n, y + h);
    }
    c.stroke();
  },
  /** A rectangle with a bar across it, as a wall-hung item or a shelf is drawn. */
  shelf: (c, x, y, w, h, k) => {
    outline(k, x, y, w, h, 1);
    c.beginPath();
    c.moveTo(x, y + h * 0.5);
    c.lineTo(x + w, y + h * 0.5);
    c.stroke();
  },
  /** A rectangle with a smaller one inside, which is how a counter-top appliance reads. */
  inset: (c, x, y, w, h, k) => {
    outline(k, x, y, w, h, 2);
    k.rr(x + w * 0.2, y + h * 0.2, w * 0.6, h * 0.6, 2);
    c.stroke();
  },
  /** A circle with a smaller one inside it. */
  target: (c, x, y, w, h, k) => {
    c.beginPath();
    c.ellipse(0, 0, w / 2, h / 2, 0, 0, 7);
    k.line();
    c.beginPath();
    c.ellipse(0, 0, w * 0.28, h * 0.28, 0, 0, 7);
    c.stroke();
  },
};
