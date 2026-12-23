// Scenery: procedural geometry, canvas textures, instanced placement along the route
// and the static collider database used by the physics.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, lerp, clamp, hash2, makeCanvas, SpatialGrid } from './util.js';
import { sampleAt } from './route.js';

const C = (hex) => new THREE.Color();
const Y_AXIS = new THREE.Vector3(0, 1, 0);

function shadeColor(geo, hex, base = 0.72, top = 1.0, yRef = 1) {
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  const c = C(hex);
  const p = geo.attributes.position;
  for (let i = 0; i < n; i++) {
    const f = lerp(base, top, clamp(p.getY(i) / yRef, 0, 1));
    arr[i * 3] = c.r * f; arr[i * 3 + 1] = c.g * f; arr[i * 3 + 2] = c.b * f;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function flat(geo, hex, jitter = 0.08, seed = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  const c = C(hex);
  const p = g.attributes.position;
  for (let i = 0; i < n; i += 3) {
    const f = 1 + (hash2(Math.round(p.getX(i) * 10) + seed, Math.round(p.getY(i) * 10) + Math.round(p.getZ(i) * 7)) - 0.5) * jitter * 2;
    for (let k = 0; k < 3; k++) { arr[(i + k) * 3] = c.r * f; arr[(i + k) * 3 + 1] = c.g * f; arr[(i + k) * 3 + 2] = c.b * f; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function merge(parts) {
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)), false);
  g.computeVertexNormals();
  return g;
}

function jitterVerts(geo, amt, seed) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i,
      x + (hash2(Math.round(x * 31) + seed, Math.round(z * 17)) - 0.5) * amt,
      y + (hash2(Math.round(y * 23) + seed, Math.round(x * 13)) - 0.5) * amt,
      z + (hash2(Math.round(z * 29) + seed, Math.round(y * 11)) - 0.5) * amt);
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------- geometry library ----------
function conifer() {
  const parts = [shadeColor(new THREE.CylinderGeometry(0.16, 0.3, 2.4, 6).translate(0, 1.2, 0), 0x5a4030, 0.7, 1, 2.4)];
  [[1.8, 2.9, 1.5], [1.4, 2.6, 3.0], [0.95, 2.3, 4.4], [0.45, 1.7, 5.5]].forEach(([r, h, y], i) => {
    const cone = new THREE.ConeGeometry(r, h, 7, 1).translate(0, y + h / 2, 0);
    jitterVerts(cone, 0.2, i * 7 + 3);
    parts.push(shadeColor(cone, i % 2 ? 0x2c5a2c : 0x356a33, 0.55, 1.05, 7.5));
  });
  return merge(parts);
}

function broadleaf() {
  const parts = [shadeColor(new THREE.CylinderGeometry(0.2, 0.45, 3.2, 7).translate(0, 1.6, 0), 0x6b4a33, 0.7, 1, 3.2)];
  [[0, 4.6, 0, 2.4], [1.5, 4.0, 0.5, 1.7], [-1.4, 4.2, -0.4, 1.8], [0.4, 5.7, -1.1, 1.8], [-0.5, 3.6, 1.2, 1.5], [0.2, 6.5, 0.3, 1.5]].forEach(([x, y, z, r], i) => {
    const s = new THREE.SphereGeometry(r, 8, 6).scale(1, 0.85, 1).translate(x, y, z);
    jitterVerts(s, 0.32, i * 11 + 5);
    parts.push(shadeColor(s, i % 2 ? 0x4d7f2f : 0x5f9438, 0.5, 1.08, 7));
  });
  return merge(parts);
}

function pine() {
  const trunk = shadeColor(new THREE.CylinderGeometry(0.14, 0.32, 6, 6).translate(0, 3, 0), 0x6a4a36, 0.7, 1, 6);
  const crown = jitterVerts(new THREE.SphereGeometry(2.7, 8, 5).scale(1, 0.5, 1).translate(0, 6.7, 0), 0.4, 21);
  const crown2 = jitterVerts(new THREE.SphereGeometry(1.7, 7, 5).scale(1, 0.55, 1).translate(1.3, 5.9, 0.9), 0.3, 22);
  return merge([trunk, shadeColor(crown, 0x3b6b33, 0.55, 1.05, 7), shadeColor(crown2, 0x46763b, 0.55, 1.05, 7)]);
}

function bush() {
  const parts = [];
  [[0, 0.55, 0, 0.75], [0.55, 0.45, 0.2, 0.55], [-0.5, 0.42, -0.3, 0.58], [0.1, 0.5, -0.55, 0.5]].forEach(([x, y, z, r], i) => {
    const s = jitterVerts(new THREE.SphereGeometry(r, 7, 5).scale(1, 0.8, 1).translate(x, y, z), 0.16, i * 3 + 1);
    parts.push(shadeColor(s, i % 2 ? 0x3f7a2d : 0x4f8e35, 0.5, 1.1, 1.2));
  });
  return merge(parts);
}

function hedge() {
  const box = new THREE.BoxGeometry(4, 1.3, 1.1, 6, 2, 2);
  jitterVerts(box, 0.24, 9);
  const g = box.toNonIndexed();
  g.computeVertexNormals();
  return shadeColor(g, 0x3b6f2a, 0.55, 1.1, 1.3);
}

function bladeFan(n, h, w, lean, hex, tipHex) {
  const parts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (i % 2) * 0.4;
    const dx = Math.cos(a), dz = Math.sin(a);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-dz * w, 0, dx * w, dz * w, 0, -dx * w, dx * lean, h, dz * lean]), 3));
    const c0 = C(hex), c1 = C(tipHex);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array([c0.r, c0.g, c0.b, c0.r, c0.g, c0.b, c1.r, c1.g, c1.b]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2));
    parts.push(g);
  }
  const g = mergeGeometries(parts, false);
  g.computeVertexNormals();
  return g;
}

function grassTuft() { return bladeFan(7, 0.55, 0.06, 0.28, 0x3f6e22, 0xa6cc52); }

function reed() {
  const blades = bladeFan(6, 1.7, 0.05, 0.3, 0x3d6a2c, 0x8cab4c);
  const cat = shadeColor(new THREE.CylinderGeometry(0.05, 0.05, 0.32, 5).translate(0.1, 1.65, 0.05), 0x6b4a2a, 1, 1, 1);
  return merge([blades, cat]);
}

function flower() {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const q = new THREE.PlaneGeometry(0.14, 0.14).rotateX(-0.6).translate((hash2(i, 3) - 0.5) * 0.45, 0.3 + hash2(i, 5) * 0.22, (hash2(i, 7) - 0.5) * 0.45);
    parts.push(shadeColor(q, 0xffffff, 1, 1, 1));
  }
  parts.push(shadeColor(new THREE.CylinderGeometry(0.012, 0.012, 0.35, 3).translate(0, 0.17, 0), 0x4f8a2f, 1, 1, 1));
  return merge(parts);
}

function rockGeo(detail) {
  return flat(jitterVerts(new THREE.IcosahedronGeometry(1, detail), 0.4, 4), 0x857b6e, 0.14, 2);
}

