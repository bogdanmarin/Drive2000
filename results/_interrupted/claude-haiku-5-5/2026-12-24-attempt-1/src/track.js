// Route 2000 - track definition: a continuous centreline with width, elevation and section names.
// The route is defined as a list of control points (x, z) and a height function.
import * as THREE from 'three';

export const SECTIONS = [
  { name: 'Forest Lane', end: 0.22 },
  { name: 'Farmland Sweep', end: 0.42 },
  { name: 'Village of Saint-Aubin', end: 0.56 },
  { name: 'Hay Bale Hills', end: 0.70 },
  { name: 'Canyon Gorge', end: 0.84 },
  { name: 'Lakeside Finale', end: 1.0 },
];

// Control points for the centreline (units: metres, roughly 2.6km route).
const CTRL = [
  [0, 0], [60, 0], [140, 20], [210, 60], [240, 130], [220, 200],
  [160, 240], [120, 300], [60, 330], [-20, 340], [-100, 320], [-150, 270],
  [-210, 250], [-280, 290], [-340, 360], [-330, 440], [-270, 480], [-230, 540],
  [-300, 600], [-380, 620], [-420, 680], [-380, 760], [-300, 800], [-230, 840],
  [-180, 920], [-120, 960], [-40, 940], [20, 1000], [110, 1040], [190, 1010],
  [260, 1050], [340, 1000], [420, 1020], [500, 1080], [580, 1060], [660, 1100],
  [740, 1120], [800, 1100], [870, 1140], [940, 1130],
];

// Smooth closed-form Catmull-Rom spline through CTRL, sampled into a polyline.
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [0, 1].map(i =>
    0.5 * ((2 * p1[i]) + (-p0[i] + p2[i]) * t +
      (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 +
      (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3));
}

const pts = [];
const N = CTRL.length;
for (let i = 0; i < N - 1; i++) {
  const p0 = CTRL[Math.max(0, i - 1)], p1 = CTRL[i], p2 = CTRL[i + 1], p3 = CTRL[Math.min(N - 1, i + 2)];
  for (let s = 0; s < 40; s++) pts.push(catmull(p0, p1, p2, p3, s / 40));
}
pts.push(CTRL[N - 1]);

// Cumulative arc length
const cum = [0];
for (let i = 1; i < pts.length; i++) {
  cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
}
export const TRACK_LENGTH = cum[cum.length - 1];

// Height profile: a function of arc length fraction, gentle hills, a canyon dip and the lake finale.
export function heightAt(d) {
  const u = d / TRACK_LENGTH;
  let h = 6 * Math.sin(u * Math.PI * 4) * 0.6 + 4 * Math.sin(u * Math.PI * 9 + 1.3);
  if (u > 0.62 && u < 0.8) h -= 14 * Math.sin((u - 0.62) / 0.18 * Math.PI) * 0.4;
  if (u > 0.9) h -= 16 * Math.min(1, (u - 0.9) / 0.1);
  return h * 0.8 + 6;
}

export const centre = pts;
export const cumLen = cum;

// Sample centreline at arc length d -> {p:[x,z], tan:[x,z], idx}
const sampleCache = [];
export function sample(d) {
  d = Math.max(0, Math.min(TRACK_LENGTH, d));
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cum[m] <= d) lo = m; else hi = m;
  }
  const seg = cum[hi] - cum[lo] || 1;
  const t = (d - cum[lo]) / seg;
  const a = pts[lo], b = pts[hi];
  const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  let tx = b[0] - a[0], tz = b[1] - a[1];
  const l = Math.hypot(tx, tz) || 1;
  return { p, tan: [tx / l, tz / l], h: heightAt(d) };
}

// Find the nearest arc length to world position (x,z). Coarse-to-fine search with a hint.
export function nearestOnTrack(x, z, hint) {
  let best = 0, bestD = Infinity;
  const lo = hint === undefined ? 0 : Math.max(0, hint - 150);
  const hi = hint === undefined ? pts.length - 1 : Math.min(pts.length - 1, hint + 150);
  // Use a coarse step over the whole course if no hint, otherwise a local search.
  const step = hint === undefined ? 4 : 1;
  for (let i = hint === undefined ? 0 : lo; i <= (hint === undefined ? pts.length - 1 : hi); i += step) {
    const dx = pts[i][0] - x, dz = pts[i][1] - z;
    const dd = dx * dx + dz * dz;
    if (dd < bestD) { bestD = dd; best = i; }
  }
  // Refine around best
  for (let i = Math.max(0, best - 4); i <= Math.min(pts.length - 1, best + 4); i++) {
    const dx = pts[i][0] - x, dz = pts[i][1] - z;
    const dd = dx * dx + dz * dz;
    if (dd < bestD) { bestD = dd; best = i; }
  }
  return { d: cum[best], dist: Math.sqrt(bestD), idx: best };
}

// Road half-width as a function of arc length (tightens in villages / canyon).
export function roadHalfWidth(d) {
  const u = d / TRACK_LENGTH;
  if (u > 0.5 && u < 0.6) return 3.4;
  if (u > 0.62 && u < 0.8) return 3.8;
  return 4.2;
}

export function sectionName(d) {
  const u = d / TRACK_LENGTH;
  for (const s of SECTIONS) if (u <= s.end) return s.name;
  return SECTIONS[SECTIONS.length - 1].name;
}

// Lateral offset helper: returns the world point offset from centreline.
export function offsetPoint(d, lateral) {
  const s = sample(d);
  const nx = -s.tan[1], nz = s.tan[0];
  return { x: s.p[0] + nx * lateral, z: s.p[1] + nz * lateral, y: s.h };
}

export { THREE };
