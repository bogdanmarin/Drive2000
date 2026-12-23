import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RNG, clamp, lerp, smoothstep, noise2, fbm, hash2, TAU } from './util.js';
import { sectionAt, ROAD_HALF, SHOULDER, FINISH_S, START_S } from './track.js';
import {
  makeRoadTexture, makeFinishStripeTexture, makeCloudTexture, makeSoftParticleTexture,
  makeBannerTexture, makeSignTexture, makeWoodTexture, makeStoneTexture, makeHedgeTexture,
} from './textures.js';

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
export function M4(px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_v.set(px, py, pz), _q, _s.set(sx, sy, sz));
}
function sanitize(g) {
  const out = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') out.deleteAttribute(k);
  if (!out.attributes.normal) out.computeVertexNormals();
  if (!out.attributes.uv) out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  return out;
}

class StaticBin {
  constructor() { this.map = new Map(); this.origin = new THREE.Matrix4(); }
  add(geom, mat, matrix) {
    const g = sanitize(geom);
    const mm = new THREE.Matrix4().multiplyMatrices(this.origin, matrix || new THREE.Matrix4());
    g.applyMatrix4(mm);
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
  }
  box(mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) { this.add(new THREE.BoxGeometry(w, h, d), mat, M4(x, y, z, rx, ry, rz)); }
  beam(mat, a, b, w, h) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz) || 0.001;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
    const m = new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(1, 1, 1));
    this.add(new THREE.BoxGeometry(len, h, w), mat, m);
  }
  build(scene, matMap, cast, receive) {
    for (const [key, list] of this.map) {
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, matMap[key]);
      mesh.castShadow = cast; mesh.receiveShadow = receive;
      scene.add(mesh);
    }
  }
}

