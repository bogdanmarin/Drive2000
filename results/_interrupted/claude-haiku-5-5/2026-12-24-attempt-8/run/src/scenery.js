// World: terrain, road ribbon, trees, hedges, buildings, lake, sky. Returns collision objects too.
import * as THREE from 'three';
import { SAMPLE_POINTS, SAMPLE_TANG, SAMPLE_NORM, ROAD_HALF, SHOULDER, ROUTE_LENGTH, terrainHeight, roadHeightAt, nearest, LAKE, fbm } from './track.js';

// Seeded RNG for determinism
let seed = 1337;
export function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
const R = rnd;

const SKY_TOP = new THREE.Color(0x2f7fd6), SKY_HOR = new THREE.Color(0xbfe0f2);

export function buildWorld(scene) {
  const colliders = []; // {x,z,r,kind,obj,hp,vx,vz,tilt}
  const windObjs = []; // swaying foliage meshes
  const animated = []; // generic update callbacks

  // ----- Sky dome -----
  const skyGeo = new THREE.SphereGeometry(4000, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: SKY_TOP }, hor: { value: SKY_HOR } },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 hor; varying vec3 vP; void main(){ float h = normalize(vP).y; float t = smoothstep(-0.05, 0.6, h); vec3 c = mix(hor, top, t); gl_FragColor = vec4(c, 1.0); }`,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  scene.add(sky);

  // ----- Sun / drifting clouds -----
  const clouds = new THREE.Group();
  const cm = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, fog: false });
  for (let i = 0; i < 16; i++) {
    const c = new THREE.Group();
    const n = 3 + Math.floor(R() * 3);
    for (let k = 0; k < n; k++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(18 + R() * 14, 10, 8), cm);
      s.position.set(k * 22 - n * 10, R() * 4, R() * 10);
      s.scale.y = 0.45;
      c.add(s);
    }
    c.position.set(-1200 + R() * 2600, 260 + R() * 120, -2600 + R() * 2400);
    clouds.add(c);
    c.userData.speed = 1 + R() * 2;
  }
  scene.add(clouds);
  animated.push((t) => { clouds.children.forEach((c) => { c.position.x += c.userData.speed * 0.02; if (c.position.x > 1600) c.position.x = -1600; }); });

  // ----- Terrain: large grid mesh with per-vertex colour -----
  const TSIZE = 3200, TSEG = 180;
  const tGeo = new THREE.PlaneGeometry(TSIZE, TSIZE, TSEG, TSEG);
  tGeo.rotateX(-Math.PI / 2);
  const tp = tGeo.attributes.position;
  const tc = new Float32Array(tp.count * 3);
  const cGrassA = new THREE.Color(0x4e8a2e), cGrassB = new THREE.Color(0x6aa43a), cField = new THREE.Color(0xa7b05a), cDirt = new THREE.Color(0x7a6a46), cWater = new THREE.Color(0x2a6e8c);
  const tmpC = new THREE.Color();
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i) - 1100;
    // terrain pulls toward road height near route
    const n = nearest(x, z, 0);
    const rh = roadHeightAt(n.idx);
    let h = terrainHeight(x, z);
    const k = Math.min(1, Math.max(0, (n.dist - (ROAD_HALF + SHOULDER)) / 18));
    const s = k * k * (3 - 2 * k);
    h = rh * (1 - s) + (h * 0.6 + 0.3) * s;
    // lake basin
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
    if (dl < LAKE.r) h = Math.min(h, -2.2 - (dl / LAKE.r) * 0.6);
    tp.setY(i, h);
    // colour
    const f = fbm(x * 0.02, z * 0.02);
    tmpC.copy(cGrassA).lerp(cGrassB, f);
    const field = fbm(x * 0.007 + 9, z * 0.007 - 4);
    if (field > 0.58) tmpC.lerp(cField, 0.6);
    if (dl < LAKE.r + 10 && dl > LAKE.r - 5) tmpC.lerp(cDirt, 0.5);
    if (dl < LAKE.r - 4) tmpC.lerp(cWater, 0.9);
    tc[i * 3] = tmpC.r; tc[i * 3 + 1] = tmpC.g; tc[i * 3 + 2] = tmpC.b;
  }
  tGeo.setAttribute('color', new THREE.BufferAttribute(tc, 3));
  tGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(tGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  scene.add(terrain);

  // ----- Lake water -----
  const waterGeo = new THREE.CircleGeometry(LAKE.r * 0.97, 48);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x2f7d9c, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.92 });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.set(LAKE.x, -1.6, LAKE.z);
  scene.add(water);
  animated.push((t) => { water.position.y = -1.6 + Math.sin(t * 0.8) * 0.03; });

  // ----- Road ribbon -----
  buildRoad(scene);

  // ----- Fog for distance (set on scene by main) -----

  // ----- Vegetation & props -----
  const veg = buildVegetation(scene, colliders, windObjs);
  buildBuildings(scene, colliders);
  buildFinish(scene, colliders);
  buildRocks(scene, colliders);
  buildFieldsAndHay(scene, colliders);
  buildFencesAndPoles(scene, colliders, windObjs);
  buildBirds(scene, animated);

  // ----- Wind animation for vegetation -----
  animated.push((t) => {
    for (const o of windObjs) {
      const p = o.userData.phase;
      o.rotation.z = o.userData.bend + Math.sin(t * 1.6 + p) * 0.05;
    }
  });
  return { colliders, animated, water, sky, veg, terrain };
}

// ----- Road ribbon with asphalt, lines, shoulders -----
function buildRoad(scene) {
  const N = SAMPLE_POINTS.length;
  const asphaltMat = makeAsphaltMaterial();
  const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x9a8a68, roughness: 1 });
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xf2f0e8, roughness: 0.6, emissive: 0x222222 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xe8c832, roughness: 0.6 });
  function ribbon(halfW, offY, mat, lift = 0.05) {
    const pos = [], uvs = [], idx = [];
    for (let i = 0; i < N; i++) {
      const p = SAMPLE_POINTS[i], nrm = SAMPLE_NORM[i];
      const y = roadHeightAt(i) + offY;
      for (const side of [-1, 1]) {
        pos.push(p.x + nrm.x * halfW * side, y + lift, p.z + nrm.z * halfW * side);
        uvs.push(side * 0.5 + 0.5, i * 0.08);
      }
    }
    for (let i = 0; i < N - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return new THREE.Mesh(g, mat);
  }
  // Shoulders, asphalt, centre line, edge lines
  scene.add(ribbon(ROAD_HALF + SHOULDER, -0.04, shoulderMat, 0.0));
  scene.add(ribbon(ROAD_HALF, 0.0, asphaltMat, 0.02));
  // edge lines (thin stripes)
  scene.add(ribbon(ROAD_HALF - 0.25, 0, lineMat, 0.03));
  scene.add(ribbon(ROAD_HALF - 0.45, 0, asphaltMat, 0.03));
  // centre dashed line: draw with alternating quads
  const dashPos = [], dashIdx = [];
  let vi = 0;
  for (let i = 0; i < N - 1; i += 4) {
    if (Math.floor(i / 4) % 2 !== 0) continue;
    const j = Math.min(N - 1, i + 2);
    const pairs = [i, j];
    const quad = [];
    for (const k of pairs) {
      const p = SAMPLE_POINTS[k], nrm = SAMPLE_NORM[k];
      const y = roadHeightAt(k) + 0.06;
      for (const side of [-1, 1]) {
        quad.push(p.x + nrm.x * 0.12 * side, y, p.z + nrm.z * 0.12 * side);
      }
    }
    dashPos.push(...quad);
    dashIdx.push(vi, vi + 2, vi + 1, vi + 1, vi + 2, vi + 3);
    vi += 4;
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.Float32BufferAttribute(dashPos, 3));
  dg.setIndex(dashIdx);
  dg.computeVertexNormals();
  scene.add(new THREE.Mesh(dg, yellowMat));
}

function makeAsphaltMaterial() {
  // Procedural canvas asphalt texture
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#4a4d52'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2500; i++) {
    const v = 50 + Math.floor(R() * 50);
    g.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    g.fillRect(R() * 256, R() * 256, 1 + R() * 2, 1 + R() * 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0.05 });
}

// ----- Vegetation (trees, bushes, hedges, flowers, grass/reeds) -----
function buildVegetation(scene, colliders, windObjs) {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 0.9 });
  const conifer = [0x1d4a2a, 0x245a33, 0x2c6a3c];
  const broad = [0x3f7a2a, 0x4e8c30, 0x6aa440, 0x5e8a2a];
  const leafMat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true });

  const sampleAt = (sIdx) => SAMPLE_POINTS[Math.min(SAMPLE_POINTS.length - 1, sIdx)];
  const N = SAMPLE_POINTS.length;

  // Tree positions: pick random samples and offset from road
  const treeCount = 900;
  for (let t = 0; t < treeCount; t++) {
    const i = Math.floor(R() * N);
    const p = sampleAt(i), nrm = SAMPLE_NORM[i];
    const side = R() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + SHOULDER + 3 + R() * 38;
    const x = p.x + nrm.x * off * side, z = p.z + nrm.z * off * side;
    const y = terrainHeightLocal(x, z);
    const s = 0.8 + R() * 1.2;
    const isConifer = R() < 0.55;
    const g = new THREE.Group();
    if (isConifer) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 3, 6), trunkMat);
      trunk.position.y = 1.5; g.add(trunk);
      for (let k = 0; k < 3; k++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(2.4 - k * 0.6, 3.6, 7), leafMat(conifer[k % 3]));
        cone.position.y = 3.2 + k * 1.6; g.add(cone);
      }
    } else {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 2.4, 6), trunkMat);
      trunk.position.y = 1.2; g.add(trunk);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(2.4, 1), leafMat(broad[Math.floor(R() * broad.length)]));
      crown.position.y = 3.6; crown.scale.set(1, 0.9, 1); g.add(crown);
      const crown2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 1), leafMat(broad[Math.floor(R() * broad.length)]));
      crown2.position.set(0.6, 5.0, -0.4); g.add(crown2);
    }
    g.position.set(x, y, z);
    g.scale.setScalar(s);
    g.rotation.y = R() * Math.PI * 2;
    g.userData.phase = R() * 6;
    g.userData.bend = 0;
    scene.add(g);
    // Trunk collider: soft (compresses) - tree foliage is passable with slowdown
    colliders.push({ x, z, r: 0.55 * s, kind: 'tree', hard: true });
  }

  // Bushes (soft)
  for (let b = 0; b < 1400; b++) {
    const i = Math.floor(R() * N);
    const p = sampleAt(i), nrm = SAMPLE_NORM[i];
    const side = R() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + SHOULDER + 0.8 + R() * 26;
    const x = p.x + nrm.x * off * side, z = p.z + nrm.z * off * side;
    const y = terrainHeightLocal(x, z);
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8 + R() * 0.9, 1), leafMat(broad[Math.floor(R() * broad.length)]));
    m.position.set(x, y + 0.5, z);
    m.scale.y = 0.75;
    m.userData.phase = R() * 6; m.userData.bend = 0;
    scene.add(m);
    windObjs.push(m);
    colliders.push({ x, z, r: 0.9, kind: 'bush', soft: true });
  }

  // Hedgerows along roadside segments
  const hedgeMat = leafMat(0x2f6a2a);
  for (let i = 0; i < N; i += 60) {
    if (R() < 0.35) continue;
    const p = sampleAt(i), nrm = SAMPLE_NORM[i];
    const side = R() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + SHOULDER + 4;
    const h = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 26), hedgeMat);
    const cx = p.x + nrm.x * off * side, cz = p.z + nrm.z * off * side;
    const tang = SAMPLE_TANG[i];
    h.position.set(cx, terrainHeightLocal(cx, cz) + 0.7, cz);
    h.rotation.y = Math.atan2(tang.x, tang.z);
    scene.add(h);
    // soft hedge: sample collider points
    for (let k = -2; k <= 2; k++) {
      colliders.push({ x: cx + tang.x * k * 5, z: cz + tang.z * k * 5, r: 1.0, kind: 'hedge', soft: true });
    }
  }

  // Wildflowers & grass tufts (cosmetic, but wind animated)
  const flowerCols = [0xf0e04a, 0xe8e8e8, 0xc04ad0, 0xe86a4a];
  for (let f = 0; f < 1600; f++) {
    const i = Math.floor(R() * N);
    const p = sampleAt(i), nrm = SAMPLE_NORM[i];
    const side = R() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + SHOULDER + 0.5 + R() * 22;
    const x = p.x + nrm.x * off * side, z = p.z + nrm.z * off * side;
    const y = terrainHeightLocal(x, z);
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.7, 4), leafMat(0x7fb040));
    tuft.position.set(x, y + 0.35, z);
    tuft.userData.phase = R() * 6; tuft.userData.bend = 0;
    scene.add(tuft);
    windObjs.push(tuft);
    if (R() < 0.4) {
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5), new THREE.MeshStandardMaterial({ color: flowerCols[f % 4], roughness: 0.6, emissive: 0x111111 }));
      fl.position.set(x + 0.2, y + 0.75, z);
      scene.add(fl);
    }
  }
  return null;
}

function terrainHeightLocal(x, z) {
  return terrainH(x, z);
}

// Helper bridging to track terrain (groundHeight in track.js uses road proximity)
import { groundHeight } from './track.js';
function terrainH(x, z) { return groundHeight(x, z, 0); }

// ----- Buildings: half-timbered village houses, barns, church, silos -----
function buildBuildings(scene, colliders) {
  const N = SAMPLE_POINTS.length;
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.85 });
  const plaster = new THREE.MeshStandardMaterial({ color: 0xeee2c4, roughness: 0.9 });
  const roofTile = new THREE.MeshStandardMaterial({ color: 0x9b4a2a, roughness: 0.8, flatShading: true });
  const barnRed = new THREE.MeshStandardMaterial({ color: 0x8a2a22, roughness: 0.85 });
  const stone = new THREE.MeshStandardMaterial({ color: 0xb8ae9a, roughness: 0.95 });
  const siloMat = new THREE.MeshStandardMaterial({ color: 0xc4c8cc, roughness: 0.6, metalness: 0.2 });

  // Village: house cluster around sample range 0.40-0.50
  const vStart = Math.floor(N * 0.42), vEnd = Math.floor(N * 0.5);
  for (let v = 0; v < 9; v++) {
    const i = vStart + Math.floor((vEnd - vStart) * (v / 9));
    const p = SAMPLE_POINTS[i], nrm = SAMPLE_NORM[i];
    const side = v % 2 ? -1 : 1;
    const off = ROAD_HALF + SHOULDER + 7 + R() * 4;
    const x = p.x + nrm.x * off * side, z = p.z + nrm.z * off * side;
    const y = terrainHeightLocal(x, z);
    scene.add(halfTimber(x, y, z, side, plaster, wood, roofTile));
    colliders.push({ x, z, r: 4.2, kind: 'building', hard: true });
  }
  // Church with spire at the village centre
  const ci = Math.floor(N * 0.455);
  const cp = SAMPLE_POINTS[ci], cn = SAMPLE_NORM[ci];
  const cx = cp.x + cn.x * (ROAD_HALF + SHOULDER + 14), cz = cp.z + cn.z * (ROAD_HALF + SHOULDER + 14);
  scene.add(church(cx, terrainHeightLocal(cx, cz), cz, stone, roofTile, wood));
  colliders.push({ x: cx, z: cz, r: 5.5, kind: 'building', hard: true });

  // Farm barns & silos in farmland section (s 0.18–0.34)
  for (let b = 0; b < 4; b++) {
    const i = Math.floor(N * (0.2 + b * 0.035));
    const p = SAMPLE_POINTS[i], nrm = SAMPLE_NORM[i];
    const side = b % 2 ? 1 : -1;
    const off = ROAD_HALF + SHOULDER + 16 + R() * 6;
    const x = p.x + nrm.x * off * side, z = p.z + nrm.z * off * side;
    const y = terrainHeightLocal(x, z);
    scene.add(barn(x, y, z, barnRed, wood, roofTile));
    colliders.push({ x, z, r: 5, kind: 'building', hard: true });
    const sx = x + 9, sz = z + 4;
    scene.add(silo(sx, terrainHeightLocal(sx, sz), sz, siloMat));
    colliders.push({ x: sx, z: sz, r: 2.2, kind: 'building', hard: true });
  }
}

function halfTimber(x, y, z, side, plaster, wood, roofTile) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(8, 5.5, 6), plaster);
  body.position.set(0, 2.75, 0); g.add(body);
  // timbers
  for (let i = -3; i <= 3; i += 2) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.25, 5.5, 0.15), wood);
    t.position.set(i, 2.75, 3.05); g.add(t);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(8, 0.25, 0.15), wood);
  bar.position.set(0, 3.4, 3.05); g.add(bar);
  // roof: two sloping planes meeting at ridge
  const roof = new THREE.Mesh(new THREE.ConeGeometry(6.2, 3.2, 4), roofTile);
  roof.rotation.y = Math.PI / 4; roof.scale.set(1.0, 1, 0.7);
  roof.position.set(0, 7.1, 0); g.add(roof);
  // door & window
  const door = new THREE.Mesh(new THREE.BoxGeometry(1, 2.2, 0.1), wood);
  door.position.set(-1.8, 1.1, 3.1); g.add(door);
  const win = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.1, 0.1), new THREE.MeshStandardMaterial({ color: 0x3a5a6a, roughness: 0.1, metalness: 0.4 }));
  win.position.set(2, 2.9, 3.1); g.add(win);
  g.position.set(x, y, z);
  g.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  return g;
}

function church(x, y, z, stone, roofTile, wood) {
  const g = new THREE.Group();
  const nave = new THREE.Mesh(new THREE.BoxGeometry(9, 7, 16), stone);
  nave.position.set(0, 3.5, 0); g.add(nave);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(7.2, 4, 4), roofTile);
  roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, 1.9); roof.position.set(0, 9, 0); g.add(roof);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(4, 12, 4), stone);
  tower.position.set(0, 6, -10); g.add(tower);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(2.6, 7, 6), roofTile);
  spire.position.set(0, 15.5, -10); g.add(spire);
  const cross = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1, 0.2), wood);
  cross.position.set(0, 19.5, -10); g.add(cross);
  g.position.set(x, y, z);
  return g;
}

function barn(x, y, z, red, wood, roofTile) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(12, 6, 9), red);
  b.position.set(0, 3, 0); g.add(b);
  const r = new THREE.Mesh(new THREE.ConeGeometry(8.5, 3.5, 4), roofTile);
  r.rotation.y = Math.PI / 4; r.scale.set(1, 1, 0.7); r.position.set(0, 7.5, 0); g.add(r);
  const door = new THREE.Mesh(new THREE.BoxGeometry(3, 4, 0.1), wood);
  door.position.set(0, 2, 4.55); g.add(door);
  g.position.set(x, y, z);
  g.rotation.y = R() * 0.3;
  return g;
}

function silo(x, y, z, mat) {
  const g = new THREE.Group();
  const s = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 11, 16), mat);
  s.position.y = 5.5; g.add(s);
  const top = new THREE.Mesh(new THREE.SphereGeometry(2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat);
  top.position.y = 11; g.add(top);
  g.position.set(x, y, z);
  return g;
}

// ----- Finish: belvédère overlook, jetty, lake and landmark -----
function buildFinish(scene, colliders) {
  const N = SAMPLE_POINTS.length;
  const end = SAMPLE_POINTS[N - 1];
  const stone = new THREE.MeshStandardMaterial({ color: 0xc9bfa8, roughness: 0.9 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.8 });
  const gate = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF * 2 + SHOULDER * 2 + 2, 0.5, 0.5), wood);
  gate.position.set(end.x, roadHeightAt(N - 1) + 0.9, end.z);
  const tang = SAMPLE_TANG[N - 1];
  gate.rotation.y = Math.atan2(tang.x, tang.z);
  scene.add(gate);
  // checker finish posts
  for (const side of [-1, 1]) {
    const nrm = SAMPLE_NORM[N - 1];
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4, 0.4), wood);
    post.position.set(end.x + nrm.x * (ROAD_HALF + SHOULDER + 0.5) * side, roadHeightAt(N - 1) + 2, end.z + nrm.z * (ROAD_HALF + SHOULDER + 0.5) * side);
    scene.add(post);
  }
  // Belvédère: stone platform and pavilion to the side (view over lake)
  const bx = end.x + 14, bz = end.z - 6;
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 1.2, 24), stone);
  platform.position.set(bx, terrainHeightLocal(bx, bz) + 0.6, bz);
  scene.add(platform);
  const pillars = new THREE.Group();
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 3.6, 8), stone);
    p.position.set(bx + Math.cos(a) * 5.2, terrainHeightLocal(bx, bz) + 2.4, bz + Math.sin(a) * 5.2);
    pillars.add(p);
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(6.2, 2.4, 8), new THREE.MeshStandardMaterial({ color: 0x8c3d2a, roughness: 0.85 }));
  roof.position.set(bx, terrainHeightLocal(bx, bz) + 5.4, bz);
  scene.add(pillars, roof);
  // Jetty into the lake
  const jx = LAKE.x - LAKE.r * 0.78, jz = LAKE.z + 10;
  const jetty = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.4, 22), wood);
  jetty.position.set(jx, -0.2, jz); scene.add(jetty);
  for (let k = 0; k < 6; k++) {
    const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 4, 6), wood);
    pile.position.set(jx + (k % 2 ? 1 : -1) * 1.0, -2, jz - 9 + Math.floor(k / 2) * 7);
    scene.add(pile);
  }
  // Boat on water (flat-bottomed, with hull + bench)
  const boat = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 6.2), new THREE.MeshStandardMaterial({ color: 0xf3ead2, roughness: 0.6 }));
  hull.position.y = 0; boat.add(hull);
  const seatB = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.15, 0.6), wood);
  seatB.position.set(0, 0.5, -1); boat.add(seatB);
  boat.position.set(LAKE.x + 40, -1.5, LAKE.z - 30);
  boat.rotation.y = 0.5;
  scene.add(boat);
  // Far scenery beyond the finish: distant hills + rows of trees
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x4c7a48, roughness: 1, flatShading: true });
  for (let h = 0; h < 14; h++) {
    const hill = new THREE.Mesh(new THREE.ConeGeometry(120 + R() * 80, 60 + R() * 60, 6), hillMat);
    const ang = (h / 14) * Math.PI * 2;
    hill.position.set(LAKE.x + Math.cos(ang) * 620, 0, LAKE.z + Math.sin(ang) * 620);
    scene.add(hill);
  }
  // Outer barrier at finish (collider)
  colliders.push({ x: end.x, z: end.z - 4, r: 6, kind: 'barrier', hard: true });
  colliders.push({ x: bx, z: bz, r: 7, kind: 'building', hard: true });
}

// ----- Rocks/boulders (gorge region) -----
function buildRocks(scene, colliders) {
  const N = SAMPLE_POINTS.length;
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7a7266, roughness: 0.95, flatShading: true });
  for (let r = 0; r < 110; r++) {
    const i = Math.floor(N * (0.5 + R() * 0.24));
    const p = SAMPLE_POINTS[i], nrm = SAMPLE_NORM[i];
    const side = R() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + SHOULDER + 0.8 + R() * 14;
    const x = p.x + nrm.x * off * side, z = p.z + nrm.z * off * side;
    const sc = 0.6 + R() * 2.2;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(sc, 0), rockMat);
    rock.position.set(x, terrainHeightLocal(x, z) + sc * 0.25, z);
    rock.rotation.set(R() * 3, R() * 3, R() * 3);
    scene.add(rock);
    colliders.push({ x, z, r: sc * 0.9, kind: 'rock', hard: true });
  }
  // Canyon walls: stacked boulders on the gorge edges
  for (let c = 0; c < 60; c++) {
    const i = Math.floor(N * (0.56 + R() * 0.12));
    const p = SAMPLE_POINTS[i], nrm = SAMPLE_NORM[i];
    const side = R() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + SHOULDER + 8 + R() * 6;
    const x = p.x + nrm.x * off * side, z = p.z + nrm.z * off * side;
    const sc = 3 + R() * 3;
    const wall = new THREE.Mesh(new THREE.DodecahedronGeometry(sc, 0), rockMat);
    wall.position.set(x, terrainHeightLocal(x, z) + sc * 0.6, z);
    wall.rotation.set(R() * 3, R() * 3, R() * 3);
    scene.add(wall);
    colliders.push({ x, z, r: sc * 0.8, kind: 'rock', hard: true });
  }
}

// ----- Fields with hay bales and farm fencing -----
function buildFieldsAndHay(scene, colliders) {
  const N = SAMPLE_POINTS.length;
  const hayMat = new THREE.MeshStandardMaterial({ color: 0xd9b84a, roughness: 0.9, flatShading: true });
  const hayDark = new THREE.MeshStandardMaterial({ color: 0xb0912a, roughness: 0.9 });
  for (let h = 0; h < 36; h++) {
    const i = Math.floor(N * (0.2 + R() * 0.14));
    const p = SAMPLE_POINTS[i], nrm = SAMPLE_NORM[i];
    const side = R() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + SHOULDER + 3 + R() * 18;
    const x = p.x + nrm.x * off * side, z = p.z + nrm.z * off * side;
    const y = terrainHeightLocal(x, z);
    const bale = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.8, 16), hayMat);
    body.rotation.z = Math.PI / 2; body.position.y = 0.9; bale.add(body);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.12, 16), hayDark);
    band.rotation.z = Math.PI / 2; band.position.y = 0.9; bale.add(band);
    bale.position.set(x, y, z);
    bale.rotation.y = R() * Math.PI;
    scene.add(bale);
    colliders.push({ x, z, r: 1.0, kind: 'hay', soft: false, breakable: true, hp: 1, vx: 0, vz: 0, tilt: 0, obj: bale });
  }
}

// ----- Fences, utility poles, wires, reflector posts -----
function buildFencesAndPoles(scene, colliders, windObjs) {
  const N = SAMPLE_POINTS.length;
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a5a36, roughness: 0.9 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 0.95 });
  const reflMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x333333, roughness: 0.4 });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x222222 });
  // Reflector posts along the road edge (breakable, light)
  for (let i = 0; i < N; i += 14) {
    for (const side of [-1, 1]) {
      const p = SAMPLE_POINTS[i], nrm = SAMPLE_NORM[i];
      const x = p.x + nrm.x * (ROAD_HALF + 0.8) * side, z = p.z + nrm.z * (ROAD_HALF + 0.8) * side;
      const y = roadHeightAt(i);
      const post = new THREE.Group();
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), woodMat);
      stick.position.y = 0.45; post.add(stick);
      const refl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.02), reflMat);
      refl.position.set(0, 0.8, 0.06); post.add(refl);
      post.position.set(x, y, z);
      scene.add(post);
      colliders.push({ x, z, r: 0.25, kind: 'post', breakable: true, hp: 1, vx: 0, vz: 0, tilt: 0, obj: post, soft: false });
    }
  }
  // Utility poles with wires along one side
  for (let i = 0; i < N; i += 90) {
    const p = SAMPLE_POINTS[i], nrm = SAMPLE_NORM[i];
    const side = 1;
    const x = p.x + nrm.x * (ROAD_HALF + 4.5) * side, z = p.z + nrm.z * (ROAD_HALF + 4.5) * side;
    const y = roadHeightAt(i);
    const pole = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 7.5, 8), poleMat);
    shaft.position.y = 3.75; pole.add(shaft);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.15, 0.15), poleMat);
    arm.position.y = 6.8; pole.add(arm);
    pole.position.set(x, y, z);
    scene.add(pole);
    colliders.push({ x, z, r: 0.25, kind: 'pole', hard: true });
    // wires to next pole
    const j = Math.min(N - 1, i + 90);
    const q = SAMPLE_POINTS[j], qn = SAMPLE_NORM[j];
    const x2 = q.x + qn.x * (ROAD_HALF + 4.5) * side, z2 = q.z + qn.z * (ROAD_HALF + 4.5) * side;
    const y2 = roadHeightAt(j);
    const pts = [];
    for (let k = 0; k <= 16; k++) {
      const t = k / 16;
      const sag = Math.sin(t * Math.PI) * 1.1;
      pts.push(new THREE.Vector3(x + (x2 - x) * t, y + 6.3 + (y2 - y) * t - sag, z + (z2 - z) * t));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    scene.add(new THREE.Line(geo, wireMat));
  }
  // Fence lines along pastures (sections of posts + rails)
  for (let f = 0; f < 22; f++) {
    const i0 = Math.floor(N * (0.22 + R() * 0.12));
    const p0 = SAMPLE_POINTS[i0], n0 = SAMPLE_NORM[i0];
    const side = R() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + SHOULDER + 2.5;
    const ox = p0.x + n0.x * off * side, oz = p0.z + n0.z * off * side;
    const tang = SAMPLE_TANG[i0];
    const len = 18;
    const ang = Math.atan2(tang.x, tang.z);
    for (let k = 0; k <= len; k += 3) {
      const x = ox + tang.x * k, z = oz + tang.z * k;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.12), woodMat);
      post.position.set(x, terrainHeightLocal(x, z) + 0.55, z);
      scene.add(post);
      colliders.push({ x, z, r: 0.25, kind: 'fence', breakable: true, hp: 1, vx: 0, vz: 0, tilt: 0, obj: post, soft: false });
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, len), woodMat);
    rail.position.set(ox + tang.x * len / 2, terrainHeightLocal(ox, oz) + 0.9, oz + tang.z * len / 2);
    rail.rotation.y = ang;
    scene.add(rail);
  }
}

// Birds drifting over the valley
function buildBirds(scene, animated) {
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x222222 });
  const birds = new THREE.Group();
  for (let b = 0; b < 26; b++) {
    const bm = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 4), birdMat);
    bm.rotation.x = Math.PI / 2;
    bm.position.set(-200 + R() * 400, 30 + R() * 30, -900 + R() * 800);
    bm.userData.v = new THREE.Vector3((R() - 0.5), 0, (R() - 0.5)).normalize().multiplyScalar(3 + R() * 3);
    birds.add(bm);
  }
  scene.add(birds);
  animated.push((t, dt) => {
    birds.children.forEach((bm, k) => {
      bm.position.addScaledVector(bm.userData.v, dt || 0.016);
      bm.position.y += Math.sin(t * 6 + k) * 0.01;
      if (bm.position.x > 300) bm.position.x = -300;
      if (bm.position.x < -300) bm.position.x = 300;
    });
  });
}

export { ROUTE_LENGTH };
