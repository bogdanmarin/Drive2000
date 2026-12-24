import * as THREE from 'three';

// ---------- Deterministic random ----------
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Route definition ----------
// Control points along the route (x, z). Start near origin, finish at a lake overlook.
const CTRL = [
  [0, 0], [40, -10], [110, -20], [190, -10], [250, 30], [300, 90],
  [330, 170], [300, 250], [240, 300], [180, 320], [120, 300], [70, 340],
  [40, 410], [100, 470], [180, 480], [260, 520], [330, 500], [400, 460],
  [470, 430], [540, 450], [600, 510], [640, 590], [620, 670], [560, 720],
  [500, 740], [440, 800], [400, 880], [330, 920], [260, 900], [210, 940],
  [180, 1010], [200, 1080],
];

const SAMPLES = 1600;

export class Route {
  constructor() {
    const pts = CTRL.map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    this.length = this.curve.getLength();
    this.pts = this.curve.getSpacedPoints(SAMPLES);
    this.tangents = [];
    this.normals = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const t = this.curve.getTangentAt(i / SAMPLES).setY(0).normalize();
      this.tangents.push(t);
      this.normals.push(new THREE.Vector3(-t.z, 0, t.x));
    }
    this.half = 4.2; // road half-width
    // Road height follows terrain: sampled from heightAt with corridor blend
    for (let i = 0; i <= SAMPLES; i++) {
      const p = this.pts[i];
      p.y = this.heightAt(p.x, p.z);
    }
  }

  // Height map: smooth rolling terrain, with a gorge and lake valley.
  heightAt(x, z) {
    let h = 0;
    h += Math.sin(x * 0.011 + 1.3) * 6 + Math.cos(z * 0.013 - 0.4) * 6;
    h += Math.sin((x + z) * 0.027) * 2.5;
    h += Math.sin(x * 0.05) * Math.cos(z * 0.047) * 1.8;
    // gorge region around route index ~0.45-0.6 handled via corridor blend
    // lake basin near the finish (around z ~ 1000, x ~ 200)
    const lx = x - 60, lz = z - 1000;
    const ld = Math.hypot(lx * 0.8, lz * 1.1);
    if (ld < 110) {
      const t = 1 - ld / 110;
      h -= t * t * 9;
    }
    return h;
  }

  // Nearest route sample info for a world point.
  nearest(x, z, hint = 0) {
    let best = hint, bd = Infinity;
    const lo = Math.max(0, hint - 60), hi = Math.min(SAMPLES, hint + 60);
    for (let i = lo; i <= hi; i++) {
      const p = this.pts[i];
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    if (hint === -1) {
      for (let i = 0; i <= SAMPLES; i++) {
        const p = this.pts[i];
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
    }
    const p = this.pts[best];
    const tg = this.tangents[best];
    const dx = x - p.x, dz = z - p.z;
    const lateral = dx * (-tg.z) + dz * tg.x; // signed lateral offset
    return { idx: best, dist: Math.sqrt(bd), lateral, progress: best / SAMPLES };
  }

  // Distance along route (metres) for sample index
  distAt(i) {
    return (i / SAMPLES) * this.length;
  }

  // Section name by progress 0..1
  sectionAt(p) {
    if (p < 0.12) return 'Forest Lane';
    if (p < 0.26) return 'Farmland Straights';
    if (p < 0.38) return 'Village of Saint-Aubin';
    if (p < 0.52) return 'Hill Sweepers';
    if (p < 0.66) return 'Rocky Gorge';
    if (p < 0.82) return 'Pine Descent';
    return 'Lake Valley Finale';
  }

  // Region type for ambience
  regionAt(p) {
    if (p < 0.12) return 'forest';
    if (p < 0.26) return 'farm';
    if (p < 0.38) return 'village';
    if (p < 0.52) return 'farm';
    if (p < 0.66) return 'canyon';
    if (p < 0.82) return 'forest';
    return 'lake';
  }
}

// ---------- Scenery building ----------
// Returns { group, colliders[] }. colliders: {x,z,r,type,h,...}
export function buildWorld(scene, route) {
  const group = new THREE.Group();
  scene.add(group);
  const colliders = [];
  const rnd = rng(1337);

  // --- Terrain (per-vertex coloured, follows road via blend) ---
  const TW = 1400, TD = 1400, TSEG = 110;
  const cx = 300, cz = 520; // terrain centre
  const tg = new THREE.PlaneGeometry(TW, TD, TSEG, TSEG);
  tg.rotateX(-Math.PI / 2);
  const pos = tg.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const cGrass1 = new THREE.Color('#5d8f3a');
  const cGrass2 = new THREE.Color('#79a94a');
  const cFarm = new THREE.Color('#9bb35a');
  const cWood = new THREE.Color('#4f7a36');
  const cRock = new THREE.Color('#8a7f6e');
  const cWater = new THREE.Color('#2c6f8e');
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
    const h = route.heightAt(x, z);
    // road corridor flattening: carve road bed toward route height
    const rn = route.nearest(x, z, -1);
    const blend = THREE.MathUtils.smoothstep(rn.dist, route.half + 2, route.half + 14);
    const roadH = route.pts[rn.idx].y;
    const hh = THREE.MathUtils.lerp(0, h, blend);
    pos.setXYZ(i, x - cx, hh, z - cz);
    // colour
    const n = rnd();
    tmp.copy(cGrass1).lerp(cGrass2, n * 0.7 + 0.15);
    if (rn.dist < 40 && (Math.sin(x * 0.02) > 0.3)) tmp.lerp(cFarm, 0.6);
    if (hh < -4) tmp.lerp(cWater, 0.8);
    if (rn.progress > 0.52 && rn.progress < 0.66 && rn.dist < 60) tmp.lerp(cRock, 0.45);
    if (rn.progress > 0.12 && rn.progress < 0.26 && rn.dist < 40) tmp.lerp(cWood, 0.3);
    col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  tg.translate(cx, 0, cz);
  tg.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const terrain = new THREE.Mesh(tg, terrainMat);
  terrain.receiveShadow = true;
  group.add(terrain);

  // --- Road ribbon ---
  group.add(buildRoad(route));

  // --- Lake water ---
  const lake = new THREE.Mesh(
    new THREE.CircleGeometry(104, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#2f7fa3', roughness: 0.15, metalness: 0.25, transparent: true, opacity: 0.93 })
  );
  lake.position.set(60, -3.2, 1000);
  lake.receiveShadow = true;
  group.add(lake);

  // --- Scenery placement along route ---
  const placeAt = (i, side, offset) => {
    const p = route.pts[i];
    const n = route.normals[i];
    const x = p.x + n.x * side * offset;
    const z = p.z + n.z * side * offset;
    return { x, z, y: route.heightAt(x, z) };
  };

  const trees = [];
  const addTree = (x, z, y, scale, kind) => {
    const g = makeTree(kind, rnd, scale);
    g.position.set(x, y, z);
    g.rotation.y = rnd() * Math.PI * 2;
    group.add(g);
    colliders.push({ x, z, r: 0.7 * scale, type: 'tree', y, h: 6 * scale, soft: true });
  };

  // Forest / farmland / village / canyon / lake scenery along the route
  for (let i = 0; i <= SAMPLES; i += 2) {
    const prog = i / SAMPLES;
    const region = route.regionAt(prog);
    for (const side of [-1, 1]) {
      const r = rnd();
      // off-road scenery at varied distances
      const off = 7.2 + rnd() * 14;
      const pl = placeAt(i, side, off);
      if (region === 'forest' || region === 'lake') {
        if (r < 0.45) addTree(pl.x, pl.z, pl.y, 0.9 + rnd() * 0.9, rnd() < 0.5 ? 'conifer' : 'broadleaf');
        else if (r < 0.6) addBush(group, pl.x, pl.z, pl.y, rnd, colliders);
      } else if (region === 'farm') {
        if (r < 0.14) addTree(pl.x, pl.z, pl.y, 0.9 + rnd() * 0.5, 'broadleaf');
        else if (r < 0.3) addHedge(group, placeAt(i, side, 6.5), rnd, colliders, route);
        else if (r < 0.36) addHayBale(group, pl.x, pl.z, pl.y, rnd, colliders);
      } else if (region === 'village') {
        if (r < 0.2) addTree(pl.x, pl.z, pl.y, 0.8 + rnd() * 0.4, 'broadleaf');
        else if (r < 0.28) addBush(group, pl.x, pl.z, pl.y, rnd, colliders);
      } else if (region === 'canyon') {
        if (r < 0.2) addRock(group, pl.x, pl.z, pl.y, 1 + rnd() * 2.2, rnd, colliders);
        else if (r < 0.28) addTree(pl.x, pl.z, pl.y, 0.6 + rnd() * 0.5, 'conifer');
      }
      // reflector posts / poles along route
      if (i % 40 === 0) addPost(group, placeAt(i, side, 5.6), colliders);
    }
  }

  // Extra forest on the approach so the start looks enclosed
  for (let k = 0; k < 40; k++) {
    const i = Math.floor(rnd() * 400);
    const side = rnd() < 0.5 ? -1 : 1;
    const pl = placeAt(i, side, 9 + rnd() * 18);
    addTree(pl.x, pl.z, pl.y, 1 + rnd(), rnd() < 0.6 ? 'conifer' : 'broadleaf');
  }

  // Village buildings
  const vI = Math.floor(0.34 * SAMPLES);
  for (let k = 0; k < 9; k++) {
    const i = vI + Math.floor((k - 4) * 12);
    const side = k % 2 === 0 ? -1 : 1;
    const pl = placeAt(i, side, 14 + (k % 3) * 2);
    addHouse(group, pl.x, pl.z, pl.y, rnd, colliders, route);
  }
  // Church with spire
  {
    const pl = placeAt(vI + 2, -1, 26);
    addChurch(group, pl.x, pl.z, pl.y, colliders);
  }
  // Barns
  for (const f of [0.22, 0.31]) {
    const pl = placeAt(Math.floor(f * SAMPLES), 1, 18);
    addBarn(group, pl.x, pl.z, pl.y, rnd, colliders);
  }
  // Silos
  {
    const pl = placeAt(Math.floor(0.18 * SAMPLES), -1, 19);
    addSilo(group, pl.x, pl.z, pl.y, colliders);
  }

  // Stone walls / fences along farmland
  for (let i = Math.floor(0.14 * SAMPLES); i < Math.floor(0.26 * SAMPLES); i += 3) {
    if (i % 9 === 0) {
      const pl = placeAt(i, 1, 6.2);
      addFence(group, pl, route, i, rnd, colliders);
    }
  }

  // Lakeside jetty and boats near the finish
  addJetty(group, colliders, route);
  addOverlook(group, colliders, route);

  // Utility poles + wires through the farmland
  for (let i = Math.floor(0.14 * SAMPLES); i < Math.floor(0.52 * SAMPLES); i += 30) {
    const side = 1;
    const a = placeAt(i, side, 9);
    const b = placeAt(i + 30, side, 9);
    addPoleAndWire(group, a, b, colliders);
  }

  // Finish-end barrier: a row of rails across the route beyond finish (visual only)
  // Scenery beyond the finish: distant mountain/forest backdrop ring
  addBackdrop(group, rnd);

  // Sky dome + fog handled by main

  return { group, colliders, terrain };
}

// ---------- Road ----------
function buildRoad(route) {
  const g = new THREE.Group();
  const verts = [], uvs = [], idx = [];
  const colsv = [];
  const half = route.half;
  const shoulder = 2.2;
  // Asphalt ribbon
  for (let i = 0; i <= SAMPLES; i++) {
    const p = route.pts[i];
    const n = route.normals[i];
    const y = route.heightAt(p.x, p.z) + 0.05;
    const tOff = (i / SAMPLES) * route.length * 0.2;
    verts.push(p.x - n.x * half, y, p.z - n.z * half);
    verts.push(p.x + n.x * half, y, p.z + n.z * half);
    uvs.push(0, tOff, 1, tOff);
    if (i < SAMPLES) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const asphaltTex = makeAsphaltTexture();
  const road = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.85, metalness: 0.02 }));
  road.receiveShadow = true;
  g.add(road);

  // Shoulders (lighter gravel strip) and edge lines
  const shV = [], shI = [];
  const lineV = [], lineI = [];
  const cLine = 0.12;
  const addStrip = (arr, idxArr, off0, off1, y0) => {
    const base = arr.length / 3;
    for (let i = 0; i <= SAMPLES; i++) {
      const p = route.pts[i], n = route.normals[i];
      const y = route.heightAt(p.x, p.z) + y0;
      arr.push(p.x + n.x * off0, y, p.z + n.z * off0);
      arr.push(p.x + n.x * off1, y, p.z + n.z * off1);
      if (i < SAMPLES) {
        const a = base + i * 2;
        idxArr.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
  };
  // left/right shoulder strips
  addStrip(shV, shI, half, half + shoulder, 0.03);
  addStrip(shV, shI, -half - shoulder, -half, 0.03);
  // edge lines (white) on each side
  addStrip(lineV, lineI, half - 0.45, half - 0.2, 0.08);
  addStrip(lineV, lineI, -half + 0.2, -half + 0.45, 0.08);
  const shGeo = new THREE.BufferGeometry();
  shGeo.setAttribute('position', new THREE.Float32BufferAttribute(shV, 3));
  shGeo.setIndex(shI);
  shGeo.computeVertexNormals();
  g.add(new THREE.Mesh(shGeo, new THREE.MeshStandardMaterial({ color: '#8c8270', roughness: 1 })));
  const lnGeo = new THREE.BufferGeometry();
  lnGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineV, 3));
  lnGeo.setIndex(lineI);
  lnGeo.computeVertexNormals();
  const lines = new THREE.Mesh(lnGeo, new THREE.MeshStandardMaterial({ color: '#eeeeea', roughness: 0.6, emissive: '#222', emissiveIntensity: 0.1 }));
  g.add(lines);

  // Centre dashed line
  const dashV = [], dashI = [];
  for (let i = 0; i <= SAMPLES; i += 6) {
    const p = route.pts[i], n = route.normals[i];
    const y = route.heightAt(p.x, p.z) + 0.085;
    const base = dashV.length / 3;
    const w = 0.12;
    const nx = n.x * w, nz = n.z * w;
    dashV.push(p.x - nx, y, p.z - nz, p.x + nx, y, p.z + nz);
    const q = route.pts[Math.min(SAMPLES, i + 3)];
    const y2 = route.heightAt(q.x, q.z) + 0.085;
    dashV.push(q.x - nx, y2, q.z - nz, q.x + nx, y2, q.z + nz);
    dashI.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.Float32BufferAttribute(dashV, 3));
  dGeo.setIndex(dashI);
  dGeo.computeVertexNormals();
  g.add(new THREE.Mesh(dGeo, new THREE.MeshStandardMaterial({ color: '#f1e9b8', roughness: 0.7 })));

  // Reflector posts already added as scenery; finish line stripe at route end
  const fp = route.pts[SAMPLES], fn = route.normals[SAMPLES], ft = route.tangents[SAMPLES];
  const finGeo = new THREE.PlaneGeometry(half * 2, 1.4);
  const fin = new THREE.Mesh(finGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  fin.rotation.x = -Math.PI / 2;
  fin.rotation.z = -Math.atan2(ft.x, ft.z) + Math.PI;
  fin.position.set(fp.x, route.heightAt(fp.x, fp.z) + 0.1, fp.z);
  fin.lookAt(fp.x + ft.x, fp.y, fp.z + ft.z);
  g.add(fin);
  return g;
}

function makeAsphaltTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#4b4f52';
  x.fillRect(0, 0, 256, 256);
  const r = rng(99);
  for (let i = 0; i < 2600; i++) {
    const v = 50 + Math.floor(r() * 50);
    x.fillStyle = `rgba(${v},${v},${v + 2},0.55)`;
    x.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 60);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- Scenery makers ----------
const mat = (color, rough = 0.9, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });

