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

  const place = (s, side, off) => {
    const p = track.sampleAtS(s);
    const x = p.x + p.lx * side * off;
    const z = p.z + p.lz * side * off;
    return { x, z, y: track.groundY(x, z), p };
  };
  const sAt = (t) => t * track.total;

  // building spots (for tree / hedge clearance)
  const villageHouses = [
    [0.358, 1], [0.371, -1], [0.385, 1], [0.399, -1], [0.413, 1],
    [0.427, -1], [0.441, 1], [0.455, -1], [0.470, 1], [0.485, -1],
  ];
  const barnSpots = [[0.247, 1, 24], [0.306, -1, 27], [0.522, 1, 25], [0.574, -1, 28]];
  const farmHouses = [[0.270, -1, 17], [0.541, 1, 17], [0.612, -1, 19]];
  const churchSpot = [0.431, -1, 25];
  const buildingClear = [];
  for (const [t, side] of villageHouses) buildingClear.push({ ...place(sAt(t), side, 14.2), r: 6.5 });
  for (const [t, side, off] of barnSpots) buildingClear.push({ ...place(sAt(t), side, off), r: 8 });
  for (const [t, side, off] of farmHouses) buildingClear.push({ ...place(sAt(t), side, off), r: 6 });
  buildingClear.push({ ...place(sAt(churchSpot[0]), churchSpot[1], churchSpot[2]), r: 9 });
  const nearBuilding = (x, z, dist = 6) => {
    for (const b of buildingClear) {
      const dx = x - b.x, dz = z - b.z;
      if (dx * dx + dz * dz < (b.r + dist) * (b.r + dist) * 0.35) return true;
    }
    return false;
  };

  // ================================================================
  // TREES
  // ================================================================
  const coniferFoliage = mergeGeometries([
    new THREE.ConeGeometry(2.05, 2.5, 9).translate(0, 2.2, 0),
    new THREE.ConeGeometry(1.75, 2.3, 9).translate(0, 3.4, 0),
    new THREE.ConeGeometry(1.45, 2.1, 9).translate(0, 4.6, 0),
    new THREE.ConeGeometry(1.1, 1.9, 9).translate(0, 5.75, 0),
    new THREE.ConeGeometry(0.74, 1.6, 9).translate(0, 6.8, 0),
  ]);
  const coniferTrunk = new THREE.CylinderGeometry(0.22, 0.36, 2.8, 8).translate(0, 1.4, 0);

  const decBlobs = [
    [0, 4.7, 0, 1.7, 1.5, 1.7],
    [1.2, 4.0, 0.35, 1.25, 1.05, 1.2],
    [-1.15, 4.25, -0.2, 1.3, 1.1, 1.25],
    [0.3, 5.65, -0.45, 1.15, 1.0, 1.15],
    [-0.35, 3.55, 0.95, 1.1, 0.95, 1.1],
    [0.65, 4.35, -1.05, 1.05, 0.95, 1.05],
  ].map(([x, y, z, sx, sy, sz]) =>
    new THREE.IcosahedronGeometry(1, 0).scale(sx, sy, sz).translate(x, y, z)
  );
  const decFoliage = mergeGeometries(decBlobs);
  const decTrunk = mergeGeometries([
    new THREE.CylinderGeometry(0.24, 0.38, 3.3, 8).translate(0, 1.65, 0),
    new THREE.CylinderGeometry(0.1, 0.17, 1.7, 6).rotateZ(0.62).translate(0.62, 3.1, 0.05),
    new THREE.CylinderGeometry(0.1, 0.17, 1.6, 6).rotateZ(-0.58).translate(-0.58, 3.2, -0.05),
  ]);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3f28, roughness: 1 });
  const leafMatSmooth = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  const leafMatFlat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true });

  const conifers = [];
  const decids = [];
  const pushConifer = (t, side, offMin, offMax, scaleMin, scaleMax, palette) => {
    const p = place(rnd() * track.total * 0 + t * track.total, side, offMin + rnd() * rnd() * (offMax - offMin));
    const x = p.x + (rnd() - 0.5) * 5, z = p.z + (rnd() - 0.5) * 5;
    if (nearBuilding(x, z, 3)) return;
    const c = palette[Math.floor(rnd() * palette.length)];
    conifers.push({
      x, z, y: track.groundY(x, z) - 0.08, sc: scaleMin + rnd() * (scaleMax - scaleMin),
      ry: rnd() * 6.28, col: [c[0] * (0.85 + rnd() * 0.3), c[1] * (0.85 + rnd() * 0.3), c[2] * (0.85 + rnd() * 0.3)],
    });
  };
  const pushDecid = (t, side, offMin, offMax, scaleMin, scaleMax, palette) => {
    const p = place(t * track.total, side, offMin + rnd() * rnd() * (offMax - offMin));
    const x = p.x + (rnd() - 0.5) * 5, z = p.z + (rnd() - 0.5) * 5;
    if (nearBuilding(x, z, 4)) return;
    const c = palette[Math.floor(rnd() * palette.length)];
    decids.push({
      x, z, y: track.groundY(x, z) - 0.08, sc: scaleMin + rnd() * (scaleMax - scaleMin),
      ry: rnd() * 6.28, col: [c[0] * (0.85 + rnd() * 0.3), c[1] * (0.85 + rnd() * 0.3), c[2] * (0.85 + rnd() * 0.3)],
    });
  };

  const pinePalette = [
    [0.10, 0.24, 0.12], [0.13, 0.28, 0.13], [0.16, 0.31, 0.14], [0.09, 0.21, 0.12], [0.18, 0.32, 0.15],
  ];
  const autumnPalette = [
    [0.72, 0.42, 0.14], [0.80, 0.55, 0.16], [0.62, 0.30, 0.11], [0.72, 0.32, 0.12],
    [0.48, 0.48, 0.17], [0.36, 0.43, 0.16], [0.58, 0.52, 0.18],
  ];
  const greenPalette = [
    [0.22, 0.38, 0.16], [0.28, 0.44, 0.18], [0.34, 0.48, 0.19], [0.25, 0.40, 0.17], [0.42, 0.46, 0.19],
  ];

  // forest start (autumn mixed)
  for (let i = 0; i < 340; i++) pushConifer(0.004 + rnd() * 0.225, rnd() < 0.5 ? -1 : 1, 8.8, 46, 0.7, 1.5, pinePalette);
  for (let i = 0; i < 200; i++) pushDecid(0.004 + rnd() * 0.235, rnd() < 0.5 ? -1 : 1, 8.6, 44, 0.7, 1.35, autumnPalette);

  // farmland / village trees
  for (let i = 0; i < 200; i++) pushDecid(0.215 + rnd() * 0.50, rnd() < 0.5 ? -1 : 1, 11, 46, 0.7, 1.3, rnd() < 0.6 ? greenPalette : autumnPalette);
  for (let i = 0; i < 46; i++) pushConifer(0.215 + rnd() * 0.50, rnd() < 0.5 ? -1 : 1, 14, 46, 0.65, 1.2, pinePalette);

  // late / canyon section
  for (let i = 0; i < 150; i++) pushConifer(0.68 + rnd() * 0.31, rnd() < 0.5 ? -1 : 1, 11, 44, 0.6, 1.3, pinePalette);
  for (let i = 0; i < 70; i++) pushDecid(0.68 + rnd() * 0.31, rnd() < 0.5 ? -1 : 1, 12, 42, 0.65, 1.15, greenPalette);

  const coniferMesh = instanced(coniferFoliage, leafMatSmooth, conifers.length);
  const coniferTrunkMesh = instanced(coniferTrunk, trunkMat, conifers.length);
  conifers.forEach((c, i) => {
    const m = setMatrix(dummy, c.x, c.y, c.z, c.ry, c.sc, c.sc * (0.9 + rnd() * 0.25), c.sc);
    coniferMesh.setMatrixAt(i, m);
    coniferTrunkMesh.setMatrixAt(i, m);
    coniferMesh.setColorAt(i, new THREE.Color(c.col[0], c.col[1], c.col[2]));
  });
  coniferMesh.instanceMatrix.needsUpdate = true;
  coniferTrunkMesh.instanceMatrix.needsUpdate = true;
  if (coniferMesh.instanceColor) coniferMesh.instanceColor.needsUpdate = true;
  group.add(coniferMesh, coniferTrunkMesh);

  const decidMesh = instanced(decFoliage, leafMatFlat, decids.length);
  const decidTrunkMesh = instanced(decTrunk, trunkMat, decids.length);
  decids.forEach((c, i) => {
    const m = setMatrix(dummy, c.x, c.y, c.z, c.ry, c.sc, c.sc * (0.9 + rnd() * 0.25), c.sc);
    decidMesh.setMatrixAt(i, m);
    decidTrunkMesh.setMatrixAt(i, m);
    decidMesh.setColorAt(i, new THREE.Color(c.col[0], c.col[1], c.col[2]));
  });
  decidMesh.instanceMatrix.needsUpdate = true;
  decidTrunkMesh.instanceMatrix.needsUpdate = true;
  if (decidMesh.instanceColor) decidMesh.instanceColor.needsUpdate = true;
  group.add(decidMesh, decidTrunkMesh);

  // ================================================================
  // HEDGEROWS (continuous bocage ribbons)
  // ================================================================
  buildHedgerows(track, group, villageHouses, churchSpot, farmHouses, barnSpots, sAt);

  // ================================================================
  // HAY BALES
  // ================================================================
  const hayGeo = new THREE.CylinderGeometry(0.8, 0.8, 1.35, 14).rotateZ(Math.PI / 2);
  const hayMat = new THREE.MeshStandardMaterial({ color: 0xd7c066, roughness: 0.95 });
  const hays = [];
  for (let i = 0; i < 66; i++) {
    const t = 0.22 + rnd() * 0.36;
    const side = rnd() < 0.5 ? -1 : 1;
    const p = place(sAt(t), side, 14 + rnd() * 22);
    hays.push({ x: p.x, z: p.z, y: p.y + 0.75, ry: rnd() * 6.28 });
  }
  const hayMesh = instanced(hayGeo, hayMat, hays.length);
  hays.forEach((h, i) => hayMesh.setMatrixAt(i, setMatrix(dummy, h.x, h.y, h.z, h.ry, 1, 1, 1)));
  hayMesh.instanceMatrix.needsUpdate = true;
  group.add(hayMesh);

  // ================================================================
  // FENCES
  // ================================================================
  const postGeo = new THREE.BoxGeometry(0.14, 1.1, 0.14);
  const railGeo = new THREE.BoxGeometry(0.075, 0.09, 2.75);
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9a7b52, roughness: 1 });
  const posts = [], rails = [];
  const fenceRanges = [[0.025, 0.155], [0.325, 0.495], [0.60, 0.69]];
  for (const [t0, t1] of fenceRanges) {
    for (let s = sAt(t0); s < sAt(t1); s += 2.75) {
      for (const side of [-1, 1]) {
        if (nearBuilding(...(() => { const pp = track.sampleAtS(s); return [pp.x + pp.lx * side * 8.95, pp.z + pp.lz * side * 8.95]; })(), 1.5)) continue;
        const p = track.sampleAtS(s);
        const x = p.x + p.lx * side * 8.95, z = p.z + p.lz * side * 8.95;
        const y = track.groundY(x, z);
        const ry = Math.atan2(p.tx, p.tz);
        posts.push({ x, z, y: y + 0.55, ry });
        for (const h of [0.34, 0.64, 0.94]) {
          rails.push({ x: x + p.tx * 1.375, z: z + p.tz * 1.375, y: y + h, ry });
        }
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

  // ================================================================
  // ROCKS / CANYON
  // ================================================================
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
  const rocks = [];
  for (let i = 0; i < 220; i++) {
    const t = 0.70 + rnd() * 0.29;
    const side = rnd() < 0.5 ? -1 : 1;
    const p = place(sAt(t), side, 10 + rnd() * rnd() * 30);
    const sc = 0.55 + rnd() * 2.3;
    rocks.push({
      x: p.x, z: p.z, y: p.y + sc * 0.3, ry: rnd() * 6.28,
      sx: sc * (0.8 + rnd() * 0.7), sy: sc * (0.5 + rnd() * 0.7), sz: sc * (0.8 + rnd() * 0.7),
      col: 0.42 + rnd() * 0.17,
    });
  }
  for (let s = sAt(0.715); s < sAt(0.985); s += 6.5) {
    for (const side of [-1, 1]) {
      if (rnd() < 0.22) continue;
      const p = track.sampleAtS(s);
      const off = 20 + rnd() * 15;
      const x = p.x + p.lx * side * off, z = p.z + p.lz * side * off;
      const y = track.groundY(x, z);
      const h = 4.5 + rnd() * 7;
      rocks.push({
        x, z, y: y + h * 0.28, ry: rnd() * 6.28,
        sx: 4.5 + rnd() * 4.5, sy: h, sz: 5 + rnd() * 4.5,
        col: 0.4 + rnd() * 0.15,
      });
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

  // ================================================================
  // BUILDINGS
  // ================================================================
  const buildingGroups = [];
  const mats = makeBuildingMaterials();
  const placeBuilding = (build, t, side, off, rotJitter = 0) => {
    const p = place(sAt(t), side, off);
    build.position.set(p.x, p.y, p.z);
    const dirX = -side * p.p.lx, dirZ = -side * p.p.lz;
    build.rotation.y = Math.atan2(dirX, dirZ) + rotJitter;
    group.add(build);
    buildingGroups.push(build);
  };

  villageHouses.forEach(([t, side], i) => {
    const off = 13.4 + (i % 3) * 1.3;
    placeBuilding(makeHouse(i, mats), t, side, off, (rnd() - 0.5) * 0.14);
  });
  placeBuilding(makeChurch(mats), churchSpot[0], churchSpot[1], churchSpot[2], 0);
  farmHouses.forEach(([t, side, off], i) => {
    placeBuilding(makeHouse(i + 1, mats), t, side, off, (rnd() - 0.5) * 0.3);
  });
  barnSpots.forEach(([t, side, off]) => {
    placeBuilding(makeBarn(mats), t, side, off, (rnd() - 0.5) * 0.2);
    placeBuilding(makeSilo(mats), t + 0.012, side, off + 7.5, 0);
  });
  mergeWorldGroups(buildingGroups, group);

  // ================================================================
  // PROPS: reflector posts, utility poles + wires, wildflowers
  // ================================================================
  // reflector posts
  const postWhite = new THREE.BoxGeometry(0.11, 0.85, 0.11);
  const capRed = new THREE.BoxGeometry(0.13, 0.13, 0.13);
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe8e6de, roughness: 0.7 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc23a2a, roughness: 0.6 });
  const rPosts = [];
  for (let s = 18; s < track.total - 18; s += 32) {
    for (const side of [-1, 1]) {
      if (nearBuilding(...(() => { const pp = track.sampleAtS(s); return [pp.x + pp.lx * side * 8.5, pp.z + pp.lz * side * 8.5]; })(), 1)) continue;
      const p = track.sampleAtS(s);
      const x = p.x + p.lx * side * 8.5, z = p.z + p.lz * side * 8.5;
      rPosts.push({ x, z, y: track.groundY(x, z), ry: Math.atan2(p.tx, p.tz) });
    }
  }
  const rpMesh = instanced(postWhite, whiteMat, rPosts.length);
  const rcMesh = instanced(capRed, redMat, rPosts.length);
  rPosts.forEach((p, i) => {
    rpMesh.setMatrixAt(i, setMatrix(dummy, p.x, p.y + 0.42, p.z, p.ry, 1, 1, 1));
    rcMesh.setMatrixAt(i, setMatrix(dummy, p.x, p.y + 0.72, p.z, p.ry, 1, 1, 1));
  });
  rpMesh.instanceMatrix.needsUpdate = true;
  rcMesh.instanceMatrix.needsUpdate = true;
  rcMesh.castShadow = false;
  group.add(rpMesh, rcMesh);

  // utility poles + wires along farmland
  const poleGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.11, 0.17, 7.6, 8).translate(0, 3.8, 0),
    new THREE.BoxGeometry(2.1, 0.11, 0.1).translate(0, 7.0, 0),
    new THREE.BoxGeometry(1.6, 0.1, 0.09).translate(0, 6.5, 0),
    new THREE.CylinderGeometry(0.045, 0.045, 0.16, 6).translate(-0.85, 7.13, 0),
    new THREE.CylinderGeometry(0.045, 0.045, 0.16, 6).translate(0, 7.13, 0),
    new THREE.CylinderGeometry(0.045, 0.045, 0.16, 6).translate(0.85, 7.13, 0),
  ]);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x5c452e, roughness: 1 });
  const poleDefs = [];
  const wireRanges = [[0.225, 0.345, -1], [0.515, 0.69, 1]];
  for (const [t0, t1, side] of wireRanges) {
    for (let s = sAt(t0); s < sAt(t1); s += 42) {
      const p = track.sampleAtS(s);
      const off = 13.5;
      const x = p.x + p.lx * side * off, z = p.z + p.lz * side * off;
      const y = track.groundY(x, z);
      poleDefs.push({
        x, z, y, ry: Math.atan2(p.tx, p.tz) + Math.PI / 2,
        phase: (s * 0.01) % 1,
      });
    }
  }
  const poleMesh = instanced(poleGeo, poleMat, poleDefs.length);
  poleDefs.forEach((p, i) => poleMesh.setMatrixAt(i, setMatrix(dummy, p.x, p.y, p.z, p.ry, 1, 1, 1)));
  poleMesh.instanceMatrix.needsUpdate = true;
  group.add(poleMesh);
  // wires connecting poles in each range
  const wirePts = [];
  const wireRun = (poles) => {
    for (let i = 0; i < poles.length - 1; i++) {
      const a = poles[i], b = poles[i + 1];
      for (const wx of [-2.2, 0, 2.2]) {
        // offset wire endpoints perpendicular to pole axis (approx along road)
        const rowX = Math.cos(a.ry), rowZ = -Math.sin(a.ry);
        const ax = a.x + rowX * wx, az = a.z + rowZ * wx, ay = a.y + 7.15;
        const bx = b.x + rowX * wx, bz = b.z + rowZ * wx, by = b.y + 7.15;
        const midX = (ax + bx) / 2, midZ = (az + bz) / 2, midY = (ay + by) / 2 - 0.55;
        for (let k = 0; k < 6; k++) {
          const t0 = k / 6, t1 = (k + 1) / 6;
          const q = (t) => {
            const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
            const y = ay + (by - ay) * t - Math.sin(Math.PI * t) * 1.1;
            return [x, y, z];
          };
          const q0 = q(t0), q1 = q(t1);
          wirePts.push(q0[0], q0[1], q0[2], q1[0], q1[1], q1[2]);
        }
      }
    }
  };
  let run = [];
  let lastRange = wireRanges[0];
  let idx = 0;
  for (const [t0, t1, side] of wireRanges) {
    run = [];
    for (let s = sAt(t0); s < sAt(t1); s += 42) {
      const p = track.sampleAtS(s);
      const off = 13.5;
      const x = p.x + p.lx * side * off, z = p.z + p.lz * side * off;
      run.push({ x, z, y: track.groundY(x, z), ry: Math.atan2(p.tx, p.tz) + Math.PI / 2 });
    }
    wireRun(run);
    idx++;
  }
  if (wirePts.length) {
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
    const wire = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.55 }));
    wire.frustumCulled = false;
    group.add(wire);
  }

  // wildflowers
  const flowerGeo = new THREE.IcosahedronGeometry(1, 0);
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const flowers = [];
  for (let i = 0; i < 260; i++) {
    const t = 0.12 + rnd() * 0.75;
    const side = rnd() < 0.5 ? -1 : 1;
    const off = 9.0 + rnd() * 5.5;
    const p = place(sAt(t), side, off);
    if (nearBuilding(p.x, p.z, 2)) continue;
    flowers.push({ x: p.x, z: p.z, y: p.y + 0.22 + rnd() * 0.18, sc: 0.1 + rnd() * 0.09, ry: rnd() * 6.28, c: Math.floor(rnd() * 4) });
  }
  const flowerMesh = instanced(flowerGeo, flowerMat, flowers.length);
  const flowerCols = [0xf2d65a, 0xf3f0e6, 0xd86a9a, 0xe6a13a];
  flowers.forEach((f, i) => {
    flowerMesh.setMatrixAt(i, setMatrix(dummy, f.x, f.y, f.z, f.ry, f.sc, f.sc * 0.7, f.sc));
    flowerMesh.setColorAt(i, new THREE.Color(flowerCols[f.c]));
  });
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  flowerMesh.castShadow = false;
  group.add(flowerMesh);

  // ================================================================
  // START / FINISH
  // ================================================================
  const startGroup = makeArch('NORMANDIE', 0x2c5233, false);
  const finishGroup = makeArch('ARRIVÉE', 0x74332a, true);
  placeArch(startGroup, track.startS, track);
  placeArch(finishGroup, track.finishS, track);
  group.add(startGroup, finishGroup);

  const startLine = makeLinePlane(ROAD_HALF - 0.35, 1.1, 0xe8e4d8, false);
  placeRoadPlane(startLine, track.startS, track);
  group.add(startLine);
  const finishLine = makeLinePlane(ROAD_HALF - 0.35, 2.6, 0xffffff, true);
  placeRoadPlane(finishLine, track.finishS, track);
  group.add(finishLine);

  // ================================================================
  // CLOUDS + FAR MOUNTAINS
  // ================================================================
  const cloudMat = new THREE.SpriteMaterial({ map: makeCloudTexture(), transparent: true, opacity: 0.72, depthWrite: false, fog: false });
  for (let i = 0; i < 18; i++) {
    const sp = new THREE.Sprite(cloudMat);
    sp.position.set((rnd() - 0.5) * 2400, 200 + rnd() * 170, -900 + (rnd() - 0.5) * 2800);
    const sc = 110 + rnd() * 170;
    sp.scale.set(sc, sc * (0.32 + rnd() * 0.12), 1);
    group.add(sp);
  }

  const mtnMat = new THREE.MeshStandardMaterial({ color: 0x7e918c, roughness: 1, flatShading: true });
  const mtnMat2 = new THREE.MeshStandardMaterial({ color: 0x8b9c96, roughness: 1, flatShading: true });
  const mountains = [];
  for (let i = 0; i < 22; i++) {
    const ang = (i / 22) * Math.PI * 2 + rnd() * 0.2;
    const dist = 1320 + rnd() * 300;
    const r = 210 + rnd() * 190;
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

// ====================================================================
// HEDGEROWS
// ====================================================================
function buildHedgerows(track, group, villageHouses, churchSpot, farmHouses, barnSpots, sAt) {
  const gaps = [];
  const addGap = (t, side, half) => gaps.push({ s: sAt(t), side, half });
  villageHouses.forEach(([t, side]) => addGap(t, side, 9.5));
  addGap(churchSpot[0], churchSpot[1], 11);
  farmHouses.forEach(([t, side, off]) => { if (off < 21) addGap(t, side, 8); });
  barnSpots.forEach(([t, side, off]) => { if (off < 26) addGap(t, side, 9); });

  const isGap = (s, side) => {
    for (const g of gaps) {
      if (g.side === side && Math.abs(s - g.s) < g.half) return true;
    }
    // occasional natural openings
    return Math.sin(s * 0.021 + side * 2.3) > 0.95;
  };

  const positions = [];
  const colors = [];
  const indices = [];
  const profileT = [-1.0, -0.74, -0.4, 0, 0.4, 0.74, 1.0];
  const profileH = [0.08, 0.78, 0.94, 1.0, 0.94, 0.78, 0.08];
  const P = profileT.length;

  for (const side of [-1, 1]) {
    let rings = [];
    const flush = () => {
      if (rings.length < 2) { rings = []; return; }
      const base = positions.length / 3;
      for (const ring of rings) {
        for (let k = 0; k < P; k++) {
          positions.push(ring.pts[k].x, ring.pts[k].y, ring.pts[k].z);
          colors.push(ring.cols[k][0], ring.cols[k][1], ring.cols[k][2]);
        }
      }
      for (let i = 0; i < rings.length - 1; i++) {
        for (let k = 0; k < P - 1; k++) {
          const a = base + i * P + k;
          const b = a + 1;
          const c = a + P;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
      // end caps
      const capEnd = (ring, isFirst) => {
        const cx = ring.pts.reduce((s, p) => s + p.x, 0) / P;
        const cy = ring.pts.reduce((s, p) => s + p.y, 0) / P;
        const cz = ring.pts.reduce((s, p) => s + p.z, 0) / P;
        const ci = positions.length / 3;
        positions.push(cx, cy, cz);
        colors.push(ring.cols[2][0] * 0.85, ring.cols[2][1] * 0.85, ring.cols[2][2] * 0.85);
        const baseIdx = base + (isFirst ? 0 : (rings.length - 1) * P);
        const me = colors.length;
        for (let k = 0; k < P - 1; k++) {
          if (isFirst) indices.push(ci, baseIdx + k, baseIdx + k + 1);
          else indices.push(ci, baseIdx + k + 1, baseIdx + k);
        }
      };
      capEnd(rings[0], true);
      capEnd(rings[rings.length - 1], false);
      rings = [];
    };

    for (let s = sAt(0.212); s < sAt(0.706); s += 1.15) {
      if (isGap(s, side)) { flush(); continue; }
      const p = track.sampleAtS(s);
      const w = 0.95 + 0.2 * Math.sin(s * 0.045 + side * 1.7);
      const h = 1.6 + 0.3 * Math.sin(s * 0.028 + side * 2.3) + 0.12 * Math.sin(s * 0.11 + side);
      const wob = 0.22 * Math.sin(s * 0.05 + side * 0.7);
      const bx = p.x + p.lx * side * (9.65 + wob), bz = p.z + p.lz * side * (9.65 + wob);
      const gy = track.groundY(bx, bz) - 0.06;
      const pts = [], cols = [];
      for (let k = 0; k < P; k++) {
        const t = profileT[k] * w + 0.06 * Math.sin(s * 0.9 + k * 2.1);
        const x = bx + p.lx * t, z = bz + p.lz * t;
        const bump = 1 + 0.07 * Math.sin(s * 0.55 + k * 1.7 + side) + 0.05 * Math.sin(s * 1.3 + k);
        const y = gy + profileH[k] * h * bump;
        pts.push({ x, y, z });
        const n1 = Math.sin(s * 0.21 + side * 3.1 + k * 0.9) * 0.5 + 0.5;
        const n2 = Math.sin(s * 0.061 + k * 1.9 + side) * 0.5 + 0.5;
        const n3 = Math.sin(s * 0.47 + k * 2.7) * 0.5 + 0.5;
        const topness = profileH[k];
        cols.push([
          0.055 + 0.07 * n1 + 0.05 * topness + 0.03 * n3,
          0.17 + 0.11 * n1 + 0.08 * topness + 0.05 * n2,
          0.05 + 0.045 * n2 + 0.02 * n3,
        ]);
      }
      rings.push({ pts, cols });
    }
    flush();
  }

  if (!positions.length) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, flatShading: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  group.add(mesh);
}

// ====================================================================
// BUILDINGS
// ====================================================================
function makeBuildingMaterials() {
  const palettes = [
    { lower: 0xe2d7c0, upper: 0xebe3d0, roof: 0x4b4e52, shutter: 0x3f5a4a, flower: 0xd8503f },
    { lower: 0xd9c197, upper: 0xe4d3b0, roof: 0x8f543c, shutter: 0x405a6a, flower: 0xe0b23c },
    { lower: 0xd6cdbb, upper: 0xe0d8c8, roof: 0x6b4a38, shutter: 0x6a3f35, flower: 0xd86a9a },
    { lower: 0xc4b7a0, upper: 0xd4c9b3, roof: 0x45413c, shutter: 0x4a5a3f, flower: 0xe6a13a },
  ];
  const mk = (c, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.92, ...extra });
  return {
    palettes: palettes.map(p => ({
      lower: mk(p.lower),
      upper: mk(p.upper),
      roof: mk(p.roof, { roughness: 0.85, flatShading: true }),
      shutter: mk(p.shutter, { roughness: 0.85 }),
      flower: mk(p.flower, { roughness: 0.8 }),
    })),
    timber: mk(0x4a3828),
    window: mk(0x2b3d47, { roughness: 0.25, metalness: 0.45, envMapIntensity: 1.3 }),
    door: mk(0x3a2a1c),
    stone: mk(0xb5ab99),
    silo: mk(0xb3ada0, { roughness: 0.75, metalness: 0.12 }),
    barn: mk(0x86482f),
    barnDark: mk(0x5e3a28),
    barnRoof: mk(0x5a4033, { roughness: 0.9, flatShading: true }),
    churchWall: mk(0xcfc6b4),
    churchRoof: mk(0x4a4744, { roughness: 0.9, flatShading: true }),
    white: mk(0xf0ead8, { roughness: 0.6 }),
  };
}

function addBox(group, w, h, d, mat, x, y, z, ry = 0, rz = 0, rx = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  group.add(m);
  return m;
}

function roofPrism(w, h, d) {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(0, h);
  shape.lineTo(w / 2, 0);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  return g;
}

function addWindow(group, mats, pal, x, y, z, w, h, shutters = true, flowerBox = false, ry = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.08), mats.timber);
  frame.position.z = 0.02;
  g.add(frame);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), mats.window);
  glass.position.z = 0.06;
  g.add(glass);
  // mullions
  addBox(g, 0.045, h, 0.085, mats.white, 0, 0, 0.07);
  addBox(g, w, 0.045, 0.085, mats.white, 0, 0.05, 0.07);
  if (shutters) {
    for (const sx of [-1, 1]) {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, h, 0.05), pal.shutter);
      sh.position.set(sx * (w / 2 + w * 0.23), 0, 0.03);
      g.add(sh);
      // slats
      for (let k = -2; k <= 2; k++) {
        addBox(g, w * 0.36, 0.035, 0.06, pal.shutter, sx * (w / 2 + w * 0.23), k * h * 0.16, 0.055);
      }
    }
  }
  if (flowerBox) {
    addBox(g, w * 1.05, 0.16, 0.22, mats.timber, 0, -h / 2 - 0.14, 0.14);
    for (let k = -2; k <= 2; k++) {
      const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.085 + (k % 2) * 0.02, 0), pal.flower);
      f.position.set(k * w * 0.2, -h / 2 - 0.02, 0.18);
      g.add(f);
    }
  }
  group.add(g);
}

