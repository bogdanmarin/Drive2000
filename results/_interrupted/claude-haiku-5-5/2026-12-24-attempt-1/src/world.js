// World: terrain, road ribbon, scenery with collision objects, finish vista, sky, water.
import * as THREE from 'three';
import { centre, cumLen, TRACK_LENGTH, heightAt, sample, roadHalfWidth } from './track.js';

const rng = (seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(4242);
const rand = (a, b) => a + (b - a) * rng();

export const colliders = []; // {type:'rock'|'tree'|'bush'|'post'|'bale'|'fence'|'building'|'wall'|'hedge', x,z,r, hx,hz (for boxes), y, h, broken, vx,vz}
export const animated = []; // {obj, kind, phase}

const MAT = {};
function mat(key, params) { if (!MAT[key]) MAT[key] = new THREE.MeshStandardMaterial(params); return MAT[key]; }

// ---------- Terrain -------------
// Heightfield over world bounds. Height = base hill noise + road-following embankment + lake depression.
const WMIN = -700, WMAX = 1300, ZMIN = -500, ZMAX = 1500;
const LAKE = { x: 700, z: 1350, r: 420 };

function noise(x, z) {
  return Math.sin(x * 0.0021 + 1.3) * Math.cos(z * 0.0019) * 22 +
    Math.sin((x + z) * 0.0051) * 9 + Math.cos(x * 0.0093 - z * 0.0071) * 4;
}

// Height of terrain at world point (x,z); blends toward road height near the road.
export function terrainHeight(x, z, roadHint) {
  let base = noise(x, z) + 12;
  // Lake depression
  const ld = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (ld < LAKE.r + 60) {
    const k = THREE.MathUtils.smoothstep(ld, LAKE.r - 40, LAKE.r + 60);
    base = THREE.MathUtils.lerp(-6, base, k);
  }
  // Gorge: lower terrain in the canyon zone of the route
  if (roadHint !== undefined) {
    const s = sample(roadHint);
    const dx = x - s.p[0], dz = z - s.p[1];
    const dist = Math.hypot(dx, dz);
    const rh = s.h;
    // Blend within 60m of road: road height -> terrain
    const w = THREE.MathUtils.smoothstep(dist, 10, 60);
    base = THREE.MathUtils.lerp(rh - 0.25, base, w);
  }
  return base;
}

// Terrain height that follows the nearest road point. Expensive; used only at build time.
function terrainAtBuild(x, z) {
  // Find nearest centreline sample using coarse index
  let best = 0, bd = Infinity;
  for (let i = 0; i < centre.length; i += 3) {
    const dx = centre[i][0] - x, dz = centre[i][1] - z;
    const dd = dx * dx + dz * dz;
    if (dd < bd) { bd = dd; best = i; }
  }
  const d = cumLen[best];
  const s = sample(d);
  const dist = Math.sqrt(bd);
  const base = noise(x, z) + 12;
  const ld = Math.hypot(x - LAKE.x, z - LAKE.z);
  let h = base;
  if (ld < LAKE.r + 60) h = THREE.MathUtils.lerp(-6, base, THREE.MathUtils.smoothstep(ld, LAKE.r - 40, LAKE.r + 60));
  // Road blend (embankment): near road the ground matches road height
  const w = THREE.MathUtils.smoothstep(dist, 7, 45);
  h = THREE.MathUtils.lerp(s.h - 0.15, h, w);
  return h;
}

// Quick query on the fly (used for physics ground height on roads): exact road height along centreline
export function groundY(x, z) {
  // Use cached height grid
  return gridSample(x, z);
}

let GRID, GRID_STEP = 5, GRID_W, GRID_H;
function buildGrid() {
  GRID_W = Math.ceil((WMAX - WMIN) / GRID_STEP) + 1;
  GRID_H = Math.ceil((ZMAX - ZMIN) / GRID_STEP) + 1;
  GRID = new Float32Array(GRID_W * GRID_H);
  for (let j = 0; j < GRID_H; j++) for (let i = 0; i < GRID_W; i++) {
    GRID[j * GRID_W + i] = terrainAtBuild(WMIN + i * GRID_STEP, ZMIN + j * GRID_STEP);
  }
}
function gridSample(x, z) {
  const fx = (x - WMIN) / GRID_STEP, fz = (z - ZMIN) / GRID_STEP;
  const i = Math.max(0, Math.min(GRID_W - 2, Math.floor(fx)));
  const j = Math.max(0, Math.min(GRID_H - 2, Math.floor(fz)));
  const tx = Math.max(0, Math.min(1, fx - i)), tz = Math.max(0, Math.min(1, fz - j));
  const a = GRID[j * GRID_W + i], b = GRID[j * GRID_W + i + 1];
  const c = GRID[(j + 1) * GRID_W + i], d = GRID[(j + 1) * GRID_W + i + 1];
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}

// ---------- Road ribbon -------------
function buildRoad(scene) {
  const N = centre.length;
  const pos = [], uv = [], idx = [];
  const edgeMat = [];
  const asphalt = makeAsphaltTexture();
  const verges = [];
  for (let i = 0; i < N; i++) {
    const d = cumLen[i];
    const s = sample(d);
    const hw = roadHalfWidth(d);
    const nx = -s.tan[1], nz = s.tan[0];
    const y = s.h + 0.05;
    pos.push(s.p[0] + nx * hw, y, s.p[1] + nz * hw);
    pos.push(s.p[0] - nx * hw, y, s.p[1] - nz * hw);
    uv.push(0, d / 6, 1, d / 6);
    if (i < N - 1) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const road = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92, metalness: 0 }));
  road.receiveShadow = true;
  scene.add(road);

  // Shoulders / verges (lighter gravel strip on each side)
  const sh = [];
  const shIdx = [];
  for (let i = 0; i < N; i++) {
    const d = cumLen[i];
    const s = sample(d);
    const hw = roadHalfWidth(d);
    const nx = -s.tan[1], nz = s.tan[0];
    const y = s.h + 0.04;
    for (const side of [-1, 1]) {
      const a = hw * side;
      sh.push(s.p[0] + nx * a, y, s.p[1] + nz * a);
      sh.push(s.p[0] + nx * (a + side * 1.2), y - 0.02, s.p[1] + nz * (a + side * 1.2));
    }
  }
  // Build shoulder strips
  for (let i = 0; i < N - 1; i++) {
    const a = i * 4;
    // left shoulder: vertices 0,1 at i ; right side 2,3
    shIdx.push(a + 0, a + 1, a + 4, a + 1, a + 5, a + 4);
    shIdx.push(a + 2, a + 6, a + 3, a + 3, a + 6, a + 7);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sh, 3));
  sg.setIndex(shIdx);
  sg.computeVertexNormals();
  const shoulder = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: 0x8e8474, roughness: 1 }));
  shoulder.receiveShadow = true;
  scene.add(shoulder);

  // Edge and centre line markings (as thin strips)
  const lines = [];
  const lidx = [];
  let lc = 0;
  function strip(offsetFn) {
    for (let i = 0; i < N - 1; i++) {
      const d0 = cumLen[i], d1 = cumLen[i + 1];
      const s0 = sample(d0), s1 = sample(d1);
      const p0 = offsetFn(s0, d0), p1 = offsetFn(s1, d1);
      lines.push(p0[0], p0[1], p0[2], p0[0], p0[1], p0[2]);
    }
  }
  const lineGeo = (off, w, dashed) => {
    const pos2 = [], ids = [];
    let k = 0;
    for (let i = 0; i < N; i++) {
      const d = cumLen[i];
      if (dashed && Math.floor(d / 6) % 2 === 1) { /* gap */ }
      const s = sample(d);
      const hw = roadHalfWidth(d);
      const nx = -s.tan[1], nz = s.tan[0];
      const c = off(hw);
      const y = s.h + 0.09;
      pos2.push(s.p[0] + nx * (c - w), y, s.p[1] + nz * (c - w));
      pos2.push(s.p[0] + nx * (c + w), y, s.p[1] + nz * (c + w));
      if (i < N - 1) ids.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      k += 2;
    }
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.Float32BufferAttribute(pos2, 3));
    g2.setIndex(ids);
    return g2;
  };
  const edgeL = new THREE.Mesh(lineGeo(hw => -hw + 0.35, 0.12), new THREE.MeshStandardMaterial({ color: 0xf2efe4, roughness: 0.7 }));
  const edgeR = new THREE.Mesh(lineGeo(hw => hw - 0.35, 0.12), new THREE.MeshStandardMaterial({ color: 0xf2efe4, roughness: 0.7 }));
  scene.add(edgeL, edgeR);
  // Dashed centre line: build as individual dash quads
  const dashPos = [];
  const dashIdx = [];
  let dk = 0;
  for (let d = 0; d < TRACK_LENGTH - 6; d += 12) {
    const s0 = sample(d), s1 = sample(d + 4);
    const n0 = [-s0.tan[1], s0.tan[0]];
    const y0 = s0.h + 0.09, y1 = s1.h + 0.09;
    const w = 0.12;
    dashPos.push(s0.p[0] + n0[0] * w, y0, s0.p[1] + n0[1] * w);
    dashPos.push(s0.p[0] - n0[0] * w, y0, s0.p[1] - n0[1] * w);
    dashPos.push(s1.p[0] + n0[0] * w, y1, s1.p[1] + n0[1] * w);
    dashPos.push(s1.p[0] - n0[0] * w, y1, s1.p[1] - n0[1] * w);
    dashIdx.push(dk, dk + 1, dk + 2, dk + 1, dk + 3, dk + 2);
    dk += 4;
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.Float32BufferAttribute(dashPos, 3));
  dg.setIndex(dashIdx);
  dg.computeVertexNormals();
  scene.add(new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ color: 0xf2efe4, roughness: 0.6 })));
  // Finish line
  return road;
}

function makeAsphaltTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#4a4d52';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = 60 + Math.floor(rng() * 50);
    g.fillStyle = `rgba(${v},${v},${v + 4},0.45)`;
    g.fillRect(rng() * 256, rng() * 256, 1 + rng() * 2, 1 + rng() * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeGrassTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#5f8d3a';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3500; i++) {
    const r = 60 + rng() * 40, gg = 110 + rng() * 60, b = 40 + rng() * 25;
    g.fillStyle = `rgba(${r | 0},${gg | 0},${b | 0},0.55)`;
    g.fillRect(rng() * 256, rng() * 256, 2, 3 + rng() * 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(60, 60);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- Terrain mesh -------------
function buildTerrain(scene) {
  const SEG_X = 90, SEG_Z = 90;
  const g = new THREE.PlaneGeometry(WMAX - WMIN, ZMAX - ZMIN, SEG_X, SEG_Z);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + (WMIN + WMAX) / 2;
    const z = p.getZ(i) + (ZMIN + ZMAX) / 2;
    p.setY(i, gridSample(x, z));
    p.setX(i, x);
    p.setZ(i, z);
  }
  g.computeVertexNormals();
  const grass = makeGrassTexture();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: grass, roughness: 1, color: 0xffffff }));
  m.receiveShadow = true;
  scene.add(m);
  return m;
}