function makeTree(kind, rnd, s) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.32 * s, 3.2 * s, 8), mat('#5a3d24'));
  trunk.position.y = 1.6 * s;
  trunk.castShadow = true;
  g.add(trunk);
  if (kind === 'conifer') {
    const greens = ['#1f4a2a', '#2a5c33', '#173d22'];
    for (let k = 0; k < 4; k++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry((2.1 - k * 0.38) * s, 2.6 * s, 9), mat(greens[k % 3], 0.85));
      cone.position.y = (2.6 + k * 1.5) * s;
      cone.castShadow = true;
      g.add(cone);
    }
  } else {
    const greens = ['#3f7a34', '#4f8a3e', '#356b2c'];
    for (let k = 0; k < 3; k++) {
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry((1.8 - k * 0.15) * s, 1), mat(greens[k % 3], 0.8));
      ball.position.set((rnd() - 0.5) * 0.8 * s, (4 + k * 0.7) * s, (rnd() - 0.5) * 0.8 * s);
      ball.castShadow = true;
      g.add(ball);
    }
  }
  return g;
}

function addBush(group, x, z, y, rnd, colliders) {
  const g = new THREE.Group();
  const s = 0.6 + rnd() * 0.5;
  for (let k = 0; k < 3; k++) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(s * (0.8 + rnd() * 0.4), 1), mat(['#3d7a32', '#4a8c3a', '#2f6328'][k], 0.9));
    b.position.set((rnd() - 0.5) * s, s * 0.7, (rnd() - 0.5) * s);
    b.castShadow = true;
    g.add(b);
  }
  g.position.set(x, y, z);
  group.add(g);
  colliders.push({ x, z, r: s * 0.9, type: 'bush', y, soft: true });
}

