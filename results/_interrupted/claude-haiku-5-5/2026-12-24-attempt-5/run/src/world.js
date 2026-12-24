// World: route centreline, terrain height, road mesh, scenery, colliders.
'use strict';
const W = {};

// Deterministic PRNG
W.rng = function (seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
};

// Route control points (x, z) - a winding route ~2.6km long, start at origin heading -Z.
W.CTRL = [
  [0, 0], [0, -120], [18, -240], [60, -330], [130, -370], [210, -372],
  [280, -350], [330, -300], [340, -220], [300, -150], [240, -120], [190, -170],
  [175, -250], [120, -300], [40, -320], [-30, -360], [-100, -390], [-160, -360],
  [-200, -290], [-180, -210], [-120, -170], [-60, -200], [-30, -270], [20, -320],
  [100, -460], [150, -520], [190, -600], [170, -680], [120, -720], [60, -700],
  [30, -640], [-20, -600], [-90, -620], [-150, -680], [-190, -760], [-240, -820],
  [-300, -840], [-330, -900], [-310, -980], [-250, -1020], [-200, -1080], [-170, -1160],
  [-120, -1200], [-60, -1180], [0, -1210], [60, -1260], [130, -1300], [200, -1320],
  [280, -1300], [340, -1340], [400, -1400], [460, -1380], [500, -1430], [560, -1470]
];

// Catmull-Rom spline sampling -> dense polyline with cumulative distance
W.buildCenterline = function () {
  const P = W.CTRL, pts = [], N = 40;
  const get = (i) => P[Math.max(0, Math.min(P.length - 1, i))];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = get(i-1), p1 = get(i), p2 = get(i+1), p3 = get(i+2);
    for (let k = 0; k < N; k++) {
      const t = k / N, t2 = t*t, t3 = t2*t;
      const f = (a,b,c,d) => 0.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t2+(-a+3*b-3*c+d)*t3);
      pts.push([f(p0[0],p1[0],p2[0],p3[0]), f(p0[1],p1[1],p2[1],p3[1])]);
    }
  }
  pts.push(P[P.length-1].slice());
  // cumulative distance
  const d = [0];
  for (let i = 1; i < pts.length; i++) d.push(d[i-1] + Math.hypot(pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1]));
  return { pts, d, len: d[d.length-1] };
};

W.init = function () {
  const c = W.buildCenterline();
  W.C = c;
  W.ROAD_HALF = 4.2;   // half road width
  W.SHOULDER = 2.6;
  // Generate terrain height noise seeds
  W.rand = W.rng(2000);
  W.hillSeeds = [];
  for (let i = 0; i < 24; i++) W.hillSeeds.push({ x: W.rand()*2-1, z: W.rand()*2-1, a: 3+W.rand()*9, r: 60+W.rand()*160, p: W.rand()*6 });
  return W;
};

// Nearest point on centreline; returns {x,z,dir(tangent),dist(arc length),lat(signed lateral),idx}
W.project = function (x, z) {
  const pts = W.C.pts; let best = 1e18, bi = 0, bt = 0;
  // coarse search then local refine
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[i+1][0], bz = pts[i+1][1];
    const dx = bx-ax, dz = bz-az, L2 = dx*dx+dz*dz || 1;
    let t = ((x-ax)*dx + (z-az)*dz) / L2; t = Math.max(0, Math.min(1, t));
    const px = ax + dx*t, pz = az + dz*t, dd = (x-px)*(x-px) + (z-pz)*(z-pz);
    if (dd < best) { best = dd; bi = i; bt = t; }
  }
  const a = pts[bi], b = pts[bi+1];
  const tx = b[0]-a[0], tz = b[1]-a[1], tl = Math.hypot(tx,tz) || 1;
  const ux = tx/tl, uz = tz/tl;
  const px = a[0] + tx*bt, pz = a[1] + tz*bt;
  const dist = W.C.d[bi] + tl*bt;
  // signed lateral: right-hand normal is (-uz, ux)? use (uz,-ux) as right in XZ
  const lat = (x-px)*(-uz) + (z-pz)*(ux);
  return { x: px, z: pz, tx: ux, tz: uz, dist, lat, dist2: Math.sqrt(best), idx: bi };
};

// Point at arc distance s along route: {x,z,tx,tz}
W.at = function (s) {
  const d = W.C.d, pts = W.C.pts;
  s = Math.max(0, Math.min(W.C.len, s));
  let lo = 0, hi = d.length - 1;
  while (hi - lo > 1) { const m = (lo+hi)>>1; if (d[m] <= s) lo = m; else hi = m; }
  const t = (s - d[lo]) / ((d[hi]-d[lo]) || 1);
  const a = pts[lo], b = pts[hi];
  const tx = b[0]-a[0], tz = b[1]-a[1], tl = Math.hypot(tx,tz) || 1;
  return { x: a[0]+tx*t, z: a[1]+tz*t, tx: tx/tl, tz: tz/tl };
};

