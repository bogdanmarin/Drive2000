// Scenery: terrain, road, trees, rocks, buildings, props, water and collision list.
'use strict';
const SC = {};

// Collision objects: {type:'circle'|'box', x,z,r, solid:'rock'|'tree'|'bush'|'post'|'building'|'hay'|'fence', hp}
SC.colliders = [];

SC.build = function (gl) {
  const rnd = W.rng(7);
  const C = W.C;
  const L = C.len;

  // ---- Terrain grid (ground around route) ----
  const terrain = new R.Mesh();
  const G = 240, S = 40; // grid size and cell size (m)
  for (let gx = -G; gx < G; gx++) for (let gz = -G; gz < G; gz++) {
    const x0 = gx*S/4 + 0, z0 = gz*S/4 + 0;
    // quads of 10m
    const x1 = x0 + S/4, z1 = z0 + S/4;
    const y00 = W.groundY(x0, z0), y10 = W.groundY(x1, z0), y11 = W.groundY(x1, z1), y01 = W.groundY(x0, z1);
    // colour: grass with variation; lake area sand/water
    const cx = (x0+x1)/2, cz = (z0+z1)/2;
    const n = 0.85 + 0.15 * Math.sin(cx*0.07) * Math.cos(cz*0.05);
    let col = [0.26*n, 0.44*n, 0.15*n];
    if (W.inLake(cx, cz)) col = [0.30, 0.38, 0.22];
    // darker/browner on steeper or higher ground
    const h = (y00+y10+y11+y01)/4;
    if (h > 14) col = [0.38*n, 0.36*n, 0.2*n];
    // skip cells exactly on road to avoid z-fight (road sits 0.04 above road height)
    const pr = W.project(cx, cz);
    const onRoad = Math.abs(pr.lat) < W.ROAD_HALF + W.SHOULDER + 0.5;
    if (onRoad) {
      // road cells are still needed for continuity under shoulder; draw slightly lower
      col = [0.30*n, 0.40*n, 0.18*n];
    }
    terrain.quad([x0, y00, z0], [x0, y01, z1], [x1, y11, z1], [x1, y10, z0], col);
  }
  // lake water
  const lk = W.LAKE;
  const water = new R.Mesh();
  const LS = 48;
  for (let i = 0; i < LS; i++) for (let j = 0; j < LS; j++) {
    const a = (i/LS)*Math.PI*2, b = ((i+1)/LS)*Math.PI*2;
    const r0 = (j/LS)*lk.r, r1 = ((j+1)/LS)*lk.r;
    const p = (ang, r) => [lk.x + Math.cos(ang)*r, lk.y, lk.z + Math.sin(ang)*r];
    const c = [0.14, 0.42, 0.62];
    water.quad(p(a, r0), p(b, r0), p(b, r1), p(a, r1), c);
  }
  // Lake shore sand rim
  for (let i = 0; i < 64; i++) {
    const a0 = i/64*Math.PI*2, a1 = (i+1)/64*Math.PI*2;
    const p = (ang, r, y) => [lk.x+Math.cos(ang)*r, y, lk.z+Math.sin(ang)*r];
    terrain.quad(p(a0,lk.r,lk.y+0.02), p(a1,lk.r,lk.y+0.02), p(a1,lk.r+6,lk.y+0.4), p(a0,lk.r+6,lk.y+0.4), [0.7,0.65,0.45]);
  }

  // ---- Road ----
  const road = new R.Mesh();
  W.buildRoad(road);

  // ---- Props ----
  const props = new R.Mesh();   // static, opaque solid props
  const foliage = new R.Mesh(); // trees and bushes (sway)
  const rocks = new R.Mesh();
  const misc = new R.Mesh();    // fences, poles etc.

  const colliders = SC.colliders;
  const addCirc = (x, z, r, kind, hp) => colliders.push({ x, z, r, kind, hp: hp || 0, alive: true });

  // Sample route positions and place trees/rocks with a clearance from road.
  const roadClear = W.ROAD_HALF + W.SHOULDER + 2.2;
  let placed = 0;
  const tryPlace = (x, z, minClear) => {
    const pr = W.project(x, z);
    if (Math.abs(pr.lat) < minClear) return false;
    if (W.inLake(x, z)) return false;
    return true;
  };

  // Trees (layered conifers and broadleaves)
  for (let k = 0; k < 900; k++) {
    const s = rnd() * L;
    const p = W.at(s);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = roadClear + 2 + rnd()*70;
    const nx = -p.tz, nz = p.tx;
    const x = p.x + nx*off*side, z = p.z + nz*off*side;
    if (W.inLake(x, z)) continue;
    if (Math.hypot(x - 420, z + 1330) < 200) continue;
    const y = W.groundY(x, z);
    const pr = W.project(x, z);
    if (Math.abs(pr.lat) < roadClear) continue;
    const kind = rnd();
    const sc = 0.8 + rnd()*0.8;
    if (kind < 0.55) SC.conifer(foliage, x, y, z, sc, rnd, colliders, rnd);
    else SC.broadleaf(foliage, x, y, z, sc, rnd, colliders, rnd);
    placed++;
  }
  // Bushes and hedgerows (compressing foliage)
  for (let k = 0; k < 1200; k++) {
    const s = rnd() * L;
    const p = W.at(s);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = W.ROAD_HALF + W.SHOULDER + 0.6 + rnd()*30;
    const x = p.x + (-p.tz)*off*side, z = p.z + p.tx*off*side;
    if (W.inLake(x, z)) continue;
    const y = W.groundY(x, z);
    SC.bush(foliage, x, y, z, 0.7 + rnd()*0.8, rnd, colliders);
  }
  // Wildflowers and grass tufts are cosmetic; add a few tall grass clumps
  for (let k = 0; k < 800; k++) {
    const s = rnd()*L;
    const p = W.at(s);
    const off = W.ROAD_HALF + W.SHOULDER + 0.5 + rnd()*12;
    const side = rnd() < 0.5 ? -1 : 1;
    const x = p.x + (-p.tz)*off*side, z = p.z + p.tx*off*side;
    if (W.inLake(x, z)) continue;
    SC.grassTuft(foliage, x, W.groundY(x,z), z, rnd);
  }

  // Rocks (solid, bounce) - gorge region benefits; scatter everywhere sparsely
  for (let k = 0; k < 200; k++) {
    const s = rnd() * L;
    const p = W.at(s);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = W.ROAD_HALF + W.SHOULDER + 1.5 + rnd()*40;
    const x = p.x + (-p.tz)*off*side, z = p.z + p.tx*off*side;
    if (W.inLake(x, z)) continue;
    const y = W.groundY(x, z);
    SC.boulder(rocks, x, y, z, 0.8 + rnd()*1.6, rnd, colliders);
  }

  // ---- Landmarks at specific route positions ----
  SC.landmarks(props, misc, colliders, rnd);

  // Finish area: vista, barrier, distant hills. Sky closes horizon via fog.
  SC.finish(props, misc, colliders);

  // Build all
  SC.meshes = {
    terrain: terrain.build(gl), water: water.build(gl), road: road.build(gl),
    props: props.build(gl), foliage: foliage.build(gl), rocks: rocks.build(gl), misc: misc.build(gl),
  };
  SC.foliageCount = foliage.v.length;
  return SC.meshes;
};

