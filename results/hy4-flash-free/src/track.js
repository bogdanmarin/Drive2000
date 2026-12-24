import * as THREE from 'three';

export const ROAD_HALF = 5.6;
export const SHOULDER = 1.8;

const CTRL = [
  [0, 12, 40], [0, 12, -90], [-12, 13, -230], [-55, 16, -360],
  [-120, 20, -465], [-185, 24, -575], [-165, 27, -695], [-95, 24, -795],
  [-35, 20, -895], [-85, 17, -1015], [-175, 15, -1110], [-245, 17, -1220],
  [-215, 21, -1335], [-130, 25, -1405], [-40, 29, -1475], [50, 31, -1545],
  [120, 29, -1645], [110, 23, -1760], [50, 17, -1865], [-30, 12, -1965],
  [-100, 9, -2085], [-130, 10, -2210], [-120, 13, -2340], [-100, 17, -2480],
  [-80, 20, -2620], [-65, 22, -2760], [-55, 23, -2900]
];

export const REGIONS = [
  { end: 0.15, id: 'farmland', name: 'Normandie Farmland', bird: 'lark' },
  { end: 0.38, id: 'forest', name: 'Bois de Saint-Aubin', bird: 'thrush' },
  { end: 0.56, id: 'village', name: 'Village de Varennes', bird: 'swallow' },
  { end: 0.72, id: 'gorge', name: 'Gorge de Roche', bird: 'raven' },
  { end: 1.01, id: 'lake', name: 'Lac du Belvédère', bird: 'gull' }
];

