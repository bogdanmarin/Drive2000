// Route 2000 — camera rig
import * as THREE from 'three';
import { clamp, lerp, damp, angleDamp, smoothstep } from './util.js';

export const CAM_MODES = [
  { id: 'chase', name: 'Chase', dist: 8.4, height: 3.15, look: 9.5, fov: 62 },
  { id: 'close', name: 'Close', dist: 5.4, height: 2.15, look: 7.0, fov: 66 },
  { id: 'bonnet', name: 'Bonnet', dist: -0.2, height: 1.22, look: 14, fov: 72 },
];

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 0;
    this.pos = new THREE.Vector3(0, 8, -12);
    this.look = new THREE.Vector3();
    this.fov = 62;
    this.shake = 0;
    this.shakeT = 0;
    this.cinematic = 0;
    this.cinematicAngle = 0;
    this.baseFov = 62;
    this.roll = 0;
    this.lean = 0;
    this.ready = false;
  }

  nextMode() {
    this.mode = (this.mode + 1) % CAM_MODES.length;
    return CAM_MODES[this.mode].id;
  }

  setMode(id) {
    const i = CAM_MODES.findIndex((m) => m.id === id);
    if (i >= 0) this.mode = i;
  }

  addShake(amount) {
    this.shake = Math.min(1.6, this.shake + amount);
  }

  update(dt, vehicle, opts = {}) {
    const cfg = CAM_MODES[this.mode];
    const speed = Math.abs(vehicle.vFwd);
    const speedN = clamp(speed / 60, 0, 1);

    if (opts.cinematic) {
      this.cinematic = damp(this.cinematic, 1, 1.1, dt);
    } else {
      this.cinematic = damp(this.cinematic, 0, 1.6, dt);
    }

    const fwd = vehicle.forwardVec(_f);
    const right = vehicle.rightVec(_r);

    // desired camera position
    const dist = cfg.dist * (1 + speedN * 0.12);
    const height = cfg.height + speedN * 0.22;
    const desired = _p.copy(vehicle.pos)
      .addScaledVector(fwd, -dist)
      .addScaledVector(right, this.lean * 0.9);
    desired.y = vehicle.pos.y + height;

    // bonnet cam sits on the car
    if (cfg.id === 'bonnet') {
      desired.copy(vehicle.pos)
        .addScaledVector(fwd, 0.55)
        .addScaledVector(right, -0.28);
      desired.y = vehicle.pos.y + 1.16;
    }

    // cinematic orbit around the finish
    if (this.cinematic > 0.02) {
      this.cinematicAngle += dt * 0.16;
      const rad = 16 + this.cinematic * 8;
      const cine = _c.set(
        vehicle.pos.x + Math.cos(this.cinematicAngle) * rad,
        vehicle.pos.y + 7.5 + this.cinematic * 3.5,
        vehicle.pos.z + Math.sin(this.cinematicAngle) * rad
      );
      desired.lerp(cine, this.cinematic);
    }

    const lambda = this.ready ? (cfg.id === 'bonnet' ? 16 : 6.2) : 30;
    this.pos.x = damp(this.pos.x, desired.x, lambda, dt);
    this.pos.y = damp(this.pos.y, desired.y, lambda * 0.85, dt);
    this.pos.z = damp(this.pos.z, desired.z, lambda, dt);

    // look target
    const lookDesired = _l.copy(vehicle.pos).addScaledVector(fwd, cfg.look * (0.8 + speedN * 0.5));
    lookDesired.y = vehicle.pos.y + 1.05 + speedN * 0.4;
    if (cfg.id === 'bonnet') {
      lookDesired.copy(vehicle.pos).addScaledVector(fwd, cfg.look);
      lookDesired.y = vehicle.pos.y + 1.12;
    }
    if (this.cinematic > 0.02) {
      lookDesired.lerp(_l2.copy(vehicle.pos).setY(vehicle.pos.y + 1.4), this.cinematic);
    }
    this.look.x = damp(this.look.x, lookDesired.x, 8, dt);
    this.look.y = damp(this.look.y, lookDesired.y, 8, dt);
    this.look.z = damp(this.look.z, lookDesired.z, 8, dt);

    // FOV with speed
    const targetFov = cfg.fov + speedN * 13 + (opts.fovBoost || 0);
    this.baseFov = damp(this.baseFov, targetFov, 3.2, dt);

    // shake
    this.shake = Math.max(0, this.shake - dt * 2.1);
    this.shakeT += dt * 31;
    const sh = this.shake * this.shake;

    // lean into corners
    this.lean = damp(this.lean, clamp(-vehicle.yawRate * 1.15, -1.5, 1.5), 4, dt);
    this.roll = damp(this.roll, clamp(-vehicle.yawRate * 0.055, -0.09, 0.09) + (opts.roll || 0), 5, dt);

    this.camera.position.set(
      this.pos.x + Math.sin(this.shakeT) * sh * 0.75,
      this.pos.y + Math.sin(this.shakeT * 1.31) * sh * 0.55,
      this.pos.z + Math.cos(this.shakeT * 1.17) * sh * 0.75
    );
    this.camera.lookAt(this.look);
    this.camera.rotation.z += this.roll + Math.sin(this.shakeT * 0.7) * sh * 0.12;
    this.camera.fov = this.baseFov + Math.sin(this.shakeT * 2.1) * sh * 1.4;
    this.camera.updateProjectionMatrix();
    this.ready = true;
  }
}

const _f = new THREE.Vector3();
const _r = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Vector3();
const _l = new THREE.Vector3();
const _l2 = new THREE.Vector3();