function hayBale() {
  const body = flat(new THREE.CylinderGeometry(0.8, 0.8, 1.3, 12, 1).rotateZ(Math.PI / 2), 0xc9a84a, 0.16, 3);
  const ends = flat(new THREE.CylinderGeometry(0.5, 0.5, 1.34, 8, 1).rotateZ(Math.PI / 2), 0xa88a36, 0.1, 4);
  return mergeGeometries([body, ends], false);
}

function fenceSegment() {
  const parts = [];
  for (const x of [-1.5, 1.5]) parts.push(flat(new THREE.BoxGeometry(0.12, 1.15, 0.12).translate(x, 0.57, 0), 0x7a5a3a, 0.1, 1));
  for (const y of [0.5, 0.95]) parts.push(flat(new THREE.BoxGeometry(3.1, 0.09, 0.05).translate(0, y, 0), 0x8a6a44, 0.1, 2));
  return merge(parts);
}

function reflectorPost() {
  const post = flat(new THREE.BoxGeometry(0.1, 1.1, 0.1).translate(0, 0.55, 0), 0xf2f0ea, 0.04, 1);
  const band = flat(new THREE.BoxGeometry(0.12, 0.16, 0.12).translate(0, 0.92, 0), 0xd8352a, 0.04, 2);
  return merge([post, band]);
}

function utilityPole() {
  const pole = shadeColor(new THREE.CylinderGeometry(0.14, 0.24, 9.5, 7).translate(0, 4.75, 0), 0x6a5340, 0.6, 1, 9.5);
  const bar = flat(new THREE.BoxGeometry(2.2, 0.14, 0.14).translate(0, 8.6, 0), 0x5a4635, 0.05, 3);
  const ins = [-0.9, 0, 0.9].map((x) => flat(new THREE.CylinderGeometry(0.07, 0.09, 0.22, 6).translate(x, 8.78, 0), 0xe8e4d8, 0.02, 4));
  return merge([pole, bar, ...ins]);
}

function stoneWall() {
  const g = jitterVerts(new THREE.BoxGeometry(4, 0.7, 0.55, 4, 1, 1), 0.09, 6);
  const cap = new THREE.BoxGeometry(4.05, 0.1, 0.65).translate(0, 0.4, 0);
  const gn = g.toNonIndexed();
  gn.computeVertexNormals();
  return merge([flat(gn, 0x8f8678, 0.14, 1), flat(cap, 0x9d9488, 0.08, 2)]);
}

function lampPost() {
  const pole = shadeColor(new THREE.CylinderGeometry(0.06, 0.1, 4.2, 6).translate(0, 2.1, 0), 0x2a2d30, 0.8, 1, 4.2);
  const lamp = flat(new THREE.BoxGeometry(0.4, 0.5, 0.4).translate(0, 4.4, 0), 0xf4e4b0, 0.02, 3);
  const cap = flat(new THREE.ConeGeometry(0.35, 0.3, 4).translate(0, 4.8, 0), 0x2a2d30, 0.02, 4);
  return merge([pole, lamp, cap]);
}

function baluster() {
  const post = flat(new THREE.CylinderGeometry(0.12, 0.16, 0.9, 6).translate(0, 0.45, 0), 0xe9e2d2, 0.05, 1);
  const base = flat(new THREE.BoxGeometry(0.36, 0.1, 0.36).translate(0, 0.05, 0), 0xe0d8c6, 0.05, 2);
  return merge([post, base]);
}

function bench() {
  const seat = flat(new THREE.BoxGeometry(1.8, 0.08, 0.45).translate(0, 0.45, 0), 0x6b4a2e, 0.1, 1);
  const back = flat(new THREE.BoxGeometry(1.8, 0.4, 0.06).translate(0, 0.75, -0.2), 0x6b4a2e, 0.1, 2);
  const legs = [-0.7, 0.7].map((x) => flat(new THREE.BoxGeometry(0.08, 0.45, 0.4).translate(x, 0.22, 0), 0x3a3a3a, 0.05, 3));
  return merge([seat, back, ...legs]);
}

function boat() {
  const hull = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(3.2, 0.9, 1.2);
  const deck = new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2).scale(3.1, 1, 1.15).translate(0, 0.02, 0);
  const s1 = new THREE.BoxGeometry(0.3, 0.06, 2.0).translate(0.6, 0.3, 0);
  const s2 = new THREE.BoxGeometry(0.3, 0.06, 1.6).translate(-1.4, 0.3, 0);
  return merge([flat(hull, 0xe8e2d2, 0.05, 1), flat(deck, 0x9a7a52, 0.1, 2), flat(s1, 0x7a5a3a, 0.05, 3), flat(s2, 0x7a5a3a, 0.05, 4)]);
}

function birdGeo() {
  const mk = (sx) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0.25, 0, 0, -0.25, sx * 0.9, 0.1, -0.05]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(9).fill(0.08), 3));
    g.computeVertexNormals();
    return g;
  };
  return mergeGeometries([mk(1), mk(-1)], false);
}

// ---------- canvas textures ----------
function tex(c, repeatX = 1, repeatY = 1) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(repeatX, repeatY);
  return t;
}

function halfTimberTexture() {
  const W = 512, H = 768, c = makeCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = '#e9d9b6'; ctx.fillRect(0, 0, W, H);
  const img = ctx.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - 0.5) * 20; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; }
  ctx.putImageData(img, 0, 0);
  ctx.fillStyle = '#4a3220';
  for (const y of [0, H / 2 - 9, H - 18]) ctx.fillRect(0, y, W, 18);
  for (let x = 0; x < W; x += 128) ctx.fillRect(x, 0, 14, H);
  ctx.strokeStyle = '#4a3220'; ctx.lineWidth = 12;
  for (let x = 0; x < W; x += 256) {
    ctx.beginPath(); ctx.moveTo(x + 14, H / 2 - 8); ctx.lineTo(x + 128, H - 18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 142, 0); ctx.lineTo(x + 254, H / 2 - 8); ctx.stroke();
  }
  const win = (x, y) => {
    ctx.fillStyle = '#f4f1e8'; ctx.fillRect(x - 6, y - 6, 72, 86);
    ctx.fillStyle = '#223548'; ctx.fillRect(x, y, 60, 74);
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x + 4, y + 4, 20, 60);
    ctx.fillStyle = '#f4f1e8'; ctx.fillRect(x + 27, y, 6, 74); ctx.fillRect(x, y + 34, 60, 6);
    ctx.fillStyle = '#5b7a99'; ctx.fillRect(x - 30, y - 4, 22, 82); ctx.fillRect(x + 68, y - 4, 22, 82);
    ctx.fillStyle = '#3f5a75';
    for (let k = 0; k < 5; k++) { ctx.fillRect(x - 28, y + 4 + k * 15, 18, 3); ctx.fillRect(x + 70, y + 4 + k * 15, 18, 3); }
  };
  win(150, 90); win(406, 90); win(278, 470);
  ctx.fillStyle = '#3a2616'; ctx.fillRect(140, 500, 66, 250);
  ctx.fillStyle = '#5a3d26'; ctx.fillRect(146, 506, 54, 238);
  ctx.fillStyle = '#d8c070'; ctx.fillRect(188, 620, 6, 6);
  return c;
}

