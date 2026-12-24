// Course spline, terrain height field and region data.
import * as THREE from 'three';
import { clamp, lerp, smooth, noise, fbm, hash2 } from './util.js';
const P = [[0, 9, -90], [0, 9, 0], [0, 10, 150], [28, 13, 280], [108, 17, 380], [130, 21, 500], [76, 23, 610], [60, 21, 730], [60, 16, 880], [58, 14, 1030], [8, 14, 1140], [-20, 14, 1240], [-22, 15, 1350], [-72, 22, 1445], [-170, 33, 1500], [-256, 37, 1590], [-270, 35, 1700], [-212, 31, 1800], [-192, 29, 1900], [-248, 25, 2000], [-340, 20, 2070], [-388, 17, 2170], [-388, 15, 2300], [-340, 15, 2420], [-262, 16, 2500], [-180, 17, 2572]];
const curve = new THREE.CatmullRomCurve3(P.map(p => new THREE.Vector3(...p)), false, 'centripetal'); curve.arcLengthDivisions = 3000;
export const STEP = 2, LENGTH = curve.getLength(), N = Math.floor(LENGTH / STEP);
const pts = curve.getSpacedPoints(N);
export const S = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N, i + 1)]; return { x: p.x, y: p.y, z: p.z, h: Math.atan2(b.x - a.x, b.z - a.z), k: 0, hw: 4.6 }; });
for (let i = 3; i < N - 3; i++) S[i].k = (S[i + 3].h - S[i - 3].h) / (6 * STEP);
for (let i = 0; i <= N; i++) S[i].hw = 4.6 + 6.5 * smooth(N - 34, N - 18, i);
export const sAtZ = z => { let i = 0; while (i < N && S[i].z < z) i++; return i * STEP; };
export const START_S = sAtZ(0), FINISH_S = LENGTH - 118, WATER = 2;
export const REGIONS = [
  { id: 'forest', name: 'Forêt des Hêtres', z0: -999, z1: 640 }, { id: 'farm', name: 'Plaine de Caux', z0: 640, z1: 1095 },
  { id: 'village', name: 'Saint-Aubin-le-Clos', z0: 1095, z1: 1385 }, { id: 'hills', name: 'Côtes du Vent', z0: 1385, z1: 1585 },
  { id: 'canyon', name: 'Gorges de la Roche', z0: 1585, z1: 2035 }, { id: 'lake', name: 'Belvédère du Lac', z0: 2035, z1: 1e9 }];
