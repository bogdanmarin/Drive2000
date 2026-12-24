// Arcade vehicle physics: 2D planar motion with speed-sensitive steering, drag, off-road penalty,
// water trap, and collisions against scenery and other cars.
import { sample, nearestOnTrack, roadHalfWidth, TRACK_LENGTH } from './track.js';
import { colliders, groundY } from './world.js';

export const DIFFICULTY = {
  rookie: { label: 'Rookie', aiSpeed: 0.90, aiMistake: 0.10, grip: 1.05 },
  club: { label: 'Club', aiSpeed: 0.97, aiMistake: 0.06, grip: 1.0 },
  pro: { label: 'Pro', aiSpeed: 1.03, aiMistake: 0.03, grip: 0.95 },
};

export function makeBody(spec, x, z, heading) {
  const top = spec.maxSpeedKmh / 3.6;
  return {
    spec, x, z, heading, // heading: yaw radians; forward = (sin h, cos h)
    vx: 0, vz: 0, // world velocity
    speed: 0, // forward speed m/s (signed)
    yaw: 0, // yaw rate
    steer: 0, // current steer angle [-1,1]
    throttle: 0, brake: 0, handbrake: false,
    rpm: 1000, gear: 1, wheelSpin: 0,
    topSpeed: top,
    onRoad: true, offRoad: 0, inWater: false,
    d: 0, lap: 0,
    bumpCooldown: 0,
    slip: 0,
    surface: 'road',
    y: 0,
    pitch: 0, roll: 0,
    dead: false,
  };
}

// Per-car tuning
export function tune(spec) {
  const accel = 4.5 + spec.accel * 9; // m/s^2
  const topMs = spec.maxSpeedKmh / 3.6;
  return {
    accel, topMs,
    brakeDecel: 18 + spec.grip * 6,
    drag: 0.0035 + (1 - spec.top) * 0.002,
    grip: 6.5 + spec.grip * 5,
    steerRate: 2.6 + spec.grip * 0.8,
    maxSteer: 0.62 - spec.top * 0.2,
    mass: spec.mass,
  };
}