function stoneTexture() {
  const W = 512, H = 512, c = makeCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = '#b9b0a0'; ctx.fillRect(0, 0, W, H);
  let y = 0, row = 0;
  while (y < H) {
    const h = 36 + (row % 3) * 10;
    let x = -(row % 2) * 40;
    while (x < W) {
      const w = 60 + Math.floor(hash2(row, Math.round(x)) * 60);
      const g = 150 + Math.floor(hash2(Math.round(x), row) * 50);
      ctx.fillStyle = `rgb(${g + 10},${g + 2},${g - 12})`;
      ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
      x += w;
    }
    y += h; row++;
  }
  return c;
}

function slateTexture() {
  const W = 256, H = 256, c = makeCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = '#3b4250'; ctx.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 20)
    for (let x = -((y / 20) % 2) * 16; x < W; x += 32) {
      const g = 60 + Math.floor(hash2(x, y) * 30);
      ctx.fillStyle = `rgb(${g},${g + 6},${g + 16})`;
      ctx.fillRect(x + 1, y + 1, 30, 18);
    }
  return c;
}

function thatchTexture() {
  const W = 256, H = 256, c = makeCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = '#9a7a44'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 1800; i++) {
    const g = 100 + Math.random() * 70;
    ctx.strokeStyle = `rgba(${g + 40},${g},${g - 50},0.5)`;
    const x = Math.random() * W, y = Math.random() * H;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (Math.random() - 0.5) * 6, y + 24); ctx.stroke();
  }
  return c;
}

function plankTexture() {
  const W = 256, H = 256, c = makeCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = '#5a3f2a'; ctx.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 32) {
    const g = 70 + Math.floor(hash2(x, 1) * 30);
    ctx.fillStyle = `rgb(${g + 20},${g},${g - 30})`;
    ctx.fillRect(x + 2, 0, 28, H);
    ctx.fillStyle = '#2e1f14'; ctx.fillRect(x, 0, 2, H);
  }
  for (let i = 0; i < 300; i++) { ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(Math.random() * W, Math.random() * H, 1, 10); }
  return c;
}

export function bannerTexture(text, sub) {
  const W = 1024, H = 256, c = makeCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = '#f4efe4'; ctx.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 32) {
    const k = (x / 32) % 2;
    ctx.fillStyle = k ? '#111' : '#f4efe4'; ctx.fillRect(x, 0, 32, 32);
    ctx.fillStyle = k ? '#f4efe4' : '#111'; ctx.fillRect(x, H - 32, 32, 32);
  }
  ctx.fillStyle = '#c8401e'; ctx.fillRect(0, 40, W, 12); ctx.fillRect(0, H - 52, W, 12);
  ctx.fillStyle = '#1a1a1a'; ctx.font = 'italic 900 118px Impact, "Arial Narrow", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, W / 2, H / 2 - 12);
  if (sub) { ctx.font = 'bold 38px Arial, sans-serif'; ctx.fillText(sub, W / 2, H / 2 + 76); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function signTexture(lines, bg = '#1f4f8f', fg = '#f4efe4') {
  const W = 512, H = 256, c = makeCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = fg; ctx.lineWidth = 10; ctx.strokeRect(12, 12, W - 24, H - 24);
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 60px Arial, sans-serif';
  lines.forEach((l, i) => ctx.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * 72));
  return c;
}

// ---------- instancing helper ----------
class Instances {
  constructor(geometry, material, opts = {}) {
    this.geometry = geometry; this.material = material; this.items = []; this.opts = opts;
  }
  add(x, y, z, rotY = 0, sx = 1, sy = sx, sz = sx, tint = null) {
    this.items.push({ x, y, z, rotY, sx, sy, sz, tint });
    return this.items.length - 1;
  }
  build(scene, quality) {
    const n = this.items.length;
    if (!n) return null;
    if (!this.geometry) return null;
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, n);
    const d = new THREE.Object3D(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const it = this.items[i];
      d.position.set(it.x, it.y, it.z); d.rotation.set(0, it.rotY, 0); d.scale.set(it.sx, it.sy, it.sz);
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      mesh.setColorAt(i, c.setHex(it.tint || 0xffffff));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = quality.shadows && this.opts.shadow !== false;
    mesh.receiveShadow = quality.shadows;
    mesh.frustumCulled = false;
    mesh.name = this.opts.name || 'instances';
    scene.add(mesh);
    return mesh;
  }
}

