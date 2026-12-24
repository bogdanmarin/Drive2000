// ---- World: road spline, terrain, scenery and collision objects --------
// The route is a 2.4 km point-to-point course. We define a control polyline
// in plan view (x,z) with a section name per segment and smooth it with a
// Catmull-Rom spline. Road height is derived from a terrain function that
// the road sits on (with embankments) so the road is always continuous.

const SECTIONS = [
  { name: 'Forest Lane', until: 0.18 },
  { name: 'Patchwork Farmland', until: 0.36 },
  { name: 'Half-timbered Village', until: 0.50 },
  { name: 'Rocky Gorge', until: 0.68 },
  { name: 'Rolling Hills', until: 0.82 },
  { name: 'Lake Valley', until: 0.96 },
  { name: 'Belvedere', until: 1.01 },
];

// Control points (x,z) — a sweeping route going roughly east then north
const CTRL = [
  [0,0],[60,0],[140,6],[220,-4],[300,-20],[380,-10],[450,30],[500,90],[520,170],
  [490,250],[430,300],[380,340],[330,400],[280,430],[230,420],[190,380],[150,400],
  [100,450],[60,520],[20,580],[-40,600],[-100,640],[-120,700],[-80,770],[-20,800],
  [40,810],[110,780],[180,760],[260,800],[340,840],[410,830],[480,780],[540,740],[600,760],[660,820],[720,860],[790,850],[860,880]
];

// Catmull-Rom sampling of CTRL -> dense centreline with arc lengths
const ROAD = (() => {
  const pts = [];
  const N = CTRL.length;
  const STEPS = 40;
  for (let i = 0; i < N - 1; i++) {
    const p0 = CTRL[Math.max(0, i-1)], p1 = CTRL[i], p2 = CTRL[i+1], p3 = CTRL[Math.min(N-1, i+2)];
    for (let s = 0; s < STEPS; s++) {
      const t = s / STEPS, t2 = t*t, t3 = t2*t;
      const f = (a,b,c,d) => 0.5*((2*b) + (-a+c)*t + (2*a-5*b+4*c-d)*t2 + (-a+3*b-3*c+d)*t3);
      pts.push([f(p0[0],p1[0],p2[0],p3[0]), f(p0[1],p1[1],p2[1],p3[1])]);
    }
  }
  pts.push(CTRL[N-1].slice());
  // arc length
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i-1] + Math.hypot(pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1]));
  return { pts, L, total: L[L.length-1] };
})();

// Find centreline sample at arc length s (binary search) -> {x,z,tx,tz,heading,idx}
function roadAt(s) {
  const { pts, L, total } = ROAD;
  s = Math.max(0, Math.min(total, s));
  let lo = 0, hi = L.length - 1;
  while (hi - lo > 1) { const m = (lo+hi)>>1; if (L[m] <= s) lo = m; else hi = m; }
  const t = (s - L[lo]) / Math.max(1e-6, L[hi]-L[lo]);
  const a = pts[lo], b = pts[hi];
  const x = a[0] + (b[0]-a[0])*t, z = a[1] + (b[1]-a[1])*t;
  let tx = b[0]-a[0], tz = b[1]-a[1]; const l = Math.hypot(tx,tz) || 1; tx/=l; tz/=l;
  return { x, z, tx, tz, s, heading: Math.atan2(tx, tz), idx: lo };
}

// Nearest centreline point to world (x,z): returns {s, d (signed lateral), x, z, tx, tz}
function nearestRoad(x, z, hint = null) {
  const { pts, L } = ROAD;
  let best = Infinity, bi = 0;
  const start = hint != null ? Math.max(0, hint - 60) : 0;
  const end = hint != null ? Math.min(pts.length - 1, hint + 60) : pts.length - 1;
  for (let i = start; i <= end; i++) {
    const dx = pts[i][0]-x, dz = pts[i][1]-z, d2 = dx*dx+dz*dz;
    if (d2 < best) { best = d2; bi = i; }
  }
  // refine on the segment toward neighbour
  const r = roadAt(L[bi]);
  const dx = x - r.x, dz = z - r.z;
  const lat = dx * (-r.tz) + dz * r.tx; // signed lateral to the right of forward
  const along = dx * r.tx + dz * r.tz;
  return { s: L[bi] + along, d: lat, x: r.x, z: r.z, tx: r.tx, tz: r.tz, dist: Math.hypot(dx, dz) };
}

// Road half-width and surface
const ROAD_HALF = 4.2;     // asphalt half width (8.4m wide)
const SHOULDER = 1.6;      // gravel shoulder beyond asphalt

