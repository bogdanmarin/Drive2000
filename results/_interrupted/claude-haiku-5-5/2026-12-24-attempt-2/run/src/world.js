// World construction: terrain, road ribbon, sky, lake, and scenery.
// All scenery is registered in a collision list (colliders) that physics uses.
import * as THREE from 'three';
import {
  TOTAL_LENGTH, ROAD_HALF, curve, terrainHeight, roadHeight, nearestOnRoute,
  pointAt, LAKE, CANYON_CENTER, fbm,
} from './track.js';

export const colliders = []; // {type:'circle'|'box', x,z,r, hw,hd, rot, kind, mesh, hp, fallen, vx,vz}

// Deterministic RNG so the world is the same every load.
let seed = 1337;
export function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
function rr(a, b) { return a + (b - a) * rnd(); }

// Materials ---------------------------------------------------------------
function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function asphaltTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#3a3d42'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) {
      const v = 40 + Math.floor(rnd() * 50);
      g.fillStyle = `rgb(${v},${v},${v + 4})`;
      g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
    }
  }, [1, 1]);
}

function grassTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#4f8a32'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      const hue = 80 + rnd() * 40, l = 28 + rnd() * 22;
      g.fillStyle = `hsla(${hue},55%,${l}%,0.55)`;
      const x = rnd() * w, y = rnd() * h;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd() * 2 - 1, y - 4 - rnd() * 6); g.lineTo(x + 2, y); g.fill();
    }
  }, [60, 60]);
}

// Shared materials (created once)
export const MAT = {};
function buildMaterials() {
  MAT.asphalt = new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.92, metalness: 0 });
  MAT.shoulder = new THREE.MeshStandardMaterial({ color: 0x8c7a5a, roughness: 1 });
  MAT.lineWhite = new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.7 });
  MAT.lineYellow = new THREE.MeshStandardMaterial({ color: 0xe8c040, roughness: 0.7 });
  MAT.grass = new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1, vertexColors: true });
  MAT.trunk = new THREE.MeshStandardMaterial({ color: 0x5b3e25, roughness: 1 });
  MAT.leafDark = new THREE.MeshStandardMaterial({ color: 0x1f4a2a, roughness: 0.9, flatShading: true });
  MAT.leafMid = new THREE.MeshStandardMaterial({ color: 0x3d7a34, roughness: 0.9, flatShading: true });
  MAT.leafLight = new THREE.MeshStandardMaterial({ color: 0x7aa640, roughness: 0.9, flatShading: true });
  MAT.leafBirch = new THREE.MeshStandardMaterial({ color: 0x9ab84a, roughness: 0.9, flatShading: true });
  MAT.rock = new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 1, flatShading: true });
  MAT.rockDark = new THREE.MeshStandardMaterial({ color: 0x5f5a52, roughness: 1, flatShading: true });
  MAT.wallStone = new THREE.MeshStandardMaterial({ color: 0xb8ab92, roughness: 1 });
  MAT.plaster = new THREE.MeshStandardMaterial({ color: 0xeee2c6, roughness: 0.95 });
  MAT.timber = new THREE.MeshStandardMaterial({ color: 0x4a2f1c, roughness: 0.9 });
  MAT.roofTile = new THREE.MeshStandardMaterial({ color: 0x9a4a2c, roughness: 0.85 });
  MAT.roofSlate = new THREE.MeshStandardMaterial({ color: 0x4d5560, roughness: 0.8 });
  MAT.barnRed = new THREE.MeshStandardMaterial({ color: 0x8c2e22, roughness: 0.95 });
  MAT.silo = new THREE.MeshStandardMaterial({ color: 0xc8c8c0, roughness: 0.5, metalness: 0.2 });
  MAT.window = new THREE.MeshStandardMaterial({ color: 0x2a3a4c, roughness: 0.2, metalness: 0.4 });
  MAT.metal = new THREE.MeshStandardMaterial({ color: 0x6d7378, roughness: 0.5, metalness: 0.6 });
  MAT.post = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 1 });
  MAT.reflector = new THREE.MeshStandardMaterial({ color: 0xe0e6ea, roughness: 0.3, metalness: 0.5, emissive: 0x222222 });
  MAT.white = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.8 });
  MAT.hay = new THREE.MeshStandardMaterial({ color: 0xd8b24a, roughness: 1 });
  MAT.church = new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.9 });
  MAT.steeple = new THREE.MeshStandardMaterial({ color: 0x3b4f5e, roughness: 0.6, metalness: 0.2 });
  MAT.wire = new THREE.LineBasicMaterial({ color: 0x20262c });
  MAT.water = new THREE.MeshStandardMaterial({ color: 0x2f6f8f, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.92 });
  MAT.jetty = new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 1 });
  MAT.boatRed = new THREE.MeshStandardMaterial({ color: 0xb53a1f, roughness: 0.6 });
  MAT.boatWhite = new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 0.6 });
  MAT.flowerA = new THREE.MeshStandardMaterial({ color: 0xf3e04a, roughness: 1 });
  MAT.flowerB = new THREE.MeshStandardMaterial({ color: 0xc37cd9, roughness: 1 });
  MAT.flowerC = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  MAT.reed = new THREE.MeshStandardMaterial({ color: 0x7a8a3a, roughness: 1 });
  MAT.bush = new THREE.MeshStandardMaterial({ color: 0x3d6a2c, roughness: 0.95, flatShading: true });
  MAT.hedge = new THREE.MeshStandardMaterial({ color: 0x2c5a2a, roughness: 0.95, flatShading: true });
  MAT.rail = new THREE.MeshStandardMaterial({ color: 0xa88a5a, roughness: 0.9 });
  MAT.barrier = new THREE.MeshStandardMaterial({ color: 0xc8c8c8, roughness: 0.6, metalness: 0.4 });
  MAT.barrierRed = new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.6 });
  MAT.lampPole = new THREE.MeshStandardMaterial({ color: 0x3e4a50, roughness: 0.6, metalness: 0.4 });
  MAT.stripeY = new THREE.MeshStandardMaterial({ color: 0xffd23a, roughness: 0.6 });
  MAT.signBlue = new THREE.MeshStandardMaterial({ color: 0x1d4f8c, roughness: 0.6 });
}