function addRock(group, x, z, y, s, rnd, colliders) {
  const geo = new THREE.DodecahedronGeometry(s, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.8 + rnd() * 0.35;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat('#8a8176', 0.95));
  m.position.set(x, y + s * 0.2, z);
  m.rotation.set(rnd(), rnd() * 3, rnd());
  m.castShadow = true;
  m.receiveShadow = true;
  group.add(m);
  colliders.push({ x, z, r: s * 0.9, type: 'rock', y, hard: true });
}

function addHedge(group, pl, rnd, colliders, route) {
  const len = 14;
  const g = new THREE.Mesh(new THREE.BoxGeometry(len, 1.8, 1.4), mat('#2f6a2a', 0.95));
  g.position.set(pl.x, pl.y + 0.9, pl.z);
  g.castShadow = true;
  group.add(g);
  const rr = Math.atan2(route.tangents[0].z, route.tangents[0].x);
  g.rotation.y = rr;
  colliders.push({ x: pl.x, z: pl.z, r: 1.2, type: 'hedge', y: pl.y, soft: true, hard: false });
}

function addHayBale(group, x, z, y, rnd, colliders) {
  for (let k = 0; k < 2; k++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.5, 14), mat('#d9b35a', 0.95));
    b.rotation.z = Math.PI / 2;
    b.rotation.y = rnd() * 3;
    b.position.set(x + k * 1.4 - 0.7, y + 0.9, z + (rnd() - 0.5) * 0.5);
    b.castShadow = true;
    group.add(b);
  }
  colliders.push({ x, z, r: 1.4, type: 'hay', y, soft: true, breakable: true });
}