function hash2(x, z) {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
function smoothNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz;
}
export function noise(x, z) {
  return smoothNoise(x, z) * 0.65 + smoothNoise(x * 2.13 + 17, z * 2.13 - 9) * 0.35;
}

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export class Track {
  constructor() {
    const pts = CTRL.map(p => new THREE.Vector3(p[0], p[1], p[2]));
    this.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    this.length = this.curve.getLength();
    this.N = Math.round(this.length / 2.2);
    this.ds = this.length / this.N;
    this.pos = [];
    this.tan = [];
    this.right = [];
    this.curv = [];
    for (let i = 0; i <= this.N; i++) {
      const p = this.curve.getPointAt(i / this.N);
      const t = this.curve.getTangentAt(i / this.N);
      t.y = 0; t.normalize();
      this.pos.push(p);
      this.tan.push(t);
      this.right.push(new THREE.Vector3(-t.z, 0, t.x));
    }
    for (let i = 0; i <= this.N; i++) {
      const a = this.tan[Math.max(0, i - 3)], b = this.tan[Math.min(this.N, i + 3)];
      const dot = Math.max(-1, Math.min(1, a.dot(b)));
      this.curv.push(Math.acos(dot) / (6 * this.ds));
    }
    // Spatial index: 24m cells -> candidate sample indices
    this.cell = 24;
    this.grid = new Map();
    for (let i = 0; i <= this.N; i += 2) {
      const k = this.cellKey(this.pos[i].x, this.pos[i].z);
      let arr = this.grid.get(k);
      if (!arr) { arr = []; this.grid.set(k, arr); }
      arr.push(i);
    }
    // Lake in final valley, on the right-hand side of the road
    const lp = this.atS(this.length * 0.85);
    this.lake = {
      x: lp.p.x + lp.right.x * 102,
      z: lp.p.z + lp.right.z * 102,
      angle: Math.atan2(lp.tan.x, lp.tan.z),
      rx: 82, rz: 185, level: 5.2
    };
    this.finishS = this.length * 0.88;
    // Belvedere overlook just past the finish, opposite side of lake
    const fp = this.atS(this.length * 0.92);
    this.belvedere = { p: fp.p, right: fp.right, tan: fp.tan };
  }

  cellKey(x, z) {
    return `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`;
  }

  atS(s) {
    const f = Math.max(0, Math.min(this.N - 0.0001, s / this.ds));
    const i = Math.floor(f), a = f - i;
    const p = this.pos[i].clone().lerp(this.pos[i + 1], a);
    const tan = this.tan[i].clone().lerp(this.tan[i + 1], a).normalize();
    const right = new THREE.Vector3(-tan.z, 0, tan.x);
    return { p, tan, right, curv: this.curv[i], s, i };
  }

  point(s, lateral = 0) {
    const a = this.atS(s);
    return a.p.clone().addScaledVector(a.right, lateral);
  }

  nearest(x, z, hint = -1) {
    let best = -1, bestD2 = Infinity;
    const consider = i => {
      const p = this.pos[i];
      const dx = x - p.x, dz = z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) { bestD2 = d2; best = i; }
    };
    if (hint >= 0) {
      const lo = Math.max(0, hint - 28), hi = Math.min(this.N, hint + 28);
      for (let i = lo; i <= hi; i++) consider(i);
      if (bestD2 > 900) hint = -1;
    }
    if (hint < 0) {
      best = -1; bestD2 = Infinity;
      const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
      for (let ox = -2; ox <= 2; ox++) for (let oz = -2; oz <= 2; oz++) {
        const arr = this.grid.get(`${cx + ox},${cz + oz}`);
        if (arr) for (const i of arr) consider(i);
      }
      if (best < 0) { for (let i = 0; i <= this.N; i += 4) consider(i); }
      let refined = best;
      for (let i = Math.max(0, best - 4); i <= Math.min(this.N, best + 4); i++) consider(i);
      best = refined;
    }
    const i = best;
    const p = this.pos[i], r = this.right[i], t = this.tan[i];
    const dx = x - p.x, dz = z - p.z;
    const along = dx * t.x + dz * t.z;
    const d = dx * r.x + dz * r.z;
    return {
      i, s: Math.max(0, Math.min(this.length, i * this.ds + along)),
      d, y: p.y, tan: t, right: r, curv: this.curv[i],
      dist: Math.sqrt(bestD2)
    };
  }

  regionAt(s) {
    const f = s / this.length;
    for (const r of REGIONS) if (f < r.end) return r;
    return REGIONS[REGIONS.length - 1];
  }

  lakeFactor(x, z) {
    const L = this.lake;
    const dx = x - L.x, dz = z - L.z;
    const ca = Math.cos(-L.angle), sa = Math.sin(-L.angle);
    const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca;
    return Math.sqrt((lx / L.rx) ** 2 + (lz / L.rz) ** 2);
  }

  inWater(x, z) {
    return this.lakeFactor(x, z) < 0.97;
  }

  baseH(x, z) {
    let h = 14
      + 9 * Math.sin(x * 0.0042 + 0.4) * Math.cos(z * 0.0031 - 0.7)
      + 5 * Math.sin(z * 0.0075 + x * 0.0025)
      + 3.2 * (noise(x * 0.012, z * 0.012) - 0.5) * 2;
    return h;
  }

  terrainHeight(x, z, near = null) {
    const n = near || this.nearest(x, z);
    const base = this.baseH(x, z);
    const ad = Math.abs(n.d);
    const f = n.s / this.length;
    let h = base;
    // Smooth road corridor embankment/cut (wide enough for coarse terrain grids)
    const roadBlend = smoothstep(16, 52, ad);
    let roadY = n.y - 0.55;
    // Gorge: steep rocky canyon walls flanking the road
    if (f > 0.62 && f < 0.75) {
      const gf = smoothstep(0.62, 0.66, f) * (1 - smoothstep(0.72, 0.75, f));
      const wall = smoothstep(20, 40, ad) * 26 * gf * (0.75 + 0.5 * noise(x * 0.04, z * 0.04));
      h += wall;
    }
    h = roadY * (1 - roadBlend) + h * roadBlend;
    if (ad < 17) h = Math.min(h, n.y - 0.38);
    // Lake basin: carve valley to the right of the finale road
    if (f > 0.74) {
      const lf = this.lakeFactor(x, z);
      if (lf < 1.35) {
        const basin = (1 - smoothstep(0.72, 1.3, lf)) * 9.5;
        const protect = smoothstep(10, 26, ad);
        h -= basin * protect;
      }
    }
    return h;
  }

  buildMesh(T, lowfx = false) {
    const group = new THREE.Group();
    // Terrain grid across bounding box
    const minX = -430, maxX = 300, minZ = -3020, maxZ = 160;
    const step = lowfx ? 23 : 11;
    const nx = Math.ceil((maxX - minX) / step) + 1;
    const nz = Math.ceil((maxZ - minZ) / step) + 1;
    const verts = [], uvs = [], cols = [], idx = [];
    const col = new THREE.Color();
    for (let iz = 0; iz < nz; iz++) {
      const z = minZ + iz * step;
      for (let ix = 0; ix < nx; ix++) {
        const x = minX + ix * step;
        const n = this.nearest(x, z);
        const y = this.terrainHeight(x, z, n);
        verts.push(x, y, z);
        uvs.push(x / 26, z / 26);
        const f = n.s / this.length;
        const ad = Math.abs(n.d);
        const patch = noise(x * 0.008 + 5, z * 0.008 - 3);
        const field = smoothstep(0.42, 0.58, patch);
        const gorge = (f > 0.63 && f < 0.75 && ad > 20) ? 1 : 0;
        const fieldTint = new THREE.Color().setHSL(0.115 + patch * 0.04, 0.36, 0.58);
        const meadowTint = new THREE.Color().setHSL(0.24 + patch * 0.05, 0.42, 0.52);
        col.copy(meadowTint).lerp(fieldTint, field * 0.75);
        if (gorge) col.lerp(new THREE.Color(0x8e867a), 0.85);
        if (f > 0.74 && this.lakeFactor(x, z) < 1.22) col.lerp(new THREE.Color(0xb5a882), 0.6);
        // soften tint so texture detail shows
        col.lerp(new THREE.Color(0xffffff), 0.42);
        cols.push(col.r, col.g, col.b);
      }
    }
    for (let iz = 0; iz < nz - 1; iz++) for (let ix = 0; ix < nx - 1; ix++) {
      const a = iz * nx + ix, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ map: T.grass, vertexColors: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = !lowfx;
    group.add(mesh);

    // Road asphalt ribbon + shoulders
    const rVerts = [], rUV = [], rIdx = [];
    const sVerts = [], sUV = [], sIdx = [];
    const offsets = [-ROAD_HALF, ROAD_HALF];
    const sOff = [-ROAD_HALF - SHOULDER, -ROAD_HALF, ROAD_HALF, ROAD_HALF + SHOULDER];
    const rStep = lowfx ? 3 : 1;
    let row = 0;
    const addRoadRow = i => {
      const p = this.pos[i], r = this.right[i];
      const v = (i * this.ds) / 14;
      for (const o of offsets) rVerts.push(p.x + r.x * o, p.y + 0.035, p.z + r.z * o);
      rUV.push(0, v, 1, v);
      for (const o of sOff) {
        const edge = (Math.abs(o) > ROAD_HALF + 0.01);
        const yy = edge ? this.terrainHeight(p.x + r.x * o, p.z + r.z * o, { d: o, s: i * this.ds, y: p.y }) + 0.03 : p.y - 0.02;
        sVerts.push(p.x + r.x * o, yy, p.z + r.z * o);
      }
      sUV.push(0, v, 0.25, v, 0.75, v, 1, v);
      if (row > 0) {
        const a = (row - 1) * 2, b = (row - 1) * 4;
        rIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        for (const k of [0, 2]) sIdx.push(b + k, b + k + 1, b + k + 4, b + k + 1, b + k + 5, b + k + 4);
      }
      row++;
    };
    for (let i = 0; i <= this.N; i += rStep) addRoadRow(i);
    if (this.N % rStep) addRoadRow(this.N);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rVerts, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(rUV, 2));
    rg.setIndex(rIdx); rg.computeVertexNormals();
    const road = new THREE.Mesh(rg, new THREE.MeshLambertMaterial({ map: T.asphalt }));
    road.receiveShadow = !lowfx;
    group.add(road);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sVerts, 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute(sUV, 2));
    sg.setIndex(sIdx); sg.computeVertexNormals();
    group.add(new THREE.Mesh(sg, new THREE.MeshLambertMaterial({ map: T.gravel })));

    // Lake water plane with animated shader
    const L = this.lake;
    const waterGeo = new THREE.PlaneGeometry(L.rx * 2.05, L.rz * 2.05, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMap = T.water.clone();
    waterMap.repeat.set(6, 12);
    const waterMat = new THREE.MeshPhongMaterial({ map: waterMap, color: 0x9dc6d2, specular: 0xd8eef5, shininess: 90, transparent: true, opacity: 0.90 });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(L.x, L.level, L.z);
    water.rotation.y = L.angle;
    group.add(water);
    this.waterMat = waterMat;

    // Distant encircling hills so the horizon is never empty
    const ringGeo = new THREE.BufferGeometry();
    const rv = [], ri = [], rc = [];
    const seg = 96, cx = -100, cz = -1400, rIn = 1750, rOut = 2500;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const h1 = 12 + 22 * Math.abs(Math.sin(a * 5 + 0.4)) + 10 * noise(ca * 3 + 2, sa * 3 + 2);
      const h2 = 42 + 68 * Math.abs(Math.sin(a * 3.5 + 1.2)) + 35 * noise(ca * 5 + 7, sa * 5 + 7);
      rv.push(cx + ca * rIn, h1, cz + sa * rIn);
      rv.push(cx + ca * rOut, h2, cz + sa * rOut);
      const c1 = new THREE.Color(0x88a58c), c2 = new THREE.Color(0xa9c1b8);
      rc.push(c1.r, c1.g, c1.b, c2.r, c2.g, c2.b);
      if (i < seg) { const b = i * 2; ri.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
    ringGeo.setAttribute('position', new THREE.Float32BufferAttribute(rv, 3));
    ringGeo.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3));
    ringGeo.setIndex(ri); ringGeo.computeVertexNormals();
    group.add(new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));

    // Sky dome gradient (vertex-coloured, cheap on software WebGL) + sun disc
    const skyGeo = new THREE.SphereGeometry(5000, 24, 16);
    const sp = skyGeo.attributes.position;
    const sc = new Float32Array(sp.count * 3);
    const zen = new THREE.Color(0x3278c8), hor = new THREE.Color(0xcde4f0), sunDir = new THREE.Vector3(0.45, 0.62, -0.64).normalize();
    const v = new THREE.Vector3(), skyCol = new THREE.Color();
    for (let i = 0; i < sp.count; i++) {
      v.fromBufferAttribute(sp, i).normalize();
      const h = Math.max(0, v.y);
      skyCol.copy(hor).lerp(zen, Math.pow(h, 0.62));
      const s = Math.max(0, v.dot(sunDir));
      if (s > 0.86) skyCol.lerp(new THREE.Color(0xfff3cf), (s - 0.86) / 0.14 * 0.9);
      sc[i * 3] = skyCol.r; sc[i * 3 + 1] = skyCol.g; sc[i * 3 + 2] = skyCol.b;
    }
    skyGeo.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false }));
    this.sky = sky;
    group.add(sky);
    const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(95, 16), new THREE.MeshBasicMaterial({ color: 0xfff6d8, fog: false, depthWrite: false }));
    sunDisc.position.copy(sunDir).multiplyScalar(4400);
    sunDisc.lookAt(0, 0, 0);
    group.add(sunDisc);

    return group;
  }
}
