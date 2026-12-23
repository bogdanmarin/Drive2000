import { clamp, lerp, damp, TAU } from './util.js';
import { ROAD_HALF, FINISH_S } from './track.js';

export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const GEAR_FRACS = [0.24, 0.40, 0.56, 0.72, 0.87, 1.0];

export class CarEntity {
  constructor(car, spec, track, world, opts = {}) {
    this.car = car; this.spec = spec; this.track = track; this.world = world;
    this.isPlayer = !!opts.isPlayer;
    this.rW = car.dims.wheelR;
    this.wb = car.dims.wheelBase;
    this.vmax = spec.stats.top / 3.6;
    this.accelBase = ((100 / 3.6) / spec.stats.accel) * 1.72;
    this.grip = spec.stats.grip;
    this.aLat = 10.0 * this.grip;
    this.x = 0; this.y = 0; this.z = 0; this.heading = 0;
    this.vx = 0; this.vz = 0; this.vf = 0; this.vr = 0; this.yawRate = 0;
    this.steer = 0; this.visSteer = 0; this.gear = 1; this.rpmN = 0.12; this.shiftT = 0;
    this.s = 0; this.t = 0; this.idx = 0; this.offroad = 0; this.water = 0; this.slip = 0; this.softHit = 0;
    this.throttle = 0; this.brake = 0; this.handbrake = false; this.steerIn = 0;
    this.wheelSpin = 0; this.roll = 0; this.pitch = 0; this.ySmooth = 0; this.accSm = 0; this.prevVf = 0;
    this.stuckT = 0; this.finished = false; this.finishTime = 0; this.rustleT = 0; this.dustT = 0;
    this.aiTop = 55; this.v = 0; this.aiLane = 0; this.aiPhase = Math.random() * 6;
    this.onImpact = null; this.onShift = null; this.onRustle = null;
  }

  place(s, t, headingOff = 0) {
    const f = this.track.frame(s);
    this.x = f.x + f.nx * t; this.z = f.z + f.nz * t;
    this.heading = Math.atan2(f.tz, f.tx) + headingOff;
    this.vx = this.vz = this.vf = this.vr = this.yawRate = 0; this.v = 0;
    this.steer = 0; this.visSteer = 0; this.gear = 1; this.rpmN = 0.14; this.shiftT = 0;
    this.offroad = 0; this.water = 0; this.slip = 0; this.softHit = 0;
    this.s = s; this.t = t; this.idx = Math.round(s / this.track.step);
    this.y = this.world.terrainY(s, t) + 0.05; this.ySmooth = this.y;
    this.finished = false; this.finishTime = 0; this.stuckT = 0; this.throttle = 0; this.brake = 0; this.handbrake = false; this.steerIn = 0;
    this.prevVf = 0; this.accSm = 0; this.roll = 0; this.pitch = 0;
    this.sync(0);
  }

  resetToRoad() {
    const f = this.track.frame(this.s);
    const t = clamp(this.t, -2.4, 2.4);
    this.x = f.x + f.nx * t; this.z = f.z + f.nz * t;
    this.heading = Math.atan2(f.tz, f.tx);
    this.vx = this.vz = this.vf = this.vr = this.yawRate = 0;
    this.steer = 0; this.softHit = 0; this.stuckT = 0; this.water = 0;
    this.y = this.ySmooth = this.world.terrainY(this.s, t) + 0.05;
    this.sync(0);
  }

  get kmh() { return Math.abs(this.vf) * 3.6; }
  get rpm() { return 850 + clamp(this.rpmN, 0, 1.05) * 6400; }

  sync(dt) {
    const o = this.car.group;
    o.position.set(this.x, this.y, this.z);
    o.rotation.y = -this.heading;
    this.car.bodyGroup.rotation.x = this.roll;
    this.car.bodyGroup.rotation.z = this.pitch;
    for (const w of this.car.wheels) {
      w.spin.rotation.z = -this.wheelSpin;
      if (w.front) w.pivot.rotation.y = -this.visSteer;
    }
  }

