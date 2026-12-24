// Arcade car physics: heading-based bicycle model with grip, drag, off-road penalties and
// scenery collisions against circle colliders (hard = bounce, soft = slow, breakable = knock).
import { ROAD_HALF, SHOULDER, nearest, roadHeightAt, groundHeight, SAMPLE_NORM } from './track.js';

export function makeState(x, z, heading) {
  return {
    x, z, y: 0, heading, vx: 0, vz: 0, speed: 0, // m/s along heading
    yawRate: 0, wheelAngle: 0, rpm: 0, gear: 1, throttle: 0,
    hint: 0, s: 0, dist: 0, offroad: false, slip: 0, lapTime: 0, finished: false,
    shake: 0, wheelSpin: 0, dead: false, bump: 0,
  };
}

// Car spec from stats (top: 0..1, accel: 0..1, grip: 0..1)
export function specFromStats(stats) {
  return {
    maxSpeed: 38 + stats.top * 26,     // m/s (approx 137..238 km/h)
    accel: 7 + stats.accel * 8,        // m/s^2 at low speed
    grip: 0.6 + stats.grip * 0.5,
    brake: 22,
    steerRate: 2.2 - stats.grip * 0.4,
    mass: 1200,
    radius: 1.4,
  };
}

export function step(st, spec, input, dt, colliders, diff) {
  // Clamp dt
  dt = Math.min(dt, 1 / 30);
  const fwdX = Math.sin(st.heading), fwdZ = Math.cos(st.heading);
  const rightX = fwdZ, rightZ = -fwdX;
  // Project velocity
  let vFwd = st.vx * fwdX + st.vz * fwdZ;
  let vSide = st.vx * rightX + st.vz * rightZ;

  // Surface: check road proximity
  const n = nearest(st.x, st.z, st.hint);
  st.hint = n.idx;
  st.s = n.idx / 2400;
  const onRoad = n.dist < ROAD_HALF;
  const onShoulder = !onRoad && n.dist < ROAD_HALF + SHOULDER;
  st.offroad = !onRoad;
  // Off-road drag and grip reduction
  const surfGrip = onRoad ? 1 : onShoulder ? 0.75 : 0.5;
  const surfDrag = onRoad ? 0 : onShoulder ? 0.6 : 1.6;
  const grip = spec.grip * surfGrip;

  // Engine
  const kmh = Math.abs(vFwd) * 3.6;
  const ratio = Math.min(1, Math.abs(vFwd) / spec.maxSpeed);
  let accelForce = 0;
  const thr = input.throttle;
  if (thr > 0 && vFwd >= -0.5) {
    const torque = (1 - ratio * ratio) * spec.accel;
    accelForce = torque * thr * diff.power;
  }
  // Braking / reverse
  let brakeForce = 0;
  if (input.brake > 0) {
    if (vFwd > 0.5) brakeForce = -spec.brake * input.brake;
    else if (vFwd > -8) accelForce -= 4.5 * input.brake; // reverse
  }
  // Drag & rolling resistance
  const drag = 0.0045 * vFwd * Math.abs(vFwd) + 0.12 * vFwd + surfDrag * Math.sign(vFwd) * 0.9;
  vFwd += (accelForce + brakeForce - drag) * dt;
  if (Math.abs(vFwd) < 0.05 && input.throttle === 0 && input.brake === 0) vFwd = 0;
  // Handbrake: rear grip cut, lateral slide
  const hb = input.handbrake ? 1 : 0;
  // Speed-sensitive steering
  const steerLimit = 0.62 - Math.min(0.32, kmh / 500);
  const target = input.steer * steerLimit;
  st.wheelAngle += (target - st.wheelAngle) * Math.min(1, dt * 9);
  // Yaw from bicycle model: yaw rate = v * tan(steer) / wheelbase
  const wheelbase = 2.6;
  const yawTarget = (vFwd * Math.tan(st.wheelAngle)) / wheelbase;
  const lateralGrip = (1 - hb * 0.55) * grip;
  // Lateral velocity decays with grip; handbrake reduces grip so slide persists
  const lat = Math.max(0, lateralGrip) * (kmh < 4 ? 0.2 : 1);
  st.yawRate += (yawTarget - st.yawRate) * Math.min(1, dt * (lat * 7 + 0.5));
  if (hb) st.yawRate += input.steer * 0.5 * dt * Math.min(1, Math.abs(vFwd) / 10) * (vFwd > 0 ? 1 : -1);
  st.heading += st.yawRate * dt;

  // Side friction
  vSide *= Math.exp(-dt * lat * (hb ? 1.2 : 4.5));
  if (hb) vSide *= Math.exp(-dt * 0.4);

  // Recombine velocity in world frame
  const nfX = Math.sin(st.heading), nfZ = Math.cos(st.heading);
  const nrX = nfZ, nrZ = -nfX;
  st.vx = nfX * vFwd + nrX * vSide;
  st.vz = nfZ * vFwd + nrZ * vSide;
  st.speed = vFwd;
  st.slip = Math.abs(vSide) / Math.max(4, Math.abs(vFwd));
  st.wheelSpin = (accelForce > 0 ? accelForce * 0.5 : 0);

  // Integrate position
  st.x += st.vx * dt;
  st.z += st.vz * dt;

  // Scenery collisions
  st.bump = Math.max(0, st.bump - dt * 4);
  collide(st, spec, colliders, dt);

  // Height follow
  const gh = groundHeight(st.x, st.z, st.hint);
  st.y += (gh - st.y) * Math.min(1, dt * 14);

  // Water: lake basin (slow / trap)
  st.inWater = (st.y < -1.0);
  if (st.inWater) { st.vx *= Math.exp(-dt * 2.5); st.vz *= Math.exp(-dt * 2.5); }

  // RPM and gear (auto)
  const gearRatios = [0, 3.2, 2.0, 1.4, 1.05, 0.85];
  const maxG = 5;
  const gearSpeed = [0, 9, 17, 27, 38, 1e9];
  let g = 1;
  for (let k = 1; k <= maxG; k++) if (kmh > gearSpeed[k - 1] * 3.6 * 0.94) g = Math.min(maxG, k + 1);
  const newGear = Math.min(maxG, Math.max(1, g));
  if (newGear !== st.gear) { st.gear = newGear; st.shift = 0.12; }
  const ratioG = gearRatios[st.gear] || 1;
  const gearMax = gearSpeed[st.gear - 1] * 3.6 || 300;
  const gearRatio = Math.min(1, kmh / (gearMax || 300) + 0.15);
  st.rpm = Math.max(0.12, 0.12 + gearRatio * 0.88 * (thr ? 1 : 0.7));
  if (ratioG > 0 && kmh < 3) st.rpm = 0.14 + thr * 0.4;
  st.shift = Math.max(0, (st.shift || 0) - dt);
  st.throttle = thr;

  // Lap progress
  st.dist = n.s;
  st.lastSpeedKmh = kmh;
  return st;
}

