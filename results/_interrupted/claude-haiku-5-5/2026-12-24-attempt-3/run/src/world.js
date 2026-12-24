// World construction: sky, terrain following the road, road ribbon, scenery
// with collision proxies, landmarks, lake, and finish belvedere.
import * as THREE from 'three';
import { route, ROUTE_LENGTH, ROAD_HALF, SHOULDER, sampleAtS, roadHeight, SECTIONS } from './track.js';

// Deterministic PRNG so the world is identical every load.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export const colliders = []; // {type:'tree'|'rock'|'building'|'post'|'bale'|'hedge', x,z,r, hard, hp, mesh, fallen}

// Terrain height function: road-following base plus noise, lake depression.
const LAKE = { x: 520, z: -480, rx: 170, rz: 130 };
export function terrainHeight(x, z) {
  // Nearest sample for road-following blend.
  let best = 0, bd = Infinity;
  // coarse search by stride to keep it cheap
  for (let i = 0; i < route.length; i += 4) {
    const r = route[i];
    const d = (r.x - x) ** 2 + (r.z - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  const r = route[best];
  const base = roadHeight(r.s);
  const dist = Math.sqrt(bd);
  // blend road height into natural terrain as we move away from the road
  const blend = Math.min(1, Math.max(0, (dist - 14) / 40));
  const hill = 9 * Math.sin(x * 0.012) * Math.cos(z * 0.01) + 4 * Math.sin(x * 0.04 + z * 0.03);
  let h = base * (1 - blend) + (base * 0.2 + hill) * blend;
  // Gorge canyon: lower terrain in a band around x≈-120 between mid-route.
  const gx = (x + 120) / 60;
  if (z < -520 && z > -740) h -= 12 * Math.exp(-gx * gx) * 0; // keep open
  // Lake basin
  const lx = (x - LAKE.x) / LAKE.rx, lz = (z - LAKE.z) / LAKE.rz;
  const ld = lx * lx + lz * lz;
  if (ld < 1.6) {
    const depth = Math.max(0, 1 - ld);
    h = Math.min(h, -4 - 6 * depth);
    h = h * (1 - depth) + (-6 - 8 * depth) * depth;
  }
  // Finish overlook pushes up to a belvedere
  const fx = (x - route[route.length - 1].x), fz = (z - route[route.length - 1].z);
  const fd = Math.sqrt(fx * fx + fz * fz);
  if (fd < 60) h = Math.max(h, roadHeight(ROUTE_LENGTH) * (1 - fd / 60) + h * (fd / 60));
  return h;
}

export function isInLake(x, z) {
  const lx = (x - LAKE.x) / LAKE.rx, lz = (z - LAKE.z) / LAKE.rz;
  return lx * lx + lz * lz < 0.85;
}

// Road surface height at a world point (used by car ground contact).
export function roadSurfaceY(s) { return roadHeight(s) + 0.05; }

// ---- Materials -----------------------------------------------------------
function canvasTex(w, h, draw, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const M = {};
export function buildMaterials() {
  M.asphalt = new THREE.MeshStandardMaterial({
    map: canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#4a4d52'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2200; i++) {
        const v = 60 + Math.random() * 50;
        g.fillStyle = `rgba(${v},${v},${v + 4},0.35)`;
        g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
      }
    }, 1, 40),
    roughness: 0.92, metalness: 0
  });
  M.shoulder = new THREE.MeshStandardMaterial({
    map: canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#8a7a5a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 500; i++) {
        const v = 110 + Math.random() * 60;
        g.fillStyle = `rgb(${v},${v - 20},${v - 50})`;
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    }, 1, 30), roughness: 1
  });
  M.grass = new THREE.MeshStandardMaterial({
    map: canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#4f8a2e'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 4000; i++) {
        const v = Math.random();
        g.fillStyle = v < 0.5 ? `rgba(90,150,50,0.5)` : `rgba(40,90,25,0.5)`;
        g.fillRect(Math.random() * w, Math.random() * h, 2, 4 + Math.random() * 4);
      }
    }, 60, 60), roughness: 1, vertexColors: true
  });
  M.field = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true });
  M.rock = new THREE.MeshStandardMaterial({
    map: canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#7d7568'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        const v = 90 + Math.random() * 90;
        g.fillStyle = `rgba(${v},${v - 6},${v - 14},0.6)`;
        g.fillRect(Math.random() * w, Math.random() * h, 3, 3);
      }
    }, 2, 2), roughness: 0.95, flatShading: true
  });
  M.bark = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 1 });
  M.conifer = new THREE.MeshStandardMaterial({ color: 0x2c5b35, roughness: 1, flatShading: true });
  M.leaf = new THREE.MeshStandardMaterial({ color: 0x4f8f3a, roughness: 1, flatShading: true });
  M.leaf2 = new THREE.MeshStandardMaterial({ color: 0x7aa64a, roughness: 1, flatShading: true });
  M.hedge = new THREE.MeshStandardMaterial({ color: 0x3f7a2c, roughness: 1, flatShading: true });
  M.wood = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.9 });
  M.plaster = new THREE.MeshStandardMaterial({ color: 0xf0e6d2, roughness: 0.95 });
  M.beam = new THREE.MeshStandardMaterial({ color: 0x4a2f1b, roughness: 0.9 });
  M.roof = new THREE.MeshStandardMaterial({ color: 0x9a4a32, roughness: 0.9, flatShading: true });
  M.roofSlate = new THREE.MeshStandardMaterial({ color: 0x4b5260, roughness: 0.8, flatShading: true });
  M.barn = new THREE.MeshStandardMaterial({ color: 0xa33a2a, roughness: 0.9 });
  M.stone = new THREE.MeshStandardMaterial({ color: 0xb7b0a0, roughness: 0.95 });
  M.silver = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.4, metalness: 0.6 });
  M.white = new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.6 });
  M.paint = new THREE.MeshStandardMaterial({ color: 0xe8e8e4, roughness: 0.7 });
  M.hay = new THREE.MeshStandardMaterial({ color: 0xd9b15a, roughness: 1, flatShading: true });
  M.metal = new THREE.MeshStandardMaterial({ color: 0x5b636b, roughness: 0.5, metalness: 0.5 });
  M.pole = new THREE.MeshStandardMaterial({ color: 0x6e5a44, roughness: 0.9 });
  M.reflector = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.4, emissive: 0x332200 });
  M.wire = new THREE.LineBasicMaterial({ color: 0x1b1b1b });
  M.water = new THREE.MeshStandardMaterial({ color: 0x2b6f8f, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.92 });
  M.reed = new THREE.MeshStandardMaterial({ color: 0x7f8f45, roughness: 1, side: THREE.DoubleSide });
  M.flower = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, vertexColors: true });
  M.jetty = new THREE.MeshStandardMaterial({ color: 0x6f5034, roughness: 0.9 });
  M.church = new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.9 });
  M.spire = new THREE.MeshStandardMaterial({ color: 0x3e4a5a, roughness: 0.6, flatShading: true });
  M.glass = new THREE.MeshStandardMaterial({ color: 0x6fa0bf, roughness: 0.2, metalness: 0.3 });
  M.line = new THREE.MeshStandardMaterial({ color: 0xf4f1e6, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 });
  M.kerb = new THREE.MeshStandardMaterial({ color: 0xb3282d, roughness: 0.8 });
  M.kerbW = new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 0.8 });
  M.sign = new THREE.MeshStandardMaterial({ color: 0x1f4f8a, roughness: 0.6 });
  M.finishBanner = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
}