// Sky dome ------------------------------------------------------------------
function buildSky(scene) {
  const geo = new THREE.SphereGeometry(2600, 32, 16);
  const cols = [];
  const pos = geo.attributes.position;
  const top = new THREE.Color(0x2f7fd0), mid = new THREE.Color(0x8cc8f0), hor = new THREE.Color(0xd6eefc);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 2600;
    if (y > 0) {
      const k = Math.min(1, y * 2.2);
      tmp.copy(hor).lerp(mid, Math.min(1, k * 1.2)).lerp(top, Math.max(0, k - 0.5) * 1.1);
    } else {
      tmp.copy(hor).multiplyScalar(0.92);
    }
    cols.push(tmp.r, tmp.g, tmp.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
  scene.add(sky);

  // Sun disc
  const sun = new THREE.Mesh(new THREE.CircleGeometry(60, 24), new THREE.MeshBasicMaterial({ color: 0xfff4c8, fog: false, transparent: true, opacity: 0.9 }));
  sun.position.set(-900, 700, -700); sun.lookAt(0, 0, 0);
  scene.add(sun);

  // Clouds: simple grouped puffs that drift.
  const clouds = new THREE.Group();
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, fog: false });
  for (let i = 0; i < 16; i++) {
    const g = new THREE.Group();
    const n = 4 + Math.floor(rnd() * 4);
    for (let k = 0; k < n; k++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(rr(30, 60), 10, 8), cloudMat);
      s.position.set(k * 40 - n * 20, rr(-6, 8), rr(-14, 14));
      s.scale.y = 0.5;
      g.add(s);
    }
    const a = rnd() * Math.PI * 2, d = rr(900, 1700);
    g.position.set(Math.cos(a) * d, rr(380, 520), Math.sin(a) * d);
    g.userData.drift = rr(1.5, 4);
    clouds.add(g);
  }
  scene.add(clouds);
  return { clouds };
}

// Terrain mesh with vertex colours (grass / dirt / rock / lakeshore) -------------
function buildTerrain(scene) {
  const size = 1400, seg = 160;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + 80, z = pos.getZ(i) + 80;
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    const slope = 1 - Math.abs(terrainHeight(x + 1, z) - h) * 0.25;
    const n = fbm(x * 0.03, z * 0.03);
    const dist = nearestOnRoute(x, z).dist;
    c.setRGB(0.38, 0.6, 0.25);
    c.lerp(new THREE.Color(0.62, 0.52, 0.30), Math.max(0, 1 - dist / 40) * 0.5);
    c.lerp(new THREE.Color(0.30, 0.46, 0.20), n * 0.5);
    c.lerp(new THREE.Color(0.42, 0.40, 0.34), Math.max(0, (slope - 0.7) * 1.5));
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 18) c.lerp(new THREE.Color(0.55, 0.52, 0.42), 0.6);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, MAT.grass);
  mesh.position.set(-80, 0, -80);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// Road ribbon: asphalt, shoulders, edge lines, centre dashes -------------------
