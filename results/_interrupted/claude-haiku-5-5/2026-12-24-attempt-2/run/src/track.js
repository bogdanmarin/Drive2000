// Route geometry: a closed-form, continuous point-to-point course.
// The route is defined by a list of control points in the XZ plane, passed
// through a Catmull-Rom spline, plus a height function for the terrain.
import * as THREE from 'three';

// Control points (x, z) running roughly from the village start to the lake overlook.
export const CONTROL = [
  [0, 0], [60, -30], [140, -20], [220, 30], [300, 60], [380, 30],
  [450, -20], [520, -60], [590, -40], [640, 20], [620, 90], [560, 130],
  [480, 120], [420, 170], [360, 230], [300, 260], [220, 250], [150, 290],
  [90, 340], [30, 380], [-40, 400], [-110, 380], [-150, 320], [-200, 290],
  [-260, 300], [-320, 260], [-380, 200], [-400, 130], [-360, 70], [-300, 40],
  [-240, 0], [-280, -60], [-340, -100], [-400, -150], [-420, -220],
];

const pts = CONTROL.map(([x, z]) => new THREE.Vector3(x, 0, z));
export const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
curve.arcLengthDivisions = 4000;

export const TOTAL_LENGTH = curve.getLength();
export const ROAD_HALF = 4.2; // half road width (7 m road + shoulders)

// Sample the curve into a table for fast lookups.
const SAMPLES = 3000;
const table = [];
for (let i = 0; i <= SAMPLES; i++) {
  const t = i / SAMPLES;
  const p = curve.getPointAt(t);
  const tan = curve.getTangentAt(t);
  table.push({ t, s: t * TOTAL_LENGTH, x: p.x, z: p.z, tx: tan.x, tz: tan.z });
}

// Nearest sample to a world position. Returns { s, t, dist, side, tx, tz, nx, nz, x, z }
// where side > 0 means the point lies to the left of the forward direction.
// Spatial hash of samples (cell size 20 m) for fast nearest queries anywhere.
const CELL = 20;
const grid = new Map();
for (let i = 0; i < SAMPLES; i++) {
  const k = Math.floor(table[i].x / CELL) + ',' + Math.floor(table[i].z / CELL);
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push(i);
}
let lastIdx = 0;
export function nearestOnRoute(x, z) {
  let best = -1, bestD = Infinity;
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  // Expand the search ring until a candidate is found and the ring exceeds its distance.
  for (let R = 0; R < 60; R++) {
    for (let gx = cx - R; gx <= cx + R; gx++) {
      for (let gz = cz - R; gz <= cz + R; gz++) {
        if (Math.max(Math.abs(gx - cx), Math.abs(gz - cz)) !== R) continue;
        const list = grid.get(gx + ',' + gz);
        if (!list) continue;
        for (const i of list) {
          const s = table[i];
          const dx = x - s.x, dz = z - s.z, d = dx * dx + dz * dz;
          if (d < bestD) { bestD = d; best = i; }
        }
      }
    }
    if (best >= 0 && Math.sqrt(bestD) < R * CELL) break;
  }
  if (best < 0) best = lastIdx;
  lastIdx = best;
  const s = table[best];
  // Refine with a linear interpolation between neighbours for accurate lateral offset.
  const dx = x - s.x, dz = z - s.z;
  const nx = -s.tz, nz = s.tx; // left normal
  const side = dx * nx + dz * nz;
  const dist = Math.sqrt(bestD);
  return { s: s.s, t: s.t, dist, side, tx: s.tx, tz: s.tz, nx, nz, x: s.x, z: s.z, idx: best };
}

// Route position at distance s (metres) along the course.
export function pointAt(s) {
  const t = Math.min(1, Math.max(0, s / TOTAL_LENGTH));
  const p = curve.getPointAt(t);
  const tan = curve.getTangentAt(t);
  return { x: p.x, z: p.z, tx: tan.x, tz: tan.z, nx: -tan.z, nz: tan.x };
}

// Terrain height. Road is flat on its ribbon; surroundings rise smoothly with noise,
// a valley/lake in the south-east and a canyon in the west.
function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z) {
  let v = 0, amp = 0.5, f = 1;
  for (let i = 0; i < 4; i++) { v += amp * vnoise(x * f, z * f); f *= 2.03; amp *= 0.5; }
  return v;
}

// Lake: a basin centred near (500, 330) with a flat water surface at LAKE_Y.
export const LAKE = { x: 430, z: 330, r: 115, y: -1.2 };
export const CANYON_CENTER = { x: -330, z: 330 };

export function terrainHeight(x, z) {
  let h = (fbm(x * 0.004 + 10, z * 0.004 + 3) - 0.5) * 36;
  h += (fbm(x * 0.02, z * 0.02) - 0.5) * 3.5;
  // Rolling hills far from the route
  h += Math.sin(x * 0.0065) * 4 + Math.cos(z * 0.0052) * 4;
  // Lake depression
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (dl < LAKE.r + 25) {
    const k = Math.min(1, Math.max(0, (dl - LAKE.r) / 25));
    const bank = LAKE.y + 0.4 + k * k * (h + 4);
    h = Math.min(h, dl < LAKE.r ? LAKE.y - 3 : bank);
  }
  // Canyon walls: pull terrain down around a gorge centred on CANYON_CENTER
  const dc = Math.hypot(x - CANYON_CENTER.x, (z - CANYON_CENTER.z) * 0.6);
  if (dc < 60) h -= (60 - dc) * 0.45;
  // Road cut: blend terrain to the road height near the route so the road sits in the land.
  const r = nearestOnRoute(x, z);
  const roadH = roadHeight(r.s);
  const blendFar = 14;
  if (r.dist < blendFar) {
    const k = Math.max(0, Math.min(1, (r.dist - ROAD_HALF) / (blendFar - ROAD_HALF)));
    const k2 = k * k * (3 - 2 * k);
    h = roadH * (1 - k2) + h * k2;
  }
  return h;
}

// Height of the road centreline at arc-length s.
export function roadHeight(s) {
  const t = Math.min(1, Math.max(0, s / TOTAL_LENGTH));
  const p = curve.getPointAt(t);
  // A gentle, deterministic profile: hills along the route.
  const hills = Math.sin(s * 0.011) * 3.2 + Math.sin(s * 0.0053 + 1.3) * 4.6;
  // Gorge crossing in the west segment: a small dip before the lake approach.
  const base = 2 + hills;
  // Descend into the lake valley near the finish, then level at the overlook.
  const fin = Math.min(1, Math.max(0, (s - TOTAL_LENGTH * 0.82) / (TOTAL_LENGTH * 0.12)));
  const lakeAdj = -fin * 8 + fin * fin * 3;
  void p;
  return base + lakeAdj;
}

export const FINISH_S = TOTAL_LENGTH;
