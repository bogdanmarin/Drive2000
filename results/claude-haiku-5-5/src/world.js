// Builds the visual world: terrain, road ribbon, scenery, buildings, lake, finish vista.
// Also returns collision obstacles used by physics.
import * as THREE from 'three';
import { centre, roadH, baseHeight, TRACK_HALF_WIDTH, TRACK_LENGTH, sampleAt, LAKE, groundHeight } from './track.js';

export const obstacles = []; // {type:'circle'|'box', x,z,r, hard, kind, mesh, hp}

let seed = 1337;
export function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
function rr(a, b) { return a + (b - a) * rnd(); }

// Shared materials (finished, lit)
const M = {};
function mat(key, opts) { if (!M[key]) M[key] = new THREE.MeshStandardMaterial(opts); return M[key]; }

export function buildWorld(scene) {
  buildTerrain(scene);
  buildRoad(scene);
  buildLake(scene);
  buildScenery(scene);
  buildVillage(scene);
  buildFinish(scene);
  buildFarmland(scene);
}

// --- terrain -----------------------------------------------------------
function buildTerrain(scene) {
  const size = 2200, seg = 140;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const grassA = new THREE.Color(0x3f7d2c), grassB = new THREE.Color(0x6b9a3a), dirt = new THREE.Color(0x8a7a4c), rock = new THREE.Color(0x7d7468);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + 1000 - 1000 + 500, z = pos.getZ(i) + 500 - 500; // centred near track
    const wx = pos.getX(i) + 500, wz = pos.getZ(i) + 500;
    const h = groundHeight(wx - 500, wz - 500, 0);
    pos.setY(i, h);
    const n = Math.sin(wx * 0.05) * Math.cos(wz * 0.04);
    c.copy(grassA).lerp(grassB, 0.5 + 0.5 * n);
    if (h < 0) c.lerp(dirt, 0.4);
    if (h > 22) c.lerp(rock, 0.5);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.translate(0, 0, 0);
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  terrain.position.set(0, 0, 0);
  // shift so the centre of plane is at track midpoint
  terrain.position.set(500 - 0, 0, 500 - 0);
  terrain.receiveShadow = true;
  scene.add(terrain);
}

