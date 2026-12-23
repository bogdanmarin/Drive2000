// Route 2000 — scenery: trees, buildings, props, grass, wildlife, sky
import * as THREE from 'three';
import { clamp, lerp, smoothstep, TAU, makeRng, noise2, fbm } from './util.js';
import { terrainBase, WATER_LEVEL, isLakeWater, ROAD_HALF, SHOULDER_HALF } from './track.js';

// ---------------------------------------------------------------------------
// Shared geometry helpers
// ---------------------------------------------------------------------------
function mergeGeoms(list) {
  // minimal non-indexed merge (position/normal/uv/color)
  let vCount = 0;
  const geos = list.map((g) => {
    const ng = g.index ? g.toNonIndexed() : g;
    vCount += ng.attributes.position.count;
    return ng;
  });
  const pos = new Float32Array(vCount * 3);
  const nor = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  let o = 0;
  for (const g of geos) {
    const p = g.attributes.position.array;
    const n = g.attributes.normal.array;
    const u = g.attributes.uv ? g.attributes.uv.array : null;
    pos.set(p, o * 3);
    nor.set(n, o * 3);
    if (u) uv.set(u, o * 2);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

function jitterGeom(geo, amt, rng) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i,
      p.getX(i) + (rng() - 0.5) * amt,
      p.getY(i) + (rng() - 0.5) * amt,
      p.getZ(i) + (rng() - 0.5) * amt);
  }
  geo.computeVertexNormals();
  return geo;
}

function leafTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3e6b2c';
  ctx.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * 64, y = Math.random() * 64;
    const g = 70 + Math.random() * 80;
    ctx.fillStyle = `rgb(${g * 0.55 | 0},${g | 0},${g * 0.35 | 0})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 2 + Math.random() * 3, 1 + Math.random() * 2, Math.random() * 3, 0, TAU);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function barkTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#5b4531';
  ctx.fillRect(0, 0, 32, 64);
  for (let i = 0; i < 90; i++) {
    const y = Math.random() * 64;
    ctx.fillStyle = `rgba(${40 + Math.random() * 50 | 0},${28 + Math.random() * 34 | 0},${18 + Math.random() * 22 | 0},0.8)`;
    ctx.fillRect(Math.random() * 32, y, 2 + Math.random() * 6, 1 + Math.random() * 4);
  }
  return new THREE.CanvasTexture(c);
}

function plasterTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e6dcc6';
  ctx.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 380; i++) {
    const g = 200 + Math.random() * 40;
    ctx.fillStyle = `rgba(${g | 0},${g - 12 | 0},${g - 34 | 0},0.5)`;
    ctx.fillRect(Math.random() * 64, Math.random() * 64, 2 + Math.random() * 5, 2 + Math.random() * 5);
  }
  return new THREE.CanvasTexture(c);
}

function stoneTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8c8578';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const g = 110 + Math.random() * 50;
      ctx.fillStyle = `rgb(${g | 0},${g - 6 | 0},${g - 18 | 0})`;
      ctx.fillRect(x * 8 + (y % 2) * 3, y * 8, 7, 7);
    }
  }
  return new THREE.CanvasTexture(c);
}

// ---------------------------------------------------------------------------
// Wind-sway shader injection for instanced foliage / grass
// ---------------------------------------------------------------------------
const windUniforms = { uTime: { value: 0 }, uWind: { value: 0.22 } };

function addWind(material, strength = 1.0, heightRef = 1.0) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWind = windUniforms.uWind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform float uWind;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          #ifdef USE_INSTANCING
            vec3 wp = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          #else
            vec3 wp = vec3(0.0);
          #endif
          float ph = wp.x * 0.19 + wp.z * 0.23;
          float sway = sin(uTime * 1.7 + ph) * 0.6 + sin(uTime * 2.9 + ph * 1.7) * 0.4;
          float hf = clamp(transformed.y / ${heightRef.toFixed(2)}, 0.0, 2.5);
          transformed.x += sway * uWind * hf * ${strength.toFixed(2)};
          transformed.z += sway * uWind * hf * ${strength.toFixed(2)} * 0.55;
        }`);
  };
  material.customProgramCacheKey = () => `wind-${strength}-${heightRef}`;
  return material;
}

// ---------------------------------------------------------------------------
// Tree builders
// ---------------------------------------------------------------------------
function coniferGeoms(rng) {
  const trunk = new THREE.CylinderGeometry(0.22, 0.34, 3.2, 6);
  trunk.translate(0, 1.6, 0);
  const layers = [];
  const h = 9 + rng() * 5;
  const base = 2.2 + rng() * 1.1;
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    const r = base * (1 - t * 0.72) * (0.85 + rng() * 0.3);
    const ch = h * 0.34;
    const cone = new THREE.ConeGeometry(r, ch, 7, 1);
    cone.translate(0, 2.4 + t * (h - 3.0) + ch * 0.42, 0);
    jitterGeom(cone, 0.22, rng);
    layers.push(cone);
  }
  return { trunk: mergeGeoms([trunk]), foliage: mergeGeoms(layers), height: h };
}

function broadleafGeoms(rng) {
  const trunk = new THREE.CylinderGeometry(0.26, 0.42, 4.2, 6);
  trunk.translate(0, 2.1, 0);
  const blobs = [];
  const cy = 4.6 + rng() * 1.4;
  for (let i = 0; i < 3; i++) {
    const s = new THREE.IcosahedronGeometry(2.1 + rng() * 1.5, 1);
    s.scale(1, 0.78, 1);
    s.translate((rng() - 0.5) * 2.6, cy + (rng() - 0.5) * 1.8, (rng() - 0.5) * 2.6);
    jitterGeom(s, 0.5, rng);
    blobs.push(s);
  }
  return { trunk: mergeGeoms([trunk]), foliage: mergeGeoms(blobs), height: cy + 3 };
}

function bushGeom(rng) {
  const g = new THREE.IcosahedronGeometry(1.15 + rng() * 0.7, 1);
  g.scale(1, 0.72, 1);
  g.translate(0, 0.85, 0);
  jitterGeom(g, 0.35, rng);
  return g;
}

