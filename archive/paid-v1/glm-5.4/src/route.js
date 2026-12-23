// Route geometry: a hand-authored point-to-point course laid out with a "turtle" script,
// smoothed with a centripetal Catmull-Rom spline and given an elevation profile.
// Pure math (no three.js) so it can be unit-tested in node.
import { mulberry32, lerp, clamp } from './util.js';

// [segment length in metres, turn at the end of the segment in degrees (+ = left)]
const SCRIPT = [
  // Forêt de la Hêtre — forest lane
  [300, 0], [120, -18], [95, 38], [125, -42],
  // Plateau — patchwork farmland
  [265, 0], [85, 32], [85, -40], [150, 0], [90, -58], [75, 0],
  // Village de Sainte-Aurore — half-timbered houses and the church
  [85, 68], [80, 0], [62, -62], [62, 52], [100, 0], [85, -78],
  // Gorge du Loup — rock walls, descent and climb
  [110, 0], [118, 40], [108, -44], [100, 44], [95, 0],
  // Lac des Bruyères — the lake valley and the belvédère finish
  [140, -34], [175, 30], [120, -18], [120, 0],
  // Beyond the finish: the road carries on to the overlook car park
  [100, 28], [150, 0],
];

// Control points that end each named section (index into the control-point list).
const SECTION_KEYS = [
  { name: 'Forêt de la Hêtre', cp: 4 },
  { name: 'Plateau de Bray', cp: 10 },
  { name: 'Sainte-Aurore', cp: 16 },
  { name: 'Gorge du Loup', cp: 21 },
  { name: 'Lac des Bruyères', cp: 25 },
  { name: 'Belvédère', cp: 27 },
];

// Elevation keyframes along the route: [distance, height]
const ELEVATION = [
  [0, 44], [280, 50], [520, 46], [640, 36], [900, 31], [1250, 33], [1500, 40], [1700, 38],
  [1860, 30], [2050, 17], [2220, 12], [2400, 16], [2620, 28], [2760, 26], [2900, 21], [3050, 18], [3400, 17],
];

const ROAD_HALF = 3.9; // asphalt half width
const SHOULDER = 1.8;

function centripetal(p0, p1, p2, p3, t) {
  const alpha = 0.5;
  const tj = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), alpha);
  const t0 = 0, t1 = t0 + tj(p0, p1), t2 = t1 + tj(p1, p2), t3 = t2 + tj(p2, p3);
  const tt = lerp(t1, t2, t);
  const lerpPt = (a, b, ta, tb) => {
    const w = (tt - ta) / (tb - ta);
    return [a[0] * (1 - w) + b[0] * w, a[1] * (1 - w) + b[1] * w];
  };
  const A1 = lerpPt(p0, p1, t0, t1), A2 = lerpPt(p1, p2, t1, t2), A3 = lerpPt(p2, p3, t2, t3);
  const B1 = lerpPt(A1, A2, t0, t2), B2 = lerpPt(A2, A3, t1, t3);
  return lerpPt(B1, B2, t1, t2);
}

// Monotone cubic (Fritsch–Carlson) interpolation for the elevation profile.
function monotoneSpline(keys) {
  const n = keys.length;
  const xs = keys.map((k) => k[0]), ys = keys.map((k) => k[1]);
  const dx = [], m = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = xs[i + 1] - xs[i];
    m[i] = (ys[i + 1] - ys[i]) / dx[i];
  }
  const c1 = [m[0]];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) c1[i] = 0;
    else {
      const w1 = 2 * dx[i] + dx[i - 1], w2 = dx[i] + 2 * dx[i - 1];
      c1[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]);
    }
  }
  c1.push(m[n - 2]);
  return (x) => {
    x = clamp(x, xs[0], xs[n - 1]);
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = dx[i], t = (x - xs[i]) / h;
    const h00 = (1 + 2 * t) * (1 - t) * (1 - t), h10 = t * (1 - t) * (1 - t);
    const h01 = t * t * (3 - 2 * t), h11 = t * t * (t - 1);
    return h00 * ys[i] + h10 * h * c1[i] + h01 * ys[i + 1] + h11 * h * c1[i + 1];
  };
}