  // ------------------------------------------------------------ player physics
  updatePlayer(dt, inp) {
    const T = this.track, W = this.world;
    const thr = clamp(inp.throttle || 0, 0, 1), brk = clamp(inp.brake || 0, 0, 1), hb = !!inp.handbrake, sIn = clamp(inp.steer || 0, -1, 1);
    this.throttle = thr; this.brake = brk; this.handbrake = hb; this.steerIn = sIn;
    const steerRate = sIn === 0 ? 10 : (this.steer * sIn < 0 ? 12 : 6.5);
    this.steer = damp(this.steer, sIn, steerRate, dt);

    // surface state
    const at = Math.abs(this.t);
    let offTarget = 0;
    if (at > 6.15) offTarget = 1; else if (at > 4.45) offTarget = 0.32;
    const inWater = W.isWater(this.s, this.t);
    this.offroad = damp(this.offroad, offTarget, 7, dt);
    this.water = damp(this.water, inWater ? 1 : 0, 5, dt);
    const soft = this.softHit; this.softHit = 0;

    let vfAbs = Math.abs(this.vf);

    // gears
    this.shiftT = Math.max(0, this.shiftT - dt);
    const tops = GEAR_FRACS.map(k => k * this.vmax);
    if (this.gear < 6 && vfAbs > tops[this.gear - 1] * 0.965 && this.shiftT <= 0 && thr > 0.1) {
      this.gear++; this.shiftT = 0.2; if (this.onShift) this.onShift();
    } else if (this.gear > 1 && vfAbs < tops[this.gear - 2] * 0.68 && this.shiftT <= 0) {
      this.gear--;
    }
    const lo = this.gear > 1 ? tops[this.gear - 2] * 0.68 : 0, hi = tops[this.gear - 1];
    const rpmT = clamp(0.10 + 0.94 * (vfAbs - lo) / Math.max(1, hi - lo), 0.08, 1.04);
    this.rpmN = damp(this.rpmN, rpmT, 9, dt);

    // steering -> yaw
    const speedFactor = 0.34 + 0.66 / (1 + Math.pow(vfAbs / 17, 1.5));
    const kin = (this.vf / this.wb) * Math.tan(0.58 * this.steer * speedFactor);
    let aLatMax = this.aLat * (1 - 0.42 * this.offroad) * (1 - 0.65 * this.water);
    if (hb) aLatMax *= 1.12;
    let omega = clamp(kin, -aLatMax / Math.max(vfAbs, 2.4), aLatMax / Math.max(vfAbs, 2.4));
    if (hb && vfAbs > 6) omega *= 1.42;
    // manual counter-steer / slide feel: while sliding, yaw follows steering more directly
    this.yawRate = damp(this.yawRate, omega, hb ? 5.2 : 9, dt);
    this.heading += this.yawRate * dt;
    this.visSteer = 0.56 * this.steer * (0.4 + 0.6 / (1 + Math.pow(vfAbs / 24, 1.3)));

    // frame velocity
    const fx = Math.cos(this.heading), fz = Math.sin(this.heading);
    const rx = -fz, rz = fx;
    let vf = this.vx * fx + this.vz * fz;
    let vr = this.vx * rx + this.vz * rz;

    // slope
    const sA = T.heightY(clamp(this.s + 7, 0, T.length)), sB = T.heightY(clamp(this.s - 7, 0, T.length));
    const slope = (sA - sB) / 14;

    // longitudinal forces
    let a = 0;
    const topEff = this.vmax * (1 - 0.30 * this.offroad) * (1 - 0.62 * this.water) * (soft ? 0.85 : 1);
    if (thr > 0) {
      if (vf < -0.5) a += 15 * thr;
      else {
        let drive = this.accelBase * thr * (1 - Math.pow(clamp(vf / Math.max(topEff, 4), 0, 1), 2.15));
        if (this.shiftT > 0) drive *= 0.22;
        const traction = 9.6 * this.grip * (1 - 0.5 * this.offroad) * (1 - 0.85 * this.water) * (1 + 0.15 * clamp(1 - vfAbs / 6, 0, 0.6));
        a += Math.min(drive, traction);
      }
    }
    if (brk > 0) {
      if (vf > 0.35) a -= 21.5 * brk;
      else { const rmax = 11 * (1 - 0.5 * this.offroad) * (1 - 0.8 * this.water); if (vf > -rmax) a -= 6.5 * brk; }
    }
    if (thr < 0.03 && brk < 0.03 && hb) a -= vf * 2.2;
    const dragK = (thr > 0.05 && !hb ? 0.013 : 0.21) + 1.55 * this.offroad + 4.2 * this.water + (soft ? 0.9 : 0);
    a -= vf * dragK;
    a -= 9.81 * 0.42 * slope;
    vf += a * dt;
    const prev = vfAbs;
    if (thr < 0.02 && brk < 0.02 && Math.abs(vf) < 0.3) vf *= 0.86;
    vf = clamp(vf, -13, this.vmax * 1.05);

    // lateral grip
    let gripK = 8.2 * this.grip * (1 - 0.62 * this.offroad) * (1 - 0.6 * this.water);
    if (hb) gripK *= 0.20;
    vr *= Math.exp(-gripK * dt);
    const vrMax = (hb ? 0.8 : 0.5) * Math.sqrt(Math.max(aLatMax, 1) * vfAbs) + 1.0;
    vr = clamp(vr, -vrMax, vrMax);

    this.vx = fx * vf + rx * vr; this.vz = fz * vf + rz * vr;
    this.vf = vf; this.vr = vr; this.speed = vf;
    this.slip = clamp((Math.abs(vr) - 2.2) / 6.5 + (hb && vfAbs > 5 ? 0.5 : 0) + (thr > 0.9 && vfAbs < 9 && vfAbs > 0.5 ? 0.35 : 0), 0, 1);

    // move & collide
    this.x += this.vx * dt; this.z += this.vz * dt;
    this.collideScenery(dt);

    // soft world bounds (far from road)
    if (Math.abs(this.t) > 86) { this.vx *= Math.exp(-3 * dt); this.vz *= Math.exp(-3 * dt); }

    // reproject on track
    const pr = T.project(this.x, this.z, this.idx, 34);
    this.idx = pr.idx; this.s = pr.s; this.t = pr.t;

    // recompute forward speed after collisions
    this.vf = this.vx * fx + this.vz * fz;
    this.vr = this.vx * rx + this.vz * rz;

    // height & attitude
    const yT = Math.abs(this.t) <= ROAD_HALF + 0.2
      ? T.heightY(this.s) + 0.075 + 0.06 * (1 - Math.pow(clamp(this.t / ROAD_HALF, -1, 1), 2))
      : W.terrainY(this.s, this.t) + 0.04;
    this.ySmooth = damp(this.ySmooth, yT, 13, dt);
    this.y = this.ySmooth + 0.012 * Math.sin(this.s * 1.9) * Math.min(1, Math.abs(this.vf) / 12);
    const acc = clamp((this.vf - this.prevVf) / Math.max(dt, 0.001), -25, 25);
    this.accSm = damp(this.accSm, acc, 5, dt);
    this.prevVf = this.vf;
    this.roll = damp(this.roll, clamp(-this.yawRate * this.vf * 0.0048 + this.vr * 0.005, -0.1, 0.1), 7, dt);
    this.pitch = damp(this.pitch, clamp(this.accSm * 0.0026, -0.045, 0.05), 6, dt);

    // wheels
    this.wheelSpin += (this.vf * dt) / this.rW;
    if (this.wheelSpin > TAU * 8) this.wheelSpin -= TAU * 8;

    // water / offroad feedback
    if (inWater && Math.abs(this.vf) > 2) {
      this.dustT -= dt;
      if (this.dustT <= 0) {
        this.dustT = 0.09;
        W.emit(this.x + fx * 1.4, yT + 0.2, this.z + fz * 1.4, 2, { color: [0.85, 0.92, 0.97], size: 0.8, spread: 1.6, vy: 1.8, life: 0.7, colorVar: true });
        if (this.onRustle) this.onRustle('splash');
      }
    } else if (this.offroad > 0.4 && Math.abs(this.vf) > 4) {
      this.dustT -= dt;
      if (this.dustT <= 0) {
        this.dustT = 0.07;
        W.emit(this.x - fx * 1.6, yT + 0.15, this.z - fz * 1.6, 1, { color: [0.72, 0.65, 0.5], size: 0.9, spread: 0.7, vy: 0.6, life: 1.1, colorVar: true, vx: -fx * 2, vz: -fz * 2 });
      }
    } else this.dustT = Math.min(this.dustT, 0);

    // stuck timer
    if (Math.abs(this.vf) < 0.6 && inp.throttle > 0.6) this.stuckT += dt; else this.stuckT = 0;
  }