// Water (lake): a flat disc with a sheen material; sits below terrain edge.
function buildLake(scene) {
  const g = new THREE.CircleGeometry(LAKE.r, 64);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x2e7aa8, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.92 }));
  m.position.set(LAKE.x, -3.2, LAKE.z);
  scene.add(m);
  animated.push({ obj: m, kind: 'water' });
  // Shoreline reeds
  for (let i = 0; i < 260; i++) {
    const a = rng() * Math.PI * 2;
    const r = LAKE.r - 6 + rng() * 14;
    const x = LAKE.x + Math.cos(a) * r, z = LAKE.z + Math.sin(a) * r;
    addReed(scene, x, z);
  }
  return m;
}

// ---------- Scenery primitives -------------
const geoCache = {};
function geoOf(key, f) { if (!geoCache[key]) geoCache[key] = f(); return geoCache[key]; }
function mesh(geo, material, x, y, z) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

const matTrunk = () => mat('trunk', { color: 0x5b3f26, roughness: 0.95 });
const matLeafA = () => mat('leafA', { color: 0x2f6b2a, roughness: 0.9 });
const matLeafB = () => mat('leafB', { color: 0x3f8a36, roughness: 0.9 });
const matLeafC = () => mat('leafC', { color: 0x5d9a3a, roughness: 0.85 });
const matPine = () => mat('pine', { color: 0x1f4a2a, roughness: 0.95 });
const matPine2 = () => mat('pine2', { color: 0x2b5d33, roughness: 0.95 });
const matRock = () => mat('rock', { color: 0x8a8378, roughness: 0.95, flatShading: true });
const matRock2 = () => mat('rock2', { color: 0x9b9184, roughness: 0.95, flatShading: true });
const matWhite = () => mat('whitewall', { color: 0xefe9db, roughness: 0.9 });
const matWood = () => mat('wood', { color: 0x7a5636, roughness: 0.95 });
const matBeam = () => mat('beam', { color: 0x4a2f1c, roughness: 0.9 });
const matRoof = () => mat('roof', { color: 0x7d3b2a, roughness: 0.9 });
const matRoofSlate = () => mat('slate', { color: 0x3c4a5c, roughness: 0.8 });
const matHay = () => mat('hay', { color: 0xc9a24a, roughness: 1 });
const matBarn = () => mat('barn', { color: 0x9a2f26, roughness: 0.9 });
const matSilo = () => mat('silo', { color: 0xb8bcc2, roughness: 0.5, metalness: 0.3 });
const matStone = () => mat('stone', { color: 0xa39b8c, roughness: 0.95 });
const matPost = () => mat('post', { color: 0x5a4a3a, roughness: 0.95 });
const matFlowerRed = () => mat('flowerRed', { color: 0xc84a48, roughness: 0.9 });
const matFlowerYel = () => mat('flowerYel', { color: 0xe0c24a, roughness: 0.9 });
const matFlowerPur = () => mat('flowerPur', { color: 0x7d5ac0, roughness: 0.9 });
const matReed = () => mat('reed', { color: 0x8a9a4a, roughness: 0.9 });
const matChurch = () => mat('church', { color: 0xe3dccb, roughness: 0.85 });
const matSpire = () => mat('spire', { color: 0x4f5a66, roughness: 0.6 });
const matGlass = () => mat('glassWin', { color: 0x9fd1e8, roughness: 0.2, metalness: 0.2 });
const matMetal = () => mat('metal', { color: 0xb3b9c0, roughness: 0.35, metalness: 0.6 });
const matBoat = () => mat('boat', { color: 0xd9d4c3, roughness: 0.6 });
const matBoatRed = () => mat('boatRed', { color: 0xa23a2e, roughness: 0.6 });
const matWire = () => mat('wire', { color: 0x222222, roughness: 0.5 });
const matReflector = () => mat('reflector', { color: 0xdb3b2a, roughness: 0.4, emissive: 0x220000 });
const matHedge = () => mat('hedge', { color: 0x2c5a24, roughness: 0.95 });

// Trees: layered cones (conifers) and spheres (broadleaf) with trunks.
function addConifer(scene, x, z, scale = 1) {
  const g = new THREE.Group();
  const trunk = mesh(geoOf('ctrunk', () => new THREE.CylinderGeometry(0.4, 0.55, 3, 7)), matTrunk(), 0, 1.5, 0);
  g.add(trunk);
  for (let k = 0; k < 4; k++) {
    const r = (3.6 - k * 0.7) * scale;
    const cone = mesh(geoOf('cone' + k, () => new THREE.ConeGeometry(1, 1, 9)), k % 2 ? matPine2() : matPine(), 0, 3.5 + k * 1.6 * scale, 0);
    cone.scale.set(r, 3.2 * scale, r);
    g.add(cone);
  }
  g.position.set(x, sampleTerrain(x, z), z);
  g.rotation.y = rng() * 6;
  scene.add(g);
  colliders.push({ type: 'tree', x, z, r: 0.9 * scale, y: g.position.y, h: 8 * scale });
}