function withWind(mat, uTime, strength) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.uniforms.uWind = { value: strength };
    shader.vertexShader = 'uniform float uTime;\nuniform float uWind;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float wph = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
      #else
        float wph = 0.0;
      #endif
      float wh = max(transformed.y, 0.0);
      float wsw = sin(uTime * 1.9 + wph) * 0.6 + sin(uTime * 3.3 + wph * 2.3) * 0.4;
      transformed.x += wsw * uWind * wh;
      transformed.z += cos(uTime * 1.5 + wph * 1.3) * uWind * 0.55 * wh;`
    );
  };
  mat.customProgramCacheKey = () => 'r2k-wind-' + strength;
  return mat;
}

class InstSet {
  constructor(geom, mat, opts = {}) { this.geom = geom; this.mat = mat; this.opts = opts; this.items = []; this.cols = []; this.mesh = null; }
  add(matrix, color) { this.items.push(matrix); this.cols.push(color || null); return this.items.length - 1; }
  build(scene) {
    if (!this.items.length) return;
    const m = new THREE.InstancedMesh(this.geom, this.mat, this.items.length);
    const col = new THREE.Color();
    for (let i = 0; i < this.items.length; i++) {
      m.setMatrixAt(i, this.items[i]);
      if (this.cols[i] !== null && this.cols[i] !== undefined) { col.set(this.cols[i]); m.setColorAt(i, col); }
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.castShadow = !!this.opts.cast; m.receiveShadow = !!this.opts.receive;
    m.frustumCulled = false;
    scene.add(m); this.mesh = m;
  }
  hide(i) {
    if (!this.mesh) return;
    this.mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export function makeEnvMap(renderer) {
  try {
    const pm = new THREE.PMREMGenerator(renderer);
    const sc = new THREE.Scene();
    const geo = new THREE.SphereGeometry(40, 24, 12);
    const pos = geo.attributes.position, colors = [];
    const top = new THREE.Color(0x2f6fd8), hor = new THREE.Color(0xdfeaf5), gnd = new THREE.Color(0x4d6b3a);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 40;
      if (y > 0) c.copy(hor).lerp(top, Math.pow(y, 0.6)); else c.copy(hor).lerp(gnd, Math.pow(-y, 0.45));
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    sc.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const sun = new THREE.Mesh(new THREE.SphereGeometry(4, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.6, 4.8) }));
    sun.position.set(14, 26, 10); sc.add(sun);
    const rt = pm.fromScene(sc, 0.04);
    pm.dispose(); geo.dispose();
    return rt.texture;
  } catch (e) { return null; }
}

export function createWorld(scene, track, opts = {}) {
  const lowfx = !!opts.lowfx;
  const MAXT = 92;
  const rng = new RNG(2000);
  const uTime = { value: 0 };
  const lakeLevel = track.heightY(FINISH_S) - 2.7;
  const len = track.length;
  const colliders = [];
  const grid = new Map();
  const CELL = 16;
  const keyOf = (cx, cz) => (cx * 73856093) ^ (cz * 19349663);
  function addCircle(x, z, r, kind, extra) {
    const col = { t: 'c', x, z, r, kind, alive: true, ...extra };
    col.cx = Math.floor(x / CELL); col.cz = Math.floor(z / CELL);
    colliders.push(col);
    const k = keyOf(col.cx, col.cz);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(col);
    return col;
  }
  function addSegment(x1, z1, x2, z2, r, kind, extra) {
    const col = { t: 's', x1, z1, x2, z2, r, kind, alive: true, ...extra };
    col.cx = Math.floor((x1 + x2) / 2 / CELL); col.cz = Math.floor((z1 + z2) / 2 / CELL);
    colliders.push(col);
    const k = keyOf(col.cx, col.cz);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(col);
    return col;
  }
  function query(x, z, rad = 3.5) {
    const out = [];
    const c0x = Math.floor((x - rad) / CELL), c1x = Math.floor((x + rad) / CELL);
    const c0z = Math.floor((z - rad) / CELL), c1z = Math.floor((z + rad) / CELL);
    for (let cx = c0x; cx <= c1x; cx++) for (let cz = c0z; cz <= c1z; cz++) {
      const arr = grid.get(keyOf(cx, cz));
      if (arr) for (const c of arr) if (c.alive) out.push(c);
    }
    return out;
  }
  function breakCollider(c) {
    c.alive = false;
    if (c.inst && c.idx !== undefined) c.inst.hide(c.idx);
  }

  // ---------------- terrain
  function roadsideY(s, d, t) {
    const ry = track.heightY(s);
    const sec = sectionAt(s).id;
    const n1 = fbm(s * 0.012 + 3.1, t * 0.02 + 7.7, 3);
    const n2 = fbm(s * 0.05 + 11, t * 0.07 + 2, 2);
    let h;
    if (sec === 'forest') h = -0.10 + smoothstep(6.2, 15, d) * 0.75 + (d - 6) * 0.04 + n1 * 2.8 * smoothstep(9, 30, d) + n2 * 0.55 * smoothstep(7, 14, d);
    else if (sec === 'farm') h = -0.10 + smoothstep(6.2, 15, d) * 0.35 + (d - 6) * 0.012 + n1 * 1.5 * smoothstep(10, 32, d) + n2 * 0.25 * smoothstep(7, 14, d);
    else if (sec === 'village') h = -0.10 + smoothstep(6.2, 13, d) * 0.22 + (d - 6) * 0.025 * smoothstep(22, 60, d) + n2 * 0.22 * smoothstep(7, 14, d);
    else if (sec === 'gorge') {
      const wall = 0.6 + 0.4 * Math.sin(s * 0.011 + (t > 0 ? 1.7 : 0.3));
      h = -0.10 + smoothstep(6.8, 24, d) * (11 + 9 * wall + n1 * 4.5) + Math.max(0, d - 24) * 0.42 + n2 * 1.1 * smoothstep(7, 12, d);
    } else {
      if (t < 0) {
        const k = smoothstep(6.6, 30, d);
        const target = lakeLevel - 1.8 - ry + n2 * 0.45;
        h = lerp(-0.08, target, k) + n2 * 0.35 * (1 - k);
      } else {
        h = -0.10 + smoothstep(6.2, 15, d) * (1.1 + 2.4 * smoothstep(12, 40, d)) + (d - 6) * 0.05 + n1 * 1.7 * smoothstep(10, 30, d) + n2 * 0.4 * smoothstep(7, 14, d);
      }
    }
    return ry + h;
  }
  function terrainY(s, t) {
    const d = Math.abs(t);
    const ry = track.heightY(s);
    if (d <= 5.0) return ry - 0.30;
    if (d < 6.2) return lerp(ry - 0.30, roadsideY(s, 6.2, t), smoothstep(5.0, 6.2, d));
    return roadsideY(s, d, t);
  }
  function isWater(s, t) { return t < 0 && s > 1900 && terrainY(s, t) < lakeLevel + 0.05; }

  // ---------------- materials
  const mats = {
    road: new THREE.MeshLambertMaterial({ map: makeRoadTexture() }),
    terrain: new THREE.MeshLambertMaterial({ vertexColors: true }),
    plaster: new THREE.MeshLambertMaterial({ color: 0xe6dcc4 }),
    plaster2: new THREE.MeshLambertMaterial({ color: 0xd9c9a8 }),
    stone: new THREE.MeshLambertMaterial({ map: makeStoneTexture(), color: 0xd8d2c2 }),
    timber: new THREE.MeshLambertMaterial({ color: 0x4a3220 }),
    wood: new THREE.MeshLambertMaterial({ map: makeWoodTexture(), color: 0xd8bf9c }),
    woodDark: new THREE.MeshLambertMaterial({ color: 0x3e2c1c }),
    roofRed: new THREE.MeshLambertMaterial({ color: 0x9c4a30 }),
    roofSlate: new THREE.MeshLambertMaterial({ color: 0x4d535c }),
    roofDark: new THREE.MeshLambertMaterial({ color: 0x3a3f47 }),
    window: new THREE.MeshStandardMaterial({ color: 0x142430, metalness: 0.7, roughness: 0.15, envMap: opts.env || null }),
    frame: new THREE.MeshLambertMaterial({ color: 0xf0eadc }),
    shutter: new THREE.MeshLambertMaterial({ color: 0x3f6a8a }),
    shutterR: new THREE.MeshLambertMaterial({ color: 0x8a3b32 }),
    door: new THREE.MeshLambertMaterial({ color: 0x5a3a22 }),
    iron: new THREE.MeshLambertMaterial({ color: 0x23262b }),
    black: new THREE.MeshLambertMaterial({ color: 0x0c0d10 }),
    hay: new THREE.MeshLambertMaterial({ color: 0xc9a850 }),
    white: new THREE.MeshLambertMaterial({ color: 0xeeeae0 }),
    red: new THREE.MeshLambertMaterial({ color: 0xb02a26 }),
    flag: new THREE.MeshLambertMaterial({ color: 0xf0e8d4, side: THREE.DoubleSide }),
    flagB: new THREE.MeshLambertMaterial({ color: 0x244a8a, side: THREE.DoubleSide }),
    flagR: new THREE.MeshLambertMaterial({ color: 0xa8242a, side: THREE.DoubleSide }),
    hedgem: new THREE.MeshLambertMaterial({ map: makeHedgeTexture(), color: 0x9fbf8f }),
  };
  const SB = new StaticBin();

  // ---------------- terrain mesh
  const COLS = [-MAXT, -76, -62, -50, -40, -32, -25, -19, -14, -10.5, -8, -6.2, -5.0, 0, 5.0, 6.2, 8, 10.5, 14, 19, 25, 32, 40, 50, 62, 76, MAXT];
  const ROWSTEP = 8;
  const rows = Math.ceil(len / ROWSTEP) + 1;
  {
    const nc = COLS.length;
    const pos = new Float32Array(rows * nc * 3), col = new Float32Array(rows * nc * 3);
    const idx = [];
    const cG = new THREE.Color(), cT = new THREE.Color();
    const fieldPal = [0xc7b25e, 0x6f9a45, 0x97764f, 0xcdbb4a, 0x547f3a, 0x86a850, 0xb7a052];
    for (let r = 0; r < rows; r++) {
      const s = Math.min(len, r * ROWSTEP);
      const f = track.frame(s);
      for (let c = 0; c < nc; c++) {
        const t = COLS[c];
        let y = terrainY(s, t);
        const wx = f.x + f.nx * t, wz = f.z + f.nz * t;
        const o = (r * nc + c) * 3;
        pos[o] = wx; pos[o + 1] = y; pos[o + 2] = wz;
        const d = Math.abs(t);
        const sec = sectionAt(s).id;
        const nz = fbm(s * 0.06, t * 0.08, 2);
        cG.setHex(0x5f8c3c).lerp(cT.setHex(0x86a44e), clamp(0.5 + nz * 0.8, 0, 1));
        if (sec === 'forest') cG.lerp(cT.setHex(0x3f6a30), 0.45);
        if (sec === 'farm' && d > 11) {
          const cell = hash2(Math.floor(s / 62) * 1.37 + 4, Math.floor((t + 200) / 34) * 2.11 + 1);
          cG.setHex(fieldPal[Math.floor(cell * fieldPal.length) % fieldPal.length]);
          cG.lerp(cT.setHex(0x1a2410), 0.06 + 0.1 * Math.abs(noise2(s * 0.2, t * 0.2)));
        }
        if (sec === 'gorge' && d > 7.5) cG.lerp(cT.setHex(0x8b8272), smoothstep(7.5, 13, d) * (0.72 + nz * 0.25));
        if (sec === 'lake' && t < 0) {
          if (y < lakeLevel - 0.2) cG.lerp(cT.setHex(0x35565a), smoothstep(lakeLevel - 0.2, lakeLevel - 1.2, y));
          else if (y < lakeLevel + 1.0) cG.lerp(cT.setHex(0xc4b182), smoothstep(lakeLevel + 1.0, lakeLevel + 0.1, y) * 0.9);
        }
        if (d < 7.2) cG.setHex(0x6d9146).lerp(cT.setHex(0x597d3a), 0.5 + nz * 0.4);
        col[o] = cG.r; col[o + 1] = cG.g; col[o + 2] = cG.b;
      }
    }
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < nc - 1; c++) {
      const a = r * nc + c, b = a + nc;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mats.terrain);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // ---------------- road ribbon
  {
    const RSTEP = 2;
    const n = Math.ceil(len / RSTEP);
    const tc = [-SHOULDER, -ROAD_HALF, 0, ROAD_HALF, SHOULDER];
    const dy = [0.0, 0.035, 0.10, 0.035, 0.0];
    const pos = new Float32Array((n + 1) * tc.length * 3), uv = new Float32Array((n + 1) * tc.length * 2);
    const idx = [];
    for (let i = 0; i <= n; i++) {
      const s = Math.min(len, i * RSTEP);
      const f = track.frame(s);
      for (let j = 0; j < tc.length; j++) {
        const t = tc[j], o = i * tc.length + j;
        pos[o * 3] = f.x + f.nx * t; pos[o * 3 + 1] = f.y + dy[j]; pos[o * 3 + 2] = f.z + f.nz * t;
        uv[o * 2] = (t + SHOULDER) / (SHOULDER * 2); uv[o * 2 + 1] = s / 16;
      }
    }
    const W = tc.length;
    for (let i = 0; i < n; i++) for (let j = 0; j < W - 1; j++) {
      const a = i * W + j, b = a + W;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mats.road);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // ---------------- lake water
  {
    const S0 = 1900, S1 = len + 20, STEP = 14;
    const n = Math.ceil((S1 - S0) / STEP);
    const tcols = [-MAXT - 14, -70, -50, -34, -22, -12, -2];
    const pos = [], idx = [], uvs = [];
    for (let i = 0; i <= n; i++) {
      const s = Math.min(len, S0 + i * STEP);
      const f = track.frame(s);
      for (let j = 0; j < tcols.length; j++) {
        pos.push(f.x + f.nx * tcols[j], lakeLevel, f.z + f.nz * tcols[j]);
        uvs.push(tcols[j] * 0.05, s * 0.05);
      }
    }
    const W = tcols.length;
    for (let i = 0; i < n; i++) for (let j = 0; j < W - 1; j++) {
      const a = i * W + j, b = a + W;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const wmat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: { uTime },
      vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `
        uniform float uTime; varying vec3 vW;
        void main(){
          float w1 = sin(vW.x*0.35 + uTime*1.1) * cos(vW.z*0.28 - uTime*0.8);
          float w2 = sin((vW.x+vW.z)*0.9 + uTime*2.0)*0.5;
          float rip = w1*0.6 + w2*0.4;
          vec3 col = mix(vec3(0.05,0.22,0.37), vec3(0.15,0.42,0.53), 0.45 + 0.25*rip);
          vec3 V = normalize(cameraPosition - vW);
          float fres = pow(1.0 - max(V.y, 0.0), 2.5);
          col = mix(col, vec3(0.62, 0.78, 0.92), fres*0.55);
          float gl = pow(max(0.0, sin(vW.x*1.3 + uTime*1.7)*sin(vW.z*1.1 - uTime*1.3) + rip*0.5), 10.0);
          col += vec3(1.0, 0.95, 0.8) * gl * 0.85;
          gl_FragColor = vec4(col, 0.94);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    scene.add(new THREE.Mesh(g, wmat));
  }

  // ---------------- lines + gantries
  {
    const stripeMat = new THREE.MeshLambertMaterial({ map: makeFinishStripeTexture(), polygonOffset: true, polygonOffsetFactor: -2 });
    for (const s of [FINISH_S, START_S]) {
      const f = track.frame(s);
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 1.3), stripeMat);
      stripe.position.set(f.x, f.y + 0.135, f.z);
      const yaw = Math.atan2(f.nx, f.nz);
      stripe.quaternion.setFromEuler(new THREE.Euler(0, yaw, 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)));
      scene.add(stripe);
    }
    for (const [s, title, sub] of [[START_S - 4, 'DÉPART', 'ROUTE 2000 · NORMANDIE'], [FINISH_S + 0.5, 'ARRIVÉE', 'LAC & BELVÉDÈRE']]) {
      const f = track.frame(s);
      const yaw = Math.atan2(-f.tx, -f.tz);
      SB.origin.compose(new THREE.Vector3(f.x, f.y, f.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
      for (const sgn of [-1, 1]) {
        const z = sgn * 6.5;
        SB.box('white', 0.55, 7.2, 0.55, 0, 3.6, z);
        for (let k = 0; k < 6; k++) SB.box('red', 0.6, 0.5, 0.6, 0, 1.0 + k * 1.15, z);
        SB.box('iron', 0.9, 0.3, 0.9, 0, 0.15, z);
      }
      SB.box('white', 0.6, 0.6, 13.6, 0, 7.0, 0);
      SB.box('red', 0.63, 0.2, 13.6, 0, 6.7, 0.02);
      SB.origin.identity();
      const ban = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 1.8), new THREE.MeshBasicMaterial({ map: makeBannerTexture(title, sub), side: THREE.DoubleSide, toneMapped: false }));
      ban.position.set(f.x + f.tx * 0.35, f.y + 5.55, f.z + f.tz * 0.35);
      ban.quaternion.setFromEuler(new THREE.Euler(0, yaw, 0));
      scene.add(ban);
      for (const sgn of [-1, 1]) addCircle(f.x + f.nx * sgn * 6.5, f.z + f.nz * sgn * 6.5, 0.55, 'post');
    }
    // end-of-course barrier
    const bf = track.frame(len - 30);
    const byaw = Math.atan2(bf.tx, bf.tz);
    SB.origin.compose(new THREE.Vector3(bf.x, bf.y, bf.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, byaw, 0)), new THREE.Vector3(1, 1, 1));
    for (let i = -5; i <= 5; i++) {
      SB.box(i % 2 ? 'white' : 'red', 1.08, 0.9, 0.45, 0, 0.75 + (Math.abs(i) % 2 ? 0.22 : 0), i * 1.12);
      SB.box('iron', 0.18, 1.6, 0.5, 0.25, 0.8, i * 1.12);
    }
    SB.origin.identity();
    addSegment(bf.x - bf.nx * 6.4, bf.z - bf.nz * 6.4, bf.x + bf.nx * 6.4, bf.z + bf.nz * 6.4, 0.6, 'barrier');
  }

  // ---------------- instanced geometry sets
  const coneMat = withWind(new THREE.MeshLambertMaterial({ color: 0xffffff }), uTime, 0.012);
  const leafMat = withWind(new THREE.MeshLambertMaterial({ color: 0xffffff }), uTime, 0.02);
  const grassMat = withWind(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), uTime, 0.20);
  const reedMat = withWind(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), uTime, 0.13);
  const bushMat = withWind(new THREE.MeshLambertMaterial({ color: 0xffffff }), uTime, 0.03);
  const plain = (color, o = {}) => new THREE.MeshLambertMaterial({ color, ...o });

  function coniferFoliageGeom() {
    const parts = [];
    const c1 = new THREE.ConeGeometry(1.75, 2.6, 8); c1.translate(0, 2.9, 0);
    const c2 = new THREE.ConeGeometry(1.35, 2.4, 8); c2.translate(0, 4.35, 0);
    const c3 = new THREE.ConeGeometry(0.9, 2.1, 8); c3.translate(0, 5.7, 0);
    for (const c of [c1, c2, c3]) parts.push(sanitize(c));
    return mergeGeometries(parts, false);
  }
  function broadleafFoliageGeom() {
    const parts = [];
    const blobs = [[0, 3.9, 0, 1.75], [1.15, 3.5, 0.5, 1.25], [-1.05, 3.5, -0.45, 1.3], [0.2, 3.2, 1.1, 1.15], [-0.25, 4.9, 0.1, 1.2]];
    for (const [x, y, z, r] of blobs) {
      const g = new THREE.IcosahedronGeometry(r, 1); g.scale(1, 0.82, 1); g.translate(x, y, z);
      parts.push(sanitize(g));
    }
    return mergeGeometries(parts, false);
  }
  function grassClumpGeom(h = 0.5, blades = 5) {
    const pos = [], uv = [], idx = [];
    const r2 = new RNG(77);
    for (let b = 0; b < blades; b++) {
      const a = (b / blades) * Math.PI + r2.range(-0.3, 0.3), w = 0.045, lean = r2.range(0.12, 0.34), hh = h * r2.range(0.7, 1.25);
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
      const cx = r2.range(-0.18, 0.18), cz = r2.range(-0.18, 0.18);
      let base = pos.length / 3;
      pos.push(cx - px * w, 0, cz - pz * w, cx + px * w, 0, cz + pz * w, cx + dx * lean, hh, cz + dz * lean);
      uv.push(0, 0, 1, 0, 0.5, 1); idx.push(base, base + 1, base + 2);
      base = pos.length / 3;
      pos.push(cx + px * w, 0, cz + pz * w, cx - px * w, 0, cz - pz * w, cx + dx * lean, hh, cz + dz * lean);
      uv.push(1, 0, 0, 0, 0.5, 1); idx.push(base, base + 1, base + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g.toNonIndexed();
  }
  function rockGeom() {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 0.72 + 0.5 * hash2(x * 3.1 + z * 1.7, y * 2.3 + 1.1);
      p.setXYZ(i, x * k * 1.15, Math.max(y * k * 0.82, -0.35), z * k);
    }
    g.computeVertexNormals();
    return g;
  }
  function reflectorGeom() {
    const parts = [];
    const post = new THREE.BoxGeometry(0.09, 0.85, 0.06); post.translate(0, 0.425, 0);
    const cap = new THREE.BoxGeometry(0.11, 0.07, 0.08); cap.translate(0, 0.88, 0);
    const refl = new THREE.BoxGeometry(0.1, 0.16, 0.02); refl.translate(0, 0.74, 0.04);
    parts.push(sanitize(post)); parts.push(sanitize(cap)); parts.push(sanitize(refl));
    return mergeGeometries(parts, true);
  }
  function bushGeom() {
    const parts = [];
    const b = [[0, 0.5, 0, 0.75], [0.55, 0.4, 0.2, 0.5], [-0.5, 0.42, -0.15, 0.55], [0.05, 0.45, -0.5, 0.48]];
    for (const [x, y, z, r] of b) { const g = new THREE.IcosahedronGeometry(r, 1); g.translate(x, y, z); parts.push(sanitize(g)); }
    return mergeGeometries(parts, false);
  }
  const hedgeGeom = (() => { const g = new THREE.IcosahedronGeometry(1, 1); g.scale(1, 0.8, 0.62); return g; })();
  const baleGeom = (() => { const g = new THREE.CylinderGeometry(0.62, 0.62, 1.12, 14, 1); g.rotateZ(Math.PI / 2); return g; })();

  const S = {
    coniferTrunk: new InstSet(new THREE.CylinderGeometry(0.14, 0.26, 2.6, 7).translate(0, 1.3, 0), plain(0x5a4129), { cast: !lowfx }),
    coniferLeaf: new InstSet(coniferFoliageGeom(), coneMat, { cast: !lowfx }),
    broadTrunk: new InstSet(new THREE.CylinderGeometry(0.2, 0.36, 3.0, 7).translate(0, 1.5, 0), plain(0x5f452c), { cast: !lowfx }),
    broadLeaf: new InstSet(broadleafFoliageGeom(), leafMat, { cast: !lowfx }),
    bush: new InstSet(bushGeom(), bushMat, { cast: false }),
    rock: new InstSet(rockGeom(), plain(0xffffff), { cast: !lowfx, receive: true }),
    grass: new InstSet(grassClumpGeom(0.52, 5), grassMat, { cast: false }),
    reed: new InstSet(grassClumpGeom(1.55, 5), reedMat, { cast: false }),
    flower: new InstSet(new THREE.OctahedronGeometry(0.06, 0), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x222222 }), { cast: false }),
    hedge: new InstSet(hedgeGeom, mats.hedgem, { cast: !lowfx }),
    bale: new InstSet(baleGeom, mats.hay, { cast: !lowfx }),
    post: new InstSet(reflectorGeom(), [mats.white, mats.iron, mats.red], { cast: false }),
    fpost: new InstSet(new THREE.BoxGeometry(0.13, 1.15, 0.13).translate(0, 0.575, 0), mats.woodDark, { cast: false }),
    frail: new InstSet(new THREE.BoxGeometry(3.3, 0.1, 0.055), mats.wood, { cast: false }),
  };

  function placePos(s, t) {
    const f = track.frame(s);
    return { x: f.x + f.nx * t, z: f.z + f.nz * t, f };
  }
  function treeAt(s, t, kind, scale, yaw, color) {
    const { x, z } = placePos(s, t);
    const y = terrainY(s, t) - 0.12;
    if (kind === 'conifer') {
      S.coniferTrunk.add(M4(x, y, z, 0, yaw, 0, scale));
      S.coniferLeaf.add(M4(x, y, z, 0, yaw, 0, scale * 0.95, scale, scale * 0.95), color);
    } else {
      S.broadTrunk.add(M4(x, y, z, 0, yaw, 0, scale));
      S.broadLeaf.add(M4(x, y, z, 0, yaw, 0, scale), color);
    }
    addCircle(x, z, 0.45 * scale, 'tree');
  }
  function rockAt(s, t, scale, color, collide = true) {
    const { x, z } = placePos(s, t);
    const sy = scale * rng.range(0.7, 1.1);
    const y = terrainY(s, t) + sy * 0.28;
    S.rock.add(M4(x, y, z, rng.range(-0.2, 0.2), rng.range(0, TAU), rng.range(-0.2, 0.2), scale * rng.range(0.85, 1.3), sy, scale), color);
    if (collide) addCircle(x, z, Math.max(0.55, 0.85 * scale), 'rock');
  }

  // ---------------- trees and vegetation
  const conColors = [0x2f5a33, 0x35633a, 0x2a5230, 0x3d6b3c, 0x2c5c3f];
  const broadColors = [0x4e8a3a, 0x61973f, 0x487f36, 0x6ea347, 0x7fa04a, 0x3f7a3c];
  const bushColors = [0x4a7c38, 0x56883c, 0x3f7135, 0x648f42];
  const grassColors = [0x6f9a44, 0x7da84c, 0x5e8a3a, 0x8aa851, 0x9aa654, 0x6b9442];
  const flowerColors = [0xf2efe4, 0xf0d24a, 0xe0503a, 0x6a7fe0, 0xb46ad8, 0xf29ac0];

  const TREE_STEP = lowfx ? 11 : 6.5;
  for (let s = 4; s < len - 2; s += TREE_STEP) {
    const sec = sectionAt(s).id;
    for (const sgn of [-1, 1]) {
      let count = 0;
      if (sec === 'forest') count = lowfx ? 1 : 2;
      else if (sec === 'farm') count = rng.next() < 0.22 ? 1 : 0;
      else if (sec === 'village') count = (s > 1010 && s < 1370) ? (rng.next() < 0.12 ? 1 : 0) : (rng.next() < 0.6 ? 1 : 0);
      else if (sec === 'gorge') count = rng.next() < 0.5 ? 1 : 0;
      else count = rng.next() < 0.35 ? 1 : 0;
      for (let k = 0; k < count; k++) {
        let t;
        if (sec === 'forest') t = sgn * rng.range(10, 78);
        else if (sec === 'farm') t = sgn * rng.range(18, 80);
        else if (sec === 'gorge') t = sgn * rng.range(24, 74);
        else if (sec === 'lake') t = sgn > 0 ? rng.range(18, 80) : rng.range(38, 80);
        else t = sgn * rng.range(24, 80);
        const s2 = s + rng.range(-TREE_STEP * 0.45, TREE_STEP * 0.45);
        if (sec === 'lake' && sgn < 0 && isWater(s2, t)) continue;
        const kind = (sec === 'gorge' || rng.next() < (sec === 'forest' ? 0.52 : 0.28)) ? 'conifer' : 'broadleaf';
        treeAt(s2, t, kind, rng.range(0.8, 1.45) * (sec === 'forest' ? 1.08 : 1), rng.range(0, TAU), rng.pick(kind === 'conifer' ? conColors : broadColors));
      }
    }
  }
  for (let s = 0; s < len; s += lowfx ? 26 : 15) {
    for (const sgn of [-1, 1]) {
      const t = sgn * rng.range(95, 122);
      const kind = rng.next() < 0.55 ? 'conifer' : 'broadleaf';
      treeAt(s + rng.range(-8, 8), t, kind, rng.range(1.2, 1.9), rng.range(0, TAU), rng.pick(kind === 'conifer' ? conColors : broadColors));
    }
  }

  // hedgerows
  for (let s = 530; s < 1010; s += 3.4) {
    for (const sgn of [-1, 1]) {
      const gap = noise2(s * 0.018 + sgn * 5, 3.3) > 0.42;
      if (gap) continue;
      const t = sgn * (sgn > 0 ? 9.5 : 10.3) + noise2(s * 0.05, sgn) * 0.6;
      const { x, z, f } = placePos(s, t);
      const y = terrainY(s, t);
      const yaw = Math.atan2(f.tx, f.tz);
      const sc = 0.95 + rng.range(-0.1, 0.2);
      S.hedge.add(M4(x, y + 0.55 * sc, z, 0, yaw, 0, 2.1 * sc, 1.25 * sc, 1.45 * sc), rng.pick([0xffffff, 0xd8e8c8, 0xc8d8b8]));
      if (s % 2 < 1) addCircle(x, z, 1.45, 'hedge', { soft: true });
    }
  }

  // grass, flowers, bushes, reeds
  const GRASS_STEP = lowfx ? 2.6 : 1.15;
  for (let s = 2; s < len; s += GRASS_STEP) {
    for (const sgn of [-1, 1]) {
      const sec = sectionAt(s).id;
      let t = sgn * rng.range(5.9, 8.6);
      if (sec === 'gorge') t = sgn * rng.range(5.9, 6.6);
      const ss = s + rng.range(-GRASS_STEP * 0.5, GRASS_STEP * 0.5);
      if (!(sec === 'lake' && sgn < 0 && isWater(ss, t))) {
        const p = placePos(ss, t);
        S.grass.add(M4(p.x, terrainY(ss, t), p.z, 0, rng.range(0, TAU), 0, rng.range(0.8, 1.5)), rng.pick(grassColors));
      }
      if (rng.next() < (lowfx ? 0.2 : 0.55)) {
        const t2 = sgn * rng.range(9, sec === 'gorge' ? 11 : 20);
        if (!(sec === 'lake' && sgn < 0 && isWater(ss, t2))) {
          const p = placePos(ss + rng.range(-1, 1), t2);
          S.grass.add(M4(p.x, terrainY(ss, t2), p.z, 0, rng.range(0, TAU), 0, rng.range(1.0, 1.9)), rng.pick(grassColors));
        }
      }
      if (rng.next() < (lowfx ? 0.06 : 0.16)) {
        const tf = sgn * rng.range(6.0, 13);
        const p = placePos(ss, tf);
        S.flower.add(M4(p.x, terrainY(ss, tf) + 0.34, p.z, 0, rng.range(0, TAU), 0, rng.range(0.8, 1.6)), rng.pick(flowerColors));
      }
      if (rng.next() < (lowfx ? 0.12 : 0.26) && sec !== 'village' && sec !== 'gorge') {
        const tb = sgn * rng.range(8.6, 15);
        if (!(sec === 'lake' && sgn < 0 && isWater(ss, tb))) {
          const p = placePos(ss, tb);
          S.bush.add(M4(p.x, terrainY(ss, tb) - 0.05, p.z, 0, rng.range(0, TAU), 0, rng.range(0.9, 1.7)), rng.pick(bushColors));
          addCircle(p.x, p.z, 0.95, 'bush', { soft: true });
        }
      }
    }
  }
  for (let s = 1990; s < len; s += lowfx ? 5 : 2.2) {
    for (let k = 0; k < 2; k++) {
      const t = -rng.range(12, 60);
      const y = terrainY(s, t);
      if (y > lakeLevel + 0.55 && y < lakeLevel + 1.25) {
        const p = placePos(s, t);
        S.reed.add(M4(p.x, lakeLevel - 0.05, p.z, 0, rng.range(0, TAU), 0, rng.range(0.8, 1.3)), rng.pick([0x7f9a48, 0x8aa550, 0x9aa25a, 0x6e8c40]));
      }
    }
    if (s % 6 < 2.4) {
      const t = -rng.range(10.5, 26);
      const y = terrainY(s, t);
      if (y > lakeLevel + 0.1 && y < lakeLevel + 1.0) {
        const p = placePos(s, t);
        S.reed.add(M4(p.x, y - 0.05, p.z, 0, rng.range(0, TAU), 0, rng.range(0.7, 1.15)), rng.pick([0x7f9a48, 0x8aa550, 0x9aa25a]));
      }
    }
  }

  // ---------------- rocks
  const rockCols = [0x8b8578, 0x99917f, 0x77736a, 0xa39a86, 0x6c6a64];
  for (let s = 1370; s < 1850; s += lowfx ? 9 : 4.5) {
    for (const sgn of [-1, 1]) {
      const n = rng.int(1, 2);
      for (let k = 0; k < n; k++) {
        const t = sgn * rng.range(7.0, 26);
        const sc = rng.range(0.9, 3.4) * (t * sgn > 12 ? 1.25 : 1);
        rockAt(s + rng.range(-3, 3), t, sc, rng.pick(rockCols), Math.abs(t) < 12 || sc > 1.6);
      }
    }
  }
  for (let i = 0; i < (lowfx ? 40 : 90); i++) {
    const s = rng.range(30, len - 20), sgn = rng.sign(), sec = sectionAt(s).id;
    if (sec === 'village' || sec === 'gorge') continue;
    const t = sgn * rng.range(9, 50);
    if (sec === 'lake' && sgn < 0 && isWater(s, t)) continue;
    rockAt(s, t, rng.range(0.5, 1.3), rng.pick(rockCols), true);
  }
  for (let s = 1384; s < 1850; s += 13) for (const sgn of [-1, 1]) {
    const t = sgn * 5.55;
    const p = placePos(s, t);
    S.rock.add(M4(p.x, terrainY(s, t) + 0.25, p.z, 0, rng.range(0, TAU), 0, 0.55, 0.62, 0.55), 0xa8a292);
    addCircle(p.x, p.z, 0.55, 'rock');
  }

  // ---------------- hay bales (breakable)
  for (let i = 0; i < (lowfx ? 16 : 30); i++) {
    const s = rng.range(540, 1000), sgn = rng.sign();
    const t = sgn * rng.range(13, 46);
    const p = placePos(s, t);
    const sc = rng.range(0.9, 1.15);
    const idx = S.bale.add(M4(p.x, terrainY(s, t) + 0.62 * sc, p.z, 0, rng.range(0, TAU), 0, sc), rng.pick([0xffffff, 0xf0e0b0, 0xe8d49a]));
    addCircle(p.x, p.z, 0.72 * sc, 'bale', { inst: S.bale, idx, breakable: true });
  }
  for (const [s, t] of [[2600, -5.2], [2620, 5.3], [2640, -5.4], [2686, 0], [2690, -2.4], [2690, 2.4]]) {
    const p = placePos(s, t);
    const idx = S.bale.add(M4(p.x, track.heightY(s) + 0.72, p.z, 0, Math.atan2(p.f.tx, p.f.tz) + Math.PI / 2 + rng.range(-0.2, 0.2), 0, 1.15), 0xffffff);
    addCircle(p.x, p.z, 0.8, 'bale', { inst: S.bale, idx, breakable: true });
  }

  // ---------------- reflector posts (breakable)
  for (let s = 22; s < len - 45; s += 30) {
    const sec = sectionAt(s).id;
    if (sec === 'gorge') continue;
    for (const sgn of [-1, 1]) {
      const ss = s + (sgn > 0 ? 15 : 0);
      const t = sgn * 5.35;
      const p = placePos(ss, t);
      const idx = S.post.add(M4(p.x, track.heightY(ss) - 0.06, p.z, 0, Math.atan2(-p.f.nx * sgn, -p.f.nz * sgn), 0, 1));
      addCircle(p.x, p.z, 0.32, 'post', { inst: S.post, idx, breakable: true });
    }
  }

  // ---------------- fences
  for (let s = 560; s < 990; s += 3.4) {
    const sgn = (Math.floor((s - 560) / 68) % 2 === 0) ? 1 : -1;
    const t = sgn * 6.9;
    const p = placePos(s, t), p2 = placePos(s + 3.4, t);
    const y = terrainY(s, t), y2 = terrainY(s + 3.4, t);
    const yaw = Math.atan2(p.f.tx, p.f.tz) + Math.PI / 2;
    S.fpost.add(M4(p.x, y, p.z, 0, yaw, 0, 1));
    const mx = (p.x + p2.x) / 2, mz = (p.z + p2.z) / 2;
    const ry = Math.atan2(-(p2.z - p.z), p2.x - p.x);
    const pitch = Math.atan2(y2 - y, Math.hypot(p2.x - p.x, p2.z - p.z));
    for (const hy of [0.42, 0.82]) {
      const idx = S.frail.add(M4(mx, (y + y2) / 2 + hy, mz, 0, ry, pitch, 1.04));
      addCircle(mx, mz, 1.25, 'rail', { inst: S.frail, idx, breakable: true });
    }
  }

  // ---------------- utility poles + wires
  {
    const wirePts = [];
    let prevTop = null;
    for (let s = 580; s < len - 60; s += 44) {
      const sec = sectionAt(s).id;
      if (sec === 'gorge') { prevTop = null; continue; }
      const t = 8.3 + 0.6 * Math.sin(s * 0.05);
      const p = placePos(s, t);
      const y = terrainY(s, t);
      const yaw = Math.atan2(p.f.nx, p.f.nz);
      SB.origin.compose(new THREE.Vector3(p.x, y, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
      SB.add(new THREE.CylinderGeometry(0.11, 0.15, 8.6, 7), 'woodDark', M4(0, 4.3, 0));
      SB.box('woodDark', 0.1, 0.1, 2.0, 0, 7.9, 0);
      SB.box('woodDark', 0.1, 0.1, 1.5, 0, 7.3, 0);
      for (const dz of [-0.85, 0, 0.85]) SB.box('white', 0.09, 0.14, 0.09, 0, 8.02, dz);
      SB.origin.identity();
      addCircle(p.x, p.z, 0.3, 'tree');
      const top = { x: p.x, y: y + 8.08, z: p.z, f: p.f };
      if (prevTop) {
        for (const dz of [-0.85, 0.85]) {
          const A = [prevTop.x + prevTop.f.nx * dz, prevTop.y, prevTop.z + prevTop.f.nz * dz];
          const Bp = [top.x + top.f.nx * dz, top.y, top.z + top.f.nz * dz];
          const SEG = 7;
          for (let k = 0; k < SEG; k++) {
            const u0 = k / SEG, u1 = (k + 1) / SEG;
            const sag = (u) => -Math.sin(u * Math.PI) * 1.15;
            wirePts.push(lerp(A[0], Bp[0], u0), lerp(A[1], Bp[1], u0) + sag(u0), lerp(A[2], Bp[2], u0));
            wirePts.push(lerp(A[0], Bp[0], u1), lerp(A[1], Bp[1], u1) + sag(u1), lerp(A[2], Bp[2], u1));
          }
        }
      }
      prevTop = top;
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
    scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x1c1e22, transparent: true, opacity: 0.7 })));
  }

  // ---------------- buildings
  const frameM = (s, t, faceRoad = 0, extraYaw = 0, yOff = 0) => {
    const f = track.frame(s);
    const x = f.x + f.nx * t, z = f.z + f.nz * t;
    let yaw;
    if (faceRoad) {
      const dx = -f.nx * Math.sign(t), dz = -f.nz * Math.sign(t);
      yaw = Math.atan2(dx, dz) + extraYaw;
    } else yaw = Math.atan2(f.tx, f.tz) + extraYaw;
    const y = terrainY(s, t) + yOff;
    return { m: M4(x, y, z, 0, yaw, 0), x, z, y, yaw, f };
  };
  function gableRoof(bin, mat, w, d, h, x, y, z, overhang = 0.5) {
    const W = w + overhang * 2, D = d + overhang * 2;
    const v = [
      -W / 2, 0, -D / 2, W / 2, 0, -D / 2, W / 2, h, 0, -W / 2, 0, -D / 2, W / 2, h, 0, -W / 2, h, 0,
      W / 2, 0, D / 2, -W / 2, 0, D / 2, -W / 2, h, 0, W / 2, 0, D / 2, -W / 2, h, 0, W / 2, h, 0,
      -W / 2, 0, D / 2, -W / 2, 0, -D / 2, -W / 2, h, 0,
      W / 2, 0, -D / 2, W / 2, 0, D / 2, W / 2, h, 0,
    ];
    const uv = v.map(() => 0.5);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    bin.add(g, mat, M4(x, y, z));
  }
  function addWindow(bin, x, y, z, w, h, ry, shutterMat) {
    const c = Math.cos(ry), s = Math.sin(ry);
    const mm = (lx, ly, lz, sw, sh, sd, mat) => {
      const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
      bin.box(mat, sw, sh, sd, wx, y + ly, wz, 0, ry, 0);
    };
    mm(0, 0, 0, w, h, 0.07, 'frame');
    mm(0, 0, 0.045, w - 0.16, h - 0.16, 0.05, 'window');
    mm(0, 0.01, 0.075, 0.05, h - 0.16, 0.03, 'frame');
    mm(0, 0.01, 0.075, w - 0.16, 0.05, 0.03, 'frame');
    if (shutterMat) {
      mm(-w / 2 - 0.16, 0, 0.03, 0.28, h - 0.04, 0.05, shutterMat);
      mm(w / 2 + 0.16, 0, 0.03, 0.28, h - 0.04, 0.05, shutterMat);
    }
    mm(0, -h / 2 - 0.09, 0.12, w + 0.1, 0.12, 0.14, 'stone');
  }
  function addHouse(s, t, o = {}) {
    const fm = frameM(s, t, 1, o.yaw || 0, -0.25);
    SB.origin.copy(fm.m);
    const w = o.w || 8.4, d = o.d || 6.6, floors = o.floors || 2, wallH = floors === 2 ? 5.4 : 3.2, roofH = o.roofH || 2.9;
    const wallMat = o.wall || 'plaster', roofMat = o.roof || 'roofRed';
    SB.box(wallMat, w, wallH, d, 0, wallH / 2, 0);
    SB.box('stone', w + 0.12, 0.55, d + 0.12, 0, 0.27, 0);
    if (floors === 2) SB.box(wallMat, w + 0.25, 0.22, d + 0.25, 0, 2.9, 0);
    gableRoof(SB, roofMat, w, d, roofH, 0, wallH, 0, 0.55);
    const beamT = 0.16;
    for (const zf of [d / 2 + 0.03, -d / 2 - 0.03]) {
      const zs = Math.sign(zf);
      for (const yb of (floors === 2 ? [0.62, 2.86, 5.28] : [0.62, 3.1])) SB.box('timber', w + 0.08, beamT, 0.1, 0, yb, zf);
      const nV = Math.round(w / 1.35);
      for (let i = 0; i <= nV; i++) {
        const x = -w / 2 + (i / nV) * w;
        const top = floors === 2 ? 5.36 : 3.16;
        SB.box('timber', beamT, top - 0.62, 0.1, x, (top + 0.62) / 2, zf);
        if (i < nV && i % 2 === 0) {
          SB.beam('timber', [x + 0.1, floors === 2 ? 2.78 : 2.3, zf + zs * 0.02], [x + w / nV - 0.1, 0.72, zf + zs * 0.02], 0.1, 0.12);
        }
      }
    }
    for (const xf of [w / 2 + 0.03, -w / 2 - 0.03]) {
      for (const yb of (floors === 2 ? [2.86, 5.28] : [3.1, 0.62])) SB.box('timber', 0.1, beamT, d, xf, yb, 0);
      for (let i = 0; i < 4; i++) SB.box('timber', 0.1, floors === 2 ? 4.6 : 2.5, beamT, xf, floors === 2 ? 3.0 : 1.9, -d / 2 + (i / 3) * d);
      SB.box('timber', 0.1, 0.14, 0.14, xf, wallH + roofH * 0.5, 0);
    }
    const sh = o.shutter || (rng.next() < 0.5 ? 'shutter' : 'shutterR');
    const rows = floors === 2 ? [1.75, 4.15] : [1.9];
    for (const yy of rows) for (const xx of [-w * 0.3, 0, w * 0.3]) {
      if (yy < 3 && Math.abs(xx) < 0.1) continue;
      addWindow(SB, xx, yy, d / 2 + 0.02, 0.95, 1.15, 0, sh);
    }
    addWindow(SB, 0, rows[0], -d / 2 - 0.02, 0.95, 1.15, Math.PI, sh);
    if (floors === 2) for (const xx of [-w * 0.25, w * 0.25]) addWindow(SB, xx, rows[1], -d / 2 - 0.02, 0.9, 1.1, Math.PI, sh);
    for (const xf of [w / 2 + 0.02, -w / 2 - 0.02]) {
      addWindow(SB, xf, rows[0] + 0.2, 0, 0.9, 1.1, xf > 0 ? Math.PI / 2 : -Math.PI / 2, null);
      if (floors === 2) addWindow(SB, xf, rows[1], 0, 0.9, 1.1, xf > 0 ? Math.PI / 2 : -Math.PI / 2, null);
    }
    addWindow(SB, 0, wallH + roofH * 0.36, d * 0.28, 0.7, 0.8, 0, null);
    const dx = o.doorX ?? 0;
    SB.box('frame', 1.16, 2.24, 0.1, dx, 1.22, d / 2 + 0.03);
    SB.box('door', 0.95, 2.08, 0.12, dx, 1.14, d / 2 + 0.06);
    SB.box('woodDark', 1.5, 0.18, 0.9, dx, 0.09, d / 2 + 0.5);
    SB.box('iron', 0.07, 0.07, 0.08, dx + 0.32, 1.12, d / 2 + 0.13);
    if (o.chimney !== false) {
      const cx = w * 0.24 * (rng.next() < 0.5 ? 1 : -1);
      SB.box('stone', 0.72, roofH + 1.0, 0.72, cx, wallH + roofH * 0.5 + 0.4, -d * 0.12);
      SB.box('roofSlate', 0.92, 0.16, 0.92, cx, wallH + roofH + 0.95, -d * 0.12);
    }
    if (o.flowers) for (const xx of [-w * 0.3, w * 0.3]) {
      SB.box('woodDark', 1.05, 0.16, 0.22, xx, 1.06, d / 2 + 0.18);
      for (let i = 0; i < 4; i++) SB.box(i % 2 ? 'red' : 'white', 0.12, 0.12, 0.12, xx - 0.36 + i * 0.24, 1.2, d / 2 + 0.2);
    }
    const m = SB.origin.clone(); SB.origin.identity();
    const half = Math.ceil(w / 2 / 2.2);
    for (let i = -half; i <= half; i++) {
      const lx = i * 2.0;
      addCircle(m.elements[12] + lx * m.elements[0], m.elements[14] + lx * m.elements[2], 3.7, 'building');
    }
  }
  function addBarn(s, t, o = {}) {
    const fm = frameM(s, t, 1, o.yaw || 0, -0.3);
    SB.origin.copy(fm.m);
    const w = o.w || 12, d = o.d || 8, h = 4.8, roofH = 3.4;
    SB.box('stone', w + 0.1, 0.8, d + 0.1, 0, 0.4, 0);
    SB.box('woodDark', w, h, d, 0, 0.8 + h / 2, 0);
    for (let i = 0; i < 7; i++) SB.box('timber', 0.1, h, 0.08, -w / 2 + (i + 0.5) * (w / 7), 0.8 + h / 2, d / 2 + 0.02);
    gableRoof(SB, o.roof || 'roofSlate', w, d, roofH, 0, 0.8 + h, 0, 0.6);
    SB.box('door', w * 0.36, h * 0.8, 0.12, 0, 0.8 + h * 0.4, d / 2 + 0.06);
    SB.beam('timber', [-w * 0.18 + 0.1, 0.95, d / 2 + 0.14], [w * 0.18 - 0.1, 0.8 + h * 0.8 - 0.1, d / 2 + 0.14], 0.1, 0.14);
    SB.beam('timber', [w * 0.18 - 0.1, 0.95, d / 2 + 0.14], [-w * 0.18 + 0.1, 0.8 + h * 0.8 - 0.1, d / 2 + 0.14], 0.1, 0.14);
    SB.box('frame', w * 0.38, 0.16, 0.16, 0, 0.8 + h * 0.8, d / 2 + 0.08);
    SB.box('black', 1.2, 1.1, 0.14, 0, 0.8 + h + roofH * 0.32, d * 0.3);
    SB.box('timber', 1.5, 0.14, 0.16, 0, 0.8 + h + roofH * 0.32 + 0.62, d * 0.3);
    addWindow(SB, w * 0.3, 2.8, d / 2 + 0.02, 0.8, 0.8, 0, null);
    addWindow(SB, -w * 0.3, 2.8, d / 2 + 0.02, 0.8, 0.8, 0, null);
    const m = SB.origin.clone(); SB.origin.identity();
    const half = Math.ceil(w / 2 / 2.4);
    for (let i = -half; i <= half; i++) {
      const lx = i * 2.2;
      addCircle(m.elements[12] + lx * m.elements[0], m.elements[14] + lx * m.elements[2], 4.2, 'building');
    }
  }
  function addSilo(s, t) {
    const fm = frameM(s, t, 1, 0, -0.2);
    SB.origin.copy(fm.m);
    const h = 10.5, r = 2.2;
    SB.add(new THREE.CylinderGeometry(r, r * 1.04, h, 16), 'stone', M4(0, h / 2, 0));
    for (const y of [2.2, 5.2, 8.2]) SB.add(new THREE.TorusGeometry(r * 1.01, 0.07, 5, 18), 'iron', M4(0, y, 0, Math.PI / 2, 0, 0));
    const dome = new THREE.SphereGeometry(r * 1.05, 16, 8, 0, TAU, 0, Math.PI / 2);
    SB.add(dome, 'roofSlate', M4(0, h, 0));
    SB.box('iron', 0.1, 0.9, 0.1, 0, h + r + 0.35, 0);
    const m = SB.origin.clone(); SB.origin.identity();
    addCircle(m.elements[12], m.elements[14], 2.6, 'building');
  }
  function addChurch(s, t) {
    const fm = frameM(s, t, 1, 0, -0.35);
    SB.origin.copy(fm.m);
    const nw = 8.5, nd = 15, nh = 7.2;
    SB.box('stone', nw, nh, nd, 0, nh / 2, 0);
    SB.box('stone', nw + 0.3, 0.6, nd + 0.3, 0, 0.3, 0);
    SB.origin.multiply(M4(0, 0, 0, 0, Math.PI / 2, 0));
    gableRoof(SB, 'roofSlate', nd, nw, 3.6, 0, nh, 0, 0.45);
    SB.origin.copy(fm.m);
    for (let i = -2; i <= 2; i++) for (const sgn of [-1, 1]) {
      SB.box('stone', 0.55, nh * 0.8, 0.8, sgn * (nw / 2 + 0.2), nh * 0.42, i * 2.7);
      SB.box('window', 0.08, 2.8, 0.9, sgn * (nw / 2 + 0.03), 3.7, i * 2.7 + 1.3);
      SB.box('stone', 0.16, 0.25, 1.3, sgn * (nw / 2 + 0.05), 5.1, i * 2.7 + 1.3);
    }
    const tw = 3.6, th = 16.5, tz = nd / 2 + 0.6;
    SB.box('stone', tw, th, tw, 0, th / 2, tz);
    SB.box('stone', tw + 0.4, 0.5, tw + 0.4, 0, th - 2.2, tz);
    SB.box('stone', tw + 0.5, 0.55, tw + 0.5, 0, th + 0.2, tz);
    for (const [ox, oz, ryy] of [[tw / 2 + 0.03, 0, Math.PI / 2], [-tw / 2 - 0.03, 0, Math.PI / 2], [0, tw / 2 + 0.03, 0], [0, -tw / 2 - 0.03, 0]]) {
      SB.box('black', 1.3, 2.6, 0.1, ox, th - 4.4, tz + oz, 0, ryy, 0);
      SB.box('timber', 0.1, 2.9, 0.14, ox, th - 4.4, tz + oz, 0, ryy, 0);
    }
    SB.add(new THREE.CylinderGeometry(0.85, 0.85, 0.12, 20), 'frame', M4(0, th - 7.6, tz + tw / 2 + 0.04, Math.PI / 2, 0, 0));
    SB.box('iron', 0.07, 0.62, 0.06, 0, th - 7.4, tz + tw / 2 + 0.13);
    SB.box('iron', 0.44, 0.07, 0.06, 0.13, th - 7.6, tz + tw / 2 + 0.13);
    const spire = new THREE.ConeGeometry(tw * 0.82, 9.5, 4, 1); spire.rotateY(Math.PI / 4);
    SB.add(spire, 'roofDark', M4(0, th + 0.45 + 4.75, tz));
    for (const [ox, oz] of [[1.6, 1.6], [-1.6, 1.6], [1.6, -1.6], [-1.6, -1.6]]) {
      const p = new THREE.ConeGeometry(0.3, 1.5, 4); p.rotateY(Math.PI / 4);
      SB.add(p, 'roofDark', M4(ox, th + 1.1, tz + oz));
    }
    SB.box('iron', 0.09, 1.9, 0.09, 0, th + 0.45 + 9.5 + 0.85, tz);
    SB.box('iron', 0.9, 0.09, 0.09, 0, th + 0.45 + 9.5 + 1.15, tz);
    SB.box('door', 1.5, 2.7, 0.14, 0, 1.5, tz + tw / 2 + 0.04);
    SB.box('stone', 2.2, 0.3, 0.8, 0, 0.15, tz + tw / 2 + 0.5);
    const m = SB.origin.clone(); SB.origin.identity();
    const place = (lx, lz, r) => addCircle(m.elements[12] + lx * m.elements[0] + lz * m.elements[8], m.elements[14] + lx * m.elements[2] + lz * m.elements[10], r, 'building');
    for (let i = -3; i <= 3; i++) place(i * 2.2, 0, 3.6);
    place(0, tz, 2.4);
  }

  // ---------------- village
  addChurch(1142, 19.5);
  addHouse(1048, 13.2, { w: 8.8, floors: 2, wall: 'plaster', roof: 'roofRed', flowers: true, shutter: 'shutter' });
  addHouse(1066, -13.4, { w: 7.8, floors: 2, wall: 'plaster2', roof: 'roofSlate', flowers: true, shutter: 'shutterR' });
  addHouse(1088, 14.4, { w: 9.4, floors: 2, wall: 'plaster', roof: 'roofRed', yaw: 0.12, shutter: 'shutter' });
  addHouse(1108, -13.8, { w: 8.2, floors: 2, wall: 'stone', roof: 'roofSlate', yaw: -0.1 });
  addHouse(1118, 13.6, { w: 7.6, floors: 2, wall: 'plaster2', roof: 'roofRed', flowers: true });
  addHouse(1176, -14.6, { w: 9.0, floors: 2, wall: 'plaster', roof: 'roofSlate', yaw: 0.08, shutter: 'shutter' });
  addHouse(1196, 13.8, { w: 8.2, floors: 2, wall: 'plaster2', roof: 'roofRed', flowers: true, shutter: 'shutterR' });
  addHouse(1216, -13.4, { w: 7.8, floors: 1, wall: 'stone', roof: 'roofSlate' });
  addHouse(1232, 14.2, { w: 9.2, floors: 2, wall: 'plaster', roof: 'roofRed', yaw: -0.08, flowers: true });
  addHouse(1262, -14.0, { w: 8.6, floors: 2, wall: 'plaster2', roof: 'roofSlate', shutter: 'shutter' });
  addHouse(1288, 13.8, { w: 8.0, floors: 2, wall: 'plaster', roof: 'roofRed', flowers: true });
  addHouse(1316, -13.8, { w: 7.6, floors: 1, wall: 'plaster2', roof: 'roofRed' });
  addHouse(1336, 13.8, { w: 8.4, floors: 2, wall: 'plaster', roof: 'roofSlate', yaw: 0.1, shutter: 'shutter' });
  for (const [s0, s1, sgn] of [[1030, 1085, 1], [1095, 1130, -1], [1160, 1210, 1], [1222, 1268, -1], [1295, 1352, 1]]) {
    for (let s = s0; s < s1; s += 2.2) {
      const t = sgn * 7.5;
      const p = placePos(s, t);
      const y = terrainY(s, t);
      const yaw = Math.atan2(p.f.tx, p.f.tz);
      SB.box('stone', 0.5, 0.85, 2.24, p.x, y + 0.40, p.z, 0, yaw, 0);
      SB.box('roofSlate', 0.62, 0.12, 2.24, p.x, y + 0.88, p.z, 0, yaw, 0);
      addCircle(p.x, p.z, 0.6, 'rock');
    }
  }
  // ---------------- farmland farms
  addHouse(640, 26, { w: 10.5, floors: 2, wall: 'stone', roof: 'roofSlate' });
  addBarn(700, 34, { w: 13, d: 8.5, roof: 'roofRed' });
  addSilo(718, 37);
  addBarn(872, -26, { w: 11, d: 8, roof: 'roofSlate' });
  addHouse(892, -40, { w: 8.6, floors: 1, wall: 'stone', roof: 'roofRed' });

  // ---------------- belvedere at the finish
  {
    const s = 2404, t = 15.5;
    const f = track.frame(s);
    const x = f.x + f.nx * t, z = f.z + f.nz * t;
    const gy = terrainY(s, t) + 0.5;
    const yaw = Math.atan2(f.nx, f.nz);
    SB.box('stone', 11, 1.6, 6.4, x, gy - 0.8, z, 0, yaw, 0);
    for (let i = 0; i < 5; i++) SB.box('stone', 0.7, 0.35, 6.2, x - f.nx * (3.4 + i * 0.6), gy - 0.2 - i * 0.3, z - f.nz * (3.4 + i * 0.6), 0, yaw, 0);
    SB.origin.compose(new THREE.Vector3(x - f.nx * 3.0, gy, z - f.nz * 3.0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
    for (let i = -3; i <= 3; i++) {
      SB.box('stone', 0.42, 1.05, 0.42, i * 1.65, 0.52, 0);
      SB.box('stone', 0.28, 0.9, 0.28, i * 1.65 + 0.82, 0.45, 0);
    }
    SB.box('stone', 11.2, 0.2, 0.55, 0, 1.1, 0);
    SB.box('stone', 11.2, 0.16, 0.4, 0, 0.1, 0);
    for (const sx of [-4.6, 4.6]) SB.add(new THREE.CylinderGeometry(0.07, 0.09, 7.6, 8), 'white', M4(sx, 3.8, 0.6));
    SB.origin.identity();
    // tricolour-style original rally banners beside the poles
    for (const sx of [-4.6, 4.6]) {
      const bx = x - f.nx * 2.4 + f.tx * sx * -1;
      const bz = z - f.nz * 2.4 + f.tz * sx * -1;
      SB.box('flagB', 0.9, 1.45, 0.05, bx + f.tx * 1.0, gy + 6.3, bz + f.tz * 1.0, 0, Math.atan2(f.nx, f.nz), 0);
      SB.box('flag', 0.9, 1.45, 0.05, bx + f.tx * 1.92, gy + 6.3, bz + f.tz * 1.92, 0, Math.atan2(f.nx, f.nz), 0);
      SB.box('flagR', 0.9, 1.45, 0.05, bx + f.tx * 2.84, gy + 6.3, bz + f.tz * 2.84, 0, Math.atan2(f.nx, f.nz), 0);
    }
    // viewpoint marker
    const ox = x + f.nx * 0.5 + f.tx * 3.9, oz = z + f.nz * 0.5 + f.tz * 3.9;
    SB.box('stone', 1.0, 0.5, 1.0, ox, gy + 0.25, oz, 0, yaw, 0);
    SB.box('stone', 0.72, 2.3, 0.72, ox, gy + 1.65, oz, 0, yaw, 0);
    const cap = new THREE.ConeGeometry(0.52, 0.5, 4); cap.rotateY(Math.PI / 4);
    SB.add(cap, 'roofDark', M4(ox, gy + 3.05, oz, 0, yaw, 0));
    // bench
    SB.origin.compose(new THREE.Vector3(x - f.nx * 1.5 + f.tx * 1.8, gy, z - f.nz * 1.5 + f.tz * 1.8), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw + Math.PI, 0)), new THREE.Vector3(1, 1, 1));
    SB.box('wood', 2.0, 0.09, 0.5, 0, 0.5, 0);
    SB.box('wood', 2.0, 0.5, 0.09, 0, 0.82, -0.24);
    for (const sxx of [-0.8, 0.8]) SB.box('iron', 0.1, 0.5, 0.5, sxx, 0.25, 0);
    SB.origin.identity();
    for (const dxx of [-3.2, 0, 3.2]) addCircle(x - f.nx * 2.5 + f.tx * dxx, z - f.nz * 2.5 + f.tz * dxx, 1.0, 'rock');
    const ff = track.frame(FINISH_S + 12);
    const syaw = Math.atan2(-ff.tx, -ff.tz);
    SB.origin.compose(new THREE.Vector3(ff.x + ff.nx * 9.4, ff.y, ff.z + ff.nz * 9.4), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, syaw, 0)), new THREE.Vector3(1, 1, 1));
    SB.box('woodDark', 0.14, 3.0, 0.14, -1.5, 1.5, 0);
    SB.box('woodDark', 0.14, 3.0, 0.14, 1.5, 1.5, 0);
    SB.origin.identity();
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), new THREE.MeshBasicMaterial({ map: makeSignTexture('BELVÉDÈRE DU LAC'), toneMapped: false, side: THREE.DoubleSide }));
    sign.position.set(ff.x + ff.nx * 9.4, ff.y + 2.72, ff.z + ff.nz * 9.4);
    sign.quaternion.setFromEuler(new THREE.Euler(0, syaw, 0));
    scene.add(sign);
    addCircle(ff.x + ff.nx * 9.4 - 1.4, ff.z + ff.nz * 9.4, 0.4, 'post');
    addCircle(ff.x + ff.nx * 9.4 + 1.4, ff.z + ff.nz * 9.4, 0.4, 'post');

    // spectators' parked field: nothing empty here - extra trees and banners across runoff
    for (let i = 0; i < 10; i++) {
      const ss = 2465 + i * 19, sgn = i % 2 ? 1 : -1;
      treeAt(ss, sgn * rng.range(13, 26), i % 3 ? 'broadleaf' : 'conifer', rng.range(1.0, 1.5), rng.range(0, TAU), rng.pick(i % 3 ? broadColors : conColors));
    }
    // finish flags on runoff
    for (let i = 0; i < 6; i++) {
      const ss = 2480 + i * 34, t2 = (i % 2 ? 1 : -1) * 7.2;
      const p = placePos(ss, t2);
      SB.add(new THREE.CylinderGeometry(0.05, 0.06, 4.4, 6), 'white', M4(p.x, track.heightY(ss) + 2.2, p.z));
      SB.box(i % 3 === 0 ? 'flagB' : i % 3 === 1 ? 'flag' : 'flagR', 0.05, 0.9, 1.3, p.x + p.f.tx * 0.65, track.heightY(ss) + 3.85, p.z + p.f.tz * 0.65, 0, Math.atan2(p.f.tx, p.f.tz), 0);
    }
  }

  // ---------------- jetty and boats
  {
    const s = 2180, t0 = -10;
    const f = track.frame(s);
    const yaw = Math.atan2(f.nx, f.nz);
    const topY = lakeLevel + 0.55;
    const x0 = f.x + f.nx * t0, z0 = f.z + f.nz * t0;
    SB.origin.compose(new THREE.Vector3(x0, topY, z0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw + Math.PI / 2, 0)), new THREE.Vector3(1, 1, 1));
    SB.box('wood', 28, 0.14, 2.4, 14, 0, 0);
    for (let i = 0; i < 17; i++) SB.box('woodDark', 0.12, 0.05, 2.4, 0.9 + i * 1.62, 0.095, 0);
    for (let i = 1; i <= 9; i++) for (const sgn of [-1, 1]) SB.add(new THREE.CylinderGeometry(0.11, 0.13, 3.0, 7), 'woodDark', M4(i * 3.1, -0.95, sgn * 1.1));
    // small boathouse at the shore end
    SB.box('woodDark', 3.8, 2.7, 3.2, -2.0, 1.35, 2.9);
    SB.origin.multiply(M4(-2.0, 0, 2.9, 0, Math.PI / 2, 0));
    gableRoof(SB, 'roofSlate', 3.2, 3.8, 1.35, 0, 2.7, 0, 0.35);
    SB.origin.copy(M4(x0, topY, z0, 0, yaw + Math.PI / 2, 0));
    // rowing boats & sailing dinghy on the water
    const boats = [[2206, -30, 'boat', 0.7], [2160, -46, 'boatW', -0.5], [2246, -52, 'boat', 1.9], [2290, -36, 'boatW', 2.6]];
    for (const [bs, bt, mk, byaw] of boats) {
      const p = placePos(bs, bt);
      const m = M4(p.x, lakeLevel + 0.16, p.z, 0, byaw, 0);
      // hull
      SB.add(new THREE.BoxGeometry(3.8, 0.62, 1.35), mk, new THREE.Matrix4().multiplyMatrices(m, M4(0, 0, 0)));
      SB.add(new THREE.BoxGeometry(1.5, 0.62, 1.0), mk, new THREE.Matrix4().multiplyMatrices(m, M4(2.3, 0, 0, 0, 0, 0))); // simple prow block
      SB.add(new THREE.BoxGeometry(1.1, 0.9, 0.7), mk, new THREE.Matrix4().multiplyMatrices(m, M4(2.75, 0.08, 0, 0, 0, 0, 1, 1, 0.75)));
      SB.add(new THREE.BoxGeometry(3.5, 0.08, 1.1), 'woodDark', new THREE.Matrix4().multiplyMatrices(m, M4(0, 0.32, 0)));
      SB.add(new THREE.BoxGeometry(0.18, 0.12, 1.25), 'white', new THREE.Matrix4().multiplyMatrices(m, M4(-0.2, 0.36, 0)));
      if (mk === 'boatW') {
        SB.add(new THREE.CylinderGeometry(0.045, 0.055, 4.6, 6), 'woodDark', new THREE.Matrix4().multiplyMatrices(m, M4(0.4, 2.5, 0)));
        SB.add(new THREE.BoxGeometry(0.05, 1.9, 1.15), 'flag', new THREE.Matrix4().multiplyMatrices(m, M4(0.43, 3.6, 0.6)));
      }
    }
    addCircle(x0 - f.nx * 6, z0 - f.nz * 6, 1.2, 'post');
  }

  // ---------------- build static + instanced
  SB.build(scene, mats, !lowfx, true);
  for (const k of Object.keys(S)) S[k].build(scene);

  // ---------------- sky, clouds, sun
  const sunDir = new THREE.Vector3(0.42, 0.68, 0.46).normalize();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSun: { value: sunDir } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 uSun; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 zen = vec3(0.11, 0.34, 0.72);
        vec3 mid = vec3(0.34, 0.60, 0.90);
        vec3 hor = vec3(0.80, 0.88, 0.95);
        vec3 col = mix(hor, mid, smoothstep(0.0, 0.22, h));
        col = mix(col, zen, smoothstep(0.18, 0.75, h));
        float sd = max(dot(d, uSun), 0.0);
        col += vec3(1.0, 0.86, 0.60) * pow(sd, 220.0) * 2.2;
        col += vec3(1.0, 0.9, 0.72) * pow(sd, 9.0) * 0.28;
        if (d.y < 0.0) col = mix(hor, vec3(0.35, 0.46, 0.42), clamp(-d.y*3.0, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1300, 24, 14), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  scene.add(sky);

  const cloudTex = makeCloudTexture();
  const clouds = [];
  const CR = new RNG(555);
  for (let i = 0; i < 16; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: CR.range(0.7, 0.95), depthWrite: false, fog: false }));
    const s = CR.range(0, len);
    const f = track.frame(s);
    sp.position.set(f.x + CR.range(-260, 260), CR.range(120, 200), f.z + CR.range(-260, 260));
    const sc = CR.range(150, 300);
    sp.scale.set(sc, sc * 0.45, 1);
    scene.add(sp);
    clouds.push({ sp, vx: CR.range(1.2, 2.6), vz: CR.range(0.3, 1.0) });
  }

  const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x5a6a45, 1.35);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.7);
  sun.position.copy(sunDir).multiplyScalar(120);
  sun.target.position.set(0, 0, 0);
  scene.add(sun); scene.add(sun.target);
  if (!lowfx) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera;
    sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.near = 10; sc.far = 320;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.04;
  }
  scene.fog = new THREE.FogExp2(0xc6dbef, lowfx ? 0.0020 : 0.0015);

  // ---------------- birds
  const birds = [];
  {
    const wingMat = new THREE.MeshBasicMaterial({ color: 0x2a2d33, side: THREE.DoubleSide });
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.55, 0, 0.28, -0.25, 0, 0.12], 3));
    wingGeo.computeVertexNormals();
    const f = track.frame(2230);
    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group();
      const wl = new THREE.Mesh(wingGeo, wingMat), wr = new THREE.Mesh(wingGeo, wingMat);
      wr.scale.z = -1;
      g.add(wl); g.add(wr);
      g.scale.setScalar(2.2);
      scene.add(g);
      birds.push({ g, wl, wr, cx: f.x - f.nx * 30 + CR.range(-20, 20), cz: f.z - f.nz * 30 + CR.range(-20, 20), r: CR.range(14, 46), h: CR.range(18, 34), sp: CR.range(0.12, 0.22) * CR.sign(), ph: CR.range(0, TAU) });
    }
  }

  // ---------------- particles
  const MAXP = lowfx ? 140 : 300;
  const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3), pSize = new Float32Array(MAXP), pAlpha = new Float32Array(MAXP);
  const parts = [];
  for (let i = 0; i < MAXP; i++) { parts.push({ life: 0, max: 1, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, size: 1, r: 1, g: 1, b: 1, grav: 0, drag: 1 }); pPos[i * 3 + 1] = -999; }
  let pHead = 0;
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));
  pGeo.setAttribute('aAlpha', new THREE.BufferAttribute(pAlpha, 1));
  const pMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uMap: { value: makeSoftParticleTexture() }, uScale: { value: 600 } },
    vertexShader: `attribute float aSize; attribute float aAlpha; varying vec3 vC; varying float vA; uniform float uScale;
      void main(){ vC = color; vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aSize * uScale / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D uMap; varying vec3 vC; varying float vA;
      void main(){
        vec4 t = texture2D(uMap, gl_PointCoord);
        gl_FragColor = vec4(vC, t.a * vA);
        if (gl_FragColor.a < 0.01) discard;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    vertexColors: true,
  });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false; points.renderOrder = 5;
  scene.add(points);
  function emit(x, y, z, n, o = {}) {
    const c = o.color || [0.8, 0.72, 0.58];
    for (let k = 0; k < n; k++) {
      const p = parts[pHead]; pHead = (pHead + 1) % MAXP;
      const sp = o.spread ?? 1.2;
      p.life = p.max = (o.life ?? 0.8) * rng.range(0.6, 1.25);
      p.x = x + rng.range(-1, 1) * (o.jitter ?? 0.3);
      p.y = y + rng.range(-0.5, 1.5) * (o.jitterY ?? 0.2);
      p.z = z + rng.range(-1, 1) * (o.jitter ?? 0.3);
      p.vx = (o.vx ?? 0) + rng.range(-1, 1) * sp;
      p.vy = (o.vy ?? 1.0) + rng.range(-0.3, 1) * (o.up ?? 1.0);
      p.vz = (o.vz ?? 0) + rng.range(-1, 1) * sp;
      p.size = (o.size ?? 0.5) * rng.range(0.6, 1.5);
      const cc = o.colorVar ? [c[0] * (0.7 + rng.next() * 0.5), c[1] * (0.7 + rng.next() * 0.5), c[2] * (0.7 + rng.next() * 0.5)] : c;
      p.r = cc[0]; p.g = cc[1]; p.b = cc[2];
      p.grav = o.grav ?? 0; p.drag = o.drag ?? 1.6;
    }
  }
  function updateParticles(dt) {
    for (let i = 0; i < MAXP; i++) {
      const p = parts[i];
      if (p.life > 0) {
        p.life -= dt;
        p.vy -= p.grav * dt;
        const d = Math.exp(-p.drag * dt);
        p.vx *= d; p.vz *= d; if (p.grav === 0) p.vy *= d;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        pAlpha[i] = Math.max(0, Math.min(1, (p.life / p.max) * 1.6)) * 0.85;
        pSize[i] = p.size * (1.6 - 0.6 * (p.life / p.max));
        pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.y; pPos[i * 3 + 2] = p.z;
        pCol[i * 3] = p.r; pCol[i * 3 + 1] = p.g; pCol[i * 3 + 2] = p.b;
      } else if (pAlpha[i] !== 0) { pAlpha[i] = 0; pPos[i * 3 + 1] = -999; }
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;
    pGeo.attributes.aSize.needsUpdate = true;
    pGeo.attributes.aAlpha.needsUpdate = true;
  }

  // ---------------- update
  let time = 0;
  function update(dt, camPos) {
    time += dt; uTime.value = time;
    if (camPos) {
      sky.position.set(camPos.x, 0, camPos.z);
      sun.position.set(camPos.x + sunDir.x * 110, camPos.y + sunDir.y * 110, camPos.z + sunDir.z * 110);
      sun.target.position.set(camPos.x + Math.cos(0), camPos.y, camPos.z);
      sun.target.updateMatrixWorld();
    }
    for (const c of clouds) { c.sp.position.x += c.vx * dt; c.sp.position.z += c.vz * dt; }
    for (const b of birds) {
      b.ph += b.sp * dt;
      const x = b.cx + Math.cos(b.ph) * b.r, z = b.cz + Math.sin(b.ph) * b.r;
      b.g.position.set(x, b.h + Math.sin(b.ph * 2.3) * 2.2, z);
      b.g.rotation.y = -b.ph + (b.sp > 0 ? 0 : Math.PI) + Math.PI / 2;
      const fl = Math.sin(time * 7 + b.ph * 5) * 0.55;
      b.wl.rotation.x = -fl; b.wr.rotation.x = fl;
    }
    updateParticles(dt);
  }

  return {
    lakeLevel, terrainY, isWater, query, breakCollider, emit, update, colliders, sky, sun, hemi, sunDir,
    spawnPoint(s, t) {
      const f = track.frame(s);
      return { x: f.x + f.nx * t, y: terrainY(s, t), z: f.z + f.nz * t, f };
    },
  };
}