// Terrain height: base rolling hills + road-following embankment + valley lake + gorge
function terrainBase(x, z) {
  let h = 0;
  h += Math.sin(x*0.0045 + 1.1) * 14 + Math.cos(z*0.0052 - 0.4) * 12;
  h += Math.sin((x+z)*0.011) * 4 + Math.cos((x-z)*0.017) * 2.2;
  h += Math.sin(x*0.024 + z*0.013) * 1.4;
  // Lake valley (near the finale): depression centred near (300,840)
  const lx = 420, lz = 880; const ld = Math.hypot((x-lx)/1.4, (z-lz)/1.0);
  if (ld < 150) h -= (150 - ld) * 0.5 * Math.min(1, (150-ld)/40);
  // Gorge: depression around section between 480 and 700 along route
  return h;
}
// Road elevation profile is smooth: we pre-bake centreline heights so the road
// has gentle hills (not following tiny noise).
const ROAD_H = (() => {
  const { pts, L, total } = ROAD;
  const hs = pts.map((p, i) => {
    return terrainBase(p[0], p[1]) * 0.7 + 1.5;
  });
  // smooth a few passes
  let cur = hs.slice();
  for (let pass = 0; pass < 14; pass++) {
    const nxt = cur.slice();
    for (let i = 1; i < cur.length - 1; i++) nxt[i] = (cur[i-1] + 2*cur[i] + cur[i+1]) * 0.25;
    cur = nxt;
  }
  // start at 0 near the start line
  const h0 = cur[0];
  return cur.map(v => v - h0 + 0.12);
})();
function roadH(s) {
  const { L } = ROAD;
  s = Math.max(0, Math.min(ROAD.total, s));
  let lo = 0, hi = L.length - 1;
  while (hi - lo > 1) { const m = (lo+hi)>>1; if (L[m] <= s) lo = m; else hi = m; }
  const t = (s - L[lo]) / Math.max(1e-6, L[hi]-L[lo]);
  return ROAD_H[lo] + (ROAD_H[hi]-ROAD_H[lo]) * t;
}

// Ground height at (x,z): blends the road height near the road to base terrain
function groundH(x, z) {
  const nr = nearestRoad(x, z);
  const rh = roadH(nr.s);
  const base = terrainBase(x, z) * 0.7 + 1.5 - (terrainBase(0,0)*0.7+1.5) + 0.12 - (ROAD_H[0] - 0.12 + 0.0 ) * 0;
  const ad = Math.abs(nr.d);
  // distance-blended: near road -> road elevation (flat shoulder), far -> base terrain
  const w = Math.min(1, Math.max(0, (ad - ROAD_HALF) / 14));
  const shoulderH = rh - 0.06;
  // lake: override with water surface
  return shoulderH * (1 - w) + base * w;
}

// ---- Scenery + collision objects ---------------------------------------
// Each object: {type, x, y, z, r (collision radius), h, kind: 'solid'|'foliage'|'prop'|'water'}
const OBJECTS = [];
const WATER = { x: 420, z: 880, r: 128, y: -2.0 };

