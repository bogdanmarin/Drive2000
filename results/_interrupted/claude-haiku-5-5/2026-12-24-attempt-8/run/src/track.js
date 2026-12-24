// Route geometry: a closed-form spline-based road from start to finish, plus height field.
import * as THREE from 'three';

// Control points (x, z) of the route, going roughly along -Z (start at origin, finish far away).
const CTRL = [
  [0, 0], [0, -120], [40, -260], [-30, -380], [-120, -470], [-110, -600],
  [-20, -700], [90, -760], [130, -880], [60, -1000], [-60, -1040], [-170, -1130],
  [-200, -1270], [-120, -1380], [10, -1430], [140, -1500], [230, -1620], [200, -1760],
  [270, -1900], [330, -2020], [300, -2140], [240, -2240],
];

const curve = new THREE.CatmullRomCurve3(CTRL.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal', 0.5);
export const ROUTE_LENGTH = curve.getLength();
const SAMPLES = 2400;
const pts = curve.getSpacedPoints(SAMPLES);
const tangents = [], normals = [];
for (let i = 0; i <= SAMPLES; i++) {
  const t = curve.getTangentAt(i / SAMPLES);
  tangents.push(t);
  normals.push(new THREE.Vector3(-t.z, 0, t.x).normalize());
}
export const ROAD_HALF = 4.0; // half width of asphalt
export const SHOULDER = 1.6;

// Find nearest sample index on the route for a world position (coarse search with a hint).
export function nearest(x, z, hint = 0) {
  let best = hint, bd = Infinity;
  const lo = Math.max(0, hint - 60), hi = Math.min(SAMPLES, hint + 160);
  for (let i = lo; i <= hi; i++) {
    const p = pts[i];
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  // If far away, do a full search (for resets / first frame)
  if (bd > 400 * 400) {
    for (let i = 0; i <= SAMPLES; i++) {
      const p = pts[i];
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
  }
  return { idx: best, dist: Math.sqrt(bd), s: best / SAMPLES };
}

export function routePoint(s) { return curve.getPointAt(Math.min(1, Math.max(0, s))); }
export function routeTangent(s) { return curve.getTangentAt(Math.min(1, Math.max(0, s))); }
export function routeNormal(s) { const t = routeTangent(s); return new THREE.Vector3(-t.z, 0, t.x).normalize(); }
export const SAMPLE_POINTS = pts;
export const SAMPLE_TANG = tangents;
export const SAMPLE_NORM = normals;

// Smooth pseudo-noise
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < 4; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; }
  return s;
}

// Distance from world point to route, and the route s parameter.
export function routeInfo(x, z, hint) { return nearest(x, z, hint); }

// Lake location and gorge: used for terrain shaping
export const LAKE = { x: 255, z: -2080, r: 150 };
export const GORGE_S = [0.55, 0.66];
export const FINISH_S = 1;

// Terrain height at world x,z. Road-blended so the road sits on its own height.
export function terrainHeight(x, z) {
  const base = fbm(x * 0.0025 + 3, z * 0.0025 - 7) * 38 + fbm(x * 0.012, z * 0.012) * 3 - 6;
  // Hills near the middle of the route
  let h = base;
  // Lake valley at the end: depression
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (dl < LAKE.r * 1.7) {
    const k = 1 - Math.min(1, dl / (LAKE.r * 1.7));
    h = h * (1 - k) + (-3.5) * k - 0 * k;
  }
  return h;
}

// Road-surface height: follows terrain with smoothing, then bridged by embankments
const roadH = new Float32Array(SAMPLES + 1);
for (let i = 0; i <= SAMPLES; i++) {
  const p = pts[i];
  let h = terrainHeight(p.x, p.z) * 0.6 + 0.3;
  // Gentle undulation for the road itself
  h += Math.sin(i * 0.011) * 1.6 + Math.sin(i * 0.027) * 0.8;
  roadH[i] = h;
}
// Smooth road heights
for (let pass = 0; pass < 3; pass++) {
  const tmp = roadH.slice();
  for (let i = 2; i < SAMPLES - 1; i++) roadH[i] = (tmp[i - 2] + 2 * tmp[i - 1] + 3 * tmp[i] + 2 * tmp[i + 1] + tmp[i + 2]) / 9;
}
export function roadHeightAt(idx) { return roadH[Math.max(0, Math.min(SAMPLES, idx))]; }

// Height at any world point: road height near the road, blending to terrain further away.
export function groundHeight(x, z, hint = 0) {
  const n = nearest(x, z, hint);
  const rh = roadHeightAt(n.idx);
  const th = terrainHeight(x, z) * 0.6 + 0.3 + 0 * rh;
  const k = Math.min(1, Math.max(0, (n.dist - (ROAD_HALF + SHOULDER)) / 18));
  const s = k * k * (3 - 2 * k);
  return rh * (1 - s) + th * s;
}

export const SECTIONS = [
  { s: 0.00, name: 'Forest Lane' },
  { s: 0.18, name: 'Farmland Sweep' },
  { s: 0.34, name: 'Hay Bale Corner' },
  { s: 0.46, name: 'Half-Timber Village' },
  { s: 0.58, name: 'Canyon Gorge' },
  { s: 0.74, name: 'Hilltop Ridge' },
  { s: 0.88, name: 'Lake Valley' },
  { s: 0.96, name: 'Belvédère Overlook' },
];
export function sectionAt(s) {
  let name = SECTIONS[0].name;
  for (const sec of SECTIONS) if (s >= sec.s) name = sec.name;
  return name;
}
export function regionAt(s) {
  if (s < 0.18) return 'forest';
  if (s < 0.34) return 'farm';
  if (s < 0.46) return 'village';
  if (s < 0.58) return 'canyon';
  if (s < 0.74) return 'forest';
  if (s < 0.88) return 'farm';
  return 'lake';
}