function makeHouse(idx, mats) {
  const pal = mats.palettes[idx % mats.palettes.length];
  const g = new THREE.Group();
  const w = 6.3, d = 4.9;
  const groundH = 2.65, upperH = 2.25;
  // stone plinth
  addBox(g, w + 0.16, 0.4, d + 0.16, mats.stone, 0, 0.2, 0);
  // ground floor
  addBox(g, w, groundH, d, pal.lower, 0, 0.4 + groundH / 2, 0);
  // upper floor (slight jetty)
  const upperBase = 0.4 + groundH;
  addBox(g, w + 0.18, upperH, d + 0.14, pal.upper, 0, upperBase + upperH / 2, 0);
  // timber frame: sill, posts, braces
  addBox(g, w + 0.22, 0.16, 0.14, mats.timber, 0, upperBase + 0.08, d / 2 + 0.09);
  addBox(g, w + 0.22, 0.16, 0.14, mats.timber, 0, upperBase + upperH - 0.08, d / 2 + 0.09);
  for (const px of [-w * 0.42, -w * 0.14, w * 0.14, w * 0.42]) {
    addBox(g, 0.15, upperH, 0.13, mats.timber, px, upperBase + upperH / 2, d / 2 + 0.085);
  }
  for (const sx of [-1, 1]) {
    for (const zz of [-d * 0.3, d * 0.3]) {
      addBox(g, 0.14, upperH, 0.15, mats.timber, sx * (w / 2 + 0.1), upperBase + upperH / 2, zz);
    }
    // side horizontal beams
    addBox(g, 0.12, 0.15, d + 0.12, mats.timber, sx * (w / 2 + 0.1), upperBase + upperH - 0.08, 0);
  }
  // diagonal braces on front corners
  for (const sx of [-1, 1]) {
    addBox(g, 0.13, 1.7, 0.12, mats.timber, sx * w * 0.28, upperBase + upperH * 0.48, d / 2 + 0.09, 0, sx * 0.55);
  }
  // roof (gable facing road)
  const roofBase = upperBase + upperH;
  const roof = new THREE.Mesh(roofPrism(w + 0.85, 2.55, d + 0.75), pal.roof);
  roof.position.set(0, roofBase, 0);
  g.add(roof);
  // gable timber
  addBox(g, 0.16, 2.15, 0.13, mats.timber, 0, roofBase + 1.05, d / 2 + 0.39);
  addBox(g, 1.9, 0.14, 0.12, mats.timber, -1.05, roofBase + 0.72, d / 2 + 0.39);
  addBox(g, 1.9, 0.14, 0.12, mats.timber, 1.05, roofBase + 0.72, d / 2 + 0.39);
  addBox(g, 0.9, 1.05, 0.09, mats.window, 0, roofBase + 0.72, d / 2 + 0.31);
  // doorway
  addBox(g, 1.12, 2.1, 0.1, mats.timber, -w * 0.22, 0.4 + 1.05, d / 2 + 0.03);
  addBox(g, 0.96, 1.95, 0.12, mats.door, -w * 0.22, 0.4 + 0.98, d / 2 + 0.06);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), mats.timber);
  knob.position.set(-w * 0.22 + 0.32, 1.45, d / 2 + 0.14);
  g.add(knob);
  addBox(g, 1.6, 0.14, 0.75, mats.stone, -w * 0.22, 0.36, d / 2 + 0.36);
  // ground floor front window
  addWindow(g, mats, pal, w * 0.22, 0.4 + 1.65, d / 2 + 0.04, 1.0, 1.15, true, true);
  // upper front windows
  addWindow(g, mats, pal, -w * 0.27, upperBase + 1.12, d / 2 + 0.11, 0.82, 1.05, true, true);
  addWindow(g, mats, pal, w * 0.27, upperBase + 1.12, d / 2 + 0.11, 0.82, 1.05, true, true);
  // side windows
  for (const sx of [-1, 1]) {
    const ry = sx * Math.PI / 2;
    addWindow(g, mats, pal, sx * (w / 2 + 0.11), upperBase + 1.15, -d * 0.18, 0.8, 1.0, true, false, ry);
    addWindow(g, mats, pal, sx * (w / 2 + 0.11), upperBase + 1.15, d * 0.2, 0.8, 1.0, true, false, ry);
    addWindow(g, mats, pal, sx * (w / 2 + 0.04), 0.4 + 1.7, 0, 0.85, 1.05, true, false, ry);
  }
  // chimney
  addBox(g, 0.7, 1.8, 0.7, mats.stone, w * 0.24, roofBase + 1.55, -d * 0.15);
  addBox(g, 0.9, 0.16, 0.9, mats.stone, w * 0.24, roofBase + 2.48, -d * 0.15);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

