// Route 2000 — vehicle dynamics, surfaces, collisions
import * as THREE from 'three';
import { clamp, lerp, damp, angleDamp, TAU, smoothstep } from './util.js';
import { WATER_LEVEL, ROAD_HALF } from './track.js';

const G = 9.81;

export class Vehicle {
  constructor(spec, course, opts = {}) {
    this.spec = spec;
    this.course = course;
    this.isPlayer = !!opts.isPlayer;
    this.name = opts.name || spec.name;
    this.livery = opts.livery || spec.body;

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.yawRate = 0;
    this.vFwd = 0;
    this.vLat = 0;

    this.steerInput = 0;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = 0;

    this.gear = 1;
    this.rpm = 900;
    this.speedKmh = 0;
    this.progress = 0;
    this.lapDist = 0;
    this.finished = false;
    this.finishTime = 0;
    this.offroad = false;
    this.inWater = false;
    this.airborne = false;
    this.gripLevel = 1;
    this.wheelSpin = 0;
    this.slip = 0;
    this.lastImpact = 0;
    this.events = [];
    this.rank = 1;

    this.wheelAngle = 0;
    this.steerSmooth = 0;

    // tuned per car
    const p = spec.physics;
    this.mass = p.mass;
    this.maxPower = p.power * 1000;   // watts
    this.drive = p.drive;
    this.wheelR = p.wheelR;
    this.iz = p.mass * 1.75;
    this.a = 1.28;
    this.b = 1.32;
  }

  placeAt(d, lateral = 0) {
    const f = this.course.frameAt(d);
    this.pos.copy(f.pos).addScaledVector(f.right, lateral);
    this.pos.y = this.course.heightAt(this.pos.x, this.pos.z) + 0.35;
    this.yaw = Math.atan2(f.tan.x, f.tan.z);
    this.vel.set(0, 0, 0);
    this.vFwd = 0; this.vLat = 0; this.yawRate = 0;
    this.progress = d;
    return f;
  }

  resetToRoad() {
    const d = this.course.progress(this.pos.x, this.pos.z);
    const f = this.course.frameAt(Math.min(this.course.length - 4, Math.max(0, d - 2)));
    this.pos.copy(f.pos);
    this.pos.y = this.course.heightAt(this.pos.x, this.pos.z) + 0.4;
    this.yaw = Math.atan2(f.tan.x, f.tan.z);
    this.vel.set(0, 0, 0);
    this.vFwd = 0; this.vLat = 0; this.yawRate = 0;
  }