// Helpers -------------------------------------------------------------------
function mesh(geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// ---- Terrain -------------------------------------------------------------
export function buildTerrain(scene) {
  const size = 1400, seg = 110;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cx = -40, cz = -330; // centre of the world bounds
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
    const y = terrainHeight(x, z);
    pos.setY(i, y);
    // Colour: farmland patchwork, forest dark, lake sandy shore
    const n = Math.sin(x * 0.02) * Math.cos(z * 0.018);
    let c;
    if (isInLake(x, z)) c = [0.2, 0.36, 0.22];
    else if (y < -1) c = [0.42, 0.52, 0.22];
    else if (n > 0.35) c = [0.62, 0.66, 0.26]; // ripe field
    else if (n < -0.3) c = [0.25, 0.42, 0.2];  // forest floor
    else c = [0.34, 0.56, 0.24];
    colors[i * 3] = c[0]; colors[i * 3 + 1] = c[1]; colors[i * 3 + 2] = c[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, M.grass);
  terrain.position.set(cx, 0, cz);
  terrain.receiveShadow = true;
  scene.add(terrain);
  // Lake surface
  const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 48), M.water);
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(LAKE_CENTER.x, -1.6, LAKE_CENTER.z);
  lake.scale.set(170, 130, 1);
  lake.receiveShadow = true;
  scene.add(lake);
  return terrain;
}
const LAKE_CENTER = { x: 520, z: -480 };