function addBroadleaf(scene, x, z, scale = 1) {
  const g = new THREE.Group();
  g.add(mesh(geoOf('btrunk', () => new THREE.CylinderGeometry(0.45, 0.6, 4, 7)), matTrunk(), 0, 2, 0));
  const mats = [matLeafA(), matLeafB(), matLeafC()];
  for (let k = 0; k < 4; k++) {
    const r = (2.4 + rng() * 1.4) * scale;
    const s = mesh(geoOf('sph' + k, () => new THREE.IcosahedronGeometry(1, 0)), mats[k % 3], (rng() - 0.5) * 2.5, 4.4 + rng() * 1.6, (rng() - 0.5) * 2.5);
    s.scale.setScalar(r);
    g.add(s);
  }
  g.position.set(x, sampleTerrain(x, z), z);
  scene.add(g);
  colliders.push({ type: 'tree', x, z, r: 1.1 * scale, y: g.position.y, h: 9 * scale });
}

function addBush(scene, x, z, s = 1) {
  const g = new THREE.Group();
  const m = rng() < 0.5 ? matLeafB() : matLeafC();
  for (let k = 0; k < 3; k++) {
    const b = mesh(geoOf('bush', () => new THREE.IcosahedronGeometry(1, 0)), m, (rng() - 0.5) * 1, 0.6 * s, (rng() - 0.5) * 1);
    b.scale.setScalar(1.1 * s + rng() * 0.4);
    g.add(b);
  }
  g.position.set(x, sampleTerrain(x, z), z);
  scene.add(g);
  colliders.push({ type: 'bush', x, z, r: 1.2 * s, y: g.position.y, h: 2 * s, soft: true });
}

function addRock(scene, x, z, s = 1) {
  const r = mesh(geoOf('rock' + (s > 1.3 ? 'L' : ''), () => new THREE.DodecahedronGeometry(1, 0)), rng() < 0.5 ? matRock() : matRock2(), x, 0, z);
  const sc = (1.2 + rng() * 1.4) * s;
  r.scale.set(sc, sc * 0.75, sc * (0.9 + rng() * 0.4));
  r.rotation.set(rng() * 3, rng() * 3, rng() * 3);
  r.position.y = sampleTerrain(x, z) + sc * 0.2;
  scene.add(r);
  colliders.push({ type: 'rock', x, z, r: sc * 0.9, y: r.position.y, h: sc * 1.2 });
}

function addHedge(scene, x0, z0, x1, z1) {
  // A hedgerow segment: a box of foliage. Rounded via stacked spheres.
  const len = Math.hypot(x1 - x0, z1 - z0);
  const ang = Math.atan2(z1 - z0, x1 - x0);
  const n = Math.max(1, Math.round(len / 2.2));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    const b = mesh(geoOf('hedgeSph', () => new THREE.IcosahedronGeometry(1.2, 0)), matHedge(), x, sampleTerrain(x, z) + 1.2, z);
    b.scale.set(1.2, 0.95, 1.1);
    scene.add(b);
  }
  colliders.push({ type: 'hedge', x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: 1.6, hx: len / 2, hz: 1.5, ang, y: sampleTerrain((x0 + x1) / 2, (z0 + z1) / 2), h: 2.6, soft: true });
}

function addFence(scene, x0, z0, x1, z1) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const ang = Math.atan2(z1 - z0, x1 - x0);
  const n = Math.max(2, Math.round(len / 3));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    const p = mesh(geoOf('postF', () => new THREE.BoxGeometry(0.14, 1.2, 0.14)), matPost(), x, sampleTerrain(x, z) + 0.6, z);
    scene.add(p);
  }
  for (const yy of [0.55, 0.95]) {
    const r = mesh(geoOf('rail', () => new THREE.BoxGeometry(1, 0.1, 0.1)), matWood(), (x0 + x1) / 2, 0, (z0 + z1) / 2);
    r.scale.x = len;
    r.rotation.y = -ang;
    r.position.y = sampleTerrain((x0 + x1) / 2, (z0 + z1) / 2) + yy;
    scene.add(r);
  }
  colliders.push({ type: 'fence', x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: 0.5, hx: len / 2, hz: 0.25, ang, y: sampleTerrain((x0 + x1) / 2, (z0 + z1) / 2), h: 1.2, fragile: true });
}

function addPostLine(scene, x, z, ang = 0) {
  // reflector post at road edge
  const p = mesh(geoOf('refpost', () => new THREE.CylinderGeometry(0.06, 0.07, 1.1, 6)), matPost(), x, sampleTerrain(x, z) + 0.55, z);
  scene.add(p);
  const r = mesh(geoOf('refl', () => new THREE.BoxGeometry(0.12, 0.2, 0.04)), matReflector(), x, sampleTerrain(x, z) + 1.0, z);
  r.rotation.y = ang;
  scene.add(r);
  colliders.push({ type: 'post', x, z, r: 0.25, y: sampleTerrain(x, z), h: 1.2, fragile: true, broken: false, vx: 0, vz: 0 });
}

