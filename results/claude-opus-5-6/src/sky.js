// Sky dome, distant hills, environment cube.
import * as THREE from 'three';
import { fbm, noise, lerp, clamp, smooth, canvas, pix, tex } from './util.js';
export const SUN = new THREE.Vector3(.52, .62, -.42).normalize(), HAZE = '#c5dbe6';
const skyCol = e => { const t = Math.pow(clamp(e, 0, 1), .55); return [lerp(200, 38, t), lerp(222, 108, t), lerp(234, 196, t)]; };
export function envCube() {
  const f = (dir) => pix(64, 64, (u, v) => { const a = u * 2 - 1, b = 1 - v * 2, d = dir(a, b), l = Math.hypot(...d), y = d[1] / l, x = d[0] / l, z = d[2] / l; if (y < -.02) { const g = clamp(1 + y * 1.2, 0, 1); return [lerp(58, 92, g), lerp(60, 108, g), lerp(50, 62, g)]; } if (y < .1 + .08 * noise(x * 7 + 9, z * 7 + 9)) return [52, 78, 48]; const s = Math.max(0, x * SUN.x + y * SUN.y + z * SUN.z), c = smooth(.55, .75, fbm(x / (y + .25) * 1.7 + 9, z / (y + .25) * 1.7 + 9)) * 90, k = skyCol(y); const g = Math.pow(s, 60) * 255; return k.map(q => Math.min(255, q + c + g)); });
  const c = new THREE.CubeTexture([f((a, b) => [1, b, -a]), f((a, b) => [-1, b, a]), f((a, b) => [a, 1, -b]), f((a, b) => [a, -1, b]), f((a, b) => [a, b, 1]), f((a, b) => [-a, b, -1])]); c.colorSpace = THREE.SRGBColorSpace; c.needsUpdate = true; return c;
}
export function makeSky(scene) {
  const g = new THREE.Group(); scene.add(g);
  const cl = tex(canvas(1024, 256, (c, w, h) => { const d = c.createImageData(w, h); for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 4) { const el = 1 - y / h, a = x / w, wrap = smooth(0, .12, a), n = (o, s) => lerp(fbm((a + 1) * 22 * s + o, y / h * 11 * s, 5), fbm(a * 22 * s + o, y / h * 11 * s, 5), wrap); const v = n(0, 1), cov = smooth(.5, .66, v) * smooth(.04, .16, el) * (1 - .5 * smooth(.5, .9, el)), sh = clamp((n(.35, 1) - v) * 3 + .72, .45, 1); d.data[k] = lerp(168, 255, sh); d.data[k + 1] = lerp(186, 253, sh); d.data[k + 2] = lerp(206, 248, sh); d.data[k + 3] = cov * 245; } c.putImageData(d, 0, 0); }), { aniso: 1 });
  cl.wrapT = THREE.ClampToEdgeWrapping; cl.generateMipmaps = false; cl.minFilter = THREE.LinearFilter;
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { cl: { value: cl }, t: { value: 0 }, sun: { value: SUN }, hz: { value: new THREE.Color(HAZE) } }, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D cl; uniform float t; uniform vec3 sun,hz; varying vec3 d; void main(){ vec3 n=normalize(d); float e=max(n.y,0.); vec3 c=mix(hz,vec3(.01,.12,.62),pow(e,.42)); float s=max(dot(n,sun),0.); c+=vec3(1.,.85,.6)*(pow(s,8.)*.12+pow(s,900.)*4.); float a=atan(n.z,n.x)/6.2831853+.5; vec4 k=texture2D(cl,vec2(fract(a+t),clamp(e*1.35,0.,.99))); c=mix(c,k.rgb*1.02,k.a*smoothstep(.0,.08,e)); gl_FragColor=vec4(c,1.); #include <tonemapping_fragment>
#include <colorspace_fragment>
}`.replace('; #include <ton', ';\n#include <ton') });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 20), mat); dome.renderOrder = -10; g.add(dome);
  const hz = new THREE.Color(HAZE); [[2300, 190, .72, '#4d7f96', 3], [1950, 125, .55, '#467a6c', 7], [1650, 70, .4, '#4a7a45', 13]].forEach(([r, hh, fade, col, sd], li) => { // layered hills
    const p = [], c = [], ix = [], n = 160, cc = new THREE.Color(col).lerp(hz, fade); for (let i = 0; i <= n; i++) { const a = i / n * 6.2832, u = Math.cos(a) * 4 + 20, v = Math.sin(a) * 4 + 20, y = hh * (.25 + 1.1 * fbm(u * (1 + li * .5) + sd, v * (1 + li * .5), 4)); for (const [q, k] of [[-160, 1], [y * .35, .55], [y, 0]]) { p.push(Math.cos(a) * r, q, Math.sin(a) * r); const m = cc.clone().lerp(hz, k); c.push(m.r, m.g, m.b); } if (i < n) for (let j = 0; j < 2; j++) { const b = i * 3 + j; ix.push(b, b + 1, b + 3, b + 1, b + 4, b + 3); } }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); q.setIndex(ix); const m = new THREE.Mesh(q, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide, depthWrite: false })); m.renderOrder = -9 + li; g.add(m); });
  g.traverse(o => o.frustumCulled = false); return { group: g, update(cam, dt) { g.position.set(cam.position.x, cam.position.y * .6, cam.position.z); mat.uniforms.t.value += dt * .00045; } };
}