function addPost(group, pl, colliders) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.4, 6), mat('#e2e2e2', 0.6));
  post.position.y = 0.7;
  g.add(post);
  const refl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.05), mat('#d33a2a', 0.3, { emissive: '#3a0a06', emissiveIntensity: 0.4 }));
  refl.position.set(0, 1.25, 0.08);
  g.add(refl);
  g.position.set(pl.x, pl.y, pl.z);
  group.add(g);
  colliders.push({ x: pl.x, z: pl.z, r: 0.25, type: 'post', y: pl.y, breakable: true, hard: false });
}

function addHouse(group, x, z, y, rnd, colliders, route) {
  const g = new THREE.Group();
  const w = 6 + rnd() * 2, d = 5 + rnd() * 1.5, h = 3.6;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(['#e8dcc0', '#d9c6a0', '#efe6d0'][Math.floor(rnd() * 3)], 0.9));
  wall.position.y = h / 2;
  wall.castShadow = true; wall.receiveShadow = true;
  g.add(wall);
  // half-timber beams
  const beamMat = mat('#4a2e1a', 0.8);
  for (let k = -1; k <= 1; k++) {
    const bm = new THREE.Mesh(new THREE.BoxGeometry(0.18, h, 0.05), beamMat);
    bm.position.set(k * w * 0.35, h / 2, d / 2 + 0.03);
    g.add(bm);
    const bm2 = bm.clone(); bm2.position.z = -d / 2 - 0.03; g.add(bm2);
  }
  const hb = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.2, 0.2), beamMat);
  hb.position.set(0, h * 0.6, d / 2 + 0.04); g.add(hb);
  // roof (pitched, two slopes)
  const roofGeo = new THREE.BufferGeometry();
  const hw = w / 2 + 0.6, rh = 2.4, rd = d / 2 + 0.6;
  const rv = new Float32Array([
    -hw, h, -rd, hw, h, -rd, 0, h + rh, -rd,
    -hw, h, rd, 0, h + rh, rd, hw, h, rd,
    -hw, h, -rd, 0, h + rh, -rd, 0, h + rh, rd,
    -hw, h, -rd, 0, h + rh, rd, -hw, h, rd,
    hw, h, -rd, hw, h, rd, 0, h + rh, rd,
    hw, h, -rd, 0, h + rh, rd, 0, h + rh, -rd,
  ]);
  roofGeo.setAttribute('position', new THREE.BufferAttribute(rv, 3));
  roofGeo.computeVertexNormals();
  const roof = new THREE.Mesh(roofGeo, mat('#6b3a26', 0.8, { side: THREE.DoubleSide }));
  roof.castShadow = true;
  g.add(roof);
  // door & windows
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2, 0.06), mat('#5a3320', 0.7));
  door.position.set(w * 0.2, 1, d / 2 + 0.04);
  g.add(door);
  const win = new THREE.Mesh(new THREE.BoxGeometry(1, 0.9, 0.06), mat('#3e5d6e', 0.2, { emissive: '#0d1b24', emissiveIntensity: 0.2 }));
  win.position.set(-w * 0.25, 2.1, d / 2 + 0.04);
  g.add(win);
  g.position.set(x, y, z);
  g.rotation.y = Math.atan2(route.tangents[0].x, route.tangents[0].z);
  group.add(g);
  colliders.push({ x, z, r: Math.max(w, d) * 0.55, type: 'house', y, hard: true });
}