function buildRoad(scene) {
  const N = 1400;
  const roadPos = [], roadUv = [], roadIdx = [];
  const shoulderPos = [], shoulderIdx = [];
  const lineWPos = [], lineWIdx = [];
  const lineYPos = [], lineYIdx = [];
  const cPos = [], cIdx = [];
  const EDGE = 0.22;
  const push = (arr, x, y, z) => arr.push(x, y, z);
  let uvLen = 0;
  for (let i = 0; i <= N; i++) {
    const s = (i / N) * TOTAL_LENGTH;
    const t = i / N;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const nx = -tan.z, nz = tan.x;
    const y = roadHeight(s);
    const L = (k) => [p.x + nx * k, y + 0.02, p.z + nz * k];
    // Road surface
    for (const k of [-ROAD_HALF + 0.1, ROAD_HALF - 0.1]) {
      const [x, yy, z] = L(k);
      push(roadPos, x, yy, z);
      roadUv.push(k > 0 ? 1 : 0, uvLen / 12);
    }
    // Shoulders (slightly lower gravel strips outside the road)
    for (const k of [ROAD_HALF - 0.1, ROAD_HALF + 1.6]) {
      const [x, yy, z] = L(k);
      push(shoulderPos, x, yy - 0.04, z);
    }
    for (const k of [-ROAD_HALF + 0.1, -ROAD_HALF - 1.6]) {
      const [x, yy, z] = L(k);
      push(shoulderPos, x, yy - 0.04, z);
    }
    // Edge lines
    for (const k of [ROAD_HALF - 0.6, ROAD_HALF - 0.45]) {
      const [x, yy, z] = L(k); push(lineWPos, x, yy + 0.01, z);
    }
    for (const k of [-ROAD_HALF + 0.45, -ROAD_HALF + 0.6]) {
      const [x, yy, z] = L(k); push(lineWPos, x, yy + 0.01, z);
    }
    // Centre dashes: every 6 m, 3 m long
    const dash = Math.floor(s / 6) % 2 === 0;
    for (const k of [-0.12, 0.12]) {
      const [x, yy, z] = L(k); push(cPos, x, yy + 0.012, z);
    }
    if (i > 0) uvLen = s;
    void EDGE; void dash;
  }
  // Index strips (quads between consecutive rows)
  const quadIdx = (arr, rowVerts, strip) => {
    for (let i = 0; i < N; i++) {
      const a = i * rowVerts, b = (i + 1) * rowVerts;
      for (let k = 0; k < strip; k++) {
        const a0 = a + k * 2, a1 = a + k * 2 + 1, b0 = b + k * 2, b1 = b + k * 2 + 1;
        arr.push(a0, b0, a1, a1, b0, b1);
      }
    }
  };
  quadIdx(roadIdx, 2, 1);
  quadIdx(shoulderIdx, 4, 2);
  quadIdx(lineWIdx, 2, 2);
  quadIdx(cIdx, 2, 1);
  // Yellow lines: none on this course (white edges only); keep array empty.
  void lineYPos; void lineYIdx;

  const mk = (pos, idx, mat, uv) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  mk(roadPos, roadIdx, MAT.asphalt, roadUv);
  mk(shoulderPos, shoulderIdx, MAT.shoulder);
  mk(lineWPos, lineWIdx, MAT.lineWhite);
  // Centre line: dashed by drawing only every other pair of rows.
  const dashIdx = [];
  for (let i = 0; i < N; i++) {
    const s = (i / N) * TOTAL_LENGTH;
    if (Math.floor(s / 6) % 2 !== 0) continue;
    const a = i * 2, b = (i + 1) * 2;
    dashIdx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  mk(cPos, dashIdx, MAT.lineYellow);
}

// Scenery helpers ---------------------------------------------------------------
function place(group, mesh, x, z, rot = 0, y) {
  mesh.position.set(x, y !== undefined ? y : terrainHeight(x, z), z);
  mesh.rotation.y = rot;
  group.add(mesh);
  return mesh;
}
function collider(c) { colliders.push(c); return c; }

function conifer(h, r, shade) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, h * 0.35, 6), MAT.trunk);
  trunk.position.y = h * 0.17; g.add(trunk);
  const mats = [MAT.leafDark, MAT.leafMid];
  for (let i = 0; i < 4; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r * (1 - i * 0.2), h * (0.42 - i * 0.04), 8), mats[shade ? 0 : 1]);
    cone.position.y = h * 0.35 + i * h * 0.17;
    g.add(cone);
  }
  return g;
}
function broadleaf(h, r, mat) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, h * 0.5, 6), MAT.trunk);
  trunk.position.y = h * 0.25; g.add(trunk);
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r * (1 - i * 0.12), 0), mat);
    s.position.set(rr(-0.6, 0.6) * r * 0.4, h * 0.55 + i * r * 0.4, rr(-0.6, 0.6) * r * 0.4);
    g.add(s);
  }
  return g;
}
function bush(r, mat) {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r * rr(0.7, 1), 0), mat);
    s.position.set(rr(-0.5, 0.5) * r, r * 0.6, rr(-0.5, 0.5) * r);
    g.add(s);
  }
  return g;
}
function rock(r, mat = MAT.rock) {
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mat);
  m.scale.set(rr(0.9, 1.3), rr(0.6, 0.9), rr(0.9, 1.2));
  m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
  return m;
}