// ---- Primitives ----
SC.conifer = function (m, x, y, z, s, rnd, colliders) {
  // trunk
  m.cylinder([x, y + 1.2*s, z], 0.16*s, 1.2*s, [0.32, 0.22, 0.12], 6);
  // layered cones (dark green)
  const g = [0.10 + rnd()*0.05, 0.28 + rnd()*0.08, 0.12];
  for (let i = 0; i < 3; i++) {
    const yy = y + (2.0 + i*1.1)*s;
    const rr = (2.1 - i*0.5)*s;
    m.cone([x, yy, z], rr, 1.3*s, [g[0]*(1-i*0.08), g[1]*(1-i*0.06), g[2]], 9, 0.35);
  }
  colliders.push({ x, z, r: 0.5*s, kind: 'tree', hp: 0, alive: true });
};
SC.broadleaf = function (m, x, y, z, s, rnd, colliders) {
  m.cylinder([x, y + 1.4*s, z], 0.2*s, 1.4*s, [0.36, 0.26, 0.15], 6);
  const g = [0.24 + rnd()*0.1, 0.46 + rnd()*0.12, 0.16];
  m.ellipsoid([x, y + 3.2*s, z], [2.0*s, 1.8*s, 2.0*s], g, 8, 6, 0.5);
  m.ellipsoid([x + 0.6*s, y + 3.9*s, z - 0.3*s], [1.2*s, 1.0*s, 1.2*s], [g[0]*1.1, g[1]*1.05, g[2]], 7, 5, 0.5);
  colliders.push({ x, z, r: 0.5*s, kind: 'tree', hp: 0, alive: true });
};
SC.bush = function (m, x, y, z, s, rnd, colliders) {
  const g = [0.22 + rnd()*0.08, 0.40 + rnd()*0.1, 0.15];
  m.ellipsoid([x, y + 0.6*s, z], [1.0*s, 0.7*s, 1.0*s], g, 6, 4, 0.8);
  // occasional flower dots
  if (rnd() < 0.5) m.ellipsoid([x + 0.4*s, y + 0.9*s, z], [0.2*s, 0.2*s, 0.2*s], [0.95, 0.7, 0.85], 4, 3);
  colliders.push({ x, z, r: 0.9*s, kind: 'bush', hp: 0, alive: true });
};
SC.grassTuft = function (m, x, y, z, rnd) {
  const g = [0.45 + rnd()*0.1, 0.55, 0.25];
  for (let i = 0; i < 3; i++) {
    const ox = (rnd()-0.5)*0.4, oz = (rnd()-0.5)*0.4;
    m.cone([x+ox, y+0.45, z+oz], 0.08, 0.45, g, 3, 1.0);
  }
};
SC.boulder = function (m, x, y, z, s, rnd, colliders) {
  const c = [0.45 + rnd()*0.1, 0.43 + rnd()*0.08, 0.40];
  m.ellipsoid([x, y + 0.6*s, z], [1.3*s, 0.9*s, 1.2*s], c, 7, 5, 0);
  colliders.push({ x, z, r: 1.1*s, kind: 'rock', hp: 0, alive: true });
};