// ---- Road ribbon ---------------------------------------------------------
export function buildRoad(scene) {
  const roadPos = [], roadUV = [], roadIdx = [];
  const shPos = [], shUV = [], shIdx = [];
  const lineP = [], lineIdx = [];
  const kerbP = [], kerbIdx = [], kerbCol = [];
  const N = route.length;
  for (let i = 0; i < N; i++) {
    const r = route[i];
    const nx = -r.tz, nz = r.tx;
    const y = roadHeight(r.s) + 0.06;
    const v = r.s / 6;
    const addRow = (arr, uvArr, w, yy, uvScale) => {
      arr.push(r.x + nx * w, yy, r.z + nz * w, r.x - nx * w, yy, r.z - nz * w);
      uvArr.push(0, v, uvScale, v);
    };
    addRow(roadPos, roadUV, ROAD_HALF, y, 1);
    const yShoulder = y - 0.02;
    // shoulder: outer rings
    addRow(shPos, shUV, ROAD_HALF + SHOULDER, yShoulder, 1);
    // kerb strips: red/white bands are approximated by separate quads
    const kw = ROAD_HALF + 0.35;
    kerbP.push(r.x + nx * kw, y + 0.02, r.z + nz * kw, r.x + nx * (ROAD_HALF), y + 0.02, r.z + nz * (ROAD_HALF));
    kerbCol.push(1, 1, 1, 1);
  }
  // indices
  for (let i = 0; i < N - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    roadIdx.push(a, c, b, b, c, d);
    shIdx.push(a, c, b, b, c, d);
  }
  // Road asphalt
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
  rg.setAttribute('uv', new THREE.Float32BufferAttribute(roadUV, 2));
  rg.setIndex(roadIdx);
  rg.computeVertexNormals();
  const road = new THREE.Mesh(rg, M.asphalt);
  road.receiveShadow = true;
  scene.add(road);
  // Shoulders
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(shPos, 3));
  sg.setAttribute('uv', new THREE.Float32BufferAttribute(shUV, 2));
  sg.setIndex(shIdx);
  sg.computeVertexNormals();
  const sh = new THREE.Mesh(sg, M.shoulder);
  sh.receiveShadow = true;
  scene.add(sh);

  // Edge lines and centre dashes
  buildRoadLines(scene);
  return road;
}

function ribbonStrip(scene, offsetA, offsetB, mat, yLift, stepEvery = 1, dashLen = 0, dashGap = 0) {
  const pos = [], idx = [];
  let vi = 0;
  let dashOn = true, accum = 0;
  for (let i = 0; i < route.length - 1; i++) {
    const r = route[i], nx = -r.tz, nz = r.tx;
    const y = roadHeight(r.s) + yLift;
    if (dashLen > 0) {
      const seg = route[i + 1].s - r.s;
      accum += seg;
      const period = dashLen + dashGap;
      const phase = accum % period;
      dashOn = phase < dashLen;
    }
    if (!dashOn && dashLen > 0) continue;
    const a = offsetA, b = offsetB;
    pos.push(r.x + nx * a, y, r.z + nz * a, r.x + nx * b, y, r.z + nz * b);
    const r2 = route[i + 1], nx2 = -r2.tz, nz2 = r2.tx;
    const y2 = roadHeight(r2.s) + yLift;
    pos.push(r2.x + nx2 * a, y2, r2.z + nz2 * a, r2.x + nx2 * b, y2, r2.z + nz2 * b);
    idx.push(vi, vi + 2, vi + 1, vi + 1, vi + 2, vi + 3);
    vi += 4;
  }
  if (!pos.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  scene.add(m);
}

function buildRoadLines(scene) {
  // white edge lines inside the asphalt
  ribbonStrip(scene, ROAD_HALF - 0.45, ROAD_HALF - 0.2, M.line, 0.09);
  ribbonStrip(scene, -ROAD_HALF + 0.2, -ROAD_HALF + 0.45, M.line, 0.09);
  // dashed centre line (dash 6m, gap 9m)
  ribbonStrip(scene, -0.12, 0.12, M.line, 0.1, 1, 6, 9);
}

// ---- Scenery -------------------------------------------------------------
// Scenery is placed in bands by route progress, away from the road centre.
const rnd = rng(1337);
function pick(a) { return a[Math.floor(rnd() * a.length)]; }

function placeOff(s, side, dist) {
  const r = sampleAtS(s);
  const nx = -r.tz, nz = r.tx;
  return { x: r.x + nx * side * dist, z: r.z + nz * side * dist, s, r };
}

// Conifer: stacked cones on trunk (layered, not a box).
function conifer(scale = 1) {
  const g = new THREE.Group();
  const trunk = mesh(new THREE.CylinderGeometry(0.25, 0.35, 2.2, 6), M.bark, 0, 1.1, 0);
  g.add(trunk);
  for (let k = 0; k < 3; k++) {
    const r = (3.2 - k * 0.8) * scale;
    const c = mesh(new THREE.ConeGeometry(r, 3.2, 7), M.conifer, 0, 2.6 + k * 1.6 * scale, 0);
    g.add(c);
  }
  return g;
}

// Broadleaf: trunk plus a few overlapping icospheres.
function broadleaf(scale = 1, mat = M.leaf) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.3, 0.45, 3, 6), M.bark, 0, 1.5, 0));
  const blobs = [[0, 4.2, 0, 2.6], [1.2, 3.6, 0.4, 1.9], [-1.1, 3.8, -0.5, 1.8], [0.2, 5.6, -0.6, 1.6]];
  for (const [x, y, z, r] of blobs) g.add(mesh(new THREE.IcosahedronGeometry(r * scale, 1), mat, x * scale, y * scale, z * scale));
  return g;
}