// --- road --------------------------------------------------------------
function buildRoad(scene) {
  const W = TRACK_HALF_WIDTH;
  const asphalt = mat('asphalt', { color: 0x2e2f33, roughness: 0.85, metalness: 0.02 });
  const shoulder = mat('shoulder', { color: 0x7a6e56, roughness: 1 });
  const line = mat('line', { color: 0xf2efe0, roughness: 0.6, emissive: 0x111111 });
  const verts = [], uvs = [], idx = [];
  const lineVerts = [], lineIdx = [];
  const shVerts = [], shIdx = [];
  const n = centre.length;
  for (let i = 0; i < n; i++) {
    const c = centre[i];
    const a = centre[Math.max(0, i - 1)], b = centre[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, tz = b.y - a.y; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
    const nx = -tz, nz = tx;
    const h = roadH[i] + 0.12;
    const v = (k, off) => [c.x + nx * off, h, c.y + nz * off];
    const L0 = v(0, -W), R0 = v(0, W), SL = v(0, -W - 2.0), SR = v(0, W + 2.0);
    verts.push(...L0, ...R0);
    uvs.push(0, i * 0.5, 1, i * 0.5);
    shVerts.push(...SL, ...L0, ...R0, ...SR);
    // edge lines
    const e = 0.14;
    lineVerts.push(...v(0, -W + 0.2 - e), ...v(0, -W + 0.2 + e), ...v(0, W - 0.2 - e), ...v(0, W - 0.2 + e));
    // centre dashes: every 4 segments
    if (i % 8 < 4) {
      const cd = 0.12;
      lineVerts.push(...v(0, -cd), ...v(0, cd), ...v(0, -cd), ...v(0, cd));
    }
    if (i > 0) {
      const p = (i - 1) * 2, q = i * 2;
      idx.push(p, q, p + 1, p + 1, q, q + 1);
      const sp = (i - 1) * 4, sq = i * 4;
      shIdx.push(sp, sq, sp + 1, sp + 1, sq, sq + 1, sp + 1, sq + 1, sp + 2, sp + 2, sq + 1, sq + 2, sp + 2, sq + 2, sp + 3, sp + 3, sq + 2, sq + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx); g.computeVertexNormals();
  asphalt.side = THREE.DoubleSide; const road = new THREE.Mesh(g, asphalt); road.receiveShadow = true; scene.add(road);

  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(shVerts, 3));
  sg.setIndex(shIdx); sg.computeVertexNormals();
  shoulder.side = THREE.DoubleSide; const sh = new THREE.Mesh(sg, shoulder); sh.receiveShadow = true; scene.add(sh);

  // Edge + centre lines as quads with per-segment geometry (simple)
  const lg = new THREE.BufferGeometry();
  const lvs = [], lis = [];
  let vi = 0;
  for (let i = 0; i < n; i++) {
    const c = centre[i];
    const a = centre[Math.max(0, i - 1)], b = centre[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, tz = b.y - a.y; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
    const nx = -tz, nz = tx; const h = roadH[i] + 0.18;
    const q = (off, w) => [c.x + nx * (off - w), h, c.y + nz * (off - w), c.x + nx * (off + w), h, c.y + nz * (off + w)];
    // edge lines (two: left/right)
    const lineQuads = [q(-W + 0.35, 0.12), q(W - 0.35, 0.12)];
    if (i % 8 < 4) lineQuads.push(q(0, 0.1));
    for (const e of lineQuads) {
      lvs.push(...e.slice(0, 3), ...e.slice(3, 6));
      vi++;
    }
  }
  // Simple: build line geometry as separate meshes via small boxes would be heavy; use line quads per segment
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lvs, 3));
  const linePts = [];
  for (let i = 0; i < n - 1; i++) {
    const c = centre[i];
    const a = centre[Math.max(0, i - 1)], b = centre[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, tz = b.y - a.y; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
    const nx = -tz, nz = tx; const h = roadH[i] + 0.18;
    const d = centre[i + 1], ea = centre[Math.max(0, i - 1)];
  }
  // edge lines as thin strips
  const edgeMesh = (side) => {
    const pv = [], pi = [];
    for (let i = 0; i < n; i++) {
      const c = centre[i];
      const a = centre[Math.max(0, i - 1)], b = centre[Math.min(n - 1, i + 1)];
      let tx = b.x - a.x, tz = b.y - a.y; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
      const nx = -tz, nz = tx; const h = roadH[i] + 0.16;
      const o = side * (W - 0.4);
      pv.push(c.x + nx * (o - 0.13), h, c.y + nz * (o - 0.13), c.x + nx * (o + 0.13), h, c.y + nz * (o + 0.13));
      if (i > 0) { const p = (i - 1) * 2, q = i * 2; pi.push(p, q, p + 1, p + 1, q, q + 1); }
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(pv, 3));
    gg.setIndex(pi); gg.computeVertexNormals();
    return new THREE.Mesh(gg, line);
  };
  scene.add(edgeMesh(-1), edgeMesh(1));

  // Centre dashes
  const dashPts = [];
  for (let i = 0; i < n; i++) {
    if (i % 10 > 4) continue;
    const c = centre[i];
    const a = centre[Math.max(0, i - 1)], b = centre[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, tz = b.y - a.y; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
    const nx = -tz, nz = tx; const h = roadH[i] + 0.18;
    dashPts.push(c.x + nx * -0.12, h, c.y + nz * -0.12, c.x + nx * 0.12, h, c.y + nz * 0.12);
  }
  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.Float32BufferAttribute(dashPts, 3));
  const ci = []; for (let k = 0; k + 3 < dashPts.length / 3; k += 2) ci.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  cg.setIndex(ci); cg.computeVertexNormals();
  scene.add(new THREE.Mesh(cg, line));

  // Finish line (checkered band)
  const last = centre.length - 1;
  const fc = centre[last], fa = centre[last - 2];
  let ftx = fc.x - fa.x, ftz = fc.y - fa.y; const FL = Math.hypot(ftx, ftz); ftx /= FL; ftz /= FL;
  const fnx = -ftz, fnz = ftx;
  const checker = [];
  const N2 = 12;
  for (let k = 0; k < N2; k++) {
    const o0 = -W + (2 * W) * k / N2, o1 = -W + (2 * W) * (k + 1) / N2;
    const isDark = k % 2 === 0;
    const hh = roadH[last] + 0.1;
    const cgq = new THREE.PlaneGeometry(1, 1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * W / N2, 1.8), new THREE.MeshStandardMaterial({ color: isDark ? 0x111111 : 0xf2f2f2, roughness: 0.5 }));
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -Math.atan2(ftz, ftx) + Math.PI / 2;
    m.position.set(fc.x + fnx * (o0 + o1) / 2, hh, fc.y + fnz * (o0 + o1) / 2);
    scene.add(m);
  }
}

// --- lake -----------------------------------------------------------------
function buildLake(scene) {
  const geo = new THREE.CircleGeometry(LAKE.r, 48);
  geo.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x2c6f8f, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.92 }));
  water.position.set(LAKE.x, LAKE.level, LAKE.z);
  scene.add(water);
  // lakeside jetty
  const jetty = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.4, 16), mat('wood', { color: 0x6b4a2b, roughness: 0.9 }));
  jetty.position.set(LAKE.x - 110, LAKE.level + 0.2, LAKE.z - 20);
  scene.add(jetty);
  // boat
  const boat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 5), mat('boat', { color: 0xc23a2a, roughness: 0.6 }));
  boat.position.set(LAKE.x - 40, LAKE.level + 0.2, LAKE.z + 30); scene.add(boat);
  // reeds around lake edge
  for (let i = 0; i < 80; i++) {
    const a = rr(0, Math.PI * 2), rad = LAKE.r * (0.92 + rnd() * 0.12);
    const x = LAKE.x + Math.cos(a) * rad, z = LAKE.z + Math.sin(a) * rad;
    addReed(scene, x, z, baseHeight(x, z));
  }
}