function makeBarn(mats) {
  const g = new THREE.Group();
  const w = 10, d = 7, h = 4.6;
  addBox(g, w + 0.2, 0.5, d + 0.2, mats.stone, 0, 0.25, 0);
  addBox(g, w, h, d, mats.barn, 0, 0.5 + h / 2, 0);
  const roof = new THREE.Mesh(roofPrism(w + 1.0, 3.0, d + 0.9), mats.barnRoof);
  roof.position.set(0, 0.5 + h, 0);
  g.add(roof);
  // vertical board lines
  for (let x = -w / 2 + 0.5; x < w / 2; x += 0.62) {
    addBox(g, 0.09, h, 0.07, mats.barnDark, x, 0.5 + h / 2, d / 2 + 0.02);
  }
  // big double doors
  addBox(g, 3.4, 3.3, 0.14, mats.barnDark, 0, 0.5 + 1.65, d / 2 + 0.09);
  addBox(g, 3.15, 3.05, 0.16, mats.timber, 0, 0.5 + 1.58, d / 2 + 0.12);
  addBox(g, 0.18, 3.05, 0.18, mats.barnDark, 0, 0.5 + 1.58, d / 2 + 0.16);
  addBox(g, 3.05, 0.18, 0.18, mats.barnDark, 0, 0.5 + 1.58, d / 2 + 0.16);
  for (const sx of [-1, 1]) {
    addBox(g, 0.16, 3.5, 0.18, mats.barnDark, sx * 0.82, 0.5 + 1.62, d / 2 + 0.17, 0, sx * 0.67);
  }
  // hayloft door + hoist
  addBox(g, 1.5, 1.7, 0.14, mats.barnDark, 0, 0.5 + h + 1.1, d / 2 + 0.42);
  addBox(g, 1.25, 1.45, 0.12, mats.timber, 0, 0.5 + h + 1.1, d / 2 + 0.48);
  addBox(g, 0.16, 0.16, 1.3, mats.timber, 0, 0.5 + h + 2.0, d / 2 + 0.85);
  for (const sx of [-1, 1]) {
    addBox(g, 0.14, 0.14, 0.95, mats.timber, sx * w * 0.31, 0.5 + h + 1.15, d / 2 + 0.44, 0, sx * -0.6);
  }
  // side windows + stone corners
  for (const sx of [-1, 1]) {
    addWindow(g, mats, mats.palettes[2], sx * (w / 2 + 0.02), 0.5 + 3.0, -1.4, 0.85, 0.9, false, false, sx * Math.PI / 2);
    addWindow(g, mats, mats.palettes[2], sx * (w / 2 + 0.02), 0.5 + 3.0, 1.4, 0.85, 0.9, false, false, sx * Math.PI / 2);
    for (const zz of [-d / 2 + 0.2, d / 2 - 0.2]) {
      addBox(g, 0.55, h, 0.55, mats.stone, sx * (w / 2 - 0.2), 0.5 + h / 2, zz);
    }
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

function makeSilo(mats) {
  const g = new THREE.Group();
  const r = 1.6, h = 8.8;
  addBox(g, 4.1, 0.5, 4.1, mats.stone, 0, 0.25, 0);
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 18), mats.silo);
  cyl.position.y = 0.5 + h / 2;
  g.add(cyl);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.silo);
  dome.position.y = 0.5 + h;
  g.add(dome);
  for (const y of [2.4, 4.6, 6.8, 8.4]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.03, r + 0.03, 0.12, 18), mats.barnDark);
    band.position.y = y;
    g.add(band);
  }
  addBox(g, 0.12, 2.4, 1.1, mats.timber, 0, 1.6, r + 0.02);
  addBox(g, 0.9, 1.2, 0.12, mats.timber, 0, 7.1, r - 0.2);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