function addChurch(group, x, z, y, colliders) {
  const g = new THREE.Group();
  const nave = new THREE.Mesh(new THREE.BoxGeometry(6, 5, 12), mat('#ece3cf', 0.9));
  nave.position.y = 2.5; nave.castShadow = true; g.add(nave);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.4, 12.6), mat('#4e3426', 0.8));
  roof.position.y = 5.2; g.add(roof);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(3, 6, 3), mat('#e5dac4', 0.9));
  tower.position.set(0, 8, -6.4); tower.castShadow = true; g.add(tower);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(2.1, 6, 4), mat('#50606a', 0.6));
  spire.position.set(0, 14, -6.4); spire.rotation.y = Math.PI / 4; spire.castShadow = true; g.add(spire);
  g.position.set(x, y, z);
  group.add(g);
  colliders.push({ x, z, r: 4.5, type: 'church', y, hard: true });
}

function addBarn(group, x, z, y, rnd, colliders) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 6), mat('#8b3a2c', 0.9));
  b.position.y = 2.5; b.castShadow = true; g.add(b);
  const rg = new THREE.BufferGeometry();
  const rv = new Float32Array([
    -5.4, 5, -3.4, 5.4, 5, -3.4, 0, 7.8, -3.4,
    -5.4, 5, 3.4, 0, 7.8, 3.4, 5.4, 5, 3.4,
    -5.4, 5, -3.4, 0, 7.8, -3.4, 0, 7.8, 3.4,
    -5.4, 5, -3.4, 0, 7.8, 3.4, -5.4, 5, 3.4,
    5.4, 5, -3.4, 5.4, 5, 3.4, 0, 7.8, 3.4,
    5.4, 5, -3.4, 0, 7.8, 3.4, 0, 7.8, -3.4,
  ]);
  rg.setAttribute('position', new THREE.BufferAttribute(rv, 3));
  rg.computeVertexNormals();
  const roof = new THREE.Mesh(rg, mat('#3d3d40', 0.7, { side: THREE.DoubleSide }));
  roof.castShadow = true; g.add(roof);
  g.position.set(x, y, z);
  g.rotation.y = rnd() * 0.4;
  group.add(g);
  colliders.push({ x, z, r: 5.2, type: 'barn', y, hard: true });
}