function addReed(scene, x, z, y) {
  const h = rr(0.8, 1.8);
  const g = new THREE.CylinderGeometry(0.03, 0.05, h, 4);
  g.translate(0, h / 2, 0);
  const m = new THREE.Mesh(g, mat('reed', { color: 0x7a8a3a, roughness: 0.9 }));
  m.position.set(x, Math.max(y, LAKE.level) - 0.1, z);
  scene.add(m);
}

// --- scenery ----------------------------------------------------------------
function buildScenery(scene) {
  const foliage = mat('leaf', { color: 0x3d7a2a, roughness: 0.85, flatShading: false });
  const dark = mat('pine', { color: 0x1f4a22, roughness: 0.9 });
  const trunkM = mat('trunk', { color: 0x4a3420, roughness: 0.95 });
  const rockM = mat('rock', { color: 0x7d7468, roughness: 0.95, flatShading: true });
  const bushM = mat('bush', { color: 0x4f8a33, roughness: 0.9 });
  const hedgeM = mat('hedge', { color: 0x2f6a2a, roughness: 0.9 });
  const flowerM = mat('flower', { color: 0xe6d24a, roughness: 0.9 });

  // Track-following placements along the road
  const n = centre.length;
  for (let i = 0; i < n; i += 6) {
    const c = centre[i];
    const a = centre[Math.max(0, i - 1)], b = centre[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, tz = b.y - a.y; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
    const nx = -tz, nz = tx;
    for (const side of [-1, 1]) {
      const off = side * rr(6.5, 14);
      const x = c.x + nx * off, z = c.y + nz * off;
      const y = groundHeight(x, z, i);
      const r = rnd();
      // skip water
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 6) continue;
      if (r < 0.35) addTree(scene, x, y, z, foliage, dark, trunkM);
      else if (r < 0.52) addBush(scene, x, y, z, bushM);
      else if (r < 0.6) addRock(scene, x, y, z, rockM);
      else if (r < 0.7) addFlowers(scene, x, y, z, flowerM);
    }
  }
  // Hedgerows in farmland zone
  for (let i = 0; i < n; i += 4) {
    const c = centre[i];
    if (c.x < 200 || c.x > 480 || c.y < 200 || c.y > 420) continue;
    const a = centre[Math.max(0, i - 1)], b = centre[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, tz = b.y - a.y; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
    const nx = -tz, nz = tx;
    const off = (rnd() < 0.5 ? -1 : 1) * 12;
    const x = c.x + nx * off, z = c.y + nz * off;
    const y = groundHeight(x, z, i);
    const hedge = new THREE.Mesh(new THREE.BoxGeometry(3, 1.6, 3), hedgeM);
    hedge.position.set(x, y + 0.8, z); hedge.castShadow = true; scene.add(hedge);
    obstacles.push({ type: 'circle', x, z, r: 1.7, hard: false, kind: 'hedge', hp: 0 });
  }
  // Distant hills backdrop ring
  for (let i = 0; i < 90; i++) {
    const a = rr(0, Math.PI * 2), rad = rr(560, 760);
    const x = 500 + Math.cos(a) * rad, z = 500 + Math.sin(a) * rad;
    const h = rr(30, 80);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rr(60, 110), h, 7), mat('hill', { color: 0x5a7d4a, roughness: 1, flatShading: true }));
    cone.position.set(x, h / 2 - 4, z); scene.add(cone);
  }
}

