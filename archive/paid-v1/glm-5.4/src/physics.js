// Arcade-sim car dynamics, surfaces and collisions. Pure JS (no three.js) so the whole
// race can be simulated headlessly for balancing and testing.
import { clamp, smoothstep } from './util.js';
import { gearTops } from './cars.js';

export const ROAD_HALF = 3.9;
export const SHOULDER = 1.8;

export function createCarState(spec, extra = {}) {
  return {
    spec, x: 0, y: 0, z: 0, heading: 0, vx: 0, vz: 0, yawRate: 0, steer: 0, gear: 1, rpm: 0.2,
    throttle: 0, brake: 0, handbrake: false, steerIn: 0, surface: 'road', slip: 0, s: 0, hint: 0,
    speed: 0, inWater: false, pitch: 0, roll: 0, lastImpact: -10, lastRustle: -10, accelF: 0, latA: 0,
    wheelSpin: 0, stuck: 0, ...extra,
  };
}

export function placeCar(car, p) {
  car.x = p.x; car.z = p.z; car.y = p.y + 0.08; car.heading = p.heading;
  car.vx = 0; car.vz = 0; car.yawRate = 0; car.steer = 0; car.gear = 1; car.rpm = 0.2; car.s = p.s; car.speed = 0;
  car.stuck = 0;
}

export function resetToRoad(car, track, route) {
  const info = track.routeInfo(car.x, car.z);
  const s = isFinite(info.d) ? info.s : car.s;
  const p = route.samples[clamp(Math.round((s / route.length) * (route.samples.length - 1)), 0, route.samples.length - 1)];
  placeCar(car, p);
  car.y = p.y + 0.08;
}

const emptyInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };

export function stepCar(car, input, dt, world) {
  const spec = car.spec;
  input = input || emptyInput;
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  const rx = -Math.cos(car.heading), rz = Math.sin(car.heading);
  let vF = car.vx * fx + car.vz * fz;
  let vR = car.vx * rx + car.vz * rz;
  const wheelbase = spec.axles[0] - spec.axles[1];

  // --- route + ground ---
  const info = world.track.routeInfo(car.x, car.z);
  if (isFinite(info.d) && info.d < 80) { car.s = info.s; car.hint = info.i; }
  const y = world.track.groundHeight(car.x, car.z, info);
  const yA = world.track.groundHeight(car.x + fx * 2.2, car.z + fz * 2.2);
  const slope = (yA - y) / 2.2;

  // --- surface ---
  let surface = 'road';
  if (!(info.d < ROAD_HALF)) surface = info.d < ROAD_HALF + SHOULDER ? 'gravel' : 'grass';
  if (world.isWater(car.x, car.z, y)) surface = 'water';
  car.surface = surface;
  car.inWater = surface === 'water';
  const surfGrip = surface === 'road' ? 1 : surface === 'gravel' ? 0.82 : 0.66;
  const grip = spec.grip * surfGrip;

  // --- steering + yaw ---
  const steerMax = 0.62 / (1 + Math.abs(vF) / 16);
  // positive steer input = turn right; heading increases towards the driver's left, hence the minus
  const targetSteer = clamp(input.steer, -1, 1) * steerMax * (vF < -0.5 ? -1 : 1);
  car.steer += (targetSteer - car.steer) * Math.min(1, dt * 9);
  const aLat = 9.81 * grip * (input.handbrake ? 0.62 : 1);
  let yawT = -(vF / wheelbase) * Math.tan(car.steer);
  if (input.handbrake) yawT *= 1.9;
  const lim = aLat / Math.max(Math.abs(vF), 2.5);
  const yawC = clamp(yawT, -lim, lim);
  car.yawRate += (yawC - car.yawRate) * Math.min(1, dt * 7);
  car.heading += car.yawRate * dt;
  car.latA = car.yawRate * vF;

  // re-derive axes after rotation (velocity keeps its direction -> lateral slip appears)
  const fx2 = Math.sin(car.heading), fz2 = Math.cos(car.heading);
  const rx2 = -Math.cos(car.heading), rz2 = Math.sin(car.heading);
  vF = car.vx * fx2 + car.vz * fz2;
  vR = car.vx * rx2 + car.vz * rz2;
  const k = surface === 'water' ? 2.2 : input.handbrake ? 1.4 : (surface === 'road' ? 7.5 : 4.5) * grip;
  vR *= Math.exp(-k * dt);
  car.slip = Math.abs(vR);

  // --- drivetrain ---
  const tops = gearTops(spec);
  const g = car.gear - 1;
  car.rpm = vF >= -0.1 ? clamp(0.12 + 0.88 * (vF / tops[g]), 0.1, 1.06) : 0.3;
  let shifted = false;
  if (car.rpm > 0.985 && car.gear < spec.gears && vF > 0) { car.gear++; shifted = true; }
  else if (car.rpm < 0.42 && car.gear > 1 && vF > 0) { car.gear--; shifted = true; }
  if (shifted) { car.rpm = clamp(0.12 + 0.88 * (vF / tops[car.gear - 1]), 0.1, 1.06); world.emit('shift', { car }); }
  const tq = 0.7 + 0.55 * Math.max(0, 1 - Math.pow((car.rpm - 0.78) / 0.6, 2));
  let drive = 0;
  if (input.throttle > 0 && vF > -0.6) drive = spec.accel * tq * input.throttle * (surface === 'road' ? 1 : surface === 'water' ? 0.3 : 0.68);
  if (input.brake > 0 && input.throttle === 0 && vF < 0.6 && vF > -7) drive -= spec.accel * 0.45 * input.brake;
  let brakeA = 0;
  if (input.brake > 0 && vF > 0.6) brakeA = spec.brake * input.brake * (surface === 'road' ? 1 : 0.72);
  if (input.handbrake && Math.abs(vF) > 0.3) brakeA += 3.5;
  const dragA = spec.accel * Math.pow(Math.max(0, vF) / spec.topSpeed, 3) * 0.96 + 0.35
    + (surface === 'grass' ? 1.6 : surface === 'gravel' ? 0.6 : surface === 'water' ? 5.5 : 0);
  const sgn = vF >= 0 ? 1 : -1;
  const before = vF;
  vF += (drive - dragA * sgn) * dt;
  if (brakeA > 0) {
    const dv = brakeA * dt;
    if (Math.abs(vF) <= dv) vF = 0; else vF -= Math.sign(vF) * dv;
  }
  if (before !== 0 && Math.sign(vF) !== Math.sign(before) && drive === 0) vF = 0;
  vF -= 9.81 * slope * dt * (surface === 'water' ? 0.3 : 1);
  car.accelF = (vF - before) / Math.max(dt, 1e-4);

  car.vx = fx2 * vF + rx2 * vR;
  car.vz = fz2 * vF + rz2 * vR;
  car.x += car.vx * dt;
  car.z += car.vz * dt;
  car.y += (y - car.y) * Math.min(1, dt * 14);
  car.speed = vF;
  car.throttle = input.throttle;
  car.brake = input.brake;
  car.handbrake = !!input.handbrake;
  car.steerIn = input.steer;
  car.wheelSpin += (vF / spec.wheelR) * dt;

  // stuck detection (in water, or wedged against scenery with the throttle open)
  const spd = Math.hypot(car.vx, car.vz);
  if (surface === 'water' || (spd < 0.6 && input.throttle > 0.5 && !car.finished)) car.stuck += dt; else car.stuck = Math.max(0, car.stuck - dt * 2);

  collideStatic(car, dt, world);
  return shifted;
}