// ---------------------------------------------------------------------------
// Buildings (half-timbered Normandie style)
// ---------------------------------------------------------------------------
function makeHouse(opts) {
  const { w = 9, d = 7, h = 4.2, rng, plaster, timber, roofMat, glassMat, trimMat } = opts;
  const g = new THREE.Group();

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plaster);
  body.position.y = h / 2;
  body.castShadow = true; body.receiveShadow = true;
  g.add(body);

  // timber frame
  const t = 0.17;
  const post = (x, y, z, sx, sy, sz) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), timber);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
  };
  const faces = [
    { n: [0, 0, 1], w: w, off: d / 2 + 0.02 },
    { n: [0, 0, -1], w: w, off: d / 2 + 0.02 },
    { n: [1, 0, 0], w: d, off: w / 2 + 0.02 },
    { n: [-1, 0, 0], w: d, off: w / 2 + 0.02 },
  ];
  for (const f of faces) {
    const horiz = f.n[0] === 0;
    const len = f.w;
    // sill, top plate, mid rail
    for (const yy of [0.25, h * 0.55, h - 0.25]) {
      if (horiz) post(0, yy, f.n[2] * f.off, len, t, t);
      else post(f.n[0] * f.off, yy, 0, t, t, len);
    }
    // studs
    const studs = Math.max(2, Math.round(len / 2.4));
    for (let i = 0; i <= studs; i++) {
      const p = -len / 2 + (len / studs) * i;
      if (horiz) post(p, h / 2, f.n[2] * f.off, t, h, t);
      else post(f.n[0] * f.off, h / 2, p, t, h, t);
    }
    // diagonal braces
    for (let i = 0; i < studs; i++) {
      const p0 = -len / 2 + (len / studs) * i + 0.4;
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.16, h * 0.62, 0.12), timber);
      if (horiz) {
        brace.position.set(p0 + 0.8, h * 0.55, f.n[2] * (f.off + 0.02));
        brace.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.42;
      } else {
        brace.position.set(f.n[0] * (f.off + 0.02), h * 0.55, p0 + 0.8);
        brace.rotation.set(0, Math.PI / 2, 0);
        brace.rotation.y = Math.PI / 2;
        brace.rotation.x = (i % 2 === 0 ? 1 : -1) * 0.42;
      }
      brace.castShadow = true;
      g.add(brace);
    }
  }

  // windows
  const winRows = h > 4 ? 2 : 1;
  for (const f of [{ z: d / 2 + 0.05, x: 0, rot: 0 }, { z: -d / 2 - 0.05, x: 0, rot: Math.PI }]) {
    for (let r = 0; r < winRows; r++) {
      const nWin = Math.max(1, Math.round(w / 3.2));
      for (let i = 0; i < nWin; i++) {
        const wx = -w / 2 + w / (nWin + 1) * (i + 1);
        const wy = 1.15 + r * 1.85;
        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.35, 0.12), trimMat);
        frame.position.set(wx, wy, f.z);
        g.add(frame);
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.12, 0.06), glassMat);
        glass.position.set(wx, wy, f.z + (f.z > 0 ? 0.07 : -0.07));
        g.add(glass);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.12, 0.08), trimMat);
        bar.position.set(wx, wy, f.z + (f.z > 0 ? 0.1 : -0.1));
        g.add(bar);
      }
    }
    // door
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.05, 0.14), trimMat);
    door.position.set(w * 0.22, 1.03, f.z);
    g.add(door);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), trimMat);
    knob.position.set(w * 0.22 + 0.36, 1.05, f.z + (f.z > 0 ? 0.12 : -0.12));
    g.add(knob);
  }

  // roof: steep prism
  const roofH = h * (0.72 + rng() * 0.25);
  const over = 0.75;
  const roofGeo = new THREE.CylinderGeometry(0.001, 1, 1, 3, 1, false);
  // build a proper prism from scratch
  const hw = w / 2 + over, hd = d / 2 + over;
  const rh = roofH;
  const verts = [
    // front slope
    -hw, 0, hd, hw, 0, hd, 0, rh, hd * 0.86,
    -hw, 0, hd, 0, rh, hd * 0.86, -hw, 0, hd,
    // back slope
    hw, 0, -hd, -hw, 0, -hd, 0, rh, -hd * 0.86,
    hw, 0, -hd, 0, rh, -hd * 0.86, hw, 0, -hd,
    // right gable
    hw, 0, hd, hw, 0, -hd, 0, rh, hd * 0.86,
    hw, 0, -hd, 0, rh, -hd * 0.86, 0, rh, hd * 0.86,
    // left gable
    -hw, 0, -hd, -hw, 0, hd, 0, rh, -hd * 0.86,
    -hw, 0, hd, 0, rh, hd * 0.86, 0, rh, -hd * 0.86,
  ];
  const roofIdx = [];
  for (let i = 0; i < 12; i++) roofIdx.push(i * 3, i * 3 + 1, i * 3 + 2);
  const roofBuf = new THREE.BufferGeometry();
  roofBuf.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  roofBuf.setIndex(roofIdx);
  roofBuf.computeVertexNormals();
  const roof = new THREE.Mesh(roofBuf, roofMat);
  roof.position.y = h - 0.06;
  roof.castShadow = true;
  g.add(roof);

  // chimney
  const chim = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.6, 0.85), roofMat);
  chim.position.set(w * 0.22, h + roofH * 0.42, 0);
  chim.castShadow = true;
  g.add(chim);

  // gable infill (plaster triangle ends)
  for (const s of [-1, 1]) {
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([
      -hw + 0.1, 0, 0, hw - 0.1, 0, 0, 0, rh - 0.12, 0,
    ], 3));
    tri.setIndex([0, 1, 2]);
    tri.computeVertexNormals();
    const m = new THREE.Mesh(tri, plaster);
    m.position.y = h - 0.04;
    m.position.x = s * 0.02;
    m.rotation.y = s > 0 ? 0 : Math.PI;
    // place at gable ends
    m.position.set(0, h - 0.04, s * (d / 2 - 0.02));
    if (s < 0) m.rotation.y = Math.PI;
    g.add(m);
  }

  return g;
}

