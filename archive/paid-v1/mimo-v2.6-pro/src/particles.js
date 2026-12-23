// Route 2000 — lightweight particle system (dust, smoke, sparks, leaves)
import * as THREE from 'three';
import { clamp, TAU } from './util.js';

function softSprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.42)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Particles {
  constructor(scene, max = 900) {
    this.max = max;
    this.count = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.size = new Float32Array(max);
    this.color = new Float32Array(max * 3);
    this.alpha = new Float32Array(max);
    this.drag = new Float32Array(max);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.color, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.geo = geo;

    const mat = new THREE.PointsMaterial({
      size: 1.4, map: softSprite(), transparent: true, depthWrite: false,
      vertexColors: true, sizeAttenuation: true, opacity: 0.9,
      blending: THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.spawnCursor = 0;
  }

  spawn(x, y, z, vx, vy, vz, opts = {}) {
    const i = this.spawnCursor;
    this.spawnCursor = (this.spawnCursor + 1) % this.max;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.life[i] = opts.life ?? 1.1;
    this.size[i] = opts.size ?? 1.2;
    this.drag[i] = opts.drag ?? 1.6;
    const c = opts.color ?? [0.8, 0.75, 0.62];
    this.color[i3] = c[0]; this.color[i3 + 1] = c[1]; this.color[i3 + 2] = c[2];
    this.alpha[i] = 1;
  }

  burst(x, y, z, n, opts = {}) {
    const spread = opts.spread ?? 3;
    for (let k = 0; k < n; k++) {
      const a = Math.random() * TAU;
      const r = Math.random() * spread;
      this.spawn(
        x, y, z,
        Math.cos(a) * r + (opts.vx || 0),
        (opts.vy ?? 2.2) * Math.random() + (opts.vyBase ?? 0),
        Math.sin(a) * r + (opts.vz || 0),
        {
          life: (opts.life ?? 1) * (0.6 + Math.random() * 0.8),
          size: (opts.size ?? 1.3) * (0.7 + Math.random() * 0.7),
          color: opts.color ?? [0.82, 0.76, 0.62],
          drag: opts.drag ?? 1.8,
        }
      );
    }
  }

  dustFromVehicle(vehicle, dt, intensity = 1) {
    const speed = Math.abs(vehicle.vFwd);
    if (speed < 3) return;
    const rate = (vehicle.offroad ? 26 : 6) * intensity * clamp(speed / 30, 0, 1.6);
    const n = Math.floor(rate * dt + Math.random());
    const fwd = vehicle.forwardVec();
    const right = vehicle.rightVec();
    for (let k = 0; k < n; k++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = vehicle.pos.x - fwd.x * 1.4 + right.x * side * 1.15;
      const z = vehicle.pos.z - fwd.z * 1.4 + right.z * side * 1.15;
      const y = vehicle.pos.y + 0.12;
      if (vehicle.inWater) {
        this.burst(x, y, z, 1, {
          color: [0.72, 0.86, 0.92], vy: 2.6, spread: 2.2, life: 0.75, size: 1.5,
        });
      } else if (vehicle.offroad) {
        this.spawn(x, y, z,
          -fwd.x * speed * 0.11 + (Math.random() - 0.5) * 1.6,
          1.1 + Math.random() * 1.4,
          -fwd.z * speed * 0.11 + (Math.random() - 0.5) * 1.6,
          { life: 1.25, size: 1.55, color: [0.74, 0.68, 0.5], drag: 1.3 });
      } else if (vehicle.squeal > 0.42) {
        this.spawn(x, y, z,
          (Math.random() - 0.5) * 1.2, 0.7 + Math.random(), (Math.random() - 0.5) * 1.2,
          { life: 0.7, size: 1.05, color: [0.86, 0.86, 0.86], drag: 2.4 });
      }
    }
  }

  update(dt) {
    const n = this.max;
    for (let i = 0; i < n; i++) {
      if (this.life[i] <= 0) {
        this.size[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const i3 = i * 3;
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= d;
      this.vel[i3 + 1] = this.vel[i3 + 1] * d + 0.55 * dt;
      this.vel[i3 + 2] *= d;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.size[i] = this.size[i] * (1 + dt * 0.55) * (this.life[i] > 0 ? 1 : 0);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.setDrawRange(0, this.max);
  }
}