// Steering-angle-based bicycle model in 2D with lateral grip
export function step(car, input, dt, diff, isPlayer) {
  const t = car.tune;
  const h = car.heading;
  const fx = Math.sin(h), fz = Math.cos(h);
  const rx = fz, rz = -fx; // right vector

  // Surface detection
  const near = nearestOnTrack(car.x, car.z, car.dHint);
  car.dHint = near.idx;
  car.d = near.d;
  const hw = roadHalfWidth(near.d);
  const s = sample(near.d);
  const lateral = (car.x - s.p[0]) * (-s.tan[1]) + (car.z - s.p[1]) * (s.tan[0]);
  const onRoadNow = Math.abs(lateral) <= hw + 0.2;
  car.offRoad = onRoadNow ? Math.max(0, car.offRoad - dt * 2) : Math.min(1, car.offRoad + dt * 2);
  car.onRoad = onRoadNow;
  const gy = groundY(car.x, car.z);
  car.inWater = gy < -2.0;
  car.surface = car.inWater ? 'water' : (onRoadNow ? 'road' : 'grass');

  // Surface factors
  let gripMul = onRoadNow ? 1 : 0.55;
  let dragMul = onRoadNow ? 1 : 3.2;
  if (car.inWater) { gripMul = 0.25; dragMul = 9; }
  if (diff && diff.grip) gripMul *= diff.grip;

  // Throttle/brake
  const throttle = input.throttle || 0;
  const brake = input.brake || 0;
  const speedAbs = Math.abs(car.speed);
  let longAcc = 0;
  if (throttle > 0) {
    const eff = Math.max(0, 1 - car.speed / t.topMs);
    longAcc += t.accel * throttle * eff * (onRoadNow ? 1 : 0.7);
  }
  if (brake > 0) {
    if (car.speed > 0.5) longAcc -= t.brakeDecel * brake;
    else if (car.speed > -6) longAcc -= 6 * brake; // reverse
  }
  // Rolling and aero drag
  longAcc -= Math.sign(car.speed) * (t.drag * speedAbs * speedAbs + 0.25) * dragMul;
  if (car.inWater) longAcc -= car.speed * 1.5;
  car.speed += longAcc * dt;
  car.speed = Math.max(-12, Math.min(t.topMs * 1.02, car.speed));

  // Steering: speed-sensitive, with handbrake rotation
  const target = (input.steer || 0) * t.maxSteer * Math.max(0.28, 1 - speedAbs / (t.topMs * 1.3));
  car.steer += (target - car.steer) * Math.min(1, dt * t.steerRate);
  const turnRate = (car.speed / 4.2) * Math.tan(car.steer) * (1 + (input.handbrake ? 0.7 : 0));
  car.yaw += (turnRate - car.yaw) * Math.min(1, dt * 7);
  if (input.handbrake && speedAbs > 3) {
    car.yaw += input.steer * dt * 1.5 * (speedAbs / 20);
    car.speed *= 1 - dt * 0.35;
  }
  // Under-steer/over-steer approximated: lateral velocity damping
  car.heading += car.yaw * dt;

  // Velocity from heading and speed, with lateral grip
  const nfx = Math.sin(car.heading), nfz = Math.cos(car.heading);
  const nrx = nfz, nrz = -nfx;
  let vlat = car.vx * nrx + car.vz * nrz; // lateral velocity component
  let vfwd = car.vx * nfx + car.vz * nfz;
  // Desired velocity: forward along heading
  const desFwd = car.speed;
  // Let forward speed relax toward our computed speed
  vfwd += (desFwd - vfwd) * Math.min(1, dt * 8);
  const gripK = t.grip * gripMul * (input.handbrake ? 0.35 : 1);
  vlat *= Math.max(0, 1 - dt * gripK * 0.6);
  car.vx = nfx * vfwd + nrx * vlat;
  car.vz = nfz * vfwd + nrz * vlat;
  car.slip = Math.abs(vlat);
  car.speed = vfwd;

  // Integrate position
  car.x += car.vx * dt;
  car.z += car.vz * dt;

  // Engine RPM & gear
  const gearRatio = [0, 3.4, 2.1, 1.5, 1.15, 0.95, 0.8];
  const kmh = Math.abs(car.speed) * 3.6;
  const gearTop = [0, 35, 65, 100, 140, 185, 999];
  let g = 1;
  for (let i = 1; i < gearTop.length; i++) if (kmh > gearTop[i - 1]) g = i + 1 > 6 ? 6 : i + 1;
  car.gear = car.speed < -0.2 ? -1 : (kmh < 1 ? 0 : Math.max(1, Math.min(6, g)));
  const gr = gearRatio[Math.max(1, car.gear)] || 1;
  let rpm = 900 + (kmh / gr) * 22 + throttle * 1800 * (car.gear > 0 ? 1 : 0);
  car.rpm = Math.max(900, Math.min(7600, rpm));

  // Wheel spin effect
  car.wheelSpin = (throttle > 0.3 && speedAbs < 8) ? 1 : 0;
  // Pitch and roll for feel (visual only)
  car.roll += ((-car.yaw * Math.min(20, speedAbs)) * 0.01 - car.roll) * Math.min(1, dt * 6);
  car.pitch += ((-longAcc * 0.012) - car.pitch) * Math.min(1, dt * 6);
  car.bumpCooldown = Math.max(0, car.bumpCooldown - dt);

  // Scenery collisions
  collideScenery(car, dt);
  // Keep car above ground: y is set by caller, with terrain height here
  car.y = gy;
}

