// Arcade-sim car dynamics, collisions and AI driving.
import { clamp, lerp, smooth } from './util.js';
import { S, N, STEP, LENGTH, FINISH_S, WATER, ground, roadPos } from './track.js';
export class Car {
  constructor(sp, stats) { this.sp = sp; this.st = stats || sp; this.in = { t: 0, b: 0, s: 0, h: 0 }; this.lane = 0; this.place(0, 0); }
  place(s, lat) { const p = roadPos(s, lat); Object.assign(this, { x: p.x, z: p.z, h: p.h, vx: 0, vz: 0, vy: 0, yr: 0, steer: 0, gear: 1, rpm: 900, shift: 0, slip: 0, pitch: 0, roll: 0, spin: 0, off: 0, air: 0, wet: 0, lat, s, v: 0, kick: 0, leaf: 0, stuck: 0, ax: 0, alat: 0 }); this.n = null; const g = ground(p.x, p.z); this.y = g.y; this.n = g.n; }
  step(dt) {
    const I = this.in, st = this.st, sn = Math.sin(this.h), cs = Math.cos(this.h); let vf = this.vx * sn + this.vz * cs, vl = this.vx * cs - this.vz * sn;
    const g0 = ground(this.x, this.z, this.n.i), n = g0.n; this.n = n; this.s = n.s; this.lat = n.lat;
    const off = smooth(n.hw + .3, n.hw + 1.8, n.d); this.off = off; const rough = st.rough ?? 1, wet = g0.y < WATER - .15 ? 1 : 0; this.wet = wet;
    const grip = st.grip * lerp(1, .62 + .14 * (1 - rough), off) * (this.air ? .15 : 1), top = st.top / 3.6;
    this.steer += clamp(I.s - this.steer, -dt * (Math.abs(I.s) < .1 ? 7 : 4.6), dt * (Math.abs(I.s) < .1 ? 7 : 4.6));
    // longitudinal
    let a = 0; const av = Math.abs(vf); this.shift = Math.max(0, this.shift - dt);
    if (I.t > 0) a += st.acc * I.t * (vf < 0 ? 1.6 : Math.max(0, 1 - Math.pow(av / top, 1.9))) * (this.shift > 0 ? .35 : 1) * (this.air ? 0 : 1);
    if (I.b > 0) a -= vf > .6 ? 15.5 * I.b * (this.air ? 0 : 1) : (vf > -11 ? 6 * I.b : 0);
    a -= Math.sign(vf) * Math.min(av / dt, (I.t ? .1 : 1.5) + (I.h ? 6.5 : 0) + off * rough * (2.2 + av * .13) + wet * (6 + av * 2.2));
    const e = 1.2, gf = ground(this.x + sn * e, this.z + cs * e, n.i).y, gb = ground(this.x - sn * e, this.z - cs * e, n.i).y, gl = ground(this.x + cs * .75, this.z - sn * .75, n.i).y, gr = ground(this.x - cs * .75, this.z + sn * .75, n.i).y, pf = (gf - gb) / (2 * e), pl = (gl - gr) / 1.5, steep = s => s * (Math.abs(s) > .55 ? 26 : 5.5);
    if (!this.air) { if (av > .4 || Math.abs(pf) > .3) a -= steep(pf); vl -= steep(pl) * dt * (Math.abs(pl) > .3 ? 1 : .15); }
    vf += a * dt; if (!I.t && !I.b && Math.abs(vf) < .15 && Math.abs(pf) < .25) vf = 0;
    // yaw: bicycle steering limited by available grip
    const ang = this.steer * lerp(.56, .1, smooth(2, 52, av)), lim = grip * (I.h ? 1.5 : 1.12) / Math.max(4, av); let want = clamp(vf * Math.tan(ang) / 2.45, -lim, lim); if (I.h && av > 6) want *= 1.35;
    this.yr += (want - this.yr) * Math.min(1, dt * (this.air ? .5 : 9)); this.h += (this.yr + this.kick) * dt; this.kick *= Math.exp(-dt * 4.5);
    const cut = Math.min(Math.abs(vl), grip * (I.h ? .5 : 1.18) * dt); vl -= Math.sign(vl) * cut; vf += Math.sign(vf) * cut * Math.min(.5, Math.abs(vl) * .03) * (I.t ? 1 : 0);
    this.slip = lerp(this.slip, clamp((Math.abs(vl) - 1.1) / 5 + (I.h && av > 6 ? .35 : 0) + (I.b && av > 22 ? .18 : 0), 0, 1), Math.min(1, dt * 10));
    // world velocity is kept while the nose turns, so excess yaw becomes slip
    this.vx = sn * vf + cs * vl; this.vz = cs * vf - sn * vl;
    this.x += this.vx * dt; this.z += this.vz * dt; this.v = vf; this.spin += vf / this.sp.wr * dt; this.ax = a; this.alat = this.yr * vf;
    // vertical
    const gy = Math.max(ground(this.x, this.z, n.i).y, WATER - .75); this.vy -= 15 * dt; const ny = this.y + this.vy * dt;
    if (ny <= gy + .05) { if (this.air > .25 && this.vy < -3) this.land = -this.vy; this.vy = clamp((gy - this.y) / dt, -9, 7); this.y = gy; this.air = 0; } else { this.y = ny; this.air += dt; }
    const kk = Math.min(1, dt * 12); if (!this.air) { this.pitch += (Math.atan(pf) - this.pitch) * kk; this.roll += (Math.atan(pl) - this.roll) * kk; }
    // automatic gearbox
    const G = [0, .19, .34, .52, .74, 1.02], r = av / top; if (this.shift <= 0) { if (this.gear < 5 && r > G[this.gear] * .97) { this.gear++; this.shift = .16; this.blip = 1; } else if (this.gear > 1 && r < G[this.gear - 1] * .74) { this.gear--; this.shift = .1; this.blip = 2; } }
    const tgt = clamp(1000 + 6300 * r / G[this.gear], 950, 7400) + (I.t && av < 4 ? 1800 : 0); this.rpm += (tgt - this.rpm) * Math.min(1, dt * 11);
  }
}
const probes = c => { const o = c.sp.L * .27, sn = Math.sin(c.h), cs = Math.cos(c.h); return [o, -o].map(k => [c.x + sn * k, c.z + cs * k, k]); };
function kickFrom(c, k, nx, nz, imp) { const side = nx * Math.cos(c.h) - nz * Math.sin(c.h); c.kick = clamp(c.kick + side * Math.sign(k) * imp * .11, -1.7, 1.7); }
/** Resolve one car against scenery. emit(kind, strength, x, y, z, collider). */
export function collideWorld(c, world, dt, emit) {
  const r = c.sp.W * .5; c.leaf = 0;
  for (const pr of probes(c)) {
    const list = world.grid.get(Math.floor(pr[0] / 12) * 4096 + Math.floor(pr[1] / 12)); if (!list) continue;
    for (const o of list) { if (o.dead) continue; let px = pr[0], pz = pr[1], dx = px - o.x, dz = pz - o.z, nx, nz, pen; if (dx * dx + dz * dz > (o.r + r + 1.5) ** 2) continue;
      if (o.box) { const cs = Math.cos(o.ry), sn = Math.sin(o.ry), lx = dx * cs - dz * sn, lz = dx * sn + dz * cs, qx = clamp(lx, -o.hx, o.hx), qz = clamp(lz, -o.hz, o.hz); let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez); if (d > r) continue; if (d < 1e-4) { const ax = o.hx - Math.abs(lx), az = o.hz - Math.abs(lz); if (ax < az) { ex = Math.sign(lx) || 1; ez = 0; pen = ax + r; } else { ex = 0; ez = Math.sign(lz) || 1; pen = az + r; } } else { ex /= d; ez /= d; pen = r - d; } nx = ex * cs + ez * sn; nz = -ex * sn + ez * cs; }
      else { const d = Math.hypot(dx, dz), R = o.r + r; if (d >= R) continue; nx = dx / (d || 1); nz = dz / (d || 1); pen = R - d; }
      const sp = Math.hypot(c.vx, c.vz);
      if (o.k === 'leaf') { const f = Math.exp(-dt * 2.4); c.vx *= f; c.vz *= f; c.leaf = 1; o.touch = 1; if (sp > 1) { if (!o.sq) emit('leaf', sp, px, c.y + .6, pz, o); world.hit(o); } continue; }
      if (o.k === 'break') { if (sp < 1.5) { c.x += nx * pen; c.z += nz * pen; continue; } world.hit(o, c.vx, c.vz, sp); const f = o.type === 'bale' ? .8 : o.type === 'fence' ? .9 : .97; c.vx *= f; c.vz *= f; emit(o.s, sp * (o.type === 'post' ? .4 : .7), o.x, c.y + .6, o.z, o); if (o.type !== 'post') kickFrom(c, pr[2], nx, nz, sp * .15); continue; }
      c.x += nx * pen; c.z += nz * pen; const vn = c.vx * nx + c.vz * nz; if (vn < 0) { const imp = -vn; c.vx += nx * imp * 1.32; c.vz += nz * imp * 1.32; const f = 1 - Math.min(.3, imp * .02); c.vx *= f; c.vz *= f; kickFrom(c, pr[2], nx, nz, imp); if (imp > 1.2) emit(o.s, imp, px - nx * r, c.y + .5, pz - nz * r, o); } }
  }
}
export function collideCars(a, b, emit) {
  const dx = a.x - b.x, dz = a.z - b.z; if (dx * dx + dz * dz > 32 || Math.abs(a.y - b.y) > 1.6) return;
  for (const p of probes(a)) for (const q of probes(b)) { const ex = p[0] - q[0], ez = p[1] - q[1], d = Math.hypot(ex, ez), R = (a.sp.W + b.sp.W) * .48; if (d >= R || d < 1e-4) continue; const nx = ex / d, nz = ez / d, pen = (R - d) / 2; a.x += nx * pen; a.z += nz * pen; b.x -= nx * pen; b.z -= nz * pen; const vn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; if (vn < 0) { const j = -vn * .68; a.vx += nx * j; a.vz += nz * j; b.vx -= nx * j; b.vz -= nz * j; for (const c of [a, b]) { c.vx *= .985; c.vz *= .985; } kickFrom(a, p[2], nx, nz, -vn * .8); kickFrom(b, q[2], -nx, -nz, -vn * .8); if (-vn > .7) emit('car', -vn, (p[0] + q[0]) / 2, (a.y + b.y) / 2 + .5, (p[1] + q[1]) / 2, a, b); } }
}
/** Lane-following driver with traffic avoidance. skill scales pace; stopAt parks the car. */
export function drive(c, cars, dt, skill, stopAt = 0) {
  const v = Math.max(0, c.v), i = c.n.i, look = 7 + v * .42; let vmax = c.st.top / 3.6 * (.62 + .38 * skill); const g = c.st.grip * skill * .92;
  for (let k = 2, D = Math.ceil((v * v / 20 + 14) / STEP); k < D; k += 2) { const p = S[Math.min(N, i + k)], vc = Math.sqrt(g / Math.max(Math.abs(p.k), .0006)); vmax = Math.min(vmax, Math.sqrt(vc * vc + 2 * 9 * k * STEP)); }
  if (stopAt) { const d = stopAt - c.s; vmax = Math.min(vmax, d > .5 ? Math.sqrt(2 * 5.2 * d) : 0); }
  const kk = S[Math.min(N, i + Math.round(look / STEP) + 6)].k; let lane = c.home + clamp(kk * 70, -1.7, 1.7); // apex toward the inside
  for (const o of cars) { if (o === c) continue; const ds = o.s - c.s; if (ds > -3.5 && ds < 9 + v * .75 && (c.v > o.v - 1.5 || ds < 7)) { if (Math.abs(o.lat - c.lat) < 2.3 || Math.abs(o.lat - lane) < 2.2) lane = o.lat > 0 ? Math.min(lane, o.lat - 2.6) : Math.max(lane, o.lat + 2.6); if (ds > 0 && ds < 7 && Math.abs(o.lat - c.lat) < 1.7) vmax = Math.min(vmax, o.v + ds * .6 - 1); } }
  c.lane += clamp(clamp(lane, -3.4, 3.4) - c.lane, -dt * 3.2, dt * 3.2);
  const t = roadPos(Math.min(c.s + look, LENGTH + 20), c.lane), e = Math.atan2(t.x - c.x, t.z - c.z) - c.h, er = Math.atan2(Math.sin(e), Math.cos(e)), maxA = lerp(.56, .1, smooth(2, 52, v));
  c.in.s = clamp(Math.atan(2 * 2.45 * Math.sin(er) / look) / maxA * 1.15, -1, 1); c.in.h = 0; c.in.t = v < vmax - .3 ? 1 : v < vmax + .5 ? .4 : 0; c.in.b = v > vmax + 1.2 ? clamp((v - vmax) / 5, .2, 1) : 0; if (stopAt && vmax === 0) { c.in.t = 0; c.in.b = c.v > .7 ? 1 : 0; if (c.v < .7) { c.vx *= .8; c.vz *= .8; } }
}