const scratch = [];
export function collideStatic(car, dt, world) {
  const spec = car.spec;
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  const r = spec.width / 2 + 0.08;
  const wb = spec.axles[0] - spec.axles[1];
  const now = world.time;
  const spd = Math.hypot(car.vx, car.vz);
  for (const [off, cr] of [[wb * 0.32, r * 0.92], [-wb * 0.32, r * 0.92]]) {
    const cx = car.x + fx * off, cz = car.z + fz * off;
    world.scenery.grid.query(cx, cz, cr + 2.5, scratch);
    for (let i = 0; i < scratch.length; i++) {
      const c = scratch[i];
      if (c.broken) continue;
      let nx, nz, depth;
      if (c.shape === 'box') {
        const cs = Math.cos(c.rot), sn = Math.sin(c.rot);
        const dx = cx - c.x, dz = cz - c.z;
        const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
        const qx = clamp(lx, -c.hw, c.hw), qz = clamp(lz, -c.hd, c.hd);
        const ddx = lx - qx, ddz = lz - qz;
        const d = Math.hypot(ddx, ddz);
        if (d > 0.0001) { depth = cr - d; nx = ddx / d; nz = ddz / d; }
        else { // inside: push out along the shallowest axis
          const px = c.hw - Math.abs(lx), pz = c.hd - Math.abs(lz);
          if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; depth = cr + px; } else { nx = 0; nz = Math.sign(lz) || 1; depth = cr + pz; }
        }
        const wx = nx * cs + nz * sn, wz = -nx * sn + nz * cs;
        nx = wx; nz = wz;
      } else {
        const dx = cx - c.x, dz = cz - c.z;
        const d = Math.hypot(dx, dz);
        depth = cr + c.r - d;
        if (d > 1e-4) { nx = dx / d; nz = dz / d; } else { nx = fx; nz = fz; }
      }
      if (depth <= 0) continue;
      if (c.type === 'solid') {
        car.x += nx * depth; car.z += nz * depth;
        const vn = car.vx * nx + car.vz * nz;
        if (vn < 0) {
          car.vx -= nx * vn * 1.35;
          car.vz -= nz * vn * 1.35;
          // tangential scrub
          car.vx *= 0.86; car.vz *= 0.86;
          // yaw kick: front/end contact pushed sideways rotates the car
          car.yawRate += ((fz * nx - fx * nz) * off / wb) * Math.min(7, -vn) * 0.2;
          if (-vn > 1.2 && now - car.lastImpact > 0.25) {
            car.lastImpact = now;
            world.emit('impact', { car, strength: Math.min(1, -vn / 12), kind: c.kind, x: cx - nx * cr, z: cz - nz * cr, nx, nz });
          }
        }
      } else if (c.type === 'foliage') {
        const f = Math.exp(-3.2 * dt);
        car.vx *= f; car.vz *= f;
        car.x += nx * depth * 0.25; car.z += nz * depth * 0.25;
        if (spd > 2 && now - car.lastRustle > 0.35) {
          car.lastRustle = now;
          world.emit('rustle', { car, strength: Math.min(1, spd / 18), x: cx, z: cz, kind: c.kind });
        }
      } else if (c.type === 'breakable') {
        if (spd > 2.2) {
          c.broken = true;
          world.scenery.knock(c, car.vx, car.vz);
          const f = 1 - 0.1 * (c.mass || 0.5);
          car.vx *= f; car.vz *= f;
          world.emit('break', { car, strength: Math.min(1, spd / 16), kind: c.kind, x: c.x, z: c.z });
        } else {
          car.x += nx * depth; car.z += nz * depth;
          const vn = car.vx * nx + car.vz * nz;
          if (vn < 0) { car.vx -= nx * vn; car.vz -= nz * vn; }
        }
      }
    }
  }
}

// Push two cars apart when their body circles overlap.
export function resolveCarPair(a, b, world) {
  const ra = a.spec.width / 2 + 0.08, rb = b.spec.width / 2 + 0.08;
  const wba = a.spec.axles[0] - a.spec.axles[1], wbb = b.spec.axles[0] - b.spec.axles[1];
  const afx = Math.sin(a.heading), afz = Math.cos(a.heading), bfx = Math.sin(b.heading), bfz = Math.cos(b.heading);
  for (const [oa] of [[wba * 0.32], [-wba * 0.32]]) {
    for (const [ob] of [[wbb * 0.32], [-wbb * 0.32]]) {
      const ax = a.x + afx * oa, az = a.z + afz * oa, bx = b.x + bfx * ob, bz = b.z + bfz * ob;
      const dx = ax - bx, dz = az - bz, d = Math.hypot(dx, dz);
      const depth = ra * 0.92 + rb * 0.92 - d;
      if (depth <= 0) continue;
      const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0;
      const ma = a.spec.width * a.spec.gears, mb = b.spec.width * b.spec.gears;
      const tot = ma + mb;
      a.x += nx * depth * (mb / tot); a.z += nz * depth * (mb / tot);
      b.x -= nx * depth * (ma / tot); b.z -= nz * depth * (ma / tot);
      const rvx = a.vx - b.vx, rvz = a.vz - b.vz;
      const vn = rvx * nx + rvz * nz;
      if (vn < 0) {
        const j = -(1.35) * vn / (1 / ma + 1 / mb);
        a.vx += (j / ma) * nx; a.vz += (j / ma) * nz;
        b.vx -= (j / mb) * nx; b.vz -= (j / mb) * nz;
        a.yawRate += ((afz * nx - afx * nz) * oa / wba) * Math.min(7, -vn) * 0.16;
        b.yawRate += ((bfz * -nx - bfx * -nz) * ob / wbb) * Math.min(7, -vn) * 0.16;
        if (-vn > 0.8 && world.time - a.lastImpact > 0.3) {
          a.lastImpact = world.time; b.lastImpact = world.time;
          world.emit('carhit', { a, b, strength: Math.min(1, -vn / 10), x: (ax + bx) / 2, z: (az + bz) / 2, nx, nz });
        }
      }
    }
  }
}