function addTree(scene, x, y, z, foliage, dark, trunkM) {
  const g = new THREE.Group();
  const hgt = rr(7, 14);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, hgt * 0.45, 6), trunkM);
  trunk.position.y = hgt * 0.225;
  g.add(trunk);
  const conifer = rnd() < 0.5;
  const crown = new THREE.Mesh(conifer ? new THREE.ConeGeometry(rr(2.2, 3.2), hgt * 0.8, 8) : new THREE.IcosahedronGeometry(rr(2.4, 3.4), 1), conifer ? dark : foliage);
  crown.position.y = hgt * (conifer ? 0.6 : 0.65);
  crown.castShadow = true;
  g.add(crown);
  g.position.set(x, y, z);
  g.rotation.y = rr(0, 6.28);
  scene.add(g);
  obstacles.push({ type: 'circle', x, z, r: 0.5, hard: true, kind: 'tree', hp: 0, mesh: g });
}

function addBush(scene, x, y, z, m) {
  const r = rr(0.8, 1.4);
  const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), m);
  b.position.set(x, y + r * 0.7, z); scene.add(b);
  obstacles.push({ type: 'circle', x, z, r: r * 0.8, hard: false, kind: 'bush', hp: 0 });
}

function addRock(scene, x, y, z, m) {
  const r = rr(1.2, 2.6);
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), m);
  rock.position.set(x, y + r * 0.5, z);
  rock.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
  rock.castShadow = true; scene.add(rock);
  obstacles.push({ type: 'circle', x, z, r: r * 0.95, hard: true, kind: 'rock', hp: 0 });
}

function addFlowers(scene, x, y, z, m) {
  for (let k = 0; k < 4; k++) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.12, 5, 4), m);
    f.position.set(x + rr(-0.6, 0.6), y + 0.15, z + rr(-0.6, 0.6));
    scene.add(f);
  }
}

