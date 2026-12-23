import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, smoothstep, fbm, mulberry32, canvasTexture } from './util.js';
import { mergeByMaterial } from './cars.js';

export const SECTIONS = [
  { t0: 0.0, t1: 0.19, name: 'Forest Lanes', short: 'FOREST', amb: 'forest' },
  { t0: 0.19, t1: 0.4, name: 'Patchwork Farmland', short: 'FARMLAND', amb: 'farm' },
  { t0: 0.4, t1: 0.56, name: 'St. Aubin Village', short: 'VILLAGE', amb: 'village' },
  { t0: 0.56, t1: 0.78, name: 'Roche Gorge', short: 'GORGE', amb: 'gorge' },
  { t0: 0.78, t1: 1.0, name: 'Lake Belvédère', short: 'LAKE', amb: 'lake' },
];

const TRACK_POINTS = [
  [0, 0, 0], [8, 0.5, 110], [-24, 2, 230], [-10, 5, 350], [46, 8, 460],
  [86, 10, 585], [38, 12, 720], [-38, 11, 840], [-58, 8, 955], [-4, 6, 1080],
  [72, 5, 1200], [112, 4, 1340], [66, 5, 1480], [8, 7, 1560], [-18, 9, 1660],
  [8, 13, 1780], [74, 17, 1890], [114, 20, 2010], [76, 24, 2130], [-2, 27, 2235],
  [-66, 29, 2320], [-96, 27, 2440], [-38, 23, 2555], [56, 18, 2655], [114, 13, 2775],
  [94, 9, 2895], [38, 7, 2995],
];

const SM = {
  plaster: new THREE.MeshStandardMaterial({ color: 0xe6dcc4, roughness: 0.9 }),
  plaster2: new THREE.MeshStandardMaterial({ color: 0xd8cfb8, roughness: 0.9 }),
  timber: new THREE.MeshStandardMaterial({ color: 0x3a2a1d, roughness: 0.85 }),
  roof: new THREE.MeshStandardMaterial({ color: 0x54423a, roughness: 0.9 }),
  roof2: new THREE.MeshStandardMaterial({ color: 0x4b4440, roughness: 0.9 }),
  win: new THREE.MeshStandardMaterial({ color: 0x27333a, roughness: 0.2, metalness: 0.4 }),
  frame: new THREE.MeshStandardMaterial({ color: 0xece4d2, roughness: 0.7 }),
  shutter: new THREE.MeshStandardMaterial({ color: 0x5d6b52, roughness: 0.8 }),
  shutter2: new THREE.MeshStandardMaterial({ color: 0x7a4634, roughness: 0.8 }),
  door: new THREE.MeshStandardMaterial({ color: 0x513322, roughness: 0.8 }),
  stone: new THREE.MeshStandardMaterial({ color: 0x9a917c, roughness: 0.95 }),
  stone2: new THREE.MeshStandardMaterial({ color: 0x8d8574, roughness: 0.95 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x6a5238, roughness: 0.9 }),
  woodDark: new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.9 }),
  metal: new THREE.MeshStandardMaterial({ color: 0xa8aaa4, metalness: 0.7, roughness: 0.4 }),
  slate: new THREE.MeshStandardMaterial({ color: 0x4a4a4e, roughness: 0.85 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xc8b06a, metalness: 0.7, roughness: 0.4 }),
  hull: new THREE.MeshStandardMaterial({ color: 0x3c5a6a, roughness: 0.5 }),
  hull2: new THREE.MeshStandardMaterial({ color: 0xe8e2d2, roughness: 0.5 }),
  sail: new THREE.MeshStandardMaterial({ color: 0xf0ead8, side: THREE.DoubleSide, roughness: 0.9 }),
};

const LATS = [-150, -112, -82, -58, -42, -30, -21, -14, -9.5, -7, -5, 0, 5, 7, 9.5, 14, 21, 30, 42, 58, 82, 112, 150];

function colorGeo(geo, hex, rng, jitter = 0.05) {
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const base = new THREE.Color(hex);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const j = 1 - jitter + rng() * jitter * 2;
    c.copy(base).multiplyScalar(j);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function matr(x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0));
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
  return m;
}