function addUtilityPole(scene, x, z, ang) {
  const pole = mesh(geoOf('upole', () => new THREE.CylinderGeometry(0.16, 0.2, 7.5, 7)), matWood(), x, sampleTerrain(x, z) + 3.75, z);
  scene.add(pole);
  const arm = mesh(geoOf('uarm', () => new THREE.BoxGeometry(1.8, 0.15, 0.15)), matBeam(), x, sampleTerrain(x, z) + 6.6, z);
  arm.rotation.y = ang;
  scene.add(arm);
  colliders.push({ type: 'post', x, z, r: 0.3, y: sampleTerrain(x, z), h: 7, fragile: false });
}

function addHayBale(scene, x, z, ang) {
  const b = mesh(geoOf('bale', () => new THREE.CylinderGeometry(1.1, 1.1, 1.8, 14)), matHay(), x, sampleTerrain(x, z) + 1.1, z);
  b.rotation.z = Math.PI / 2;
  b.rotation.y = ang;
  scene.add(b);
  colliders.push({ type: 'bale', x, z, r: 1.1, y: sampleTerrain(x, z), h: 2.2, fragile: true, broken: false, vx: 0, vz: 0 });
}

// Stone wall segment
function addWall(scene, x0, z0, x1, z1) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const ang = Math.atan2(z1 - z0, x1 - x0);
  const w = mesh(geoOf('wallbox', () => new THREE.BoxGeometry(1, 1.1, 0.5)), matStone(), (x0 + x1) / 2, 0, (z0 + z1) / 2);
  w.scale.x = len;
  w.rotation.y = -ang;
  w.position.y = sampleTerrain((x0 + x1) / 2, (z0 + z1) / 2) + 0.55;
  scene.add(w);
  const capL = mesh(geoOf('cap', () => new THREE.BoxGeometry(1, 0.1, 0.6)), matStone(), (x0 + x1) / 2, 0, (z0 + z1) / 2);
  capL.scale.x = len;
  capL.rotation.y = -ang;
  capL.position.y = sampleTerrain((x0 + x1) / 2, (z0 + z1) / 2) + 1.15;
  scene.add(capL);
  colliders.push({ type: 'wall', x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: 0.5, hx: len / 2, hz: 0.3, ang, y: sampleTerrain((x0 + x1) / 2, (z0 + z1) / 2), h: 1.2 });
}

