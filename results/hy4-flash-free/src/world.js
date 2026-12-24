import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_HALF, SHOULDER, noise } from './track.js';
import { Batcher } from './batch.js';

function tintGeo(g, hex) {
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
function tx(g, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz)
  );
  g.applyMatrix4(m);
  return g;
}

export function addWind(mat, strength, windUniform) {
  mat.onBeforeCompile = shader => {
    shader.uniforms.uWindTime = windUniform;
    shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       #ifdef USE_INSTANCING
         vec3 wp = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
       #else
         vec3 wp = vec3(0.0);
       #endif
       float ph = uWindTime * 1.8 + wp.x * 0.09 + wp.z * 0.07;
       float sway = (sin(ph) + 0.35 * sin(ph * 2.3)) * ${strength.toFixed(4)} * max(position.y, 0.0);
       transformed.x += sway;
       transformed.z += sway * 0.45;`
    );
  };
}

function makeConiferGeo() {
  const parts = [];
  parts.push(tintGeo(tx(new THREE.CylinderGeometry(0.16, 0.26, 2.6, 5), 0, 1.3, 0), 0x6f5138));
  for (let i = 0; i < 3; i++) {
    const r = 1.65 - i * 0.40, h = 2.8 - i * 0.15, y = 2.3 + i * 1.75;
    parts.push(tintGeo(tx(new THREE.ConeGeometry(r, h, 6), 0, y, 0), i % 2 ? 0x2a4d31 : 0x335a36));
  }
  return mergeGeometries(parts, false);
}
function makeBroadleafGeo() {
  const parts = [];
  parts.push(tintGeo(tx(new THREE.CylinderGeometry(0.20, 0.32, 3.0, 5), 0, 1.5, 0), 0x6a4e37));
  const blobs = [
    [0, 4.1, 0, 1.95, 0x416b36], [-1.1, 3.6, 0.5, 1.35, 0x4c7a3d],
    [1.15, 3.75, -0.3, 1.4, 0x386030], [0.25, 4.7, -0.8, 1.25, 0x568541]
  ];
  for (const [x, y, z, r, c] of blobs) {
    const g = new THREE.IcosahedronGeometry(r, 0);
    tx(g, x, y, z, 0, 0, 0, 1, 0.82, 1);
    parts.push(tintGeo(g, c));
  }
  return mergeGeometries(parts, false);
}
function makeBushGeo() {
  const parts = [];
  for (const [x, y, z, r, c] of [[0, 0.55, 0, 0.72, 0x3f6a34], [-0.5, 0.42, 0.15, 0.5, 0x4b7a3d], [0.5, 0.44, -0.15, 0.52, 0x355d30]]) {
    const g = new THREE.IcosahedronGeometry(r, 0);
    tx(g, x, y, z, 0, 0, 0, 1.1, 0.78, 1.05);
    parts.push(tintGeo(g, c));
  }
  return mergeGeometries(parts, false);
}
function makeGrassGeo() {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    const g = new THREE.ConeGeometry(0.075, 0.52, 3);
    tx(g, 0, 0.26, 0, 0, a, 0.16);
    parts.push(tintGeo(g, i % 2 ? 0x739445 : 0x5d823c));
  }
  return mergeGeometries(parts, false);
}
function makeReedGeo() {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    const g = new THREE.ConeGeometry(0.035, 1.45, 3);
    tx(g, Math.cos(a) * 0.08, 0.72, Math.sin(a) * 0.08, 0, a, 0.1);
    parts.push(tintGeo(g, i === 0 ? 0x8b7746 : 0x5e7b3d));
  }
  return mergeGeometries(parts, false);
}
function makeRockGeo(seed) {
  const g = new THREE.IcosahedronGeometry(1, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const f = 0.72 + 0.45 * noise(x * 2.2 + seed, z * 2.2 - seed) + 0.14 * Math.sin(y * 5 + seed);
    p.setXYZ(i, x * f, y * f * 0.68, z * f);
  }
  g.computeVertexNormals();
  return g;
}

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export class World {
  constructor(track, T, lowfx = false) {
    this.track = track;
    this.T = T;
    this.lowfx = lowfx;
    this.group = new THREE.Group();
    this.colliders = [];
    this.grid = new Map();
    this.cell = 9;
    this.wind = { value: 0 };
    this.breakables = [];
    this.birds = [];
    this.clouds = [];
    this.batch = new Batcher();
    this.M = {
      timber: new THREE.MeshLambertMaterial({ map: T.timber }),
      roof: new THREE.MeshLambertMaterial({ map: T.roof }),
      wood: new THREE.MeshLambertMaterial({ map: T.bark, color: 0x9a7450 }),
      frame: new THREE.MeshLambertMaterial({ color: 0x4d3524 }),
      glass: new THREE.MeshPhongMaterial({ color: 0x274055, specular: 0x99bbcc, shininess: 90 }),
      stone: new THREE.MeshLambertMaterial({ map: T.stone }),
      shutter: new THREE.MeshLambertMaterial({ color: 0x2e5d47 }),
      door: new THREE.MeshLambertMaterial({ color: 0x4a3323 }),
      silo: new THREE.MeshLambertMaterial({ color: 0xc8c5b8 }),
      dome: new THREE.MeshLambertMaterial({ color: 0x8d9295 }),
      fence: new THREE.MeshLambertMaterial({ map: T.bark, color: 0xa68962 }),
      pole: new THREE.MeshLambertMaterial({ map: T.bark, color: 0x806349 }),
      ins: new THREE.MeshBasicMaterial({ color: 0xd8dde0 }),
      wire: new THREE.MeshBasicMaterial({ color: 0x34383a }),
      lakeWood: new THREE.MeshLambertMaterial({ map: T.bark, color: 0xa1835c }),
      boat: new THREE.MeshPhongMaterial({ color: 0x9c3f2f, shininess: 60 }),
      boatInner: new THREE.MeshLambertMaterial({ color: 0x6a4d34 }),
      sailHull: new THREE.MeshPhongMaterial({ color: 0xe8e2d0, shininess: 70 }),
      sail: new THREE.MeshLambertMaterial({ color: 0xf3ecdc, side: THREE.DoubleSide }),
      barrierWood: new THREE.MeshLambertMaterial({ map: T.bark, color: 0x8f6d45 }),
      hay: new THREE.MeshLambertMaterial({ map: T.hay }),
      cross: new THREE.MeshLambertMaterial({ color: 0x8b7344 }),
      clock: new THREE.MeshBasicMaterial({ color: 0xf1e6c8 }),
      scope: new THREE.MeshPhongMaterial({ color: 0x44484b, shininess: 80 })
    };
    this.rnd = seeded(1999);
    this.build();
    this.batch.flush(this.group);
  }

  addCollider(x, z, r, type, kind, obj = null, height = 3) {
    const c = { x, z, r, type, kind, obj, height, alive: true, vy: 0, tilt: 0 };
    this.colliders.push(c);
    const k = `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`;
    let a = this.grid.get(k);
    if (!a) { a = []; this.grid.set(k, a); }
    a.push(c);
    return c;
  }

  query(x, z, rad = 4) {
    const out = [];
    const x0 = Math.floor((x - rad) / this.cell), x1 = Math.floor((x + rad) / this.cell);
    const z0 = Math.floor((z - rad) / this.cell), z1 = Math.floor((z + rad) / this.cell);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const a = this.grid.get(`${ix},${iz}`);
      if (a) for (const c of a) if (c.alive) out.push(c);
    }
    return out;
  }

  place(inst, x, y, z, sx, sy, sz, ry, color = null) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
      new THREE.Vector3(sx, sy, sz)
    );
    inst.setMatrixAt(inst.count, m);
    if (color) inst.setColorAt(inst.count, color);
    inst.count++;
  }

  build() {
    const T = this.T, rnd = this.rnd, track = this.track;
    const lowfx = this.lowfx;
    const foliageMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    addWind(foliageMat, 0.026, this.wind);
    const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    addWind(treeMat, 0.012, this.wind);
    const rockMat = new THREE.MeshLambertMaterial({ map: T.stone, color: 0xb6b2a8 });
    const hayMat = new THREE.MeshLambertMaterial({ map: T.hay });

    const counts = {
      conifer: lowfx ? 280 : 720, broad: lowfx ? 220 : 600,
      bush: lowfx ? 170 : 520, grass: lowfx ? 340 : 1600,
      reed: lowfx ? 85 : 340, rock: lowfx ? 75 : 210,
      hay: lowfx ? 60 : 90, post: 130, wildflower: lowfx ? 95 : 340
    };
    const mk = (geo, mat, n) => {
      const im = new THREE.InstancedMesh(geo, mat, n);
      im.count = 0;
      im.frustumCulled = false;
      this.group.add(im);
      return im;
    };
    const I = {
      conifer: mk(makeConiferGeo(), treeMat, counts.conifer),
      broad: mk(makeBroadleafGeo(), treeMat, counts.broad),
      bush: mk(makeBushGeo(), foliageMat, counts.bush),
      grass: mk(makeGrassGeo(), foliageMat, counts.grass),
      reed: mk(makeReedGeo(), foliageMat, counts.reed),
      rock: mk(makeRockGeo(1.3), rockMat, counts.rock),
      hay: mk(tx(new THREE.CylinderGeometry(0.62, 0.62, 1.35, 12), 0, 0.62, 0, 0, 0, Math.PI / 2), hayMat, counts.hay),
      post: mk((() => {
        const white = tintGeo(tx(new THREE.BoxGeometry(0.09, 1.0, 0.09), 0, 0.5, 0), 0xf0ead8);
        const orange = tintGeo(tx(new THREE.BoxGeometry(0.10, 0.12, 0.10), 0, 0.88, 0), 0xe87022);
        return mergeGeometries([white, orange], false);
      })(), new THREE.MeshLambertMaterial({ vertexColors: true }), counts.post),
      flower: mk((() => {
        const parts = [tintGeo(tx(new THREE.ConeGeometry(0.04, 0.42, 3), 0, 0.21, 0), 0x679142)];
        for (const [c, x, z] of [[0xf4d84b, 0.03, 0], [0xe45b5b, -0.04, 0.03], [0xf2ece0, 0, -0.04]]) {
          parts.push(tintGeo(tx(new THREE.IcosahedronGeometry(0.07, 0), x, 0.44, z), c));
        }
        return mergeGeometries(parts, false);
      })(), new THREE.MeshLambertMaterial({ vertexColors: true }), counts.wildflower)
    };
    this.inst = I;

    const regionOf = s => track.regionAt(s).id;
    const placeAt = (s, d, type, scale, collider = false, extra = {}) => {
      if (I[type].count >= I[type].instanceMatrix.count) return false;
      const q = track.point(s, d);
      const n = track.nearest(q.x, q.z);
      const y = track.terrainHeight(q.x, q.z, n);
      const ry = rnd() * Math.PI * 2;
      const c = new THREE.Color().setHSL(0.25 + (rnd() - 0.5) * 0.06, 0.25 + rnd() * 0.18, 0.78 + rnd() * 0.32);
      this.place(I[type], q.x, y - 0.06, q.z, scale, scale * (0.9 + rnd() * 0.22), scale, ry, c);
      if (collider) {
        const rad = type === 'conifer' ? 0.95 * scale : type === 'broad' ? 1.35 * scale
          : type === 'rock' ? 1.05 * scale : type === 'hay' ? 0.78 : 0.55 * scale;
        this.addCollider(q.x, q.z, rad,
          type === 'rock' ? 'solid' : (type === 'conifer' || type === 'broad' || type === 'hay') ? (type === 'hay' ? 'breakable' : 'solid') : 'soft',
          type, { inst: I[type], index: I[type].count - 1, scale }, 3);
      }
      return true;
    };

    // Trackside scenery bands all along route + 300m past finish
    const total = track.length;
    const step = lowfx ? 6.4 : 3.6;
    const dens = lowfx ? 0.88 : 1;
    for (let s = 6; s < total - 10; s += step) {
      const f = s / total, reg = regionOf(s);
      const inVillage = f > 0.51 && f < 0.62;
      const inGorge = f > 0.62 && f < 0.75;
      const inForest = f > 0.15 && f < 0.38;
      const inLake = f > 0.75;
      for (const side of [-1, 1]) {
        const d0 = ROAD_HALF + SHOULDER + 1.2;
        // Reflector posts along gorge, forest and village edges
        if ((inGorge || f < 0.05 || inLake) && Math.floor(s / 22) !== Math.floor((s - step) / 22)) {
          const q = track.point(s, side * (ROAD_HALF + SHOULDER + 0.6));
          const y = track.terrainHeight(q.x, q.z, track.nearest(q.x, q.z));
          this.place(I.post, q.x, y, q.z, 1, 1, 1, Math.atan2(track.tan[Math.min(track.N, Math.round(s / track.ds))].x, track.tan[Math.min(track.N, Math.round(s / track.ds))].z));
          this.addCollider(q.x, q.z, 0.24, 'breakable', 'post', { inst: I.post, index: I.post.count - 1 }, 1);
        }
        // Grass tufts & wildflowers near shoulder
        if (rnd() < (0.85 * dens)) placeAt(s + rnd() * step, side * (d0 + 0.5 + rnd() * 5), 'grass', 0.7 + rnd() * 0.6);
        if (rnd() < 0.26 * dens) placeAt(s + rnd() * step, side * (d0 + 1 + rnd() * 7), 'flower', 0.8 + rnd() * 0.5);

        if (inGorge) {
          if (rnd() < 0.38 * dens) placeAt(s + rnd() * step, side * (9.5 + rnd() * 10), 'rock', 0.8 + rnd() * 1.6, rnd() < 0.55);
          if (rnd() < 0.16 * dens) placeAt(s + rnd() * step, side * (16 + rnd() * 28), 'conifer', 0.9 + rnd() * 0.5, false);
          continue;
        }
        if (inVillage) {
          if (rnd() < 0.16) placeAt(s + rnd() * step, side * (9 + rnd() * 4), 'bush', 0.7 + rnd() * 0.4, rnd() < 0.2);
          continue;
        }
        // Roadside hedgerow / bush line in farmland, forest and lake
        const hedgeChance = inForest ? 0.30 : inLake ? 0.24 : 0.42;
        if (rnd() < hedgeChance * dens) {
          placeAt(s + rnd() * step, side * (d0 + 1.2 + rnd() * 2.5), 'bush', 0.8 + rnd() * 0.65, rnd() < (inForest ? 0.25 : 0.5));
        }
        // Trees in layered bands
        const treeChance = inForest ? 0.92 : inLake ? 0.52 : 0.24;
        if (rnd() < treeChance * dens) {
          const dist = inForest ? (10 + rnd() * 70) : (15 + rnd() * 75);
          const type = (inForest ? (rnd() < 0.55 ? 'conifer' : 'broad') : (rnd() < 0.35 ? 'conifer' : 'broad'));
          placeAt(s + rnd() * step, side * dist, type, 0.82 + rnd() * 0.65, dist < 26 && rnd() < 0.55);
        }
        // Hay bales in farmland
        if ((reg === 'farmland') && rnd() < 0.075 * dens) {
          placeAt(s + rnd() * step, side * (13 + rnd() * 48), 'hay', 0.9 + rnd() * 0.3, true);
        }
        // Rocks scattered
        if (rnd() < (inLake ? 0.12 : 0.045) * dens) {
          placeAt(s + rnd() * step, side * (12 + rnd() * 55), 'rock', 0.5 + rnd() * 1.1, rnd() < 0.5);
        }
      }
    }

    // Extra off-road forest patches & far field trees (fills horizon richness)
    for (let k = 0; k < (lowfx ? 95 : 340); k++) {
      const s = rnd() * total;
      const side = rnd() < 0.5 ? -1 : 1;
      const d = side * (55 + rnd() * 100);
      const q = track.point(s, d);
      if (track.nearest(q.x, q.z).dist < 30) continue;
      const y = track.terrainHeight(q.x, q.z);
      const type = rnd() < 0.45 ? 'conifer' : 'broad';
      if (I[type].count >= I[type].instanceMatrix.count) continue;
      const sc = 0.85 + rnd() * 0.7;
      this.place(I[type], q.x, y - 0.1, q.z, sc, sc * (0.9 + rnd() * 0.25), sc, rnd() * 6.28,
        new THREE.Color().setHSL(0.25 + (rnd() - 0.5) * 0.05, 0.3, 0.8 + rnd() * 0.25));
    }

    // Reeds and rocks around the lake shoreline
    const L = track.lake;
    for (let k = 0; k < counts.reed; k++) {
      const a = rnd() * Math.PI * 2;
      const rr = 0.90 + rnd() * 0.22;
      const ca = Math.cos(a), sa = Math.sin(a);
      const lx = Math.cos(a) * L.rx * rr, lz = Math.sin(a) * L.rz * rr;
      const ca2 = Math.cos(L.angle), sa2 = Math.sin(L.angle);
      const x = L.x + lx * ca2 + lz * sa2;
      const z = L.z - lx * sa2 + lz * ca2;
      if (track.nearest(x, z).d < ROAD_HALF + 4) continue;
      const y = Math.max(L.level - 0.15, track.terrainHeight(x, z) - 0.05);
      this.place(I.reed, x, y, z, 0.8 + rnd() * 0.6, 0.8 + rnd() * 0.7, 0.8 + rnd() * 0.6, rnd() * 6.28,
        new THREE.Color().setHSL(0.22 + rnd() * 0.06, 0.32, 0.85 + rnd() * 0.2));
    }
    for (let i = 0; i < I.conifer.count; i++) I.conifer.instanceMatrix.needsUpdate = true;
    for (const k of Object.keys(I)) {
      I[k].instanceMatrix.needsUpdate = true;
      if (I[k].instanceColor) I[k].instanceColor.needsUpdate = true;
    }

    this.buildStructures();
    this.buildWildlife();
    this.buildClouds();
    this.buildEndBarrier();
  }

  building(x, z, y, ry, w, d, h, T, kind = 'house', bake = true) {
    const g = new THREE.Group();
    g.position.set(x, y, z); g.rotation.y = ry;
    const M = this.M;
    const wallMat = M.timber, roofMat = M.roof, woodMat = M.wood, frameMat = M.frame, glass = M.glass;
    const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.45, d + 0.4), M.stone);
    base.position.y = 0.22; g.add(base);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), kind === 'barn' ? woodMat : wallMat);
    body.position.y = 0.45 + h / 2; g.add(body);
    // Pitched roof (two sloped slabs, gable ends filled)
    const roofH = kind === 'barn' ? 2.5 : 1.9;
    const slopeLen = Math.sqrt((w / 2 + 0.45) ** 2 + roofH ** 2);
    const angle = Math.atan2(roofH, w / 2 + 0.45);
    for (const sx of [-1, 1]) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.16, d + 0.9), roofMat);
      slab.position.set(sx * (w / 4 + 0.22), 0.45 + h + roofH / 2, 0);
      slab.rotation.z = -sx * angle;
      g.add(slab);
    }
    const gable = new THREE.Shape();
    gable.moveTo(-w / 2, 0); gable.lineTo(w / 2, 0); gable.lineTo(0, roofH); gable.closePath();
    const gg = new THREE.ShapeGeometry(gable);
    for (const sz of [-1, 1]) {
      const gm = new THREE.Mesh(gg, kind === 'barn' ? woodMat : wallMat);
      gm.position.set(0, 0.45 + h, sz * (d / 2 + 0.01));
      if (sz < 0) gm.rotation.y = Math.PI;
      g.add(gm);
    }
    // Windows with frames & shutters
    const floors = h > 4.5 ? 2 : 1;
    for (let fl = 0; fl < floors; fl++) {
      const wy = 1.45 + fl * 2.1;
      for (const sx of [-1, 1]) {
        for (const wz of [-d * 0.26, d * 0.26]) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.95, 0.68), glass);
          win.position.set(sx * (w / 2 + 0.02), wy, wz); g.add(win);
          const fr = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.08, 0.80), frameMat);
          fr.position.set(sx * (w / 2 + 0.005), wy, wz); g.add(fr);
          const win2 = win.clone(); win2.position.x = sx * (w / 2 + 0.055); g.add(win2);
          for (const sz of [-1, 1]) {
            const sh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.94, 0.22), M.shutter);
            sh.position.set(sx * (w / 2 + 0.05), wy, wz + sz * 0.48); g.add(sh);
          }
        }
      }
      // Front & back windows
      for (const sz of [-1, 1]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.92, 0.06), glass);
        win.position.set(-w * 0.26, wy, sz * (d / 2 + 0.05)); g.add(win);
        const win2 = win.clone(); win2.position.x = w * 0.26; g.add(win2);
      }
    }
    // Door
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.94, 1.9, 0.08), M.door);
    door.position.set(0, 1.40, -d / 2 - 0.04); g.add(door);
    // Chimney
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.6, 0.65), M.stone);
    chim.position.set(w * 0.28, 0.45 + h + roofH * 0.7, d * 0.2); g.add(chim);
    if (bake) this.batch.bakeGroup(g);
    this.addCollider(x, z, Math.max(w, d) * 0.55, 'solid', kind, null, h + roofH);
    return g;
  }

  buildStructures() {
    const T = this.T, M = this.M, track = this.track, rnd = this.rnd;
    // Village: houses flanking the road from 0.515 to 0.615
    for (let s = track.length * 0.515; s < track.length * 0.615; s += 26) {
      for (const side of [-1, 1]) {
        if (rnd() < 0.18) continue;
        const d = side * (14.5 + rnd() * 4.5);
        const q = track.point(s + rnd() * 7, d);
        const y = track.terrainHeight(q.x, q.z);
        const w = 7 + rnd() * 3.5, dep = 8 + rnd() * 3;
        this.building(q.x, q.z, y - 0.2, Math.atan2(track.tan[Math.round(s / track.ds)].x, track.tan[Math.round(s / track.ds)].z) + (side < 0 ? Math.PI : 0), w, dep, 4.4 + rnd() * 1.8, T, 'house');
      }
    }
    // Church with tall spire as village landmark
    {
      const q = track.point(track.length * 0.565, 36);
      const y = track.terrainHeight(q.x, q.z);
      const church = this.building(q.x, q.z, y - 0.2, 0.6, 10, 17, 6.5, T, 'house', false);
      const stone = M.stone;
      const roof = M.roof;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(4.8, 15, 4.8), stone);
      tower.position.set(0, 7.5, -6); church.add(tower);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(3.3, 9.5, 4), roof);
      spire.position.set(0, 19.5, -6); spire.rotation.y = Math.PI / 4; church.add(spire);
      const clock = new THREE.Mesh(new THREE.CircleGeometry(0.95, 16), M.clock);
      clock.position.set(0, 12.5, -8.45); church.add(clock);
      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.8, 0.18), M.cross);
      cross.position.set(0, 25, -6); church.add(cross);
      this.batch.bakeGroup(church);
      this.addCollider(q.x, q.z, 7.5, 'solid', 'church', null, 24);
    }
    // Barns, silos and fences in farmland
    for (let k = 0; k < 7; k++) {
      const s = track.length * (0.02 + k * 0.075);
      const side = k % 2 ? 1 : -1;
      const q = track.point(s, side * (24 + rnd() * 18));
      const y = track.terrainHeight(q.x, q.z);
      this.building(q.x, q.z, y - 0.2, rnd() * 6.28, 9 + rnd() * 3, 12 + rnd() * 4, 5.2, T, 'barn');
      if (rnd() < 0.75) {
        const sq = track.point(s + 8, side * (28 + rnd() * 10));
        const sy = track.terrainHeight(sq.x, sq.z);
        const silo = new THREE.Group();
        silo.position.set(sq.x, sy - 0.2, sq.z);
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.4, 10, 14), M.silo);
        cyl.position.y = 5; silo.add(cyl);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(2.3, 12, 8, 0, 6.28, 0, 1.57), M.dome);
        dome.position.y = 10; silo.add(dome);
        this.batch.bakeGroup(silo);
        this.addCollider(sq.x, sq.z, 2.6, 'solid', 'silo', null, 12);
      }
    }
    // Wooden fence rails along farmland stretches
    const fencePost = new THREE.BoxGeometry(0.14, 1.15, 0.14);
    const fenceRail = new THREE.BoxGeometry(0.07, 0.11, 4.2);
    const wood = M.fence;
    for (let s = 20; s < track.length * 0.16; s += 4.2) {
      for (const side of [-1, 1]) {
        if (Math.floor(s / 34) % 2 === 0 && side > 0) continue;
        const q = track.point(s, side * 11.2), q2 = track.point(s + 4.2, side * 11.2);
        const y = track.terrainHeight(q.x, q.z), y2 = track.terrainHeight(q2.x, q2.z);
        const p = new THREE.Mesh(fencePost, wood);
        p.position.set(q.x, y + 0.50, q.z); this.batch.bakeGroup(p);
        const rail = new THREE.Mesh(fenceRail, wood);
        rail.position.set((q.x + q2.x) / 2, (y + y2) / 2 + 0.78, (q.z + q2.z) / 2);
        rail.rotation.y = Math.atan2(q2.x - q.x, q2.z - q.z);
        this.batch.bakeGroup(rail);
        if (s % 8.4 < 4.2) this.addCollider(q.x, q.z, 0.45, 'breakable', 'fence', null, 1.2);
      }
    }
    // Utility poles + catenary wires
    const poleMat = M.pole;
    let prev = null;
    for (let s = 45; s < track.length * 0.52; s += 55) {
      const q = track.point(s, -13.5);
      const y = track.terrainHeight(q.x, q.z);
      const pole = new THREE.Group(); pole.position.set(q.x, y - 0.2, q.z);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.20, 9.5, 7), poleMat);
      trunk.position.y = 4.75; pole.add(trunk);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 0.16), poleMat);
      bar.position.y = 8.8; pole.add(bar);
      for (const sx of [-0.95, 0.95]) {
        const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.18, 6), M.ins);
        ins.position.set(sx, 9.0, 0); pole.add(ins);
      }
      this.batch.bakeGroup(pole);
      this.addCollider(q.x, q.z, 0.35, 'solid', 'pole', null, 9);
      const cur = { p: new THREE.Vector3(q.x, y + 9.0, q.z), right: track.right[Math.min(track.N, Math.round(s / track.ds))] };
      if (prev) {
        for (const sx of [-0.95, 0.95]) {
          const a = prev.p.clone().addScaledVector(prev.right, sx);
          const b = cur.p.clone().addScaledVector(cur.right, sx);
          const mid = a.clone().lerp(b, 0.5); mid.y -= 0.9;
          const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
          const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 5, 0.022, 3, false), M.wire);
          this.batch.bakeGroup(wire);
        }
      }
      prev = cur;
    }
    // Stone walls in village and gorge
    const stoneMat = M.stone;
    for (let s = track.length * 0.63; s < track.length * 0.73; s += 9) {
      for (const side of [-1, 1]) {
        if (rnd() < 0.45) continue;
        const q = track.point(s, side * 9.6);
        const y = track.terrainHeight(q.x, q.z);
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.05, 8.6), stoneMat);
        wall.position.set(q.x, y + 0.5, q.z);
        wall.rotation.y = Math.atan2(track.tan[Math.min(track.N, Math.round(s / track.ds))].x, track.tan[Math.min(track.N, Math.round(s / track.ds))].z);
        this.batch.bakeGroup(wall);
        this.addCollider(q.x, q.z, 1.7, 'solid', 'wall', null, 1.1);
      }
    }
    // Belvedere overlook at finish + jetty and boats on lake
    this.buildBelvedere();
    this.buildLakeProps();
  }

  buildBelvedere() {
    const T = this.T, M = this.M, b = this.track.belvedere;
    const q = b.p.clone().addScaledVector(b.right, -26);
    const y = Math.max(this.track.terrainHeight(q.x, q.z), 14);
    const g = new THREE.Group();
    g.position.set(q.x, y - 0.2, q.z);
    const stone = M.stone;
    const wood = M.lakeWood;
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 8.2, 0.65, 16), stone);
    plat.position.y = 0.3; g.add(plat);
    // Balustrade (posts + rail)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.05, 0.35), stone);
      p.position.set(Math.cos(a) * 7.1, 1.1, Math.sin(a) * 7.1); g.add(p);
    }
    const rail = new THREE.Mesh(new THREE.TorusGeometry(7.1, 0.17, 6, 24), stone);
    rail.rotation.x = Math.PI / 2; rail.position.y = 1.6; g.add(rail);
    // Timber pergola / pavilion
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.4, 0.28), wood);
      post.position.set(sx * 2.6, 2.2, sz * 2.6); g.add(post);
    }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 1.6, 4), M.roof);
    roof.rotation.y = Math.PI / 4; roof.position.y = 4.7; g.add(roof);
    const table = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 10), wood);
    table.position.y = 1.15; g.add(table);
    // Viewing telescope
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.15, 1.2, 8), M.scope);
    scope.position.set(4.8, 1.5, 0); scope.rotation.z = -0.35; g.add(scope);
    this.batch.bakeGroup(g);
    this.addCollider(q.x, q.z, 7.5, 'solid', 'belvedere', null, 5);
  }

  buildLakeProps() {
    const T = this.T, M = this.M, L = this.track.lake;
    const wood = M.lakeWood;
    const g = new THREE.Group();
    const ang = L.angle + 1.2;
    const start = new THREE.Vector3(L.x + Math.cos(ang) * L.rx * 0.45, 0, L.z + Math.sin(ang) * L.rz * 0.45);
    g.position.set(start.x, L.level + 0.65, start.z);
    g.rotation.y = ang;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 18), wood);
    deck.position.set(0, 0, -7); g.add(deck);
    for (let i = 0; i < 6; i++) {
      for (const sx of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.4, 6), wood);
        p.position.set(sx * 1.15, -0.8, -i * 3.2); g.add(p);
      }
    }
    // Moored rowboat
    const boat = new THREE.Group();
    boat.position.set(3.4, -0.35, -9); boat.rotation.y = 0.3;
    const hull = new THREE.Mesh(new THREE.SphereGeometry(1.4, 10, 8), M.boat);
    hull.scale.set(0.55, 0.35, 1.8); boat.add(hull);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(1.3, 10, 8), M.boatInner);
    inner.scale.set(0.48, 0.28, 1.65); inner.position.y = 0.12; boat.add(inner);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.35), wood);
    seat.position.y = 0.28; boat.add(seat);
    g.add(boat);
    // Small sailboat further out
    const sail = new THREE.Group();
    sail.position.set(-14, -0.4, -26);
    const sh = new THREE.Mesh(new THREE.SphereGeometry(1.7, 10, 8), M.sailHull);
    sh.scale.set(0.6, 0.35, 1.9); sail.add(sh);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 7, 6), wood);
    mast.position.y = 3.4; sail.add(mast);
    const cloth = new THREE.Mesh(new THREE.BufferGeometry(), M.sail);
    cloth.geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.8, 0, 0, 6.6, 0, 0, 0.8, -2.4], 3));
    cloth.geometry.computeVertexNormals();
    sail.add(cloth);
    g.add(sail);
    this.batch.bakeGroup(g);
  }

  buildWildlife() {
    const birdMat = new THREE.MeshLambertMaterial({ color: 0x2c333a, side: THREE.DoubleSide });
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.65, 5), birdMat);
      body.rotation.x = Math.PI / 2; g.add(body);
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.03, 0.30), birdMat);
      wingL.position.x = -0.46; g.add(wingL);
      const wingR = wingL.clone(); wingR.position.x = 0.46; g.add(wingR);
      const center = this.track.point(this.track.length * (0.78 + (i % 4) * 0.06), (i % 2 ? -1 : 1) * (45 + i * 12));
      this.group.add(g);
      this.birds.push({ g, wingL, wingR, cx: center.x, cz: center.z, y: 42 + i * 4, r: 32 + i * 9, phase: i * 0.7, speed: 0.22 + i * 0.02 });
    }
  }

  buildClouds() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    for (let i = 0; i < 16; i++) {
      const x = 30 + Math.random() * 196, y = 45 + Math.random() * 45, r = 18 + Math.random() * 30;
      const gr = g.createRadialGradient(x, y, 2, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.48)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.28); g.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.82 });
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(160 + Math.random() * 180, 70 + Math.random() * 60), mat);
      m.position.set(-500 + Math.random() * 900, 165 + Math.random() * 90, -2900 + Math.random() * 3000);
      m.rotation.x = -0.55;
      this.group.add(m);
      this.clouds.push(m);
    }
  }

  buildEndBarrier() {
    const T = this.T, M = this.M, s = this.track.length - 10;
    const q = this.track.point(s, 0);
    const tan = this.track.tan[this.track.N];
    const g = new THREE.Group();
    g.position.set(q.x, q.y, q.z);
    g.rotation.y = Math.atan2(tan.x, tan.z);
    const wood = M.barrierWood;
    const bale = M.hay;
    for (let i = -3; i <= 3; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.35, 10), bale);
      b.rotation.z = Math.PI / 2;
      b.position.set(i * 1.55, 0.62, 0);
      g.add(b);
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.6, 0.16), wood);
      p.position.set(i * 1.55, 1.3, -0.7); g.add(p);
    }
    const board = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.45, 0.12), wood);
    board.position.set(0, 2.3, -0.7); g.add(board);
    this.batch.bakeGroup(g);
    for (let i = -3; i <= 3; i++) {
      const bp = this.track.point(s, i * 1.55);
      this.addCollider(bp.x, bp.z, 0.85, 'solid', 'barrier', null, 2);
    }
  }

  knock(c) {
    c.alive = false;
    if (c.type === 'breakable') {
      c.fall = 1;
      c.tilt = (this.rnd() - 0.5) * 1.9;
      c.tiltX = (this.rnd() - 0.5) * 0.9;
      if (c.obj && c.obj.inst) this.breakables.push(c);
    }
  }

  update(dt, time) {
    this.wind.value = time;
    if (this.track.waterMat && this.track.waterMat.map) {
      this.track.waterMat.map.offset.set(time * 0.012, time * 0.008);
    }
    for (const b of this.birds) {
      const a = time * b.speed + b.phase;
      b.g.position.set(b.cx + Math.cos(a) * b.r, b.y + Math.sin(a * 2.1) * 3, b.cz + Math.sin(a) * b.r * 0.7);
      b.g.rotation.y = -a + Math.PI / 2;
      const flap = Math.sin(time * 7.5 + b.phase * 3) * 0.55;
      b.wingL.rotation.z = flap; b.wingR.rotation.z = -flap;
    }
    for (const c of this.clouds) c.position.x += dt * 1.6;
    // Animate knocked-over breakable props
    for (const c of this.breakables) {
      if (c.fall > 0) {
        c.fall = Math.max(0, c.fall - dt * 1.6);
        const obj = c.obj;
        if (obj && obj.inst) {
          const m = new THREE.Matrix4();
          obj.inst.getMatrixAt(obj.index, m);
          const t = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
          m.decompose(t, q, sc);
          q.setFromEuler(new THREE.Euler(c.tilt * (1 - c.fall), 0, c.tiltX * (1 - c.fall)));
          t.y -= (1 - c.fall) * 0.35;
          m.compose(t, q, sc);
          obj.inst.setMatrixAt(obj.index, m);
          obj.inst.instanceMatrix.needsUpdate = true;
        }
      }
    }
  }
}