  collideScenery(dt) {
    const W = this.world, T = this.track;
    const fx = Math.cos(this.heading), fz = Math.sin(this.heading);
    const cols = W.query(this.x, this.z, 3.6);
    const R = 0.92;
    for (const c of cols) {
      let nx, nz, pen, rr;
      if (c.t === 'c') {
        const dx = this.x - c.x, dz = this.z - c.z;
        rr = c.r + R;
        const d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || 0.001;
        nx = dx / d; nz = dz / d; pen = rr - d;
      } else {
        const ax = c.x1, az = c.z1, bx = c.x2, bz = c.z2;
        const abx = bx - ax, abz = bz - az, len2 = abx * abx + abz * abz || 1;
        const u = clamp(((this.x - ax) * abx + (this.z - az) * abz) / len2, 0, 1);
        const px = ax + abx * u, pz = az + abz * u;
        const dx = this.x - px, dz = this.z - pz;
        rr = c.r + R;
        const d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || 0.001;
        nx = dx / d; nz = dz / d; pen = rr - d;
      }
      if (c.soft) { this.softHit = 1; if (this.onRustle) this.onRustle('leaf'); continue; }
      const vn = this.vx * nx + this.vz * nz;
      if (c.breakable) {
        if (-vn > 1.5) {
          W.breakCollider(c);
          const wood = c.kind !== 'bale';
          this.vx *= wood ? 0.93 : 0.88; this.vz *= wood ? 0.90 : 0.84;
          const cr = nx * fz - nz * fx;
          this.yawRate += clamp(-cr * (-vn) * 0.08 + (Math.random() - 0.5) * 0.35, -1.4, 1.4);
          if (this.onImpact) this.onImpact(wood ? 'wood' : 'bale', clamp(0.35 + (-vn) / 14, 0.3, 1.2), c.x || (c.x1 + c.x2) / 2, (c.z || (c.z1 + c.z2) / 2), nx, nz, false);
        } else if (-vn > 0) { this.x += nx * pen; this.z += nz * pen; }
        continue;
      }
      // solid
      this.x += nx * pen; this.z += nz * pen;
      if (vn < 0) {
        const e = c.kind === 'tree' ? 0.16 : 0.30;
        this.vx -= (1 + e) * vn * nx; this.vz -= (1 + e) * vn * nz;
        const dampT = c.kind === 'barrier' ? 0.6 : 0.84;
        this.vx *= dampT; this.vz *= dampT;
        const cr = nx * fz - nz * fx;
        this.yawRate += clamp(-cr * (-vn) * 0.055, -1.5, 1.5);
        if (-vn > 2.2 && this.onImpact) {
          const kind = c.kind === 'rock' ? 'rock' : c.kind === 'building' || c.kind === 'barrier' ? 'stone' : 'metal';
          this.onImpact(kind, clamp(0.35 + (-vn) / 11, 0.3, 1.7), this.x - nx * R, (c.z || (c.z1 + c.z2) / 2), nx, nz, true);
        }
      }
    }
  }