// Terrain height. Road has its own elevation curve (gentle hills); terrain blends to it near the road.
W.roadY = function (s) {
  // gentle elevation driven by arc length
  return 6 * Math.sin(s * 0.011) + 4 * Math.sin(s*0.0047 + 1.3) + 2 * Math.sin(s*0.031);
};
W.noise = function (x, z) {
  let h = 0;
  for (const h0 of W.hillSeeds) {
    const dx = x - h0.x*800, dz = z - h0.z*900;
    const d = Math.hypot(dx, dz);
    h += h0.a * Math.exp(-(d*d) / (2 * h0.r * h0.r)) * (1 + 0.2*Math.sin(h0.p + d*0.01));
  }
  h += 3 * Math.sin(x*0.02 + 0.5) * Math.cos(z*0.018);
  h += 1.5 * Math.sin(x*0.07) * Math.sin(z*0.06);
  return h;
};
// Height at world (x,z): blend between road elevation and noise terrain, with lake/gorge.
// Near the road the ground follows the road elevation; further out it rolls with noise.
W.height = function (x, z) {
  const pr = W.project(x, z);
  const roadH = W.roadY(pr.dist);
  const base = W.noise(x, z);
  const blend = Math.max(0, Math.min(1, (Math.abs(pr.lat) - W.ROAD_HALF) / 14));
  return roadH + base * blend;
};

// Lake region: circle near the final stretch. Water height constant.
W.LAKE = { x: 420, z: -1330, r: 180, y: -2.5 };
W.isLake = true;

// Height that ignores the lake (used for placing props)
W.groundY = function (x, z) {
  let y = W.height(x, z);
  const dl = Math.hypot(x - W.LAKE.x, z - W.LAKE.z);
  if (dl < W.LAKE.r + 40) {
    // bowl down to lake level
    const t = Math.max(0, Math.min(1, (dl - W.LAKE.r) / 40));
    y = W.LAKE.y - 2 + (y - (W.LAKE.y - 2)) * t;
  }
  return y;
};

W.inLake = function (x, z) { return Math.hypot(x - W.LAKE.x, z - W.LAKE.z) < W.LAKE.r; };

// Road surface height at a route position (used to sit car on road)
W.roadHeightAt = function (x, z) {
  return W.groundY(x, z);
};

W.FINISH_S = W.C.len;
W.STRAIGHT_NAMES = [];
W.SECTIONS = [
  { s: 0, name: 'Forest Lane' },
  { s: 0.18, name: 'Hay Fields' },
  { s: 0.34, name: 'Village Sweep' },
  { s: 0.5, name: 'The Gorge' },
  { s: 0.7, name: 'Hill Crest' },
  { s: 0.86, name: 'Lakeside' },
];
W.sectionName = function (s) {
  const f = s / W.C.len;
  let name = W.SECTIONS[0].name;
  for (const sec of W.SECTIONS) if (f >= sec.s) name = sec.name;
  return name;
};
W.regionAt = function (s) {
  const f = s / W.C.len;
  if (f < 0.18) return 'forest';
  if (f < 0.34) return 'farm';
  if (f < 0.5) return 'village';
  if (f < 0.7) return 'canyon';
  return 'lake';
};

// Road cross-section mesh. Build as triangle strips along route.
W.buildRoad = function (mesh) {
  const pts = W.C.pts, d = W.C.d;
  const W2 = W.ROAD_HALF, SH = W.SHOULDER;
  const asphalt = [0.22, 0.22, 0.24], asphaltD = [0.18, 0.18, 0.20];
  const edge = [0.92, 0.92, 0.86], centre = [0.95, 0.9, 0.5], shoulder = [0.42, 0.40, 0.30], grass = [0.30, 0.42, 0.18];
  const N = pts.length;
  const sideAt = (i) => {
    const a = pts[Math.max(0,i-1)], b = pts[Math.min(N-1,i+1)];
    const tx = b[0]-a[0], tz = b[1]-a[1], l = Math.hypot(tx,tz)||1;
    return { tx: tx/l, tz: tz/l, nx: -tz/l, nz: tx/l }; // right normal (nx,nz)
  };
  for (let i = 0; i < N - 1; i++) {
    const s0 = sideAt(i), s1 = sideAt(i+1);
    const p0 = pts[i], p1 = pts[i+1];
    const y0 = W.roadY(d[i]), y1 = W.roadY(d[i+1]);
    const ring = (p, s, y, off, wdt) => [p[0] + s.nx*off, y, p[1] + s.nz*off];
    // lateral offsets: road = [-W2, W2]; shoulder = [W2, W2+SH]
    const L = (p,s,y,o) => [p[0]+s.nx*o, y, p[1]+s.nz*o];
    const offs = [-W2-SH, -W2, -W2+0.35, -W2+0.7, W2-0.7, W2-0.35, W2, W2+SH];
    const cols = [grass, shoulder, edge, asphalt, asphalt, edge, shoulder, grass];
    for (let k = 0; k < offs.length - 1; k++) {
      const oA = offs[k], oB = offs[k+1];
      const cA = cols[k], cB = cols[k+1];
      const col = (k === 3 || k === 4) ? asphalt : (k < 3 ? cA : cB);
      // quads from i to i+1 at offsets oA..oB
      const a0 = L(p0,s0,y0+0.04,oA), b0 = L(p0,s0,y0+0.04,oB);
      const a1 = L(p1,s1,y1+0.04,oA), b1 = L(p1,s1,y1+0.04,oB);
      let c = col;
      // centre dashes: every ~12m of arc length
      if (k === 3 && (Math.floor(d[i] / 12) % 2 === 0)) c = centre;
      if (k === 3 && i % 1 === 0 && false) c = asphaltD;
      mesh.quad(a0, b0, b1, a1, c, 0);
    }
  }
};

W.Scenery = {};