function makeChurch(mats) {
  const g = new THREE.Group();
  const { plaster, timber, roofMat, glassMat, trimMat, stone } = mats;
  const nave = new THREE.Mesh(new THREE.BoxGeometry(9, 7, 15), plaster);
  nave.position.y = 3.5;
  nave.castShadow = true;
  g.add(nave);
  // nave roof
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.001, 6.4, 4.2, 3), roofMat);
  roof.scale.set(1, 1, 1.35);
  roof.rotation.y = Math.PI / 2;
  roof.rotation.z = 0;
  roof.position.set(0, 8.6, 0);
  // custom prism instead
  const hw = 5.4, hd = 8.4, rh = 4.4;
  const verts = [
    -hw, 0, hd, hw, 0, hd, 0, rh, 0,
    hw, 0, hd, hw, 0, -hd, 0, rh, 0,
    hw, 0, -hd, -hw, 0, -hd, 0, rh, 0,
    -hw, 0, -hd, -hw, 0, hd, 0, rh, 0,
    -hw, 0, hd, -hw, 0, -hd, hw, 0, hd,
    hw, 0, -hd, hw, 0, hd, -hw, 0, -hd,
  ];
  const idx = [];
  for (let i = 0; i < 8; i++) idx.push(i * 3, i * 3 + 1, i * 3 + 2);
  const buf = new THREE.BufferGeometry();
  buf.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  buf.setIndex(idx);
  buf.computeVertexNormals();
  const roofMesh = new THREE.Mesh(buf, roofMat);
  roofMesh.position.y = 6.9;
  roofMesh.castShadow = true;
  g.add(roofMesh);

  // tower
  const tower = new THREE.Mesh(new THREE.BoxGeometry(5.2, 17, 5.2), plaster);
  tower.position.set(0, 8.5, 9.2);
  tower.castShadow = true;
  g.add(tower);
  const bell = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.2, 0.3), glassMat);
  bell.position.set(0, 15.2, 11.75);
  g.add(bell);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(3.7, 11, 4), roofMat);
  spire.position.set(0, 22.5, 9.2);
  spire.rotation.y = Math.PI / 4;
  spire.castShadow = true;
  g.add(spire);
  const cross = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.5, 0.16), trimMat);
  cross.position.set(0, 28.6, 9.2);
  g.add(cross);
  const crossB = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.16, 0.16), trimMat);
  crossB.position.set(0, 28.85, 9.2);
  g.add(crossB);

  // windows
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.6, 1.1), glassMat);
      w.position.set(s * 4.55, 3.6, -5 + i * 5);
      g.add(w);
    }
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.0, 2.0), timber);
  door.position.set(0, 1.5, 11.8);
  g.add(door);

  return g;
}

function makeBarn(mats) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(14, 6, 9), mats.timber);
  body.position.y = 3;
  body.castShadow = true;
  g.add(body);
  const hw = 7.8, hd = 5.2, rh = 3.6;
  const verts = [
    -hw, 0, hd, hw, 0, hd, 0, rh, 0,
    hw, 0, hd, hw, 0, -hd, 0, rh, 0,
    hw, 0, -hd, -hw, 0, -hd, 0, rh, 0,
    -hw, 0, -hd, -hw, 0, hd, 0, rh, 0,
    -hw, 0, hd, -hw, 0, -hd, hw, 0, hd,
    hw, 0, -hd, hw, 0, hd, -hw, 0, -hd,
  ];
  const idx = [];
  for (let i = 0; i < 8; i++) idx.push(i * 3, i * 3 + 1, i * 3 + 2);
  const buf = new THREE.BufferGeometry();
  buf.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  buf.setIndex(idx);
  buf.computeVertexNormals();
  const roof = new THREE.Mesh(buf, mats.roof);
  roof.position.y = 5.9;
  roof.castShadow = true;
  g.add(roof);
  const opening = new THREE.Mesh(new THREE.BoxGeometry(5.2, 4.4, 0.3), mats.dark);
  opening.position.set(0, 2.2, 4.6);
  g.add(opening);
  return g;
}

function makeSilo(mats) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 11, 12), mats.stone);
  body.position.y = 5.5;
  body.castShadow = true;
  g.add(body);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.7, 12, 8, 0, TAU, 0, Math.PI / 2), mats.roof);
  dome.position.y = 11;
  dome.castShadow = true;
  g.add(dome);
  return g;
}