function bush(scale = 1) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.IcosahedronGeometry(1.1 * scale, 1), M.hedge, 0, 0.8 * scale, 0));
  g.add(mesh(new THREE.IcosahedronGeometry(0.8 * scale, 1), M.leaf2, 0.8 * scale, 0.6 * scale, 0.3 * scale));
  return g;
}

function rock(scale = 1) {
  const geo = new THREE.DodecahedronGeometry(1.6 * scale, 0);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.8 + rnd() * 0.4;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k);
  }
  geo.computeVertexNormals();
  const m = mesh(geo, M.rock, 0, 0.6 * scale, 0);
  return m;
}

function hayBale(x, y, z, rot) {
  const g = new THREE.Group();
  const bale = mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 12), M.hay, 0, 0.9, 0);
  bale.rotation.z = Math.PI / 2;
  g.add(bale);
  g.position.set(x, y, z); g.rotation.y = rot;
  return g;
}

function houseHalfTimber(w, d, h) {
  const g = new THREE.Group();
  const body = mesh(new THREE.BoxGeometry(w, h, d), M.plaster, 0, h / 2, 0);
  g.add(body);
  // timber beams (frames)
  for (let i = -1; i <= 1; i++) {
    g.add(mesh(new THREE.BoxGeometry(0.22, h, 0.12), M.beam, i * w * 0.33, h / 2, d / 2 + 0.02));
  }
  g.add(mesh(new THREE.BoxGeometry(w + 0.2, 0.25, d + 0.2), M.beam, 0, h * 0.5, 0));
  // pitched roof (two slopes) as an extruded prism
  const roofGeo = new THREE.BufferGeometry();
  const hw = w / 2 + 0.6, rh = 2.6, rd = d / 2 + 0.6;
  const v = new Float32Array([
    -hw, h, -rd, hw, h, -rd, hw, h, rd, -hw, h, rd,
    0, h + rh, -rd, 0, h + rh, rd
  ]);
  const idx = [0, 1, 4, 0, 4, 5, 3, 2, 5, 3, 5, 4, 0, 5, 2, 0, 3, 1, 4, 1, 2, 4, 2, 5]; // approximate
  roofGeo.setAttribute('position', new THREE.BufferAttribute(v, 3));
  // Two sloped slabs: quads built explicitly
  const p2 = [
    -hw, h, -rd, 0, h + rh, -rd, 0, h + rh, rd, -hw, h, rd,
    hw, h, -rd, 0, h + rh, -rd, 0, h + rh, rd, hw, h, rd
  ];
  const rg2 = new THREE.BufferGeometry();
  rg2.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3));
  rg2.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]);
  rg2.computeVertexNormals();
  g.add(new THREE.Mesh(rg2, M.roof));
  // gable triangles
  const gb = new THREE.BufferGeometry();
  gb.setAttribute('position', new THREE.Float32BufferAttribute([-hw, h, rd, hw, h, rd, 0, h + rh, rd, -hw, h, -rd, hw, h, -rd, 0, h + rh, -rd], 3));
  gb.setIndex([0, 1, 2, 3, 5, 4]);
  gb.computeVertexNormals();
  g.add(new THREE.Mesh(gb, M.plaster));
  // windows
  g.add(mesh(new THREE.BoxGeometry(0.9, 0.9, 0.1), M.glass, w * 0.3, h * 0.55, d / 2 + 0.06));
  g.add(mesh(new THREE.BoxGeometry(0.9, 0.9, 0.1), M.glass, -w * 0.3, h * 0.55, d / 2 + 0.06));
  g.add(mesh(new THREE.BoxGeometry(0.9, 1.6, 0.14), M.wood, 0, 0.8, d / 2 + 0.07));
  return g;
}

