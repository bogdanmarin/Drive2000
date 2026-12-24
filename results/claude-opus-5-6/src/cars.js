// Procedurally lofted period sports cars. Model space: +z forward, +y up, +x left.
import * as THREE from 'three';
import { clamp, lerp, smooth, paint, merge, box, cyl, mat4, canvas, tex } from './util.js';
const base = {
  deck: [[-1, .5], [-.92, .66], [-.72, .8], [-.42, .87], [0, .86], [.36, .84], [.62, .755], [.85, .62], [1, .46]],
  sh: [[-1, .47], [-.92, .6], [-.6, .75], [-.2, .76], [.2, .76], [.6, .7], [.85, .59], [1, .43]],
  wid: [[-1, .74], [-.9, .88], [-.6, 1], [-.2, .965], [.3, .965], [.6, 1], [.85, .9], [1, .72]],
  sill: [[-1, .36], [-.86, .24], [-.5, .19], [.5, .19], [.86, .2], [1, .3]],
  cab: { cf: .78, zt: .2, zr: -.55, ze: -1.72, h: 1.29, wt: .76, bow: .16 }, zf: 1.13, zr: -1.13, wr: .315, tw: .2, twr: .22, fb: .085, rb: .02, flare: .02, flareR: .03, bow: .24, wheel: 'five', rim: '#c9ccd0', light: 'round', tail: 'bar', bumper: 'body'
};
export const CARS = [
  { id: 'perle', name: 'Corvane Perle', year: 1956, kind: 'Classic coupé', desc: 'Small, round and light on its feet. Modest power, but it carries speed through a sweeper like nothing else its age.', color: '#9fb8b4', num: '56', top: 208, acc: 7.6, grip: 14.6, L: 3.95, W: 1.67,
    deck: [[-1, .42], [-.93, .58], [-.75, .75], [-.45, .87], [0, .87], [.36, .86], [.62, .78], [.85, .64], [1, .44]], cab: { cf: .72, zt: .22, zr: -.42, ze: -1.6, h: 1.3, wt: .72, bow: .2 }, fb: .06, bow: .34, zf: 1.05, zr: -1.05, tw: .165, twr: .165, wheel: 'disc', rim: '#d9dbd6', tail: 'dots', bumper: 'chrome', chromeTrim: 1 },
  { id: 'libellule', name: 'Corvane Libellule', year: 1955, kind: 'Open barchetta', desc: 'A featherweight roadster with a perspex screen and bugs in your teeth. Superb grip and response, short on top end.', color: '#c7ccd0', color2: '#b3202a', num: '30', top: 212, acc: 8.2, grip: 15.0, L: 3.75, W: 1.62, open: 1,
    deck: [[-1, .42], [-.9, .6], [-.7, .76], [-.4, .84], [0, .8], [.36, .78], [.62, .7], [.85, .58], [1, .4]], sh: [[-1, .4], [-.9, .55], [-.6, .72], [-.2, .7], [.2, .69], [.6, .66], [.85, .54], [1, .38]], fb: .09, rb: .06, bow: .34, zf: 1.03, zr: -1.03, tw: .165, twr: .175, wheel: 'wire', rim: '#d5d8da', tail: 'dots', bumper: 'none' },
  { id: 'montagnard', name: 'Corvane Montagnard', year: 1967, kind: 'Rally special', desc: 'Four spotlamps, mudflaps and a raised ride. Shrugs off the verge better than anything else on the grid.', color: '#b4231f', color2: '#f2efe2', num: '147', top: 216, acc: 8.4, grip: 14.5, rough: .55, L: 4.05, W: 1.68, lift: .05, wheel: 'mini', rim: '#d8c9a0', tail: 'bar', bumper: 'chrome', spots: 1, chromeTrim: 1, flare: .035, flareR: .04 },
  { id: 'hirondelle', name: 'Corvane Hirondelle RS', year: 1973, kind: 'Ducktail homologation', desc: 'Thin steel, big heart. The ducktail plants the rear so you can lean on it: the balanced choice.', color: '#f1eee2', color2: '#1d6b3f', num: '63', top: 226, acc: 8.9, grip: 14.5, L: 4.1, W: 1.7, wheel: 'five', rim: '#1d6b3f', spoiler: 'duck', stripe: 1, flareR: .06, twr: .25 },
  { id: 'tempete', name: 'Corvane Tempête Turbo', year: 1978, kind: 'Whale-tail widebody', desc: 'Wide hips, wider powerband. Ferocious on the straights; asks for patience and a tidy exit in the bends.', color: '#22252b', color2: '#d8a83a', num: '78', top: 247, acc: 9.9, grip: 13.6, L: 4.22, W: 1.8, wheel: 'five', rim: '#c9a24a', spoiler: 'whale', flare: .06, flareR: .11, tw: .23, twr: .31, wr: .32, impact: 1 },
  { id: 'mistral', name: 'Corvane Mistral 28', year: 1984, kind: 'Front-engine transaxle', desc: 'Long bonnet, glass hatch, gearbox at the back. Perfect balance and unflappable at high speed.', color: '#2c5c9e', color2: '#e9e4d2', num: '28', top: 236, acc: 8.7, grip: 14.4, L: 4.3, W: 1.76, wheel: 'mesh', rim: '#c4c8cc', light: 'pop', tail: 'wide', spoiler: 'lip', impact: 1,
    deck: [[-1, .66], [-.94, .8], [-.72, .87], [-.4, .88], [0, .87], [.2, .84], [.55, .74], [.82, .62], [.95, .5], [1, .4]], sh: [[-1, .62], [-.94, .74], [-.6, .79], [-.2, .78], [.2, .77], [.55, .69], [.82, .57], [1, .37]], wid: [[-1, .84], [-.9, .93], [-.55, 1], [-.2, .955], [.25, .955], [.6, 1], [.85, .93], [1, .8]],
    cab: { cf: .56, zt: -.12, zr: -.82, ze: -1.92, h: 1.25, wt: .74, bow: .15 }, zf: 1.24, zr: -1.18, fb: .02, rb: .02, flare: .045, flareR: .06, tw: .22, twr: .24 },
  { id: 'vanguard', name: 'Corvane Vanguard Q4', year: 1988, kind: 'AWD supercar', desc: 'Twin turbos, four driven wheels and a hoop wing. Launches like a slingshot, though its weight shows mid-corner.', color: '#c9cbd0', color2: '#26282d', num: '4', top: 252, acc: 10.2, grip: 13.7, rough: .7, L: 4.28, W: 1.84, wheel: 'star', rim: '#b9bcc2', spoiler: 'hoop', smooth: 1, flare: .02, flareR: .05, tw: .24, twr: .3, fb: .05,
    deck: [[-1, .56], [-.94, .7], [-.72, .82], [-.42, .88], [0, .86], [.36, .83], [.62, .73], [.85, .58], [1, .4]], wid: [[-1, .86], [-.9, .95], [-.6, 1], [-.2, .95], [.3, .95], [.6, .985], [.85, .92], [1, .74]] },
  { id: 'solenne', name: 'Corvane Solenne R', year: 1996, kind: 'Modern classic', desc: 'The last of its line: swept lamps, smoothed bumpers, forty years of lessons. Quick everywhere, forgiving nowhere.', color: '#e0b21c', color2: '#26282d', num: '96', top: 242, acc: 9.4, grip: 14.2, L: 4.2, W: 1.78, wheel: 'star', rim: '#c6c9cd', light: 'swept', spoiler: 'lip', smooth: 1, flare: .02, flareR: .06, tw: .22, twr: .28, fb: .055, wr: .325,
    deck: [[-1, .56], [-.94, .72], [-.72, .84], [-.42, .88], [0, .86], [.36, .83], [.62, .74], [.85, .59], [1, .42]] }
].map(c => ({ ...base, rough: 1, lift: 0, ...c }));
/** Smooth keyed curve (monotone-limited Hermite). */
function crv(keys) {
  const n = keys.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return x => { x = clamp(x, keys[0][0], keys[n - 1][0]); let i = 0; while (i < n - 2 && x > keys[i + 1][0]) i++; const h = keys[i + 1][0] - keys[i][0], t = (x - keys[i][0]) / h, a = t * t, b = a * t; return (2 * b - 3 * a + 1) * keys[i][1] + (b - 2 * a + t) * h * m[i] + (3 * a - 2 * b) * keys[i + 1][1] + (b - a) * h * m[i + 1]; };
}
/** Grid surface mirrored in x. rows[i][j]=[x,y,z]; cls(i,j) → bucket key. */
function gridSurf(rows, cls, add, cap) {
  const R = rows.length, C = rows[0].length;
  for (const sx of [1, -1]) {
    const v = [], idx = [], key = []; for (const r of rows) for (const p of r) v.push(p[0] * sx, p[1], p[2]);
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) { const a = i * C + j, b = a + 1, c = a + C, d = c + 1, q = sx > 0 ? [a, b, c, b, d, c] : [a, c, b, b, c, d]; idx.push(...q); key.push(cls(i, j)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals();
    // weld the centreline normal so both halves shade continuously
    const nn = g.attributes.normal; for (let i = 0; i < R; i++) { const k = i * C + C - 1; if (Math.abs(v[k * 3]) < 1e-4) { const l = Math.hypot(nn.getY(k), nn.getZ(k)) || 1; nn.setXYZ(k, 0, nn.getY(k) / l, nn.getZ(k) / l); } }
    const by = {}; key.forEach((k, q) => { if (k) (by[k] ||= []).push(...idx.slice(q * 6, q * 6 + 6)); });
    for (const k in by) { const s = new THREE.BufferGeometry(); s.setAttribute('position', g.attributes.position); s.setAttribute('normal', nn); s.setIndex(by[k]); add(k, s.toNonIndexed()); }
  }
}
function wheelGeo(sp, w, r) {
  const T = [], M = [], h = w / 2, rr = r * .67, lathe = (p, s = 28) => new THREE.LatheGeometry(p.map(q => new THREE.Vector2(q[0], q[1])), s);
  T.push(paint(lathe([[rr - .02, -h * .86], [rr, -h * .95], [r * .86, -h], [r * .96, -h * .9], [r, -h * .66], [r, h * .66], [r * .96, h * .9], [r * .86, h], [rr, h * .95], [rr - .02, h * .86]]), '#17181a'));
  for (const y of [-h * .3, h * .3]) T.push(paint(new THREE.CylinderGeometry(r + .001, r + .001, .012, 28, 1, true), '#050505').translate(0, y, 0));
  const met = sp.wheel === 'five' ? '#d5d8db' : sp.rim; // outer face is +y here
  M.push(paint(lathe([[rr - .035, -h * .8], [rr - .03, h * .35], [rr - .012, h * .8], [rr + .008, h * .97], [rr + .012, h * .9]]), met));
  T.push(paint(new THREE.CylinderGeometry(rr - .03, rr - .03, .02, 24), '#1b1c1f').translate(0, -h * .1, 0));
  M.push(cyl(rr * .62, rr * .62, .02, 20, 0, 0, 0, '#777b80'));
  const spokes = (n, w0, w1, th, y, col, twist = 0) => { for (let i = 0; i < n; i++) { const g = new THREE.BoxGeometry(1, th, 1, 3, 1, 1), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const t = p.getX(k) + .5, z = p.getZ(k), rad = lerp(.035, rr - .015, t), wd = lerp(w0, w1, t) * (1 - .25 * Math.sin(t * Math.PI)); p.setXYZ(k, rad, p.getY(k) + y - .025 * Math.sin(t * Math.PI), z * wd + twist * t); } g.computeVertexNormals(); g.rotateY(i / n * Math.PI * 2); M.push(paint(g, col)); } };
  if (sp.wheel === 'five') { spokes(5, .055, .1, .03, h * .6, sp.rim); }
  if (sp.wheel === 'star') spokes(5, .06, .075, .035, h * .65, sp.rim);
  if (sp.wheel === 'mini') spokes(8, .04, .062, .03, h * .55, sp.rim);
  if (sp.wheel === 'mesh') { spokes(12, .02, .018, .02, h * .6, sp.rim, .05); spokes(12, .02, .018, .02, h * .55, sp.rim, -.05); }
  if (sp.wheel === 'wire') { spokes(18, .008, .008, .008, h * .7, sp.rim, .05); spokes(18, .008, .008, .008, h * .5, sp.rim, -.05); }
  if (sp.wheel === 'disc') { M.push(paint(lathe([[rr - .02, h * .5], [rr * .8, h * .72], [rr * .62, h * .55], [rr * .5, h * .6], [0.001, h * .85]]), sp.rim)); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; T.push(cyl(.016, .016, .02, 8, Math.cos(a) * rr * .72, h * .655, Math.sin(a) * rr * .72, '#16171a')); } }
  M.push(cyl(.034, .042, .035, 14, 0, h * .68 + .005, 0, sp.wheel === 'disc' || sp.wheel === 'wire' ? '#eef0f2' : '#2a2c30'));
  if (sp.wheel !== 'disc' && sp.wheel !== 'wire') for (let i = 0; i < 5; i++) { const a = (i + .5) / 5 * 6.283; M.push(cyl(.008, .008, .02, 6, Math.cos(a) * .056, h * .66, Math.sin(a) * .056, '#e8eaec')); }
  return [T, M].map(l => merge(l).rotateZ(-Math.PI / 2)); // axle → x, outer face → +x
}
const cache = {};
function buildGeo(sp) {
  const B = {}, add = (k, g, col) => { (B[k] ||= []).push(g.attributes.color && !col ? g : paint(g, col || (k === 'under' ? '#0b0c0d' : k === 'inside' ? '#2a211b' : '#ffffff'))); };
  const HL = sp.L / 2, HW = sp.W / 2, c = sp.cab, dk = crv(sp.deck), sh = crv(sp.sh), wd = crv(sp.wid), sl = crv(sp.sill), AR = sp.wr + .045;
  const wheels = [[sp.zf, sp.flare], [sp.zr, sp.flareR]], cock = sp.open ? [-.5, .42] : null;
  let zs = []; for (let i = 0; i <= 46; i++) { const t = i / 46 * 2 - 1; zs.push([Math.sign(t) * (1 - Math.pow(1 - Math.abs(t), 1.25)) * HL, 0]); }
  const hard = []; for (const [w] of wheels) for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI; hard.push(w - Math.cos(a) * AR); if (i === 0) hard.push(w - AR - .003); if (i === 14) hard.push(w + AR + .003); }
  if (cock) hard.push(cock[0] - .015, cock[0], cock[1], cock[1] + .015); else hard.push(c.cf - .04, c.ze + .1);
  zs = zs.map(z => z[0]).filter(z => hard.every(h => Math.abs(h - z) > .022)).concat(hard).sort((a, b) => a - b);
  const xf = [.985, .95, .89, .82, .79, .68, .55, .4, .22, 0], rows = [], under = [], SN = 10;
  for (const z of zs) {
    const t = z / HL, W = wd(t) * HW, s = sl(t), S = sh(t), D = Math.max(dk(t), S + .01); let ay = s, fl = 0;
    for (const [w, f] of wheels) { const q = Math.abs(z - w); if (q <= AR + .0005) ay = Math.max(s, sp.wr + Math.sqrt(Math.max(0, AR * AR - q * q))); fl += f * Math.exp(-Math.pow(q / (AR * 1.2), 4)); }
    const e = smooth(.5, 1, Math.abs(t)), zz = (x) => z - Math.sign(t) * sp.bow * e * Math.pow(x / HW, 2), row = [];
    const fx = y => { const q = clamp((y - s) / (S - s), 0, 1), f = q < .4 ? 1 - .07 * (1 - q / .4) ** 2 : 1 - .1 * ((q - .4) / .6) ** 2; return W * f + fl * (1 - .55 * q * q); };
    const top = Math.max(S, ay + .03);
    for (let j = 0; j <= SN; j++) { const y = lerp(ay, top, j / SN), x = fx(y); row.push([x, y, zz(x)]); }
    const xs = row[SN][0], inC = cock && z >= cock[0] - .0001 && z <= cock[1] + .0001, fb = sp.fb * smooth(.1, .5, t) * (1 - .6 * smooth(.8, 1, t)) + sp.rb * smooth(-.1, -.5, t) * (1 - smooth(-.8, -1, t));
    for (const f of xf) { const x = xs * f; let y = Math.max(top, 0) + (D - S) * Math.pow(1 - Math.pow(f, 2.3), .75) + fb * Math.exp(-(((f - .74) / .2) ** 2)); if (inC && f < .8) y = .36; row.push([x, y, zz(x)]); }
    rows.push(row); const xi = Math.min(W - .28, row[0][0]), x0 = row[0][0]; under.push([[x0, ay, zz(x0)], [xi, ay, zz(xi)], [xi, s, zz(xi)], [0, s, zz(0)]]);
  }
  const n = rows.length, mid = i => (zs[i] + zs[i + 1]) / 2;
  gridSurf(rows, (i, j) => { const z = mid(i); if (j > SN && !cock && z > c.ze + .3 && z < c.cf - .1 && j > SN + 3) return 'inside'; if (cock && z > cock[0] - .02 && z < cock[1] + .02 && j >= SN + 4) return 'inside'; return 'paint'; }, add);
  // reversed winding: underside faces down
  for (const sx of [1, -1]) { const p = []; for (let i = 0; i < n - 1; i++) for (let j = 0; j < 3; j++) { const q = [under[i][j], under[i][j + 1], under[i + 1][j], under[i + 1][j + 1]].map(v => [v[0] * sx, v[1], v[2]]); (sx > 0 ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2]).forEach(k => p.push(...q[k])); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); add('under', g); }
  for (const [i, dir] of [[0, -1], [n - 1, 1]]) { // closed nose and tail
    const o = rows[i], per = [...o.map(p => p), ...o.slice(0, -1).reverse().map(p => [-p[0], p[1], p[2]])], cy = (o[0][1] + o[o.length - 1][1]) / 2, p = [], ctr = [0, cy, o[o.length - 1][2] + dir * .015];
    for (let k = 0; k < per.length; k++) { const a = per[k], b = per[(k + 1) % per.length]; p.push(...ctr, ...(dir > 0 ? a : b), ...(dir > 0 ? b : a)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); add('paint', g);
  }
  // Greenhouse
  let roof = null; if (!sp.open) {
    const Y = crv([[c.ze, dk(c.ze / HL) - .02], [lerp(c.ze, c.zr, .5), lerp(dk(c.ze / HL), c.h, .64)], [c.zr, c.h - .035], [lerp(c.zr, c.zt, .55), c.h], [c.zt, c.h - .045], [lerp(c.zt, c.cf, .5), lerp(c.h - .045, dk(c.cf / HL), .47)], [c.cf, dk(c.cf / HL) - .02]]);
    const B1 = lerp(c.zr, c.zt, .22), st = [c.ze, ...[.12, .25, .4, .55, .7, .84].map(t => lerp(c.ze, c.zr, t)), c.zr, B1 - .045, B1 + .045, ...[.45, .65, .85].map(t => lerp(c.zr, c.zt, t)), c.zt, ...[.12, .3, .5, .7, .87].map(t => lerp(c.zt, c.cf, t)), c.cf], g = [];
    for (const z of st) { const t = z / HL, xb = wd(t) * HW * .885, y0 = Math.min(sh(t) + .015, Y(z)), y1 = Y(z), hh = Math.max(0, (y1 - y0)), full = hh / (c.h - .77), xt = lerp(xb, HW * c.wt * (z < c.zr ? lerp(.9, 1, (z - c.ze) / (c.zr - c.ze)) : 1), clamp(full, 0, 1));
      const bow = c.bow * (smooth(c.zt - .35, c.cf, z) - .8 * smooth(c.zr + .2, c.ze, z)), row = [], push = (x, y) => row.push([x, y, z + bow * (1 - (x / xb) ** 2)]);
      const crown = Math.min(.07, hh * .3), sideTop = y0 + (hh - crown) * .9; push(xb, y0 - .03); for (const q of [0.03, .1, .5, .94]) push(lerp(xb, xt, q ** 1.15), lerp(y0, sideTop, q)); push(xt * .965, lerp(sideTop, y1 - crown, .75)); push(xt * .91, y1 - crown * .72); for (const q of [.86, .6, .3, 0]) push(xt * q, y1 - crown * (q / .93) ** 2 * .62); g.push(row); }
    const nr = 7, ntI = st.indexOf(c.zt), nb = st.indexOf(B1 - .045);
    gridSurf(g, (i, j) => { const screen = i >= ntI, rear = i < nr; if (j === 0) return 'paint'; if (j <= 3) { if (rear) return i >= 4 && j > 1 ? 'glass' : 'paint'; if (i === nb) return 'pillar'; if (screen && i >= ntI + 4) return 'paint'; return j === 1 ? 'trim' : 'glass'; } if (j <= 6) return 'paint'; if (screen) return i === st.length - 2 ? 'under' : 'glass'; if (rear) return i >= (sp.id === 'mistral' ? 1 : 3) && i < 7 ? 'glass' : 'paint'; return 'paint'; }, add);
    roof = g;
  }
  // Ray helpers against the finished skin
  // (every ray is axis-aligned, so a 2D triangle test on a flat array is enough and very fast)
  const tri = merge([...B.paint, ...(B.glass || []), ...(B.pillar || []), ...(B.trim || []), ...(B.inside || [])]).attributes.position.array;
  const ray = (o, d) => {
    const ax = d[0] ? 0 : d[1] ? 1 : 2, u = (ax + 1) % 3, v = (ax + 2) % 3, dir = d[ax], pu = o[u], pv = o[v]; let best = -1e9, bi = -1;
    for (let i = 0; i < tri.length; i += 9) {
      const au = tri[i + u] - pu, bu = tri[i + 3 + u] - pu, cu = tri[i + 6 + u] - pu; if ((au > 0 && bu > 0 && cu > 0) || (au < 0 && bu < 0 && cu < 0)) continue;
      const av = tri[i + v] - pv, bv = tri[i + 3 + v] - pv, cv = tri[i + 6 + v] - pv, wa = bu * cv - bv * cu, wb = cu * av - cv * au, wc = au * bv - av * bu, D = wa + wb + wc;
      if (Math.abs(D) < 1e-7 || wa / D < -1e-6 || wb / D < -1e-6 || wc / D < -1e-6) continue;
      const h = (tri[i + ax] * wa + tri[i + 3 + ax] * wb + tri[i + 6 + ax] * wc) / D; if (-h * dir > best) { best = -h * dir; bi = i; }
    }
    if (bi < 0) return null; const p = new THREE.Vector3(...o).setComponent(ax, -best * dir), q = k => new THREE.Vector3(tri[bi + k], tri[bi + k + 1], tri[bi + k + 2]), a = q(0), n = q(3).sub(a).cross(q(6).sub(a)).normalize(); return { p, n };
  };
  const F = (x, y) => ray([x, y, 5], [0, 0, -1]), R = (x, y) => ray([x, y, -5], [0, 0, 1]), SD = (y, z, s = 1) => ray([3 * s, y, z], [-s, 0, 0]), T = (x, z) => ray([x, 4, z], [0, -1, 0]);
  const strip = (pts, w, up, key, col, off = .004) => { // ribbon following surface points; `up` = width direction
    const p = []; pts = pts.filter(Boolean); for (let i = 0; i < pts.length - 1; i++) { const q = [pts[i], pts[i + 1]].flatMap(h => [-1, 1].map(k => [h.p.x + up[0] * w * k / 2 + h.n.x * off, h.p.y + up[1] * w * k / 2 + h.n.y * off, h.p.z + up[2] * w * k / 2 + h.n.z * off])); p.push(...q[0], ...q[1], ...q[2], ...q[1], ...q[3], ...q[2]); }
    if (!p.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); add(key, g, col); };
  const patch = (fn, nu, nv, key, col, off = .006) => { const g = [], uv = [], p = [], nn = []; for (let i = 0; i <= nv; i++) for (let j = 0; j <= nu; j++) { const h = fn(j / nu, i / nv); g.push(h && [h.p.x + h.n.x * off, h.p.y + h.n.y * off, h.p.z + h.n.z * off, j / nu, i / nv, h.n]); } for (let i = 0; i < nv; i++) for (let j = 0; j < nu; j++) { const a = i * (nu + 1) + j; for (const k of [a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1]) { const v = g[k]; if (!v) { p.length -= p.length % 9; uv.length = p.length / 3 * 2; nn.length = p.length; break; } p.push(v[0], v[1], v[2]); uv.push(v[3], v[4]); nn.push(v[5].x, v[5].y, v[5].z); } } if (!p.length) return;
    for (let i = 0; i < p.length; i += 9) { const e = [3, 4, 5].map(k => p[i + k] - p[i + k - 3]), f = [6, 7, 8].map(k => p[i + k] - p[i + k - 6]), cx = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; if (cx[0] * nn[i] + cx[1] * nn[i + 1] + cx[2] * nn[i + 2] < 0) { for (const [a, w] of [[p, 3], [nn, 3], [uv, 2]]) for (let k = 0; k < w; k++) { const o = i / 3 * w, t = a[o + w + k]; a[o + w + k] = a[o + 2 * w + k]; a[o + 2 * w + k] = t; } } }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); add(key, q, col); };
  const lin = (a, b, k, f) => Array.from({ length: k + 1 }, (_, i) => f(lerp(a, b, i / k))), dark = '#121314';
  const door = sp.open ? [-.42, .34] : [B1of(c) - .02, c.cf - .16], z2t = z => z / HL;
  for (const s of [1, -1]) {
    for (const z of door) strip(lin(.27, sh(z2t(z)) - .012, 8, y => SD(y, z, s)), .011, [0, 0, 1], 'matte', dark);
    strip(lin(door[0], door[1], 10, z => SD(.27, z, s)), .011, [0, 1, 0], 'matte', dark);
    const hy = sh(z2t(door[0])) - .085, hd = SD(hy, door[0] + .13, s); if (hd) { add(sp.impact || sp.smooth ? 'matte' : 'chrome', new THREE.BoxGeometry(.03, .022, .13).translate(hd.p.x + s * .012, hy, door[0] + .13), sp.impact || sp.smooth ? '#1a1b1d' : '#ffffff'); }
    if (sp.chromeTrim) strip(lin(sp.zr + AR + .06, sp.zf - AR - .06, 12, z => SD(.235, z, s)), .025, [0, 1, 0], 'chrome', '#fff', .008);
    const mz = sp.open ? .5 : c.cf - .3, my = sh(z2t(mz)) + .02, mh = SD(my - .05, mz, s); if (mh) { const X = mh.p.x + s * .1; add(sp.impact || sp.smooth ? 'paint' : 'chrome', new THREE.SphereGeometry(1, 14, 10).applyMatrix4(mat4(X, my + .09, mz, 0, 0, 0, .085, .055, .05))); add('chrome', new THREE.CircleGeometry(.07, 14).applyMatrix4(mat4(X, my + .09, mz - .048, 0, Math.PI, 0, 1, .66, 1))); add('matte', cyl(.012, .016, .14, 6, X - s * .06, my + .035, mz, '#222', 0, 0, -s * .9)); }
    // rocker shade line + arches read from geometry; racing roundel on the door
    if (sp.num) { const zc = (door[0] + door[1]) / 2 - .02, yc = lerp(.27, sh(z2t(zc)), .56), r = .215; patch((u, v) => SD(yc + (v - .5) * 2 * r, zc + (s > 0 ? -1 : 1) * (u - .5) * 2 * r, s), 6, 6, 'round', '#fff'); }
    if (sp.stripe) { patch((u, v) => SD(lerp(.27, .33, v), lerp(sp.zr + AR + .05, sp.zf - AR - .05, u), s), 14, 1, 'gloss', sp.color2, .006); }
  }
  function B1of(c) { return lerp(c.zr, c.zt, .22); }
  // bonnet & engine lid shut lines
  const bz = sp.open ? .72 : c.cf + .1, fz = HL * .84, lz = [HL * -.62, HL * -.9];
  for (const s of [1, -1]) { strip(lin(bz, fz, 10, z => T(s * lerp(.5, .3, (z - bz) / (fz - bz)) * HW * 1.1, z)), .01, [1, 0, 0], 'matte', dark); if (!sp.spoiler || sp.spoiler === 'hoop' || sp.spoiler === 'lip') strip(lin(lz[0], lz[1], 6, z => T(s * .46 * HW, z)), .01, [1, 0, 0], 'matte', dark); }
  strip(lin(-.33 * HW, .33 * HW, 8, x => T(x, fz)), .01, [0, 0, 1], 'matte', dark);
  if (sp.color2 && !sp.stripe) for (const s of (sp.spots || sp.smooth || sp.impact) ? [] : [0]) patch((u, v) => T((u - .5) * .3, lerp(bz + .02, HL * .93, v)), 2, 12, 'gloss', sp.color2);
  if (sp.id === 'montagnard') { patch((u, v) => T((u - .5) * 2 * .37 * HW * 1.2, lerp(bz + .03, HL * .8, v)), 8, 10, 'gloss', '#17191b'); patch((u, v) => T((u - .5) * .9, lerp(c.zr + .05, c.zt - .04, v)), 8, 8, 'gloss', sp.color2); }
  if (sp.id === 'mistral' || sp.id === 'tempete') for (const s of [1, -1]) for (const q of [0, 1]) patch((u, v) => SD(lerp(.31, .345, v) + q * .05, lerp(sp.zr + AR + .05, sp.zf - AR - .05, u), s), 12, 1, 'gloss', sp.color2);
  // engine grille
  if (sp.id !== 'mistral') { const gz = sp.spoiler === 'duck' || sp.spoiler === 'whale' ? [-.7, -.76] : [-.68, -.78]; for (let i = 0; i < 6; i++) { const z = lerp(gz[0], gz[1], i / 5) * HL; strip(lin(-.24, .24, 5, x => T(x, z)), .022, [0, 0, 1], i % 2 && !sp.smooth && !sp.impact ? 'chrome' : 'matte', i % 2 && !sp.smooth && !sp.impact ? '#fff' : dark, .014 + (i % 2) * .004); } }
  // sweep bar along nose/tail in plan
  const bar = (front, y, h, d, xm, key, col, off = 0) => { const pr = lin(-xm, xm, 18, x => (front ? F : R)(x * HW, y)).map((q, i) => q || null), pts = []; const ok = [pr[9]]; for (const s of [1, -1]) for (let i = 9 + s; pr[i] && pr[i - s] && Math.abs(pr[i].p.z - pr[i - s].p.z) < .17; i += s) s > 0 ? ok.push(pr[i]) : ok.unshift(pr[i]); ok.forEach(q => q && pts.push([q.p.x, q.p.z])); // stop where the nose or tail turns into the flank
    if (pts.length < 4) return; const D = front ? 1 : -1, sec = [[-h / 2, -.03], [-h / 2, d * .6], [-h * .28, d], [h * .28, d], [h / 2, d * .6], [h / 2, -.03]], rw = pts.map(p => sec.map(s => [p[0] * (1 + s[1] * .12), y + s[0], p[1] + D * (s[1] + off)])), v = [], ix = [], C = sec.length;
    for (const r of rw) for (const p of r) v.push(...p); for (let i = 0; i < rw.length - 1; i++) for (let j = 0; j < C - 1; j++) { const a = i * C + j, b = a + 1, c = a + C, e = c + 1; ix.push(...(front ? [a, c, b, b, c, e] : [a, b, c, b, e, c])); }
    for (const [i, fl] of [[0, 0], [rw.length - 1, 1]]) for (let j = 1; j < C - 1; j++) { const a = i * C; ix.push(...((fl ? 1 : 0) ^ (front ? 0 : 1) ? [a, a + j + 1, a + j] : [a, a + j, a + j + 1])); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); const ng = g.toNonIndexed(); ng.computeVertexNormals(); add(key, ng, col); };
  const fy = sl(1) + .06, ry = sl(-1) + .06;
  if (sp.bumper === 'chrome') { bar(1, fy + .02, .09, .06, .84, 'chrome', '#fff', .03); bar(0, ry + .02, .09, .06, .84, 'chrome', '#fff', .03); for (const s of [1, -1]) for (const f of [1, 0]) { const h = (f ? F : R)(s * .3, (f ? fy : ry) + .02); if (h) add('chrome', new THREE.CapsuleGeometry(.024, .11, 4, 8).translate(s * .3, h.p.y + .02, h.p.z + (f ? .1 : -.1))); } }
  else if (sp.bumper === 'body') { bar(1, fy + .01, .15, .045, .92, 'paint'); bar(0, ry + .02, .15, .045, .92, 'paint'); if (!sp.smooth) { bar(1, fy + .02, .035, .02, .9, 'matte', '#17181a', .04); bar(0, ry + .03, .035, .02, .9, 'matte', '#17181a', .04); } if (sp.impact) for (const s of [1, -1]) { const h = R(s * .33, ry + .03); if (h) add('matte', new THREE.BoxGeometry(.07, .11, .08).translate(s * .33, ry + .04, h.p.z - .07), '#17181a'); } }
  bar(1, sl(1) - .055, .05, .05, .8, 'matte', '#151617', -.02); // chin spoiler
  { const h = F(0, fy + .02); if (h) for (let i = 0; i < 3; i++) add('matte', new THREE.BoxGeometry(sp.smooth ? .9 : .5, .014, .02).translate(0, fy - .035 + i * .022, h.p.z + (sp.bumper === 'body' ? .052 : .012)), '#0a0b0c'); }
  // headlamps
  for (const s of [1, -1]) {
    const hx = s * HW * (sp.open ? .68 : .7), hz = HL * (sp.smooth ? .8 : .82), top = T(hx, hz), hy = top ? top.p.y - .075 : .6, r = sp.id === 'perle' || sp.open ? .092 : .1;
    if (sp.light === 'round') { const f = F(hx, hy), z = (f ? f.p.z : hz) + .015; add('paint', new THREE.CylinderGeometry(r + .018, r + .03, .34, 24).applyMatrix4(mat4(hx, hy, z - .16, Math.PI / 2 - .1, 0, 0))); add('chrome', new THREE.TorusGeometry(r + .006, .014, 8, 26).applyMatrix4(mat4(hx, hy + .017, z + .012, -.1, 0, 0))); add('lamp', new THREE.SphereGeometry(r, 18, 8, 0, 6.283, 0, 1.57).applyMatrix4(mat4(hx, hy + .017, z + .006, Math.PI / 2 - .1, 0, 0, 1, .38, 1))); }
    if (sp.light === 'swept') { patch((u, v) => { const a = v * 6.283, q = u; return T(hx + Math.cos(a) * .115 * q, hz + .02 + Math.sin(a) * .16 * q); }, 3, 18, 'matte', '#17181a', .007); patch((u, v) => { const a = v * 6.283; return T(hx + Math.cos(a) * .1 * u, hz + .02 + Math.sin(a) * .145 * u); }, 3, 18, 'lamp', '#fff', .013); }
    if (sp.light === 'pop') { const z = HL * .74, t = T(hx * .9, z); if (t) { add('paint', new THREE.BoxGeometry(.3, .15, .2).applyMatrix4(mat4(hx * .9, t.p.y + .04, z, .08, 0, 0))); add('matte', new THREE.BoxGeometry(.27, .12, .02).applyMatrix4(mat4(hx * .9, t.p.y + .05, z + .098, .08, 0, 0)), '#101112'); add('lamp', new THREE.SphereGeometry(.052, 14, 8, 0, 6.283, 0, 1.57).applyMatrix4(mat4(hx * .9 - .06, t.p.y + .05, z + .106, Math.PI / 2, 0, 0, 1, .4, 1))); add('lamp', new THREE.SphereGeometry(.052, 14, 8, 0, 6.283, 0, 1.57).applyMatrix4(mat4(hx * .9 + .06, t.p.y + .05, z + .106, Math.PI / 2, 0, 0, 1, .4, 1))); } }
    patch((u, v) => F(s * HW * lerp(.5, .72, u), fy + lerp(.105, .15, v)), 4, 1, 'amber', '#fff', .01);
    if (sp.tail === 'dots') for (const q of [0, 1]) { const y = lerp(sl(-.9), dk(-.95), .62) - q * .085, h = R(s * HW * .66, y); if (h) { add('red', new THREE.SphereGeometry(.036, 12, 8).applyMatrix4(mat4(h.p.x, y, h.p.z, 0, 0, 0, 1, 1, .7))); add('chrome', new THREE.TorusGeometry(.038, .008, 6, 16).translate(h.p.x, y, h.p.z - .004)); } }
    else { const y0 = ry + .11, y1 = y0 + (sp.tail === 'wide' ? .12 : .095); patch((u, v) => R(s * HW * lerp(.4, .9, u), lerp(y0, y1, v)), 10, 2, 'red', '#fff', .012); patch((u, v) => R(s * HW * lerp(.68, .78, u), lerp(y0 + .01, y1 - .01, v)), 3, 1, 'amber', '#fff', .016); if (!sp.smooth) patch((u, v) => R(s * HW * lerp(.385, .915, u), lerp(y0 - .013, y1 + .013, v)), 10, 2, 'chrome', '#fff', .007); }
  }
  if (sp.tail === 'bar' && (sp.smooth || sp.impact)) patch((u, v) => R(HW * lerp(-.4, .4, u), ry + lerp(.115, .2, v)), 14, 3, 'red', '#fff', .02);
  { const h = R(0, ry + .06), f = F(0, fy + .02), o = sp.bumper === 'none' ? .012 : sp.bumper === 'chrome' ? .1 : .068; if (h) add('plate', new THREE.PlaneGeometry(.42, .1).applyMatrix4(mat4(0, ry + .03, h.p.z - o, 0, Math.PI, 0))); if (f) add('plate', new THREE.PlaneGeometry(.38, .085).applyMatrix4(mat4(0, fy + .025, f.p.z + o + .012))); }
  // exhausts
  for (const s of sp.open || sp.id === 'perle' ? [1, -1] : sp.smooth || sp.spoiler === 'whale' ? [1, -1, 1.2, -1.2] : [1, 1.22]) { const X = s * .42, h = R(clamp(X, -.5, .5), ry + .03), z = (h ? h.p.z : -HL) - .03; add('chrome', new THREE.CylinderGeometry(.03, .03, .26, 12, 1, true).applyMatrix4(mat4(X, ry - .09, z + .06, Math.PI / 2))); add('matte', new THREE.CircleGeometry(.026, 12).applyMatrix4(mat4(X, ry - .09, z - .05, 0, Math.PI, 0)), '#030303'); }
  // spoilers
  const wing = (pts, xm, key, col, taper = .9) => { const sshape = pts, nx = 12, v = [], ix = [], C = pts.length; for (let i = 0; i <= nx; i++) { const u = i / nx * 2 - 1, e = 1 - .25 * Math.pow(Math.abs(u), 6); for (const [z, y] of sshape) v.push(u * xm, y - .05 * Math.pow(Math.abs(u), 3) * (1 - taper) * 10, lerp(pts[0][0], z, e) + .1 * u * u); } for (let i = 0; i < nx; i++) for (let j = 0; j < C; j++) { const a = i * C + j, b = i * C + (j + 1) % C, c = a + C, d = b + C; ix.push(a, b, c, b, d, c); } for (const i of [0, nx]) for (let j = 1; j < C - 1; j++) ix.push(...(i ? [i * C, i * C + j, i * C + j + 1] : [0, j + 1, j])); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); const q = g.toNonIndexed(); q.computeVertexNormals(); add(key, q, col); };
  const dy = z => dk(z / HL);
  if (sp.spoiler === 'duck') { const z0 = -HL * .7, z1 = -HL * .985; wing([[z0, dy(z0) - .03], [lerp(z0, z1, .5), dy(z0) - .005], [z1, dy(z0) + .055], [z1 - .012, dy(z0) + .035], [-HL * .92, dy(-HL * .92) - .06]], HW * .74, 'paint'); }
  if (sp.spoiler === 'whale') { const z0 = -HL * .66, z1 = -HL * 1.02, y = dy(z0); wing([[z0, y - .06], [z0 - .06, y + .05], [z1, y + .09], [z1 - .02, y + .04], [-HL * .88, y - .16]], HW * .8, 'paint'); wing([[z1 + .12, y + .08], [z1 + .01, y + .155], [z1 - .05, y + .15], [z1 - .03, y + .05]], HW * .83, 'matte', '#18191b'); for (let i = 0; i < 5; i++) add('matte', new THREE.BoxGeometry(.62, .01, .025).translate(0, y + .062 + i * .0065, z0 - .16 - i * .055), '#0a0b0c'); }
  if (sp.spoiler === 'lip') { const z1 = -HL * .955, y = dy(-HL * .9); wing([[z1 + .2, y - .0], [z1 + .02, y + .06], [z1 - .03, y + .05], [z1 + .03, y - .06]], HW * .74, sp.id === 'mistral' ? 'matte' : 'paint', sp.id === 'mistral' ? '#1a1b1d' : undefined); }
  if (sp.spoiler === 'hoop') { const y = dy(-HL * .85) + .2, z1 = -HL * .98; wing([[z1 + .28, y - .01], [z1 + .2, y + .025], [z1, y + .035], [z1 - .02, y + .015], [z1 + .2, y - .015]], HW * .84, 'paint', undefined, 1); for (const s of [1, -1]) { const g = new THREE.BoxGeometry(.05, .34, .26); const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setZ(i, p.getZ(i) * 1.3 + .1); g.computeVertexNormals(); add('paint', g.translate(s * HW * .8, y - .15, z1 + .2)); } }
  if (sp.spots) { const f = F(0, fy + .08), z = (f ? f.p.z : HL) + .1; add('matte', cyl(.014, .014, 1.1, 8, 0, fy + .1, z - .05, '#1b1c1e', 0, 0, Math.PI / 2)); for (const x of [-.45, -.16, .16, .45]) { const zz = z + .02 - x * x * .35; add('matte', cyl(.092, .06, .09, 18, x, fy + .19, zz, '#191a1c', Math.PI / 2)); add('lamp', new THREE.SphereGeometry(.082, 16, 8, 0, 6.283, 0, 1.57).applyMatrix4(mat4(x, fy + .19, zz + .043, Math.PI / 2, 0, 0, 1, .3, 1))); add('chrome', new THREE.TorusGeometry(.088, .009, 6, 20).translate(x, fy + .19, zz + .046)); } for (const s of [1, -1]) for (const w of [sp.zf, sp.zr]) add('matte', box(.22, .26, .015, s * (HW - .1), .24, w - AR - .03, '#141516')); }
  // cabin: seats, wheel, driver
  const sy = sp.open ? .42 : .5, sz = sp.open ? -.18 : lerp(c.zr, c.zt, .3), I = (g, col) => add('matte', g, col), lea = sp.open ? '#7a2f22' : '#3a2f28';
  for (const s of [1, -1]) { I(new THREE.CapsuleGeometry(.17, .3, 4, 10).applyMatrix4(mat4(s * .34, sy + .22, sz - .16, -.22, 0, 0, 1.1, 1, .45)), lea); I(new THREE.CapsuleGeometry(.16, .16, 4, 10).applyMatrix4(mat4(s * .34, sy + .02, sz + .1, Math.PI / 2, 0, 0, 1.15, 1, .5)), lea); }
  const hyd = sp.open ? .98 : c.h - .235, X = .34; I(new THREE.CapsuleGeometry(.155, .2, 4, 12).applyMatrix4(mat4(X, hyd - .36, sz - .02, -.12, 0, 0, 1.15, 1, .8)), '#d9d4c4'); I(new THREE.SphereGeometry(.125, 18, 14).translate(X, hyd, sz + .03), sp.color2 && sp.color2 !== '#26282d' ? sp.color2 : '#c8372d'); I(new THREE.SphereGeometry(.118, 14, 8, .4, 2.34, 1.15, .62).applyMatrix4(mat4(X, hyd, sz + .042, 0, 0, 0, 1, 1, 1)), '#0e1116');
  const wz = sz + .52, wy = sp.open ? .72 : hyd - .27; I(new THREE.TorusGeometry(.165, .014, 8, 24).applyMatrix4(mat4(X, wy, wz, .35, 0, 0)), '#15120f'); for (const s of [1, -1]) I(cyl(.045, .04, .46, 8, X + s * .16, wy - .06, sz + .28, '#d9d4c4', 1.45, 0, 0), '#d9d4c4');
  if (sp.open) { // perspex screen, dash, headrest fairing, leather coaming
    const wr = [], fr = []; for (let i = 0; i <= 16; i++) { const a = i / 16 * 2 - 1, x = a * HW * .74, z = .6 - .42 * a * a, b = T(x, Math.max(z, .45)), y = b ? b.p.y - .01 : .78; wr.push([[x, y, z], [x * .95, y + .2 - .04 * a * a, z - .13]]); fr.push(new THREE.Vector3(x * .95, y + .2 - .04 * a * a, z - .13)); }
    const p = []; for (let i = 0; i < 16; i++) p.push(...wr[i][0], ...wr[i + 1][0], ...wr[i][1], ...wr[i + 1][0], ...wr[i + 1][1], ...wr[i][1]); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); add('glass', g); add('chrome', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(fr), 24, .009, 6)); add('chrome', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wr.map(w => new THREE.Vector3(...w[0]))), 24, .009, 6));
    I(box(1.02, .16, .1, 0, .66, .4, '#2a2320'), '#2a2320'); add('paint', new THREE.SphereGeometry(1, 20, 14).applyMatrix4(mat4(X, .82, -.86, 0, 0, 0, .2, .2, .48)));
    const cw = HW * .755; for (const s of [1, -1]) { const q = lin(cock[0], cock[1], 8, z => T(s * cw, z)).filter(Boolean).map(h => new THREE.Vector3(h.p.x, h.p.y + .006, h.p.z)); if (q.length > 2) add('matte', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 16, .018, 6), '#4a2018'); } const q = lin(-cw, cw, 12, x => T(x, cock[0] - .03)).filter(Boolean).map(h => new THREE.Vector3(h.p.x, h.p.y + .006, h.p.z + .01)); add('matte', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 16, .018, 6), '#4a2018');
  } else { I(box(HW * 1.5, .1, .2, 0, dk(c.cf / HL) - .06, c.cf - .28, '#141313'), '#141313');
    const wp = []; for (const s of [-.28, .22]) strip(lin(0, 1, 6, t => T(s + t * .34, c.cf - .06 - t * .15)), .012, [0, .7, .7], 'matte', '#0c0c0d', .012);
    // screen & side-window bright trim
    for (const s of [1, -1]) { const L = roof.filter((r, i) => i >= 4).map(r => new THREE.Vector3(s * (r[4][0] + .006), r[4][1] + .004, r[4][2])); add(sp.impact || sp.smooth ? 'matte' : 'chrome', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(L), 40, .008, 5), sp.impact || sp.smooth ? '#17181a' : '#fff'); }
  }
  const out = {}; for (const k in B) if (k !== 'trim' && k !== 'pillar') out[k] = merge(B[k]); const tr = [...(B.trim || []), ...(B.pillar || [])].map(g => paint(g, '#141516')); out.matte = merge([out.matte, out.under, out.inside, ...tr]); delete out.under; delete out.inside;
  return { geo: out, wf: wheelGeo(sp, sp.tw, sp.wr), wr: wheelGeo(sp, sp.twr, sp.wr) };
}
let M = null;
export function initCarMaterials(env, low) {
  const mk = (o, rough, metal, extra = {}) => low ? new THREE.MeshPhongMaterial({ envMap: env, combine: THREE.MixOperation, reflectivity: metal > .5 ? .75 : (1 - rough) * .22, shininess: 90 * (1 - rough) + 4, specular: rough > .7 ? '#151515' : '#777', ...o, ...extra }) : new THREE.MeshStandardMaterial({ envMap: env, roughness: rough, metalness: metal, ...o, ...extra });
  M = { mk, matte: mk({ vertexColors: true, side: THREE.DoubleSide }, .85, 0), gloss: mk({ vertexColors: true }, .3, 0), chrome: mk({ color: '#e6e9ec', side: THREE.DoubleSide }, .14, 1), rim: mk({ vertexColors: true, side: THREE.DoubleSide }, .32, low ? .3 : .75), tyre: mk({ vertexColors: true }, .9, 0), glass: mk({ color: '#1b2a30', transparent: true, opacity: .62, side: THREE.DoubleSide, depthWrite: false }, .05, .1, low ? { reflectivity: .3 } : {}), lamp: mk({ color: '#fdf8e6', emissive: '#8a8468' }, .1, 0), amber: mk({ color: '#e8820c', emissive: '#5a2a00' }, .25, 0) };
  const blob = canvas(64, 128, (g) => { g.filter = 'blur(7px)'; g.fillStyle = '#000'; g.fillRect(13, 12, 38, 104); }); M.blob = new THREE.MeshBasicMaterial({ map: tex(blob), transparent: true, opacity: .62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}
export function makeCar(sp, color = sp.color, num = sp.num, shadow = false) {
  const G = cache[sp.id] ||= buildGeo(sp), root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const mats = { ...M, paint: M.mk({ color, side: THREE.DoubleSide }, .22, .05), red: M.mk({ color: '#b3130c', emissive: '#4a0400' }, .2, 0) };
  mats.round = M.mk({ map: tex(canvas(128, 128, g => { g.fillStyle = color; g.fillRect(0, 0, 128, 128); g.fillStyle = '#111'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.fillStyle = '#f6f2e4'; g.beginPath(); g.arc(64, 64, 57, 0, 7); g.fill(); g.fillStyle = '#111'; g.font = `bold ${num.length > 2 ? 54 : 72}px "Arial Narrow",Arial,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(num, 64, 68); }), { rep: false }) }, .35, 0);
  mats.plate = M.mk({ map: tex(canvas(256, 60, g => { g.fillStyle = '#15171a'; g.fillRect(0, 0, 256, 60); g.strokeStyle = '#e9e5d6'; g.lineWidth = 3; g.strokeRect(4, 4, 248, 52); g.fillStyle = '#f0ecdc'; g.font = 'bold 42px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(`${sp.year % 100} CV ${num.padStart(2, '0')}`, 128, 33); }), { rep: false }) }, .5, 0);
  for (const k in G.geo) { const m = new THREE.Mesh(G.geo[k], mats[k]); m.name = k; m.castShadow = shadow && k !== 'glass'; if (k === 'glass') m.renderOrder = 3; body.add(m); }
  body.position.y = sp.lift; const wheels = [];
  for (const [x, z, f] of [[1, sp.zf, 1], [-1, sp.zf, 1], [1, sp.zr, 0], [-1, sp.zr, 0]]) {
    const w = f ? sp.tw : sp.twr, st = new THREE.Group(), spin = new THREE.Group(), face = new THREE.Group(), g = f ? G.wf : G.wr; st.position.set(x * (sp.W / 2 + (f ? sp.flare : sp.flareR) * .8 - w / 2 - .015), sp.wr, z);
    if (x < 0) face.rotation.y = Math.PI; const a = new THREE.Mesh(g[0], M.tyre), b = new THREE.Mesh(g[1], M.rim); a.castShadow = shadow; face.add(a, b); spin.add(face); st.add(spin); root.add(st); wheels.push({ st, spin, f });
  }
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(sp.W * 1.55, sp.L * 1.22).rotateX(-Math.PI / 2), M.blob); blob.position.y = .025; blob.renderOrder = 1; root.add(blob); if (shadow) blob.visible = false;
  return { root, body, wheels, sp, red: mats.red, blob, dispose() { for (const k of ['paint', 'red', 'round', 'plate']) { mats[k].map?.dispose(); mats[k].dispose(); } } };
}