  // ------------------------------------------------------------ autopilot (finish coast)
  autoInput(dt) {
    const T = this.track;
    const look = clamp(Math.abs(this.vf) * 0.9, 8, 34);
    const sAhead = Math.min(T.length - 38, this.s + look);
    const f = T.frame(sAhead);
    const tx = f.x, tz = f.z;
    const err = wrapAngle(Math.atan2(tz - this.z, tx - this.x) - this.heading);
    const steer = clamp(err * 2.4, -1, 1);
    const stopS = FINISH_S + 26;
    const remain = stopS - this.s;
    let brake = 0, throttle = 0, handbrake = false;
    const want = remain > 4 ? clamp(remain * 0.42, 0, 20) : 0;
    if (Math.abs(this.vf) > want + 1.5) brake = clamp((Math.abs(this.vf) - want) / 6, 0, 1);
    else if (Math.abs(this.vf) < want - 1) throttle = 0.45;
    if (remain <= 5 && Math.abs(this.vf) < 1.2) { brake = 1; handbrake = true; }
    return { throttle, brake, steer, handbrake };
  }

  // ------------------------------------------------------------ AI
  updateAI(dt, info) {
    const T = this.track;
    // cornering speed from curvature ahead
    let maxC = 0;
    for (const d of [0, 12, 28, 48, 72, 100]) {
      const c = T.frame(Math.min(T.length - 2, this.s + d)).curv;
      maxC = Math.max(maxC, Math.abs(c));
    }
    const aLat = 8.4 * this.grip * info.corner;
    const vCorner = Math.sqrt(aLat / Math.max(maxC, 0.0011));
    const cf = T.frame(Math.min(T.length - 2, this.s + 18 + this.v * 0.25)).curv;
    let tTarget = clamp(-cf * 125, -2.3, 2.3);
    // gentle lane wander for personality
    tTarget += Math.sin(this.s * 0.006 + this.aiPhase) * 0.35;
    let vTarget = Math.min(this.aiTop * info.top, vCorner * info.cornerV);

    for (const o of info.others) {
      if (o === this) continue;
      const ds = o.s - this.s;
      if (ds > 0.5 && ds < 18 && Math.abs(o.t - tTarget) < 2.6) {
        const side = o.t > 0 ? -1 : 1;
        tTarget = clamp(o.t + side * 2.9, -3.1, 3.1);
        if (ds < 9) vTarget = Math.min(vTarget, Math.max(2, o.speed * 0.96 + (ds - 5) * 1.6));
      }
    }
    tTarget = clamp(tTarget, -3.1, 3.1);

    // rubber band
    const gap = this.s - info.playerS;
    if (gap > 85) vTarget *= 0.93; else if (gap < -60) vTarget *= 1.045;
    if (this.finished) {
      const remain = (T.length - 44) - this.s;
      vTarget = Math.min(vTarget, Math.max(0, remain * 0.42));
      tTarget = clamp(this.t, -2.2, 2.2);
    }
    const prevV = this.v;
    if (this.v < vTarget) {
      const acc = 7.2 * info.accel * (1 - 0.55 * this.v / Math.max(vTarget, 6));
      this.v = Math.min(vTarget, this.v + acc * dt);
    } else this.v = Math.max(vTarget, this.v - 14.5 * dt);
    const accNow = (this.v - prevV) / Math.max(dt, 0.001);

    this.s += this.v * dt;
    if (this.s > T.length - 46) { this.s = T.length - 46; this.v = 0; }
    const lam = 2.0;
    const tPrev = this.t;
    this.t = damp(this.t, tTarget, lam, dt);
    const latV = (this.t - tPrev) / Math.max(dt, 0.001);
    const f = T.frame(this.s);
    this.x = f.x + f.nx * this.t; this.z = f.z + f.nz * this.t;
    this.heading = Math.atan2(f.tz * this.v + f.nz * latV, f.tx * this.v + f.nx * latV);
    this.vf = this.v; this.vx = Math.cos(this.heading) * this.v; this.vz = Math.sin(this.heading) * this.v;
    this.y = damp(this.y, this.world.terrainY(this.s, this.t) + 0.05, 12, dt);
    this.wheelSpin += (this.v * dt) / this.rW;
    if (this.wheelSpin > TAU * 8) this.wheelSpin -= TAU * 8;
    this.visSteer = clamp(Math.atan(this.wb * f.curv) + (tTarget - this.t) * 0.13, -0.52, 0.52);
    this.roll = damp(this.roll, clamp(-f.curv * this.v * this.v * 0.0055, -0.075, 0.075), 6, dt);
    this.pitch = damp(this.pitch, clamp(accNow * 0.0022, -0.04, 0.045), 6, dt);
    this.offroad = 0; this.water = 0; this.slip = 0; this.speed = this.v;
    if (!this.finished && this.s >= FINISH_S) {
      this.finished = true; this.finishTime = info.raceTime;
    }
    this.sync(dt);
  }
}

export function aiParams(difficulty) {
  // returns multipliers for AI pace
  switch (difficulty) {
    case 'rookie': return { top: 0.70, corner: 0.74, cornerV: 0.86, accel: 0.80 };
    case 'pro': return { top: 0.86, corner: 0.90, cornerV: 0.96, accel: 1.02 };
    default: return { top: 0.79, corner: 0.83, cornerV: 0.92, accel: 0.9 };
  }
}
export const AI_BASE_TOP = 60; // m/s reference straight-line speed before difficulty scaling