// Scenery collisions (solid vs soft vs fragile)
export function collideScenery(car, dt) {
  const R = 1.05;
  for (const c of colliders) {
    if (c.broken) continue;
    if (c.type === 'building' || c.type === 'rock' || c.type === 'wall' || c.type === 'tree') {
      if (c.hx !== undefined) {
        // Oriented box
        const dx = car.x - c.x, dz = car.z - c.z;
        const ca = Math.cos(c.ang || 0), sa = Math.sin(c.ang || 0);
        const lx = dx * ca + dz * sa, lz = -dx * sa + dz * ca; // local frame
        const ex = c.hx + R * 0.7, ez = c.hz + R * 0.9;
        if (Math.abs(lx) < ex && Math.abs(lz) < ez) {
          // push out along minimal axis
          const px = ex - Math.abs(lx), pz = ez - Math.abs(lz);
          let nlx = 0, nlz = 0;
          if (px < pz) nlx = Math.sign(lx) || 1; else nlz = Math.sign(lz) || 1;
          const pushDist = Math.min(px, pz);
          const wx = nlx * ca - nlz * sa, wz = nlx * sa + nlz * ca;
          bounce(car, wx, wz, pushDist, 0.35, c.type);
        }
      } else {
        const dx = car.x - c.x, dz = car.z - c.z;
        const d = Math.hypot(dx, dz);
        const minD = c.r + R * 0.8;
        if (d < minD && d > 1e-4) {
          const nx = dx / d, nz = dz / d;
          bounce(car, nx, nz, minD - d, c.type === 'tree' ? 0.2 : 0.4, c.type);
          if (c.type === 'tree' && Math.abs(car.speed) > 3) {
            car.speed *= 0.8;
          }
        }
      }
    } else if (c.type === 'bush' || c.type === 'hedge') {
      // Soft: slows the car, compresses (no hard bounce)
      const dx = car.x - c.x, dz = car.z - c.z;
      const d = Math.hypot(dx, dz);
      const r = c.hx !== undefined ? c.hz + 1 : c.r + 0.6;
      if (d < r + R * 0.4) {
        car.speed *= Math.max(0.6, 1 - dt * 6);
        car.vx *= Math.max(0.6, 1 - dt * 6);
        car.vz *= Math.max(0.6, 1 - dt * 6);
        car.foliageTouch = (car.foliageTouch || 0) + dt;
        if (car.foliageTouch > 0.25 && !car.rustle) car.rustle = true;
      } else {
        car.foliageTouch = 0;
        car.rustle = false;
      }
    } else if (c.type === 'fence') {
      const dx = car.x - c.x, dz = car.z - c.z;
      const ca = Math.cos(c.ang || 0), sa = Math.sin(c.ang || 0);
      const lx = dx * ca + dz * sa, lz = -dx * sa + dz * ca;
      if (Math.abs(lx) < c.hx + 0.5 && Math.abs(lz) < c.hz + R) {
        // Knock down rails: fragile; decelerate and mark hit
        car.speed *= Math.max(0.5, 1 - dt * 8);
        car.fenceHit = (car.fenceHit || 0) + dt;
        const tiltDir = Math.sign(lz) || 1;
        car.impactSound = car.impactSound || 'wood';
        if (car.fenceHit > 0.1) { car.impactFlag = { kind: 'wood', x: car.x, z: car.z, strength: 0.5 }; car.fenceHit = 0; }
      }
    } else if (c.type === 'post' || c.type === 'bale') {
      const dx = car.x - c.x, dz = car.z - c.z;
      const d = Math.hypot(dx, dz);
      const minD = c.r + R * 0.8;
      if (d < minD && d > 1e-4) {
        if (c.fragile && !c.broken && Math.abs(car.speed) > 2) {
          // Knocked over / broken: small speed loss, prop flies
          c.broken = true;
          c.vx = dx / d * 4; c.vz = dz / d * 4;
          car.speed *= 0.82;
          car.impactFlag = { kind: c.type === 'bale' ? 'thud' : 'wood', x: car.x, z: car.z, strength: 0.4 };
        } else {
          const nx = dx / d, nz = dz / d;
          bounce(car, nx, nz, minD - d, 0.25, c.type);
        }
      }
    }
  }
}

function bounce(car, nx, nz, pen, restitution, type) {
  // Push out
  car.x += nx * (pen + 0.02);
  car.z += nz * (pen + 0.02);
  const vn = car.vx * nx + car.vz * nz;
  if (vn < 0) {
    // reflect with restitution (bounce)
    car.vx -= (1 + restitution) * vn * nx;
    car.vz -= (1 + restitution) * vn * nz;
    const impact = -vn;
    car.speed *= 0.6;
    car.yaw += (Math.random() - 0.5) * impact * 0.1;
    if (impact > 2 && (car.bumpCooldown || 0) <= 0) {
      car.impactFlag = { kind: type === 'rock' ? 'thud' : (type === 'tree' ? 'wood' : 'thud'), x: car.x, z: car.z, strength: Math.min(1, impact / 15) };
      car.bumpCooldown = 0.25;
    }
  }
}

// Car vs car collisions (solid push with momentum loss and yaw kick)
export function collideCars(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const d = Math.hypot(dx, dz);
  const minD = 2.5;
  if (d >= minD || d < 1e-4) return null;
  const nx = dx / d, nz = dz / d;
  const pen = minD - d;
  a.x -= nx * pen * 0.5; a.z -= nz * pen * 0.5;
  b.x += nx * pen * 0.5; b.z += nz * pen * 0.5;
  const rvn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
  if (rvn < 0) {
    const impulse = -rvn * 0.5;
    a.vx -= impulse * nx; a.vz -= impulse * nz;
    b.vx += impulse * nx; b.vz += impulse * nz;
    // Momentum loss
    a.speed *= 0.85; b.speed *= 0.85;
    a.yaw += (Math.random() - 0.5) * 0.9 + (Math.sign(-nx) || 0) * 0.3;
    b.yaw += (Math.random() - 0.5) * 0.9 + (Math.sign(nx) || 0) * 0.3;
    return { strength: Math.min(1, -rvn / 12), x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  }
  return null;
}

export { TRACK_LENGTH };
