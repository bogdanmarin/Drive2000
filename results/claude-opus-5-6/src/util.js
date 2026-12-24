import * as THREE from 'three';
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const hash2 = (x, y) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return lerp(lerp(hash2(i, j), hash2(i + 1, j), u), lerp(hash2(i, j + 1), hash2(i + 1, j + 1), u), v);
}
export const fbm = (x, y, o = 4) => { let s = 0, a = .5, t = 0; for (let k = 0; k < o; k++) { s += a * noise(x, y); t += a; a *= .5; x = x * 2.03 + 17; y = y * 2.03 + 9; } return s / t; };
/** Periodic value noise (for tiling textures); p = integer period. */
export function tnoise(x, y, p) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), m = a => ((a % p) + p) % p;
  return lerp(lerp(hash2(m(i), m(j)), hash2(m(i + 1), m(j)), u), lerp(hash2(m(i), m(j + 1)), hash2(m(i + 1), m(j + 1)), u), v);
}
export const tfbm = (x, y, p, o = 4) => { let s = 0, a = .5, t = 0; for (let k = 0; k < o; k++) { s += a * tnoise(x, y, p); t += a; a *= .5; x *= 2; y *= 2; p *= 2; } return s / t; };
export function canvas(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d', { willReadFrequently: true }), w, h); return c; }
export const texDefaults = { aniso: 4, min: THREE.LinearMipmapLinearFilter };
export function tex(c, { srgb = true, rep = true, aniso = texDefaults.aniso } = {}) {
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.minFilter = texDefaults.min; return t;
}
/** Per-pixel texture. fn(u,v) returns [r,g,b] in 0..255. */
export const pix = (w, h, fn) => canvas(w, h, (g) => { const d = g.createImageData(w, h); for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 4) { const c = fn(x / w, y / h); d.data[k] = c[0]; d.data[k + 1] = c[1]; d.data[k + 2] = c[2]; d.data[k + 3] = 255; } g.putImageData(d, 0, 0); });
/** Alpha-cutout texture with colour bled under transparent texels so mipmaps have no dark fringes. */
export function cutout(c, rgb) {
  const w = c.width, h = c.height, src = c.getContext('2d').getImageData(0, 0, w, h).data, d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (y * w + x) * 4, k = ((h - 1 - y) * w + x) * 4, a = src[s + 3]; for (let q = 0; q < 3; q++) d[k + q] = a > 100 ? src[s + q] : rgb[q]; d[k + 3] = a; }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true;
  t.minFilter = texDefaults.min; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
/** Give a geometry a flat vertex colour and drop its index so it can be merged. */
export function paint(g, color) {
  if (g.index) g = g.toNonIndexed(); const n = g.attributes.position.count, c = new THREE.Color(color), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); return g;
}
export function merge(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) { const a = new Float32Array(n * s); let o = 0; for (const g of list) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, s)); }
  return out;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
export const mat4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
export const box = (w, h, d, x = 0, y = 0, z = 0, c = '#fff', rx = 0, ry = 0, rz = 0) => paint(new THREE.BoxGeometry(w, h, d), c).applyMatrix4(mat4(x, y, z, rx, ry, rz));
export const cyl = (r1, r2, h, seg, x = 0, y = 0, z = 0, c = '#fff', rx = 0, ry = 0, rz = 0) => paint(new THREE.CylinderGeometry(r1, r2, h, seg), c).applyMatrix4(mat4(x, y, z, rx, ry, rz));