function windMaterial(mat, uniform, strength = 1) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = uniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 wi = instanceMatrix * vec4(0.0,0.0,0.0,1.0);
        #else
          vec4 wi = vec4(0.0);
        #endif
        float wsw = sin(uWind * 1.6 + wi.x * 0.31 + wi.z * 0.23) * 0.5 + sin(uWind * 2.7 + wi.z * 0.6) * 0.2;
        float wh = max(position.y, 0.0);
        transformed.x += wsw * wh * 0.09 * ${strength.toFixed(2)};
        transformed.z += wsw * wh * 0.05 * ${strength.toFixed(2)};`);
  };
  mat.customProgramCacheKey = () => 'wind' + strength;
  return mat;
}

export class World {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.low = !!opts.low;
    this.wind = { value: 0 };
    this.time = 0;
    this.colliders = [];
    this.grid = new Map();
    this.props = [];
    this.cell = 24;
    this.clouds = [];
    this.birds = [];
    this.batches = new Map();
    this.rng = mulberry32(2000);

    const pts = TRACK_POINTS.map(p => new THREE.Vector3(p[0], p[1], p[2]));
    this.curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.4);
    this.length = this.curve.getLength();
    this.N = 600;
    this.samples = [];
    for (let i = 0; i <= this.N; i++) {
      const u = i / this.N;
      const p = this.curve.getPointAt(u);
      const tan = this.curve.getTangentAt(u).setY(0).normalize();
      const nor = new THREE.Vector3(-tan.z, 0, tan.x);
      this.samples.push({ u, p, tan, nor, dist: u * this.length, curv: 0, radius: 999 });
    }
    for (let i = 1; i < this.N; i++) {
      const a = this.samples[i - 1].tan, b = this.samples[i + 1].tan;
      const ang = Math.acos(clamp(a.dot(b), -1, 1));
      const ds = this.samples[i + 1].dist - this.samples[i - 1].dist;
      this.samples[i].curv = ang / Math.max(ds, 0.001);
      this.samples[i].radius = 1 / Math.max(this.samples[i].curv, 0.0005);
    }
    this.samples[0].radius = this.samples[1].radius;
    this.samples[this.N].radius = this.samples[this.N - 1].radius;

    this.startU = 0.015;
    this.finishU = 0.958;
    this.startDist = this.startU * this.length;
    this.finishDist = this.finishU * this.length;
    const lakeSample = this.sampleAt(0.9);
    this.waterY = lakeSample.p.y - 11;
    this.lakeCenter = lakeSample.p.clone().addScaledVector(lakeSample.nor, 95);

    this.buildSky();
    this.buildLights();
    this.buildTerrain();
    this.buildRoad();
    this.buildScenery();
    this.buildStructures();
    this.buildLake();
    this.buildDistant();
    this.buildBarrier();
  }

  sectionIndex(u) {
    for (let i = 0; i < SECTIONS.length; i++) if (u < SECTIONS[i].t1) return i;
    return SECTIONS.length - 1;
  }
  sectionAt(u) { return SECTIONS[this.sectionIndex(u)]; }
  sampleAt(u) { return this.samples[clamp(Math.round(u * this.N), 0, this.N)]; }

  bank(i, lat) {
    const s = this.samples[i];
    const sec = this.sectionIndex(s.u);
    const d = Math.abs(lat);
    const side = lat >= 0 ? 1 : -1;
    const n = fbm(s.p.x * 0.018 + side * 17.3, s.p.z * 0.018);
    if (d < 6.5) return -0.09;
    const e = d - 6.5;
    let h = -0.06;
    if (sec === 0) {
      h += Math.min(e * 0.24, 26) + (n - 0.5) * Math.min(e * 0.4, 10);
    } else if (sec === 1) {
      h += Math.min(e * 0.05, 8) + (n - 0.5) * Math.min(e * 0.22, 6) - Math.sin(e * 0.06) * 1.1;
    } else if (sec === 2) {
      h += Math.min(e * 0.035, 5) + (n - 0.5) * 1.4;
    } else if (sec === 3) {
      h += Math.min(e * 0.9, 36) + (n - 0.5) * Math.min(e * 0.5, 13);
    } else if (side > 0) {
      const drop = smoothstep(clamp((e - 4) / 52, 0, 1));
      h -= drop * 28;
      h += (n - 0.5) * 2.4;
    } else {
      h += Math.min(e * 0.2, 22) + (n - 0.5) * Math.min(e * 0.32, 8);
    }
    return lerp(-0.06, h, smoothstep(clamp(e / 5, 0, 1)));
  }

  cellColor(sec, x, z, lat) {
    const c = new THREE.Color();
    const n = fbm(x * 0.05, z * 0.05);
    if (sec === 0) c.setHSL(0.28 + n * 0.03, 0.34, 0.19 + n * 0.07);
    else if (sec === 1) {
      if (Math.abs(lat) < 11) c.setHSL(0.25, 0.34, 0.24 + n * 0.05);
      else {
        const f = Math.floor(fbm(x * 0.009 + 3, z * 0.009) * 6);
        const pal = [0x8e9a4e, 0xa89c58, 0x6f8a44, 0xb0a468, 0x5d7a3c, 0x968a50];
        c.set(pal[f % pal.length]);
        c.offsetHSL(0, 0, (n - 0.5) * 0.05);
      }
    } else if (sec === 2) c.setHSL(0.26, 0.3, 0.27 + n * 0.05);
    else if (sec === 3) c.setHSL(0.09 + n * 0.03, 0.22, 0.24 + n * 0.09);
    else {
      c.setHSL(0.26, 0.3, 0.24 + n * 0.06);
      if (Math.abs(lat) > 30) c.lerp(new THREE.Color(0x9a8d66), 0.4 * smoothstep((Math.abs(lat) - 30) / 30));
    }
    return c;
  }

  heightAt(x, z) {
    const n = this.nearest(x, z);
    if (Math.abs(n.lat) < 6.6) return n.s.p.y;
    return n.s.p.y + this.bank(n.i, n.lat);
  }
  nearest(x, z) {
    let best = 0, bd = Infinity;
    for (let i = 0; i <= this.N; i++) {
      const s = this.samples[i];
      const dx = x - s.p.x, dz = z - s.p.z;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = i; }
    }
    const s = this.samples[best];
    return { i: best, s, lat: (x - s.p.x) * s.nor.x + (z - s.p.z) * s.nor.z, dist: Math.sqrt(bd) };
  }
  inWater(x, z) {
    if (Math.hypot(x - this.lakeCenter.x, z - this.lakeCenter.z) > 292) return false;
    return this.heightAt(x, z) < this.waterY - 0.15;
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(2600, 24, 14);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uSun: { value: new THREE.Vector3(0.45, 0.55, -0.7).normalize() } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `varying vec3 vDir; uniform vec3 uSun;
        void main(){
          float h = clamp(vDir.y, -0.15, 1.0);
          vec3 top = vec3(0.20,0.42,0.68);
          vec3 mid = vec3(0.55,0.72,0.83);
          vec3 hor = vec3(0.83,0.86,0.82);
          vec3 col = mix(hor, mid, smoothstep(0.0,0.28,h));
          col = mix(col, top, smoothstep(0.24,0.85,h));
          float sd = max(dot(normalize(vDir), uSun), 0.0);
          col += vec3(1.0,0.86,0.6) * pow(sd, 90.0) * 0.9;
          col += vec3(1.0,0.82,0.55) * pow(sd, 7.0) * 0.16;
          gl_FragColor = vec4(col, 1.0);
        }`
    });
    const sky = new THREE.Mesh(geo, mat);
    sky.frustumCulled = false;
    this.scene.add(sky);
    this.sky = sky;
  }

  buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xbcd7ea, 0x3d4a2c, 1.05));
    const sun = new THREE.DirectionalLight(0xfff1d4, 2.1);
    sun.position.set(160, 220, -120);
    sun.castShadow = !this.low;
    if (sun.castShadow) {
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.near = 20; sun.shadow.camera.far = 700;
      sun.shadow.camera.left = -70; sun.shadow.camera.right = 70;
      sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70;
      sun.shadow.bias = -0.0008;
    }
    this.scene.add(sun);
    this.sun = sun;
  }

  buildTerrain() {
    const rows = [];
    for (let i = 0; i <= this.N; i += 2) rows.push(i);
    const pos = [], col = [], idx = [];
    const c = new THREE.Color();
    for (let r = 0; r < rows.length; r++) {
      const i = rows[r], s = this.samples[i];
      const sec = this.sectionIndex(s.u);
      for (let j = 0; j < LATS.length; j++) {
        const lat = LATS[j];
        const x = s.p.x + s.nor.x * lat, z = s.p.z + s.nor.z * lat;
        const y = s.p.y + this.bank(i, lat);
        pos.push(x, y, z);
        c.copy(this.cellColor(sec, x, z, lat));
        col.push(c.r, c.g, c.b);
      }
    }
    const W = LATS.length;
    for (let r = 0; r < rows.length - 1; r++) {
      for (let j = 0; j < W - 1; j++) {
        const a = r * W + j, b = a + 1, d = a + W, e = d + 1;
        idx.push(a, b, d, b, e, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = !this.low;
    this.scene.add(mesh);
    this.terrain = mesh;

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000),
      new THREE.MeshBasicMaterial({ color: 0x36482c }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = this.waterY - 24;
    this.scene.add(floor);
  }

  buildRoad() {
    const asphaltTex = canvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#45484b'; ctx.fillRect(0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      for (let i = 0; i < img.data.length; i += 4) {
        const n = (Math.random() - 0.5) * 34;
        img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
      }
      ctx.putImageData(img, 0, 0);
      ctx.strokeStyle = 'rgba(20,22,24,.35)'; ctx.lineWidth = 1;
      for (let k = 0; k < 8; k++) {
        ctx.beginPath();
        let x = Math.random() * w, y = Math.random() * h;
        ctx.moveTo(x, y);
        for (let q = 0; q < 5; q++) { x += (Math.random() - 0.5) * 22; y += Math.random() * 16; ctx.lineTo(x, y); }
        ctx.stroke();
      }
      for (let k = 0; k < 500; k++) {
        ctx.fillStyle = Math.random() > 0.5 ? 'rgba(120,124,126,.16)' : 'rgba(16,18,20,.2)';
        ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
      }
    }, [2, 40]);
    const asphaltMat = new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.93, metalness: 0.02, color: 0xb9babb });

    const shoulderTex = canvasTexture(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#8b8264'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1600; i++) {
        const g = 90 + Math.random() * 90;
        ctx.fillStyle = `rgba(${g},${g * 0.94},${g * 0.72},.5)`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    }, [1, 60]);
    const shoulderMat = new THREE.MeshStandardMaterial({ map: shoulderTex, roughness: 1, color: 0xc7bfa4 });

    const edgeMat = new THREE.MeshStandardMaterial({ color: 0xeee6d2, roughness: 0.55 });
    const centreMat = new THREE.MeshStandardMaterial({ color: 0xe8dfc4, roughness: 0.55 });

    const positionsRoad = [], uvsRoad = [], idxRoad = [];
    const positionsSh = [], uvsSh = [], idxSh = [];
    const step = 1;
    let vi = 0;
    for (let i = 0; i <= this.N; i += step) {
      const s = this.samples[i];
      const y = s.p.y;
      const w = 4.25, sw = 6.55;
      positionsRoad.push(s.p.x + s.nor.x * -w, y, s.p.z + s.nor.z * -w);
      positionsRoad.push(s.p.x + s.nor.x * w, y, s.p.z + s.nor.z * w);
      uvsRoad.push(0, s.dist / 7, 1, s.dist / 7);
      positionsSh.push(s.p.x + s.nor.x * -sw, y - 0.035, s.p.z + s.nor.z * -sw);
      positionsSh.push(s.p.x + s.nor.x * sw, y - 0.035, s.p.z + s.nor.z * sw);
      uvsSh.push(0, s.dist / 4, 1, s.dist / 4);
      if (i < this.N) {
        idxRoad.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
        idxSh.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
      }
      vi += 2;
    }
    const mk = (pos, uv, idx, mat) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = !this.low;
      this.scene.add(m);
      return m;
    };
    mk(positionsRoad, uvsRoad, idxRoad, asphaltMat);
    mk(positionsSh, uvsSh, idxSh, shoulderMat);

    const line = (offset, width, dashed, every = 10, len = 5) => {
      const p = [], ix = [];
      let v = 0;
      for (let i = 0; i <= this.N; i++) {
        const s = this.samples[i];
        if (dashed && (s.dist % every) > len) { v = 0; continue; }
        const o1 = offset - width / 2, o2 = offset + width / 2;
        p.push(s.p.x + s.nor.x * o1, s.p.y + 0.018, s.p.z + s.nor.z * o1);
        p.push(s.p.x + s.nor.x * o2, s.p.y + 0.018, s.p.z + s.nor.z * o2);
        if (v >= 2) ix.push(v - 2, v - 1, v, v - 1, v + 1, v);
        v += 2;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setIndex(ix);
      g.computeVertexNormals();
      this.scene.add(new THREE.Mesh(g, dashed ? centreMat : edgeMat));
    };
    line(-3.85, 0.12, false);
    line(3.85, 0.12, false);
    line(0, 0.1, true, 11, 4.5);
  }

  addCollider(x, z, r, kind, extra = {}) {
    const c = { x, z, r, kind, dead: false, ...extra };
    this.colliders.push(c);
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    const span = Math.ceil(r / this.cell);
    for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) {
      const k = (cx + i) + ',' + (cz + j);
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push(c);
    }
    return c;
  }
  queryColliders(x, z, radius) {
    const out = new Set();
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    const span = Math.ceil(radius / this.cell) + 1;
    for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) {
      const arr = this.grid.get((cx + i) + ',' + (cz + j));
      if (arr) for (const c of arr) if (!c.dead) out.add(c);
    }
    return out;
  }

  bake(obj) {
    obj.updateMatrixWorld(true);
    const list = [];
    obj.traverse((o) => { if (o.isMesh && o.geometry) list.push(o); });
    for (const m of list) {
      if (!this.batches.has(m.material)) this.batches.set(m.material, []);
      this.batches.get(m.material).push(m.geometry.clone().applyMatrix4(m.matrixWorld));
    }
  }
  flushBatches() {
    for (const [mat, geos] of this.batches) {
      let mesh = null;
      if (geos.length === 1) mesh = new THREE.Mesh(geos[0], mat);
      else {
        const merged = mergeGeometries(geos, false);
        if (merged) mesh = new THREE.Mesh(merged, mat);
      }
      if (mesh) { mesh.castShadow = !this.low; mesh.receiveShadow = !this.low; this.scene.add(mesh); }
      else for (const g of geos) this.scene.add(new THREE.Mesh(g, mat));
    }
    this.batches.clear();
  }

  addProp(mesh, x, z, r, type) {
    const prop = { mesh, x, z, r, type, knocked: false, vel: new THREE.Vector3(), ang: new THREE.Vector3(), rest: 0 };
    this.props.push(prop);
    prop.collider = this.addCollider(x, z, r, 'prop', { prop });
    return prop;
  }
  knockProp(prop, dir, force) {
    if (!prop || prop.knocked) return;
    prop.knocked = true;
    prop.collider.dead = true;
    prop.vel.set(dir.x * force * 3.2 + (Math.random() - 0.5) * 4, 2.5 + Math.random() * 3, dir.z * force * 3.2 + (Math.random() - 0.5) * 4);
    prop.ang.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 9);
  }

  buildScenery() {
    const rng = this.rng;
    const inst = {};
    const add = (key, geo, mat, matrix) => {
      if (!inst[key]) inst[key] = { geo, mat, mats: [] };
      inst[key].mats.push(matrix);
    };

    const trunkMat = windMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), this.wind, 0.35);
    const leafMat = windMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), this.wind, 1.0);
    const grassMat = windMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, transparent: false, alphaTest: 0.35 }), this.wind, 1.5);

    const coniferGeo = (() => {
      const parts = [];
      const tr = new THREE.CylinderGeometry(0.16, 0.26, 3.2, 6); tr.translate(0, 1.6, 0);
      parts.push(colorGeo(tr, 0x4a3524, rng, 0.08));
      const layers = [[1.9, 2.8, 3.2, 0x27462c], [1.5, 2.4, 4.6, 0x2c5030], [1.05, 2.0, 5.9, 0x315936], [0.6, 1.7, 7.0, 0x36603a]];
      for (const [r, h, y, col] of layers) {
        const cg = new THREE.ConeGeometry(r, h, 8); cg.translate(0, y, 0);
        parts.push(colorGeo(cg, col, rng, 0.09));
      }
      return mergeGeometries(parts, false);
    })();
    const broadGeo = (() => {
      const parts = [];
      const tr = new THREE.CylinderGeometry(0.2, 0.34, 3.4, 6); tr.translate(0, 1.7, 0);
      parts.push(colorGeo(tr, 0x50402c, rng, 0.08));
      const blobs = [[0, 4.3, 0, 2.1, 0x3f6033], [1.15, 5.0, 0.5, 1.5, 0x486b38], [-1.0, 5.2, -0.6, 1.45, 0x365a30], [0.2, 6.0, -0.2, 1.3, 0x527a40]];
      for (const [x, y, z, r, col] of blobs) {
        const bg = new THREE.IcosahedronGeometry(r, 1);
        bg.scale(1, 0.82, 1); bg.translate(x, y, z);
        parts.push(colorGeo(bg, col, rng, 0.1));
      }
      return mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g), false);
    })();
    const bushGeo = (() => {
      const bg = new THREE.IcosahedronGeometry(0.9, 1);
      bg.scale(1.25, 0.8, 1.1); bg.translate(0, 0.6, 0);
      return colorGeo(bg, 0x3d5c31, rng, 0.14);
    })();
    const rockGeo = (() => {
      const g = new THREE.DodecahedronGeometry(1, 0);
      g.scale(1, 0.75, 1.1); g.translate(0, 0.55, 0);
      return colorGeo(g, 0x807b6e, rng, 0.16);
    })();
    const grassGeo = (() => {
      const p1 = new THREE.PlaneGeometry(1.2, 0.95); p1.translate(0, 0.475, 0);
      const p2 = p1.clone(); p2.rotateY(Math.PI / 2);
      const g = mergeGeometries([p1, p2], false);
      return colorGeo(g, 0xffffff, rng, 0.0);
    })();
    const reedGeo = (() => {
      const p1 = new THREE.PlaneGeometry(1.1, 1.7); p1.translate(0, 0.85, 0);
      const p2 = p1.clone(); p2.rotateY(Math.PI / 2);
      return colorGeo(mergeGeometries([p1, p2], false), 0xffffff, rng, 0.0);
    })();
    const flowerGeo = new THREE.IcosahedronGeometry(0.075, 0);
    const flowerMat = new THREE.MeshStandardMaterial({ roughness: 0.7, vertexColors: false });

    const grassTex = canvasTexture(64, 64, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < 26; i++) {
        const x = 6 + Math.random() * (w - 12);
        const g = 90 + Math.random() * 80;
        ctx.strokeStyle = `rgb(${Math.floor(g * 0.55)},${Math.floor(g)},${Math.floor(g * 0.4)})`;
        ctx.lineWidth = 1 + Math.random() * 2;
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.quadraticCurveTo(x + (Math.random() - 0.5) * 18, h * 0.45, x + (Math.random() - 0.5) * 26, Math.random() * h * 0.5);
        ctx.stroke();
      }
    });
    const grassTexMat = windMaterial(new THREE.MeshStandardMaterial({ map: grassTex, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 1, color: 0xd8e6c0 }), this.wind, 1.6);
    const reedTex = canvasTexture(64, 96, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < 18; i++) {
        const x = 8 + Math.random() * (w - 16);
        ctx.strokeStyle = `rgba(${120 + Math.random() * 40},${140 + Math.random() * 40},${70 + Math.random() * 30},.95)`;
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(x, h); ctx.quadraticCurveTo(x + (Math.random() - 0.5) * 14, h * 0.4, x + (Math.random() - 0.5) * 18, Math.random() * h * 0.3); ctx.stroke();
        ctx.fillStyle = 'rgba(120,86,50,.9)';
        ctx.fillRect(x - 1.2, 12 + Math.random() * 26, 2.4, 12);
      }
    });
    const reedMat = windMaterial(new THREE.MeshStandardMaterial({ map: reedTex, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 1 }), this.wind, 1.3);

    const treePositions = [];
    const addTree = (i, lat, type, scale) => {
      const s = this.samples[i];
      const x = s.p.x + s.nor.x * lat, z = s.p.z + s.nor.z * lat;
      const y = s.p.y + this.bank(i, lat);
      const ry = rng() * Math.PI * 2;
      if (type === 0) add('conifer', coniferGeo, leafMat, matr(x, y - 0.2, z, ry, scale, scale, scale));
      else add('broad', broadGeo, leafMat, matr(x, y - 0.2, z, ry, scale, scale, scale));
      treePositions.push({ x, z, r: 0.55 * scale, kind: 'solid' });
      if (Math.abs(lat) < 30) this.addCollider(x, z, 0.7 * scale, 'solid', { h: 8 * scale });
    };
    const addBush = (i, lat, scale) => {
      const s = this.samples[i];
      const x = s.p.x + s.nor.x * lat, z = s.p.z + s.nor.z * lat;
      const y = s.p.y + this.bank(i, lat);
      add('bush', bushGeo, leafMat, matr(x, y, z, rng() * 6.28, scale, scale * 0.9, scale));
      if (Math.abs(lat) < 26) this.addCollider(x, z, 0.9 * scale, 'soft');
    };
    const addRock = (i, lat, scale, solid = true) => {
      const s = this.samples[i];
      const x = s.p.x + s.nor.x * lat, z = s.p.z + s.nor.z * lat;
      const y = s.p.y + this.bank(i, lat);
      add('rock', rockGeo, trunkMat, matr(x, y - 0.25, z, rng() * 6.28, scale, scale * (0.7 + rng() * 0.6), scale));
      if (Math.abs(lat) < 30) this.addCollider(x, z, 0.8 * scale, solid ? 'solid' : 'soft');
    };
    const addGrass = (i, lat) => {
      const s = this.samples[i];
      const x = s.p.x + s.nor.x * lat, z = s.p.z + s.nor.z * lat;
      const y = s.p.y + this.bank(i, lat);
      const sc = 0.6 + rng() * 0.9;
      add('grass', grassGeo, grassTexMat, matr(x, y + 0.02, z, rng() * 6.28, sc, sc, sc));
    };
    const addReed = (i, lat) => {
      const s = this.samples[i];
      const x = s.p.x + s.nor.x * lat, z = s.p.z + s.nor.z * lat;
      const y = s.p.y + this.bank(i, lat);
      if (y > this.waterY + 1.2) return;
      const sc = 0.7 + rng() * 0.8;
      add('reed', reedGeo, reedMat, matr(x, Math.max(y, this.waterY - 0.3), z, rng() * 6.28, sc, sc, sc));
    };
    const flowerColors = [0xe8d27a, 0xe6e0d0, 0xd98aa4, 0xb8c4e0, 0xd9a04e];
    const flowerMats = [];
    const addFlower = (i, lat) => {
      const s = this.samples[i];
      const x = s.p.x + s.nor.x * lat, z = s.p.z + s.nor.z * lat;
      const y = s.p.y + this.bank(i, lat);
      const sc = 0.7 + rng() * 0.8;
      add('flower', flowerGeo, flowerMat, matr(x, y + 0.15, z, 0, sc, sc, sc));
      flowerMats.push(flowerColors[Math.floor(rng() * flowerColors.length)]);
    };

    const step = this.low ? 4 : 2;
    for (let i = 6; i < this.N - 6; i += step) {
      const s = this.samples[i];
      const sec = this.sectionIndex(s.u);
      for (const side of [-1, 1]) {
        if (sec === 0) {
          if (rng() < 0.85) addTree(i, side * (9 + rng() * 58), rng() < 0.62 ? 0 : 1, 0.8 + rng() * 0.7);
          if (rng() < 0.5) addBush(i, side * (8 + rng() * 22), 0.7 + rng() * 0.8);
          if (rng() < 0.6) addGrass(i, side * (7 + rng() * 16));
          if (rng() < 0.12) addRock(i, side * (10 + rng() * 30), 0.6 + rng() * 1.2);
        } else if (sec === 1) {
          if (rng() < 0.24) addTree(i, side * (14 + rng() * 60), rng() < 0.4 ? 0 : 1, 0.8 + rng() * 0.6);
          if (rng() < 0.64) addGrass(i, side * (7 + rng() * 24));
          if (rng() < 0.1) addFlower(i, side * (7.5 + rng() * 8));
          if (rng() < 0.3) addBush(i, side * (16 + rng() * 12), 0.6 + rng() * 0.5);
        } else if (sec === 2) {
          if (rng() < 0.2) addTree(i, side * (12 + rng() * 26), 1, 0.8 + rng() * 0.5);
          if (rng() < 0.4) addGrass(i, side * (7 + rng() * 6));
          if (rng() < 0.2) addFlower(i, side * (7.5 + rng() * 4));
        } else if (sec === 3) {
          if (rng() < 0.55) addRock(i, side * (9 + rng() * 45), 1.0 + rng() * 2.6);
          if (rng() < 0.3) addTree(i, side * (12 + rng() * 30), 0, 0.7 + rng() * 0.6);
          if (rng() < 0.3) addGrass(i, side * (7 + rng() * 10));
        } else {
          if (rng() < 0.4) addTree(i, side * (10 + rng() * 40), rng() < 0.4 ? 0 : 1, 0.7 + rng() * 0.6);
          if (rng() < 0.42) addGrass(i, side * (7 + rng() * 18));
          if (rng() < 0.3) addReed(i, side * (18 + rng() * 40));
          if (rng() < 0.16) addFlower(i, side * (7 + rng() * 6));
        }
      }
    }

    for (const [key, b] of Object.entries(inst)) {
      const mesh = new THREE.InstancedMesh(b.geo, b.mat, b.mats.length);
      b.mats.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = true;
      if (key === 'grass' || key === 'reed' || key === 'flower' || key === 'bush' || key === 'conifer' || key === 'broad') mesh.castShadow = false;
      this.scene.add(mesh);
      if (key === 'flower') {
        const c = new THREE.Color();
        flowerMats.forEach((h, i) => { c.set(h); mesh.setColorAt(i, c); });
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  buildStructures() {
    const rng = this.rng;
    const place = (u, lat) => {
      const i = clamp(Math.round(u * this.N), 0, this.N);
      const s = this.samples[i];
      const x = s.p.x + s.nor.x * lat, z = s.p.z + s.nor.z * lat;
      const y = s.p.y + this.bank(i, lat);
      return { x, y, z, ry: Math.atan2(s.tan.x, s.tan.z), i, s };
    };

    const houseAt = (u, lat, style) => {
      const p = place(u, lat);
      const g = new THREE.Group();
      const w = style === 2 ? 11 : 8 + rng() * 3.5;
      const d = 7 + rng() * 2.5;
      const h = 4.6 + rng() * 1.8;
      const wallMat = style === 2 ? SM.plaster2 : SM.plaster;
      const timberMat = SM.timber;
      const roofMat = style === 1 ? SM.roof2 : SM.roof;
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      base.position.y = h / 2;
      g.add(base);
      const roofH = 2.4 + rng();
      for (const side of [-1, 1]) {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.18, d * 0.62), roofMat);
        slab.position.set(0, h + roofH * 0.42, side * d * 0.26);
        slab.rotation.x = side * Math.atan2(roofH, d * 0.55);
        g.add(slab);
      }
      const gable = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.01, 3), wallMat);
      gable.geometry = new THREE.BufferGeometry();
      const gh = roofH, hw = w / 2, hd = d / 2;
      gable.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-hw, h, hd, hw, h, hd, 0, h + gh, hd, -hw, h, -hd, 0, h + gh, -hd, hw, h, -hd], 3));
      gable.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(12), 2));
      gable.geometry.setIndex([0, 1, 2, 3, 4, 5]);
      gable.geometry.computeVertexNormals();
      g.add(gable);
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.6, 0.7), SM.stone2);
      chimney.position.set(w * 0.24, h + roofH * 0.75, -d * 0.16);
      g.add(chimney);
      const frame = (x, y, z, sw, sh, sd) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, sd), timberMat);
        m.position.set(x, y, z); g.add(m);
      };
      for (const zsign of [-1, 1]) {
        frame(0, h * 0.5, zsign * (d / 2 + 0.02), w, 0.16, 0.05);
        frame(0, h * 0.84, zsign * (d / 2 + 0.02), w, 0.14, 0.05);
        for (let k = -1; k <= 1; k++) frame(k * w * 0.32, h * 0.5, zsign * (d / 2 + 0.02), 0.16, h, 0.05);
        for (let k = -1; k <= 1; k += 2) {
          const diag = new THREE.Mesh(new THREE.BoxGeometry(0.13, h * 0.62, 0.06), timberMat);
          diag.position.set(k * w * 0.16, h * 0.5, zsign * (d / 2 + 0.03));
          diag.rotation.z = k * 0.62; g.add(diag);
        }
      }
      for (const xsign of [-1, 1]) {
        frame(xsign * (w / 2 + 0.02), h * 0.5, 0, 0.05, 0.16, d);
        frame(xsign * (w / 2 + 0.02), h * 0.84, 0, 0.05, 0.14, d);
        for (let k = -1; k <= 1; k++) frame(xsign * (w / 2 + 0.02), h * 0.5, k * d * 0.3, 0.05, h, 0.16);
      }
      const winMat = SM.win;
      const frameMat = SM.frame;
      for (let k = -1; k <= 1; k++) {
        for (const zsign of [-1, 1]) {
          if (k === 0 && zsign === 1) continue;
          const fx = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.35, 0.08), frameMat);
          fx.position.set(k * w * 0.28, h * 0.58, zsign * (d / 2 + 0.05)); g.add(fx);
          const wg = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.12, 0.09), winMat);
          wg.position.set(k * w * 0.28, h * 0.58, zsign * (d / 2 + 0.08)); g.add(wg);
          for (const sh of [-1, 1]) {
            const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.2, 0.06), style === 1 ? SM.shutter : SM.shutter2);
            shutter.position.set(k * w * 0.28 + sh * 0.74, h * 0.58, zsign * (d / 2 + 0.06)); g.add(shutter);
          }
        }
      }
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.1, 0.12), SM.door);
      door.position.set(0, 1.05, d / 2 + 0.07); g.add(door);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), SM.gold);
      knob.position.set(0.35, 1.05, d / 2 + 0.15); g.add(knob);
      g.position.set(p.x, p.y - 0.05, p.z);
      g.rotation.y = p.ry + (lat > 0 ? -Math.PI / 2 : Math.PI / 2);
      this.bake(g);
      for (const off of [-w * 0.25, w * 0.25]) {
        this.addCollider(p.x + Math.cos(p.ry) * off, p.z - Math.sin(p.ry) * off, Math.max(w, d) * 0.38, 'solid');
      }
    };

    houseAt(0.425, 14, 0);
    houseAt(0.443, -15, 1);
    houseAt(0.462, 16, 0);
    houseAt(0.481, -14, 2);
    houseAt(0.515, 15, 1);
    houseAt(0.533, -16, 0);
    houseAt(0.548, 14, 0);
    houseAt(0.565, -15, 1);
    houseAt(0.21, -22, 1);
    houseAt(0.235, 24, 0);

    const church = (() => {
      const p = place(0.492, -24);
      const g = new THREE.Group();
      const stone = SM.plaster2;
      const slate = SM.slate;
      const nave = new THREE.Mesh(new THREE.BoxGeometry(8, 7, 15), stone); nave.position.y = 3.5; g.add(nave);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(6.4, 3.2, 4), slate);
      roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, 2.2); roof.position.y = 8.4; g.add(roof);
      const tower = new THREE.Mesh(new THREE.BoxGeometry(4.4, 13, 4.4), stone); tower.position.set(0, 6.5, 8.4); g.add(tower);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(3.4, 9, 8), slate);
      spire.position.set(0, 17.5, 8.4); g.add(spire);
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.4, 0.16), SM.gold);
      crossV.position.set(0, 22.7, 8.4); g.add(crossV);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.16, 0.16), crossV.material);
      crossH.position.set(0, 22.9, 8.4); g.add(crossH);
      const arch = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3, 0.2), SM.door);
      arch.position.set(0, 1.5, 15.05); g.add(arch);
      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 0.9), SM.win);
          win.position.set(side * 4.02, 4.2, -4 + k * 4.2); g.add(win);
        }
      }
      const clock = new THREE.Mesh(new THREE.CircleGeometry(0.8, 16), SM.frame);
      clock.position.set(0, 12, 10.62); g.add(clock);
      g.position.set(p.x, p.y - 0.1, p.z);
      g.rotation.y = p.ry + Math.PI / 2;
      this.bake(g);
      this.addCollider(p.x, p.z, 8, 'solid');
    })();

    const barn = (u, lat) => {
      const p = place(u, lat);
      const g = new THREE.Group();
      const wood = SM.door;
      const roofM = SM.roof;
      const b = new THREE.Mesh(new THREE.BoxGeometry(14, 6, 9), wood); b.position.y = 3; g.add(b);
      for (const side of [-1, 1]) {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.2, 5.9), roofM);
        slab.position.set(0, 7.2, side * 2.4); slab.rotation.x = side * 0.62; g.add(slab);
      }
      const door = new THREE.Mesh(new THREE.BoxGeometry(4, 4.2, 0.14), SM.timber);
      door.position.set(0, 2.1, 4.56); g.add(door);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(5, 0.25, 0.2), new THREE.MeshStandardMaterial({ color: 0xe0d6c0 }));
      beam.position.set(0, 4.5, 4.6); beam.rotation.z = 0.5; g.add(beam);
      g.position.set(p.x, p.y - 0.05, p.z);
      g.rotation.y = p.ry + (lat > 0 ? -Math.PI / 2 : Math.PI / 2);
      this.bake(g);
      this.addCollider(p.x, p.z, 7.5, 'solid');
    };
    barn(0.225, 26); barn(0.255, -30);

    const silo = (u, lat) => {
      const p = place(u, lat);
      const g = new THREE.Group();
      const m = SM.metal;
      const c = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 8, 14), m); c.position.y = 4; g.add(c);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1.8, 14, 8, 0, 6.3, 0, Math.PI / 2), SM.metal);
      dome.position.y = 8; g.add(dome);
      g.position.set(p.x, p.y - 0.05, p.z);
      this.bake(g);
      this.addCollider(p.x, p.z, 2.2, 'solid');
    };
    silo(0.245, 20); silo(0.262, -26);

    const fence = (i0, i1, lat, stepM = 3) => {
      const mat = SM.woodDark;
      const postGeo = new THREE.BoxGeometry(0.12, 1.15, 0.12);
      for (let i = i0; i < i1; i += Math.max(2, Math.round(stepM / (this.length / this.N)))) {
        const s = this.samples[i];
        const latv = lat + Math.sin(i * 0.05) * 0.6;
        const x = s.p.x + s.nor.x * latv, z = s.p.z + s.nor.z * latv;
        const y = s.p.y + this.bank(i, latv);
        const g = new THREE.Group();
        const post = new THREE.Mesh(postGeo, mat); post.position.y = 0.5; g.add(post);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 2.4), mat);
        rail.position.set(0, 0.72, 1.2); g.add(rail);
        const rail2 = rail.clone(); rail2.position.y = 0.36; g.add(rail2);
        g.position.set(x, y, z);
        g.rotation.y = Math.atan2(s.tan.x, s.tan.z);
        this.bake(g);
        this.addCollider(x, z, 1.7, 'solid');
      }
    };
    fence(Math.round(0.27 * this.N), Math.round(0.35 * this.N), 11);
    fence(Math.round(0.29 * this.N), Math.round(0.34 * this.N), -12);
    fence(Math.round(0.09 * this.N), Math.round(0.14 * this.N), 13);

    const stoneWall = (i0, i1, lat) => {
      const mat = SM.stone2;
      for (let i = i0; i < i1; i += 3) {
        const s = this.samples[i];
        const x = s.p.x + s.nor.x * lat, z = s.p.z + s.nor.z * lat;
        const y = s.p.y + this.bank(i, lat);
        const len = (this.length / this.N) * 3 + 0.4;
        const g = new THREE.Group();
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.95, len), mat);
        wall.position.y = 0.45; g.add(wall);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, len), SM.stone);
        cap.position.y = 0.99; g.add(cap);
        g.position.set(x, y, z);
        g.rotation.y = Math.atan2(s.tan.x, s.tan.z);
        this.bake(g);
        this.addCollider(x, z, 1.2, 'solid');
      }
    };
    stoneWall(Math.round(0.405 * this.N), Math.round(0.56 * this.N), 8.2);

    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x2f4d2a, roughness: 0.95 });
    const hedge = (i0, i1, lat) => {
      for (let i = i0; i < i1; i += 4) {
        const s = this.samples[i];
        const x = s.p.x + s.nor.x * lat, z = s.p.z + s.nor.z * lat;
        const y = s.p.y + this.bank(i, lat);
        const g = new THREE.Group();
        const m = hedgeMat;
        const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.7, 3.2), m);
        b.position.y = 0.75; g.add(b);
        const top = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 1), m);
        top.scale.set(0.8, 0.6, 1.7); top.position.y = 1.55; g.add(top);
        g.position.set(x, y, z);
        g.rotation.y = Math.atan2(s.tan.x, s.tan.z);
        this.bake(g);
        this.addCollider(x, z, 1.7, 'soft');
      }
    };
    hedge(Math.round(0.2 * this.N), Math.round(0.27 * this.N), 17);
    hedge(Math.round(0.36 * this.N), Math.round(0.395 * this.N), -16);

    const poles = [];
    const poleWood = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.9 });
    const insulatorMat = new THREE.MeshStandardMaterial({ color: 0x8fa08a, roughness: 0.4 });
    for (let i = Math.round(0.24 * this.N); i < Math.round(0.37 * this.N); i += 46) {
      const s = this.samples[i];
      const lat = -10.5;
      const x = s.p.x + s.nor.x * lat, z = s.p.z + s.nor.z * lat;
      const y = s.p.y + this.bank(i, lat);
      const g = new THREE.Group();
      const wood = poleWood;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 8.5, 7), wood);
      pole.position.y = 4.25; g.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 0.14), wood);
      arm.position.y = 7.9; g.add(arm);
      for (const sx of [-1, 1]) {
        const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.18, 6), insulatorMat);
        ins.position.set(sx * 1.0, 8.05, 0); g.add(ins);
      }
      g.position.set(x, y, z);
      g.rotation.y = Math.atan2(s.tan.x, s.tan.z);
      this.bake(g);
      this.addCollider(x, z, 0.45, 'solid');
      poles.push(new THREE.Vector3(x, y + 8.05, z));
    }
    if (poles.length > 1) {
      const wireMat = new THREE.LineBasicMaterial({ color: 0x2c2c2c, transparent: true, opacity: 0.7 });
      const wpts = [];
      for (let k = 0; k < poles.length - 1; k++) {
        for (const off of [-1, 1]) {
          const a = poles[k].clone(), b = poles[k + 1].clone();
          a.x += off * 0.9; b.x += off * 0.9;
          let prev = null;
          for (let q = 0; q <= 8; q++) {
            const t = q / 8;
            const p = a.clone().lerp(b, t);
            p.y -= Math.sin(t * Math.PI) * 1.3;
            if (prev) { wpts.push(prev, p); }
            prev = p;
          }
        }
      }
      const wg = new THREE.BufferGeometry().setFromPoints(wpts);
      this.scene.add(new THREE.LineSegments(wg, wireMat));
    }

    const postMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d2, roughness: 0.7 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xb2261e, roughness: 0.6 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.6 });
    for (let i = 12; i < this.N - 12; i += 18) {
      const side = i % 36 < 18 ? 1 : -1;
      const s = this.samples[i];
      const lat = side * 6.9;
      const x = s.p.x + s.nor.x * lat, z = s.p.z + s.nor.z * lat;
      const y = s.p.y + this.bank(i, lat);
      const g = new THREE.Group();
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.1), postMat);
      post.position.y = 0.45; g.add(post);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.11), side > 0 ? redMat : whiteMat);
      band.position.y = 0.66; g.add(band);
      g.position.set(x, y, z);
      this.bake(g);
    }

    const hay = (u, lat) => {
      const p = place(u, lat);
      const g = new THREE.Group();
      const m = new THREE.MeshStandardMaterial({ color: 0xc9a95c, roughness: 0.95 });
      const bale = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.25, 12), m);
      bale.rotation.z = Math.PI / 2; bale.position.y = 0.85; g.add(bale);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.04, 5, 14), new THREE.MeshStandardMaterial({ color: 0x8d7440 }));
      band.rotation.y = Math.PI / 2; band.position.y = 0.85; g.add(band);
      g.position.set(p.x, p.y, p.z);
      g.rotation.y = rng() * 6;
      mergeByMaterial(g);
      this.scene.add(g);
      this.addProp(g, p.x, p.z, 1.0, 'hay');
    };
    hay(0.22, 12); hay(0.235, -13); hay(0.31, 14); hay(0.325, -11); hay(0.34, 12.5); hay(0.205, 20);

    const guard = (i0, i1) => {
      const railMat = SM.metal;
      for (let i = i0; i < i1; i += 2) {
        const s = this.samples[i];
        const x = s.p.x + s.nor.x * 7.4, z = s.p.z + s.nor.z * 7.4;
        const y = s.p.y + this.bank(i, 7.4);
        const g = new THREE.Group();
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.12), railMat); post.position.y = 0.45; g.add(post);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 4.6), railMat); rail.position.y = 0.75; g.add(rail);
        g.position.set(x, y, z);
        g.rotation.y = Math.atan2(s.tan.x, s.tan.z);
        this.bake(g);
        this.addCollider(x, z, 1.5, 'solid');
      }
    };
    guard(Math.round(0.61 * this.N), Math.round(0.7 * this.N));
    guard(Math.round(0.72 * this.N), Math.round(0.76 * this.N));
  }

  buildLake() {
    const geo = new THREE.CircleGeometry(300, 48);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: { uTime: this.wind },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec3 vW; uniform float uTime;
        void main(){
          vec3 v = normalize(cameraPosition - vW);
          float fres = pow(1.0 - clamp(v.y,0.0,1.0), 3.0);
          float rip = sin(vW.x*0.42 + uTime*1.4) * cos(vW.z*0.33 - uTime*1.05);
          float rip2 = sin(vW.x*1.3 - uTime*2.2 + vW.z*0.7);
          vec3 deep = vec3(0.06,0.16,0.17);
          vec3 skyc = vec3(0.52,0.68,0.74);
          vec3 col = mix(deep, skyc, fres*0.9 + rip*0.05 + rip2*0.03);
          col += vec3(0.9,0.85,0.7) * max(rip2,0.0) * 0.06;
          gl_FragColor = vec4(col, 0.94);
        }`
    });
    const water = new THREE.Mesh(geo, mat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(this.lakeCenter.x, this.waterY, this.lakeCenter.z);
    this.scene.add(water);
    this.water = water;

    const jettyBase = this.sampleAt(0.905);
    const shoreLat = 34;
    const jx = jettyBase.p.x + jettyBase.nor.x * shoreLat, jz = jettyBase.p.z + jettyBase.nor.z * shoreLat;
    const g = new THREE.Group();
    const wood = SM.dock;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 22), wood);
    deck.position.set(0, 0.5, -11); g.add(deck);
    for (let k = 0; k < 7; k++) {
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.4, 6), wood);
        post.position.set(sx * 1.05, -0.5, -k * 3.4); g.add(post);
      }
    }
    g.position.set(jx, this.waterY + 0.2, jz);
    g.rotation.y = Math.atan2(jettyBase.nor.x, jettyBase.nor.z) + Math.PI;
    this.bake(g);

    for (let k = 0; k < 2; k++) {
      const bp = this.sampleAt(0.9 + k * 0.02);
      const lat = 52 + k * 12;
      const boat = new THREE.Group();
      const hullMat = k ? SM.hull2 : SM.hull;
      const hull = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 8, 0, 6.3, 0, Math.PI / 2), hullMat);
      hull.scale.set(1, 0.55, 2.6); hull.rotation.x = Math.PI; hull.position.y = 0.2; boat.add(hull);
      const deckB = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 5.4), SM.wood);
      deckB.position.y = 0.42; boat.add(deckB);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 5, 6), SM.woodDark);
      mast.position.set(0, 3, 0.6); boat.add(mast);
      const sail = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.6), SM.sail);
      sail.position.set(0, 3.1, 0.2); sail.rotation.y = Math.PI / 2; boat.add(sail);
      boat.position.set(bp.p.x + bp.nor.x * lat, this.waterY + 0.1, bp.p.z + bp.nor.z * lat);
      boat.rotation.y = k * 1.2 + 0.4;
      this.bake(boat);
    }

    const bel = this.sampleAt(0.968);
    const bl = 13;
    const bx = bel.p.x + bel.nor.x * bl, bz = bel.p.z + bel.nor.z * bl;
    const by = bel.p.y + this.bank(Math.round(0.968 * this.N), bl);
    const bg = new THREE.Group();
    const stone = SM.stone;
    const terrace = new THREE.Mesh(new THREE.CylinderGeometry(7, 7.6, 1.0, 20, 1, false, -Math.PI * 0.5, Math.PI), stone);
    terrace.position.y = 0.0; bg.add(terrace);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(7, 0.2, 6, 22, Math.PI), stone);
    rim.rotation.x = -Math.PI / 2; rim.rotation.z = Math.PI; rim.position.y = 0.55; bg.add(rim);
    for (let k = 0; k < 9; k++) {
      const a = Math.PI + (k / 8) * Math.PI;
      const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.0, 7), stone);
      bal.position.set(Math.cos(a) * 6.8, 1.1, Math.sin(a) * 6.8); bg.add(bal);
    }
    const marker = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.2, 0.4), stone);
    marker.position.set(0, 0.8, -5.6); bg.add(marker);
    const plaqueTex = canvasTexture(256, 96, (ctx, w, h) => {
      ctx.fillStyle = '#22301f'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d8b25e'; ctx.lineWidth = 3; ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#e8dcc0'; ctx.font = '28px Georgia'; ctx.textAlign = 'center';
      ctx.fillText('BELVÉDÈRE', w / 2, 44);
      ctx.font = '13px monospace'; ctx.fillStyle = '#c8b06a';
      ctx.fillText('LAC DE SAINT-AUBIN', w / 2, 68);
    });
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.75), new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.6 }));
    plaque.position.set(0, 0.85, -5.39); bg.add(plaque);
    bg.position.set(bx, by + 0.2, bz);
    bg.rotation.y = Math.atan2(bel.nor.x, bel.nor.z) + Math.PI;
    this.belvedere = bg;
    this.bake(bg);
  }

  buildDistant() {
    const rng = this.rng;
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x5f7a5c, roughness: 1, flatShading: true });
    const hillMat2 = new THREE.MeshStandardMaterial({ color: 0x71886a, roughness: 1, flatShading: true });
    for (let k = 0; k < 16; k++) {
      const u = k / 16;
      const s = this.sampleAt(u);
      for (const side of [-1, 1]) {
        const geo = new THREE.SphereGeometry(1, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2);
        const m = new THREE.Mesh(geo, rng() < 0.5 ? hillMat : hillMat2);
        const sx = 180 + rng() * 240, sy = 42 + rng() * 80, sz = 120 + rng() * 160;
        m.scale.set(sx, sy, sz);
        m.position.set(s.p.x + s.nor.x * side * (210 + rng() * 80), s.p.y - 18, s.p.z + s.nor.z * side * (210 + rng() * 80));
        m.rotation.y = rng() * 6;
        this.bake(m);
      }
    }
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xf6f3e8, transparent: true, opacity: 0.86, fog: false, depthWrite: false });
    for (let k = 0; k < 7; k++) {
      const g = new THREE.Group();
      for (let j = 0; j < 4; j++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), cloudMat);
        puff.scale.set(26 + rng() * 30, 7 + rng() * 5, 16 + rng() * 14);
        puff.position.set((j - 1.5) * 22 + rng() * 10, rng() * 4, rng() * 16);
        g.add(puff);
      }
      const s = this.sampleAt(rng());
      g.position.set(s.p.x + (rng() - 0.5) * 500, 130 + rng() * 90, s.p.z + (rng() - 0.5) * 500);
      mergeByMaterial(g);
      this.scene.add(g);
      this.clouds.push({ g, speed: 0.6 + rng() * 0.8 });
    }
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x222a26, side: THREE.DoubleSide });
    for (let k = 0; k < 6; k++) {
      const b = new THREE.Group();
      const wingGeo = new THREE.PlaneGeometry(1.1, 0.24);
      const l = new THREE.Mesh(wingGeo, birdMat); l.position.x = -0.5; b.add(l);
      const r = new THREE.Mesh(wingGeo, birdMat); r.position.x = 0.5; b.add(r);
      const s = this.sampleAt(0.82 + rng() * 0.15);
      b.position.set(s.p.x + (rng() - 0.5) * 120, s.p.y + 36 + rng() * 40, s.p.z + (rng() - 0.5) * 120);
      b.scale.setScalar(1.2 + rng());
      this.scene.add(b);
      this.birds.push({ b, l, r, phase: rng() * 6, cx: b.position.x, cz: b.position.z, rad: 30 + rng() * 50, y: b.position.y, sp: 0.1 + rng() * 0.1 });
    }
  }

  buildBarrier() {
    const s = this.sampleAt(0.995);
    const g = new THREE.Group();
    const postMat = new THREE.MeshStandardMaterial({ color: 0xc9c3b2, roughness: 0.75 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xb23a2b, roughness: 0.7 });
    for (let k = -1; k <= 1; k += 2) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.2, 0.16), postMat);
      post.position.set(k * 4.2, 0.6, 0); g.add(post);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.16, 0.16), redMat);
    bar.position.y = 1.0; g.add(bar);
    for (let k = 0; k < 8; k++) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.34, 0.1), k % 2 ? postMat : redMat);
      seg.position.set(-3.8 + k * 1.09, 0.62, 0); g.add(seg);
    }
    g.position.set(s.p.x, s.p.y, s.p.z);
    g.rotation.y = Math.atan2(s.tan.x, s.tan.z);
    this.scene.add(g);
    this.addCollider(s.p.x, s.p.z, 4.5, 'solid');
  }

  update(dt, t) {
    this.wind.value = t;
    for (const c of this.clouds) {
      c.g.position.x += c.speed * dt * 0.35;
      if (c.g.position.x > 1800) c.g.position.x = -1800;
    }
    for (const b of this.birds) {
      const a = t * b.sp + b.phase;
      b.b.position.x = b.cx + Math.cos(a) * b.rad;
      b.b.position.z = b.cz + Math.sin(a) * b.rad;
      b.b.position.y = b.y + Math.sin(t * 0.7 + b.phase) * 3;
      b.b.rotation.y = -a + Math.PI / 2;
      const flap = Math.sin(t * 9 + b.phase) * 0.5;
      b.l.rotation.z = flap; b.r.rotation.z = -flap;
    }
    for (const p of this.props) {
      if (!p.knocked) continue;
      p.vel.y -= 12 * dt;
      p.mesh.position.x += p.vel.x * dt;
      p.mesh.position.y += p.vel.y * dt;
      p.mesh.position.z += p.vel.z * dt;
      p.mesh.rotation.x += p.ang.x * dt;
      p.mesh.rotation.y += p.ang.y * dt;
      p.mesh.rotation.z += p.ang.z * dt;
      const gh = this.heightAt(p.mesh.position.x, p.mesh.position.z);
      if (p.mesh.position.y < gh) {
        p.mesh.position.y = gh;
        p.vel.multiplyScalar(0.4); p.vel.y = Math.abs(p.vel.y) * 0.25;
        p.ang.multiplyScalar(0.5);
        if (p.vel.length() < 0.4) { p.knocked = false; p.vel.set(0, 0, 0); p.ang.set(0, 0, 0); }
      }
    }
  }
}