// Landmarks: half-timbered houses, barns, silos, church, hay bales, fences, poles, reflectors
SC.landmarks = function (props, misc, colliders, rnd) {
  // Hay bales in farmland (f 0.18..0.34)
  for (let k = 0; k < 40; k++) {
    const s = W.C.len * (0.18 + rnd()*0.16);
    const p = W.at(s);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = W.ROAD_HALF + W.SHOULDER + 3 + rnd()*10;
    const x = p.x + (-p.tz)*off*side, z = p.z + p.tx*off*side;
    const y = W.groundY(x, z);
    SC.hayBale(props, x, y, z, rnd, colliders);
  }
  // Fence lines along farm side
  for (let s = W.C.len*0.2; s < W.C.len*0.32; s += 5) {
    const p = W.at(s);
    const side = 1;
    const off = W.ROAD_HALF + W.SHOULDER + 1.8;
    const x = p.x + (-p.tz)*off*side, z = p.z + p.tx*off*side;
    SC.fencePost(misc, x, W.groundY(x,z), z, colliders);
    if (s + 2.5 < W.C.len*0.32) {
      const p2 = W.at(s+2.5);
      const x2 = p2.x + (-p2.tz)*off*side, z2 = p2.z + p2.tx*off*side;
      SC.fenceRail(misc, x, W.groundY(x,z), z, x2, W.groundY(x2,z2), z2);
    }
  }
  // Utility poles + reflector posts along road
  for (let s = 40; s < W.C.len; s += 60) {
    const p = W.at(s);
    const x = p.x + (-p.tz)*(W.ROAD_HALF+W.SHOULDER+1.2), z = p.z + p.tx*(W.ROAD_HALF+W.SHOULDER+1.2);
    SC.reflector(misc, x, W.groundY(x,z), z, colliders);
  }
  for (let s = 100; s < W.C.len - 100; s += 180) {
    const p = W.at(s);
    const side = rnd() < 0.5 ? -1 : 1;
    const x = p.x + (-p.tz)*(W.ROAD_HALF+W.SHOULDER+2.5)*side, z = p.z + p.tx*(W.ROAD_HALF+W.SHOULDER+2.5)*side;
    SC.utilityPole(misc, x, W.groundY(x,z), z, colliders);
  }
  // Village: half-timbered houses + church around ~0.42 of route
  const vs = W.C.len * 0.42;
  const vp = W.at(vs);
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1;
    const along = (i - 2.5) * 18;
    const p = W.at(vs + along);
    const off = W.ROAD_HALF + W.SHOULDER + 9;
    const x = p.x + (-p.tz)*off*side, z = p.z + p.tx*off*side;
    SC.house(props, x, W.groundY(x,z), z, rnd, colliders, side);
  }
  // Church with spire
  const cp = W.at(vs + 80);
  const cx = cp.x + (-cp.tz)*(W.ROAD_HALF+W.SHOULDER+16), cz = cp.z + cp.tx*(W.ROAD_HALF+W.SHOULDER+16);
  SC.church(props, cx, W.groundY(cx,cz), cz, colliders);
  // Barns and silos in farmland
  for (let i = 0; i < 4; i++) {
    const s = W.C.len*(0.22 + i*0.03);
    const p = W.at(s);
    const side = i % 2 ? 1 : -1;
    const off = W.ROAD_HALF + W.SHOULDER + 18;
    const x = p.x + (-p.tz)*off*side, z = p.z + p.tx*off*side;
    SC.barn(props, x, W.groundY(x,z), z, colliders);
    SC.silo(props, x + 10, W.groundY(x+10,z), z, colliders);
  }
  // Gorge: canyon walls (rock stacks)
  for (let s = W.C.len*0.52; s < W.C.len*0.68; s += 14) {
    const p = W.at(s);
    for (const side of [-1, 1]) {
      const off = W.ROAD_HALF + W.SHOULDER + 4 + rnd()*2;
      const x = p.x + (-p.tz)*off*side, z = p.z + p.tx*off*side;
      SC.rockWall(props, x, W.groundY(x,z), z, rnd, colliders);
    }
  }
  // Jetty at lake
  SC.jetty(props, colliders);
  // Stone walls along the village road
  for (let s = W.C.len*0.40; s < W.C.len*0.44; s += 4) {
    const p = W.at(s);
    const off = W.ROAD_HALF + W.SHOULDER + 1.4;
    const x = p.x + (-p.tz)*off, z = p.z + p.tx*off;
    SC.stoneWall(misc, x, W.groundY(x,z), z, colliders, p);
  }
};

