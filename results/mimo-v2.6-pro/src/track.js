// Route 2000 — course spline, terrain, road ribbon, surfaces
import * as THREE from 'three';
import { clamp, lerp, smoothstep, fbm, noise2, makeRng, TAU } from './util.js';

// ---------------------------------------------------------------------------
// Handcrafted point-to-point centreline (x, y, z) in metres.
// Forest lane -> farmland sweepers -> village -> hill crest -> gorge -> lake.
// ---------------------------------------------------------------------------
const CTRL = [
  // Forest lane
  [   0, 11.2,    0],
  [  78, 10.8,  -14],
  [ 152, 10.1,  -44],
  [ 214,  9.3,  -92],
  [ 262,  8.5, -152],
  [ 300,  8.0, -220],
  [ 352,  8.2, -276],
  [ 430,  8.9, -306],
  [ 514,  9.7, -308],
  [ 596, 10.5, -280],
  // Farmland sweepers
  [ 668, 11.3, -230],
  [ 738, 12.1, -166],
  [ 814, 13.3, -122],
  [ 900, 14.7, -108],
  [ 984, 15.7, -132],
  [1054, 15.3, -186],
  [1116, 14.1, -250],
  [1186, 13.1, -298],
  // Village
  [1262, 13.7, -322],
  [1340, 15.1, -324],
  [1414, 16.5, -296],
  [1472, 17.3, -250],
  [1522, 17.7, -192],
  // Hill crest
  [1586, 18.9, -142],
  [1662, 21.1, -106],
  [1744, 23.7,  -88],
  [1830, 25.5,  -94],
  [1904, 25.9, -126],
  [1960, 24.3, -178],
  // Gorge
  [2010, 21.1, -234],
  [2064, 17.3, -278],
  [2134, 13.7, -294],
  [2212, 11.1, -278],
  [2280,  9.3, -240],
  [2344,  8.1, -190],
  // Lake valley finale
  [2414,  7.3, -138],
  [2494,  6.7,  -86],
  [2580,  6.5,  -38],
  [2666,  6.9,   10],
  [2750,  7.8,   50],
  [2822,  9.3,   80],
  [2886, 11.2,   98],
  [2946, 12.6,  104],
  [3010, 13.2,  100],
];

export const SECTIONS = [
  { at: 0.00, name: 'Forest Lane' },
  { at: 0.17, name: 'Les Champs' },
  { at: 0.33, name: 'Village de Beaufort' },
  { at: 0.47, name: 'Col des Collines' },
  { at: 0.60, name: 'Gorge de Roche' },
  { at: 0.74, name: 'Lac d\'Argent' },
  { at: 0.90, name: 'Belvédère' },
];

export const ROAD_HALF = 5.2;       // asphalt half-width
export const SHOULDER_HALF = 6.6;   // incl. gravel shoulder

function buildCurve() {
  const pts = CTRL.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
  curve.arcLengthDivisions = 1200;
  return curve;
}

// ---------------------------------------------------------------------------
// Terrain base height — rolling Normandie hills, gorge walls, lake basin
// ---------------------------------------------------------------------------
const LAKE = { x: 2560, z: 470, rx: 470, rz: 360, y: 3.4 };

function gauss(x, z, cx, cz, r, h) {
  const dx = x - cx, dz = z - cz;
  const d2 = (dx * dx + dz * dz) / (r * r);
  return h * Math.exp(-d2);
}