function windMaterial(timeUniform, amp, heightRef) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ipos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 ipos = vec3(0.0);
        #endif
        float ph = uTime * 1.9 + ipos.x * 0.23 + ipos.z * 0.19;
        float hf = smoothstep(0.0, ${heightRef.toFixed(2)}, position.y);
        float gust = 0.55 + 0.45 * sin(uTime * 0.37 + ipos.x * 0.012 + ipos.z * 0.009);
        transformed.x += (sin(ph) + 0.35 * sin(ph * 2.7)) * ${amp.toFixed(3)} * hf * gust;
        transformed.z += cos(ph * 0.8) * ${amp.toFixed(3)} * 0.5 * hf * gust;`);
  };
  return mat;
}

// ---------- main builder ----------
export function buildScenery(scene, track, route, quality) {
  const rng = mulberry32(2000);
  const S = route.samples;
  const density = quality.low ? 0.45 : 1;
  const colliders = [];
  const grid = new SpatialGrid(12);
  const timeU = { value: 0 };
  const dummy = new THREE.Object3D();
  const T = (x, z) => track.terrainAt(x, z);
  const L = route.lake;
  const inLake = (x, z, m) => Math.hypot((x - L.cx) / L.rx, (z - L.cz) / L.rz) < m;

  const addCollider = (c) => {
    colliders.push(c);
    const r = c.shape === 'box' ? Math.hypot(c.hw, c.hd) : c.r;
    grid.insert(c, c.x - r, c.z - r, c.x + r, c.z + r);
    return c;
  };

  const staticMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const treeMat = windMaterial(timeU, 0.12, 7);
  const grassMat = windMaterial(timeU, 0.16, 0.55);
  const reedMat = windMaterial(timeU, 0.22, 1.7);
  const flowerMat = windMaterial(timeU, 0.08, 0.4);
  const birdMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });

  const conifers = new Instances(conifer(), treeMat, { name: 'conifers' });
  const broadleaves = new Instances(broadleaf(), treeMat, { name: 'broadleaves' });
  const pines = new Instances(pine(), treeMat, { name: 'pines' });
  const bushes = new Instances(bush(), treeMat, { name: 'bushes' });
  const hedges = new Instances(hedge(), treeMat, { name: 'hedges' });
  const grasses = new Instances(grassTuft(), grassMat, { name: 'grass', shadow: false });
  const reeds = new Instances(reed(), reedMat, { name: 'reeds' });
  const flowers = new Instances(flower(), flowerMat, { name: 'flowers', shadow: false });
  const rocks = new Instances(rockGeo(1), staticMat, { name: 'rocks' });
  const boulders = new Instances(rockGeo(2), staticMat, { name: 'boulders' });
  const bales = new Instances(hayBale(), staticMat, { name: 'hayBales' });
  const fences = new Instances(fenceSegment(), staticMat, { name: 'fences' });
  const posts = new Instances(reflectorPost(), staticMat, { name: 'reflectorPosts' });
  const poles = new Instances(utilityPole(), staticMat, { name: 'poles' });
  const walls = new Instances(stoneWall(), staticMat, { name: 'stoneWalls' });
  const lamps = new Instances(lampPost(), staticMat, { name: 'lamps' });
  const balusters = new Instances(baluster(), staticMat, { name: 'balusters' });
  const benches = new Instances(bench(), staticMat, { name: 'benches' });
  const boats = new Instances(boat(), staticMat, { name: 'boats' });
  const birds = new Instances(birdGeo(), birdMat, { name: 'birds', shadow: false });

  const treeTint = () => { const t = rng(); return t < 0.3 ? 0xd8ffd0 : t < 0.6 ? 0xfff0c8 : t < 0.85 ? 0xe0e8ff : 0xd0fff0; };
  const flowerTint = () => [0xe83a2a, 0xffffff, 0xf6d13a, 0xf08a2a, 0xd8d0ff][Math.floor(rng() * 5)];

  function tree(kind, x, z, scale, solid = true) {
    const y = T(x, z);
    if (y < 1.2) return;
    const rot = rng() * Math.PI * 2, tint = treeTint();
    if (kind === 'c') conifers.add(x, y - 0.1, z, rot, scale * (0.9 + rng() * 0.2), scale * (0.85 + rng() * 0.4), scale * (0.9 + rng() * 0.2), tint);
    else if (kind === 'b') broadleaves.add(x, y - 0.1, z, rot, scale * (0.9 + rng() * 0.3), scale, scale * (0.9 + rng() * 0.3), tint);
    else pines.add(x, y - 0.1, z, rot, scale, scale * (0.9 + rng() * 0.3), scale, tint);
    if (solid) addCollider({ type: 'solid', shape: 'circle', x, z, r: 0.45 * scale + 0.15, kind: 'tree' });
  }
  function bushAt(x, z, scale = 1) {
    const y = T(x, z);
    if (y < 1.2) return;
    bushes.add(x, y - 0.05, z, rng() * 6.28, scale * (0.8 + rng() * 0.5), scale * (0.7 + rng() * 0.5), scale * (0.8 + rng() * 0.5), treeTint());
    addCollider({ type: 'foliage', x, z, r: 0.9 * scale, kind: 'bush' });
  }
  function hedgeAt(x, z, rotY, len = 1) {
    const y = T(x, z);
    if (y < 1.2) return;
    hedges.add(x, y - 0.05, z, rotY, len * (0.9 + rng() * 0.2), 0.8 + rng() * 0.5, 0.9 + rng() * 0.3, treeTint());
    addCollider({ type: 'foliage', x, z, r: 1.7 * len, kind: 'hedge' });
  }
  function grassAt(x, z, s = 1) { grasses.add(x, T(x, z) - 0.02, z, rng() * 6.28, s * (0.8 + rng() * 0.8), s * (0.7 + rng() * 1.0), s * (0.8 + rng() * 0.8)); }
  function flowerAt(x, z) { flowers.add(x, T(x, z), z, rng() * 6.28, 0.8 + rng() * 0.6, 0.8 + rng() * 0.6, 0.8 + rng() * 0.6, flowerTint()); }

  // ---- merged building geometry, grouped by material ----
  const bags = { timber: [], stone: [], slate: [], thatch: [], plank: [], trim: [], white: [], metal: [], dark: [] };
  let frame = { x: 0, y: 0, z: 0, rot: 0 };
  const setFrame = (x, y, z, rot) => { frame = { x, y, z, rot }; };
  const put = (bag, geo, lx, ly, lz, rotY = 0) => {
    const g = geo.clone();
    if (rotY) g.rotateY(rotY);
    if (frame.rot) g.rotateY(frame.rot);
    g.translate(frame.x + lx, frame.y + ly, frame.z + lz);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    bags[bag].push(g.index ? g.toNonIndexed() : g);
  };
  const plane = (w, h, repX, repY) => {
    const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * repX, uv.getY(i) * repY);
    return g;
  };
  const gable = (d, roofH) => {
    const tri = new THREE.Shape();
    tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(0, roofH); tri.closePath();
    return new THREE.ExtrudeGeometry(tri, { depth: 0.3, bevelEnabled: false });
  };

  function house(x, z, rot, w, d, h, roofH, style) {
    const y = T(x, z) - 0.3;
    setFrame(x, y, z, rot);
    const wall = style === 'stone' ? 'stone' : style === 'barn' ? 'plank' : 'timber';
    const tw = style === 'timber' ? 4 : 4, th = style === 'timber' ? 6 : 4;
    put(wall, plane(w, h, w / tw, h / th), 0, h / 2, d / 2);
    put(wall, plane(w, h, w / tw, h / th), 0, h / 2, -d / 2, Math.PI);
    put(wall, plane(d, h, d / tw, h / th), w / 2, h / 2, 0, Math.PI / 2);
    put(wall, plane(d, h, d / tw, h / th), -w / 2, h / 2, 0, -Math.PI / 2);
    put('stone', new THREE.BoxGeometry(w + 0.3, 0.7, d + 0.3), 0, 0.3, 0);
    put(wall, gable(d, roofH), w / 2 - 0.3, h, 0, Math.PI / 2);
    put(wall, gable(d, roofH), -w / 2, h, 0, Math.PI / 2);
    const slope = Math.hypot(d / 2 + 0.5, roofH), ang = Math.atan2(roofH, d / 2 + 0.5);
    const r1 = new THREE.BoxGeometry(w + 1.0, 0.22, slope); r1.rotateX(-ang); r1.translate(0, h + roofH / 2 + 0.05, -(d / 4 + 0.25));
    const r2 = new THREE.BoxGeometry(w + 1.0, 0.22, slope); r2.rotateX(ang); r2.translate(0, h + roofH / 2 + 0.05, d / 4 + 0.25);
    put(style === 'barn' ? 'thatch' : 'slate', r1, 0, 0, 0);
    put(style === 'barn' ? 'thatch' : 'slate', r2, 0, 0, 0);
    put('trim', new THREE.BoxGeometry(w + 1.0, 0.18, 0.3), 0, h + roofH + 0.02, 0);
    if (style !== 'stone') {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) put('trim', new THREE.BoxGeometry(0.26, h, 0.26), sx * (w / 2 - 0.1), h / 2, sz * (d / 2 - 0.1));
      for (const sz of [-1, 1]) put('trim', new THREE.BoxGeometry(w + 0.1, 0.22, 0.26), 0, h / 2 - 0.1, sz * (d / 2 - 0.05));
      for (const sx of [-1, 1]) put('white', new THREE.BoxGeometry(1.0, 0.25, 0.3), sx * w * 0.21, 1.95, d / 2 + 0.15);
    }
    put('stone', new THREE.BoxGeometry(0.8, 1.8, 0.8), w * 0.25, h + roofH * 0.75, 0.3);
    if (style === 'barn') put('dark', new THREE.BoxGeometry(w * 0.45, h * 0.78, 0.2), 0, h * 0.39, d / 2 + 0.05);
    addCollider({ type: 'solid', shape: 'box', x, z, hw: w / 2 + 0.25, hd: d / 2 + 0.25, rot, kind: 'building' });
  }

  const right = (h) => [-Math.cos(h), Math.sin(h)];

  // Village houses on both sides of the main street.
  const villageHouses = [
    [1425, 1, 10.5, 7.5, 6.5, 4.2, 'timber'], [1455, -1, 8.5, 7, 6, 3.6, 'timber'], [1500, 1, 9, 7.5, 7, 4, 'stone'],
    [1540, -1, 11, 8, 6.5, 4.4, 'timber'], [1580, 1, 8, 7, 5.5, 3.2, 'timber'], [1625, -1, 9.5, 7.5, 6.2, 3.8, 'timber'],
    [1665, 1, 10, 8, 6.8, 4, 'timber'], [1705, -1, 9, 7, 6, 3.5, 'timber'], [1755, 1, 8.5, 7, 5.8, 3.4, 'timber'],
    [1795, -1, 10, 7.5, 6.5, 4, 'stone'], [1830, 1, 9, 7, 6, 3.6, 'timber'], [1858, -1, 8, 7, 5.6, 3.2, 'timber'],
  ];
  for (const [s, sgn, w, d, h, roofH, style] of villageHouses) {
    const p = sampleAt(S, s), [rx, rz] = right(p.heading);
    const dd = (d / 2 + 7.8) * sgn;
    house(p.x + rx * dd, p.z + rz * dd, sgn > 0 ? p.heading + Math.PI / 2 : p.heading - Math.PI / 2, w, d, h, roofH, style);
  }
  // Church on the square, tower toward the street.
  {
    const p = sampleAt(S, 1480), [rx, rz] = right(p.heading);
    const x = p.x + rx * -27, z = p.z + rz * -27;
    setFrame(x, T(x, z) - 0.3, z, p.heading - Math.PI / 2);
    const W = 9, D = 20, H = 9, R = 5;
    put('stone', plane(W, H, W / 4, H / 4), 0, H / 2, D / 2);
    put('stone', plane(W, H, W / 4, H / 4), 0, H / 2, -D / 2, Math.PI);
    put('stone', plane(D, H, D / 4, H / 4), W / 2, H / 2, 0, Math.PI / 2);
    put('stone', plane(D, H, D / 4, H / 4), -W / 2, H / 2, 0, -Math.PI / 2);
    put('stone', gable(D, R), W / 2 - 0.3, H, 0, Math.PI / 2);
    put('stone', gable(D, R), -W / 2, H, 0, Math.PI / 2);
    const slope = Math.hypot(D / 2 + 0.4, R), ang = Math.atan2(R, D / 2 + 0.4);
    const r1 = new THREE.BoxGeometry(W + 0.8, 0.25, slope); r1.rotateX(-ang); r1.translate(0, H + R / 2, -D / 4);
    const r2 = new THREE.BoxGeometry(W + 0.8, 0.25, slope); r2.rotateX(ang); r2.translate(0, H + R / 2, D / 4);
    put('slate', r1, 0, 0, 0); put('slate', r2, 0, 0, 0);
    const tz = D / 2 + 3.5;
    put('stone', new THREE.BoxGeometry(6.5, 20, 6.5), 0, 10, tz);
    put('dark', new THREE.BoxGeometry(1.4, 2.8, 0.3), 0, 15, tz + 3.3);
    put('dark', new THREE.BoxGeometry(0.3, 2.8, 1.4), 3.3, 15, tz);
    put('dark', new THREE.BoxGeometry(0.3, 2.8, 1.4), -3.3, 15, tz);
    put('slate', new THREE.ConeGeometry(4.3, 15, 8), 0, 27.5, tz);
    put('white', new THREE.BoxGeometry(0.18, 1.6, 0.18), 0, 35.6, tz);
    put('white', new THREE.BoxGeometry(0.9, 0.18, 0.18), 0, 35.9, tz);
    put('dark', new THREE.CircleGeometry(1.6, 16), 0, 3.5, D / 2 + 0.06);
    put('dark', new THREE.BoxGeometry(2.4, 3.8, 0.3), 0, 1.9, D / 2 + 0.06);
    // small square: paving stones
    put('stone', new THREE.BoxGeometry(22, 0.5, 22), 0, 0.1, D / 2 + 2);
    const cr = p.heading - Math.PI / 2, cc = Math.cos(cr), cs = Math.sin(cr);
    addCollider({ type: 'solid', shape: 'box', x, z, hw: W / 2 + 0.3, hd: D / 2 + 0.3, rot: cr, kind: 'building' });
    addCollider({ type: 'solid', shape: 'box', x: x + tz * cs, z: z + tz * cc, hw: 3.45, hd: 3.45, rot: cr, kind: 'building' });
  }
  // Barns + silos on the plateau.
  for (const [s, sgn, w, d] of [[760, 1, 14, 8], [980, -1, 12, 7], [1210, 1, 15, 8], [1320, -1, 11, 7]]) {
    const p = sampleAt(S, s), [rx, rz] = right(p.heading);
    const dd = (d / 2 + 10) * sgn;
    house(p.x + rx * dd, p.z + rz * dd, sgn > 0 ? p.heading + Math.PI / 2 : p.heading - Math.PI / 2, w, d, 5.5, 3.8, 'barn');
    const sx = p.x + rx * (dd + 9), sz = p.z + rz * (dd + 9), sy = T(sx, sz);
    setFrame(sx, sy, sz, 0);
    put('metal', new THREE.CylinderGeometry(2.2, 2.2, 11, 14), 0, 5.3, 0);
    put('metal', new THREE.SphereGeometry(2.2, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), 0, 10.8, 0);
    addCollider({ type: 'solid', shape: 'circle', x: sx, z: sz, r: 2.5, kind: 'silo' });
  }

  // ---- walk the route ----
  const sections = route.sections;
  const secAt = (s) => { for (const sec of sections) if (s < sec.s1) return sec.name; return 'Belvédère'; };
  let fenceRun = 0, hedgeGap = 0;
  for (let s = 0; s < route.length; s += 3.5) {
    const p = sampleAt(S, s), [rx, rz] = right(p.heading), sec = secAt(s);
    const side = (d) => [p.x + rx * d, p.z + rz * d];
    if (Math.round(s / 3.5) % 12 === 0) {
      for (const d of [-6.1, 6.1]) {
        const [x, z] = side(d);
        const i = posts.add(x, T(x, z) - 0.05, z, p.heading);
        addCollider({ type: 'breakable', x, z, r: 0.25, kind: 'post', inst: posts, key: 'reflectorPosts', index: i, mass: 0.2 });
      }
    }
    if (rng() < 1.3 * density) grassAt(...side((5.9 + rng() * 3.5) * (rng() < 0.5 ? -1 : 1)), 1);
    if (rng() < 0.3 * density && sec !== 'Gorge du Loup') flowerAt(...side((6.5 + rng() * 3) * (rng() < 0.5 ? -1 : 1)));

    if (sec === 'Forêt de la Hêtre') {
      for (let d = 8; d < 72; d += 5) {
        for (const sgn of [-1, 1]) {
          const [x, z] = side((d + (rng() - 0.5) * 3) * sgn);
          const r = rng();
          if (r < 0.5 * density) tree(rng() < 0.6 ? 'c' : 'b', x, z, 0.8 + rng() * 0.8);
          else if (r < 0.65 * density) bushAt(x, z, 0.8 + rng() * 0.7);
          if (rng() < 0.5 * density && d < 30) grassAt(x + (rng() - 0.5) * 3, z + (rng() - 0.5) * 3, 1.1);
        }
      }
    } else if (sec === 'Plateau de Bray') {
      hedgeGap -= 3.5;
      if (hedgeGap <= 0) {
        for (const sgn of [-1, 1]) if (rng() < 0.8) hedgeAt(...side(7.7 * sgn), p.heading, 1);
        if (rng() < 0.12) hedgeGap = 40 + rng() * 60;
      }
      if (rng() < 0.33 * density) {
        const [x, z] = side((14 + rng() * 55) * (rng() < 0.5 ? -1 : 1));
        const i = bales.add(x, T(x, z) + 0.75, z, rng() * 6.28);
        addCollider({ type: 'breakable', x, z, r: 0.95, kind: 'bale', inst: bales, key: 'hayBales', index: i, mass: 1.6 });
      }
      if (rng() < 0.3 * density) tree(rng() < 0.5 ? 'b' : 'c', ...side((12 + rng() * 60) * (rng() < 0.5 ? -1 : 1)), 0.9 + rng() * 0.6);
      if (rng() < 0.6 * density) grassAt(...side((10 + rng() * 50) * (rng() < 0.5 ? -1 : 1)), 1.3);
      if (rng() < 0.2 * density) flowerAt(...side((9 + rng() * 40) * (rng() < 0.5 ? -1 : 1)));
      fenceRun -= 3.5;
      if (fenceRun > 0) {
        for (const sgn of [-1, 1]) {
          const [x, z] = side(6.5 * sgn);
          const i = fences.add(x, T(x, z), z, p.heading);
          addCollider({ type: 'breakable', x, z, r: 1.5, kind: 'fence', inst: fences, key: 'fences', index: i, mass: 0.7 });
        }
      } else if (rng() < 0.012) fenceRun = 50 + rng() * 70;
    } else if (sec === 'Sainte-Aurore') {
      if (rng() < 0.3) bushAt(...side((8 + rng() * 4) * (rng() < 0.5 ? -1 : 1)), 0.7 + rng() * 0.5);
      if (rng() < 0.15 * density) tree('b', ...side((20 + rng() * 40) * (rng() < 0.5 ? -1 : 1)), 0.9 + rng() * 0.5);
      if (rng() < 0.5 * density) grassAt(...side((6.5 + rng() * 2) * (rng() < 0.5 ? -1 : 1)), 0.9);
    } else if (sec === 'Gorge du Loup') {
      for (const sgn of [-1, 1]) {
        const [x, z] = side((7 + rng() * 12) * sgn);
        const sc = 0.8 + rng() * 2.2;
        const inst = sc > 1.8 ? boulders : rocks;
        inst.add(x, T(x, z) + sc * 0.3, z, rng() * 6.28, sc * (0.8 + rng() * 0.5), sc * (0.6 + rng() * 0.6), sc * (0.8 + rng() * 0.5), rng() < 0.5 ? 0xfff4e0 : 0xdde6ff);
        addCollider({ type: 'solid', shape: 'circle', x, z, r: sc * 0.8, kind: 'rock' });
        if (rng() < 0.25 * density) tree('p', ...side((16 + rng() * 30) * sgn), 0.7 + rng() * 0.7);
        if (rng() < 0.5 * density) grassAt(...side((6.5 + rng() * 2) * sgn), 0.9);
      }
    } else {
      if (rng() < 0.6 * density) grassAt(...side((6 + rng() * 7) * (rng() < 0.5 ? -1 : 1)), 1.1);
      if (rng() < 0.25 * density) tree('b', ...side((12 + rng() * 45) * (rng() < 0.5 ? -1 : 1)), 0.9 + rng() * 0.6);
      if (rng() < 0.1) bushAt(...side((9 + rng() * 8) * (rng() < 0.5 ? -1 : 1)), 0.7 + rng() * 0.5);
      if (rng() < 0.3 * density) flowerAt(...side((6.5 + rng() * 5) * (rng() < 0.5 ? -1 : 1)));
    }
  }

  // utility poles with sagging wires along the plateau and into the village
  const poleList = [];
  for (let s = 650; s < 1880; s += 58) {
    const p = sampleAt(S, s), [rx, rz] = right(p.heading);
    const x = p.x + rx * 9.6, z = p.z + rz * 9.6;
    poles.add(x, T(x, z) - 0.1, z, p.heading);
    addCollider({ type: 'solid', shape: 'circle', x, z, r: 0.35, kind: 'pole' });
    poleList.push({ x, y: T(x, z) - 0.1 + 8.7, z, h: p.heading });
  }
  const wirePts = [];
  for (let i = 0; i < poleList.length - 1; i++) {
    const a = poleList[i], b = poleList[i + 1];
    for (const off of [-0.9, 0, 0.9]) {
      const ax = a.x - Math.cos(a.h) * off, az = a.z + Math.sin(a.h) * off;
      const bx = b.x - Math.cos(b.h) * off, bz = b.z + Math.sin(b.h) * off;
      for (let k = 0; k < 6; k++) {
        const t0 = k / 6, t1 = (k + 1) / 6, sag = (t) => -Math.sin(t * Math.PI) * 1.3;
        wirePts.push(ax + (bx - ax) * t0, a.y + (b.y - a.y) * t0 + sag(t0), az + (bz - az) * t0);
        wirePts.push(ax + (bx - ax) * t1, a.y + (b.y - a.y) * t1 + sag(t1), az + (bz - az) * t1);
      }
    }
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(wirePts), 3));
  scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x222222 })));

  // stone walls and lamp posts through the village
  for (let s = 1405; s < 1870; s += 4) {
    const p = sampleAt(S, s), [rx, rz] = right(p.heading);
    for (const sgn of [-1, 1]) {
      if (rng() < 0.3) continue;
      const x = p.x + rx * 6.7 * sgn, z = p.z + rz * 6.7 * sgn;
      walls.add(x, T(x, z) - 0.1, z, p.heading);
      addCollider({ type: 'solid', shape: 'circle', x, z, r: 1.4, kind: 'wall' });
    }
    if (Math.round(s / 4) % 9 === 0) {
      const x = p.x + rx * 6.0, z = p.z + rz * 6.0;
      lamps.add(x, T(x, z) - 0.05, z, p.heading);
      addCollider({ type: 'solid', shape: 'circle', x, z, r: 0.2, kind: 'pole' });
    }
  }

  // reeds along the lake shore
  for (let i = 0; i < 1600 * density; i++) {
    const a = rng() * Math.PI * 2, e = 0.98 + (rng() - 0.5) * 0.24;
    const x = L.cx + Math.cos(a) * L.rx * e, z = L.cz + Math.sin(a) * L.rz * e, y = T(x, z);
    if (y < -0.3 || y > 1.6) continue;
    reeds.add(x, y - 0.1, z, rng() * 6.28, 0.8 + rng() * 0.6, 0.8 + rng() * 0.8, 0.8 + rng() * 0.6);
    if (rng() < 0.25) addCollider({ type: 'foliage', x, z, r: 1.0, kind: 'reeds' });
  }
  // woods on the surrounding hills fill the horizon
  const b = track.bounds;
  for (let i = 0; i < 2600 * density; i++) {
    const x = b.minX + rng() * (b.maxX - b.minX), z = b.minZ + rng() * (b.maxZ - b.minZ);
    const info = track.routeInfo(x, z);
    if (info.d < 75) continue;
    const y = T(x, z);
    if (y < 1.5 || inLake(x, z, 1.3)) continue;
    const farm = info.s > 600 && info.s < 1420;
    const r = rng();
    if (farm && r < 0.85) continue;
    if (r < 0.55 * density) tree(rng() < 0.5 ? 'c' : 'b', x, z, 0.8 + rng() * 0.9, false);
  }

  // ---- start and finish gantries ----
  const gantry = (s, text, sub) => {
    const p = sampleAt(S, s), [rx, rz] = right(p.heading);
    setFrame(p.x, p.y, p.z, p.heading);
    for (const lx of [-5.6, 5.6]) {
      put('white', new THREE.CylinderGeometry(0.18, 0.24, 6.6, 8), lx, 3.1, 0);
      const c = Math.cos(p.heading), sn = Math.sin(p.heading);
      addCollider({ type: 'solid', shape: 'circle', x: p.x + lx * c, z: p.z - lx * sn, r: 0.3, kind: 'pole' });
    }
    put('white', new THREE.BoxGeometry(11.6, 0.16, 0.16), 0, 6.5, 0);
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(11.2, 1.9), new THREE.MeshLambertMaterial({ map: bannerTexture(text, sub), side: THREE.DoubleSide }));
    banner.position.set(p.x, p.y + 5.5, p.z);
    banner.rotation.y = p.heading;
    banner.castShadow = quality.shadows;
    scene.add(banner);
  };
  gantry(3, 'DÉPART', 'ROUTE 2000');
  gantry(route.finishS, 'ARRIVÉE', 'BELVÉDÈRE DES BRUYÈRES');

  // ---- belvédère just after the finish, on the lake side ----
  let platform;
  {
    const p = sampleAt(S, route.finishS + 70), [rx, rz] = right(p.heading);
    const sgn = (L.cx - p.x) * rx + (L.cz - p.z) * rz > 0 ? 1 : -1;
    const h = p.heading + Math.PI / 2; // local +Z points to the driver's left
    const px = p.x + rx * 13 * sgn, pz = p.z + rz * 13 * sgn, py = T(px, pz);
    const W2 = (lx, lz) => [px + lx * Math.cos(h) + lz * Math.sin(h), pz - lx * Math.sin(h) + lz * Math.cos(h)];
    const lzLake = -5.6 * sgn, lzRoad = 5.6 * sgn;
    setFrame(px, py, pz, h);
    platform = { x: px, y: py, z: pz, h, sgn };
    put('stone', new THREE.BoxGeometry(28, 0.9, 12), 0, 0.1, 0);
    for (let lx = -12; lx <= 12; lx += 1.5) { const [wx, wz] = W2(lx, lzLake); balusters.add(wx, py + 0.55, wz, h); }
    for (const lz of [lzLake, lzRoad]) {
      put('white', new THREE.BoxGeometry(26, 0.16, 0.3), 0, 1.55, lz);
      const [wx, wz] = W2(0, lz);
      addCollider({ type: 'solid', shape: 'box', x: wx, z: wz, hw: 13, hd: 0.3, rot: h, kind: 'railing' });
    }
    for (const lx of [-8, 0, 8]) {
      const [bx, bz] = W2(lx, lzLake * 0.45);
      benches.add(bx, py + 0.55, bz, h + (lzLake < 0 ? Math.PI : 0));
      addCollider({ type: 'solid', shape: 'circle', x: bx, z: bz, r: 0.9, kind: 'bench' });
    }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.5), new THREE.MeshLambertMaterial({ map: tex(signTexture(['BELVÉDÈRE', 'DES BRUYÈRES'], '#1f4f2f')), side: THREE.DoubleSide }));
    const [sx, sz] = W2(10, lzRoad * 1.08);
    sign.position.set(sx, py + 2.9, sz);
    sign.rotation.y = lzRoad > 0 ? h : h + Math.PI;
    scene.add(sign);
    put('trim', new THREE.CylinderGeometry(0.08, 0.1, 3.4, 6), 10, 1.7, lzRoad * 1.08);
    for (const lx of [-4, 4]) {
      put('stone', new THREE.CylinderGeometry(0.9, 0.7, 0.7, 10), lx, 0.9, lzRoad * 0.6);
      const [bx, bz] = W2(lx, lzRoad * 0.6);
      for (let k = 0; k < 16; k++) flowers.add(bx + (rng() - 0.5) * 1.5, py + 1.25, bz + (rng() - 0.5) * 1.5, rng() * 6, 0.9, 0.9, 0.9, flowerTint());
    }
    put('white', new THREE.CylinderGeometry(0.08, 0.12, 9, 8), -12.5, 4.5, lzLake * 0.5);
    const [fx, fz] = W2(-12.5, lzLake * 0.5);
    addCollider({ type: 'solid', shape: 'circle', x: fx, z: fz, r: 0.25, kind: 'pole' });
    platform.flagPos = [fx, py + 8.2, fz];
  }
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5, 8, 1), new THREE.MeshLambertMaterial({ color: 0xc8401e, side: THREE.DoubleSide }));
  flag.position.set(platform.flagPos[0] + Math.cos(platform.h) * 1.2, platform.flagPos[1], platform.flagPos[2] - Math.sin(platform.h) * 1.2);
  flag.rotation.y = platform.h;
  scene.add(flag);

  // ---- jetty and boats on the lake near the belvédère ----
  const boatItems = [];
  {
    const dx = L.cx - platform.x, dz = L.cz - platform.z, len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len;
    let sx = platform.x, sz = platform.z, k = 0;
    while (k++ < 200 && T(sx, sz) > 0.3) { sx += ux * 2; sz += uz * 2; }
    setFrame(sx, 0, sz, Math.atan2(ux, uz));
    put('plank', new THREE.BoxGeometry(2.6, 0.16, 16), 0, 0.55, 7);
    for (let i = 0; i < 4; i++) for (const lx of [-1.2, 1.2]) put('trim', new THREE.CylinderGeometry(0.12, 0.14, 2.4, 6), lx, -0.4, 1 + i * 4.5);
    for (let i = 0; i < 3; i++) {
      const bi = boats.add(sx + ux * (18 + i * 5) + (i - 1) * 4.5 * uz, 0.05, sz + uz * (18 + i * 5) - (i - 1) * 4.5 * ux, Math.atan2(ux, uz) + (i - 1) * 0.5, 1);
      boatItems.push({ index: bi, phase: i * 2.1, x: boats.items[bi].x, z: boats.items[bi].z, rot: boats.items[bi].rotY });
    }
  }

  // ---- end-of-course barrier ----
  {
    const p = sampleAt(S, route.length - 6), [rx, rz] = right(p.heading);
    setFrame(p.x, p.y, p.z, p.heading);
    put('stone', new THREE.BoxGeometry(30, 1.4, 0.8), 0, 0.5, 0);
    put('white', new THREE.BoxGeometry(30, 0.15, 0.9), 0, 1.25, 0);
    addCollider({ type: 'solid', shape: 'box', x: p.x, z: p.z, hw: 15, hd: 0.5, rot: p.heading, kind: 'barrier' });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), new THREE.MeshLambertMaterial({ map: tex(signTexture(['ROUTE TERMINÉE'], '#b3261e')), side: THREE.DoubleSide }));
    sign.position.set(p.x + rx * 4, p.y + 2.3, p.z + rz * 4);
    sign.rotation.y = p.heading;
    scene.add(sign);
    put('trim', new THREE.CylinderGeometry(0.06, 0.08, 2.8, 6), -4, 1.3, 0);
    for (const sgn of [-1, 1]) {
      const x = p.x + rx * 17 * sgn, z = p.z + rz * 17 * sgn, sc = 2.4;
      boulders.add(x, T(x, z) + sc * 0.3, z, rng() * 6, sc, sc * 0.8, sc);
      addCollider({ type: 'solid', shape: 'circle', x, z, r: 2.0, kind: 'rock' });
    }
  }

  // ---- build merged building meshes ----
  const buildingMats = {
    timber: new THREE.MeshLambertMaterial({ map: tex(halfTimberTexture()), side: THREE.DoubleSide }),
    stone: new THREE.MeshLambertMaterial({ map: tex(stoneTexture()), side: THREE.DoubleSide }),
    slate: new THREE.MeshLambertMaterial({ map: tex(slateTexture(), 0.35, 0.35), side: THREE.DoubleSide }),
    thatch: new THREE.MeshLambertMaterial({ map: tex(thatchTexture(), 0.3, 0.3), side: THREE.DoubleSide }),
    plank: new THREE.MeshLambertMaterial({ map: tex(plankTexture()), side: THREE.DoubleSide }),
    trim: new THREE.MeshLambertMaterial({ color: 0x4a3220 }),
    white: new THREE.MeshLambertMaterial({ color: 0xf0ece0 }),
    metal: new THREE.MeshLambertMaterial({ color: 0x9aa0a6 }),
    dark: new THREE.MeshLambertMaterial({ color: 0x1e242c }),
  };
  for (const k in bags) {
    if (!bags[k].length) continue;
    const g = mergeGeometries(bags[k], false);
    if (!g) continue;
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, buildingMats[k]);
    m.castShadow = quality.shadows;
    m.receiveShadow = quality.shadows;
    m.name = 'buildings_' + k;
    scene.add(m);
  }

  // ---- build instanced meshes ----
  const all = { conifers, broadleaves, pines, bushes, hedges, grasses, reeds, flowers, rocks, boulders, bales, fences, posts, poles, walls, lamps, balusters, benches, boats, birds };
  const built = {};
  for (const [name, inst] of Object.entries(all)) built[name] = inst.build(scene, quality);

  // ---- birds: flocks circling over the lake and the valley ----
  const flocks = [
    { cx: L.cx, cz: L.cz, r: 140, y: 45, speed: 0.11, phase: 0 },
    { cx: 600, cz: 1000, r: 170, y: 85, speed: 0.09, phase: 2 },
    { cx: 1200, cz: 1400, r: 150, y: 75, speed: 0.1, phase: 4 },
  ];
  const birdList = [];
  for (const fl of flocks) for (let i = 0; i < 9; i++) { birds.add(0, 0, 0); birdList.push({ fl, off: i * 0.33, alt: (rng() - 0.5) * 14, rad: (rng() - 0.5) * 30 }); }

  // ---- breakable dynamics ----
  const active = [];
  function knock(c, vx, vz) {
    if (c.broken) return;
    c.broken = true;
    active.push({ c, t: 0, dir: Math.atan2(vx, vz), speed: Math.hypot(vx, vz) });
  }
  function updateBreakables(dt) {
    for (let i = active.length - 1; i >= 0; i--) {
      const a = active[i], c = a.c, m = built[c.key];
      if (!m) { active.splice(i, 1); continue; }
      a.t += dt;
      const k = Math.min(1, a.t * 2.4), fall = k * k;
      const it = c.inst.items[c.index];
      dummy.position.set(it.x + Math.sin(a.dir) * fall * Math.min(a.speed, 12) * 0.2, it.y + Math.sin(fall * Math.PI) * 0.25 * (c.kind === 'post' ? 1 : 0.3), it.z + Math.cos(a.dir) * fall * Math.min(a.speed, 12) * 0.2);
      dummy.rotation.set(0, it.rotY, 0);
      if (c.kind === 'post') { dummy.rotation.set(fall * 1.55, it.rotY, 0); dummy.position.y = it.y + Math.sin(fall * Math.PI) * 0.4; }
      else if (c.kind === 'fence') { dummy.rotation.set(0, it.rotY, fall * 1.3); dummy.position.y = it.y + fall * 0.5; }
      else { dummy.rotation.set(fall * 2.2, it.rotY + fall * 0.6, 0); dummy.position.y = it.y - fall * 0.05; }
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      m.setMatrixAt(c.index, dummy.matrix);
      m.instanceMatrix.needsUpdate = true;
      if (k >= 1) active.splice(i, 1);
    }
  }

  const flagBase = flag.geometry.attributes.position.array.slice();

  return {
    colliders, grid, knock, built, platform,
    update(dt, t) {
      timeU.value = t;
      updateBreakables(dt);
      if (built.birds) {
        for (let i = 0; i < birdList.length; i++) {
          const b = birdList[i], a = t * b.fl.speed + b.fl.phase + b.off;
          dummy.position.set(b.fl.cx + Math.cos(a) * (b.fl.r + b.rad), b.fl.y + b.alt + Math.sin(t * 0.7 + i) * 3, b.fl.cz + Math.sin(a) * (b.fl.r + b.rad) * 0.7);
          dummy.rotation.set(0, -a + Math.PI / 2, 0);
          const flap = 0.35 + Math.abs(Math.sin(t * 9 + i * 1.3)) * 0.95;
          dummy.scale.set(1.7, flap * 1.7, 1.7);
          dummy.updateMatrix();
          built.birds.setMatrixAt(i, dummy.matrix);
        }
        built.birds.instanceMatrix.needsUpdate = true;
      }
      if (built.boats) {
        for (const bt of boatItems) {
          dummy.position.set(bt.x, 0.05 + Math.sin(t * 1.3 + bt.phase) * 0.08, bt.z);
          dummy.rotation.set(Math.sin(t * 1.1 + bt.phase) * 0.05, bt.rot + Math.sin(t * 0.4 + bt.phase) * 0.08, Math.cos(t * 0.9 + bt.phase) * 0.06);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          built.boats.setMatrixAt(bt.index, dummy.matrix);
        }
        built.boats.instanceMatrix.needsUpdate = true;
      }
      // flag waves in the breeze
      const fp = flag.geometry.attributes.position;
      for (let i = 0; i < fp.count; i++) {
        const x = flagBase[i * 3];
        fp.setZ(i, Math.sin(t * 6 + x * 3) * 0.18 * (x + 1.2) / 2.4);
      }
      fp.needsUpdate = true;
    },
  };
}