// --- village with church and half-timbered houses -------------------------------
function buildVillage(scene) {
  const cx = 620, cz = 290;
  const plaster = mat('plaster', { color: 0xefe3c4, roughness: 0.9 });
  const beam = mat('beam', { color: 0x4a2e1b, roughness: 0.9 });
  const roofM = mat('roof', { color: 0x9a3d2a, roughness: 0.8 });
  const stoneM = mat('stone', { color: 0xb8b0a0, roughness: 0.95 });
  // church spire
  const church = new THREE.Group();
  const nave = new THREE.Mesh(new THREE.BoxGeometry(10, 8, 16), stoneM);
  nave.position.y = 4; church.add(nave);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(5, 18, 5), stoneM);
  tower.position.set(0, 9, -10); church.add(tower);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(3.5, 9, 4), roofM);
  spire.rotation.y = Math.PI / 4; spire.position.set(0, 22.5, -10); church.add(spire);
  church.position.set(cx, groundHeight(cx, cz, 0), cz);
  church.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(church);
  obstacles.push({ type: 'box', x: cx, z: cz, hx: 5, hz: 8, rot: 0, hard: true, kind: 'building', hp: 0 });
  // houses along a street
  for (let i = 0; i < 7; i++) {
    const hx = cx - 60 + i * 18 + rr(-2, 2), hz = cz + (i % 2 ? 22 : -22) + rr(-2, 2);
    const hs = new THREE.Group();
    const w = rr(7, 9), d = rr(6, 8), hgt = rr(4.5, 5.5);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, d), plaster);
    body.position.y = hgt / 2; hs.add(body);
    // timber frame strips
    for (let k = -1; k <= 1; k++) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.25, hgt + 0.02, 0.25), beam);
      t.position.set(k * (w / 3), hgt / 2, d / 2 + 0.02); hs.add(t);
      const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.25, hgt + 0.02, 0.25), beam);
      t2.position.set(k * (w / 3), hgt / 2, -d / 2 - 0.02); hs.add(t2);
    }
    const rb = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.3, d + 0.6), beam);
    rb.position.y = hgt; hs.add(rb);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.75, rr(2.5, 3.5), 4), roofM);
    roof.rotation.y = Math.PI / 4; roof.position.y = hgt + 1.8; hs.add(roof);
    hs.position.set(hx, groundHeight(hx, hz, 0), hz);
    hs.rotation.y = rr(-0.2, 0.2);
    hs.traverse(o => { if (o.isMesh) o.castShadow = true; });
    scene.add(hs);
    obstacles.push({ type: 'box', x: hx, z: hz, hx: w / 2, hz: d / 2, rot: hs.rotation.y, hard: true, kind: 'building', hp: 0 });
  }
  // utility poles + wires
  for (let i = 0; i < 10; i++) {
    const x = cx - 80 + i * 16, z = cz + 36;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 9, 6), beam);
    pole.position.set(x, groundHeight(x, z, 0) + 4.5, z); scene.add(pole);
    obstacles.push({ type: 'circle', x, z, r: 0.25, hard: true, kind: 'pole', hp: 0 });
  }
}