// ---------------------------------------------------------------------------
// Main world builder
// ---------------------------------------------------------------------------
export function buildWorld(course, opts = {}) {
  const low = !!opts.low;
  const rng = makeRng(20000123);
  const group = new THREE.Group();
  const colliders = [];
  const animated = { grass: [], birds: [], clouds: [], flags: [], breakables: [] };

  const leafTex = leafTexture();
  const barkTex = barkTexture();
  const plasterTex = plasterTexture();
  const stoneTex = stoneTexture();

  const mats = {
    conifer: addWind(new THREE.MeshLambertMaterial({ color: 0x2e5c2a, map: leafTex }), 0.55, 7.5),
    coniferDark: addWind(new THREE.MeshLambertMaterial({ color: 0x24491f, map: leafTex }), 0.5, 7.5),
    broadleaf: addWind(new THREE.MeshLambertMaterial({ color: 0x4c7a30, map: leafTex }), 0.75, 5.5),
    bush: addWind(new THREE.MeshLambertMaterial({ color: 0x4e7a2e, map: leafTex }), 0.7, 1.2),
    hedge: addWind(new THREE.MeshLambertMaterial({ color: 0x3f6b2a, map: leafTex }), 0.35, 1.4),
    trunk: new THREE.MeshLambertMaterial({ color: 0x6b5138, map: barkTex }),
    plaster: new THREE.MeshLambertMaterial({ color: 0xe8dcc2, map: plasterTex }),
    timber: new THREE.MeshLambertMaterial({ color: 0x5c3d24 }),
    roof: new THREE.MeshLambertMaterial({ color: 0x6d3f2c }),
    roofSlate: new THREE.MeshLambertMaterial({ color: 0x4a5158 }),
    glass: new THREE.MeshPhongMaterial({ color: 0x87a7bb, shininess: 80, specular: 0x99bbdd, transparent: true, opacity: 0.72 }),
    trim: new THREE.MeshLambertMaterial({ color: 0xf0e8d6 }),
    stone: new THREE.MeshLambertMaterial({ color: 0x93897a, map: stoneTex }),
    dark: new THREE.MeshLambertMaterial({ color: 0x241c16 }),
    metal: new THREE.MeshLambertMaterial({ color: 0x8b8f94 }),
    wood: new THREE.MeshLambertMaterial({ color: 0x7a5636 }),
    hay: new THREE.MeshLambertMaterial({ color: 0xc8a548 }),
    rock: new THREE.MeshLambertMaterial({ color: 0x776e63, map: stoneTex }),
    white: new THREE.MeshLambertMaterial({ color: 0xf2f0ea }),
    red: new THREE.MeshLambertMaterial({ color: 0xb03426 }),
    reed: addWind(new THREE.MeshLambertMaterial({ color: 0x7d8f42 }), 0.9, 1.6),
    grassBlade: addWind(new THREE.MeshLambertMaterial({
      color: 0x6f9a3e, side: THREE.DoubleSide,
    }), 1.15, 0.7),
  };

  // ------- helpers -------
  const addCollider = (c) => { colliders.push(c); return c; };

  const placeOnGround = (obj, x, z, yaw = 0, yOff = 0) => {
    obj.position.set(x, course.heightAt(x, z) + yOff, z);
    obj.rotation.y = yaw;
    group.add(obj);
    return obj;
  };

  const distToRoad = (x, z) => course.lateral(x, z).dist;

  // ------- TREE PLACEMENT -------
  const conifers = [coniferGeoms(rng), coniferGeoms(rng), coniferGeoms(rng)];
  const broadleaves = [broadleafGeoms(rng), broadleafGeoms(rng)];
  const bushGeoms = [bushGeom(rng), bushGeom(rng)];

  const treeInstances = []; // {type, x, z, s, yaw}
  const treeCount = low ? 260 : 1150;
  let attempts = 0;
  while (treeInstances.length < treeCount && attempts < treeCount * 12) {
    attempts++;
    // pick a random point along the course, offset laterally
    const d = rng() * course.length;
    const f = course.frameAt(d);
    const side = rng() < 0.5 ? -1 : 1;
    const prog = d / course.length;
    let off = 11 + Math.pow(rng(), 1.7) * 120;
    // density by region
    let density = 0.55;
    if (prog < 0.2) density = 1.0;            // forest
    else if (prog < 0.36) density = 0.32;     // farmland
    else if (prog < 0.5) density = 0.42;      // village
    else if (prog < 0.62) density = 0.62;     // hills
    else if (prog < 0.76) density = 0.42;     // gorge
    else density = 0.5;                       // lake
    if (rng() > density) continue;

    const x = f.pos.x + f.right.x * side * off + (rng() - 0.5) * 12;
    const z = f.pos.z + f.right.z * side * off + (rng() - 0.5) * 12;
    if (isLakeWater(x, z)) continue;
    const y = course.heightAt(x, z);
    if (y < WATER_LEVEL + 0.6) continue;

    // tree type by region
    let type = 0; // 0 conifer, 1 broadleaf
    if (prog < 0.2) type = rng() < 0.68 ? 0 : 1;
    else if (prog > 0.6 && prog < 0.76) type = rng() < 0.55 ? 0 : 1;
    else type = rng() < 0.25 ? 0 : 1;

    treeInstances.push({
      type, variant: (rng() * 3) | 0, x, z, y,
      s: 0.82 + rng() * 0.55, yaw: rng() * TAU,
      dark: rng() < 0.32,
    });
    addCollider({
      x, z, y, r: 0.75, kind: 'solid', h: 4, name: 'tree',
    });
  }

  // instanced meshes
  const trunkGeo = mergeGeoms([conifers[0].trunk, broadleaves[0].trunk]);
  const dummy = new THREE.Object3D();

  function makeInstanced(geo, mat, list, filter, place) {
    const items = list.filter(filter);
    if (!items.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    im.castShadow = !low;
    im.receiveShadow = false;
    for (let i = 0; i < items.length; i++) {
      place(items[i], dummy);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
    return im;
  }

  // conifer foliage (2 colour variants)
  const confList = treeInstances.filter((t) => t.type === 0);
  const broadList = treeInstances.filter((t) => t.type === 1);

  const confGeo = mergeGeoms(conifers.map((c) => c.foliage));
  const broadGeo = mergeGeoms(broadleaves.map((b) => b.foliage));
  const trunkGeoC = conifers[0].trunk;
  const trunkGeoB = broadleaves[0].trunk;

  makeInstanced(confGeo, mats.conifer, confList, (t) => !t.dark, (t, o) => {
    o.position.set(t.x, t.y, t.z);
    o.rotation.set(0, t.yaw, 0);
    o.scale.setScalar(t.s);
  });
  makeInstanced(confGeo, mats.coniferDark, confList, (t) => t.dark, (t, o) => {
    o.position.set(t.x, t.y, t.z);
    o.rotation.set(0, t.yaw, 0);
    o.scale.setScalar(t.s);
  });
  makeInstanced(trunkGeoC, mats.trunk, confList, () => true, (t, o) => {
    o.position.set(t.x, t.y, t.z);
    o.rotation.set(0, t.yaw, 0);
    o.scale.setScalar(t.s);
  });
  makeInstanced(broadGeo, mats.broadleaf, broadList, () => true, (t, o) => {
    o.position.set(t.x, t.y, t.z);
    o.rotation.set(0, t.yaw, 0);
    o.scale.setScalar(t.s);
  });
  makeInstanced(trunkGeoB, mats.trunk, broadList, () => true, (t, o) => {
    o.position.set(t.x, t.y, t.z);
    o.rotation.set(0, t.yaw, 0);
    o.scale.setScalar(t.s);
  });

  // ------- BUSHES -------
  const bushList = [];
  const bushTarget = low ? 150 : 620;
  attempts = 0;
  while (bushList.length < bushTarget && attempts < bushTarget * 10) {
    attempts++;
    const d = rng() * course.length;
    const f = course.frameAt(d);
    const side = rng() < 0.5 ? -1 : 1;
    const off = 7.5 + Math.pow(rng(), 1.5) * 46;
    const x = f.pos.x + f.right.x * side * off + (rng() - 0.5) * 10;
    const z = f.pos.z + f.right.z * side * off + (rng() - 0.5) * 10;
    if (isLakeWater(x, z)) continue;
    const y = course.heightAt(x, z);
    if (y < WATER_LEVEL + 0.3) continue;
    bushList.push({ x, y, z, s: 0.7 + rng() * 1.1, yaw: rng() * TAU, v: (rng() * 2) | 0 });
    addCollider({ x, z, y, r: 1.0, kind: 'foliage', h: 1.4, name: 'bush' });
  }
  const bushGeoAll = mergeGeoms(bushGeoms);
  makeInstanced(bushGeoAll, mats.bush, bushList, () => true, (b, o) => {
    o.position.set(b.x, b.y, b.z);
    o.rotation.set(0, b.yaw, 0);
    o.scale.setScalar(b.s);
  });

  // ------- HEDGEROWS (farmland) -------
  const hedgeRows = [];
  for (let i = 0; i < (low ? 26 : 52); i++) {
    const d = 0.16 * course.length + rng() * 0.24 * course.length;
    const f = course.frameAt(d);
    const side = rng() < 0.5 ? -1 : 1;
    const off = 16 + rng() * 70;
    const x0 = f.pos.x + f.right.x * side * off;
    const z0 = f.pos.z + f.right.z * side * off;
    const ang = Math.atan2(f.tan.x, f.tan.z) + (rng() - 0.5) * 1.4;
    const len = 26 + rng() * 40;
    const segs = Math.round(len / 3.2);
    for (let s = 0; s < segs; s++) {
      const x = x0 + Math.sin(ang) * s * 3.2;
      const z = z0 + Math.cos(ang) * s * 3.2;
      if (isLakeWater(x, z)) continue;
      if (distToRoad(x, z) < 9) continue;
      const y = course.heightAt(x, z);
      hedgeRows.push({ x, y, z, s: 1, yaw: ang, h: 1.6 + rng() * 1.1 });
      if (s % 3 === 0) addCollider({ x, z, y, r: 1.5, kind: 'foliage', h: 2, name: 'hedge' });
    }
  }
  const hedgeGeo = new THREE.BoxGeometry(3.4, 2.1, 1.5);
  hedgeGeo.translate(0, 1.05, 0);
  jitterGeom(hedgeGeo, 0.22, rng);
  makeInstanced(hedgeGeo, mats.hedge, hedgeRows, () => true, (h, o) => {
    o.position.set(h.x, h.y, h.z);
    o.rotation.set(0, h.yaw, 0);
    o.scale.set(1, h.h / 2.1, 1);
  });

  // ------- ROCKS / BOULDERS -------
  const rocks = [];
  const rockTarget = low ? 60 : 210;
  attempts = 0;
  while (rocks.length < rockTarget && attempts < rockTarget * 12) {
    attempts++;
    const d = rng() * course.length;
    const prog = d / course.length;
    const f = course.frameAt(d);
    const side = rng() < 0.5 ? -1 : 1;
    const gorge = prog > 0.56 && prog < 0.78;
    const off = gorge ? 8 + rng() * 42 : 12 + rng() * 120;
    const x = f.pos.x + f.right.x * side * off + (rng() - 0.5) * 16;
    const z = f.pos.z + f.right.z * side * off + (rng() - 0.5) * 16;
    if (isLakeWater(x, z)) continue;
    const y = course.heightAt(x, z);
    const s = gorge ? 1.1 + rng() * 2.6 : 0.5 + rng() * 1.5;
    rocks.push({ x, y, z, s, yaw: rng() * TAU, v: (rng() * 3) | 0 });
    if (s > 0.8) addCollider({ x, z, y: y + s * 0.5, r: s * 0.95, kind: 'solid', h: s, name: 'rock' });
  }
  const rockGeoms = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    jitterGeom(g, 0.36, rng);
    g.scale(1, 0.72 + rng() * 0.3, 0.9);
    g.translate(0, 0.55, 0);
    rockGeoms.push(g);
  }
  const rockGeoAll = mergeGeoms(rockGeoms);
  makeInstanced(rockGeoAll, mats.rock, rocks, () => true, (r, o) => {
    o.position.set(r.x, r.y, r.z);
    o.rotation.set(0, r.yaw, 0);
    o.scale.setScalar(r.s);
  });

  // ------- GRASS BLADES -------
  const bladeGeo = new THREE.PlaneGeometry(0.55, 1.0, 1, 3);
  bladeGeo.translate(0, 0.5, 0);
  const grassList = [];
  const grassTarget = low ? 380 : 4200;
  attempts = 0;
  while (grassList.length < grassTarget && attempts < grassTarget * 8) {
    attempts++;
    const d = rng() * course.length;
    const f = course.frameAt(d);
    const side = rng() < 0.5 ? -1 : 1;
    const off = SHOULDER_HALF + 1.2 + Math.pow(rng(), 1.35) * 34;
    const x = f.pos.x + f.right.x * side * off + (rng() - 0.5) * 8;
    const z = f.pos.z + f.right.z * side * off + (rng() - 0.5) * 8;
    if (isLakeWater(x, z)) continue;
    const y = course.heightAt(x, z);
    if (y < WATER_LEVEL + 0.15) continue;
    grassList.push({ x, y, z, s: 0.6 + rng() * 1.25, yaw: rng() * TAU });
  }
  makeInstanced(bladeGeo, mats.grassBlade, grassList, () => true, (b, o) => {
    o.position.set(b.x, b.y, b.z);
    o.rotation.set(0, b.yaw, 0);
    o.scale.set(b.s, b.s * (0.85 + b.s * 0.4), b.s);
  });

  // ------- REEDS at lake -------
  const reedList = [];
  for (let i = 0; i < (low ? 110 : 620); i++) {
    const ang = rng() * TAU;
    const rr = 0.92 + rng() * 0.22;
    const x = 2560 + Math.cos(ang) * 470 * rr;
    const z = 470 + Math.sin(ang) * 360 * rr;
    const y = course.heightAt(x, z);
    if (y < WATER_LEVEL - 1.2 || y > WATER_LEVEL + 1.6) continue;
    reedList.push({ x, y: Math.max(y, WATER_LEVEL - 0.4), z, s: 0.8 + rng() * 1.3, yaw: rng() * TAU });
  }
  const reedGeo = new THREE.PlaneGeometry(0.22, 2.6, 1, 3);
  reedGeo.translate(0, 1.3, 0);
  makeInstanced(reedGeo, mats.reed, reedList, () => true, (b, o) => {
    o.position.set(b.x, b.y, b.z);
    o.rotation.set(0, b.yaw, 0);
    o.scale.setScalar(b.s);
  });

  // ------- BUILDINGS -------
  const buildingBoxes = [];
  function addBuilding(mesh, x, z, yaw, hx, hz, height) {
    placeOnGround(mesh, x, z, yaw, -0.05);
    addCollider({
      x, z, y: course.heightAt(x, z) + height * 0.5, r: Math.max(hx, hz) * 1.05,
      kind: 'solid', h: height, name: 'building',
    });
    buildingBoxes.push({ x, z, hx, hz, yaw, height });
    return mesh;
  }

  // Village cluster — placed along the village section of the course
  const villageD = 0.345 * course.length;
  for (let i = 0; i < 12; i++) {
    const d = villageD + (i - 5) * 34 + (rng() - 0.5) * 12;
    const f = course.frameAt(clamp(d, 0, course.length));
    const side = i % 2 === 0 ? -1 : 1;
    const off = 13.5 + rng() * 7;
    const x = f.pos.x + f.right.x * side * off;
    const z = f.pos.z + f.right.z * side * off;
    const yaw = Math.atan2(f.tan.x, f.tan.z) + (side > 0 ? Math.PI : 0) + (rng() - 0.5) * 0.25;
    const house = makeHouse({
      w: 8 + rng() * 4, d: 6.5 + rng() * 3, h: 3.9 + rng() * 1.2, rng,
      plaster: mats.plaster, timber: mats.timber, roofMat: rng() < 0.4 ? mats.roofSlate : mats.roof,
      glassMat: mats.glass, trimMat: mats.trim,
    });
    addBuilding(house, x, z, yaw, 5, 4.5, 6.5);
    // garden fence
    if (rng() < 0.7) {
      for (let k = 0; k < 6; k++) {
        const fx = x + Math.sin(yaw + Math.PI / 2) * (k - 3) * 2.6;
        const fz = z + Math.cos(yaw + Math.PI / 2) * (k - 3) * 2.6;
        if (distToRoad(fx, fz) < 7) continue;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.12), mats.wood);
        placeOnGround(post, fx, fz, yaw);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.1, 0.07), mats.wood);
        placeOnGround(rail, fx, fz, yaw + Math.PI / 2, 0.72);
        if (k % 3 === 0) {
          addCollider({ x: fx, z: fz, y: course.heightAt(fx, fz), r: 0.35, kind: 'breakable', h: 1.1, name: 'fence', mesh: post });
        }
      }
    }
  }

  // Church
  {
    const f = course.frameAt(villageD + 42);
    const side = -1;
    const off = 26;
    const x = f.pos.x + f.right.x * side * off;
    const z = f.pos.z + f.right.z * side * off;
    const yaw = Math.atan2(f.tan.x, f.tan.z);
    const church = makeChurch(mats);
    addBuilding(church, x, z, yaw, 8, 11, 28);
  }

  // Barns + silos in farmland
  for (let i = 0; i < 5; i++) {
    const d = 0.2 * course.length + i * 92 + rng() * 30;
    const f = course.frameAt(d);
    const side = rng() < 0.5 ? -1 : 1;
    const off = 34 + rng() * 60;
    const x = f.pos.x + f.right.x * side * off;
    const z = f.pos.z + f.right.z * side * off;
    const yaw = Math.atan2(f.tan.x, f.tan.z) + (rng() - 0.5) * 0.8;
    addBuilding(makeBarn(mats), x, z, yaw, 8, 5.5, 9);
    if (rng() < 0.65) {
      const sx = x + Math.sin(yaw) * 14, sz = z + Math.cos(yaw) * 14;
      addBuilding(makeSilo(mats), sx, sz, yaw, 2.8, 2.8, 12);
    }
  }

  // Houses scattered along the lake road
  for (let i = 0; i < 4; i++) {
    const d = 0.8 * course.length + i * 88;
    const f = course.frameAt(d);
    const side = i % 2 === 0 ? 1 : -1;
    const off = 18 + rng() * 12;
    const x = f.pos.x + f.right.x * side * off;
    const z = f.pos.z + f.right.z * side * off;
    const yaw = Math.atan2(f.tan.x, f.tan.z) + (side > 0 ? Math.PI : 0);
    addBuilding(makeHouse({
      w: 9 + rng() * 3, d: 7, h: 4.1, rng, plaster: mats.plaster, timber: mats.timber,
      roofMat: mats.roof, glassMat: mats.glass, trimMat: mats.trim,
    }), x, z, yaw, 5, 4.5, 6.5);
  }

  // ------- UTILITY POLES + WIRES -------
  const wirePts = [];
  {
    const poleGeo = new THREE.CylinderGeometry(0.16, 0.2, 8.2, 6);
    poleGeo.translate(0, 4.1, 0);
    const crossGeo = new THREE.BoxGeometry(2.4, 0.14, 0.14);
    crossGeo.translate(0, 7.4, 0);
    const poleAll = mergeGeoms([poleGeo, crossGeo]);
    const poleList = [];
    for (let i = 0; i < 46; i++) {
      const d = i * (course.length / 46) + 12;
      const f = course.frameAt(d % course.length);
      const side = d < course.length * 0.5 ? -1 : 1;
      const off = 8.4;
      const x = f.pos.x + f.right.x * side * off;
      const z = f.pos.z + f.right.z * side * off;
      if (isLakeWater(x, z)) continue;
      const y = course.heightAt(x, z);
      poleList.push({ x, y, z, yaw: Math.atan2(f.tan.x, f.tan.z) });
      addCollider({ x, z, y: y + 4, r: 0.45, kind: 'solid', h: 8, name: 'pole' });
      wirePts.push(new THREE.Vector3(x, y + 7.4, z));
    }
    makeInstanced(poleAll, mats.wood, poleList, () => true, (p, o) => {
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(0, p.yaw, 0);
      o.scale.setScalar(1);
    });
    // wires
    for (let i = 0; i < wirePts.length - 1; i++) {
      const a = wirePts[i], b = wirePts[i + 1];
      const mid = a.clone().lerp(b, 0.5);
      mid.y -= 1.15;
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      const pts = curve.getPoints(8);
      const lg = new THREE.BufferGeometry().setFromPoints(pts);
      group.add(new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0x2b2b2b })));
    }
  }

  // ------- REFLECTOR POSTS (breakable) -------
  const postList = [];
  for (let i = 0; i < 190; i++) {
    const d = (i / 190) * course.length + 3;
    const f = course.frameAt(d % course.length);
    const side = i % 2 === 0 ? -1 : 1;
    const lat = ROAD_HALF + 0.85;
    const x = f.pos.x + f.right.x * side * lat;
    const z = f.pos.z + f.right.z * side * lat;
    const y = course.heightAt(x, z);
    const post = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 0.12), mats.white);
    stick.position.y = 0.52;
    post.add(stick);
    const refl = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.22, 0.05), mats.red);
    refl.position.set(0, 0.82, side > 0 ? -0.08 : 0.08);
    post.add(refl);
    post.position.set(x, y, z);
    post.rotation.y = Math.atan2(f.tan.x, f.tan.z);
    group.add(post);
    postList.push(post);
    addCollider({
      x, z, y: y + 0.5, r: 0.3, kind: 'breakable', h: 1, name: 'post',
      mesh: post, vel: new THREE.Vector3(), angVel: 0,
    });
  }

  // ------- HAY BALES (breakable) -------
  for (let i = 0; i < 34; i++) {
    const d = 0.17 * course.length + rng() * 0.2 * course.length;
    const f = course.frameAt(d);
    const side = rng() < 0.5 ? -1 : 1;
    const off = 10 + rng() * 40;
    const x = f.pos.x + f.right.x * side * off;
    const z = f.pos.z + f.right.z * side * off;
    if (distToRoad(x, z) < 8.5 || isLakeWater(x, z)) continue;
    const y = course.heightAt(x, z);
    const bale = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 1.6, 12), mats.hay);
    bale.rotation.z = Math.PI / 2;
    bale.position.set(x, y + 1.1, z);
    bale.rotation.y = rng() * TAU;
    bale.castShadow = !low;
    group.add(bale);
    addCollider({
      x, z, y: y + 1.1, r: 1.25, kind: 'breakable', h: 1.6, name: 'bale',
      mesh: bale, vel: new THREE.Vector3(), angVel: 0,
    });
  }

  // ------- STONE WALLS (gorge / hills) -------
  for (let i = 0; i < 26; i++) {
    const d = 0.5 * course.length + rng() * 0.28 * course.length;
    const f = course.frameAt(d);
    const side = rng() < 0.5 ? -1 : 1;
    const off = 8.6 + rng() * 24;
    const x0 = f.pos.x + f.right.x * side * off;
    const z0 = f.pos.z + f.right.z * side * off;
    const ang = Math.atan2(f.tan.x, f.tan.z) + (rng() - 0.5) * 0.9;
    const segs = 3 + ((rng() * 5) | 0);
    for (let s = 0; s < segs; s++) {
      const x = x0 + Math.sin(ang) * s * 2.6;
      const z = z0 + Math.cos(ang) * s * 2.6;
      if (distToRoad(x, z) < 8.2) continue;
      const y = course.heightAt(x, z);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.25, 0.75), mats.stone);
      placeOnGround(wall, x, z, ang + Math.PI / 2, 0.55);
      if (s % 2 === 0) addCollider({ x, z, y: y + 0.6, r: 1.5, kind: 'solid', h: 1.25, name: 'wall' });
    }
  }

  // ------- FENCES along fields (breakable) -------
  for (let i = 0; i < 30; i++) {
    const d = 0.16 * course.length + rng() * 0.32 * course.length;
    const f = course.frameAt(d);
    const side = rng() < 0.5 ? -1 : 1;
    const off = 9 + rng() * 30;
    const x0 = f.pos.x + f.right.x * side * off;
    const z0 = f.pos.z + f.right.z * side * off;
    const ang = Math.atan2(f.tan.x, f.tan.z) + (rng() - 0.5) * 1.2;
    const segs = 5 + ((rng() * 6) | 0);
    for (let s = 0; s < segs; s++) {
      const x = x0 + Math.sin(ang) * s * 2.8;
      const z = z0 + Math.cos(ang) * s * 2.8;
      if (distToRoad(x, z) < 7.8) continue;
      const y = course.heightAt(x, z);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.15, 0.13), mats.wood);
      placeOnGround(post, x, z, ang);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.09, 0.07), mats.wood);
      placeOnGround(rail, x, z, ang + Math.PI / 2, 0.85);
      if (s % 2 === 0) {
        addCollider({
          x, z, y: y + 0.55, r: 0.32, kind: 'breakable', h: 1.15, name: 'fence',
          mesh: post, vel: new THREE.Vector3(), angVel: 0,
        });
      }
    }
  }

  // ------- LAKESIDE JETTY + BOATS -------
  {
    const jx = 2380, jz = 250;
    const y = course.heightAt(jx, jz);
    const jetty = new THREE.Group();
    for (let i = 0; i < 10; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 1.15), mats.wood);
      plank.position.set(0, WATER_LEVEL + 0.55, i * 1.15);
      jetty.add(plank);
      if (i % 2 === 0) {
        for (const s of [-1, 1]) {
          const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 6), mats.wood);
          pile.position.set(s * 1.15, WATER_LEVEL - 0.35, i * 1.15);
          jetty.add(pile);
        }
      }
    }
    jetty.position.set(jx, 0, jz);
    jetty.rotation.y = -0.7;
    group.add(jetty);

    for (let i = 0; i < 3; i++) {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 1.15, 3.6, 8), mats.trim);
      hull.rotation.x = Math.PI / 2;
      hull.scale.set(1, 1, 0.55);
      boat.add(hull);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.1, 6, 12), mats.wood);
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(1, 1.6, 1);
      rim.position.y = 0.35;
      boat.add(rim);
      boat.position.set(jx + 6 + i * 4.5, WATER_LEVEL + 0.25, jz + 8 + i * 5);
      boat.rotation.y = 0.6 + i * 0.8;
      group.add(boat);
    }
  }

  // ------- BELVÉDÈRE OVERLOOK at the finish -------
  {
    const f = course.frameAt(course.length * 0.985);
    const side = -1;
    const off = 12;
    const x = f.pos.x + f.right.x * side * off;
    const z = f.pos.z + f.right.z * side * off;
    const y = course.heightAt(x, z);
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(9, 9.6, 0.8, 18), mats.stone);
    deck.position.set(x, y + 0.35, z);
    deck.receiveShadow = !low;
    group.add(deck);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const px = x + Math.cos(a) * 8.6, pz = z + Math.sin(a) * 8.6;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 0.18), mats.metal);
      post.position.set(px, y + 1.35, pz);
      group.add(post);
    }
    // ring rail
    const rail = new THREE.Mesh(new THREE.TorusGeometry(8.6, 0.07, 6, 32), mats.metal);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(x, y + 1.85, z);
    group.add(rail);
    addCollider({ x, z, y: y + 1, r: 9.4, kind: 'solid', h: 1.2, name: 'overlook' });

    // information sign
    const sign = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 0.12), mats.wood);
    board.position.y = 1.7;
    sign.add(board);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.7, 0.12), mats.wood);
      leg.position.set(s * 1.1, 0.85, 0);
      sign.add(leg);
    }
    sign.position.set(x + 4, y + 0.7, z + 3);
    sign.rotation.y = -0.8;
    group.add(sign);
  }

  // ------- FINISH GANTRY + BARRIER -------
  {
    const f = course.frameAt(course.length * 0.965);
    const gantry = new THREE.Group();
    const span = ROAD_HALF + 1.2;
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.2, 0.45), mats.metal);
      leg.position.set(s * span, 3.6, 0);
      gantry.add(leg);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(span * 2, 1.15, 0.4), mats.white);
    beam.position.y = 6.9;
    gantry.add(beam);
    // chequer strip
    for (let i = 0; i < 16; i++) {
      const tile = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.08), i % 2 ? mats.dark : mats.white);
      tile.position.set(-span + 0.6 + i * (span * 2 - 1.2) / 15, 6.9, 0.22);
      gantry.add(tile);
    }
    gantry.position.set(f.pos.x, course.heightAt(f.pos.x, f.pos.z), f.pos.z);
    gantry.rotation.y = Math.atan2(f.tan.x, f.tan.z) + Math.PI / 2;
    group.add(gantry);
    addCollider({
      x: f.pos.x + f.right.x * span, z: f.pos.z + f.right.z * span, y: f.pos.y + 3,
      r: 0.8, kind: 'solid', h: 7, name: 'gantry',
    });
    addCollider({
      x: f.pos.x - f.right.x * span, z: f.pos.z - f.right.z * span, y: f.pos.y + 3,
      r: 0.8, kind: 'solid', h: 7, name: 'gantry',
    });

    // end-of-course barrier (soft, after the overlook)
    const f2 = course.frameAt(course.length);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF * 2 + 4, 1.25, 0.55), mats.red);
    bar.position.set(f2.pos.x, course.heightAt(f2.pos.x, f2.pos.z) + 0.7, f2.pos.z);
    bar.rotation.y = Math.atan2(f2.tan.x, f2.tan.z) + Math.PI / 2;
    group.add(bar);
    addCollider({
      x: f2.pos.x, z: f2.pos.z, y: f2.pos.y + 0.7, r: ROAD_HALF + 2,
      kind: 'solid', h: 1.3, name: 'barrier', wide: true,
    });
  }

  // ------- WILDFLOWERS -------
  const flowerList = [];
  for (let i = 0; i < (low ? 120 : 700); i++) {
    const d = rng() * course.length * 0.62;
    const f = course.frameAt(d);
    const side = rng() < 0.5 ? -1 : 1;
    const off = SHOULDER_HALF + 1 + rng() * 16;
    const x = f.pos.x + f.right.x * side * off + (rng() - 0.5) * 5;
    const z = f.pos.z + f.right.z * side * off + (rng() - 0.5) * 5;
    if (isLakeWater(x, z)) continue;
    flowerList.push({
      x, y: course.heightAt(x, z), z,
      c: rng() < 0.5 ? 0xe8d44e : (rng() < 0.5 ? 0xd8484c : 0xe8e0f0),
    });
  }
  {
    const petal = new THREE.PlaneGeometry(0.5, 0.5);
    petal.translate(0, 0.42, 0);
    const im = new THREE.InstancedMesh(petal, new THREE.MeshLambertMaterial({
      vertexColors: false, side: THREE.DoubleSide, color: 0xffffff,
    }), flowerList.length);
    const col = new THREE.Color();
    for (let i = 0; i < flowerList.length; i++) {
      const fl = flowerList[i];
      dummy.position.set(fl.x, fl.y, fl.z);
      dummy.rotation.set(0, rng() * TAU, 0);
      dummy.scale.setScalar(0.7 + rng() * 0.7);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      col.setHex(fl.c);
      im.setColorAt(i, col);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
  }

  // ------- CLOUDS -------
  {
    const cloudTex = (() => {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 64;
      const ctx = c.getContext('2d');
      for (let i = 0; i < 26; i++) {
        const x = 12 + Math.random() * 104, y = 18 + Math.random() * 28;
        const r = 12 + Math.random() * 22;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(255,255,255,0.85)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 128, 64);
      }
      return new THREE.CanvasTexture(c);
    })();
    const nC = low ? 6 : 16;
    for (let i = 0; i < nC; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(220 + rng() * 260, 90 + rng() * 90),
        new THREE.MeshBasicMaterial({
          map: cloudTex, transparent: true, opacity: 0.72, depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      m.position.set(-600 + rng() * 4200, 190 + rng() * 150, -1100 + rng() * 2200);
      m.rotation.x = -Math.PI / 2.25;
      m.renderOrder = -1;
      group.add(m);
      animated.clouds.push({ mesh: m, speed: 2.2 + rng() * 3.4 });
    }
  }

  // ------- BIRDS -------
  {
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([
      0, 0, 0, 1.15, 0, 0.42, 0.2, 0, 1.05,
    ], 3));
    wingGeo.setIndex([0, 1, 2]);
    wingGeo.computeVertexNormals();
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x2b2b33, side: THREE.DoubleSide });

    for (let f = 0; f < 3; f++) {
      const cx = [700, 1900, 2700][f], cz = [-260, -80, 220][f];
      const nBirds = low ? 4 : 9;
      const flock = new THREE.Group();
      for (let i = 0; i < nBirds; i++) {
        const bird = new THREE.Group();
        const lw = new THREE.Mesh(wingGeo, birdMat);
        const rw = new THREE.Mesh(wingGeo, birdMat);
        rw.scale.x = -1;
        bird.add(lw, rw);
        bird.position.set((rng() - 0.5) * 46, (rng() - 0.5) * 18, (rng() - 0.5) * 46);
        bird.scale.setScalar(0.8 + rng() * 0.6);
        flock.add(bird);
        animated.birds.push({
          group: bird, lw, rw, phase: rng() * TAU,
          speed: 0.7 + rng() * 0.6,
          orbit: 40 + rng() * 70, y: 60 + rng() * 60,
          cx, cz, ang: rng() * TAU,
        });
      }
      group.add(flock);
    }
  }

  return { group, colliders, animated, mats, windUniforms };
}