function buildWorld(R) {
  const rnd = rng(20260424);
  const mbFoliage = M.MB(), mbTrunk = M.MB();
  const mbRock = M.MB(), mbHouse = M.MB(), mbRoof = M.MB(), mbFence = M.MB();
  const mbGround = M.MB(), mbRoad = M.MB(), mbPole = M.MB(), mbWater = M.MB();
  const mbBuild = M.MB();
  const mbSky = M.MB();

  // ---- Road: ribbon with asphalt, edge lines, centre markings, shoulders
  const N = ROAD.pts.length;
  const roadRows = [], shoulderRows = [];
  const dashRows = [];
  for (let i = 0; i < N; i++) {
    const s = ROAD.L[i];
    const r = roadAt(s);
    const hL = roadH(s);
    const rxn = -r.tz, rzn = r.tx; // right-hand normal
    roadRows.push([
      [r.x - rxn*ROAD_HALF, hL + 0.02, r.z - rzn*ROAD_HALF],
      [r.x + rxn*ROAD_HALF, hL + 0.02, r.z + rzn*ROAD_HALF]
    ]);
    const sh = SHOULDER + ROAD_HALF;
    shoulderRows.push([
      [r.x - rxn*sh, hL - 0.04, r.z - rzn*sh],
      [r.x + rxn*sh, hL - 0.04, r.z + rzn*sh]
    ]);
  }
  // Asphalt: rows of 2 verts, use loft (C=2 => quad strip)
  const asphRows = roadRows.map(row => [row[0], row[1]]);
  mbRoad.loft(asphRows, 0.20, 0.205, 0.215, false);
  // shoulder (gravel, lighter brown-grey)
  mbRoad.loft(shoulderRows.map(r => [r[0], r[1]]), 0.46, 0.40, 0.32, false);

  // edge lines & centre dashes as thin strips slightly above asphalt
  const edge = (side, width, r,g,b) => {
    const rows = [];
    for (let i = 0; i < N; i++) {
      const s = ROAD.L[i]; const rr = roadAt(s); const hL = roadH(s) + 0.035;
      const rxn = -rr.tz, rzn = rr.tx;
      const off = side * (ROAD_HALF - 0.35);
      const cx = rr.x + rxn*off, cz = rr.z + rzn*off;
      rows.push([[cx - rxn*width, hL, cz - rzn*width], [cx + rxn*width, hL, cz + rzn*width]]);
    }
    mbRoad.loft(rows, r, g, b, false);
  };
  edge(-1, 0.09, 0.95, 0.95, 0.92);
  edge(1, 0.09, 0.95, 0.95, 0.92);
  // centre dashes: alternating along arc length
  for (let i = 0; i + 1 < N; i += 2) {
    if (Math.floor(i / 2) % 4 === 0) {
      // dash of ~2 samples
      const rows = [];
      for (let k = 0; k < 2 && i+k < N; k++) {
        const s = ROAD.L[i+k]; const rr = roadAt(s); const hL = roadH(s) + 0.04;
        const rxn = -rr.tz, rzn = rr.tx;
        rows.push([[rr.x - rxn*0.07, hL, rr.z - rzn*0.07], [rr.x + rxn*0.07, hL, rr.z + rzn*0.07]]);
      }
      if (rows.length === 2) mbRoad.loft(rows, 0.92, 0.9, 0.78, false);
    }
  }

  // ---- Terrain: grid around the route
  const G = 140, span = 1000, cx0 = 380, cz0 = 380;
  const groundRows = [];
  for (let gz = 0; gz <= G; gz++) {
    const row = [];
    for (let gx = 0; gx <= G; gx++) {
      const x = cx0 - span*0.5 + gx * span / G;
      const z = cz0 - span*0.5 + gz * span / G;
      row.push([x, groundH(x, z), z]);
    }
    groundRows.push(row);
  }
  // colour per vertex by biome zone via a separate ground mesh loft with colour
  const gp = M.MB();
  const gColor = (x, z, y) => {
    const nr = nearestRoad(x, z);
    // lake / water
    const wd = Math.hypot((x-WATER.x), (z-WATER.z));
    let r = 0.27, g = 0.52, b = 0.21;
    if (y < 1.4) { r = 0.29; g = 0.50; b = 0.23; }
    // farmland (mid-route) grain tones
    if (nr.s > 0.2*ROAD.total && nr.s < 0.34*ROAD.total) { r = 0.52; g = 0.62; b = 0.26; }
    // gorge rocks
    if (nr.s > 0.50*ROAD.total && nr.s < 0.62*ROAD.total) { r = 0.52; g = 0.44; b = 0.33; }
    if (y > 9) { r = 0.36; g = 0.40; b = 0.22; }
    if (wd < WATER.r + 3) { r = 0.52; g = 0.50; b = 0.30; }
    return [r, g, b];
  };
  for (let gz = 0; gz < G; gz++) for (let gx = 0; gx < G; gx++) {
    const a = groundRows[gz][gx], b = groundRows[gz][gx+1], c = groundRows[gz+1][gx+1], d = groundRows[gz+1][gx];
    const base = gp.p.length / 3;
    const mid = [(a[0]+c[0])/2, (a[1]+c[1])/2, (a[2]+c[2])/2];
    const col = gColor(mid[0], mid[2], mid[1]);
    const add = (q) => {
      const n = [0, 1, 0];
      gp.v(q[0], q[1], q[2], n[0], n[1], n[2], col[0] + (rnd()-0.5)*0.03, col[1] + (rnd()-0.5)*0.03, col[2]);
    };
    add(a); add(b); add(c); add(d);
    gp.quad(base, base+3, base+2, base+1);
  }
  // compute proper normals for the terrain
  for (let i = 0; i < gp.p.length; i += 3) {}
  computeNormals(gp);
  R.groundMesh = R.upload(gp.done());

  // ---- Water (lake)
  const wr = [];
  const WR = 22;
  for (let k = 0; k <= WR; k++) {
    const row = [];
    const ang = k / WR * Math.PI * 2;
    row.push([WATER.x, WATER.y, WATER.z]);
    for (let j = 0; j <= 1; j++) {
      const rad = j === 0 ? 0 : WATER.r;
      row.push([WATER.x + Math.cos(ang)*rad, WATER.y, WATER.z + Math.sin(ang)*rad]);
    }
    wr.push(row);
  }
  // simple disk via triangle fan
  mbWater.v(WATER.x, WATER.y, WATER.z, 0, 1, 0, 0.12, 0.42, 0.58);
  const ringStart = 1;
  for (let k = 0; k < 48; k++) {
    const a = k / 48 * Math.PI * 2;
    mbWater.v(WATER.x + Math.cos(a)*WATER.r, WATER.y, WATER.z + Math.sin(a)*WATER.r, 0,1,0, 0.12,0.40,0.56);
  }
  for (let k = 0; k < 48; k++) mbWater.tri(0, 1 + k, 1 + (k+1)%48);
  R.waterMesh = R.upload(mbWater.done());

  // ---- Helper to add solid objects
  const addObj = (o) => OBJECTS.push(o);

  // ---- Trees: layered conifers and broadleaf, placed away from road
  const treeProto = [];
  // Conifer: trunk + 3 stacked cones (lofted) in several shades
  const conifer = (greens) => {
    const m = M.MB();
    m.box(0, 1.2, 0, 0.18, 1.2, 0.18, 0.36, 0.22, 0.12);
    const tiers = [[2.2, 2.9, 1.5], [3.6, 2.5, 1.1], [5.0, 2.0, 0.8]];
    for (let t = 0; t < tiers.length; t++) {
      const [y0, rad, hgt] = tiers[t];
      const rows = [
        [[0, y0+hgt, 0]],
        [0,1,2,3,4,5,6,7,8,9,10,11].map(j => [Math.cos(j/12*Math.PI*2)*rad, y0, Math.sin(j/12*Math.PI*2)*rad])
      ];
      // build cone as fan
      const base = m.p.length / 3;
      const cc = greens[t % greens.length];
      m.v(0, y0+hgt, 0, 0,1,0, cc[0],cc[1],cc[2]);
      for (let j = 0; j < 12; j++) {
        const a = j/12*Math.PI*2;
        m.v(Math.cos(a)*rad, y0, Math.sin(a)*rad, Math.cos(a), 0.5, Math.sin(a), cc[0]*0.9, cc[1]*0.9, cc[2]*0.9);
      }
      for (let j = 0; j < 12; j++) m.tri(base, base+1+j, base+1+(j+1)%12);
    }
    return m.done();
  };
  const broadleaf = (cols) => {
    const m = M.MB();
    m.box(0, 1.0, 0, 0.2, 1.0, 0.2, 0.34, 0.24, 0.14);
    // irregular crown made of 4 offset spheres approximated by octahedral blobs
    const blobs = [[0,3.2,0,1.9],[1.1,2.7,0.5,1.2],[-0.9,2.9,-0.4,1.3],[0.2,4.3,-0.6,1.1]];
    for (let k = 0; k < blobs.length; k++) {
      const [bx,by,bz,br] = blobs[k];
      const c = cols[k % cols.length];
      const rows = [];
      const SEG = 8;
      for (let i = 0; i <= SEG; i++) {
        const th = i / SEG * Math.PI;
        const row = [];
        for (let j = 0; j < 10; j++) {
          const ph = j/10*Math.PI*2;
          row.push([bx + Math.sin(th)*Math.cos(ph)*br, by + Math.cos(th)*br*0.9, bz + Math.sin(th)*Math.sin(ph)*br]);
        }
        rows.push(row);
      }
      m.loft(rows, c[0], c[1], c[2], true);
    }
    return m.done();
  };
  const cols = { pine: [[0.10,0.30,0.16],[0.13,0.36,0.18],[0.08,0.24,0.13]], oak: [[0.26,0.46,0.15],[0.31,0.52,0.18],[0.22,0.40,0.12]] };
  const treeGeom = {
    pine: [conifer(cols.pine), conifer([[0.11,0.33,0.17],[0.09,0.26,0.14]])],
    oak: [broadleaf(cols.oak), broadleaf([[0.35,0.58,0.20],[0.27,0.44,0.15]])],
  };
  const TG = {};
  for (const k of Object.keys(treeGeom)) TG[k] = treeGeom[k].map(g => R.upload(g));
  R.treeHandles = TG;

  // Place trees in clusters away from road
  const place = (count, kind, rMin, rMax) => {
    for (let k = 0; k < count; k++) {
      const s = rnd() * ROAD.total;
      const r = roadAt(s);
      const side = rnd() < 0.5 ? -1 : 1;
      const off = ROAD_HALF + 4 + rnd() * (rMax - ROAD_HALF - 4);
      const x = r.x - (-r.tz) * off * side;
      const z = r.z - (r.tx) * off * side;
      if (Math.abs(Math.hypot(x - WATER.x, z - WATER.z) - WATER.r) < 6) continue;
      if (Math.hypot(x-WATER.x, z-WATER.z) < WATER.r + 4) continue;
      const scale = 0.85 + rnd() * 0.7;
      const hdl = groundH(x, z);
      const variant = rnd() < 0.5 ? 0 : 1;
      addObj({ kind: 'tree', x, y: hdl, z, r: 0.85*scale, h: 5*scale, scale, tr: TG[kind][variant], rot: rnd()*6.28, solid: 'foliage' });
    }
  };
  place(260, 'pine', 0, 230);
  place(170, 'oak', 0, 200);
  place(90, 'oak', 0, 120);

  // Hedgerows & bushes along some stretches of farmland
  const bushGeom = (c) => {
    const m = M.MB();
    const rows = [];
    for (let i = 0; i <= 6; i++) {
      const th = i/6*Math.PI;
      const row = [];
      for (let j = 0; j < 8; j++) {
        const ph = j/8*Math.PI*2;
        row.push([Math.sin(th)*Math.cos(ph)*1.1, Math.cos(th)*0.75 + 0.75, Math.sin(th)*Math.sin(ph)*1.1]);
      }
      rows.push(row);
    }
    m.loft(rows, c[0], c[1], c[2], true);
    return m.done();
  };
  const bushG = [R.upload(bushGeom([0.22,0.44,0.14])), R.upload(bushGeom([0.30,0.50,0.18]))];
  R.bushHandles = bushG;
  for (let k = 0; k < 220; k++) {
    const s = rnd() * ROAD.total;
    const r = roadAt(s);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 2.4 + rnd() * 10;
    const x = r.x - (-r.tz) * off * side;
    const z = r.z - (r.tx) * off * side;
    if (Math.hypot(x-WATER.x, z-WATER.z) < WATER.r + 3) continue;
    const scale = 0.8 + rnd()*0.6;
    addObj({ kind: 'bush', x, y: groundH(x,z), z, r: 1.0*scale, h: 1.5*scale, scale, tr: bushG[k%2], rot: rnd()*6.28, solid: 'foliage' });
  }

  // Rocks in the gorge (solid, bounce)
  const rockGeom = (seed) => {
    const rr = rng(seed);
    const m = M.MB();
    const rows = [];
    const SEG = 6;
    for (let i = 0; i <= SEG; i++) {
      const th = i/SEG*Math.PI;
      const row = [];
      for (let j = 0; j < 9; j++) {
        const ph = j/9*Math.PI*2;
        const rad = 1 + (rr()-0.5)*0.3;
        row.push([Math.sin(th)*Math.cos(ph)*rad, Math.cos(th)*0.7*rad, Math.sin(th)*Math.sin(ph)*rad]);
      }
      rows.push(row);
    }
    m.loft(rows, 0.46+rr()*0.1, 0.42+rr()*0.08, 0.36+rr()*0.06, true);
    return m.done();
  };
  R.rockHandles = [1,2,3,4].map(s => R.upload(rockGeom(s*77)));
  const rockPlace = (count, sMin, sMax, offMin, offMax) => {
    for (let k = 0; k < count; k++) {
      const s = sMin + rnd()*(sMax - sMin);
      const r = roadAt(s * ROAD.total);
      const side = rnd() < 0.5 ? -1 : 1;
      const off = offMin + rnd()*(offMax-offMin);
      const x = r.x - (-r.tz) * off * side;
      const z = r.z - (r.tx) * off * side;
      const sc = 0.9 + rnd()*1.6;
      addObj({ kind: 'rock', x, y: groundH(x,z) - 0.4, z, r: 1.3*sc, h: 1.2*sc, scale: sc, tr: R.rockHandles[k%4], rot: rnd()*6.28, solid: 'solid' });
    }
  };
  rockPlace(40, 0.50, 0.68, ROAD_HALF+3, ROAD_HALF+14);
  rockPlace(14, 0.14, 0.20, ROAD_HALF+3, ROAD_HALF+10);

  // Half-timbered houses + church in village (0.36..0.50)
  const houseGeom = (wallCol, trimCol) => {
    const m = M.MB();
    m.box(0, 1.6, 0, 2.6, 1.6, 2.1, wallCol[0], wallCol[1], wallCol[2]); // walls
    // timber beams (dark) on front face
    for (let k = -1; k <= 1; k++) m.box(k*1.4, 1.6, 2.14, 0.08, 1.6, 0.05, trimCol[0], trimCol[1], trimCol[2]);
    m.box(0, 2.9, 2.12, 2.6, 0.08, 0.05, trimCol[0], trimCol[1], trimCol[2]);
    // roof: two sloped planes, ridge along x
    const rrows = [
      [[-3.0,3.2,-2.6],[ 3.0,3.2,-2.6]],
      [[-3.0,3.2, 2.6],[ 3.0,3.2, 2.6]],
      [[-3.0,3.2,-2.6],[ 3.0,3.2,-2.6]],
    ];
    // Gable roof as a prism: built from quads
    const ridge = 4.6;
    const lo = 3.1;
    const verts = [
      [-3.0, lo,-2.6],[3.0, lo,-2.6],[3.0, lo, 2.6],[-3.0, lo, 2.6],
      [-3.0, ridge,0],[3.0, ridge,0]
    ];
    // Roof slope left (z<0) and right (z>0)
    const rq = (a,b,c,d, nx,ny,nz) => {
      const b0 = m.p.length/3;
      m.v(a[0],a[1],a[2],nx,ny,nz,0.42,0.22,0.16);
      m.v(b[0],b[1],b[2],nx,ny,nz,0.42,0.22,0.16);
      m.v(c[0],c[1],c[2],nx,ny,nz,0.42,0.22,0.16);
      m.v(d[0],d[1],d[2],nx,ny,nz,0.42,0.22,0.16);
      m.quad(b0,b0+1,b0+2,b0+3);
    };
    rq([-3.2,lo,-2.8],[3.2,lo,-2.8],[3.2,ridge,0],[-3.2,ridge,0], 0,0.6,-0.8);
    rq([-3.2,lo, 2.8],[-3.2,ridge,0],[3.2,ridge,0],[3.2,lo, 2.8], 0,0.6,0.8);
    return m.done();
  };
  const houseCols = [[[0.94,0.90,0.78],[0.25,0.15,0.09]], [[0.88,0.80,0.66],[0.28,0.16,0.10]]];
  R.houseHandles = houseCols.map(hc => R.upload(houseGeom(hc[0], hc[1])));
  const vStart = 0.37, vEnd = 0.49;
  for (let k = 0; k < 10; k++) {
    const s = (vStart + (vEnd-vStart)*(k/10)) * ROAD.total;
    const r = roadAt(s);
    const side = k % 2 === 0 ? -1 : 1;
    const off = ROAD_HALF + 6 + (k%3)*2;
    const x = r.x - (-r.tz) * off * side;
    const z = r.z - (r.tx) * off * side;
    const ry = Math.atan2(r.tx, r.tz) + (side>0?0:Math.PI);
    addObj({ kind: 'house', x, y: groundH(x,z), z, r: 3.2, h: 4.8, scale: 1, tr: R.houseHandles[k%2], rot: ry, solid: 'solid' });
  }
  // Church spire near village centre (~0.42)
  const churchG = (() => {
    const m = M.MB();
    m.box(0, 3.5, 0, 3.0, 3.5, 3.0, 0.92, 0.88, 0.76);
    m.box(0, 7.2, 0, 1.4, 0.4, 1.4, 0.82, 0.80, 0.74);
    // spire (pyramid)
    const b0 = m.p.length/3;
    m.v(-1.6,7.6,-1.6,0,0.7,-0.7,0.42,0.36,0.32);
    m.v(1.6,7.6,-1.6,0,0.7,-0.7,0.42,0.36,0.32);
    m.v(1.6,7.6,1.6,0,0.7,0.7,0.42,0.36,0.32);
    m.v(-1.6,7.6,1.6,0,0.7,0.7,0.42,0.36,0.32);
    m.v(0,12.0,0,0,1,0,0.45,0.30,0.22);
    m.tri(b0,b0+1,b0+4); m.tri(b0+1,b0+2,b0+4); m.tri(b0+2,b0+3,b0+4); m.tri(b0+3,b0,b0+4);
    return m.done();
  })();
  R.churchHandle = R.upload(churchG);
  {
    const s = 0.44*ROAD.total, r = roadAt(s);
    const off = ROAD_HALF + 12;
    const x = r.x + (-r.tz)*off, z = r.z + r.tx*off;
    addObj({ kind: 'church', x, y: groundH(x,z), z, r: 3.4, h: 12, scale: 1, tr: R.churchHandle, rot: Math.atan2(r.tx,r.tz), solid: 'solid' });
  }

  // Barns and silos in farmland
  const barnG = (() => {
    const m = M.MB();
    m.box(0, 2.0, 0, 3.5, 2.0, 2.5, 0.62, 0.18, 0.14);
    // gable roof
    const b0 = m.p.length/3, lo = 4.0, ridge = 5.6;
    const rq = (a,b,c,d,nx,ny,nz) => { const q = m.p.length/3; m.v(a[0],a[1],a[2],nx,ny,nz,0.22,0.22,0.24); m.v(b[0],b[1],b[2],nx,ny,nz,0.22,0.22,0.24); m.v(c[0],c[1],c[2],nx,ny,nz,0.22,0.22,0.24); m.v(d[0],d[1],d[2],nx,ny,nz,0.22,0.22,0.24); m.quad(q,q+1,q+2,q+3); };
    rq([-3.7,lo,-2.8],[3.7,lo,-2.8],[3.7,ridge,0],[-3.7,ridge,0],0,0.6,-0.8);
    rq([-3.7,lo,2.8],[-3.7,ridge,0],[3.7,ridge,0],[3.7,lo,2.8],0,0.6,0.8);
    // white trim door
    m.box(0, 1.2, 2.55, 0.9, 1.2, 0.05, 0.95, 0.95, 0.9);
    return m.done();
  })();
  const silo = (() => {
    const m = M.MB();
    const rows = [];
    for (let i = 0; i <= 6; i++) {
      const row = [];
      for (let j = 0; j < 14; j++) {
        const a = j/14*Math.PI*2;
        row.push([Math.cos(a)*1.6, i*1.1, Math.sin(a)*1.6]);
      }
      rows.push(row);
    }
    m.loft(rows, 0.82, 0.84, 0.82, true);
    // dome cap
    const b0 = m.p.length/3;
    m.v(0,8.0,0,0,1,0,0.62,0.64,0.66);
    for (let j = 0; j < 14; j++) { const a=j/14*Math.PI*2; m.v(Math.cos(a)*1.6,6.6,Math.sin(a)*1.6,Math.cos(a),0.3,Math.sin(a),0.62,0.64,0.66); }
    for (let j = 0; j < 14; j++) m.tri(b0, b0+1+j, b0+1+(j+1)%14);
    return m.done();
  })();
  R.barnHandle = R.upload(barnG);
  R.siloHandle = R.upload(silo);
  for (let k = 0; k < 6; k++) {
    const s = (0.18 + k*0.035) * ROAD.total, r = roadAt(s);
    const off = ROAD_HALF + 11 + (k%2)*4;
    const side = k%2===0 ? -1 : 1;
    const x = r.x - (-r.tz)*off*side, z = r.z - r.tx*off*side;
    addObj({ kind: 'barn', x, y: groundH(x,z), z, r: 4.2, h: 6, scale: 1, tr: R.barnHandle, rot: Math.atan2(r.tx,r.tz)+(side>0?0:Math.PI), solid: 'solid' });
  }
  for (let k = 0; k < 3; k++) {
    const s = (0.25 + k*0.03)*ROAD.total, r = roadAt(s);
    const off = ROAD_HALF+14;
    const x = r.x + (-r.tz)*off, z = r.z + r.tx*off;
    addObj({ kind: 'silo', x, y: groundH(x,z), z, r: 1.7, h: 8.2, scale: 1, tr: R.siloHandle, rot: 0, solid: 'solid' });
  }

  // Hay bales in farmland (light props, knockable)
  const baleG = (() => {
    const m = M.MB();
    const rows = [];
    for (let i = 0; i <= 6; i++) {
      const th = i/6*Math.PI;
      const row = [];
      for (let j = 0; j < 12; j++) {
        const ph = j/12*Math.PI*2;
        row.push([Math.sin(th)*Math.cos(ph)*1.0, Math.cos(th)*0.9 + 0.9, Math.sin(th)*Math.sin(ph)*1.0]);
      }
      rows.push(row);
    }
    m.loft(rows, 0.86, 0.72, 0.30, true);
    return m.done();
  })();
  R.baleHandle = R.upload(baleG);
  for (let k = 0; k < 36; k++) {
    const s = (0.18 + rnd()*0.16)*ROAD.total, r = roadAt(s);
    const side = rnd()<0.5?-1:1;
    const off = ROAD_HALF + 3.6 + rnd()*12;
    const x = r.x - (-r.tz)*off*side, z = r.z - r.tx*off*side;
    addObj({ kind: 'bale', x, y: groundH(x,z), z, r: 1.0, h: 1.8, scale: 1, tr: R.baleHandle, rot: rnd()*6.28, solid: 'prop' });
  }

  // Reflector posts and utility poles along the road
  const postG = (() => {
    const m = M.MB();
    m.box(0, 0.8, 0, 0.09, 0.8, 0.09, 0.9, 0.9, 0.85);
    m.box(0, 1.5, 0.1, 0.10, 0.12, 0.05, 0.95, 0.2, 0.12);
    return m.done();
  })();
  R.postHandle = R.upload(postG);
  for (let s = 40; s < ROAD.total - 20; s += 36) {
    const r = roadAt(s);
    const x = r.x + (-r.tz)*(ROAD_HALF+1.2), z = r.z + r.tx*(ROAD_HALF+1.2);
    addObj({ kind: 'post', x, y: roadH(s), z, r: 0.25, h: 1.6, scale: 1, tr: R.postHandle, rot: Math.atan2(r.tx,r.tz), solid: 'prop' });
  }
  // Utility poles (solid, poles and wires)
  const poleG = (() => {
    const m = M.MB();
    m.box(0, 4.5, 0, 0.18, 4.5, 0.18, 0.40, 0.28, 0.18);
    m.box(0, 8.8, 0, 1.2, 0.12, 0.12, 0.35, 0.25, 0.16);
    return m.done();
  })();
  R.poleHandle = R.upload(poleG);
  for (let s = 120; s < ROAD.total - 80; s += 210) {
    const r = roadAt(s);
    const x = r.x + (-r.tz)*(ROAD_HALF+2.8), z = r.z + r.tx*(ROAD_HALF+2.8);
    addObj({ kind: 'pole', x, y: groundH(x,z), z, r: 0.25, h: 9, scale: 1, tr: R.poleHandle, rot: Math.atan2(r.tx,r.tz), solid: 'solid' });
  }

  // Fence rails along farmland (solid-ish prop, knockable)
  const fenceG = (() => {
    const m = M.MB();
    m.box(0, 0.6, 0, 1.6, 0.6, 0.05, 0.60, 0.44, 0.26);
    m.box(0, 1.1, 0, 1.6, 0.05, 0.05, 0.55, 0.40, 0.24);
    return m.done();
  })();
  R.fenceHandle = R.upload(fenceG);
  for (let s = 0.2*ROAD.total; s < 0.32*ROAD.total; s += 3.5) {
    const r = roadAt(s);
    const x = r.x + (-r.tz)*(ROAD_HALF+1.6), z = r.z + r.tx*(ROAD_HALF+1.6);
    addObj({ kind: 'fence', x, y: groundH(x,z), z, r: 0.9, h: 1.2, scale: 1, tr: R.fenceHandle, rot: Math.atan2(r.tx,r.tz), solid: 'prop' });
  }

  // Boulders beside the finish
  const finishS = ROAD.total;
  // Finish barrier (solid) across road at end (a low fence/hedge end)
  // Finish belvedere / overlook and scenic vista marker
  const bel = (() => {
    const m = M.MB();
    // platform
    m.box(0, 0.6, 0, 8, 0.6, 5, 0.58, 0.54, 0.46);
    // columns
    for (const [x,z] of [[-7,-4],[7,-4],[-7,4],[7,4]]) m.box(x, 2.2, z, 0.5, 1.6, 0.5, 0.92, 0.88, 0.78);
    // roof
    m.box(0, 4.2, 0, 8.4, 0.25, 5.4, 0.36, 0.22, 0.14);
    return m.done();
  })();
  R.belHandle = R.upload(bel);
  {
    const r = roadAt(ROAD.total);
    const off = ROAD_HALF + 12;
    const x = r.x + (-r.tz)*off, z = r.z + r.tx*off;
    addObj({ kind: 'belvedere', x, y: groundH(x,z), z, r: 8, h: 4.8, scale: 1, tr: R.belHandle, rot: Math.atan2(r.tx,r.tz), solid: 'solid' });
  }
  // Jetty / boats near the lake
  const jettyG = (() => {
    const m = M.MB();
    m.box(0, 0.25, 0, 0.9, 0.25, 6, 0.46, 0.34, 0.22);
    return m.done();
  })();
  R.jettyHandle = R.upload(jettyG);
  for (let k = 0; k < 2; k++) {
    const x = WATER.x - WATER.r + 4, z = WATER.z - 6 + k*12;
    addObj({ kind: 'jetty', x, y: WATER.y+0.1, z, r: 0.9, h: 0.5, scale: 1, tr: R.jettyHandle, rot: 0, solid: 'solid' });
  }
  // Stone walls along gorge
  const wallG = (() => {
    const m = M.MB();
    m.box(0, 0.6, 0, 2.5, 0.6, 0.4, 0.55, 0.52, 0.46);
    return m.done();
  })();
  R.wallHandle = R.upload(wallG);
  for (let s = 0.52*ROAD.total; s < 0.66*ROAD.total; s += 5.0) {
    const r = roadAt(s);
    const x = r.x + (-r.tz)*(ROAD_HALF+2.2), z = r.z + r.tx*(ROAD_HALF+2.2);
    addObj({ kind: 'wall', x, y: groundH(x,z), z, r: 1.2, h: 1.2, scale: 1, tr: R.wallHandle, rot: Math.atan2(r.tx,r.tz), solid: 'solid' });
  }

  // Finish gate: a plain gantry marking the line
  // Keep road clear; not an object.

  // Background distant hills handled by terrain; add a far treeline ring
  // ... (terrain extends to span 1000 so horizon is covered)

  R.objectsBuilt = true;
}

// Compute vertex normals for a mesh (triangles from indices)
function computeNormals(mb) {
  const n = new Float32Array(mb.p.length);
  for (let i = 0; i < mb.i.length; i += 3) {
    const a = mb.i[i]*3, b = mb.i[i+1]*3, c = mb.i[i+2]*3;
    const ux = mb.p[b]-mb.p[a], uy = mb.p[b+1]-mb.p[a+1], uz = mb.p[b+2]-mb.p[a+2];
    const vx = mb.p[c]-mb.p[a], vy = mb.p[c+1]-mb.p[a+1], vz = mb.p[c+2]-mb.p[a+2];
    const nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
    for (const k of [a,b,c]) { n[k]+=nx; n[k+1]+=ny; n[k+2]+=nz; }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i],n[i+1],n[i+2]) || 1;
    mb.n[i] = n[i]/l; mb.n[i+1] = n[i+1]/l; mb.n[i+2] = n[i+2]/l;
  }
}