  forwardVec(out) {
    return (out || new THREE.Vector3()).set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  rightVec(out) {
    return (out || new THREE.Vector3()).set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  update(dt, controls) {
    this.events.length = 0;
    const p = this.spec.physics;

    if (controls) {
      this.throttle = controls.throttle ?? 0;
      this.brake = controls.brake ?? 0;
      this.steerInput = controls.steer ?? 0;
      this.handbrake = controls.handbrake ?? 0;
    }

    const surf = this.course.surfaceAt(this.pos.x, this.pos.z);
    this.surfaceType = surf.type;
    this.offroad = surf.type !== 'asphalt';
    this.inWater = surf.type === 'water';
    this.gripLevel = surf.grip;

    // --- steering: speed sensitive ---
    const speedAbs = Math.abs(this.vFwd);
    const maxSteer = p.steer * (0.72 / (1 + speedAbs * 0.028) + 0.16);
    const targetSteer = this.steerInput * maxSteer;
    this.steerSmooth = damp(this.steerSmooth, targetSteer, 12, dt);
    const steer = this.steerSmooth;

    // --- longitudinal ---
    const gearRatio = [0, 3.3, 2.2, 1.65, 1.25, 1.0, 0.82][Math.min(this.gear, 6)] || 1.2;
    const rpmEst = clamp(1200 + speedAbs * gearRatio * 62, 900, p.redline + 400);
    this.rpm = damp(this.rpm, rpmEst, 8, dt);

    let force = 0;
    const torqueAvail = this.maxPower / Math.max(6, speedAbs * 2.2 + 4);
    if (this.throttle > 0) {
      force = this.throttle * torqueAvail * (p.turbo ? (0.72 + 0.28 * smoothstep(22, 48, speedAbs)) : 1);
    }

    // braking / reverse
    const brakeForceMax = this.mass * G * 1.25;
    if (this.brake > 0) {
      if (this.vFwd > 0.6) {
        force -= this.brake * brakeForceMax;
      } else if (this.vFwd > -14) {
        // reverse
        force -= this.brake * this.mass * 6.5;
      }
    }

    // drag + rolling
    const dragK = p.drag * 0.9;
    force -= dragK * this.vFwd * Math.abs(this.vFwd) * 0.045;
    force -= this.vFwd * (8 + surf.drag * this.mass * 0.055);

    // handbrake drag
    if (this.handbrake > 0) force -= Math.sign(this.vFwd) * this.handbrake * this.mass * 2.2;

    // traction limit
    const driveBias = this.drive === 'awd' ? 1.55 : (this.drive === 'fwd' ? 0.62 : 1.0);
    const maxTract = surf.grip * this.mass * G * 0.78 * driveBias;
    if (force > 0) force = Math.min(force, maxTract * 1.15);

    this.vFwd += (force / this.mass) * dt;

    // --- lateral (bicycle model) ---
    const mu = surf.grip * 1.06;
    const Kf = 8.4 * p.gripF * mu;
    const Kr = 8.4 * p.gripR * mu * (this.handbrake > 0 ? 0.42 : 1.0);
    const vSafe = Math.max(2.0, speedAbs);

    const alphaF = steer - Math.atan2(this.vLat + this.a * this.yawRate, vSafe);
    const alphaR = -Math.atan2(this.vLat - this.b * this.yawRate, vSafe);

    const FzF = (this.mass * G * this.b / (this.a + this.b)) * (1 + p.downforce * speedAbs * 0.02);
    const FzR = (this.mass * G * this.a / (this.a + this.b)) * (1 + p.downforce * speedAbs * 0.03);

    let Fyf = -Kf * alphaF * 340;
    let Fyr = -Kr * alphaR * 340;
    const maxFyF = mu * FzF * 1.02;
    const maxFyR = mu * FzR * 1.02;
    Fyf = clamp(Fyf, -maxFyF, maxFyF);
    Fyr = clamp(Fyr, -maxFyR, maxFyR);

    const Fx = force;
    const ax = (Fx - Fyf * Math.sin(steer)) / this.mass + this.vLat * this.yawRate;
    const ay = (Fyf * Math.cos(steer) + Fyr) / this.mass - this.vFwd * this.yawRate;
    const rdot = (this.a * Fyf * Math.cos(steer) - this.b * Fyr) / this.iz;

    this.vFwd += ax * dt;
    this.vLat += ay * dt;
    this.yawRate += rdot * dt;

    // yaw damping (arcade stability)
    this.yawRate *= Math.exp(-1.15 * dt);
    // lateral scrub damping when straight & slow
    if (speedAbs < 8) this.vLat *= Math.exp(-2.2 * dt);

    // top speed clamp
    const topSpeed = (this.spec.stats.top / 3.6) * 1.02;
    if (this.vFwd > topSpeed) this.vFwd = lerp(this.vFwd, topSpeed, dt * 3);
    if (this.vFwd < -9) this.vFwd = -9;

    // integrate
    const fwd = this.forwardVec(_tmpA);
    const right = this.rightVec(_tmpB);
    this.vel.copy(fwd).multiplyScalar(this.vFwd).addScaledVector(right, this.vLat);
    this.pos.addScaledVector(this.vel, dt);
    this.yaw += this.yawRate * dt;

    // terrain follow (gentle vertical)
    const groundY = this.course.heightAt(this.pos.x, this.pos.z) + 0.32;
    this.pos.y = damp(this.pos.y, groundY, 14, dt);
    if (this.inWater) this.pos.y = damp(this.pos.y, WATER_LEVEL + 0.12, 6, dt);

    // wheel visuals
    this.wheelAngle += (this.vFwd / this.wheelR) * dt;
    this.slip = clamp(Math.abs(this.vLat) / Math.max(4, speedAbs) + (this.handbrake > 0 ? 0.35 : 0), 0, 1.4);
    this.wheelSpin = clamp(force / Math.max(1, maxTract), -1, 1);
    this.speedKmh = this.vFwd * 3.6;

    // gearbox
    const gearSpeed = Math.abs(this.vFwd);
    const gTop = p.gearTop;
    const targetGear = clamp(Math.floor(gearSpeed / (this.spec.stats.top / 3.6 / gTop * 1.05)) + 1, 1, gTop);
    if (targetGear > this.gear && this.rpm > p.shiftRpm * 0.72) this.gear = targetGear;
    else if (targetGear < this.gear) this.gear = targetGear;
    if (this.vFwd < -0.4 && this.brake > 0.1) this.gear = 0;

    // progress
    const prog = this.course.progress(this.pos.x, this.pos.z);
    this.progress = Math.max(this.progress - 0.5, prog);
    this.lapDist = this.course.length;

    // tyre squeal amount
    this.squeal = clamp(
      (Math.abs(alphaF) * 1.1 + Math.abs(alphaR) * 0.9) * (speedAbs / 22) * (this.offroad ? 0.35 : 1) -
      (this.handbrake > 0 ? 0 : 0.12), 0, 1);

    return this.events;
  }

  addEvent(e) { this.events.push(e); }
}

const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();

// ---------------------------------------------------------------------------
// Spatial hash for world colliders
// ---------------------------------------------------------------------------
export class ColliderGrid {
  constructor(cell = 18) {
    this.cell = cell;
    this.map = new Map();
  }
  key(cx, cz) { return cx + '|' + cz; }
  add(c) {
    const cx = Math.floor(c.x / this.cell);
    const cz = Math.floor(c.z / this.cell);
    const k = this.key(cx, cz);
    let arr = this.map.get(k);
    if (!arr) { arr = []; this.map.set(k, arr); }
    arr.push(c);
  }
  query(x, z, radius, out) {
    out.length = 0;
    const c = this.cell;
    const x0 = Math.floor((x - radius) / c), x1 = Math.floor((x + radius) / c);
    const z0 = Math.floor((z - radius) / c), z1 = Math.floor((z + radius) / c);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const arr = this.map.get(this.key(ix, iz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) out.push(arr[i]);
      }
    }
    return out;
  }
}

const _queryBuf = [];

// ---------------------------------------------------------------------------
// World collision resolution
// ---------------------------------------------------------------------------
export function collideWorld(vehicle, grid, dt) {
  const CAR_R = 1.42;
  const hits = [];
  grid.query(vehicle.pos.x, vehicle.pos.z, CAR_R + 5, _queryBuf);

  for (let i = 0; i < _queryBuf.length; i++) {
    const c = _queryBuf[i];
    if (c.dead) continue;
    if (c.kind === 'breakable' && c.broken) continue;

    const dx = vehicle.pos.x - c.x;
    const dz = vehicle.pos.z - c.z;
    // rough vertical check
    const dy = vehicle.pos.y - (c.y || 0);
    if (Math.abs(dy) > (c.h || 3) * 0.75 + 1.4) continue;

    const r = CAR_R + (c.r || 1);
    const d2 = dx * dx + dz * dz;
    if (d2 > r * r) continue;

    const d = Math.sqrt(d2) || 0.001;
    const nx = dx / d, nz = dz / d;
    const pen = r - d;

    if (c.kind === 'foliage') {
      // soft: slow + slight push
      vehicle.pos.x += nx * pen * 0.32 * Math.min(1, dt * 22);
      vehicle.pos.z += nz * pen * 0.32 * Math.min(1, dt * 22);
      const slow = Math.exp(-2.4 * dt * clamp(pen * 1.4, 0.2, 2.2));
      vehicle.vFwd *= slow;
      vehicle.vLat *= slow * 0.96;
      if (Math.abs(vehicle.vFwd) > 4 && Math.random() < dt * 9) {
        hits.push({ type: 'foliage', strength: clamp(pen * 0.5, 0.2, 1), x: vehicle.pos.x, y: vehicle.pos.y, z: vehicle.pos.z });
      }
    } else if (c.kind === 'breakable') {
      c.broken = true;
      if (c.mesh) {
        c.vel = c.vel || new THREE.Vector3();
        c.vel.set(nx * -4.5 + vehicle.vel.x * 0.35, 3.2 + Math.random() * 1.5, nz * -4.5 + vehicle.vel.z * 0.35);
        c.angVel = (Math.random() - 0.5) * 7;
        c.breakTime = 0;
      }
      vehicle.vFwd *= 0.965;
      vehicle.vLat *= 0.94;
      vehicle.pos.x += nx * pen * 0.55;
      vehicle.pos.z += nz * pen * 0.55;
      hits.push({ type: 'wood', strength: 0.55, x: vehicle.pos.x, y: vehicle.pos.y, z: vehicle.pos.z });
    } else {
      // solid
      vehicle.pos.x += nx * pen;
      vehicle.pos.z += nz * pen;
      const vn = vehicle.vel.x * nx + vehicle.vel.z * nz;
      const impact = Math.abs(vn);
      if (vn < 0) {
        const rest = 0.34;
        vehicle.vel.x -= nx * vn * (1 + rest);
        vehicle.vel.z -= nz * vn * (1 + rest);
        // friction loss
        vehicle.vFwd *= 0.72;
        vehicle.vLat *= 0.55;
        // yaw kick from tangential offset
        const tanX = -nz, tanZ = nx;
        const vt = vehicle.vel.x * tanX + vehicle.vel.z * tanZ;
        const off = (vehicle.pos.x - c.x) * tanX + (vehicle.pos.z - c.z) * tanZ;
        vehicle.yawRate += clamp(vt * 0.055 * Math.sign(off || 1), -1.6, 1.6);
      } else {
        vehicle.vFwd *= 0.94;
      }
      hits.push({
        type: 'solid', strength: clamp(impact / 16, 0.12, 1),
        x: vehicle.pos.x, y: vehicle.pos.y, z: vehicle.pos.z,
      });
    }
  }
  return hits;
}

// ---------------------------------------------------------------------------
// Car <-> car
// ---------------------------------------------------------------------------
export function collideCars(vehicles) {
  const hits = [];
  const R = 2.05;
  for (let i = 0; i < vehicles.length; i++) {
    for (let j = i + 1; j < vehicles.length; j++) {
      const A = vehicles[i], B = vehicles[j];
      const dx = A.pos.x - B.pos.x, dz = A.pos.z - B.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > (R * 2) * (R * 2)) continue;
      const d = Math.sqrt(d2) || 0.001;
      const nx = dx / d, nz = dz / d;
      const pen = R * 2 - d;
      A.pos.x += nx * pen * 0.5; A.pos.z += nz * pen * 0.5;
      B.pos.x -= nx * pen * 0.5; B.pos.z -= nz * pen * 0.5;

      const rvx = A.vel.x - B.vel.x, rvz = A.vel.z - B.vel.z;
      const vn = rvx * nx + rvz * nz;
      if (vn < 0) {
        const e = 0.28;
        const mA = A.mass, mB = B.mass;
        const jimp = -(1 + e) * vn / (1 / mA + 1 / mB);
        A.vel.x += (jimp / mA) * nx; A.vel.z += (jimp / mA) * nz;
        B.vel.x -= (jimp / mB) * nx; B.vel.z -= (jimp / mB) * nz;
        // yaw kicks
        const tanX = -nz, tanZ = nx;
        const rel = (A.vel.x - B.vel.x) * tanX + (A.vel.z - B.vel.z) * tanZ;
        A.yawRate += clamp(rel * 0.03, -1.1, 1.1);
        B.yawRate -= clamp(rel * 0.03, -1.1, 1.1);
        // scrub speed
        A.vFwd *= 0.94; B.vFwd *= 0.94;
        const strength = clamp(Math.abs(vn) / 14, 0.15, 1);
        hits.push({
          type: 'car', strength,
          x: (A.pos.x + B.pos.x) / 2, y: A.pos.y, z: (A.pos.z + B.pos.z) / 2,
          a: A, b: B,
        });
      }
    }
  }
  return hits;
}

// ---------------------------------------------------------------------------
// Breakable prop animation
// ---------------------------------------------------------------------------
export function updateBreakables(grid, dt) {
  const out = [];
  for (const arr of grid.map.values()) {
    for (const c of arr) {
      if (!c.broken || !c.mesh || !c.vel) continue;
      c.breakTime = (c.breakTime || 0) + dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.vel.y -= 12 * dt;
      c.mesh.rotation.x += (c.angVel || 0) * dt;
      c.mesh.rotation.z += (c.angVel || 0) * dt * 0.7;
      const gy = c.mesh.position.y;
      if (gy < (c.y || 0) - 1.2) {
        c.vel.multiplyScalar(0.3);
        c.vel.y = 0;
        c.angVel *= 0.4;
      }
      if (c.breakTime > 7) {
        c.mesh.position.y -= dt * 0.12;
        if (c.mesh.position.y < (c.y || 0) - 3) { c.dead = true; c.mesh.visible = false; }
      }
    }
  }
  return out;
}
