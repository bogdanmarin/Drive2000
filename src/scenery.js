import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF, SHOULDER } from './track.js';

function rng(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function setMatrix(dummy, x, y, z, ry, sx, sy, sz, rx = 0, rz = 0) {
  dummy.position.set(x, y, z);
  dummy.rotation.set(rx, ry, rz);
  dummy.scale.set(sx, sy, sz);
  dummy.updateMatrix();
  return dummy.matrix;
}

function instanced(geo, mat, count) {
  const m = new THREE.InstancedMesh(geo, mat, count);
  m.castShadow = true;
  m.receiveShadow = true;
  m.frustumCulled = false;
  return m;
}


function mergeWorldGroups(objects, parent) {
  const buckets = new Map();
  for (const obj of objects) {
    obj.updateMatrixWorld(true);
    obj.traverse(o => {
      if (!o.isMesh) return;
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      for (const name of Object.keys(g.attributes)) {
        if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
      }
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!buckets.has(o.material)) buckets.set(o.material, []);
      buckets.get(o.material).push(g);
    });
    parent.remove(obj);
  }
  for (const [mat, geos] of buckets) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }
}

export function buildScenery(scene, track) {
  const rnd = rng(20260);
  const group = new THREE.Group();
  group.name = 'scenery';
  scene.add(group);
  const dummy = new THREE.Object3D();

  const place = (t, side, off) => {
    const p = track.sampleAtS(t * track.total);
    const x = p.x + p.lx * side * off;
    const z = p.z + p.lz * side * off;
    return { x, z, y: track.groundY(x, z), p };
  };

  // =============== TREES ===============
  // ---- conifer geometry ----
  const coniferFoliage = mergeGeometries([
    new THREE.ConeGeometry(1.85, 3.5, 8).translate(0, 3.3, 0),
    new THREE.ConeGeometry(1.45, 3.1, 8).translate(0, 5.0, 0),
    new THREE.ConeGeometry(1.05, 2.5, 8).translate(0, 6.5, 0),
  ]);
  const coniferTrunk = new THREE.CylinderGeometry(0.22, 0.36, 2.6, 7).translate(0, 1.3, 0);
  const decFoliage = mergeGeometries([
    new THREE.IcosahedronGeometry(1.65, 1).scale(1.15, 0.95, 1.1).translate(0, 4.4, 0),
    new THREE.IcosahedronGeometry(1.25, 0).translate(1.35, 3.7, 0.35),
    new THREE.IcosahedronGeometry(1.3, 0).translate(-1.25, 3.8, -0.3),
    new THREE.IcosahedronGeometry(1.15, 0).translate(0.15, 5.0, -0.9),
  ]);
  const decTrunk = new THREE.CylinderGeometry(0.26, 0.4, 3.2, 7).translate(0, 1.6, 0);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4129, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });

  const conifers = [];
  const decids = [];
  // forest start: dense mixed forest with autumn tones
  for (let i = 0; i < 300; i++) {
    const t = 0.005 + rnd() * 0.215;
    const side = rnd() < 0.5 ? -1 : 1;
    const off = 9.2 + rnd() * rnd() * 32;
    const s = rnd() * 6 - 3;
    const p = place(t, side, off);
    const x = p.x + (rnd() - 0.5) * 5, z = p.z + (rnd() - 0.5) * 5;
    conifers.push({ x, z, y: track.groundY(x, z) - 0.05, sc: 0.72 + rnd() * 0.8, ry: rnd() * 6.28, col: [0.20 + rnd() * 0.1, 0.34 + rnd() * 0.12, 0.16 + rnd() * 0.06] });
  }
  for (let i = 0; i < 150; i++) {
    const t = 0.005 + rnd() * 0.225;
    const side = rnd() < 0.5 ? -1 : 1;
    const off = 9.0 + rnd() * rnd() * 30;
    const p = place(t, side, off);
    const x = p.x + (rnd() - 0.5) * 5, z = p.z + (rnd() - 0.5) * 5;
    const palette = [[0.72, 0.42, 0.16], [0.80, 0.55, 0.18], [0.62, 0.32, 0.14], [0.48, 0.50, 0.20], [0.36, 0.45, 0.18]];
    const c = palette[Math.floor(rnd() * palette.length)];
    decids.push({ x, z, y: track.groundY(x, z) - 0.05, sc: 0.75 + rnd() * 0.7, ry: rnd() * 6.28, col: [c[0] * (0.85 + rnd() * 0.3), c[1] * (0.85 + rnd() * 0.3), c[2] * (0.85 + rnd() * 0.3)] });
  }
  // farmland / village trees
  for (let i = 0; i < 150; i++) {
    const t = 0.22 + rnd() * 0.48;
    const side = rnd() < 0.5 ? -1 : 1;
    const off = 11 + rnd() * rnd() * 30;
    const p = place(t, side, off);
    const palette = [[0.26, 0.42, 0.20], [0.34, 0.48, 0.22], [0.58, 0.48, 0.20], [0.68, 0.40, 0.16]];
    const c = palette[Math.floor(rnd() * palette.length)];
    decids.push({ x: p.x + (rnd() - 0.5) * 4, z: p.z + (rnd() - 0.5) * 4, y: p.y - 0.05, sc: 0.7 + rnd() * 0.65, ry: rnd() * 6.28, col: [c[0], c[1], c[2]] });
  }
  // canyon / late section: sparse pines
  for (let i = 0; i < 120; i++) {
    const t = 0.62 + rnd() * 0.36;
    const side = rnd() < 0.5 ? -1 : 1;
    const off = 12 + rnd() * rnd() * 34;
    const p = place(t, side, off);
    conifers.push({ x: p.x + (rnd() - 0.5) * 4, z: p.z + (rnd() - 0.5) * 4, y: p.y - 0.05, sc: 0.65 + rnd() * 0.65, ry: rnd() * 6.28, col: [0.22 + rnd() * 0.08, 0.34 + rnd() * 0.08, 0.18] });
  }

  const coniferFoliageMesh = instanced(coniferFoliage, leafMat2, conifers.length);
  const coniferTrunkMesh = instanced(coniferTrunk, trunkMat, conifers.length);
  conifers.forEach((c, i) => {
    const m = setMatrix(dummy, c.x, c.y, c.z, c.ry, c.sc, c.sc * (0.9 + rnd() * 0.25), c.sc);
    coniferFoliageMesh.setMatrixAt(i, m);
    coniferTrunkMesh.setMatrixAt(i, m);
    coniferFoliageMesh.setColorAt(i, new THREE.Color(c.col[0], c.col[1], c.col[2]));
  });
  coniferFoliageMesh.instanceMatrix.needsUpdate = true;
  coniferTrunkMesh.instanceMatrix.needsUpdate = true;
  if (coniferFoliageMesh.instanceColor) coniferFoliageMesh.instanceColor.needsUpdate = true;
  group.add(coniferFoliageMesh, coniferTrunkMesh);

  const decFoliageMesh = instanced(decFoliage, leafMat, decids.length);
  const decTrunkMesh = instanced(decTrunk, trunkMat, decids.length);
  decids.forEach((c, i) => {
    const m = setMatrix(dummy, c.x, c.y, c.z, c.ry, c.sc, c.sc * (0.9 + rnd() * 0.25), c.sc);
    decFoliageMesh.setMatrixAt(i, m);
    decTrunkMesh.setMatrixAt(i, m);
    decFoliageMesh.setColorAt(i, new THREE.Color(c.col[0], c.col[1], c.col[2]));
  });
  decFoliageMesh.instanceMatrix.needsUpdate = true;
  decTrunkMesh.instanceMatrix.needsUpdate = true;
  if (decFoliageMesh.instanceColor) decFoliageMesh.instanceColor.needsUpdate = true;
  group.add(decFoliageMesh, decTrunkMesh);

  // =============== HEDGES (bocage) ===============
  const hedgeGeo = new THREE.SphereGeometry(1, 9, 7);
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  const hedges = [];
  for (let s = 0.215 * track.total; s < 0.70 * track.total; s += 3.3) {
    for (const side of [-1, 1]) {
      // leave gaps near buildings
      if (rnd() < 0.16) continue;
      const t = s / track.total;
      const p = track.sampleAtS(s);
      const off = 9.4 + rnd() * 0.8;
      const x = p.x + p.lx * side * off, z = p.z + p.lz * side * off;
      hedges.push({ x, z, y: track.groundY(x, z) + 0.62, ry: Math.atan2(p.tx, p.tz) + (rnd() - 0.5) * 0.3, sc: 0.85 + rnd() * 0.4 });
    }
  }
  const hedgeMesh = instanced(hedgeGeo, hedgeMat, hedges.length);
  hedges.forEach((h, i) => {
    const m = setMatrix(dummy, h.x, h.y, h.z, h.ry, 1.05 * h.sc, 0.92 * h.sc, 2.0 * h.sc);
    hedgeMesh.setMatrixAt(i, m);
    const g = 0.19 + rnd() * 0.07;
    hedgeMesh.setColorAt(i, new THREE.Color(g * 0.7, g + 0.1, g * 0.52));
  });
  hedgeMesh.instanceMatrix.needsUpdate = true;
  if (hedgeMesh.instanceColor) hedgeMesh.instanceColor.needsUpdate = true;
  group.add(hedgeMesh);

  // =============== HAY BALES ===============
  const hayGeo = new THREE.CylinderGeometry(0.8, 0.8, 1.35, 12).rotateZ(Math.PI / 2);
  const hayMat = new THREE.MeshStandardMaterial({ color: 0xd7c066, roughness: 0.95 });
  const hays = [];
  for (let i = 0; i < 64; i++) {
    const t = 0.22 + rnd() * 0.36;
    const side = rnd() < 0.5 ? -1 : 1;
    const off = 13 + rnd() * 22;
    const p = place(t, side, off);
    hays.push({ x: p.x, z: p.z, y: p.y + 0.78, ry: rnd() * 6.28 });
  }
  const hayMesh = instanced(hayGeo, hayMat, hays.length);
  hays.forEach((h, i) => hayMesh.setMatrixAt(i, setMatrix(dummy, h.x, h.y, h.z, h.ry, 1, 1, 1)));
  hayMesh.instanceMatrix.needsUpdate = true;
  group.add(hayMesh);

  // =============== FENCES ===============
  const postGeo = new THREE.BoxGeometry(0.13, 1.05, 0.13);
  const railGeo = new THREE.BoxGeometry(0.08, 0.08, 2.7);
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9c8057, roughness: 1 });
  const posts = [], rails = [];
  const fenceRanges = [[0.025, 0.16], [0.33, 0.50], [0.60, 0.69]];
  for (const [t0, t1] of fenceRanges) {
    for (let s = t0 * track.total; s < t1 * track.total; s += 2.7) {
      for (const side of [-1, 1]) {
        const p = track.sampleAtS(s);
        const off = 8.9;
        const x = p.x + p.lx * side * off, z = p.z + p.lz * side * off;
        const y = track.groundY(x, z);
        posts.push({ x, y: y + 0.5, z, ry: Math.atan2(p.tx, p.tz) });
        rails.push({ x: x + p.tx * 1.35, y: y + 0.78, z: z + p.tz * 1.35, ry: Math.atan2(p.tx, p.tz) });
        rails.push({ x: x + p.tx * 1.35, y: y + 0.42, z: z + p.tz * 1.35, ry: Math.atan2(p.tx, p.tz) });
      }
    }
  }
  const postMesh = instanced(postGeo, woodMat, posts.length);
  posts.forEach((p, i) => postMesh.setMatrixAt(i, setMatrix(dummy, p.x, p.y, p.z, p.ry, 1, 1, 1)));
  postMesh.instanceMatrix.needsUpdate = true;
  group.add(postMesh);
  const railMesh = instanced(railGeo, woodMat, rails.length);
  rails.forEach((r, i) => railMesh.setMatrixAt(i, setMatrix(dummy, r.x, r.y, r.z, r.ry, 1, 1, 1)));
  railMesh.instanceMatrix.needsUpdate = true;
  group.add(railMesh);

  // =============== ROCKS / CANYON ===============
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
  const rocks = [];
  for (let i = 0; i < 210; i++) {
    const t = 0.70 + rnd() * 0.29;
    const side = rnd() < 0.5 ? -1 : 1;
    const off = 9.2 + rnd() * rnd() * 30;
    const p = place(t, side, off);
    const sc = 0.6 + rnd() * 2.4;
    rocks.push({ x: p.x, z: p.z, y: p.y + sc * 0.35, ry: rnd() * 6.28, sx: sc * (0.8 + rnd() * 0.7), sy: sc * (0.55 + rnd() * 0.7), sz: sc * (0.8 + rnd() * 0.7), col: 0.48 + rnd() * 0.16 });
  }
  // big canyon walls
  for (let s = 0.715 * track.total; s < 0.985 * track.total; s += 7) {
    for (const side of [-1, 1]) {
      if (rnd() < 0.25) continue;
      const p = track.sampleAtS(s);
      const off = 21 + rnd() * 15;
      const x = p.x + p.lx * side * off, z = p.z + p.lz * side * off;
      const y = track.groundY(x, z);
      const h = 4 + rnd() * 6;
      rocks.push({ x, z, y: y + h * 0.35, ry: rnd() * 6.28, sx: 4 + rnd() * 4, sy: h, sz: 5 + rnd() * 4, col: 0.44 + rnd() * 0.14 });
    }
  }
  const rockMesh = instanced(rockGeo, rockMat, rocks.length);
  rocks.forEach((r, i) => {
    rockMesh.setMatrixAt(i, setMatrix(dummy, r.x, r.y, r.z, r.ry, r.sx, r.sy, r.sz));
    rockMesh.setColorAt(i, new THREE.Color(r.col * 1.08, r.col * 0.95, r.col * 0.74));
  });
  rockMesh.instanceMatrix.needsUpdate = true;
  if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;
  group.add(rockMesh);

  // =============== BUILDINGS ===============
  const houseMats = {
    walls: [0xd9cfb8, 0xcfc3a8, 0xc9b99a, 0xdad3c2].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 })),
    roof: [0x7a4636, 0x6d4034, 0x5f4a40, 0x84503c].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 })),
    timber: new THREE.MeshStandardMaterial({ color: 0x4a3828, roughness: 1 }),
    window: new THREE.MeshStandardMaterial({ color: 0x2c3e48, roughness: 0.25, metalness: 0.4, envMapIntensity: 1.2 }),
    door: new THREE.MeshStandardMaterial({ color: 0x3d2c1e, roughness: 0.9 }),
    stone: new THREE.MeshStandardMaterial({ color: 0xb9b0a0, roughness: 1 }),
    silo: new THREE.MeshStandardMaterial({ color: 0xb8b2a4, roughness: 0.8, metalness: 0.1 }),
    barn: new THREE.MeshStandardMaterial({ color: 0x8f4f36, roughness: 0.95 }),
    barnRoof: new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.95 }),
  };

  function roofGeo(w, h, d) {
    // triangular prism, ridge along z
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, 0); shape.lineTo(0, h); shape.lineTo(w / 2, 0); shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    g.translate(0, 0, -d / 2);
    return g;
  }

  function makeHouse(idx) {
    const g = new THREE.Group();
    const wallMat = houseMats.walls[idx % 4];
    const roofMat = houseMats.roof[idx % 4];
    const body = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.2, 4.4), wallMat);
    body.position.y = 1.6; g.add(body);
    const roof = new THREE.Mesh(roofGeo(6.0, 2.0, 4.9), roofMat);
    roof.position.y = 3.2; g.add(roof);
    // timber framing
    for (const x of [-2.5, 2.5]) {
      for (const z of [-2.15, 2.15]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.2, 0.16), houseMats.timber);
        post.position.set(x, 1.6, z); g.add(post);
      }
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(5.24, 0.14, 4.44), houseMats.timber);
    beam.position.y = 1.85; g.add(beam);
    // door on +Z
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.85, 0.1), houseMats.door);
    door.position.set(-1.2, 0.93, 2.21); g.add(door);
    // windows
    for (const [wx, wy] of [[1.1, 1.95], [1.1, 0.95], [-1.2, 2.35]]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.95, 0.1), houseMats.window);
      win.position.set(wx, wy, 2.21); g.add(win);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.1, 0.06), houseMats.timber);
      frame.position.set(wx, wy, 2.18); g.add(frame);
    }
    for (const sx of [-1, 1]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 0.85), houseMats.window);
      win.position.set(sx * 2.61, 1.95, 0.4); g.add(win);
    }
    // chimney
    const ch = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.3, 0.55), houseMats.stone);
    ch.position.set(1.4, 4.6, -0.8); g.add(ch);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }

  function makeBarn() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(9, 4.6, 6.4), houseMats.barn);
    body.position.y = 2.3; g.add(body);
    const roof = new THREE.Mesh(roofGeo(10.2, 2.8, 7.0), houseMats.barnRoof);
    roof.position.y = 4.6; g.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.2, 0.12), houseMats.timber);
    door.position.set(0, 1.6, 3.23); g.add(door);
    const xbrace = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.6, 0.14), houseMats.door);
    xbrace.position.set(0, 1.7, 3.26); xbrace.rotation.z = 0.65; g.add(xbrace);
    for (const sx of [-1, 1]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.1), houseMats.window);
      win.position.set(sx * 3.2, 3.2, 3.23); g.add(win);
    }
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }

  function makeSilo() {
    const g = new THREE.Group();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 8.5, 14), houseMats.silo);
    cyl.position.y = 4.25; g.add(cyl);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), houseMats.silo);
    dome.position.y = 8.5; g.add(dome);
    for (const y of [2.5, 5.2, 7.8]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.53, 1.53, 0.12, 14), houseMats.timber);
      band.position.y = y; g.add(band);
    }
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }

  function makeChurch() {
    const g = new THREE.Group();
    const wallMat = houseMats.walls[0];
    const nave = new THREE.Mesh(new THREE.BoxGeometry(6.4, 5.0, 10.5), wallMat);
    nave.position.y = 2.5; g.add(nave);
    const naveRoof = new THREE.Mesh(roofGeo(7.4, 2.6, 11.0), houseMats.roof[2]);
    naveRoof.position.y = 5.0; g.add(naveRoof);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3.0, 9.5, 3.0), wallMat);
    tower.position.set(0, 4.75, 5.4); g.add(tower);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.15, 4.6, 4), houseMats.roof[2]);
    spire.position.set(0, 11.8, 5.4); spire.rotation.y = Math.PI / 4; g.add(spire);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.1), houseMats.timber);
    crossV.position.set(0, 14.3, 5.4); g.add(crossV);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.1), houseMats.timber);
    crossH.position.set(0, 14.4, 5.4); g.add(crossH);
    // arched windows
    for (let i = -2; i <= 2; i++) {
      for (const sx of [-1, 1]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.8, 0.7), houseMats.window);
        win.position.set(sx * 3.23, 3.0, i * 1.9); g.add(win);
      }
    }
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.6, 0.14), houseMats.door);
    door.position.set(0, 1.3, 6.92); g.add(door);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }

  const buildingGroups = [];
  function placeBuilding(build, t, side, off, faceRoad = true, rotJitter = 0) {
    const p = place(t, side, off);
    build.position.set(p.x, p.y, p.z);
    if (faceRoad) {
      // front (+Z) faces the road
      const dirX = -side * p.p.lx, dirZ = -side * p.p.lz;
      build.rotation.y = Math.atan2(dirX, dirZ) + rotJitter;
    } else {
      build.rotation.y = Math.atan2(p.p.tx, p.p.tz) + rotJitter;
    }
    group.add(build);
    buildingGroups.push(build);
  }

  // village houses
  const houseTs = [0.360, 0.374, 0.389, 0.403, 0.418, 0.432, 0.447, 0.461, 0.476, 0.490];
  houseTs.forEach((t, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const off = 12.2 + (i % 3) * 1.4;
    placeBuilding(makeHouse(i), t, side, off, true, (rnd() - 0.5) * 0.18);
  });
  placeBuilding(makeChurch(), 0.432, -1, 23, true, 0);

  // barns + silos
  const barnSpots = [[0.245, 1, 23], [0.305, -1, 26], [0.525, 1, 24], [0.575, -1, 27]];
  barnSpots.forEach(([t, side, off], i) => {
    placeBuilding(makeBarn(), t, side, off, true, (rnd() - 0.5) * 0.25);
    placeBuilding(makeSilo(), t + 0.011, side, off + 6.5, true, 0);
  });
  // extra farmhouses
  placeBuilding(makeHouse(1), 0.268, -1, 17, true, 0.1);
  placeBuilding(makeHouse(2), 0.545, 1, 17, true, -0.1);
  placeBuilding(makeHouse(3), 0.61, -1, 18, true, 0.12);

  mergeWorldGroups(buildingGroups, group);

  // =============== START / FINISH ===============
  const startGroup = makeArch('NORMANDIE', 0x2e5e37, false);
  const finishGroup = makeArch('ARRIVÉE', 0x7a352c, true);
  placeArch(startGroup, track.startS, track);
  placeArch(finishGroup, track.finishS, track);
  group.add(startGroup, finishGroup);

  // road line markings
  const startLine = makeLinePlane(ROAD_HALF - 0.35, 1.1, 0xe8e4d8, false);
  placeRoadPlane(startLine, track.startS, track);
  group.add(startLine);
  const finishLine = makeLinePlane(ROAD_HALF - 0.35, 2.6, 0xffffff, true);
  placeRoadPlane(finishLine, track.finishS, track);
  group.add(finishLine);

  // =============== CLOUDS ===============
  const cloudTex = makeCloudTexture();
  const cloudMat = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.82, depthWrite: false, fog: false });
  for (let i = 0; i < 26; i++) {
    const sp = new THREE.Sprite(cloudMat);
    sp.position.set((rnd() - 0.5) * 1900, 150 + rnd() * 130, -900 + (rnd() - 0.5) * 2300);
    const sc = 130 + rnd() * 190;
    sp.scale.set(sc, sc * (0.36 + rnd() * 0.14), 1);
    group.add(sp);
  }

  // =============== DISTANT MOUNTAINS ===============
  const mtnMat = new THREE.MeshStandardMaterial({ color: 0x7e918c, roughness: 1, flatShading: true });
  const mtnMat2 = new THREE.MeshStandardMaterial({ color: 0x8b9c96, roughness: 1, flatShading: true });
  const mountains = [];
  for (let i = 0; i < 22; i++) {
    const ang = (i / 22) * Math.PI * 2 + rnd() * 0.2;
    const dist = 1280 + rnd() * 300;
    const r = 200 + rnd() * 190;
    const h = 45 + rnd() * 60;
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6 + Math.floor(rnd() * 3)), i % 2 ? mtnMat : mtnMat2);
    m.position.set(Math.cos(ang) * dist, h / 2 - 6, -900 + Math.sin(ang) * dist);
    m.rotation.y = rnd() * 6.28;
    group.add(m);
    mountains.push(m);
  }
  mergeWorldGroups(mountains, group);

  return group;
}