export function buildRoute() {
  // 1. turtle walk to control points
  const cps = [];
  let x = 0, z = 0, heading = 0;
  cps.push([x, z]);
  for (const [len, turn] of SCRIPT) {
    x += Math.sin(heading) * len;
    z += Math.cos(heading) * len;
    heading += (turn * Math.PI) / 180;
    cps.push([x, z]);
  }
  // Mirror so the course reads left-to-right on the minimap (purely cosmetic).
  const mirrored = cps.map((p) => [-p[0], p[1]]);

  // 2. spline sampling every ~3 m (end points are extrapolated so every segment has 4 distinct points)
  const elev = monotoneSpline(ELEVATION);
  const ext = (i) => {
    if (i < 0) return [mirrored[0][0] * 2 - mirrored[1][0], mirrored[0][1] * 2 - mirrored[1][1]];
    if (i >= mirrored.length) {
      const a = mirrored[mirrored.length - 2], b = mirrored[mirrored.length - 1];
      return [b[0] * 2 - a[0], b[1] * 2 - a[1]];
    }
    return mirrored[i];
  };
  const P = (i) => ext(i);
  const samples = [];
  let s = 0;
  const cpS = [0];
  for (let i = 0; i < mirrored.length - 1; i++) {
    const p1 = P(i), p2 = P(i + 1);
    const chord = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const n = Math.max(6, Math.round(chord / 3));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const q = centripetal(P(i - 1), p1, p2, P(i + 2), t);
      if (samples.length) s += Math.hypot(q[0] - samples[samples.length - 1].x, q[1] - samples[samples.length - 1].z);
      samples.push({ x: q[0], z: q[1], s, y: elev(s), heading: 0, curv: 0 });
    }
    cpS.push(s);
  }
  const last = mirrored[mirrored.length - 1];
  s += Math.hypot(last[0] - samples[samples.length - 1].x, last[1] - samples[samples.length - 1].z);
  samples.push({ x: last[0], z: last[1], s, y: elev(s), heading: 0, curv: 0 });
  cpS.push(s);

  // 3. heading and curvature from finite differences
  const N = samples.length;
  for (let i = 0; i < N; i++) {
    const a = samples[Math.max(0, i - 1)], b = samples[Math.min(N - 1, i + 1)];
    samples[i].heading = Math.atan2(b.x - a.x, b.z - a.z);
  }
  for (let i = 0; i < N; i++) {
    const a = samples[Math.max(0, i - 2)], b = samples[Math.min(N - 1, i + 2)];
    const ds = b.s - a.s || 1;
    let dh = b.heading - a.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    samples[i].curv = dh / ds; // + = left turn
  }
  // smooth curvature so AI speed targets do not jitter
  for (let pass = 0; pass < 3; pass++) {
    const c = samples.map((p) => p.curv);
    for (let i = 1; i < N - 1; i++) samples[i].curv = (c[i - 1] + c[i] * 2 + c[i + 1]) / 4;
  }

  // 4. sections
  const sections = SECTION_KEYS.map((k, i) => ({
    name: k.name,
    s0: i === 0 ? 0 : cpS[SECTION_KEYS[i - 1].cp],
    s1: cpS[k.cp],
  }));
  const finishS = cpS[25];
  const finish = samples[Math.round(finishS / (s / (N - 1)))];

  // 5. lake sits beyond the final left-hander, below the belvédère bluff
  const f = sampleAt(samples, cpS[25] - 10);
  const lx = Math.cos(f.heading), lz = -Math.sin(f.heading); // right-hand normal
  const lake = {
    cx: f.x + lx * 330 + Math.sin(f.heading) * 90,
    cz: f.z + lz * 330 + Math.cos(f.heading) * 90,
    rx: 260,
    rz: 200,
    level: 0,
    depth: 6,
  };

  return {
    samples,
    length: s,
    finishS,
    sections,
    lake,
    roadHalf: ROAD_HALF,
    shoulder: SHOULDER,
    elevation: elev,
    cpS,
    bounds: boundsOf(samples),
  };
}

function boundsOf(samples) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of samples) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  return { minX, maxX, minZ, maxZ };
}

export function sampleAt(samples, s) {
  // samples are ~evenly spaced; binary search on s
  let lo = 0, hi = samples.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s <= s) lo = mid; else hi = mid;
  }
  const a = samples[lo], b = samples[hi];
  const t = b.s === a.s ? 0 : clamp((s - a.s) / (b.s - a.s), 0, 1);
  return {
    x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), y: lerp(a.y, b.y, t), s,
    heading: a.heading, curv: lerp(a.curv, b.curv, t),
  };
}

// Nearest sample to a world point. Returns { i, d, s, ... } with d = planar distance.
export function nearestOnRoute(samples, x, z, hint) {
  let best = { i: 0, d: Infinity };
  const test = (i) => {
    const p = samples[i];
    const dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz;
    if (d < best.d) best = { i, d };
  };
  if (hint != null) {
    // local search around a known index (used per frame for cars on the route)
    for (let k = -12; k <= 12; k++) test(clamp(hint + k, 0, samples.length - 1));
    if (best.d < 60 * 60) {
      const p = samples[best.i];
      best.d = Math.sqrt(best.d);
      return { ...best, ...p };
    }
    best = { i: 0, d: Infinity };
  }
  for (let i = 0; i < samples.length; i++) test(i);
  best.d = Math.sqrt(best.d);
  return { ...best, ...samples[best.i] };
}

// For testing in node: `node src/route.js`
if (typeof process !== 'undefined' && process.argv && process.argv[1] && process.argv[1].endsWith('route.js')) {
  const r = buildRoute();
  console.log('length', r.length.toFixed(1), 'finish', r.finishS.toFixed(1), 'samples', r.samples.length);
  console.log('bounds', r.bounds);
  console.log('sections', r.sections.map((s) => `${s.name}: ${s.s0.toFixed(0)}-${s.s1.toFixed(0)}`).join(' | '));
  console.log('lake', r.lake);
  let maxCurv = 0, maxI = 0;
  r.samples.forEach((p, i) => { if (Math.abs(p.curv) > maxCurv) { maxCurv = Math.abs(p.curv); maxI = i; } });
  console.log('tightest radius', (1 / maxCurv).toFixed(1), 'at s=', r.samples[maxI].s.toFixed(0));
  // self-proximity check: how close does the route come to itself?
  let minD = Infinity, pair = null;
  const S = r.samples;
  for (let i = 0; i < S.length; i += 3)
    for (let j = i + 60; j < S.length; j += 3) {
      if (S[j].s - S[i].s < 120) continue;
      const d = Math.hypot(S[i].x - S[j].x, S[i].z - S[j].z);
      if (d < minD) { minD = d; pair = [S[i].s, S[j].s]; }
    }
  console.log('min self distance', minD.toFixed(1), pair && pair.map((v) => v.toFixed(0)));
  // lake vs road distance
  let lakeMin = Infinity;
  for (const p of S) {
    const d = Math.hypot((p.x - r.lake.cx) / r.lake.rx, (p.z - r.lake.cz) / r.lake.rz);
    if (d < lakeMin) lakeMin = d;
  }
  console.log('closest road approach to lake centre (normalised)', lakeMin.toFixed(2));
}