function collide(st, spec, colliders, dt) {
  const R = spec.radius;
  for (const c of colliders) {
    const dx = st.x - c.x, dz = st.z - c.z;
    const rr = c.r + R * 0.9;
    const d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr || d2 < 1e-6) continue;
    const d = Math.sqrt(d2);
    const nx = dx / d, nz = dz / d;
    const pen = rr - d;
    if (c.kind === 'hay' || c.kind === 'post' || c.kind === 'fence') {
      // Knockable props: break/tilt with impact, still a light push
      if (!c.broken) {
        const sp = Math.hypot(st.vx, st.vz);
        if (sp > 4) {
          c.broken = true;
          c.kickVx = nx * sp * 0.35; c.kickVz = nz * sp * 0.35; c.kickSpin = (Math.random() - 0.5) * 3;
          st.shake = Math.max(st.shake, 0.08);
          st.events = st.events || []; st.events.push({ type: 'prop', x: c.x, z: c.z, s: 0.25 });
          st.vx *= 0.92; st.vz *= 0.92;
        }
      }
      st.x += nx * pen * 0.6; st.z += nz * pen * 0.6;
      continue;
    }
    if (c.soft) {
      // Foliage/hedge: compress and slow with rustle
      st.x += nx * pen * 0.5; st.z += nz * pen * 0.5;
      const vn = st.vx * nx + st.vz * nz;
      if (vn < 0) { st.vx -= vn * nx * 0.6; st.vz -= vn * nz * 0.6; }
      st.vx *= Math.exp(-dt * 3.5); st.vz *= Math.exp(-dt * 3.5);
      if (Math.random() < 0.3) { st.events = st.events || []; st.events.push({ type: 'rustle', x: st.x, z: st.z, s: 0.3 }); }
      continue;
    }
    // Hard solid: push out and reflect normal velocity
    st.x += nx * pen; st.z += nz * pen;
    const vn = st.vx * nx + st.vz * nz;
    if (vn < 0) {
      const restitution = c.kind === 'building' ? 0.25 : 0.35;
      st.vx -= (1 + restitution) * vn * nx;
      st.vz -= (1 + restitution) * vn * nz;
      const impact = -vn;
      st.heading += (Math.random() - 0.5) * 0.02 * impact;
      st.shake = Math.max(st.shake, Math.min(0.6, impact * 0.02));
      st.events = st.events || [];
      st.events.push({ type: impact > 8 ? 'crack' : 'thud', x: st.x, z: st.z, s: Math.min(1, impact / 20) });
      st.speed *= 0.85;
    }
  }
}

// Car-to-car collision: push apart, lose momentum, yaw kick
export function carContact(a, b, ra, rb) {
  const dx = a.x - b.x, dz = a.z - b.z;
  const d = Math.hypot(dx, dz);
  const min = 2.4;
  if (d >= min || d < 1e-4) return null;
  const nx = dx / d, nz = dz / d;
  const pen = min - d;
  a.x += nx * pen * 0.5; a.z += nx * 0 + nz * pen * 0.5;
  b.x -= nx * pen * 0.5; b.z -= nz * pen * 0.5;
  const rvn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (rvn < 0) {
    const j = -rvn * 0.6;
    a.vx += nx * j * 0.5; a.vz += nz * j * 0.5;
    b.vx -= nx * j * 0.5; b.vz -= nz * j * 0.5;
    a.yawRate += (Math.random() - 0.5) * 1.2;
    b.yawRate -= (Math.random() - 0.5) * 1.2;
    a.vx *= 0.9; a.vz *= 0.9; b.vx *= 0.9; b.vz *= 0.9;
    return { impact: -rvn, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  }
  return { impact: 0, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
}
