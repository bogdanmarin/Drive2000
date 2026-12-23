import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRoundelTexture, makeBlobShadowTexture } from './textures.js';
import { clamp, lerp } from './util.js';

// ---------------------------------------------------------------- materials
const paintCache = new Map();
function std(o) { return new THREE.MeshStandardMaterial(o); }

export function initCarMaterials(env) {
  const base = { envMap: env || null };
  const M = {
    chrome: std({ ...base, color: 0xdfe3e8, metalness: 1, roughness: 0.14, envMapIntensity: 1.3 }),
    glass: std({ ...base, color: 0x0f1c26, metalness: 0.85, roughness: 0.07, envMapIntensity: 1.5 }),
    dark: std({ ...base, color: 0x16181c, metalness: 0.25, roughness: 0.62 }),
    rubber: std({ ...base, color: 0x121316, metalness: 0.0, roughness: 0.95 }),
    tyre: std({ ...base, color: 0x18191c, metalness: 0.0, roughness: 0.93 }),
    rim: std({ ...base, color: 0xcdd1d6, metalness: 0.9, roughness: 0.24, envMapIntensity: 1.1 }),
    rimDark: std({ ...base, color: 0x2c2e33, metalness: 0.6, roughness: 0.4 }),
    light: std({ ...base, color: 0xfff4cf, emissive: 0xffe9a8, emissiveIntensity: 0.55, metalness: 0.1, roughness: 0.12 }),
    tail: std({ ...base, color: 0xc4121b, emissive: 0x9e0d14, emissiveIntensity: 0.85, metalness: 0.1, roughness: 0.2 }),
    amber: std({ ...base, color: 0xe08a1a, emissive: 0x7a4408, emissiveIntensity: 0.4, roughness: 0.3 }),
    interior: std({ ...base, color: 0x221f1d, roughness: 0.9, metalness: 0.0 }),
    leather: std({ ...base, color: 0x9a6a3c, roughness: 0.8, metalness: 0.0 }),
    wood: std({ ...base, color: 0x5b3a1e, roughness: 0.55, metalness: 0.05 }),
    white: std({ ...base, color: 0xece8dc, roughness: 0.5, metalness: 0.1 }),
    black: std({ ...base, color: 0x0d0e10, roughness: 0.5, metalness: 0.2 }),
  };
  return M;
}

export function paintMaterial(color, env, metal = 0.4, rough = 0.3) {
  const key = color + '|' + metal + '|' + rough;
  if (!paintCache.has(key)) {
    paintCache.set(key, std({ color, metalness: metal, roughness: rough, envMap: env || null, envMapIntensity: 1.05 }));
  }
  return paintCache.get(key);
}

// ---------------------------------------------------------------- geometry helpers
function sanitize(g) {
  const out = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(out.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') out.deleteAttribute(k);
  }
  if (!out.attributes.normal) out.computeVertexNormals();
  if (!out.attributes.uv) {
    const n = out.attributes.position.count;
    out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  }
  return out;
}
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
function mat4(px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(px, py, pz), _q, _s.set(sx, sy, sz));
}

class Bin {
  constructor() { this.map = new Map(); }
  add(geom, mat, matrix) {
    let g = sanitize(geom);
    if (matrix) g.applyMatrix4(matrix);
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
  }
  /** add a beam between two points (Vector3-ish arrays) */
  beam(a, b, w, h, mat) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz) || 0.001;
    const g = new THREE.BoxGeometry(len, h, w);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
    const m = new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(1, 1, 1));
    this.add(g, mat, m);
  }
  build(mats, opts = {}) {
    const grp = new THREE.Group();
    for (const [key, list] of this.map) {
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mats[key] || mats.paint);
      mesh.castShadow = !!opts.cast;
      mesh.receiveShadow = !!opts.receive;
      grp.add(mesh);
    }
    return grp;
  }
}

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** keys: [[u, wFrac, yb, yt], ...] sorted by u; returns {w,yb,yt} at u */
function sampleKeys(keys, u) {
  const n = keys.length;
  let i = 0;
  while (i < n - 2 && u > keys[i + 1][0]) i++;
  const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[Math.min(n - 1, i + 1)], k3 = keys[Math.min(n - 1, i + 2)];
  const span = k2[0] - k1[0] || 1e-5;
  const t = clamp((u - k1[0]) / span, 0, 1);
  const f = (j) => catmull(k0[j], k1[j], k2[j], k3[j], t);
  return { w: Math.max(0.05, f(1)), yb: f(2), yt: Math.max(f(2) + 0.12, f(3)) };
}