// --- farmland with barns, silos and hay bales ----------------------------------------
function buildFarmland(scene) {
  const barnM = mat('barn', { color: 0x9a2e22, roughness: 0.85 });
  const roofM = mat('roof2', { color: 0x3b3b3b, roughness: 0.7 });
  const siloM = mat('silo', { color: 0xd8d8cc, roughness: 0.5, metalness: 0.2 });
  const hayM = mat('hay', { color: 0xd8b04a, roughness: 0.95 });
  const fenceM = mat('fence', { color: 0xe8e0c8, roughness: 0.8 });
  // barn
  const barn = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(14, 7, 10), barnM); b.position.y = 3.5; barn.add(b);
  const r = new THREE.Mesh(new THREE.ConeGeometry(10, 4, 4), roofM); r.rotation.y = Math.PI / 4; r.position.y = 9; barn.add(r);
  barn.position.set(330, groundHeight(330, 320, 0), 320); barn.rotation.y = 0.5;
  barn.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(barn);
  obstacles.push({ type: 'box', x: 330, z: 320, hx: 7, hz: 5, rot: 0.5, hard: true, kind: 'building', hp: 0 });
  // silo
  const silo = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 13, 14), siloM);
  silo.position.set(316, groundHeight(316, 300, 0) + 6.5, 300); silo.castShadow = true; scene.add(silo);
  obstacles.push({ type: 'circle', x: 316, z: 300, r: 2.6, hard: true, kind: 'silo', hp: 0 });
  // hay bales scattered around farm fields
  for (let i = 0; i < 26; i++) {
    const x = rr(200, 480), z = rr(200, 420);
    const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 10), hayM);
    hb.rotation.z = Math.PI / 2; hb.position.set(x, groundHeight(x, z, 0) + 0.9, z);
    hb.castShadow = true; scene.add(hb);
    obstacles.push({ type: 'circle', x, z, r: 0.9, hard: false, kind: 'hay', hp: 0 });
  }
  // fence posts with rails along a field edge
  for (let i = 0; i < 24; i++) {
    const x = 220 + i * 8, z = 225;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.2, 0.12), fenceM);
    post.position.set(x, groundHeight(x, z, 0) + 0.6, z); scene.add(post);
    obstacles.push({ type: 'circle', x, z, r: 0.15, hard: false, kind: 'fence', hp: 0 });
  }
  // reflector posts along road
  for (let i = 0; i < centre.length; i += 40) {
    const c = centre[i];
    const x = c.x + 5.6, z = c.y;
    const rp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 0.1), fenceM);
    rp.position.set(x, groundHeight(x, z, i) + 0.5, z); scene.add(rp);
    obstacles.push({ type: 'circle', x, z, r: 0.2, hard: false, kind: 'post', hp: 0 });
  }
}

// --- finish: belvédère overlook, end barrier, extended landscape -----------------------------
function buildFinish(scene) {
  const last = centre[centre.length - 1];
  const a = centre[centre.length - 2];
  const fx = last.x, fz = last.y;
  const stoneM = mat('stone2', { color: 0xd0c8b4, roughness: 0.9 });
  const railM = mat('rail', { color: 0x6c6258, roughness: 0.7 });
  // overlook platform
  const plat = new THREE.Mesh(new THREE.BoxGeometry(24, 1.2, 18), stoneM);
  plat.position.set(fx + 26, groundHeight(fx + 26, fz, 0) + 0.6, fz + 6); scene.add(plat);
  // belvedere pavilion
  const pav = new THREE.Group();
  for (let k = 0; k < 6; k++) {
    const a2 = (k / 6) * Math.PI * 2;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 4, 8), stoneM);
    col.position.set(Math.cos(a2) * 4, 2, Math.sin(a2) * 4); pav.add(col);
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.5, 2.5, 6), mat('roof3', { color: 0x8a3a2a, roughness: 0.8 }));
  roof.position.y = 5.2; pav.add(roof);
  pav.position.set(fx + 26, groundHeight(fx + 26, fz, 0) + 1.2, fz + 6); scene.add(pav);
  // railing around the overlook
  for (let k = 0; k < 14; k++) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 0.1), railM);
    rail.position.set(fx + 26 - 12 + k * 1.8, groundHeight(fx, fz, 0) + 1.7, fz + 15); scene.add(rail);
  }
  // end barrier across the road (solid)
  const bar = new THREE.Mesh(new THREE.BoxGeometry(12, 1.2, 0.6), railM);
  const ex = last.x + (last.x - a.x) * 0.02, ez = last.y + (last.y - a.y) * 0.02;
  bar.position.set(fx, roadH[centre.length - 1] + 0.6, fz + 10); scene.add(bar);
  obstacles.push({ type: 'box', x: fx, z: fz + 10, hx: 6, hz: 0.3, rot: 0, hard: true, kind: 'barrier', hp: 0 });
  // distant landscape beyond the finish (extend past horizon)
  for (let i = 0; i < 40; i++) {
    const x = fx + rr(-200, 300), z = fz + rr(60, 280);
    const h = rr(20, 60);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rr(40, 80), h, 6), mat('hill2', { color: 0x4f7a48, roughness: 1, flatShading: true }));
    cone.position.set(x, h / 2 - 2, z); scene.add(cone);
  }
}