export const regionAt = s => { const z = S[clamp(Math.round(s / STEP), 0, N)].z; return REGIONS.find(r => z < r.z1); };
const lobes = [[-20, 2800, 285], [-105, 2455, 92], [-228, 2325, 88]];
export const lakeSD = (x, z) => { let d = 1e9; for (const [a, b, r] of lobes) { const q = Math.hypot(x - a, z - b) - r; const k = 40, h = clamp(.5 + .5 * (d - q) / k, 0, 1); d = lerp(d, q, h) - k * h * (1 - h); } return d + (noise(x / 40, z / 40) - .5) * 22; };
/** Nearest road position. hint = previous sample index for quick local search. */
export function nearest(x, z, hint = -1) {
  let b = 0, bd = 1e12; const t = (i) => { const p = S[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; b = i; } };
  if (hint >= 0) for (let i = Math.max(0, hint - 25); i <= Math.min(N, hint + 25); i++) t(i);
  else { for (let i = 0; i <= N; i += 6) t(i); const c = b; for (let i = Math.max(0, c - 6); i <= Math.min(N, c + 6); i++) t(i); }
  const p = S[b], dx = x - p.x, dz = z - p.z, sn = Math.sin(p.h), cs = Math.cos(p.h), al = clamp(dx * sn + dz * cs, -STEP / 2, STEP / 2);
  const lat = dx * cs - dz * sn, over = (b === 0 || b === N) ? Math.sqrt(bd) : Math.abs(lat), q = S[clamp(b + (al > 0 ? 1 : -1), 0, N)];
  return { i: b, s: b * STEP + al, lat, d: over, y: lerp(p.y, q.y, Math.abs(al) / STEP), hw: p.hw };
}
/** World position for (s, lateral offset); positive lateral = left of travel. */
export function roadPos(s, lat = 0) {
  const f = clamp(s / STEP, 0, N - .001), i = Math.floor(f), t = f - i, a = S[i], b = S[i + 1], h = lerp(a.h, b.h, t), over = s > LENGTH ? s - LENGTH : s < 0 ? s : 0;
  return { x: lerp(a.x, b.x, t) + Math.cos(h) * lat + Math.sin(h) * over, y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) - Math.sin(h) * lat + Math.cos(h) * over, h };
}
const CO = []; for (let i = 0; i <= N; i += 6) { const p = S[i], z = p.z; CO.push([p.x, p.z, p.y, smooth(1590, 1660, z) * (1 - smooth(1950, 2030, z)), smooth(1080, 1120, z) * (1 - smooth(1370, 1420, z)), smooth(620, 680, z) * (1 - smooth(1060, 1110, z)), 1 - smooth(560, 660, z)]); }
/** Smooth weighted road-derived fields: y, canyon, village, farm, forest. */
export function field(x, z) {
  let w = 0, y = 0, c = 0, v = 0, f = 0, o = 0;
  for (const p of CO) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2 + 60, q = 1 / (d * d); w += q; y += q * p[2]; c += q * p[3]; v += q * p[4]; f += q * p[5]; o += q * p[6]; }
  return { y: y / w, canyon: c / w, village: v / w, farm: f / w, forest: o / w };
}
function height(x, z) {
  const f = field(x, z), n = nearest(x, z), d = n.d, hw = n.hw, L = lakeSD(x, z);
  let h = f.y + ((fbm(x / 150, z / 150) - .47) * 26 + (noise(x / 31, z / 31) - .5) * 3) * smooth(6, 110, d) * (1 - .9 * f.village * (1 - smooth(60, 160, d)));
  h += smooth(150, 800, d) * (20 + 130 * noise(x / 380 + 3, z / 380));
  h = lerp(n.y, h, smooth(hw + 2, hw + 30, d));
  h += f.canyon * smooth(hw + 3.5, hw + 19, d) * (13 + 15 * noise(x / 22, z / 22) + 6 * noise(x / 7, z / 7) + (n.lat > 0 ? 5 : 0)) * (1 - .6 * smooth(70, 200, d));
  h = lerp(h, -4, smooth(28, -30, L) * smooth(hw + 2, hw + 22, d));
  h = Math.max(h, Math.min(WATER + 1.3, WATER + L / 14));
  return h - 1.1 * (1 - smooth(hw + 1.5, hw + 7.5, d));
}
// Lattice heights are memoised; terrain mesh, props and physics all share them.
export const CELL = 5, X0 = -1300, Z0 = -700, NX = 460, NZ = 860;
const H = new Float32Array(NX * NZ).fill(NaN);
export function lat(i, j) { i = clamp(i, 0, NX - 1); j = clamp(j, 0, NZ - 1); const k = j * NX + i; let h = H[k]; if (h !== h) h = H[k] = height(X0 + i * CELL, Z0 + j * CELL); return h; }
export function lattice(x, z) {
  const u = (x - X0) / CELL, v = (z - Z0) / CELL, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, a = lat(i, j), b = lat(i + 1, j), c = lat(i, j + 1), d = lat(i + 1, j + 1);
  return f + g < 1 ? a + (b - a) * f + (c - a) * g : d + (c - d) * (1 - f) + (b - d) * (1 - g);
}
export const VERGE = 9; // width of the draped verge ribbon
export function ground(x, z, hint = -1) {
  const n = nearest(x, z, hint), e = n.d - n.hw;
  if (e > VERGE || ((n.i === 0 || n.i === N) && n.d > Math.abs(n.lat) + 1.5)) return { y: lattice(x, z), n };
  return { y: e <= .6 ? n.y : lerp(n.y, lattice(x, z) + .1, smooth(.6, VERGE - .5, e)), n };
}
const pal = [[.60, .52, .22], [.24, .42, .12], [.36, .50, .15], [.42, .31, .19], [.66, .58, .14], [.30, .46, .16], [.52, .50, .24]].map(c => c);
/** Linear ground colour + rockiness at a point. */
export function groundColor(x, z, y, slope) {
  const f = field(x, z), n = nearest(x, z), L = lakeSD(x, z), a = noise(x / 23, z / 23), b = noise(x / 90 + 5, z / 90);
  let c = [.17 + .09 * a + .05 * b, .31 + .09 * a, .075 + .03 * b];
  const mix = (o, t) => { c = c.map((v, i) => lerp(v, o[i], t)); };
  mix([.13, .17, .06], f.forest * .55 * smooth(8, 24, n.d));
  const u = x * .94 + z * .34, v = -x * .34 + z * .94, id = hash2(Math.floor(u / 74), Math.floor(v / 98));
  const row = .93 + .07 * Math.sin(u * 1.2); mix(pal[Math.floor(id * 7)].map(q => q * row), Math.max(f.farm * smooth(18, 24, n.d), .75 * smooth(150, 230, n.d) * (id > .3 ? 1 : 0) * (1 - f.canyon)) * (1 - smooth(.3, .55, slope)));
  mix([.56, .47, .31], smooth(12, 0, L) * (1 - smooth(WATER + 1, WATER + 4, y)));
  let rock = clamp(Math.max(f.canyon * smooth(5, 11, n.d) * (1 - .5 * smooth(120, 200, n.d)), 0) * smooth(.12, .5, slope + .25 * a) + smooth(.75, 1.1, slope) * smooth(4, 12, n.d), 0, 1);
  return { c, rock };
}