function barn(w, d, h) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(w, h, d), M.barn, 0, h / 2, 0));
  const rh = 3.5, hw = w / 2 + 0.5, rd = d / 2 + 0.4;
  const p2 = [
    -hw, h, -rd, 0, h + rh, -rd, 0, h + rh, rd, -hw, h, rd,
    hw, h, -rd, 0, h + rh, -rd, 0, h + rh, rd, hw, h, rd
  ];
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3));
  rg.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]);
  rg.computeVertexNormals();
  g.add(new THREE.Mesh(rg, M.roofSlate));
  g.add(mesh(new THREE.BoxGeometry(w * 0.4, h * 0.6, 0.1), M.wood, 0, h * 0.3, d / 2 + 0.06));
  return g;
}

function silo(x, y, z) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(2.2, 2.2, 10, 16), M.silver, 0, 5, 0));
  g.add(mesh(new THREE.SphereGeometry(2.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.silver, 0, 10, 0));
  g.position.set(x, y, z);
  return g;
}

function church(x, y, z, rot) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(7, 8, 14), M.church, 0, 4, 0));
  // nave roof
  const rh = 4, hw = 4.2, rd = 7.4;
  const p2 = [
    -hw, 8, -rd, 0, 8 + rh, -rd, 0, 8 + rh, rd, -hw, 8, rd,
    hw, 8, -rd, 0, 8 + rh, -rd, 0, 8 + rh, rd, hw, 8, rd
  ];
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3));
  rg.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]);
  rg.computeVertexNormals();
  g.add(new THREE.Mesh(rg, M.roof));
  // tower with spire
  g.add(mesh(new THREE.BoxGeometry(4, 22, 4), M.church, 0, 11, -10));
  g.add(mesh(new THREE.ConeGeometry(2.6, 7, 8), M.spire, 0, 25.5, -10));
  g.add(mesh(new THREE.BoxGeometry(0.3, 2, 0.3), M.metal, 0, 30, -10));
  g.position.set(x, y, z); g.rotation.y = rot;
  return g;
}

function utilityPole(x, y, z) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.18, 0.24, 8, 6), M.pole, 0, 4, 0));
  g.add(mesh(new THREE.BoxGeometry(2.2, 0.18, 0.18), M.pole, 0, 7.4, 0));
  g.position.set(x, y, z);
  return g;
}

function fenceSeg(x1, z1, x2, z2, y) {
  const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
  const g = new THREE.Group();
  const n = Math.max(1, Math.floor(len / 2.4));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    g.add(mesh(new THREE.BoxGeometry(0.12, 1.2, 0.12), M.wood, x1 + dx * t, y + 0.6, z1 + dz * t));
  }
  g.add(mesh(new THREE.BoxGeometry(len, 0.1, 0.1), M.wood, x1 + dx / 2, y + 0.9, z1 + dz / 2, 1, 1, 1));
  g.add(mesh(new THREE.BoxGeometry(len, 0.1, 0.1), M.wood, x1 + dx / 2, y + 0.4, z1 + dz / 2, 1, 1, 1));
  g.rotation.y = -Math.atan2(dz, dx);
  return g;
}

function stoneWall(x1, z1, x2, z2, y) {
  const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
  const g = new THREE.Group();
  const w = mesh(new THREE.BoxGeometry(len, 1.4, 0.6), M.stone, x1 + dx / 2, y + 0.7, z1 + dz / 2);
  w.rotation.y = -Math.atan2(dz, dx);
  g.add(w);
  return g;
}

function hedgeRow(x1, z1, x2, z2, y) {
  const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
  const g = new THREE.Group();
  const h = mesh(new THREE.BoxGeometry(len, 1.6, 1.3), M.hedge, x1 + dx / 2, y + 0.8, z1 + dz / 2);
  h.rotation.y = -Math.atan2(dz, dx);
  g.add(h);
  return g;
}

