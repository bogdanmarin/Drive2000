// Route 2000 course definition: a continuous 2.6 km point-to-point road.
// Builds the centreline spline, road width, terrain height field and
// section metadata used by physics, AI, HUD and the world builder.
import * as THREE from 'three';

// Control points (x, z) in metres. Start in the forest, finish over the lake.
const CTRL = [
  [0, 0], [60, -40], [150, -70], [260, -60], [340, -20], [400, 40],     // forest lane
  [440, 120], [420, 200], [360, 250], [300, 300], [330, 370], [410, 400], // farmland sweepers
  [480, 370], [540, 300], [600, 260], [680, 250], [740, 300], [760, 380], // village bend
  [700, 450], [600, 470], [520, 520], [470, 600], [400, 640], [300, 640], // canyon
  [200, 600], [150, 530], [210, 480], [300, 450], [380, 480], [440, 540], // gorge switchback
  [520, 600], [620, 640], [720, 620], [800, 560], [860, 620], [930, 680], // lake valley
  [1000, 720]                                                             // belvedere finish
];

const SECTIONS = [
  { name: 'Forest Lane', until: 0.14 },
  { name: 'Farmland Sweepers', until: 0.30 },
  { name: 'Village of Saint-Aubin', until: 0.42 },
  { name: 'Rocky Gorge', until: 0.66 },
  { name: 'Lake Valley', until: 0.88 },
  { name: 'Belvedere Finish', until: 1.01 }
];

export const TRACK_HALF_WIDTH = 4.2;

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [0, 1].map(i => 0.5 * ((2 * p1[i]) + (-p0[i] + p2[i]) * t +
    (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 +
    (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3));
}

// Dense centreline polyline sampled at ~1 m spacing with arc length.
const pts = [];
const N = CTRL.length;
for (let i = 0; i < N - 1; i++) {
  const p0 = CTRL[Math.max(0, i - 1)], p1 = CTRL[i], p2 = CTRL[i + 1], p3 = CTRL[Math.min(N - 1, i + 2)];
  const steps = 24;
  for (let s = 0; s < steps; s++) pts.push(catmull(p0, p1, p2, p3, s / steps));
}
pts.push(CTRL[N - 1]);

export const centre = [];
export const dist = [];
let acc = 0;
for (let i = 0; i < pts.length; i++) {
  if (i > 0) acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  centre.push(new THREE.Vector2(pts[i][0], pts[i][1]));
  dist.push(acc);
}
export const TRACK_LENGTH = acc;

// Resample for lookup helpers
export function sectionName(f) {
  for (const s of SECTIONS) if (f <= s.until) return s.name;
  return SECTIONS[SECTIONS.length - 1].name;
}

// Find nearest centreline index for world position (x,z), using a hint for speed.
export function nearestIndex(x, z, hint = 0) {
  let best = hint, bestD = Infinity;
  const lo = Math.max(0, hint - 80), hi = Math.min(centre.length - 1, hint + 160);
  for (let i = lo; i <= hi; i++) {
    const dx = centre[i].x - x, dz = centre[i].y - z;
    const d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  // Fallback global search if far from hint
  if (bestD > 400 * 400) {
    for (let i = 0; i < centre.length; i++) {
      const dx = centre[i].x - x, dz = centre[i].y - z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  return { index: best, dist2: bestD };
}

// Point and tangent on centreline at arc-length s.
export function sampleAt(s) {
  s = Math.max(0, Math.min(TRACK_LENGTH, s));
  let lo = 0, hi = dist.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (dist[m] < s) lo = m; else hi = m; }
  const t = (s - dist[lo]) / Math.max(1e-6, dist[hi] - dist[lo]);
  const a = centre[lo], b = centre[hi];
  const x = a.x + (b.x - a.x) * t, z = a.y + (b.y - a.y) * t;
  const tx = b.x - a.x, tz = b.y - a.y, L = Math.hypot(tx, tz) || 1;
  return { x, z, tx: tx / L, tz: tz / L, s };
}

// Terrain heights: a smooth rolling base plus valley/gorge/lake shaping.
// Road itself is flattened near the centreline via roadBlend.
export function baseHeight(x, z) {
  const h = 2.5 * Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.009)
          + 1.8 * Math.sin(x * 0.027 - z * 0.019) + 0.8 * Math.cos(x * 0.061 + z * 0.047);
  // Forest hills
  let y = 6 + h * 1.4;
  // Gorge: a deep ravine around canyon section
  const gx = 360, gz = 540;
  const gd = Math.hypot((x - gx) * 0.8, (z - gz) * 0.6);
  if (gd < 180) y -= (180 - gd) * 0.25;
  // Lake valley basin around (760..900, 600..720)
  const lx = 840, lz = 650;
  const ld = Math.hypot((x - lx) * 0.7, (z - lz) * 0.9);
  if (ld < 220) y -= (220 - ld) * 0.22;
  // Lake water surface level
  return y;
}

export const LAKE = { x: 840, z: 650, r: 130, level: -1.5 };

// Height of road surface at centreline index (smooth)
const roadH = centre.map(c => baseHeight(c.x, c.y));
// Smooth road heights so it never dips abruptly
for (let pass = 0; pass < 12; pass++) {
  for (let i = 1; i < roadH.length - 1; i++) roadH[i] = (roadH[i - 1] + roadH[i] * 2 + roadH[i + 1]) / 4;
}
export function roadHeightAt(index) { return roadH[Math.max(0, Math.min(roadH.length - 1, index))]; }

// Terrain height: blend from road height near the road to base height away
export function groundHeight(x, z, hint = 0) {
  const { index, dist2 } = nearestIndex(x, z, hint);
  const base = baseHeight(x, z);
  const d = Math.sqrt(dist2);
  const rh = roadH[index];
  // Flatten within 10m of road, blend out by 40m
  const k = Math.min(1, Math.max(0, (d - 8) / 32));
  let h = rh + (base - rh) * k;
  // Lake: below level if inside lake radius
  return h;
}

// Helper for world builder
export function lateralOffset(index, x, z) {
  const c = centre[index];
  const nx = -(centre[Math.min(index + 1, centre.length - 1)].y - centre[Math.max(index - 1, 0)].y);
  const nz = centre[Math.min(index + 1, centre.length - 1)].x - centre[Math.max(index - 1, 0)].x;
  const L = Math.hypot(nx, nz) || 1;
  return ((x - c.x) * nx + (z - c.y) * nz) / L;
}

export const START = { x: 0, z: 0, heading: Math.atan2(centre[1].x - centre[0].x, centre[1].y - centre[0].y) };
export const FINISH_S = TRACK_LENGTH;
export { SECTIONS, roadH };