// Simple half-timbered house. Solid box collider.
function addHouse(scene, x, z, ang, opts = {}) {
  const g = new THREE.Group();
  const W = opts.w || 9, D = opts.d || 6, H = 4.2;
  const walls = mesh(geoOf('wallHouse', () => new THREE.BoxGeometry(1, 1, 1)), matWhite(), 0, H / 2, 0);
  walls.scale.set(W, H, D);
  g.add(walls);
  // Timber framing on front face
  for (let i = -3; i <= 3; i++) {
    const beam = mesh(geoOf('beamV', () => new THREE.BoxGeometry(0.22, H, 0.12)), matBeam(), i * (W / 7), H / 2, D / 2 + 0.02);
    g.add(beam);
  }
  for (const yy of [1.3, 2.6, 3.9]) {
    const hb = mesh(geoOf('beamH', () => new THREE.BoxGeometry(W, 0.2, 0.12)), matBeam(), 0, yy, D / 2 + 0.03);
    g.add(hb);
  }
  // Roof: pitched prism
  const roof = mesh(geoOf('roofPrism', () => {
    const shape = new THREE.Shape();
    shape.moveTo(-1, 0); shape.lineTo(0, 1.2); shape.lineTo(1, 0); shape.lineTo(-1, 0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
    geo.translate(0, 0, -0.5);
    return geo;
  }), matRoof(), 0, H, 0);
  roof.scale.set(W * 0.6 + 1, 1.0, D + 1.2);
  roof.rotation.y = Math.PI / 2;
  g.add(roof);
  // Windows
  for (let i = -2; i <= 2; i += 2) {
    const win = mesh(geoOf('win', () => new THREE.BoxGeometry(1, 1, 0.1)), matGlass(), i * 1.4, 2.2, D / 2 + 0.07);
    win.scale.set(1.0, 1.0, 1);
    g.add(win);
  }
  // Door
  g.add(mesh(geoOf('door', () => new THREE.BoxGeometry(1.1, 2.2, 0.1)), matWood(), 0, 1.1, D / 2 + 0.08));
  g.position.set(x, sampleTerrain(x, z), z);
  g.rotation.y = ang;
  scene.add(g);
  colliders.push({ type: 'building', x, z, r: Math.max(W, D) * 0.5, hx: W / 2 + 0.2, hz: D / 2 + 0.2, ang, y: g.position.y, h: H + 1.4 });
}

function addChurch(scene, x, z, ang) {
  const g = new THREE.Group();
  const nave = mesh(geoOf('nave', () => new THREE.BoxGeometry(1, 1, 1)), matChurch(), 0, 4, 0);
  nave.scale.set(8, 8, 16);
  g.add(nave);
  const roof = mesh(geoOf('churchRoof', () => {
    const shape = new THREE.Shape();
    shape.moveTo(-1, 0); shape.lineTo(0, 1.6); shape.lineTo(1, 0); shape.lineTo(-1, 0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
    geo.translate(0, 0, -0.5);
    return geo;
  }), matRoofSlate(), 0, 8, 0);
  roof.scale.set(5.5, 1.4, 17);
  roof.rotation.y = Math.PI / 2;
  g.add(roof);
  // Tower
  const tower = mesh(geoOf('tower', () => new THREE.BoxGeometry(1, 1, 1)), matChurch(), 0, 10, -10);
  tower.scale.set(4, 20, 4);
  g.add(tower);
  // Spire
  const spire = mesh(geoOf('spire', () => new THREE.ConeGeometry(1, 1, 8)), matSpire(), 0, 23, -10);
  spire.scale.set(2.6, 7, 2.6);
  g.add(spire);
  g.position.set(x, sampleTerrain(x, z), z);
  g.rotation.y = ang;
  scene.add(g);
  colliders.push({ type: 'building', x, z, r: 9, hx: 4.2, hz: 8.2, ang, y: g.position.y, h: 24 });
}

function addBarn(scene, x, z, ang) {
  const g = new THREE.Group();
  const body = mesh(geoOf('barnBody', () => new THREE.BoxGeometry(1, 1, 1)), matBarn(), 0, 3.2, 0);
  body.scale.set(12, 6.4, 8);
  g.add(body);
  const roof = mesh(geoOf('barnRoof', () => {
    const shape = new THREE.Shape();
    shape.moveTo(-1, 0); shape.lineTo(0, 1.4); shape.lineTo(1, 0); shape.lineTo(-1, 0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
    geo.translate(0, 0, -0.5);
    return geo;
  }), matRoofSlate(), 0, 6.4, 0);
  roof.scale.set(5.4, 1.4, 14);
  roof.rotation.y = Math.PI / 2;
  g.add(roof);
  g.position.set(x, sampleTerrain(x, z), z);
  g.rotation.y = ang;
  scene.add(g);
  colliders.push({ type: 'building', x, z, r: 8, hx: 6.2, hz: 4.2, ang, y: g.position.y, h: 9 });
}

function addSilo(scene, x, z) {
  const g = new THREE.Group();
  const body = mesh(geoOf('siloBody', () => new THREE.CylinderGeometry(2.2, 2.2, 10, 16)), matSilo(), 0, 5, 0);
  g.add(body);
  const cap = mesh(geoOf('siloCap', () => new THREE.SphereGeometry(2.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), matRoofSlate(), 0, 10, 0);
  g.add(cap);
  g.position.set(x, sampleTerrain(x, z), z);
  scene.add(g);
  colliders.push({ type: 'building', x, z, r: 2.2, hx: 2.2, hz: 2.2, ang: 0, y: g.position.y, h: 12 });
}

function addBoat(scene, x, z, ang) {
  const g = new THREE.Group();
  const hull = mesh(geoOf('hull', () => new THREE.BoxGeometry(1, 0.7, 2.6)), matBoat(), 0, 0.2, 0);
  hull.scale.set(1.6, 1, 1);
  g.add(hull);
  const seat = mesh(geoOf('seat', () => new THREE.BoxGeometry(1.2, 0.1, 0.4)), matBoatRed(), 0, 0.55, 0);
  g.add(seat);
  g.position.set(x, -2.6, z);
  g.rotation.y = ang;
  scene.add(g);
  animated.push({ obj: g, kind: 'bob', phase: rng() * 6 });
}

function addJetty(scene, x, z, ang, len) {
  const g = new THREE.Group();
  const deck = mesh(geoOf('deck', () => new THREE.BoxGeometry(2.6, 0.3, 1)), matWood(), 0, 0, 0);
  deck.scale.z = len;
  deck.position.z = len / 2;
  g.add(deck);
  g.position.set(x, -0.2, z);
  g.rotation.y = ang;
  scene.add(g);
}

function addReed(scene, x, z) {
  const g = new THREE.Group();
  for (let k = 0; k < 3; k++) {
    const r = mesh(geoOf('reedBlade', () => new THREE.CylinderGeometry(0.02, 0.05, 1.8, 4)), matReed(), (rng() - 0.5) * 0.4, 0.9, (rng() - 0.5) * 0.4);
    r.rotation.z = (rng() - 0.5) * 0.3;
    g.add(r);
  }
  g.position.set(x, -2.6, z);
  scene.add(g);
  animated.push({ obj: g, kind: 'sway', phase: rng() * 6, amp: 0.15 });
}

// Flowers and grass tufts (sway)
function addFlowerPatch(scene, x, z) {
  // One merged mesh per patch (single draw call)
  const m = [matFlowerRed(), matFlowerYel(), matFlowerPur()][Math.floor(rng() * 3)];
  const geos = [];
  for (let k = 0; k < 4; k++) {
    const f = new THREE.IcosahedronGeometry(0.13, 0);
    f.translate((rng() - 0.5) * 1.6, 0.35 + rng() * 0.2, (rng() - 0.5) * 1.6);
    geos.push(f);
  }
  const merged = mergeGeos(geos);
  const g = new THREE.Mesh(merged, m);
  g.position.set(x, sampleTerrain(x, z), z);
  scene.add(g);
  animated.push({ obj: g, kind: 'sway', phase: rng() * 6, amp: 0.06 });
}

// Merge non-indexed-or-indexed geometries sharing the same attributes into one BufferGeometry.
function mergeGeos(list) {
  let pos = [], nor = [], idx = [], base = 0;
  for (const g0 of list) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i++) pos.push(p[i]);
    for (let i = 0; i < n.length; i++) nor.push(n[i]);
    const count = g.attributes.position.count;
    for (let i = 0; i < count; i++) idx.push(base + i);
    base += count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}

// Lookup for terrain height (grid); used when building scenery.
function sampleTerrain(x, z) { return gridSample(x, z); }

// Finish barrier across the road at course end
function addFinishArch(scene, d) {
  const s = sample(d);
  const ang = Math.atan2(s.tan[1], s.tan[0]);
  const hw = roadHalfWidth(d) + 0.5;
  const g = new THREE.Group();
  const post = mesh(geoOf('finPost', () => new THREE.BoxGeometry(0.4, 4, 0.4)), matMetal(), 0, 2, 0);
  const postL = post.clone(); postL.position.set(0, 2, hw);
  const postR = post.clone(); postR.position.set(0, 2, -hw);
  g.add(postL, postR);
  const beam = mesh(geoOf('finBeam', () => new THREE.BoxGeometry(0.6, 0.6, 2 * hw)), matMetal(), 0, 4.2, 0);
  g.add(beam);
  // checkered banner
  const cb = mesh(geoOf('finBanner', () => new THREE.BoxGeometry(0.1, 0.9, 2 * hw - 0.2)), mat('checker', { color: 0xf5f5f0, roughness: 0.6 }), -0.4, 3.6, 0);
  g.add(cb);
  g.position.set(s.p[0], s.h + 0.0, s.p[1]);
  g.rotation.y = -ang;
  scene.add(g);
}

// Continuation landscape beyond the finish, plus the Belvedere overlook.
function addOverlook(scene) {
  const end = sample(TRACK_LENGTH);
  const ang = Math.atan2(end.tan[1], end.tan[0]);
  const g = new THREE.Group();
  // stone platform
  const platform = mesh(geoOf('platform', () => new THREE.BoxGeometry(1, 1, 1)), matStone(), 0, 0, 0);
  platform.scale.set(24, 2.6, 14);
  platform.position.set(14, 0.8, 0);
  g.add(platform);
  // low wall railing
  const rail = mesh(geoOf('railWall', () => new THREE.BoxGeometry(1, 1.1, 0.4)), matStone(), 14, 2.2, 6.8);
  rail.scale.x = 24;
  g.add(rail);
  // pavilion (belvédère) with roof and columns
  const pav = new THREE.Group();
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j += 2) {
    pav.add(mesh(geoOf('col', () => new THREE.CylinderGeometry(0.22, 0.25, 3.2, 8)), matWhite(), i * 2.4 + 14, 4, j * 2.2));
  }
  const pRoof = mesh(geoOf('pRoof', () => new THREE.ConeGeometry(3.8, 2, 8)), matRoof(), 14, 7.6, 0);
  pRoof.rotation.y = Math.PI / 8;
  pav.add(pRoof);
  g.add(pav);
  // flags/bench
  g.add(mesh(geoOf('bench', () => new THREE.BoxGeometry(3, 0.4, 0.8)), matWood(), 14, 1.6, 4.4));
  const at = sample(TRACK_LENGTH - 20);
  g.position.set(end.p[0], end.h, end.p[1]);
  g.rotation.y = -ang;
  scene.add(g);
  colliders.push({ type: 'wall', x: end.p[0] - Math.cos(ang) * 3, z: end.p[1] + Math.sin(ang) * 3, r: 2, hx: 3, hz: 3, ang: -ang, y: end.h, h: 3 });
}

// Main world builder
export function buildWorld(scene) {
  buildGrid();
  buildTerrain(scene);
  buildLake(scene);
  buildRoad(scene);
  addFinishArch(scene, TRACK_LENGTH - 4);
  addOverlook(scene);
  // Scenery placed along the route using distance along the track and lateral offsets.
  const placed = placeScenery(scene);
  // Extra boulders in canyon section
  return { placed };
}

function offset(d, lat) {
  const s = sample(d);
  return { x: s.p[0] + (-s.tan[1]) * lat, z: s.p[1] + s.tan[0] * lat, y: s.h, ang: Math.atan2(s.tan[1], s.tan[0]) };
}

function placeScenery(scene) {
  const L = TRACK_LENGTH;
  // Forest lanes: dense conifers and broadleaf with bushes at the verge
  for (let d = 30; d < L * 0.22; d += 7) {
    for (const side of [-1, 1]) {
      const o = offset(d, side * (9 + rng() * 6));
      if (rng() < 0.6) addConifer(scene, o.x, o.z, 1.0 + rng() * 0.6);
      else addBroadleaf(scene, o.x, o.z, 1.0 + rng() * 0.4);
    }
  }
  // Farmland: hedges, hay bales, fences, bushes, wildflowers
  for (let d = L * 0.22; d < L * 0.42; d += 9) {
    for (const side of [-1, 1]) {
      const o = offset(d, side * (8 + rng() * 4));
      if (rng() < 0.4) addFlowerPatch(scene, o.x, o.z);
      if (rng() < 0.3) addBush(scene, o.x, o.z, 1.0 + rng() * 0.4);
      if (rng() < 0.18) addHayBale(scene, o.x, o.z, o.ang);
      if (rng() < 0.2) addBroadleaf(scene, o.x, o.z, 0.9 + rng() * 0.3);
    }
    if (rng() < 0.5) {
      const o1 = offset(d, 11), o2 = offset(d + 12, 11);
      addHedge(scene, o1.x, o1.z, o2.x, o2.z);
    }
  }
  // Fence lines along a farm
  for (let d = L * 0.28; d < L * 0.36; d += 22) {
    const a = offset(d, 13), b = offset(d + 20, 13);
    addFence(scene, a.x, a.z, b.x, b.z);
  }
  // Utility poles and reflectors along the road
  for (let d = 40; d < L - 30; d += 45) {
    const o = offset(d, 6.5);
    addUtilityPole(scene, o.x, o.z, o.ang + Math.PI / 2);
  }
  for (let d = 20; d < L - 20; d += 16) {
    for (const side of [-1, 1]) {
      const o = offset(d, side * 5.6);
      if ((Math.floor(d / 16) % 2) === 0) addPostLine(scene, o.x, o.z, o.ang);
    }
  }
  // Village: houses, church, stone walls, barn, silos
  const v0 = L * 0.52, v1 = L * 0.58;
  for (let d = v0; d < v1; d += 16) {
    for (const side of [-1, 1]) {
      const o = offset(d, side * 13);
      if (rng() < 0.85) addHouse(scene, o.x, o.z, o.ang + Math.PI / 2 + (side > 0 ? Math.PI : 0), { w: 8 + rng() * 3, d: 5.5 + rng() * 2 });
    }
  }
  const churchO = offset(L * 0.555, 24);
  addChurch(scene, churchO.x, churchO.z, churchO.ang + Math.PI / 2);
  for (let d = v0; d < v1; d += 18) {
    const a = offset(d, -6.2), b = offset(d + 8, -6.2);
    addWall(scene, a.x, a.z, b.x, b.z);
  }
  const barnO = offset(L * 0.6, 28);
  addBarn(scene, barnO.x, barnO.z, barnO.ang);
  addSilo(scene, barnO.x + 6, barnO.z + 2);
  addSilo(scene, barnO.x + 9, barnO.z + 2);
  // Hay bale hills
  for (let d = L * 0.62; d < L * 0.72; d += 11) {
    for (const side of [-1, 1]) {
      const o = offset(d, side * (7 + rng() * 5));
      if (rng() < 0.4) addHayBale(scene, o.x, o.z, o.ang);
      else if (rng() < 0.5) addRock(scene, o.x, o.z, 0.9);
      else addBush(scene, o.x, o.z, 1.2);
    }
  }
  // Canyon gorge: rocks on both sides, flanking boulders
  for (let d = L * 0.74; d < L * 0.84; d += 5) {
    for (const side of [-1, 1]) {
      const o = offset(d, side * (7.5 + rng() * 4));
      if (rng() < 0.55) addRock(scene, o.x, o.z, 1.3 + rng() * 0.8);
      if (rng() < 0.3) addConifer(scene, o.x + side * 4, o.z, 0.9);
    }
  }
  // Lakeside finale: reeds, boats, jetty, trees
  for (let d = L * 0.87; d < L - 15; d += 12) {
    for (const side of [-1, 1]) {
      const o = offset(d, side * (10 + rng() * 5));
      if (rng() < 0.6) addBroadleaf(scene, o.x, o.z, 1.2);
      else addBush(scene, o.x, o.z, 1.0);
    }
  }
  // Boats and jetty on the lake shore
  for (let i = 0; i < 3; i++) {
    const a = rng() * Math.PI * 2;
    addBoat(scene, LAKE.x + Math.cos(a) * (LAKE.r - 30), LAKE.z + Math.sin(a) * (LAKE.r - 30), a);
  }
  addJetty(scene, LAKE.x - 180, LAKE.z - 330, 0.3, 40);
  // Far scenery beyond the finish line: hills of trees and rocks
  for (let i = 0; i < 70; i++) {
    const a = rng() * Math.PI * 2;
    const rr = 140 + rng() * 300;
    const x = Math.cos(a) * rr + 900, z = Math.sin(a) * rr + 1150;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 20) continue;
    if (rng() < 0.6) addConifer(scene, x, z, 1.6 + rng());
    else addBroadleaf(scene, x, z, 1.4);
  }
  // Animated wind-grass tufts on the terrain
  for (let i = 0; i < 120; i++) {
    const d = rng() * L;
    const o = offset(d, (rng() - 0.5) * 30);
    addFlowerPatch(scene, o.x, o.z);
  }
  // Heavy scattered bushes on the whole route for density
  for (let d = 10; d < L - 10; d += 14) {
    const side = rng() < 0.5 ? -1 : 1;
    const o = offset(d, side * (12 + rng() * 10));
    if (rng() < 0.7) addBush(scene, o.x, o.z, 0.9 + rng() * 0.5);
  }
  return true;
}

export { addWall, addBush, addRock, addConifer, addBroadleaf, addHouse, addChurch, addBarn, addSilo, addFence, addHedge, addHayBale, addPostLine, addUtilityPole, addJetty, addBoat, addFlowerPatch, addReed, addFinishArch, addOverlook, LAKE, WMIN, WMAX, ZMIN, ZMAX, rng, sampleTerrain, gridSample };