function makeChurch(mats) {
  const g = new THREE.Group();
  const wall = mats.churchWall;
  const roof = mats.churchRoof;
  // nave
  addBox(g, 7.2, 6.0, 11.5, wall, 0, 3.0, 0);
  const naveRoof = new THREE.Mesh(roofPrism(8.3, 3.1, 12.2), roof);
  naveRoof.position.set(0, 6.0, 0);
  g.add(naveRoof);
  // buttresses
  for (const sx of [-1, 1]) {
    for (const zz of [-4.3, -1.5, 1.3]) {
      addBox(g, 0.5, 4.2, 0.7, wall, sx * 3.75, 2.1, zz);
      addBox(g, 0.5, 0.45, 0.8, roof, sx * 3.75, 4.3, zz, 0, 0, 0.35);
    }
  }
  // tower at front (+Z)
  addBox(g, 3.4, 10.2, 3.4, wall, 0, 5.1, 6.3);
  addBox(g, 3.8, 0.35, 3.8, roof, 0, 10.2, 6.3);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(2.55, 5.6, 4), roof);
  spire.position.set(0, 13.2, 6.3);
  spire.rotation.y = Math.PI / 4;
  g.add(spire);
  addBox(g, 0.09, 1.05, 0.09, mats.timber, 0, 16.5, 6.3);
  addBox(g, 0.52, 0.09, 0.09, mats.timber, 0, 16.62, 6.3);
  // clock
  const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.08, 22).rotateX(Math.PI / 2), mats.white);
  clockFace.position.set(0, 8.4, 8.02);
  g.add(clockFace);
  const clockRim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 6, 22), mats.timber);
  clockRim.position.set(0, 8.4, 8.05);
  g.add(clockRim);
  addBox(g, 0.07, 0.42, 0.05, mats.timber, 0, 8.55, 8.09);
  addBox(g, 0.3, 0.07, 0.05, mats.timber, 0.12, 8.4, 8.09);
  // tower louvre openings
  for (const sx of [-1, 1]) {
    addBox(g, 0.16, 1.5, 1.0, mats.window, sx * 1.62, 9.1, 6.3);
  }
  addBox(g, 1.0, 1.5, 0.14, mats.window, 0, 9.1, 7.92);
  // arched door (box + half cylinder top)
  addBox(g, 1.8, 2.5, 0.24, mats.timber, 0, 1.25, 8.02);
  addBox(g, 1.45, 2.1, 0.26, mats.door, 0, 1.05, 8.06);
  const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.73, 0.73, 0.26, 16, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(0), mats.door);
  arch.position.set(0, 2.1, 8.06);
  arch.rotation.z = Math.PI;
  g.add(arch);
  // arched side windows
  for (const sx of [-1, 1]) {
    for (const zz of [-3.4, -0.4, 2.4]) {
      addBox(g, 0.6, 1.9, 0.14, mats.window, sx * 3.63, 3.4, zz);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.14, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), mats.window);
      top.position.set(sx * 3.63, 4.35, zz);
      g.add(top);
    }
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// ====================================================================
// ARCHES / LINE PLANES / CLOUDS
// ====================================================================
function makeArch(text, postColor, checker) {
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: postColor, roughness: 0.55, metalness: 0.25 });
  const postGeo = new THREE.BoxGeometry(0.44, 6.6, 0.44);
  const halfW = ROAD_HALF + 1.2;
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(sx * halfW, 3.3, 0);
    post.castShadow = true;
    g.add(post);
    // foot
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.7), postMat);
    foot.position.set(sx * halfW, 0.25, 0);
    g.add(foot);
    // diagonal braces
    for (const sz of [-1, 1]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.5, 0.18), postMat);
      brace.position.set(sx * (halfW - 0.55), 5.0, sz * 0.35);
      brace.rotation.z = sx * 0.6;
      g.add(brace);
    }
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 0.5, 0.35, 0.4), postMat);
  beam.position.y = 7.15;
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
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2 - 0.2, 1.65), signMat);
  sign.position.set(0, 6.05, 0.17);
  g.add(sign);
  const sign2 = sign.clone();
  sign2.position.z = -0.17;
  sign2.rotation.y = Math.PI;
  g.add(sign2);
  // side posts to hang the banner
  for (const sx of [-1, 1]) {
    addBox(g, 0.18, 1.9, 0.2, postMat, sx * (halfW - 0.15), 6.05, 0);
  }
  return g;
}

function placeArch(arch, s, track) {
  const p = track.sampleAtS(s);
  arch.position.set(p.x, p.y, p.z);
  arch.rotation.y = Math.atan2(p.tx, p.tz);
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
  mesh.receiveShadow = true;
  return mesh;
}

function placeRoadPlane(mesh, s, track) {
  const p = track.sampleAtS(s);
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
  // a loose cluster of soft white puffs, transparent everywhere else
  for (let i = 0; i < 9; i++) {
    const cx = 56 + Math.random() * 144;
    const cy = 52 + Math.random() * 26;
    const r = 16 + Math.random() * 26;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.45, 'rgba(252,253,255,0.55)');
    g.addColorStop(1, 'rgba(250,252,255,0)');
    x.fillStyle = g;
    x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