function hayBale(x, z, rot) {
  const g = new THREE.Group();
  const bale = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.8, 14), MAT.hay);
  bale.rotation.z = Math.PI / 2; bale.position.y = 1.1; g.add(bale);
  const bandMat = MAT.timber;
  for (const o of [-0.5, 0.5]) {
    const b = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.05, 6, 16), bandMat);
    b.rotation.y = Math.PI / 2; b.position.set(o * 1.2 * 0.8, 1.1, 0);
    g.add(b);
  }
  g.userData.kind = 'hay';
  return g;
}

function fenceRun(x0, z0, x1, z1, sections) {
  const g = new THREE.Group();
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
  const n = Math.max(2, Math.floor(len / 3));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + dx * t, z = z0 + dz * t;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.2, 0.14), MAT.post);
    post.position.set(x, terrainHeight(x, z) + 0.6, z); g.add(post);
  }
  for (const yy of [0.5, 0.9]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.1, 0.08), MAT.rail);
    rail.position.set((x0 + x1) / 2, terrainHeight((x0 + x1) / 2, (z0 + z1) / 2) + yy, (z0 + z1) / 2);
    rail.rotation.y = -Math.atan2(dz, dx);
    g.add(rail);
  }
  void sections;
  return g;
}

function stoneWall(x0, z0, x1, z1) {
  const g = new THREE.Group();
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
  const mid = [(x0 + x1) / 2, (z0 + z1) / 2];
  const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.9, 0.5), MAT.wallStone);
  m.position.set(mid[0], terrainHeight(mid[0], mid[1]) + 0.45, mid[1]);
  m.rotation.y = -Math.atan2(dz, dx);
  g.add(m);
  return g;
}

function hedge(x0, z0, x1, z1) {
  const g = new THREE.Group();
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
  const m = new THREE.Mesh(new THREE.BoxGeometry(len, 1.6, 1.4), MAT.hedge);
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  m.position.set(mx, terrainHeight(mx, mz) + 0.8, mz);
  m.rotation.y = -Math.atan2(dz, dx);
  g.add(m);
  return g;
}

// Half-timbered house: plaster walls, timber frame, pitched roof, chimney.
function house(w, d, h, roofMat, rot) {
  const g = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), MAT.plaster);
  wall.position.y = h / 2; g.add(wall);
  // timber beams
  for (const xx of [-w / 2 + 0.05, 0, w / 2 - 0.05]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.15, h, 0.08), MAT.timber);
    b.position.set(xx, h / 2, d / 2 + 0.03); g.add(b);
  }
  const hb = new THREE.Mesh(new THREE.BoxGeometry(w, 0.15, 0.08), MAT.timber);
  hb.position.set(0, h * 0.6, d / 2 + 0.03); g.add(hb);
  // roof: prism from two slopes
  const rh = Math.max(2.2, w * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 - 0.4, 0); shape.lineTo(0, rh); shape.lineTo(w / 2 + 0.4, 0); shape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: d + 0.8, bevelEnabled: false });
  roofGeo.translate(0, 0, -(d + 0.8) / 2);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = h; g.add(roof);
  const chim = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.2, 0.7), MAT.wallStone);
  chim.position.set(w * 0.25, h + rh * 0.6, 0); g.add(chim);
  // windows
  for (const wx of [-w / 3, w / 3]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.06), MAT.window);
    win.position.set(wx, h * 0.55, d / 2 + 0.05); g.add(win);
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.9, 0.06), MAT.timber);
  door.position.set(0, 0.95, d / 2 + 0.06); g.add(door);
  g.rotation.y = rot;
  return g;
}

function barn(w, d, h, rot) {
  const g = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), MAT.barnRed);
  wall.position.y = h / 2; g.add(wall);
  const rh = w * 0.35;
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 - 0.6, 0); shape.lineTo(0, rh); shape.lineTo(w / 2 + 0.6, 0); shape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: d + 1, bevelEnabled: false });
  roofGeo.translate(0, 0, -(d + 1) / 2);
  const roof = new THREE.Mesh(roofGeo, MAT.roofSlate);
  roof.position.y = h; g.add(roof);
  const door = new THREE.Mesh(new THREE.BoxGeometry(w * 0.4, h * 0.7, 0.08), MAT.white);
  door.position.set(0, h * 0.35, d / 2 + 0.05); g.add(door);
  g.rotation.y = rot;
  return g;
}

function silo(r, h) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16), MAT.silo);
  body.position.y = h / 2; g.add(body);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), MAT.roofSlate);
  cap.position.y = h; g.add(cap);
  return g;
}

function church(x, z, rot) {
  const g = new THREE.Group();
  const nave = new THREE.Mesh(new THREE.BoxGeometry(8, 6, 16), MAT.church);
  nave.position.y = 3; g.add(nave);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(6.5, 3, 4), MAT.roofSlate);
  roof.rotation.y = Math.PI / 4; roof.position.set(0, 7.5, 0); roof.scale.set(1.0, 1.0, 1.4); g.add(roof);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(3.4, 4, 3.4), MAT.church);
  tower.position.set(0, 2, -9.5); g.add(tower);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(2.3, 9, 8), MAT.steeple);
  spire.position.set(0, 10.5, -9.5); g.add(spire);
  const cross = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.4, 0.15), MAT.metal);
  cross.position.set(0, 15.5, -9.5); g.add(cross);
  g.rotation.y = rot;
  g.position.set(x, terrainHeight(x, z), z);
  return g;
}