export function terrainBase(x, z) {
  // broad rolling countryside
  let h = 12.0;
  h += Math.sin(x * 0.0032 + 1.1) * 4.2;
  h += Math.sin(z * 0.0041 - 0.7) * 3.4;
  h += Math.sin((x + z) * 0.0019 + 2.3) * 5.0;
  h += (fbm(x * 0.0016, z * 0.0016, 4) - 0.5) * 16.0;
  h += (fbm(x * 0.0062 + 11.0, z * 0.0062 - 4.0, 3) - 0.5) * 5.0;

  // hills north-east (behind the crest)
  h += gauss(x, z, 1980, -420, 420, 22);
  h += gauss(x, z, 1500, -560, 380, 16);
  h += gauss(x, z, 2600, -420, 360, 14);

  // gorge walls: two ridges flanking the canyon stretch
  const gorgeMask = smoothstep(1900, 2020, x) * (1 - smoothstep(2330, 2470, x));
  h += gorgeMask * gauss(x, z, 2160, -420, 190, 34);
  h += gorgeMask * gauss(x, z, 2180, -120, 200, 30);

  // lake basin
  const ldx = (x - LAKE.x) / LAKE.rx, ldz = (z - LAKE.z) / LAKE.rz;
  const lr = Math.sqrt(ldx * ldx + ldz * ldz);
  const lakeT = 1 - smoothstep(0.72, 1.12, lr);
  h = lerp(h, -1.5 + (1 - lr) * -2.0, lakeT * 0.96);

  // gentle beach shelf around the lake
  const shoreT = smoothstep(1.12, 1.45, lr) * (1 - smoothstep(1.45, 1.9, lr));
  h -= shoreT * 3.0;

  // start plateau / belvedere knoll
  h += gauss(x, z, 0, 0, 260, 2.5);
  h += gauss(x, z, 2950, 100, 190, 8);

  // valley floor toward the lake (south-east of gorge)
  h -= gauss(x, z, 2700, -60, 520, 9);
  return h;
}

export function isLakeWater(x, z) {
  const ldx = (x - LAKE.x) / LAKE.rx, ldz = (z - LAKE.z) / LAKE.rz;
  return (ldx * ldx + ldz * ldz) < 1.0;
}

export const WATER_LEVEL = LAKE.y;

// ---------------------------------------------------------------------------
// Course object
// ---------------------------------------------------------------------------
export class Course {
  constructor() {
    this.curve = buildCurve();
    this.length = this.curve.getLength();
    // Dense, evenly-spaced samples for fast nearest-point queries
    const n = Math.max(400, Math.round(this.length / 5));
    this.samples = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const pos = this.curve.getPointAt(t);
      const tan = this.curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3().crossVectors(tan, up).normalize();
      this.samples.push({ pos, tan, right, t, dist: t * this.length });
    }
    // curvature per sample (angle change over distance)
    for (let i = 0; i <= n; i++) {
      const a = this.samples[Math.max(0, i - 2)];
      const b = this.samples[Math.min(n, i + 2)];
      const d = Math.max(0.001, b.dist - a.dist);
      const dot = clamp(a.tan.x * b.tan.x + a.tan.z * b.tan.z, -1, 1);
      const dA = Math.acos(dot);
      this.samples[i].curv = dA / d; // radians per metre
    }
    // smooth curvature
    for (let k = 0; k < 2; k++) {
      for (let i = 1; i < n; i++) {
        this.samples[i].curv = (this.samples[i - 1].curv + this.samples[i].curv * 2 + this.samples[i + 1].curv) / 4;
      }
    }
    this._buildGrid();
  }

  _buildGrid() {
    this.cell = 40;
    this.grid = new Map();
    const key = (cx, cz) => cx + ',' + cz;
    for (let i = 0; i < this.samples.length; i++) {
      const s = this.samples[i];
      const cx = Math.floor(s.pos.x / this.cell);
      const cz = Math.floor(s.pos.z / this.cell);
      const k = key(cx, cz);
      let arr = this.grid.get(k);
      if (!arr) { arr = []; this.grid.set(k, arr); }
      arr.push(i);
    }
  }

  // Nearest sample to a world point (fast grid search)
  nearest(x, z) {
    const cx = Math.floor(x / this.cell);
    const cz = Math.floor(z / this.cell);
    let best = null, bestD2 = Infinity;
    for (let r = 1; r <= 3; r++) {
      for (let ix = cx - r; ix <= cx + r; ix++) {
        for (let iz = cz - r; iz <= cz + r; iz++) {
          if (r > 1 && ix > cx - r && ix < cx + r && iz > cz - r && iz < cz + r) continue;
          const arr = this.grid.get(ix + ',' + iz);
          if (!arr) continue;
          for (let j = 0; j < arr.length; j++) {
            const s = this.samples[arr[j]];
            const dx = s.pos.x - x, dz = s.pos.z - z;
            const d2 = dx * dx + dz * dz;
            if (d2 < bestD2) { bestD2 = d2; best = s; }
          }
        }
      }
      if (best && r >= 2) break;
    }
    return best;
  }

  // Signed lateral offset (+ = right of travel direction) and distance
  lateral(x, z, sample) {
    const s = sample || this.nearest(x, z);
    if (!s) return { lat: 0, dist: 9999, sample: null };
    const dx = x - s.pos.x, dz = z - s.pos.z;
    const lat = dx * s.right.x + dz * s.right.z;
    return { lat, dist: Math.abs(lat), sample: s };
  }

  // Interpolated frame at arc distance d (0..length)
  frameAt(d) {
    const n = this.samples.length - 1;
    const f = clamp(d / this.length, 0, 1) * n;
    const i = Math.floor(f);
    const j = Math.min(n, i + 1);
    const a = this.samples[i], b = this.samples[j];
    const u = f - i;
    return {
      pos: new THREE.Vector3().lerpVectors(a.pos, b.pos, u),
      tan: new THREE.Vector3().lerpVectors(a.tan, b.tan, u).normalize(),
      right: new THREE.Vector3().lerpVectors(a.right, b.right, u).normalize(),
      curv: lerp(a.curv, b.curv, u),
      dist: lerp(a.dist, b.dist, u),
    };
  }

  sectionName(d) {
    const f = clamp(d / this.length, 0, 1);
    let name = SECTIONS[0].name;
    for (const s of SECTIONS) if (f >= s.at) name = s.name;
    return name;
  }

  // Terrain height that follows the road corridor
  heightAt(x, z) {
    const s = this.nearest(x, z);
    const base = terrainBase(x, z);
    if (!s) return base;
    const dx = x - s.pos.x, dz = z - s.pos.z;
    const d = Math.hypot(dx, dz);
    const edge = SHOULDER_HALF + 1.0;
    const t = smoothstep(edge, edge + 62, d);
    return lerp(s.pos.y - 0.16, base, t);
  }

  surfaceAt(x, z) {
    const { lat, sample } = this.lateral(x, z);
    const y = this.heightAt(x, z);
    if (isLakeWater(x, z) && y < WATER_LEVEL - 0.12) {
      return { type: 'water', grip: 0.32, drag: 6.5, y };
    }
    if (sample) {
      const d = Math.abs(lat);
      if (d < ROAD_HALF) return { type: 'asphalt', grip: 1.0, drag: 0.22, y };
      if (d < SHOULDER_HALF + 1.2) return { type: 'gravel', grip: 0.72, drag: 1.5, y };
    }
    const n = noise2(x * 0.02, z * 0.02);
    if (n > 0.72 && y > WATER_LEVEL + 0.4) return { type: 'dirt', grip: 0.66, drag: 2.1, y };
    return { type: 'grass', grip: 0.58, drag: 2.6, y };
  }

  // Projection of world pos to course progress distance
  progress(x, z) {
    const s = this.nearest(x, z);
    return s ? s.dist : 0;
  }
}