function loftBody(keys, L, W, square, nx = 30, segs = 18) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= nx; i++) {
    const u = -0.5 + i / nx;
    const k = sampleKeys(keys, u);
    const x = u * L;
    const w = k.w * W * 0.5;
    const yc = (k.yb + k.yt) / 2, h = Math.max(0.02, (k.yt - k.yb) / 2);
    const p = 2 / square;
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const sa = Math.sin(a), ca = Math.cos(a);
      const z = w * Math.sign(sa) * Math.pow(Math.abs(sa), p);
      const y = yc + h * Math.sign(ca) * Math.pow(Math.abs(ca), p);
      pos.push(x, y, z); uv.push(j / segs, i / nx);
    }
  }
  const row = segs + 1;
  for (let i = 0; i < nx; i++) for (let j = 0; j < segs; j++) {
    const a = i * row + j, b = a + row, c = b + 1, d = a + 1;
    idx.push(a, d, b, d, c, b);
  }
  // end caps
  for (const end of [0, nx]) {
    const k = sampleKeys(keys, -0.5 + end / nx);
    const cc = pos.length / 3;
    pos.push((-0.5 + end / nx) * L, (k.yb + k.yt) / 2, 0); uv.push(0.5, 0.5);
    for (let j = 0; j < segs; j++) {
      const a = end * row + j, b = a + 1;
      if (end === 0) idx.push(cc, a, b); else idx.push(cc, b, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- car specs
// body keys: [u, wFrac, yb, yt]  (u: -0.5 rear .. +0.5 front)
export const CAR_SPECS = [
  {
    id: 'aigle', name: 'Aigle 1600 Coupé', year: 1962, tag: 'Rounded GT · Ardennes',
    desc: 'A gentle, round-shouldered tourer. Soft springs, willing engine, and brakes you plan ahead for.',
    stats: { top: 182, accel: 10.2, grip: 1.02 },
    L: 4.15, W: 1.68, wheelR: 0.32, wheelW: 0.20, frontOver: 0.84, rearOver: 0.80,
    paint: 0x5d8ea8, accent: 0xf0e9d2, leather: 0xb98a58, num: 21, roundel: true,
    roof: 'closed', roofH: 0.44, roofSpan: [-0.25, 0.15], roofShape: [0.24, 0.56], square: 2.6, topFrac: 0.72,
    lights: 'round', bumper: 'chrome', wing: 'none', stripes: null, grille: 'front',
    keys: [[-0.5, 0.66, 0.48, 0.70], [-0.46, 0.84, 0.40, 0.79], [-0.34, 0.95, 0.31, 0.84], [-0.1, 1.0, 0.27, 0.86], [0.12, 1.0, 0.27, 0.85], [0.30, 0.96, 0.29, 0.82], [0.42, 0.88, 0.34, 0.75], [0.47, 0.78, 0.39, 0.68], [0.5, 0.6, 0.46, 0.58]],
  },
  {
    id: 'rivage', name: 'Rivage Barchetta', year: 1958, tag: 'Open roadster · Côte d’Azur',
    desc: 'No roof, no radio, no excuses. Light and lively, with a windscreen and a song from the exhaust.',
    stats: { top: 174, accel: 9.8, grip: 0.92 },
    L: 3.95, W: 1.62, wheelR: 0.31, wheelW: 0.19, frontOver: 0.80, rearOver: 0.76,
    paint: 0xb1262b, accent: 0xf1e8d0, leather: 0xc0905a, num: 8, roundel: true,
    roof: 'open', square: 2.5, topFrac: 0.75, windU: 0.10, windH: 0.30,
    lights: 'round', bumper: 'chrome', wing: 'none', stripes: null, grille: 'front',
    keys: [[-0.5, 0.60, 0.44, 0.74], [-0.46, 0.82, 0.36, 0.80], [-0.30, 0.96, 0.27, 0.83], [-0.05, 1.0, 0.24, 0.84], [0.16, 1.0, 0.24, 0.83], [0.32, 0.94, 0.27, 0.80], [0.43, 0.86, 0.32, 0.74], [0.475, 0.76, 0.37, 0.67], [0.5, 0.56, 0.44, 0.58]],
  },
  {
    id: 'gravelle', name: 'Gravelle 2000 Rallye', year: 1974, tag: 'Rally special · Haute-Loire',
    desc: 'Boxy, loud and unbothered by gravel. Short gears, big lamps and a wing you can see from the paddock.',
    stats: { top: 188, accel: 8.6, grip: 1.12 },
    L: 4.02, W: 1.70, wheelR: 0.33, wheelW: 0.21, frontOver: 0.80, rearOver: 0.72,
    paint: 0xf1eee4, accent: 0x1c4fa0, leather: 0x2a2a2e, num: 7, roundel: true,
    roof: 'closed', roofH: 0.47, roofSpan: [-0.32, 0.22], roofShape: [0.12, 0.86], square: 3.6, topFrac: 0.80,
    lights: 'round', bumper: 'dark', wing: 'roof', stripes: { color: 0x1c4fa0, style: 'side' }, grille: 'front', rally: true,
    keys: [[-0.5, 0.74, 0.44, 0.78], [-0.47, 0.90, 0.34, 0.86], [-0.32, 0.99, 0.27, 0.90], [-0.05, 1.0, 0.25, 0.90], [0.15, 1.0, 0.25, 0.89], [0.32, 0.98, 0.27, 0.87], [0.44, 0.92, 0.31, 0.82], [0.48, 0.84, 0.36, 0.74], [0.5, 0.68, 0.42, 0.66]],
  },
  {
    id: 'corvane', name: 'Corvane 2700 RS', year: 1973, tag: 'Ducktail homologation · Stuttgart hills',
    desc: 'Rear engine, air-cooled flat-six bark and a ducktail that presses the tail down over crests.',
    stats: { top: 214, accel: 6.3, grip: 1.0 },
    L: 4.26, W: 1.74, wheelR: 0.325, wheelW: 0.25, frontOver: 0.92, rearOver: 0.76,
    paint: 0xe0691b, accent: 0x18181c, leather: 0x22222a, num: 27, roundel: true,
    roof: 'closed', roofH: 0.43, roofSpan: [-0.26, 0.13], roofShape: [0.16, 0.52], square: 2.7, topFrac: 0.70,
    lights: 'round', bumper: 'dark', wing: 'ducktail', stripes: null, grille: 'rear', flared: true,
    keys: [[-0.5, 0.66, 0.44, 0.72], [-0.46, 0.86, 0.36, 0.80], [-0.30, 0.98, 0.27, 0.86], [-0.12, 1.0, 0.24, 0.87], [0.10, 1.0, 0.24, 0.85], [0.28, 0.96, 0.26, 0.80], [0.42, 0.88, 0.30, 0.73], [0.47, 0.78, 0.35, 0.65], [0.5, 0.6, 0.42, 0.55]],
  },
  {
    id: 'ventose', name: 'Ventôse 3000 Turbo', year: 1982, tag: 'Whale-tail widebody · Alsace',
    desc: 'Wide hips, a huge whale-tail and a turbo that arrives like a thunderclap. Plant it early, then hang on.',
    stats: { top: 228, accel: 5.7, grip: 1.04 },
    L: 4.30, W: 1.86, wheelR: 0.34, wheelW: 0.30, frontOver: 0.88, rearOver: 0.72,
    paint: 0xc7ccd2, accent: 0x1b1d22, leather: 0x26242a, num: 4, roundel: true,
    roof: 'closed', roofH: 0.45, roofSpan: [-0.28, 0.11], roofShape: [0.18, 0.52], square: 2.8, topFrac: 0.72,
    lights: 'round', bumper: 'dark', wing: 'whale', stripes: null, grille: 'rear', flared: true, wide: true,
    keys: [[-0.5, 0.72, 0.42, 0.78], [-0.46, 0.92, 0.34, 0.86], [-0.30, 1.0, 0.26, 0.90], [-0.10, 1.0, 0.24, 0.90], [0.10, 0.98, 0.24, 0.86], [0.28, 0.92, 0.26, 0.79], [0.42, 0.84, 0.30, 0.70], [0.47, 0.74, 0.35, 0.62], [0.5, 0.56, 0.42, 0.53]],
  },
  {
    id: 'lumen', name: 'Lumen 3300 GT', year: 1968, tag: 'Front-engine transaxle · Kent',
    desc: 'A long bonnet, a tight cabin and a balanced transaxle. Fast sweepers are its natural habitat.',
    stats: { top: 220, accel: 6.7, grip: 0.98 },
    L: 4.44, W: 1.72, wheelR: 0.32, wheelW: 0.22, frontOver: 1.04, rearOver: 0.74,
    paint: 0x1e4a37, accent: 0xd8b248, leather: 0xa8753f, num: 33, roundel: true,
    roof: 'closed', roofH: 0.41, roofSpan: [-0.28, 0.04], roofShape: [0.24, 0.56], square: 2.7, topFrac: 0.70,
    lights: 'round', bumper: 'chrome', wing: 'lip', stripes: { color: 0xd8b248, style: 'centre' }, grille: 'front', vents: true,
    keys: [[-0.5, 0.64, 0.44, 0.74], [-0.46, 0.84, 0.36, 0.82], [-0.32, 0.96, 0.28, 0.86], [-0.1, 1.0, 0.25, 0.87], [0.10, 1.0, 0.25, 0.86], [0.28, 0.95, 0.27, 0.81], [0.42, 0.86, 0.31, 0.73], [0.47, 0.74, 0.36, 0.65], [0.5, 0.56, 0.42, 0.56]],
  },
  {
    id: 'boreal', name: 'Boréal V10', year: 1991, tag: 'AWD supercar · Jura',
    desc: 'A wedge with four driven wheels. Enormous grip, instant launch, and a top end that keeps pulling.',
    stats: { top: 242, accel: 5.0, grip: 1.18 },
    L: 4.30, W: 1.96, wheelR: 0.335, wheelW: 0.29, frontOver: 0.90, rearOver: 0.80,
    paint: 0x1c3f8e, accent: 0xd9dee4, leather: 0x1e1e24, num: 1, roundel: true,
    roof: 'closed', roofH: 0.38, roofSpan: [-0.27, 0.02], roofShape: [0.22, 0.50], square: 3.2, topFrac: 0.64,
    lights: 'rect', bumper: 'dark', wing: 'low', stripes: null, grille: 'front', vents: true, sideIntake: true, wide: true,
    keys: [[-0.5, 0.78, 0.40, 0.74], [-0.46, 0.95, 0.32, 0.80], [-0.30, 1.0, 0.24, 0.83], [-0.08, 1.0, 0.22, 0.82], [0.12, 0.98, 0.22, 0.76], [0.30, 0.94, 0.23, 0.68], [0.43, 0.88, 0.26, 0.60], [0.48, 0.78, 0.31, 0.52], [0.5, 0.58, 0.38, 0.44]],
  },
  {
    id: 'meridien', name: 'Méridien 24', year: 1996, tag: 'Modern classic · Provence',
    desc: 'Nineties GT proportions with a race-bred flat crank. Quick, friendly and happy to rev to the moon.',
    stats: { top: 236, accel: 5.4, grip: 1.08 },
    L: 4.36, W: 1.84, wheelR: 0.33, wheelW: 0.26, frontOver: 0.90, rearOver: 0.76,
    paint: 0xa51f2a, accent: 0xf0ead8, leather: 0x26221f, num: 24, roundel: true,
    roof: 'closed', roofH: 0.43, roofSpan: [-0.30, 0.13], roofShape: [0.20, 0.58], square: 3.0, topFrac: 0.68,
    lights: 'rect', bumper: 'dark', wing: 'low', stripes: { color: 0xf0ead8, style: 'centre' }, grille: 'front', vents: true,
    keys: [[-0.5, 0.72, 0.42, 0.78], [-0.46, 0.90, 0.34, 0.85], [-0.32, 0.99, 0.26, 0.89], [-0.08, 1.0, 0.24, 0.88], [0.12, 0.99, 0.24, 0.83], [0.30, 0.94, 0.26, 0.75], [0.43, 0.86, 0.29, 0.67], [0.48, 0.76, 0.34, 0.58], [0.5, 0.58, 0.40, 0.50]],
  },
];

// AI liveries
export const AI_SPECS = [
  { base: 'gravelle', paint: 0xe6bd2a, accent: 0x1a1a1e, num: 5, name: 'Gravelle 2000 Rallye', liver: 'Écurie Soleil' },
  { base: 'ventose', paint: 0x2c5fa8, accent: 0xf0ece0, num: 4, name: 'Ventôse 3000 Turbo', liver: 'Écurie Bleu Normand' },
  { base: 'lumen', paint: 0xb0251f, accent: 0xf0e8d0, num: 12, name: 'Lumen 3300 GT', liver: 'Écurie Rouge' },
  { base: 'meridien', paint: 0x1f8a7a, accent: 0xf0ead8, num: 3, name: 'Méridien 24', liver: 'Écurie Émeraude' },
];
export function aiSpec(i) {
  const a = AI_SPECS[i % AI_SPECS.length];
  const base = CAR_SPECS.find(s => s.id === a.base) || CAR_SPECS[0];
  return { ...base, id: base.id + '_ai' + i, paint: a.paint, accent: a.accent, num: a.num, aiName: a.name, liver: a.liver };
}

// ---------------------------------------------------------------- wheels
function buildWheel(r, w, mats, rimMat) {
  const spin = new THREE.Group();
  const parts = [], pm = [];
  const tyre = new THREE.CylinderGeometry(r, r, w, 24, 1);
  tyre.rotateX(Math.PI / 2);
  parts.push(sanitize(tyre)); pm.push(mats.tyre);
  const rim = new THREE.CylinderGeometry(r * 0.64, r * 0.64, w + 0.012, 18);
  rim.rotateX(Math.PI / 2);
  parts.push(sanitize(rim)); pm.push(rimMat || mats.rim);
  const hub = new THREE.CylinderGeometry(r * 0.2, r * 0.2, w + 0.04, 12);
  hub.rotateX(Math.PI / 2);
  parts.push(sanitize(hub)); pm.push(mats.rimDark);
  // five spokes on both faces
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const sp = new THREE.BoxGeometry(r * 1.18, r * 0.13, 0.024);
      sp.rotateZ((i / 5) * Math.PI);
      sp.translate(0, 0, side * (w / 2 + 0.004));
      parts.push(sanitize(sp)); pm.push(rimMat || mats.rim);
    }
  }
  const merged = mergeGeometries(parts, true);
  const mesh = new THREE.Mesh(merged, pm);
  mesh.castShadow = true;
  spin.add(mesh);
  return spin;
}

// ---------------------------------------------------------------- main car builder
export function buildCar(spec, mats, opts = {}) {
  const { L, W } = spec;
  const wheelR = spec.wheelR, wheelW = spec.wheelW;
  const wheelBase = L - spec.frontOver - spec.rearOver;
  const xf = L / 2 - spec.frontOver, xr = -L / 2 + spec.rearOver;
  const trackZ = W / 2 - 0.015 - wheelW / 2;
  const keys = spec.keys;
  const bodyAt = (u) => sampleKeys(keys, u);
  const beltAt = (x) => bodyAt(x / L).yt;
  const halfWAt = (x) => bodyAt(x / L).w * W * 0.5;

  const cm = {
    ...mats,
    paint: paintMaterial(spec.paint, opts.env, 0.42, 0.3),
    accent: paintMaterial(spec.accent, opts.env, 0.35, 0.35),
    leather: std({ color: spec.leather || 0x9a6a3c, roughness: 0.78, metalness: 0.0, envMap: opts.env || null }),
  };
  const roundelMat = new THREE.MeshLambertMaterial({
    map: makeRoundelTexture(spec.num, '#' + new THREE.Color(spec.paint).getHexString()),
    transparent: true, alphaTest: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  });
  cm.roundel = roundelMat;

  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);
  const B = new Bin();

  // ---- lower body shell
  const bodyGeom = loftBody(keys, L, W, spec.square || 2.7, 32, 20);
  B.add(bodyGeom, 'paint');

  // ---- greenhouse / windscreen
  let roofTopY = beltAt(0) + 0.1;
  if (spec.roof === 'closed') {
    const [uR, uF] = spec.roofSpan;
    const [ra, rb] = spec.roofShape;
    const hR = spec.roofH;
    const NX = 16, K = 12;
    const pos = [], uv = [], idx = [], matOfQuad = [];
    const shape = (t) => {
      const up = THREE.MathUtils.smoothstep(t, 0, ra);
      const dn = 1 - THREE.MathUtils.smoothstep(t, rb, 1);
      return up * dn;
    };
    const ring = (t) => {
      const u = lerp(uR, uF, t);
      const x = u * L;
      const k = bodyAt(u);
      const wB = k.w * W * 0.5 * 0.91;
      const yB = k.yt - 0.015;
      const h = hR * shape(t);
      const pts = [];
      for (let j = 0; j <= K; j++) {
        const phi = (j / K) * Math.PI;
        const c = -Math.cos(phi), sn = Math.sin(phi);
        const z = wB * c * (0.72 + 0.28 * Math.abs(c));
        const y = yB + h * Math.pow(sn, 0.62);
        pts.push([x, y, z]);
      }
      return { pts, x, yB, wB, h, k };
    };
    const rings = [];
    for (let i = 0; i <= NX; i++) {
      const t = i / NX;
      const r = ring(t);
      rings.push(r);
      for (const p of r.pts) { pos.push(p[0], p[1], p[2]); uv.push(0.5, t); }
    }
    const row = K + 1;
    for (let i = 0; i < NX; i++) for (let j = 0; j < K; j++) {
      const a = i * row + j, b = a + row, c = b + 1, d = a + 1;
      idx.push(a, d, b, d, c, b);
      const endRow = (i === 0 || i === NX - 1);
      const sideGlass = (j <= 2 || j >= K - 3);
      matOfQuad.push(endRow || sideGlass ? 1 : 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // split into paint and glass groups via index groups
    const gi = g.index.array;
    const paintIdx = [], glassIdx = [];
    for (let q = 0; q < matOfQuad.length; q++) {
      const six = [gi[q * 6], gi[q * 6 + 1], gi[q * 6 + 2], gi[q * 6 + 3], gi[q * 6 + 4], gi[q * 6 + 5]];
      (matOfQuad[q] ? glassIdx : paintIdx).push(...six);
    }
    g.setIndex([...paintIdx, ...glassIdx]);
    g.clearGroups();
    g.addGroup(0, paintIdx.length, 0);
    g.addGroup(paintIdx.length, glassIdx.length, 1);
    g.computeVertexNormals();
    const gh = new THREE.Mesh(sanitize(g), [cm.paint, cm.glass]);
    gh.castShadow = true;
    bodyGroup.add(gh); // keep multi-material greenhouse separate

    // pillars, rails, headers
    const tA = shape(ra) > 0.2 ? ra : 0.22, tB = rb;
    const at = (t) => { const r = ring(t); const jp = 3; return { x: r.x, yB: r.yB, yTop: r.yB + r.h, zTop: r.pts[jp][2], zBase: r.pts[0][2] }; };
    const p0 = at(0), pA = at(tA), pB = at(tB), p1 = at(1);
    for (const sgn of [-1, 1]) {
      B.beam([p1.x, p1.yB, sgn * Math.abs(p1.zBase)], [pB.x, pB.yTop, sgn * Math.abs(pB.zTop)], 0.06, 0.07, 'paint');
      B.beam([p0.x, p0.yB, sgn * Math.abs(p0.zBase)], [pA.x, pA.yTop, sgn * Math.abs(pA.zTop)], 0.07, 0.08, 'paint');
      B.beam([pA.x, pA.yTop, sgn * Math.abs(pA.zTop)], [pB.x, pB.yTop, sgn * Math.abs(pB.zTop)], 0.055, 0.06, 'paint');
      if (spec.pillarB !== false) {
        const pm = at(0.5);
        B.beam([pm.x, pm.yB, sgn * Math.abs(pm.zBase)], [pm.x, pm.yTop - 0.02, sgn * Math.abs(pm.zTop) * 1.03], 0.05, 0.07, 'paint');
      }
    }
    B.beam([pB.x, pB.yTop, -Math.abs(pB.zTop)], [pB.x, pB.yTop, Math.abs(pB.zTop)], 0.06, 0.06, 'paint');
    B.beam([pA.x, pA.yTop, -Math.abs(pA.zTop)], [pA.x, pA.yTop, Math.abs(pA.zTop)], 0.06, 0.06, 'paint');
    roofTopY = pA.yTop;
    spec._roof = { xA: pA.x, xB: pB.x, y: pA.yTop, zW: Math.abs(pA.zTop), xRear: p0.x, xFront: p1.x, yRear: p0.yB + 0.02 };
  } else if (spec.roof === 'open') {
    // windscreen with chrome frame
    const uW = spec.windU, xW = uW * L;
    const k = bodyAt(uW);
    const wS = k.w * W * 0.5 * 0.80, hS = spec.windH || 0.3, y0 = k.yt - 0.03;
    const tilt = 0.42; // rake
    const yT = y0 + hS * Math.cos(tilt), xT = xW - hS * Math.sin(tilt);
    const g = new THREE.BufferGeometry();
    const v = [
      xW, y0, -wS, xW, y0, wS, xT, yT, wS * 0.92, xT, yT, -wS * 0.92,
    ];
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    const gm = new THREE.Mesh(sanitize(g), cm.glass);
    gm.material = cm.glass.clone(); gm.material.side = THREE.DoubleSide;
    bodyGroup.add(gm);
    // frame
    B.beam([xW, y0, -wS], [xT, yT, -wS * 0.92], 0.035, 0.035, 'chrome');
    B.beam([xW, y0, wS], [xT, yT, wS * 0.92], 0.035, 0.035, 'chrome');
    B.beam([xT, yT, -wS * 0.92], [xT, yT, wS * 0.92], 0.035, 0.035, 'chrome');
    B.beam([xW, y0, -wS], [xW, y0, wS], 0.035, 0.035, 'chrome');
    // cockpit tub
    B.add(new THREE.BoxGeometry(L * 0.42, 0.10, W * 0.74), 'interior', mat4(-0.10 * L, k.yt - 0.10, 0));
    // seats
    for (const sgn of [-1, 1]) {
      const zc = sgn * W * 0.21;
      B.add(new THREE.BoxGeometry(0.56, 0.14, 0.46), 'leather', mat4(-0.10 * L, k.yt - 0.01, zc));
      B.add(new THREE.BoxGeometry(0.14, 0.52, 0.46), 'leather', mat4(-0.24 * L, k.yt + 0.22, zc, 0, 0, 0.20));
      B.add(new THREE.BoxGeometry(0.15, 0.18, 0.26), 'leather', mat4(-0.275 * L, k.yt + 0.50, zc, 0, 0, 0.20));
      B.beam([-0.27 * L, k.yt + 0.30, zc - 0.2], [-0.27 * L, k.yt + 0.30, zc + 0.2], 0.035, 0.035, 'chrome');
    }
    // dashboard + wheel
    B.add(new THREE.BoxGeometry(0.20, 0.20, W * 0.74), 'interior', mat4(uW * L - 0.28, k.yt + 0.02, 0));
    B.add(new THREE.BoxGeometry(0.03, 0.05, W * 0.6), 'wood', mat4(uW * L - 0.385, k.yt + 0.07, 0));
    const sw = new THREE.TorusGeometry(0.165, 0.022, 8, 20);
    B.add(sw, 'wood', mat4(uW * L - 0.52, k.yt + 0.12, -W * 0.21, 0, Math.PI / 2, 0.5));
    B.beam([uW * L - 0.52, k.yt + 0.12, -W * 0.21], [uW * L - 0.36, k.yt + 0.04, -W * 0.21], 0.04, 0.04, 'dark');
    // rear tonneau
    const kB = bodyAt(-0.40);
    B.add(new THREE.BoxGeometry(L * 0.14, 0.10, W * 0.80), 'leather', mat4(-0.40 * L, kB.yt - 0.03, 0));
    roofTopY = yT;
  }

  // ---- wheel arches / flares
  const bodySideAt = (x) => halfWAt(x);
  for (const [xw, front] of [[xf, true], [xr, false]]) {
    const wb = bodySideAt(xw);
    const flareR = wheelR + (spec.flared ? 0.105 : 0.085);
    const tube = spec.wide ? 0.07 : 0.055;
    for (const sgn of [-1, 1]) {
      const zf = sgn * (W / 2 - 0.045);
      // dark arch disc behind wheel
      const disc = new THREE.CircleGeometry(wheelR + 0.075, 18);
      const mm = new THREE.Matrix4().compose(new THREE.Vector3(xw, wheelR, sgn * (wb + 0.004)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, sgn > 0 ? 0 : Math.PI, 0)), new THREE.Vector3(1, 1, 1));
      B.add(disc, 'dark', mm);
      // fender lip arc
      const arc = new THREE.TorusGeometry(flareR, tube, 7, 16, Math.PI * 1.12);
      const am = new THREE.Matrix4().compose(new THREE.Vector3(xw, wheelR, zf), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.06 * Math.PI)), new THREE.Vector3(1, 1, 1));
      B.add(arc, 'paint', am);
    }
  }

  // ---- lights
  const nose = bodyAt(0.44);
  const noseX = 0.44 * L;
  const lightY = nose.yt - 0.16;
  const lightZ = nose.w * W * 0.5 * 0.66;
  for (const sgn of [-1, 1]) {
    if (spec.lights === 'round') {
      const r = spec.rally ? 0.115 : 0.105;
      const lens = new THREE.CylinderGeometry(r, r, 0.07, 18); lens.rotateZ(Math.PI / 2);
      B.add(lens, 'light', mat4(noseX - 0.005, lightY, sgn * lightZ, 0, 0, -0.06));
      const rimT = new THREE.TorusGeometry(r + 0.012, 0.024, 6, 18); rimT.rotateY(Math.PI / 2);
      B.add(rimT, 'chrome', mat4(noseX + 0.035, lightY, sgn * lightZ, 0, 0, -0.06));
    } else {
      B.add(new THREE.BoxGeometry(0.06, 0.115, 0.34), 'light', mat4(noseX + 0.005, lightY, sgn * lightZ, 0.0, -sgn * 0.28, 0));
      B.add(new THREE.BoxGeometry(0.075, 0.15, 0.39), 'dark', mat4(noseX - 0.015, lightY, sgn * lightZ, 0.0, -sgn * 0.28, 0));
    }
  }
  // indicators
  for (const sgn of [-1, 1]) B.add(new THREE.BoxGeometry(0.05, 0.05, 0.12), 'amber', mat4(noseX - 0.01, lightY - 0.14, sgn * (lightZ + 0.14)));

  // ---- grille
  const frontU = 0.468, fk = bodyAt(frontU), fx = frontU * L;
  if (spec.grille === 'front' || spec.grille === 'rear') {
    const gy = (fk.yt + fk.yb) / 2 - 0.02, gw = fk.w * W * 0.5 * 1.0;
    if (spec.grille === 'front') {
      B.add(new THREE.BoxGeometry(0.06, 0.15, gw * 1.05), 'dark', mat4(fx - 0.01, gy, 0));
      for (let i = -1; i <= 1; i++) B.add(new THREE.BoxGeometry(0.075, 0.018, gw * 1.05), 'chrome', mat4(fx, gy + i * 0.045, 0));
    }
    if (spec.grille === 'rear') {
      // louvres on rear deck (engine cover)
      const uu = -0.36;
      for (let i = 0; i < 6; i++) {
        const u = uu - i * 0.017;
        const k = bodyAt(u), x = u * L;
        B.add(new THREE.BoxGeometry(0.028, 0.02, k.w * W * 0.5 * 0.82), 'dark', mat4(x, k.yt + 0.004, 0, 0, 0, -0.12));
      }
    }
  }
  // hood vents
  if (spec.vents) {
    for (const sgn of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const u = 0.22 + i * 0.03, k = bodyAt(u);
        B.add(new THREE.BoxGeometry(0.022, 0.018, 0.20), 'dark', mat4(u * L, k.yt - 0.002 + (0.035 - i * 0.008), sgn * W * 0.22, 0, 0, 0.2));
      }
    }
  }
  // side intakes (Boréal)
  if (spec.sideIntake) {
    for (const sgn of [-1, 1]) {
      const x = -0.12 * L, w = halfWAt(x);
      B.add(new THREE.BoxGeometry(0.42, 0.20, 0.05), 'dark', mat4(x, 0.56, sgn * (w + 0.012), 0, 0, 0.1));
    }
  }

  // ---- bumpers
  const bumpY = (u) => bodyAt(u).yb + 0.09;
  if (spec.bumper === 'chrome') {
    for (const end of [1, -1]) {
      const u = end * 0.487, k = bodyAt(u), x = end * (Math.abs(u) * L) - end * 0.03;
      const bw = k.w * W * 0.5 * 2.0 * 0.96;
      const by = end > 0 ? bumpY(0.48) + 0.02 : bumpY(-0.48) + 0.05;
      B.add(new THREE.BoxGeometry(0.11, 0.10, bw), 'chrome', mat4(x, by, 0));
      for (const sgn of [-1, 1]) B.add(new THREE.BoxGeometry(0.12, 0.17, 0.055), 'chrome', mat4(x, by + 0.015, sgn * bw * 0.28));
    }
  } else {
    // dark body-colour / rubber bumpers
    for (const end of [1, -1]) {
      const u = end * 0.48, k = bodyAt(u), x = end * (Math.abs(u) * L) - end * 0.04;
      const bw = k.w * W * 0.5 * 2.0 * 0.94;
      const by = end > 0 ? bumpY(0.48) + 0.02 : bumpY(-0.48) + 0.04;
      B.add(new THREE.BoxGeometry(0.10, 0.13, bw), spec.bumper === 'dark' ? 'dark' : 'paint', mat4(x, by, 0));
    }
  }

  // ---- tail lights
  const tailK = bodyAt(-0.462), tx = -0.468 * L;
  for (const sgn of [-1, 1]) {
    const tz = sgn * tailK.w * W * 0.5 * 0.66;
    const ty = tailK.yt - 0.13;
    if (spec.lights === 'round') {
      const tl = new THREE.CylinderGeometry(0.075, 0.075, 0.06, 14); tl.rotateZ(Math.PI / 2);
      B.add(tl, 'tail', mat4(tx, ty, tz));
      const tr = new THREE.TorusGeometry(0.082, 0.018, 6, 14); tr.rotateY(Math.PI / 2);
      B.add(tr, 'chrome', mat4(tx - 0.03, ty, tz));
    } else {
      B.add(new THREE.BoxGeometry(0.055, 0.14, 0.36), 'tail', mat4(tx - 0.005, ty, sgn * tailK.w * W * 0.5 * 0.56, 0, sgn * 0.25, 0));
    }
  }
  // exhausts
  for (const sgn of spec.wide ? [-1, 1] : [-0.55, 0.55]) {
    const ez = sgn * W * 0.24;
    const ex = new THREE.CylinderGeometry(0.042, 0.046, 0.26, 12); ex.rotateZ(Math.PI / 2);
    B.add(ex, 'chrome', mat4(-L / 2 + 0.03, 0.215, ez));
  }

  // ---- mirrors
  const mirU = spec.roof === 'closed' ? spec.roofSpan[1] - 0.02 : 0.06;
  const mk = bodyAt(mirU), mx = mirU * L - 0.08;
  for (const sgn of [-1, 1]) {
    const mz = sgn * (mk.w * W * 0.5 + 0.10);
    B.add(new THREE.BoxGeometry(0.075, 0.075, 0.16), 'paint', mat4(mx, mk.yt + 0.10, mz));
    B.add(new THREE.BoxGeometry(0.03, 0.03, 0.10), 'chrome', mat4(mx, mk.yt + 0.055, mz - sgn * 0.07));
  }

  // ---- door handles + seams + trim
  for (const sgn of [-1, 1]) {
    const uH = 0.01, kH = bodyAt(uH);
    B.add(new THREE.BoxGeometry(0.13, 0.028, 0.03), 'chrome', mat4(uH * L, kH.yt - 0.13, sgn * (kH.w * W * 0.5 + 0.006)));
    for (const uS of [-0.24, 0.17]) {
      const kS = bodyAt(uS);
      B.add(new THREE.BoxGeometry(0.012, 0.44, 0.012), 'dark', mat4(uS * L, (kS.yt + kS.yb) / 2, sgn * (kS.w * W * 0.5 + 0.004)));
    }
    if (spec.stripes?.style === 'side') {
      // two-tone side band
      const pts = [[-0.46, 0.60], [-0.25, 0.62], [0.0, 0.63], [0.25, 0.60], [0.44, 0.56]];
      for (let i = 0; i < pts.length - 1; i++) {
        const [ua, ya] = pts[i], [ub, yb2] = pts[i + 1];
        const wa = bodyAt(ua).w * W * 0.5, wb = bodyAt(ub).w * W * 0.5;
        B.beam([ua * L, ya + 0.07, sgn * (wa + 0.006)], [ub * L, yb2 + 0.07, sgn * (wb + 0.006)], 0.016, 0.10, 'accent');
      }
    }
    if (spec.roundel) {
      const uR = -0.05, kR = bodyAt(uR);
      const disc = new THREE.CircleGeometry(0.21, 24);
      const mR = mat4(uR * L, (kR.yt + kR.yb) / 2 + 0.07, sgn * (kR.w * W * 0.5 + 0.014), 0, sgn > 0 ? 0 : Math.PI, 0);
      B.add(disc, 'roundel', mR);
    }
  }
  // centre racing stripes
  if (spec.stripes?.style === 'centre') {
    for (const sgn of [-1, 1]) {
      const z = sgn * 0.13;
      for (let u = 0.02; u < 0.45; u += 0.04) {
        const kA = bodyAt(u), kB = bodyAt(u + 0.04);
        B.beam([u * L, kA.yt + 0.008, z], [(u + 0.04) * L, kB.yt + 0.008, z], 0.10, 0.018, 'accent');
      }
      for (let u = -0.46; u < -0.30; u += 0.04) {
        const kA = bodyAt(u), kB = bodyAt(u + 0.04);
        B.beam([u * L, kA.yt + 0.008, z], [(u + 0.04) * L, kB.yt + 0.008, z], 0.10, 0.018, 'accent');
      }
      if (spec._roof) B.add(new THREE.BoxGeometry(spec._roof.xB - spec._roof.xA + 0.3, 0.02, 0.10), 'accent', mat4((spec._roof.xA + spec._roof.xB) / 2, spec._roof.y + 0.022, z));
    }
  }

  // ---- wings / spoilers
  if (spec.wing === 'ducktail') {
    const k = bodyAt(-0.455);
    B.add(new THREE.BoxGeometry(0.30, 0.055, k.w * W * 0.5 * 1.55), 'paint', mat4(-0.445 * L, k.yt + 0.075, 0, 0, 0, 0.36));
    B.add(new THREE.BoxGeometry(0.18, 0.05, k.w * W * 0.5 * 1.3), 'dark', mat4(-0.43 * L, k.yt + 0.02, 0, 0, 0, 0.2));
  } else if (spec.wing === 'whale') {
    const k = bodyAt(-0.40);
    const wW = W * 0.96;
    B.add(new THREE.BoxGeometry(0.34, 0.075, wW * 0.82), 'rubber', mat4(-0.405 * L, k.yt + 0.055, 0, 0, 0, 0.08));
    B.add(new THREE.BoxGeometry(0.42, 0.055, wW), 'paint', mat4(-0.455 * L, k.yt + 0.235, 0, 0, 0, 0.12));
    for (const sgn of [-1, 1]) {
      B.add(new THREE.BoxGeometry(0.46, 0.21, 0.045), 'paint', mat4(-0.455 * L, k.yt + 0.22, sgn * wW * 0.5, 0, 0, 0.12));
      B.add(new THREE.BoxGeometry(0.22, 0.10, 0.07), 'rubber', mat4(-0.42 * L, k.yt + 0.13, sgn * wW * 0.28));
    }
  } else if (spec.wing === 'roof' && spec._roof) {
    const r = spec._roof;
    const xw = r.xA - 0.02, yw = r.y + 0.075;
    B.add(new THREE.BoxGeometry(0.24, 0.045, r.zW * 2.12), 'accent', mat4(xw, yw, 0, 0, 0, -0.10));
    for (const sgn of [-1, 1]) B.add(new THREE.BoxGeometry(0.17, 0.075, 0.035), 'dark', mat4(xw + 0.02, r.y + 0.035, sgn * r.zW * 0.72));
  } else if (spec.wing === 'low') {
    const k = bodyAt(-0.445);
    const wW = W * 0.86;
    B.add(new THREE.BoxGeometry(0.24, 0.045, wW), 'paint', mat4(-0.455 * L, k.yt + 0.16, 0, 0, 0, 0.10));
    B.add(new THREE.BoxGeometry(0.28, 0.035, wW + 0.03), 'dark', mat4(-0.47 * L, k.yt + 0.16, 0, 0, 0, 0.10));
    for (const sgn of [-1, 1]) B.add(new THREE.BoxGeometry(0.16, 0.15, 0.045), 'dark', mat4(-0.435 * L, k.yt + 0.085, sgn * wW * 0.32));
  } else if (spec.wing === 'lip') {
    const k = bodyAt(-0.475);
    B.add(new THREE.BoxGeometry(0.16, 0.05, k.w * W * 0.5 * 1.5), 'paint', mat4(-0.478 * L, k.yt + 0.035, 0, 0, 0, 0.28));
  }

  // rally extras: roof lamp pod, mudflaps, bonnet stripes
  if (spec.rally) {
    const r = spec._roof;
    const xl = r.xFront - 0.12, yl = r.yRear + 0.08;
    B.add(new THREE.BoxGeometry(0.09, 0.07, r.zW * 1.8), 'black', mat4(xl, yl + 0.02, 0));
    for (let i = -2; i <= 2; i++) {
      const lamp = new THREE.CylinderGeometry(0.085, 0.085, 0.09, 14); lamp.rotateZ(Math.PI / 2);
      B.add(lamp, 'black', mat4(xl + 0.05, yl + 0.10, i * 0.24));
      const lens = new THREE.CylinderGeometry(0.072, 0.072, 0.02, 14); lens.rotateZ(Math.PI / 2);
      B.add(lens, 'light', mat4(xl + 0.10, yl + 0.10, i * 0.24));
    }
    for (const xw of [xf, xr]) for (const sgn of [-1, 1]) {
      B.add(new THREE.BoxGeometry(0.03, 0.24, wheelW * 1.15), 'black', mat4(xw - (xw === xf ? 0.36 : -0.38), 0.20, sgn * trackZ, 0, 0, 0));
    }
    for (const sgn of [-1, 1]) {
      for (let u = 0.20; u < 0.46; u += 0.04) {
        const kA = bodyAt(u), kB = bodyAt(u + 0.04);
        B.beam([u * L, kA.yt + 0.008, sgn * 0.17], [(u + 0.04) * L, kB.yt + 0.008, sgn * 0.17], 0.12, 0.02, 'accent');
      }
    }
  }

  // hood roundel
  if (spec.roundel) {
    const u = 0.30, k = bodyAt(u);
    const disc = new THREE.CircleGeometry(0.19, 24);
    B.add(disc, 'roundel', mat4(u * L, k.yt + 0.024, 0, -Math.PI / 2 + 0.08, 0, 0));
  }

  const body = B.build(cm, { cast: true, receive: false });
  bodyGroup.add(body);

  // ---- wheels
  const wheels = [];
  for (const [xw, front] of [[xf, true], [xr, false]]) {
    for (const sgn of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(xw, wheelR, sgn * trackZ);
      const spin = buildWheel(wheelR, wheelW, cm);
      pivot.add(spin);
      group.add(pivot);
      wheels.push({ pivot, spin, front, side: sgn });
    }
  }

  // ---- blob contact shadow
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 1.5, L * 1.16),
    new THREE.MeshBasicMaterial({ map: opts.blobTex, transparent: true, depthWrite: false, opacity: 0.85 })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.rotation.z = Math.PI / 2;
  blob.position.y = 0.035;
  blob.renderOrder = 2;
  group.add(blob);

  group.traverse(o => { if (o.isMesh) { o.frustumCulled = true; } });
  return {
    group, bodyGroup, wheels, blob, spec,
    dims: { L, W, wheelR, wheelBase, xf, xr, trackZ, height: roofTopY },
    halfW: W / 2,
  };
}

/** simple pickup-style eye/hood anchors for cameras */
export function carAnchors(car) {
  const d = car.dims;
  return {
    hood: [d.L * 0.5 - 0.25, d.height * 0.78 + 0.22, 0],
    roof: [0, d.height + 0.35, 0],
  };
}
