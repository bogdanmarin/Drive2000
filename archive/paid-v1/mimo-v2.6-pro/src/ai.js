// Route 2000 — AI opponents
import { clamp, lerp, damp, angleLerp, TAU } from './util.js';

const DIFFICULTY = {
  rookie: { pace: 0.895, grip: 0.94, react: 0.72, line: 2.9, mistake: 0.030 },
  club: { pace: 0.968, grip: 1.0, react: 0.92, line: 3.1, mistake: 0.012 },
  pro: { pace: 1.035, grip: 1.06, react: 1.12, line: 3.35, mistake: 0.004 },
};

export function difficultyParams(key) {
  return DIFFICULTY[key] || DIFFICULTY.club;
}

export class AIDriver {
  constructor(vehicle, course, opts = {}) {
    this.v = vehicle;
    this.course = course;
    this.diff = difficultyParams(opts.difficulty || 'club');
    this.aggression = opts.aggression ?? 0.6;
    this.lane = opts.lane ?? 0;         // preferred lateral offset
    this.laneTarget = this.lane;
    this.pace = opts.pace ?? 26;        // m/s reference
    this.blockedTimer = 0;
    this.wander = Math.random() * TAU;
    this.stuckTimer = 0;
    this.lastProgress = 0;
  }

  update(dt, allVehicles, time) {
    const v = this.v;
    const course = this.course;
    const speed = v.vFwd;
    const prog = v.progress;

    // --- curvature ahead -> target speed ---
    let maxCurv = 0.0006;
    for (let d = 6; d < 78; d += 8) {
      const f = course.frameAt(Math.min(course.length - 1, prog + d));
      maxCurv = Math.max(maxCurv, f.curv);
    }
    const latG = 7.4 * this.diff.grip * v.gripLevel;
    let vCurve = Math.sqrt(latG / Math.max(0.00035, maxCurv));
    let vTarget = Math.min(vCurve, this.pace * (0.985 + Math.sin(time * 0.23 + this.wander) * 0.012));

    // --- traffic / overtaking ---
    let needOvertake = 0;
    let closest = null, closestGap = 1e9;
    for (const o of allVehicles) {
      if (o === v) continue;
      const gap = o.progress - prog;
      if (gap > 0 && gap < closestGap && gap < 42) {
        closestGap = gap;
        closest = o;
      }
    }
    if (closest && closestGap < 26) {
      const latDiff = closest.pos.x * 0; // placeholder, compute below
      const f = course.frameAt(prog + 4);
      const oLat = (closest.pos.x - f.pos.x) * f.right.x + (closest.pos.z - f.pos.z) * f.right.z;
      const myLat = (v.pos.x - f.pos.x) * f.right.x + (v.pos.z - f.pos.z) * f.right.z;
      const overlap = Math.abs(oLat - myLat) < 2.6;
      if (overlap && closest.vFwd < speed + 1.2) {
        // move out to pass
        const side = oLat >= myLat ? -1 : 1;
        this.laneTarget = clamp(side * this.diff.line, -3.6, 3.6);
        needOvertake = 1;
        if (closestGap < 9) vTarget = Math.min(vTarget, Math.max(8, closest.vFwd * 0.92));
      } else if (overlap && closestGap < 12) {
        // match speed, tuck in
        vTarget = Math.min(vTarget, closest.vFwd * 1.02);
      }
    }
    if (!needOvertake) {
      // settle back to the racing line (outside-inside-outside)
      const f = course.frameAt(prog + 12);
      const curveSign = Math.sign(f.curv * f.tan.x) || this.lane;
      this.laneTarget = this.lane + Math.sin(time * 0.14 + this.wander) * 0.5;
    }
    this.lane = damp(this.lane, this.laneTarget, 1.6 * this.diff.react, dt);

    // --- stuck recovery ---
    if (speed < 2.2 && v.throttle > 0.2) this.stuckTimer += dt;
    else this.stuckTimer = Math.max(0, this.stuckTimer - dt * 0.6);
    if (this.stuckTimer > 2.2) {
      v.resetToRoad();
      this.stuckTimer = 0;
    }
    if (Math.abs(v.progress - this.lastProgress) > 0.2) {
      this.lastProgress = v.progress;
      this.stuckTimer = 0;
    }

    // --- pursuit steering ---
    const look = 7 + speed * 0.62;
    const tf = course.frameAt(Math.min(course.length - 0.5, prog + look));
    const tx = tf.pos.x + tf.right.x * this.lane;
    const tz = tf.pos.z + tf.right.z * this.lane;
    const desired = Math.atan2(tx - v.pos.x, tz - v.pos.z);
    let ang = desired - v.yaw;
    while (ang > Math.PI) ang -= TAU;
    while (ang < -Math.PI) ang += TAU;

    // speed-sensitive gain
    const gain = 1.65 + Math.min(1.2, speed * 0.03);
    let steer = clamp(ang * gain, -1, 1);

    // slight drift-friendly counter when sliding
    steer += clamp(-v.vLat * 0.02, -0.35, 0.35);

    // tiny mistakes
    if (Math.random() < this.diff.mistake) steer += (Math.random() - 0.5) * 0.4;

    // --- throttle / brake ---
    const err = vTarget - speed;
    let throttle = clamp(err * 0.14, 0, 1);
    let brake = clamp(-err * 0.09, 0, 1);
    if (speed < 1 && err > 0) throttle = 1;
    // lift in tight corners
    if (speed > vTarget * 1.12) { throttle *= 0.25; brake = clamp(brake + 0.35, 0, 1); }

    v.update(dt, { throttle, brake, steer, handbrake: 0 });

    // keep AI cars on the road corridor softly (no invisible walls — just a nudge)
    const latInfo = course.lateral(v.pos.x, v.pos.z);
    if (latInfo.dist > 7.6) {
      const s = latInfo.sample;
      if (s) {
        const pull = (7.6 - latInfo.dist) * 0.02;
        v.vel.x += s.right.x * -Math.sign(latInfo.lat) * pull;
        v.vel.z += s.right.z * -Math.sign(latInfo.lat) * pull;
      }
    }
    return { steer, throttle, brake };
  }
}

// Reference pace from player's car so any car can win a clean race
export function referencePace(playerSpec, difficulty) {
  const d = difficultyParams(difficulty);
  const top = playerSpec.stats.top / 3.6;
  const accelFactor = clamp(11 / playerSpec.stats.accel, 0.75, 1.45);
  return top * d.pace * (0.86 + 0.14 * accelFactor);
}
