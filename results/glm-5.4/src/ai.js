// AI drivers: look-ahead steering with lane offsets, curvature-based speed targets,
// overtaking/avoidance and gentle rubber-banding so every race stays a contest.
import { wrapAngle, clamp } from './util.js';
import { sampleAt } from './route.js';

export function createAI(car, diff, route, index) {
  return {
    car, diff, route, index,
    lane: 1.9, laneTarget: 1.9, laneTimer: 0,
    stuckT: 0, reverseT: 0,
    rubber: 1,
    finishTime: 0,
  };
}

export function aiInput(ai, cars, player, dt, time) {
  const car = ai.car, spec = car.spec, S = ai.route.samples;
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  const rx = -Math.cos(car.heading), rz = Math.sin(car.heading);
  const speed = Math.max(0, car.speed);

  // rubber band relative to the player (only while the player has not finished)
  if (player && !player.finished) {
    const gap = player.s - car.s;
    const target = gap > 150 ? 1.06 : gap < -150 ? 0.94 : 1;
    ai.rubber += (target - ai.rubber) * Math.min(1, dt * 0.6);
  } else ai.rubber += (1 - ai.rubber) * Math.min(1, dt * 0.6);

  // stuck recovery: reverse for a moment when wedged
  if (ai.reverseT > 0) {
    ai.reverseT -= dt;
    return { throttle: 0, brake: 1, steer: -Math.sign(car.steerIn || 1) * 0.6, handbrake: false };
  }
  if (speed < 1.2 && car.throttle > 0.5) ai.stuckT += dt; else ai.stuckT = 0;
  if (ai.stuckT > 3) { ai.stuckT = 0; ai.reverseT = 1.4; }

  // --- steering toward a look-ahead point on the target lane ---
  ai.lane += (ai.laneTarget - ai.lane) * Math.min(1, dt * 1.6);
  const look = 9 + speed * 0.55;
  const p = sampleAt(S, car.s + look);
  const tx = p.x + -Math.cos(p.heading) * ai.lane, tz = p.z + Math.sin(p.heading) * ai.lane;
  const desired = Math.atan2(tx - car.x, tz - car.z);
  const err = wrapAngle(desired - car.heading);
  const steer = clamp(-err * 2.6, -1, 1);

  // --- target speed from curvature ahead ---
  const aLat = ai.diff.aLat;
  let vT = spec.topSpeed * ai.diff.speed * ai.rubber;
  for (let d = 0; d < 110; d += 6) {
    const q = sampleAt(S, car.s + d);
    const k = Math.abs(q.curv);
    if (k > 2e-4) {
      const vc = Math.sqrt(aLat / k);
      vT = Math.min(vT, Math.sqrt(vc * vc + 2 * 7.5 * d));
    }
  }
  // after the finish, bring the car to a stop before the car park
  if (car.s > ai.route.finishS) vT = Math.min(vT, clamp((ai.route.length - 70 - car.s) * 0.3, 0, 11));

  // --- avoidance / overtaking ---
  ai.laneTimer -= dt;
  for (const o of cars) {
    if (o === car) continue;
    const dx = o.x - car.x, dz = o.z - car.z;
    const df = dx * fx + dz * fz, dr = dx * rx + dz * rz;
    if (df > 0 && df < 32 && Math.abs(dr) < 3.2) {
      const closing = speed - Math.max(0, o.speed);
      if (df < 14 && closing > -1) vT = Math.min(vT, Math.max(o.speed - 0.5, 3));
      if (df < 34 && Math.abs(dr) < 2.4) { ai.laneTarget = dr > 0.3 ? -1.9 : dr < -0.3 ? 1.9 : (ai.lane > 0 ? -1.9 : 1.9); ai.laneTimer = 2.5; }
    }
  }
  if (ai.laneTimer <= 0) ai.laneTarget = 1.9;

  const throttle = speed < vT - 0.4 ? 1 : speed < vT ? 0.4 : 0;
  const brake = speed > vT + 1.2 ? 1 : 0;
  return { throttle, brake, steer, handbrake: false };
}
