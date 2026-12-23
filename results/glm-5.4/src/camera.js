// Chase / close / bonnet cameras with damping, speed FOV, corner lean and impact shake.
import * as THREE from 'three';
import { damp, clamp } from './util.js';

const MODES = ['chase', 'close', 'bonnet'];

export class CarCamera {
  constructor(camera) {
    this.camera = camera;
    this.mode = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.shake = 0;
    this.fov = camera.fov;
    this.initialised = false;
    this.cinematic = null;
    this.up = new THREE.Vector3(0, 1, 0);
    this._t = new THREE.Vector3();
    this._l = new THREE.Vector3();
  }
  cycle() { this.mode = (this.mode + 1) % MODES.length; return MODES[this.mode]; }
  addShake(a) { this.shake = Math.min(1.5, this.shake + a); }
  snap(car) { this.initialised = false; this.update(0.016, car, 0); }

  update(dt, car, yawRate) {
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    const rx = -Math.cos(car.heading), rz = Math.sin(car.heading);
    const speed = Math.abs(car.speed);
    const speedN = clamp(speed / 60, 0, 1);
    let tp = this._t, tl = this._l;
    let posLambda = 6, lookLambda = 10, fovBase = 60;
    if (this.cinematic) {
      const c = this.cinematic;
      tp.set(c.x, c.y, c.z);
      tl.set(car.x, car.y + 0.8, car.z);
      posLambda = c.lambda || 1.2; lookLambda = 2.5; fovBase = c.fov || 48;
    } else if (this.mode === 0) {
      const dist = 7.2 + speedN * 2.2, h = 2.6 + speedN * 0.4;
      tp.set(car.x - fx * dist, car.y + h, car.z - fz * dist);
      tl.set(car.x + fx * 6 + rx * (yawRate * 1.5), car.y + 1.1, car.z + fz * 6 + rz * (yawRate * 1.5));
      fovBase = 60;
    } else if (this.mode === 1) {
      tp.set(car.x - fx * 5.0, car.y + 1.9, car.z - fz * 5.0);
      tl.set(car.x + fx * 8, car.y + 0.9, car.z + fz * 8);
      posLambda = 9; lookLambda = 12; fovBase = 64;
    } else {
      tp.set(car.x + fx * 0.9, car.y + 1.18, car.z + fz * 0.9);
      tl.set(car.x + fx * 24, car.y + 1.0 + (car.pitch || 0) * -20, car.z + fz * 24);
      posLambda = 40; lookLambda = 40; fovBase = 68;
    }
    if (!this.initialised) { this.pos.copy(tp); this.look.copy(tl); this.initialised = true; }
    this.pos.x = damp(this.pos.x, tp.x, posLambda, dt);
    this.pos.y = damp(this.pos.y, tp.y, posLambda, dt);
    this.pos.z = damp(this.pos.z, tp.z, posLambda, dt);
    this.look.x = damp(this.look.x, tl.x, lookLambda, dt);
    this.look.y = damp(this.look.y, tl.y, lookLambda, dt);
    this.look.z = damp(this.look.z, tl.z, lookLambda, dt);
    // keep the chase camera above the ground
    const gh = car.groundAt ? car.groundAt(this.pos.x, this.pos.z) : -Infinity;
    if (this.pos.y < gh + 0.9) this.pos.y = gh + 0.9;

    this.shake = Math.max(0, this.shake - dt * 2.2);
    const sh = this.shake * this.shake * 0.5;
    const sx = (Math.random() - 0.5) * sh, sy = (Math.random() - 0.5) * sh, sz = (Math.random() - 0.5) * sh;
    this.camera.position.set(this.pos.x + sx, this.pos.y + sy, this.pos.z + sz);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.look);
    // lean into corners (chase modes only)
    const lean = this.mode === 2 ? -(car.roll || 0) * 0.6 : clamp(-yawRate * 0.045, -0.07, 0.07);
    if (lean) this.camera.rotateZ(lean);
    if (sh) this.camera.rotateZ((Math.random() - 0.5) * sh * 0.4);
    const fovTarget = (this.cinematic ? this.cinematic.fov || 48 : fovBase + speedN * 16) + (this.mode === 2 ? speedN * 6 : 0);
    this.fov = damp(this.fov, fovTarget, 4, dt);
    if (Math.abs(this.camera.fov - this.fov) > 0.05) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }
  }
}