function addSilo(group, x, z, y, colliders) {
  const g = new THREE.Group();
  for (let k = 0; k < 2; k++) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 10, 16), mat('#c9ccd0', 0.4, { metalness: 0.4 }));
    s.position.set(k * 5 - 2.5, 5, 0); s.castShadow = true; g.add(s);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(2.4, 2.5, 16), mat('#7a8088', 0.5));
    cap.position.set(k * 5 - 2.5, 11.2, 0); g.add(cap);
  }
  g.position.set(x, y, z);
  group.add(g);
  colliders.push({ x, z, r: 4.6, type: 'silo', y, hard: true });
}

function addFence(group, pl, route, i, rnd, colliders) {
  const g = new THREE.Group();
  const t = route.tangents[i];
  for (let k = 0; k < 3; k++) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.2, 0.14), mat('#7a5a3a', 0.9));
    post.position.set(k * 3 - 3, 0.6, 0);
    post.castShadow = true;
    g.add(post);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.1, 0.1), mat('#8a6a48', 0.9));
  rail.position.y = 0.95; g.add(rail);
  rail.position.y = 0.95;
  const rail2 = rail.clone(); rail2.position.y = 0.5; g.add(rail2);
  g.position.set(pl.x, pl.y, pl.z);
  g.rotation.y = Math.atan2(t.x, t.z);
  group.add(g);
  colliders.push({ x: pl.x, z: pl.z, r: 3.2, type: 'fence', y: pl.y, breakable: true, hard: false });
}