function utilityPole(x, z, rot) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 8, 6), MAT.post);
  pole.position.y = 4; g.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.12), MAT.post);
  arm.position.y = 7.4; g.add(arm);
  g.position.set(x, terrainHeight(x, z), z);
  g.rotation.y = rot;
  return g;
}

function reflector(x, z) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.08), MAT.post);
  post.position.y = 0.45; g.add(post);
  const r = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.04), MAT.reflector);
  r.position.set(0, 0.75, 0.05); g.add(r);
  g.position.set(x, terrainHeight(x, z), z);
  return g;
}

function boat(x, z, rot, mat) {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 4.5), mat);
  hull.position.y = 0.1; g.add(hull);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 1.4), MAT.boatWhite);
  cab.position.set(0, 0.7, -0.4); g.add(cab);
  g.position.set(x, LAKE.y + 0.15, z);
  g.rotation.y = rot;
  return g;
}

function jetty(x, z, rot) {
  const g = new THREE.Group();
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3, 0.2, 14), MAT.jetty);
  deck.position.set(0, 0.5, 6); g.add(deck);
  for (let i = 0; i < 6; i++) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.4, 6), MAT.post);
    p.position.set(i % 2 ? 1.2 : -1.2, -1.1, 1 + i * 2.4); g.add(p);
  }
  g.position.set(x, LAKE.y + 0.5, z);
  g.rotation.y = rot;
  return g;
}

function reeds(x, z, n) {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, rr(1, 1.8), 4), MAT.reed);
    r.position.set(rr(-1.3, 1.3), 0.8, rr(-1.3, 1.3));
    g.add(r);
  }
  g.position.set(x, LAKE.y, z);
  return g;
}

function flowers(x, z, n) {
  const g = new THREE.Group();
  const mats = [MAT.flowerA, MAT.flowerB, MAT.flowerC];
  for (let i = 0; i < n; i++) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.12, 5, 4), mats[i % 3]);
    f.position.set(rr(-1, 1), 0.15, rr(-1, 1));
    g.add(f);
  }
  g.position.set(x, terrainHeight(x, z), z);
  return g;
}

// Scenery layout --------------------------------------------------------------
const instanced = []; // {mesh, ...} for animation of foliage