function reflectorPost(x, y, z) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 5), M.metal, 0, 0.6, 0));
  g.add(mesh(new THREE.BoxGeometry(0.14, 0.2, 0.05), M.reflector, 0, 1.15, 0));
  g.position.set(x, y, z);
  return g;
}

function jetty(x, y, z, rot) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(2.4, 0.3, 14), M.jetty, 0, 0.6, 7));
  for (let i = 0; i < 4; i++) g.add(mesh(new THREE.CylinderGeometry(0.16, 0.16, 3, 6), M.wood, (i % 2 ? 1 : -1) * 1, -0.6, 1 + i * 4));
  g.position.set(x, y, z); g.rotation.y = rot;
  return g;
}

function boat(x, y, z, rot) {
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(1.8, 0.8, 4.2);
  g.add(mesh(geo, M.white, 0, 0.1, 0));
  g.add(mesh(new THREE.BoxGeometry(1.6, 0.25, 4), M.wood, 0, 0.55, 0));
  g.position.set(x, y, z); g.rotation.y = rot;
  return g;
}

function addCollider(obj) { colliders.push(obj); }

// Place a scenery object and register a collider.
function place(obj, x, z, y, collider) {
  obj.position.set(x, y, z);
  obj.rotation.y = rnd() * Math.PI * 2;
  obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return obj;
}

