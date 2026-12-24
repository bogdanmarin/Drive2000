import * as THREE from 'three';

export const DIFFICULTY = {
  rookie: { label: 'Rookie', ai: 0.78, aiGrip: 0.94 },
  club: { label: 'Club', ai: 0.88, aiGrip: 0.98 },
  pro: { label: 'Pro', ai: 0.96, aiGrip: 1.02 }
};

function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class Particles {
  constructor(scene, max = 180) {
    this.max = max;
    const geo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.items = [];
    this.mat4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.col = new THREE.Color();
  }
  emit(x, y, z, count, color, spread = 3, up = 3, size = 1) {
    for (let i = 0; i < count; i++) {
      if (this.items.length >= this.max) this.items.shift();
      this.items.push({
        x, y, z,
        vx: (Math.random() - 0.5) * spread,
        vy: Math.random() * up + 0.5,
        vz: (Math.random() - 0.5) * spread,
        life: 0.5 + Math.random() * 0.5,
        max: 1, size: size * (0.5 + Math.random() * 0.9),
        color: new THREE.Color(color)
      });
    }
  }
  update(dt) {
    const m = this.mat4, q = this.q;
    let n = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.life -= dt;
      if (p.life <= 0) { this.items.splice(i, 1); continue; }
      p.vy -= 9 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const sc = Math.max(0.01, p.life * p.size);
      m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(sc, sc, sc));
      this.mesh.setMatrixAt(n, m);
      this.mesh.setColorAt(n, p.color);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export class Car {
  constructor(spec, mesh, track, isAI = false, aiLane = 0) {
    this.spec = spec;
    this.mesh = mesh;
    this.track = track;
    this.isAI = isAI;
    this.aiLane = aiLane;
    this.wheels = mesh.userData.wheels;
    this.steerPivots = mesh.userData.steerPivots;
    this.x = 0; this.y = 0; this.z = 0;
    this.yaw = 0; this.speed = 0; this.slide = 0; this.yawRate = 0;
    this.steer = 0; this.gear = 1; this.rpm = 1200;
    this.s = 0; this.d = 0; this.progress = 0;
    this.offroad = false; this.inWater = false;
    this.finished = false; this.finishTime = 0;
    this.bodyRoll = 0; this.bodyPitch = 0;
    this.shake = 0;
    this.lastImpact = 0;
    this.aiTargetLane = aiLane;
  }

  place(s, d) {
    const p = this.track.point(s, d);
    const n = this.track.nearest(p.x, p.z);
    this.x = p.x; this.z = p.z;
    this.y = this.track.terrainHeight(p.x, p.z, n);
    this.yaw = Math.atan2(-n.tan.x, -n.tan.z);
    this.s = n.s; this.d = d;
    this.sync(0);
  }

  get forward() { return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  get right() { return new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }

  sync(dt) {
    const m = this.mesh;
    m.position.set(this.x, this.y, this.z);
    m.rotation.set(this.bodyPitch, this.yaw, this.bodyRoll, 'YXZ');
    const spin = -(this.speed * dt) / this.spec.wheelR;
    for (const w of this.wheels) w.rotation.x += spin;
    for (const p of this.steerPivots) p.rotation.y = this.steer;
  }

  update(dt, input, world, particles, audio, diff, playerCar = null) {
    const S = this.spec, maxSpeed = S.stats.top / 3.6;
    const n = this.track.nearest(this.x, this.z, this.track.nearestIndex || -1);
    this.s = n.s; this.d = n.d;
    const ad = Math.abs(n.d);
    this.offroad = ad > (5.6 + 1.4);
    this.inWater = this.track.inWater(this.x, this.z);

    // Steering: speed sensitive
    const maxSteer = 0.50 / (1 + Math.abs(this.speed) * 0.026);
    const targetSteer = input.steer * maxSteer;
    this.steer += (targetSteer - this.steer) * Math.min(1, dt * 10);

    const grip = (S.stats.grip / 100) * (this.isAI ? diff.aiGrip : 1)
      * (this.offroad ? 0.55 : 1) * (this.inWater ? 0.38 : 1);
    const hand = input.handbrake ? 1 : 0;
    const speedFactor = Math.min(1, Math.abs(this.speed) / 2.2);
    const desiredYaw = this.steer * (this.speed / 2.65) * (0.72 + grip * 0.42) * (hand ? 1.65 : 1) * speedFactor;
    this.yawRate += (desiredYaw - this.yawRate) * Math.min(1, dt * (hand ? 4.2 : 8.5));
    this.yaw += this.yawRate * dt;

    // Engine / brakes
    const baseAcc = (S.stats.accel / 100) * 13.8;
    const speedRatio = Math.max(0, Math.min(1.15, this.speed / maxSpeed));
    let acc = 0;
    if (input.throttle > 0) {
      acc += input.throttle * baseAcc * Math.max(0.12, 1 - 0.76 * Math.pow(speedRatio, 1.35));
      if (S.engine.turbo && speedRatio > 0.25) acc *= 1.08;
    }
    if (input.brake > 0) {
      if (this.speed > 0.45) acc -= input.brake * 21;
      else acc -= input.brake * 8.5;
    }
    if (hand) acc -= Math.sign(this.speed) * 4.5;
    acc -= 0.42 + 0.0017 * this.speed * this.speed;
    if (this.offroad) acc -= Math.sign(this.speed) * (2.4 + 0.035 * this.speed * this.speed);
    if (this.inWater) acc -= Math.sign(this.speed) * (6.5 + 0.10 * this.speed * this.speed);
    this.speed += acc * dt;
    this.speed = Math.max(-10, Math.min(maxSpeed * (this.inWater ? 0.35 : 1.04), this.speed));
    if (Math.abs(this.speed) < 0.06 && !input.throttle && !input.brake) this.speed = 0;

    // Lateral slip (drift when demanding more grip than available)
    const latDemand = Math.abs(this.yawRate * this.speed);
    const maxLat = grip * 10.2;
    const excess = Math.max(0, latDemand - maxLat);
    this.slide += Math.sign(this.yawRate) * excess * dt * 0.85;
    this.slide *= Math.exp(-dt * (hand ? 1.5 : 4.8));
    this.slide = Math.max(-11, Math.min(11, this.slide));

    const f = this.forward, r = this.right;
    this.x += (f.x * this.speed + r.x * this.slide) * dt;
    this.z += (f.z * this.speed + r.z * this.slide) * dt;

    // Terrain grounding with soft suspension
    const n2 = this.track.nearest(this.x, this.z, n.i);
    const groundY = this.inWater ? this.track.lake.level - 0.08 : this.track.terrainHeight(this.x, this.z, n2);
    this.y += (groundY - this.y) * Math.min(1, dt * 14);
    this.s = n2.s; this.d = n2.d;

    // Body lean & pitch
    const targetRoll = Math.max(-0.09, Math.min(0.09, -this.yawRate * this.speed * 0.006));
    const targetPitch = Math.max(-0.035, Math.min(0.035, -acc * 0.0022));
    this.bodyRoll += (targetRoll - this.bodyRoll) * Math.min(1, dt * 8);
    this.bodyPitch += (targetPitch - this.bodyPitch) * Math.min(1, dt * 8);

    // Gear / RPM
    const gFrac = Math.max(0, Math.min(0.999, Math.abs(this.speed) / (maxSpeed * 1.03)));
    this.gear = this.speed < -0.5 ? 0 : Math.min(5, 1 + Math.floor(gFrac * 5));
    const inGear = (gFrac * 5) % 1;
    const targetRpm = 1400 + inGear * 6100 + Math.abs(input.throttle) * 550;
    this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * 10);

    // World collisions
    if (world) this.collideWorld(world, particles, audio, dt);
    this.sync(dt);
  }

  collideWorld(world, particles, audio, dt) {
    const cand = world.query(this.x, this.z, 3.0);
    const carR = 1.02;
    for (const c of cand) {
      const dx = this.x - c.x, dz = this.z - c.z;
      const dist = Math.hypot(dx, dz);
      const minD = c.r + carR;
      if (dist >= minD) continue;
      const nx = dist > 0.001 ? dx / dist : 1;
      const nz = dist > 0.001 ? dz / dist : 0;
      const pen = minD - dist;
      if (c.type === 'soft') {
        this.x += nx * pen * 0.22; this.z += nz * pen * 0.22;
        this.speed *= 1 - Math.min(0.45, dt * 3.2);
        this.slide *= 0.92;
        if (Math.abs(this.speed) > 7 && Math.random() < dt * 8) {
          particles.emit(this.x, this.y + 0.5, this.z, 3, 0x4d7a38, 3, 3, 0.8);
          audio.foliage(Math.min(1, Math.abs(this.speed) / 30));
        }
      } else if (c.type === 'breakable') {
        world.knock(c);
        this.speed *= 0.94;
        this.yawRate += (nx * 0.3 + (Math.random() - 0.5) * 0.4);
        particles.emit(c.x, this.y + 0.5, c.z, 7, c.kind === 'hay' ? 0xd4b25d : 0xe8e2d0, 4, 5, 1.1);
        audio.wood(0.7);
        if (!this.isAI) this.shake = Math.max(this.shake, 0.18);
      } else {
        // Solid: rock, tree, building, wall, barrier
        this.x += nx * pen; this.z += nz * pen;
        const vn = this.speed * (this.forward.x * nx + this.forward.z * nz) + this.slide * (this.right.x * nx + this.right.z * nz);
        if (vn < 0) {
          this.speed *= 0.58;
          this.slide *= -0.35;
          const kick = (Math.random() - 0.5) * 0.65 - vn * 0.025 * (nx * this.right.x + nz * this.right.z);
          this.yawRate += Math.max(-1.2, Math.min(1.2, kick));
          const impact = Math.min(1, -vn / 24);
          particles.emit(this.x - nx, this.y + 0.45, this.z - nz, 8 + Math.floor(impact * 8),
            c.kind === 'rock' || c.kind === 'wall' ? 0xa39b8c : 0x887a60, 4 + impact * 4, 4, 1.1);
          audio.thud(0.35 + impact * 0.65, c.kind === 'barrier' || c.kind === 'wall');
          if (!this.isAI) this.shake = Math.max(this.shake, 0.25 + impact * 0.65);
          this.lastImpact = impact;
        }
      }
    }
  }
}

export function collideCars(cars, particles, audio, onPlayerHit) {
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j];
    const dx = b.x - a.x, dz = b.z - a.z;
    const dist = Math.hypot(dx, dz);
    const minD = 2.18;
    if (dist >= minD || dist < 0.0001) continue;
    const nx = dx / dist, nz = dz / dist;
    const pen = (minD - dist) * 0.52;
    a.x -= nx * pen; a.z -= nz * pen;
    b.x += nx * pen; b.z += nz * pen;
    const rel = (b.speed * b.forward.x + b.slide * b.right.x - a.speed * a.forward.x - a.slide * a.right.x) * nx
      + (b.speed * b.forward.z + b.slide * b.right.z - a.speed * a.forward.z - a.slide * a.right.z) * nz;
    const impact = Math.min(1, Math.abs(rel) / 18 + 0.15);
    a.speed *= 0.82; b.speed *= 0.82;
    a.slide -= nx * impact * 1.6; b.slide += nx * impact * 1.6;
    a.yawRate -= impact * 0.35; b.yawRate += impact * 0.35;
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, my = (a.y + b.y) / 2;
    particles.emit(mx, my + 0.6, mz, 8, 0xd8d2c4, 4, 4, 0.9);
    audio.thud(0.35 + impact * 0.55, false);
    if (!a.isAI || !b.isAI) {
      const p = a.isAI ? b : a;
      p.shake = Math.max(p.shake, 0.25 + impact * 0.5);
      if (onPlayerHit) onPlayerHit(impact);
    }
  }
}