function addPoleAndWire(group, a, b, colliders) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 7, 8), mat('#6b4c2e', 0.9));
  pole.position.set(a.x, a.y + 3.5, a.z); pole.castShadow = true; group.add(pole);
  const pole2 = pole.clone(); pole2.position.set(b.x, b.y + 3.5, b.z); group.add(pole2);
  const wireMat = new THREE.LineBasicMaterial({ color: '#202020' });
  const pts = [];
  for (let s = 0; s <= 10; s++) {
    const t = s / 10;
    const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    const y = a.y + 6.8 - Math.sin(t * Math.PI) * 0.6;
    pts.push(new THREE.Vector3(x, y, z));
  }
  group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
  colliders.push({ x: a.x, z: a.z, r: 0.35, type: 'pole', y: a.y, hard: true });
}

function addJetty(group, colliders, route) {
  const jx = 60 + 0, jz = 1000 - 104 + 4;
  const y = -3.2;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3, 0.25, 24), mat('#8a6a48', 0.9));
  deck.position.set(jx, y + 0.1, jz - 10); deck.castShadow = true; group.add(deck);
  for (let k = 0; k < 6; k++) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 3, 6), mat('#5a4028', 0.9));
    p.position.set(jx + (k % 2 ? 1.2 : -1.2), y - 1.2, jz - 20 + Math.floor(k / 2) * 9);
    group.add(p);
  }
  // Boat (moored)
  const boat = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 5), mat('#e8e0c8', 0.6));
  boat.position.set(jx + 6, y + 0.1, jz - 6); group.add(boat);
}

function addOverlook(group, colliders, route) {
  // Belvedere at the lake overlook (end of route)
  const e = route.pts[SAMPLES];
  const y = route.heightAt(e.x, e.z);
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(6, 6.4, 0.6, 24), mat('#a7a296', 0.95));
  floor.position.y = 0.3; floor.castShadow = true; floor.receiveShadow = true; g.add(floor);
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 3.2, 8), mat('#e8e2d0', 0.8));
    col.position.set(Math.cos(a) * 5, 1.9, Math.sin(a) * 5);
    col.castShadow = true;
    g.add(col);
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(7.4, 2.4, 24), mat('#5c3a2a', 0.8));
  roof.position.y = 4.9; roof.castShadow = true; g.add(roof);
  g.position.set(e.x, y, e.z);
  group.add(g);
  colliders.push({ x: e.x, z: e.z, r: 6.5, type: 'overlook', y, hard: true });
  // end-of-course barrier (visual, rails across the road end)
  const n = route.normals[SAMPLES], t = route.tangents[SAMPLES];
  for (let k = -4; k <= 4; k++) {
    const px = e.x + n.x * k * 1.2 + t.x * 9, pz = e.z + n.z * k * 1.2 + t.z * 9;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.1, 0.16), mat('#c8c8c8', 0.5, { metalness: 0.3 }));
    post.position.set(px, route.heightAt(px, pz) + 0.55, pz);
    group.add(post);
  }
  colliders.push({ x: e.x + t.x * 9, z: e.z + t.z * 9, r: 5.5, type: 'barrier', y: route.heightAt(e.x, e.z), hard: true, breakable: false });
}

function addBackdrop(group, rnd) {
  // Distant hills ring (visual).
  for (let k = 0; k < 40; k++) {
    const a = (k / 40) * Math.PI * 2;
    const r = 1000 + rnd() * 100;
    const hill = new THREE.Mesh(new THREE.SphereGeometry(180 + rnd() * 90, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(['#4f7a3a', '#5e8a44', '#3e6a36'][k % 3], 1));
    hill.position.set(300 + Math.cos(a) * r, -20, 520 + Math.sin(a) * r);
    group.add(hill);
  }
}