export function buildWorld(scene) {
  buildMaterials();
  const sky = buildSky(scene);
  buildTerrain(scene);
  buildRoad(scene);

  const sceneryGroup = new THREE.Group();
  scene.add(sceneryGroup);
  const foliage = new THREE.Group();
  scene.add(foliage);
  const wind = []; // meshes that sway

  // Water surface
  const water = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r + 4, 48), MAT.water);
  water.rotation.x = -Math.PI / 2; water.position.set(LAKE.x, LAKE.y, LAKE.z);
  scene.add(water); instanced.push(water);
  // Lake rim (keeps the lake closed visually)
  const rim = new THREE.Mesh(new THREE.RingGeometry(LAKE.r + 2, LAKE.r + 50, 48), MAT.grass);
  rim.rotation.x = -Math.PI / 2; rim.position.set(LAKE.x, LAKE.y - 0.4, LAKE.z);
  scene.add(rim);

  // Forest belts along the route (both sides), placed at varied distances.
  const plantAt = (x, z) => {
    const r = nearestOnRoute(x, z);
    return r.dist;
  };
  const trees = [];
  for (let i = 0; i < 1100; i++) {
    const s = rnd() * TOTAL_LENGTH;
    const p = pointAt(s);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 3 + rnd() * 22;
    const x = p.x + p.nx * off * side, z = p.z + p.nz * off * side;
    if (plantAt(x, z) < ROAD_HALF + 2.5) continue;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 8) continue;
    if (Math.hypot(x - CANYON_CENTER.x, z - CANYON_CENTER.z) < 55) continue;
    trees.push({ x, z, kind: rnd() < 0.55 ? 'conifer' : 'broad', h: rr(7, 13), r: rr(1.6, 3) });
  }
  // Dense ring far away so the horizon is never empty
  for (let i = 0; i < 700; i++) {
    const a = rnd() * Math.PI * 2, d = rr(160, 700);
    const x = Math.cos(a) * d + 60, z = Math.sin(a) * d - 40;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 14) continue;
    trees.push({ x, z, kind: rnd() < 0.6 ? 'conifer' : 'broad', h: rr(10, 20), r: rr(2.2, 4) });
  }
  for (const t of trees) {
    const g = t.kind === 'conifer'
      ? conifer(t.h, t.r, rnd() < 0.5)
      : broadleaf(t.h, t.r, rnd() < 0.5 ? MAT.leafLight : MAT.leafMid);
    place(foliage, g, t.x, t.z, rnd() * 6);
    if (t.kind === 'conifer') {
      collider({ type: 'circle', x: t.x, z: t.z, r: 0.9, kind: 'tree', hard: true, group: g });
    } else {
      collider({ type: 'circle', x: t.x, z: t.z, r: 0.7, kind: 'tree', hard: true, group: g });
    }
    wind.push(g);
  }

  // Bushes, hedges and wildflowers near the verge
  for (let i = 0; i < 520; i++) {
    const s = rnd() * TOTAL_LENGTH;
    const p = pointAt(s);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 2 + rnd() * 9;
    const x = p.x + p.nx * off * side, z = p.z + p.nz * off * side;
    if (plantAt(x, z) < ROAD_HALF + 1.5) continue;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 4) continue;
    const r = rr(0.9, 1.6);
    const g = bush(r, rnd() < 0.5 ? MAT.bush : MAT.leafMid);
    place(foliage, g, x, z, rnd() * 6);
    collider({ type: 'circle', x, z, r: r * 0.8, kind: 'bush', hard: false, group: g });
    wind.push(g);
  }
  for (let i = 0; i < 260; i++) {
    const s = rnd() * TOTAL_LENGTH;
    const p = pointAt(s);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 1 + rnd() * 6;
    const x = p.x + p.nx * off * side, z = p.z + p.nz * off * side;
    if (plantAt(x, z) < ROAD_HALF + 1.2) continue;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 4) continue;
    place(foliage, flowers(x, z, 10), x, z, 0);
  }

  // Rocks (solid) along road and in the canyon
  for (let i = 0; i < 180; i++) {
    const s = rnd() * TOTAL_LENGTH;
    const p = pointAt(s);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 1.5 + rnd() * 12;
    const x = p.x + p.nx * off * side, z = p.z + p.nz * off * side;
    if (plantAt(x, z) < ROAD_HALF + 1.2) continue;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 6) continue;
    const r = rr(0.6, 1.5);
    const m = rock(r, rnd() < 0.5 ? MAT.rock : MAT.rockDark);
    place(sceneryGroup, m, x, z, 0, terrainHeight(x, z) + r * 0.25);
    collider({ type: 'circle', x, z, r: r * 0.95, kind: 'rock', hard: true, group: m });
  }
  // Canyon: a cluster of big boulders on the cliffs
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2, d = rr(28, 75);
    const x = CANYON_CENTER.x + Math.cos(a) * d, z = CANYON_CENTER.z + Math.sin(a) * d * 0.6;
    if (plantAt(x, z) < ROAD_HALF + 4) continue;
    const r = rr(2.5, 6);
    const m = rock(r, rnd() < 0.5 ? MAT.rock : MAT.rockDark);
    place(sceneryGroup, m, x, z, 0, terrainHeight(x, z) + r * 0.25);
    collider({ type: 'circle', x, z, r: r * 0.9, kind: 'rock', hard: true, group: m });
  }

  // Reeds around the lake
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2, d = LAKE.r + rr(-2, 4);
    const x = LAKE.x + Math.cos(a) * d, z = LAKE.z + Math.sin(a) * d;
    const g = reeds(x, z, 8);
    foliage.add(g);
    wind.push(g);
  }

  // Fences and walls along fields near the route
  for (let i = 0; i < 16; i++) {
    const s = rnd() * TOTAL_LENGTH * 0.9;
    const p = pointAt(s);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 4.5;
    const x0 = p.x + p.nx * off * side, z0 = p.z + p.nz * off * side;
    const x1 = x0 + p.tx * 30, z1 = z0 + p.tz * 30;
    const f = fenceRun(x0, z0, x1, z1, 10);
    sceneryGroup.add(f);
    for (let k = 0; k < 10; k++) {
      const t = k / 9;
      const xx = x0 + (x1 - x0) * t, zz = z0 + (z1 - z0) * t;
      collider({ type: 'circle', x: xx, z: zz, r: 0.18, kind: 'fence', hard: false, group: null });
    }
  }
  for (let i = 0; i < 6; i++) {
    const s = rnd() * TOTAL_LENGTH * 0.9;
    const p = pointAt(s);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 3;
    const x0 = p.x + p.nx * off * side, z0 = p.z + p.nz * off * side;
    const x1 = x0 + p.tx * 18, z1 = z0 + p.tz * 18;
    sceneryGroup.add(stoneWall(x0, z0, x1, z1));
    const hw = new THREE.Vector2(x1 - x0, z1 - z0);
    collider({ type: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: hw.length() / 2, hd: 0.3, rot: -Math.atan2(hw.y, hw.x), kind: 'wall', hard: true, group: null });
  }
  // Hedges along a few stretches
  for (let i = 0; i < 6; i++) {
    const s = rnd() * TOTAL_LENGTH * 0.85;
    const p = pointAt(s);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 1.6;
    const x0 = p.x + p.nx * off * side, z0 = p.z + p.nz * off * side;
    const x1 = x0 + p.tx * 22, z1 = z0 + p.tz * 22;
    sceneryGroup.add(hedge(x0, z0, x1, z1));
    const hw = new THREE.Vector2(x1 - x0, z1 - z0);
    collider({ type: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: hw.length() / 2, hd: 0.7, rot: -Math.atan2(hw.y, hw.x), kind: 'hedge', hard: false, group: null });
  }

  // Hay bales in farmland (between 25% and 60% of the course)
  for (let i = 0; i < 26; i++) {
    const s = TOTAL_LENGTH * (0.25 + rnd() * 0.35);
    const p = pointAt(s);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 4 + rnd() * 6;
    const x = p.x + p.nx * off * side, z = p.z + p.nz * off * side;
    if (plantAt(x, z) < ROAD_HALF + 2) continue;
    const g = hayBale(x, z, rnd() * 6);
    g.position.set(x, terrainHeight(x, z), z);
    g.rotation.y = rnd() * 6;
    sceneryGroup.add(g);
    collider({ type: 'circle', x, z, r: 1.1, kind: 'hay', hard: false, group: g, breakable: true });
  }

  // Village (half-timbered houses, barns, church) around s = 0.12..0.2 of the course
  const villageS = TOTAL_LENGTH * 0.46;
  const vp = pointAt(villageS);
  for (let i = 0; i < 9; i++) {
    const off = (i % 2 ? 1 : -1) * (ROAD_HALF + 7 + Math.floor(i / 2) * 6.5);
    const along = (Math.floor(i / 2) - 1.5) * 9;
    const x = vp.x + vp.nx * off + vp.tx * along;
    const z = vp.z + vp.nz * off + vp.tz * along;
    const rot = Math.atan2(vp.tx, vp.tz) + (i % 2 ? 0 : Math.PI);
    const g = house(6 + rnd() * 2, 5 + rnd() * 2, 4, i % 3 === 0 ? MAT.roofSlate : MAT.roofTile, rot);
    g.position.set(x, terrainHeight(x, z), z);
    sceneryGroup.add(g);
    collider({ type: 'box', x, z, hw: 4.2, hd: 3.4, rot, kind: 'building', hard: true, group: g });
  }
  {
    const cx = vp.x + vp.nx * (ROAD_HALF + 13), cz = vp.z + vp.nz * (ROAD_HALF + 13);
    const c = church(cx, cz, Math.atan2(vp.tx, vp.tz));
    sceneryGroup.add(c);
    collider({ type: 'box', x: cx, z: cz, hw: 4.2, hd: 8.2, rot: Math.atan2(vp.tx, vp.tz), kind: 'building', hard: true, group: c });
  }
  // Barns and silos in the farmland
  for (let i = 0; i < 4; i++) {
    const s = TOTAL_LENGTH * (0.1 + i * 0.09);
    const p = pointAt(s);
    const side = i % 2 ? 1 : -1;
    const off = ROAD_HALF + 18;
    const x = p.x + p.nx * off * side, z = p.z + p.nz * off * side;
    const g = barn(10, 7, 5, Math.atan2(p.tx, p.tz));
    g.position.set(x, terrainHeight(x, z), z);
    sceneryGroup.add(g);
    collider({ type: 'box', x, z, hw: 5.6, hd: 4, rot: Math.atan2(p.tx, p.tz), kind: 'building', hard: true, group: g });
    const sx = x + p.nx * side * 9, sz = z + p.nz * side * 9;
    const sl = silo(2.2, 12);
    sl.position.set(sx, terrainHeight(sx, sz), sz);
    sceneryGroup.add(sl);
    collider({ type: 'circle', x: sx, z: sz, r: 2.2, kind: 'building', hard: true, group: sl });
  }

  // Utility poles and wires along the route
  const poles = [];
  for (let s = 40; s < TOTAL_LENGTH - 40; s += 70) {
    const p = pointAt(s);
    const x = p.x + p.nx * (ROAD_HALF + 1.6), z = p.z + p.nz * (ROAD_HALF + 1.6);
    const g = utilityPole(x, z, Math.atan2(p.tx, p.tz));
    sceneryGroup.add(g);
    poles.push({ x, z, y: terrainHeight(x, z) + 7.3 });
    collider({ type: 'circle', x, z, r: 0.2, kind: 'pole', hard: true, group: g });
  }
  for (let i = 1; i < poles.length; i++) {
    const a = poles[i - 1], b = poles[i];
    const pts = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * 0.5, a.z + (b.z - a.z) * t));
    }
    sceneryGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), MAT.wire));
  }

  // Reflector posts along the verge
  for (let s = 20; s < TOTAL_LENGTH - 20; s += 30) {
    const p = pointAt(s);
    const x = p.x + p.nx * (ROAD_HALF + 0.6), z = p.z + p.nz * (ROAD_HALF + 0.6);
    const g = reflector(x, z);
    sceneryGroup.add(g);
    collider({ type: 'circle', x, z, r: 0.14, kind: 'post', hard: false, group: g, breakable: true });
  }

  // Lake: jetty, boats, reeds
  const lakeShoreX = LAKE.x - LAKE.r * 0.7, lakeShoreZ = LAKE.z - LAKE.r * 0.7;
  sceneryGroup.add(jetty(lakeShoreX, lakeShoreZ, Math.PI * 0.25));
  sceneryGroup.add(boat(LAKE.x + 30, LAKE.z - 40, 0.4, MAT.boatRed));
  sceneryGroup.add(boat(LAKE.x - 40, LAKE.z + 20, 2.0, MAT.boatWhite));

  // Route end: a belvedere overlook and barrier at the finish, with an open vista.
  const fin = pointAt(TOTAL_LENGTH);
  const bx = fin.x, bz = fin.z;
  const finGroup = new THREE.Group();
  // Stone terrace
  const terr = new THREE.Mesh(new THREE.BoxGeometry(14, 0.6, 10), MAT.wallStone);
  terr.position.set(bx + fin.nx * 7, roadHeight(TOTAL_LENGTH) + 0.3, bz + fin.nz * 7);
  terr.rotation.y = Math.atan2(fin.tx, fin.tz);
  finGroup.add(terr);
  // Belvedere: roof on four columns
  const bel = new THREE.Group();
  for (const [dx, dz] of [[-3, -2], [3, -2], [-3, 2], [3, 2]]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 3.2, 8), MAT.white);
    col.position.set(dx, 1.6, dz); bel.add(col);
  }
  const bRoof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 1.6, 4), MAT.roofTile);
  bRoof.rotation.y = Math.PI / 4; bRoof.position.y = 3.8; bel.add(bRoof);
  bel.position.set(bx + fin.nx * 7, roadHeight(TOTAL_LENGTH) + 0.6, bz + fin.nz * 7);
  bel.rotation.y = Math.atan2(fin.tx, fin.tz);
  finGroup.add(bel);
  // Finish arch (two posts and banner)
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.5, 0.3), MAT.white);
    post.position.set(bx + fin.nx * (ROAD_HALF + 1.2) * side, roadHeight(TOTAL_LENGTH) + 2.25, bz + fin.nz * (ROAD_HALF + 1.2) * side);
    finGroup.add(post);
  }
  const banner = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.9, (ROAD_HALF + 1.2) * 2), MAT.stripeY);
  banner.position.set(bx, roadHeight(TOTAL_LENGTH) + 4.3, bz);
  banner.rotation.y = Math.atan2(fin.tx, fin.tz);
  finGroup.add(banner);
  // Barrier across the road beyond the finish (red/white stripes)
  const bar = new THREE.Mesh(new THREE.BoxGeometry((ROAD_HALF + 2) * 2, 0.9, 0.4), MAT.barrier);
  bar.position.set(bx + fin.tx * 9, roadHeight(TOTAL_LENGTH) + 0.5, bz + fin.tz * 9);
  bar.rotation.y = Math.atan2(fin.tx, fin.tz) + Math.PI / 2;
  finGroup.add(bar);
  scene.add(finGroup);
  // The barrier collides with the car (hard end-of-course)
  collider({ type: 'box', x: bx + fin.tx * 9, z: bz + fin.tz * 9, hw: ROAD_HALF + 2, hd: 0.3, rot: Math.atan2(fin.tx, fin.tz) + Math.PI / 2, kind: 'barrier', hard: true, group: bar });

  // Distant hills and a wider landscape beyond the finish: extra trees.
  for (let i = 0; i < 160; i++) {
    const a = Math.atan2(fin.tz, fin.tx) + rr(-1.2, 1.2);
    const d = rr(60, 260);
    const x = bx + Math.cos(a) * d, z = bz + Math.sin(a) * d;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 10) continue;
    const g = conifer(rr(8, 14), rr(2, 3), rnd() < 0.5);
    place(foliage, g, x, z, rnd() * 6);
    wind.push(g);
  }

  // Lamps are not needed; add a few wildflower patches near the overlook
  for (let i = 0; i < 12; i++) place(foliage, flowers(bx + rr(-12, 12), bz + rr(-12, 12), 8), bx + rr(-12, 12), bz + rr(-12, 12), 0);

  // Gentle fog / canopy overlay is handled by Three fog.
  return { sky, foliage, wind, water, sceneryGroup };
}

// Wind animation: sway meshes gently.
export function animateWorld(world, t, dt) {
  const { sky, wind } = world;
  for (const g of wind) {
    const ph = (g.position.x + g.position.z) * 0.13;
    g.rotation.z = Math.sin(t * 1.3 + ph) * 0.02;
    g.rotation.x = Math.cos(t * 0.9 + ph) * 0.015;
  }
  for (const c of sky.clouds.children) {
    c.position.x += c.userData.drift * dt;
    if (c.position.x > 1800) c.position.x = -1800;
  }
  void fbm;
}