SC.hayBale = function (m, x, y, z, rnd, colliders) {
  const c = [0.85, 0.72, 0.30];
  m.cylinder([x, y + 0.6, z], 0.6, 0.6, c, 8);
  m.box([x, y + 0.6, z], [0.05, 0.05, 0.05], [0.6,0.5,0.2]); // hay
  colliders.push({ x, z, r: 0.7, kind: 'hay', hp: 1, alive: true });
};
SC.fencePost = function (m, x, y, z, colliders) {
  m.box([x, y+0.6, z], [0.06, 0.6, 0.06], [0.45, 0.32, 0.18]);
  colliders.push({ x, z, r: 0.12, kind: 'fence', hp: 1, alive: true });
};
SC.fenceRail = function (m, x1, y1, z1, x2, y2, z2) {
  const mx = (x1+x2)/2, my = (y1+y2)/2+0.6, mz = (z1+z2)/2;
  const dx = x2-x1, dz = z2-z1, L = Math.hypot(dx,dz);
  m.box([mx, my, mz], [Math.abs(dz)/2+0.02, 0.05, Math.abs(dx)/2+0.02], [0.5,0.36,0.22]);
  m.box([mx, my-0.3, mz], [Math.abs(dz)/2+0.02, 0.05, Math.abs(dx)/2+0.02], [0.5,0.36,0.22]);
};
SC.reflector = function (m, x, y, z, colliders) {
  m.box([x, y+0.5, z], [0.04, 0.5, 0.04], [0.9,0.9,0.9]);
  m.box([x, y+0.85, z], [0.08, 0.08, 0.02], [0.95,0.2,0.1]);
  colliders.push({ x, z, r: 0.2, kind: 'post', hp: 1, alive: true });
};
SC.utilityPole = function (m, x, y, z, colliders) {
  m.cylinder([x, y+4, z], 0.14, 4, [0.35,0.25,0.15], 6);
  m.box([x, y+7.5, z], [1.0, 0.06, 0.06], [0.3,0.22,0.12]);
  colliders.push({ x, z, r: 0.3, kind: 'post', hp: 0, alive: true });
};
SC.house = function (m, x, y, z, rnd, colliders, side) {
  const w = 5, d = 4.5, h = 3.2;
  const wall = [0.92, 0.88, 0.80];
  const beam = [0.30, 0.20, 0.12];
  m.box([x, y+h/2, z], [w/2, h/2, d/2], wall);
  // half-timbering beams on front face
  for (const bx of [-1.5, 0, 1.5]) m.box([x+bx, y+h/2, z+d/2+0.02], [0.05, h/2, 0.04], beam);
  m.box([x, y+h*0.6, z+d/2+0.02], [w/2, 0.05, 0.04], beam);
  // roof (gable): two sloped quads
  const ry = y + h + 1.6;
  m.quad([x-w/2-0.3, y+h, z-d/2-0.3], [x+w/2+0.3, y+h, z-d/2-0.3], [x, ry, z-d/2-0.3], [x-w/2-0.3, y+h, z-d/2-0.3], [0.5,0.2,0.15]);
  m.quad([x-w/2-0.3, y+h, z+d/2+0.3], [x-w/2-0.3, y+h, z-d/2-0.3], [x, ry, z], [x, ry, z+d/2+0.3], [0.55,0.25,0.18]);
  m.quad([x+w/2+0.3, y+h, z-d/2-0.3], [x+w/2+0.3, y+h, z+d/2+0.3], [x, ry, z+d/2+0.3], [x, ry, z], [0.55,0.25,0.18]);
  // windows
  for (const wx of [-1.6, 1.6]) m.box([x+wx, y+1.8, z+d/2+0.03], [0.5, 0.45, 0.03], [0.15, 0.25, 0.35]);
  // door
  m.box([x, y+1.0, z+d/2+0.03], [0.5, 0.9, 0.04], [0.35,0.22,0.12]);
  colliders.push({ x, z, r: 3.2, kind: 'building', hp: 0, alive: true });
};
SC.church = function (m, x, y, z, colliders) {
  const wall = [0.9, 0.86, 0.78];
  m.box([x, y+3.5, z], [3, 3.5, 5], wall);
  // spire
  m.cone([x, y+10.5, z], 1.4, 3.5, [0.35, 0.36, 0.42], 8);
  m.box([x, y+7.5, z], [1.4, 1.2, 1.4], wall);
  // windows
  m.box([x, y+4.5, z+5.02], [0.8, 1.4, 0.04], [0.2, 0.3, 0.45]);
  colliders.push({ x, z, r: 4, kind: 'building', hp: 0, alive: true });
};
SC.barn = function (m, x, y, z, colliders) {
  m.box([x, y+2.5, z], [4, 2.5, 3.5], [0.62, 0.2, 0.16]);
  m.quad([x-4.3, y+5, z-3.8], [x+4.3, y+5, z-3.8], [x, y+7.4, z-3.8], [x-4.3, y+5, z-3.8], [0.4,0.3,0.25]);
  m.quad([x-4.3, y+5, z+3.8], [x-4.3, y+5, z-3.8], [x, y+7.4, z], [x, y+7.4, z+3.8], [0.4,0.3,0.25]);
  m.quad([x+4.3, y+5, z-3.8], [x+4.3, y+5, z+3.8], [x, y+7.4, z+3.8], [x, y+7.4, z], [0.4,0.3,0.25]);
  colliders.push({ x, z, r: 4.5, kind: 'building', hp: 0, alive: true });
};
SC.silo = function (m, x, y, z, colliders) {
  m.cylinder([x, y+4, z], 1.6, 4, [0.78, 0.78, 0.74], 10);
  m.cone([x, y+8.5, z], 1.8, 1.0, [0.5,0.5,0.55], 10);
  colliders.push({ x, z, r: 1.8, kind: 'building', hp: 0, alive: true });
};
SC.rockWall = function (m, x, y, z, rnd, colliders) {
  const s = 2 + rnd()*2.5;
  m.ellipsoid([x, y + s*0.8, z], [s*1.1, s*1.2, s*0.9], [0.5+rnd()*0.1, 0.46, 0.4], 7, 5, 0);
  colliders.push({ x, z, r: s*0.9, kind: 'rock', hp: 0, alive: true });
};
SC.stoneWall = function (m, x, y, z, colliders, p) {
  m.box([x, y+0.5, z], [0.4, 0.5, 2.0], [0.55,0.52,0.48]);
  colliders.push({ x, z, r: 1.0, kind: 'building', hp: 0, alive: true });
};
SC.jetty = function (m, colliders) {
  const lk = W.LAKE;
  const x = lk.x - lk.r + 6, z = lk.z;
  m.box([x+10, lk.y+0.4, z], [10, 0.25, 1.8], [0.5,0.36,0.2]);
  for (let i = 0; i < 6; i++) m.cylinder([x+i*4, lk.y-0.4, z-1.4], 0.12, 0.8, [0.3,0.2,0.1], 5);
};
SC.finish = function (props, misc, colliders) {
  // End-of-course barrier at route end: a wall of barrier boxes
  const end = W.at(W.C.len);
  const yy = W.groundY(end.x, end.z);
  for (let i = -6; i <= 6; i++) {
    const x = end.x + end.tz*i*1.5*0 + i*1.8*end.tx;
    const z = end.z + i*1.8*end.tz;
    misc.box([x, yy+0.5, z], [0.9, 0.5, 0.15], [0.85, 0.85, 0.85]);
    misc.box([x, yy+0.55, z], [0.9, 0.06, 0.16], [0.85, 0.18, 0.12]);
  }
  colliders.push({ x: end.x, z: end.z, r: 12, kind: 'barrier', hp: 0, alive: true, barrier: true, tx: end.tx, tz: end.tz });
  // Belvedere overlook: a stone platform with railings
  const bx = end.x + end.tz*0, bz = end.z;
  misc.box([bx + 6, yy+0.6, bz + 8], [5, 0.5, 4], [0.7, 0.66, 0.6]);
};
