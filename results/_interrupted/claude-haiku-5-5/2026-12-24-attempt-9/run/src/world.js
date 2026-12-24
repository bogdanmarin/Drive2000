// World: road ribbon, terrain heightfield, scenery objects with collision shapes, sky, water.
import * as THREE from 'three';
import { buildCurve, CONTROL } from './track.js';

export const CURVE = buildCurve();
export const TRACK_LEN = CURVE.getLength();
const SAMPLES = 1400;
const PTS = CURVE.getSpacedPoints(SAMPLES);
const FRAMES = CURVE.computeFrenetFrames(SAMPLES, false);

// Precomputed samples along the route: position, tangent, right vector, half width, arc length.
export const ROUTE = [];
{
  let s = 0;
  for (let i = 0; i <= SAMPLES; i++) {
    const p = PTS[i];
    const t = i / SAMPLES;
    const tan = CURVE.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
    const ci = Math.min(CONTROL.length - 1, Math.floor(t * (CONTROL.length - 1) + 1e-6));
    const hw = CONTROL[ci][3];
    const sec = CONTROL[ci][4];
    if (i > 0) s += p.distanceTo(PTS[i - 1]);
    ROUTE.push({ p, tan, right, hw, s, t, sec });
  }
}

// Find nearest route index to world position (x,z). Uses a local search hint for speed.
export function nearestRoute(x, z, hint = 0) {
  let best = hint, bestD = Infinity;
  const lo = Math.max(0, hint - 60), hi = Math.min(SAMPLES, hint + 60);
  for (let i = lo; i <= hi; i++) {
    const r = ROUTE[i].p;
    const d = (r.x - x) * (r.x - x) + (r.z - z) * (r.z - z);
    if (d < bestD) { bestD = d; best = i; }
  }
  // fall back to global search if far off the route
  if (bestD > 40 * 40) {
    for (let i = 0; i <= SAMPLES; i++) {
      const r = ROUTE[i].p;
      const d = (r.x - x) * (r.x - x) + (r.z - z) * (r.z - z);
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  return { idx: best, dist: Math.sqrt(bestD) };
}

// Terrain height: a smooth function of x,z blended toward road height near the route.
// Uses a grid of noise-like sines plus a bank that follows the road.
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
export function rawHills(x, z) {
  let h = 0;
  h += (vnoise(x * 0.004, z * 0.004) - 0.5) * 60;
  h += (vnoise(x * 0.012 + 40, z * 0.012 - 9) - 0.5) * 14;
  h += (vnoise(x * 0.04 - 3, z * 0.04 + 7) - 0.5) * 2.2;
  return h;
}

// Gorge in the middle section and lake basin near the finish.
const LAKE = { x: -40, z: -330, r: 130 };
export function terrainHeight(x, z) {
  let h = rawHills(x, z);
  // lake basin
  const dl = Math.hypot(x - LAKE.x, (z - LAKE.z) * 1.1);
  if (dl < LAKE.r + 40) {
    const k = THREE.MathUtils.smoothstep(LAKE.r + 40 - dl, 0, 40);
    h = THREE.MathUtils.lerp(h, -6, k);
  }
  // blend toward nearest route height so road lies on terrain
  const near = nearestRoute(x, z, 0);
  if (near.dist < 60) {
    const rh = ROUTE[near.idx].p.y;
    const k = THREE.MathUtils.smoothstep(60 - near.dist, 0, 30);
    h = THREE.MathUtils.lerp(h, rh - 0.35, k);
  }
  return h;
}

export const LAKE_LEVEL = -2.2;
export function inLake(x, z) {
  return Math.hypot(x - LAKE.x, (z - LAKE.z) * 1.1) < LAKE.r;
}

export function surfaceAt(x, z) {
  // 'road', 'grass', 'water'
  const n = nearestRoute(x, z, 0);
  const r = ROUTE[n.idx];
  if (n.dist < r.hw) return 'road';
  if (n.dist < r.hw + 1.4) return 'shoulder';
  if (terrainHeight(x, z) < LAKE_LEVEL && inLake(x, z)) return 'water';
  return 'grass';
}
