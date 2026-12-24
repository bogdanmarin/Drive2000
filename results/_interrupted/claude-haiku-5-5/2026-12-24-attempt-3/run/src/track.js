// Route geometry: a point-to-point course defined by control points.
// Builds a centreline spline, sampled arc-length table, and helpers used by
// road mesh, terrain height, scenery placement and AI/progress.
import * as THREE from 'three';

export const ROAD_HALF = 4.2; // half width of asphalt
export const SHOULDER = 2.2;

// Control points (x, z) of the centreline, world units ~ metres.
// Start at the forest lane, finish at the lake belvedere.
const CTRL = [
  [0, 0], [0, -120], [40, -230], [110, -300], [200, -320], [290, -300],
  [350, -240], [372, -160], [350, -80], [300, -20], [230, 10], [160, 30],
  [110, 90], [70, 160], [20, 200], [-40, 210], [-110, 200], [-170, 170],
  [-210, 110], [-240, 40], [-300, 10], [-370, 20], [-420, -30], [-450, -110],
  [-430, -190], [-370, -230], [-320, -290], [-300, -370], [-250, -420],
  [-170, -440], [-120, -490], [-100, -560], [-40, -600], [30, -610],
  [100, -640], [150, -700], [200, -740]
];

const curve = new THREE.CatmullRomCurve3(
  CTRL.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal', 0.5
);

const SAMPLES = 1400;
const pts = curve.getSpacedPoints(SAMPLES);
// Build per-sample data: position, tangent, heading, cumulative distance.
export const route = [];
let dist = 0;
for (let i = 0; i <= SAMPLES; i++) {
  const p = pts[i];
  const t = curve.getTangentAt(i / SAMPLES);
  if (i > 0) dist += p.distanceTo(pts[i - 1]);
  route.push({ x: p.x, z: p.z, tx: t.x, tz: t.z, s: dist });
}
export const ROUTE_LENGTH = dist;
export const START = route[0];
export const FINISH = route[route.length - 1];

// Find nearest sample index to world point (x,z) starting from hint index.
export function nearestIndex(x, z, hint = 0) {
  let best = hint, bd = Infinity;
  const lo = Math.max(0, hint - 120), hi = Math.min(SAMPLES, hint + 120);
  for (let i = lo; i <= hi; i++) {
    const r = route[i];
    const d = (r.x - x) ** 2 + (r.z - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

// Full global nearest (used at spawn and for stray cars).
export function nearestGlobal(x, z) {
  let best = 0, bd = Infinity;
  for (let i = 0; i <= SAMPLES; i++) {
    const r = route[i];
    const d = (r.x - x) ** 2 + (r.z - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

// Signed lateral offset from the centreline and the sample index.
export function lateralInfo(x, z, idx) {
  const r = route[idx];
  // right-hand normal of tangent (tx,tz): (-tz, tx) in XZ
  const nx = -r.tz, nz = r.tx;
  const off = (x - r.x) * nx + (z - r.z) * nz;
  const along = (x - r.x) * r.tx + (z - r.z) * r.tz;
  return { off, along };
}

// Centreline point and normal at distance s (wraps by clamping).
export function sampleAtS(s) {
  if (s <= 0) return route[0];
  if (s >= ROUTE_LENGTH) return route[SAMPLES];
  let lo = 0, hi = SAMPLES;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (route[m].s < s) lo = m; else hi = m;
  }
  const a = route[lo], b = route[hi];
  const f = (s - a.s) / Math.max(1e-6, b.s - a.s);
  return {
    x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f,
    tx: a.tx + (b.tx - a.tx) * f, tz: a.tz + (b.tz - a.tz) * f
  };
}

// Named sections for HUD labels, by progress fraction.
export const SECTIONS = [
  [0.00, 'Forest Lane'], [0.12, 'Farmland Sweep'], [0.28, 'Normandy Village'],
  [0.42, 'Rolling Hills'], [0.58, 'Rocky Gorge'], [0.74, 'Gorge Hairpins'],
  [0.86, 'Lake Valley'], [0.95, 'Belvedere Descent'], [0.99, 'Finish']
];
export function sectionName(f) {
  let name = SECTIONS[0][1];
  for (const [p, n] of SECTIONS) if (f >= p) name = n;
  return name;
}

// Road-centre-based height profile. Terrain is shaped around the route so
// the road is always on or slightly above ground.
export function roadHeight(s) {
  // Gentle hills plus a dip toward the gorge and the lake valley.
  const f = s / ROUTE_LENGTH;
  let h = 0;
  h += 6 * Math.sin(s * 0.011) + 3 * Math.sin(s * 0.027 + 1.3);
  h += 8 * Math.exp(-((f - 0.45) ** 2) / 0.004); // hill crest
  h -= 14 * Math.exp(-((f - 0.82) ** 2) / 0.003); // lake valley dip
  h += 10 * Math.exp(-((f - 0.97) ** 2) / 0.0008); // belvedere rise
  return h;
}