// ---------- arches & line planes ----------
function makeArch(text, postColor, checker) {
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: postColor, roughness: 0.6, metalness: 0.2 });
  const postGeo = new THREE.BoxGeometry(0.42, 6.6, 0.42);
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(sx * (ROAD_HALF + 1.1), 3.3, 0);
    post.castShadow = true;
    g.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry((ROAD_HALF + 1.1) * 2 + 0.4, 1.9, 0.3), postMat);
  beam.position.y = 6.0;
  beam.castShadow = true;
  g.add(beam);

  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const x = c.getContext('2d');
  if (checker) {
    for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) {
      x.fillStyle = (i + j) % 2 ? '#f2f0e8' : '#181818';
      x.fillRect(i * 32, j * 32, 32, 32);
    }
    x.fillStyle = 'rgba(20,20,20,0.82)';
    x.fillRect(232, 24, 560, 80);
  } else {
    x.fillStyle = '#f2e8cc'; x.fillRect(0, 0, 1024, 128);
    x.strokeStyle = '#6e4f2c'; x.lineWidth = 10; x.strokeRect(6, 6, 1012, 116);
  }
  x.fillStyle = checker ? '#f4ecd6' : '#2c3a24';
  x.font = 'bold 72px Georgia';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 512, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const signMat = new THREE.MeshBasicMaterial({ map: tex, transparent: checker, side: THREE.DoubleSide });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry((ROAD_HALF + 1.1) * 2 - 0.2, 1.65), signMat);
  sign.position.set(0, 6.0, 0.17);
  g.add(sign);
  const sign2 = sign.clone();
  sign2.position.z = -0.17;
  sign2.rotation.y = Math.PI;
  g.add(sign2);
  return g;
}