// ---------------------------------------------------------------------------
// Procedural textures
// ---------------------------------------------------------------------------
function makeNoiseTexture(size, fn) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const col = fn(x / size, y / size, x, y);
      img.data[i] = col[0]; img.data[i + 1] = col[1];
      img.data[i + 2] = col[2]; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function texFromCanvas(canvas, repeatX, repeatY) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function asphaltCanvas() {
  return makeNoiseTexture(256, (u, v, x, y) => {
    const grain = noise2(x * 0.35, y * 0.35);
    const blotch = noise2(x * 0.045, y * 0.045);
    const streak = noise2(x * 0.02, y * 0.5) * 0.5;
    let g = 52 + grain * 26 + blotch * 22 + streak * 12;
    g += (Math.sin(y * 0.7) * 2);
    return [g, g + 2, g + 4];
  });
}

function gravelCanvas() {
  return makeNoiseTexture(128, (u, v, x, y) => {
    const g = noise2(x * 0.8, y * 0.8) * 90 + noise2(x * 0.18, y * 0.18) * 50 + 62;
    return [g, g * 0.96, g * 0.88];
  });
}

function grassCanvas() {
  return makeNoiseTexture(128, (u, v, x, y) => {
    const n = noise2(x * 0.22, y * 0.22) * 0.6 + noise2(x * 0.9, y * 0.9) * 0.4;
    const r = 62 + n * 44, g = 102 + n * 58, b = 44 + n * 30;
    return [r, g, b];
  });
}