// ---------------------------------------------------------------------------
export function updateWorld(world, dt, time, cameraPos) {
  windUniforms.uTime.value = time;
  windUniforms.uWind.value = 0.16 + Math.sin(time * 0.19) * 0.07;

  // water waves
  const w = world.water;
  if (w) {
    const pos = w.mesh.geometry.attributes.position;
    const base = w.base;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 2], z = base[i * 2 + 1];
      const y = Math.sin(x * 0.06 + time * 1.1) * 0.13 + Math.sin(z * 0.08 - time * 0.9) * 0.11
        + Math.sin((x + z) * 0.03 + time * 0.55) * 0.08;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
    w.mat.opacity = 0.82 + Math.sin(time * 0.7) * 0.03;
  }

  for (const c of world.animated.clouds) {
    c.mesh.position.x += c.speed * dt;
    if (c.mesh.position.x > 3800) c.mesh.position.x = -1400;
    if (cameraPos) {
      c.mesh.position.z += (cameraPos.z - c.mesh.position.z) * dt * 0.02;
    }
  }

  for (const b of world.animated.birds) {
    b.ang += dt * 0.12 * b.speed;
    const x = b.cx + Math.cos(b.ang) * b.orbit;
    const z = b.cz + Math.sin(b.ang) * b.orbit * 0.72;
    const y = b.y + Math.sin(b.ang * 2.1) * 6;
    b.group.position.set(x, y, z);
    b.group.rotation.y = -b.ang + Math.PI / 2;
    const flap = Math.sin(time * 7.2 * b.speed + b.phase) * 0.75;
    b.lw.rotation.z = flap;
    b.rw.rotation.z = -flap;
  }
}