function placeArch(arch, s, track) {
  const p = track.sampleAtS(s);
  arch.position.set(p.x, p.y, p.z);
  // rotate so local X spans the road (along left vector)
  arch.rotation.y = Math.atan2(p.lx, p.lz) - Math.PI / 2;
  // orient properly: local +X -> left vector
  const ang = Math.atan2(p.tx, p.tz);
  arch.rotation.y = ang;
}

function makeLinePlane(halfW, depth, color, checker) {
  let mat;
  if (checker) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const x = c.getContext('2d');
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) {
      x.fillStyle = (i + j) % 2 ? '#f4f4f0' : '#161616';
      x.fillRect(i * 16, j * 16, 16, 16);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    mat = new THREE.MeshBasicMaterial({ map: tex });
  } else {
    mat = new THREE.MeshBasicMaterial({ color });
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2, depth), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  return mesh;
}

function placeRoadPlane(mesh, s, track) {
  const p = track.sampleAtS(s);
  mesh.position.set(p.x, p.y + 0.055, p.z);
  mesh.rotation.z = -Math.atan2(p.lx, p.lz) + Math.PI / 2;
  // Build orientation: plane local X across road, local Y along road (before X rotation)
  mesh.rotation.set(-Math.PI / 2, 0, 0);
  const m = new THREE.Object3D();
  m.position.set(p.x, p.y + 0.055, p.z);
  m.lookAt(p.x + p.tx, p.y, p.z + p.tz);
  m.rotateX(Math.PI / 2);
  mesh.position.copy(m.position);
  mesh.quaternion.copy(m.quaternion);
}

function makeCloudTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 256, 128);
  for (let i = 0; i < 14; i++) {
    const cx = 40 + Math.random() * 176;
    const cy = 50 + Math.random() * 40;
    const r = 22 + Math.random() * 36;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