// ---------------------------------------------------------------------------
// Mesh building
// ---------------------------------------------------------------------------
export function buildWorldGeometry(course, opts = {}) {
  const low = !!opts.low;
  const group = new THREE.Group();
  const colliders = [];

  // ---- Road ribbon ----
  const segN = Math.round(course.length / (low ? 13 : 4.2));
  const roadPos = [];
  const roadNor = [];
  const roadUv = [];
  const roadIdx = [];
  const linePos = [], lineNor = [], lineUv = [], lineIdx = [];
  const centrePos = [], centreNor = [], centreUv = [], centreIdx = [];
  const shoulderPos = [], shoulderNor = [], shoulderUv = [], shoulderIdx = [];

  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= segN; i++) {
    const d = (i / segN) * course.length;
    const f = course.frameAt(d);
    const bank = clamp(f.curv * 260, -1, 1) * 0.045;
    const right = f.right.clone();
    const tan = f.tan.clone();
    const nrm = new THREE.Vector3().crossVectors(right, tan).normalize();
    // apply banking roll
    right.applyAxisAngle(tan, bank);
    nrm.applyAxisAngle(tan, bank);
    const vAlong = d * 0.055;

    const push = (arr, arrN, arrU, lat, yOff, u) => {
      const p = f.pos.clone().addScaledVector(right, lat).addScaledVector(nrm, yOff);
      arr.push(p.x, p.y, p.z);
      arrN.push(nrm.x, nrm.y, nrm.z);
      arrU.push(u, vAlong);
    };

    // asphalt
    push(roadPos, roadNor, roadUv, -ROAD_HALF, 0, 0);
    push(roadPos, roadNor, roadUv, ROAD_HALF, 0, 1);
    // shoulders
    push(shoulderPos, shoulderNor, shoulderUv, -SHOULDER_HALF - 1.6, -0.12, 0);
    push(shoulderPos, shoulderNor, shoulderUv, -ROAD_HALF + 0.02, -0.02, 1);
    push(shoulderPos, shoulderNor, shoulderUv, ROAD_HALF - 0.02, -0.02, 0);
    push(shoulderPos, shoulderNor, shoulderUv, SHOULDER_HALF + 1.6, -0.12, 1);
    // edge lines
    push(linePos, lineNor, lineUv, -ROAD_HALF + 0.42, 0.014, 0);
    push(linePos, lineNor, lineUv, -ROAD_HALF + 0.62, 0.014, 1);
    push(linePos, lineNor, lineUv, ROAD_HALF - 0.62, 0.014, 0);
    push(linePos, lineNor, lineUv, ROAD_HALF - 0.42, 0.014, 1);
    // centre dashes
    push(centrePos, centreNor, centreUv, -0.14, 0.016, 0);
    push(centrePos, centreNor, centreUv, 0.14, 0.016, 1);
  }
  const quad = (idx, base, count) => {
    for (let i = 0; i < count - 1; i++) {
      const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
  };
  quad(roadIdx, 0, segN + 1);
  quad(lineIdx, 0, segN + 1);
  quad(centreIdx, 0, segN + 1);
  quad(shoulderIdx, 0, segN + 1);

  const mkGeo = (pos, nor, uv, idx) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  };

  const asphaltTex = texFromCanvas(asphaltCanvas(), 2, 90);
  const gravelTex = texFromCanvas(gravelCanvas(), 3, 70);

  const roadMat = new THREE.MeshLambertMaterial({ map: asphaltTex, color: 0x9a9a9c });
  const roadMesh = new THREE.Mesh(mkGeo(roadPos, roadNor, roadUv, roadIdx), roadMat);
  roadMesh.receiveShadow = !low;
  group.add(roadMesh);

  const shMat = new THREE.MeshLambertMaterial({ map: gravelTex, color: 0x8b7f6c });
  group.add(new THREE.Mesh(mkGeo(shoulderPos, shoulderNor, shoulderUv, shoulderIdx), shMat));

  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf2f0e6 });
  group.add(new THREE.Mesh(mkGeo(linePos, lineNor, lineUv, lineIdx), lineMat));

  // dash pattern via alphaMap on centre line
  const dashCanvas = makeNoiseTexture(64, (u, v) => {
    const on = v < 0.55 ? 255 : 0;
    return [on, on, on];
  });
  const dashTex = texFromCanvas(dashCanvas, 1, 1);
  dashTex.repeat.set(1, course.length / 11);
  const centreMat = new THREE.MeshBasicMaterial({
    color: 0xf2f0e6, map: dashTex, transparent: true, depthWrite: false,
  });
  group.add(new THREE.Mesh(mkGeo(centrePos, centreNor, centreUv, centreIdx), centreMat));

  // ---- Terrain ----
  const area = {
    minX: Math.min(...course.samples.map((s) => s.pos.x)) - 300,
    maxX: Math.max(...course.samples.map((s) => s.pos.x)) + 300,
    minZ: Math.min(...course.samples.map((s) => s.pos.z)) - 320,
    maxZ: Math.max(...course.samples.map((s) => s.pos.z)) + 320,
  };
  const gridN = low ? 84 : 168;
  const tGeo = new THREE.PlaneGeometry(
    area.maxX - area.minX, area.maxZ - area.minZ, gridN, gridN
  );
  tGeo.rotateX(-Math.PI / 2);
  const cx = (area.minX + area.maxX) / 2, cz = (area.minZ + area.maxZ) / 2;
  tGeo.translate(cx, 0, cz);
  const posAttr = tGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cGrassA = new THREE.Color(0x5c8a3c);
  const cGrassB = new THREE.Color(0x7fa24a);
  const cDry = new THREE.Color(0x9aa055);
  const cRock = new THREE.Color(0x7d7466);
  const cSand = new THREE.Color(0xb9a678);
  const cForest = new THREE.Color(0x40602c);
  const tmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i), z = posAttr.getZ(i);
    const h = course.heightAt(x, z);
    posAttr.setY(i, h);

    const { dist } = course.lateral(x, z);
    const n = noise2(x * 0.012, z * 0.012);
    const n2 = noise2(x * 0.05, z * 0.05);
    // region colouring by progress
    const prog = course.progress(x, z) / course.length;
    tmp.copy(cGrassA).lerp(cGrassB, n);
    if (prog > 0.55 && prog < 0.74) tmp.lerp(cRock, smoothstep(0.3, 0.85, n2) * 0.8);
    if (prog > 0.72) tmp.lerp(cDry, 0.35);
    if (prog < 0.2) tmp.lerp(cForest, 0.28 + n2 * 0.2);
    if (h < WATER_LEVEL + 1.4) tmp.lerp(cSand, smoothstep(WATER_LEVEL + 1.4, WATER_LEVEL - 1.0, h));
    if (dist < SHOULDER_HALF + 2.5) tmp.lerp(new THREE.Color(0x8d8460), 0.45);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  tGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  tGeo.computeVertexNormals();

  const grassTex = texFromCanvas(grassCanvas(), 60, 60);
  const terrainMat = new THREE.MeshLambertMaterial({
    vertexColors: true, map: grassTex,
  });
  const terrain = new THREE.Mesh(tGeo, terrainMat);
  terrain.receiveShadow = !low;
  group.add(terrain);

  // ---- Water ----
  const wGeo = new THREE.PlaneGeometry(LAKE.rx * 2.35, LAKE.rz * 2.35, low ? 16 : 48, low ? 16 : 48);
  wGeo.rotateX(-Math.PI / 2);
  const wPos = wGeo.attributes.position;
  const wBase = new Float32Array(wPos.count * 2);
  for (let i = 0; i < wPos.count; i++) {
    wBase[i * 2] = wPos.getX(i);
    wBase[i * 2 + 1] = wPos.getZ(i);
  }
  const waterMat = new THREE.MeshPhongMaterial({
    color: 0x2f6d86, shininess: 120, specular: 0xbfe8ff,
    transparent: true, opacity: 0.86,
  });
  const water = new THREE.Mesh(wGeo, waterMat);
  water.position.set(LAKE.x, WATER_LEVEL, LAKE.z);
  group.add(water);
  course._water = { mesh: water, base: wBase, mat: waterMat };

  // ---- Distant hills backdrop ----
  const ridgeN = low ? 8 : 22;
  for (let r = 0; r < ridgeN; r++) {
    const ang = (r / ridgeN) * TAU + 0.2;
    const dist = 900 + (r % 3) * 320;
    const w = 380 + (r % 4) * 180;
    const h = 120 + ((r * 37) % 90);
    const g = new THREE.ConeGeometry(w, h, 7, 1);
    const m = new THREE.MeshLambertMaterial({
      color: new THREE.Color().setHSL(0.29, 0.22, 0.36 + (r % 3) * 0.05),
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(cx + Math.cos(ang) * dist, h * 0.32 - 20, cz + Math.sin(ang) * dist);
    mesh.rotation.y = ang;
    group.add(mesh);
  }

  return { group, colliders, area, terrain };
}