export function aiInput(car, cars, world, diff, player) {
  const track = car.track;
  const look = 15 + Math.min(24, Math.abs(car.speed) * 0.45);
  let lane = car.aiLane;
  // Overtake / avoid other cars
  let blocked = false;
  for (const o of cars) {
    if (o === car) continue;
    const ds = o.s - car.s;
    if (ds > 1 && ds < 26 && Math.abs(o.d - lane) < 2.6) {
      blocked = true;
      lane = o.d + (o.d > car.aiLane ? -3.4 : 3.4);
    }
  }
  if (!blocked) lane += (car.aiLane - lane) * 0.2;
  lane = Math.max(-3.4, Math.min(3.4, lane));
  // Avoid nearby solid obstacles along the target path
  const tp = track.point(car.s + look, lane);
  const obs = world.query(tp.x, tp.z, 3.2);
  for (const c of obs) {
    if (c.type === 'solid' && Math.hypot(c.x - tp.x, c.z - tp.z) < c.r + 2.2) {
      lane = lane > 0 ? Math.max(-3.4, lane - 3.0) : Math.min(3.4, lane + 3.0);
    }
  }
  car.aiTargetLane = lane;
  const target = track.point(car.s + look, lane);
  const desiredYaw = Math.atan2(-(target.x - car.x), -(target.z - car.z));
  const err = angDiff(desiredYaw, car.yaw);
  const steer = Math.max(-1, Math.min(1, err * 2.2));

  // Corner speed based on curvature ahead
  let maxCurv = 0.001;
  for (let ds = 8; ds <= 55; ds += 9) {
    const i = Math.min(track.N, Math.round((car.s + ds) / track.ds));
    maxCurv = Math.max(maxCurv, track.curv[i]);
  }
  const cornerV = Math.sqrt((car.spec.stats.grip / 100) * 10.2 / maxCurv) * diff.ai;
  let targetV = Math.min(car.spec.stats.top / 3.6 * diff.ai, cornerV);
  // Mild rubber-banding to keep it a contest, always beatable
  const gap = car.s - player.s;
  if (gap < -80) targetV *= 1.06;
  else if (gap > 120) targetV *= 0.95;
  const dv = targetV - car.speed;
  return {
    steer,
    throttle: dv > -0.5 ? Math.min(1, Math.max(0, dv * 0.35 + 0.35)) : 0,
    brake: dv < -1.5 ? Math.min(1, -dv * 0.22) : 0,
    handbrake: false
  };
}