export function buildScenery(scene) {
  const roots = new THREE.Group(); scene.add(roots);
  const add = (o) => roots.add(o);
  const L = ROUTE_LENGTH;

  // Forest belt (section 0..0.12): dense conifers/broadleaf on both sides.
  for (let s = 20; s < L * 0.12; s += 6) {
    for (const side of [-1, 1]) {
      if (rnd() < 0.6) continue;
      const p = placeOff(s + rnd() * 4, side, 9 + rnd() * 18);
      const y = terrainHeight(p.x, p.z);
      const t = rnd() < 0.55 ? conifer(0.9 + rnd() * 0.5) : broadleaf(0.9 + rnd() * 0.5, rnd() < 0.5 ? M.leaf : M.leaf2);
      add(place(t, p.x, p.z, y, null));
      addCollider({ type: 'tree', x: p.x, z: p.z, r: 1.2, hard: false, hp: 1 });
    }
  }
  // Farmland fields with hay bales and fences (0.12..0.28)
  for (let s = L * 0.12; s < L * 0.28; s += 14) {
    const p = placeOff(s, 1, 9);
    const y = terrainHeight(p.x, p.z);
    for (let k = 0; k < 2; k++) {
      const q = placeOff(s + 6 * k, 1, 12 + rnd() * 6);
      const b = hayBale(q.x, terrainHeight(q.x, q.z), q.z, rnd() * Math.PI);
      add(b);
      addCollider({ type: 'bale', x: q.x, z: q.z, r: 1.0, hard: false, hp: 1, obj: b });
    }
  }
  // Farm fence along the road on the left
  for (let s = L * 0.12; s < L * 0.28; s += 40) {
    const a = placeOff(s, -1, 7.5), b = placeOff(s + 30, -1, 7.5);
    add(fenceSeg(a.x, a.z, b.x, b.z, terrainHeight(a.x, a.z)));
  }
  // Hedgerows along farmland
  for (let s = L * 0.14; s < L * 0.24; s += 24) {
    const a = placeOff(s, -1, 16), b = placeOff(s + 20, -1, 16);
    add(hedgeRow(a.x, a.z, b.x, b.z, terrainHeight(a.x, a.z)));
  }

  // Half-timbered village around L*0.28..0.42, buildings on both sides
  const villageS = L * 0.30;
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const s = villageS + i * 14;
    const p = placeOff(s, side, 13 + rnd() * 2);
    const y = terrainHeight(p.x, p.z);
    const hb = houseHalfTimber(8 + rnd() * 2, 7, 5 + rnd());
    hb.position.set(p.x, y, p.z);
    hb.rotation.y = Math.atan2(p.r.tz, p.r.tx) + (side > 0 ? Math.PI : 0);
    add(hb);
    addCollider({ type: 'building', x: p.x, z: p.z, r: 5.2, hard: true, hp: 1, obj: hb });
  }
  // church with spire at village end
  const cp = placeOff(L * 0.36, -1, 22);
  const ch = church(cp.x, terrainHeight(cp.x, cp.z), cp.z, Math.atan2(cp.r.tz, cp.r.tx));
  add(ch);
  addCollider({ type: 'building', x: cp.x, z: cp.z, r: 6.5, hard: true, hp: 1, obj: ch });
  // barns and silos farther out
  for (let i = 0; i < 3; i++) {
    const p = placeOff(L * (0.16 + i * 0.05), 1, 28);
    const b = barn(10, 8, 6);
    b.position.set(p.x, terrainHeight(p.x, p.z), p.z);
    b.rotation.y = Math.atan2(p.r.tz, p.r.tx);
    add(b);
    addCollider({ type: 'building', x: p.x, z: p.z, r: 6.5, hard: true, hp: 1, obj: b });
  }
  {
    const p = placeOff(L * 0.2, 1, 36);
    const si = silo(p.x, terrainHeight(p.x, p.z), p.z);
    add(si);
    addCollider({ type: 'building', x: p.x, z: p.z, r: 2.4, hard: true, hp: 1, obj: si });
  }

  // Rocky gorge (0.5..0.7): boulders and rock walls near the road
  for (let s = L * 0.50; s < L * 0.70; s += 9) {
    for (const side of [-1, 1]) {
      if (rnd() < 0.35) continue;
      const p = placeOff(s + rnd() * 3, side, 7 + rnd() * 6);
      const r = rock(0.8 + rnd() * 1.3);
      const y = terrainHeight(p.x, p.z);
      r.position.set(p.x, y, p.z);
      r.rotation.set(rnd(), rnd() * 6, rnd());
      add(r);
      addCollider({ type: 'rock', x: p.x, z: p.z, r: 1.7 + rnd() * 0.6, hard: true, hp: 1 });
    }
  }
  // Stone walls/reflectors along gorge
  for (let s = L * 0.52; s < L * 0.68; s += 18) {
    const a = placeOff(s, 1, 6.5), b = placeOff(s + 12, 1, 6.5);
    add(stoneWall(a.x, a.z, b.x, b.z, terrainHeight(a.x, a.z)));
  }
  // Reflector posts along the road edge (right side) through the course
  for (let s = 30; s < L - 30; s += 28) {
    const p = placeOff(s, 1, ROAD_HALF + 0.8);
    const post = reflectorPost(p.x, terrainHeight(p.x, p.z), p.z);
    add(post);
    addCollider({ type: 'post', x: p.x, z: p.z, r: 0.35, hard: false, hp: 1, obj: post });
  }
  // Utility poles with wires (farmland + village)
  const poles = [];
  for (let s = L * 0.14; s < L * 0.40; s += 46) {
    const p = placeOff(s, 1, 8.5);
    const pole = utilityPole(p.x, terrainHeight(p.x, p.z), p.z);
    pole.rotation.y = Math.atan2(p.r.tz, p.r.tx);
    add(pole); poles.push(p);
    addCollider({ type: 'post', x: p.x, z: p.z, r: 0.35, hard: true, hp: 1, obj: pole });
  }
  // wires between poles
  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i], b = poles[i + 1];
    const pts = [];
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t, 7.2 + Math.sin(t * Math.PI) * -0.6 + terrainHeight(a.x, a.z), a.z + (b.z - a.z) * t));
    }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    add(new THREE.Line(g, M.wire));
  }

  // Rolling hills scattered trees (0.40..0.56)
  for (let s = L * 0.40; s < L * 0.56; s += 7) {
    for (const side of [-1, 1]) {
      if (rnd() < 0.5) continue;
      const p = placeOff(s, side, 14 + rnd() * 20);
      const t = rnd() < 0.6 ? conifer(1.0 + rnd() * 0.5) : broadleaf(1.0 + rnd() * 0.5);
      const y = terrainHeight(p.x, p.z);
      add(place(t, p.x, p.z, y, null));
      addCollider({ type: 'tree', x: p.x, z: p.z, r: 1.3, hard: false, hp: 1 });
    }
  }
  // Bushes and flowers along the road shoulders everywhere
  for (let s = 16; s < L - 10; s += 5) {
    for (const side of [-1, 1]) {
      if (rnd() < 0.4) continue;
      const p = placeOff(s + rnd() * 2, side, ROAD_HALF + 1.6 + rnd() * 2);
      const b = bush(0.9 + rnd() * 0.6);
      const y = terrainHeight(p.x, p.z);
      add(place(b, p.x, p.z, y, null));
      addCollider({ type: 'bush', x: p.x, z: p.z, r: 1.0, hard: false, hp: 1 });
    }
  }
  // Lake: jetty and boats along shore
  for (let i = 0; i < 2; i++) {
    const jx = LAKE_CENTER.x - 170 * 0.85 + i * 6, jz = LAKE_CENTER.z + 10;
    add(jetty(jx, 0.2, jz, 0));
  }
  add(boat(LAKE_CENTER.x - 60, -1.1, LAKE_CENTER.z + 40, 0.6));
  add(boat(LAKE_CENTER.x + 30, -1.1, LAKE_CENTER.z - 50, -0.3));

  // Distant hills ring (for horizon fullness)
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const R = 620 + rnd() * 80;
    const x = -40 + Math.cos(a) * R, z = -330 + Math.sin(a) * R;
    const h = 60 + rnd() * 60;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(120 + rnd() * 60, h, 8), M.conifer);
    hill.position.set(x, h / 2 - 8, z);
    roots.add(hill);
  }
  // Finish overlook — belvedere with railings and a banner
  buildBelvedere(roots);
  return roots;
}

function buildBelvedere(roots) {
  const f = route[route.length - 1];
  const fy = roadHeight(ROUTE_LENGTH) + 0.2;
  const g = new THREE.Group();
  // paved platform
  g.add(mesh(new THREE.BoxGeometry(18, 0.6, 14), M.stone, 0, fy - 0.2, 0));
  // stone railings on 3 sides
  g.add(mesh(new THREE.BoxGeometry(18, 1.1, 0.6), M.stone, 0, fy + 0.6, 7));
  g.add(mesh(new THREE.BoxGeometry(0.6, 1.1, 14), M.stone, -9, fy + 0.6, 0));
  g.add(mesh(new THREE.BoxGeometry(0.6, 1.1, 14), M.stone, 9, fy + 0.6, 0));
  // finish arch: two pillars and a banner
  g.add(mesh(new THREE.BoxGeometry(1, 6, 1), M.stone, -8, fy + 3, -6));
  g.add(mesh(new THREE.BoxGeometry(1, 6, 1), M.stone, 8, fy + 3, -6));
  const banner = mesh(new THREE.BoxGeometry(16, 1.6, 0.2), M.finishBanner, 0, fy + 6, -6);
  g.add(banner);
  // checkered strip on banner
  const chk = new THREE.Mesh(new THREE.BoxGeometry(16, 0.4, 0.22), M.kerb);
  chk.position.set(0, fy + 5.4, -6);
  g.add(chk);
  g.position.set(f.x + f.tx * 0, 0, f.z + f.tz * 0);
  g.rotation.y = Math.atan2(f.tx, f.tz);
  // Cover the actual road end at finish with arch position
  roots.add(g);
  // Finish-line painted strip on road
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2, 1.6), M.kerbW);
  fl.rotation.x = -Math.PI / 2;
  fl.rotation.z = -Math.atan2(f.tx, f.tz) + Math.PI / 2;
  fl.position.set(f.x - f.tx * 3, fy + 0.1, f.z - f.tz * 3);
  roots.add(fl);
  // Beyond the finish: extra vista hills and a distant village silhouette
  for (let i = 0; i < 8; i++) {
    const x = f.x + (i - 4) * 90, z = f.z - 260 - (i % 3) * 50;
    const t = new THREE.Mesh(new THREE.ConeGeometry(60 + (i % 3) * 14, 90 + (i % 2) * 30, 7), M.conifer);
    t.position.set(x, 30, z); roots.add(t);
  }
}

export function groundWorld(scene) {
  // add sun + fill light (lights are created in renderer, this is noop helper)
  return scene;
}

export function makeSky(scene) {
  // gradient dome
  const geo = new THREE.SphereGeometry(1400, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0x3a7fd5) },
      horizon: { value: new THREE.Color(0xcfe6f7) },
      bottom: { value: new THREE.Color(0x9bbf86) }
    },
    vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; varying vec3 vPos;
      void main(){ float h = normalize(vPos).y;
        vec3 c = h > 0.0 ? mix(horizon, top, pow(clamp(h,0.0,1.0), 0.45)) : mix(horizon, bottom, clamp(-h*3.0,0.0,1.0));
        gl_FragColor = vec4(c,1.0); }`
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.frustumCulled = false;
  scene.add(dome);
  return dome;
}
