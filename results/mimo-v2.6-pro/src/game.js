// Route 2000 — game state machine, race loop
import * as THREE from 'three';
import { clamp, lerp, damp, fmtTime, loadJSON, saveJSON, angleDamp } from './util.js';
import { CARS, buildCarInstance } from './cars.js';
import { Vehicle, ColliderGrid, collideWorld, collideCars, updateBreakables } from './physics.js';
import { AIDriver, difficultyParams, referencePace } from './ai.js';
import { CameraRig, CAM_MODES } from './camera.js';
import { WATER_LEVEL } from './track.js';

const AI_ROSTER = [
  { id: 'kestrel', name: 'Émile Rousseau', color: '#e0a33a', lane: -1.6, aggression: 0.72 },
  { id: 'tramontana', name: 'Greta Lindqvist', color: '#d8c23c', lane: 1.5, aggression: 0.62 },
  { id: 'nordwind', name: 'Marco Bellini', color: '#4a6fd0', lane: 0.4, aggression: 0.8 },
  { id: 'corsa', name: 'Sofia Marchetti', color: '#3fae7c', lane: -0.4, aggression: 0.55 },
];

export class Game {
  constructor(opts) {
    this.scene = opts.scene;
    this.camera = opts.camera;
    this.renderer = opts.renderer;
    this.course = opts.course;
    this.world = opts.world;
    this.particles = opts.particles;
    this.audio = opts.audio;
    this.ui = opts.ui;
    this.input = opts.input;
    this.low = !!opts.low;

    this.rig = new CameraRig(this.camera);
    this.grid = new ColliderGrid(18);
    for (const c of opts.colliders || []) this.grid.add(c);

    this.state = 'menu';
    this.time = 0;
    this.raceTime = 0;
    this.countdown = 0;
    this.countdownTick = 4;
    this.player = null;
    this.vehicles = [];
    this.ai = [];
    this.best = loadJSON('r2k_best', {});
    this.difficulty = 'club';
    this.selectedCar = CARS[0].id;
    this.finishPos = 0;
    this.finishTimer = 0;
    this.menuAngle = 0;
    this.paused = false;
    this._lastGear = 1;
    this._uiTimer = 0;
    this._impactCooldown = 0;

    this.ui.setBestTimes(this.best);
    this.ui.selectCar(this.selectedCar);

    // UI hooks
    this.ui.onStart = () => this.startRace();
    this.ui.onAgain = () => this.startRace();
    this.ui.onGarage = () => this.toGarage();
    this.ui.onResume = () => this.setPaused(false);
    this.ui.onQuit = () => this.toGarage();
    this.ui.onCarSelect = (id) => this.previewCar(id);
    this.ui.onDifficulty = (d) => {
      this.difficulty = d;
      this.audio.uiClick();
    };

    // touch + hud buttons
    const bind = (id, on, off) => this.input.bindButton(id, on, off);
    bind('t-left', () => { this.input.touch.steer = -1; }, () => { this.input.touch.steer = 0; });
    bind('t-right', () => { this.input.touch.steer = 1; }, () => { this.input.touch.steer = 0; });
    bind('t-gas', () => { this.input.touch.throttle = 1; }, () => { this.input.touch.throttle = 0; });
    bind('t-brake', () => { this.input.touch.brake = 1; }, () => { this.input.touch.brake = 0; });
    bind('t-hand', () => { this.input.touch.handbrake = 1; }, () => { this.input.touch.handbrake = 0; });
    bind('btn-cam', () => { this.rig.nextMode(); this.audio.uiClick(); });
    bind('btn-mute', () => this.toggleMute());
    bind('btn-reset', () => this.resetPlayer());
    bind('btn-pause', () => this.setPaused(!this.paused));

    this.previewCar(this.selectedCar);
    this.ui.showMenu();
    this.ui.setFxBadge(this.low ? 'LOW FX' : '');
  }

  // -------------------------------------------------------------------------
  previewCar(id) {
    this.selectedCar = id;
    const spec = CARS.find((c) => c.id === id) || CARS[0];
    if (this.previewMesh) {
      this.scene.remove(this.previewMesh);
    }
    this.previewMesh = buildCarInstance(id, this.low ? 'low' : 'high');
    const f = this.course.frameAt(14);
    this.previewMesh.position.copy(f.pos);
    this.previewMesh.position.y = this.course.heightAt(f.pos.x, f.pos.z) + 0.32;
    this.previewMesh.rotation.y = Math.atan2(f.tan.x, f.tan.z) + 0.6;
    this.scene.add(this.previewMesh);
    this.ui.updateBestLabel();
    this._previewBaseYaw = this.previewMesh.rotation.y;
  }

  // -------------------------------------------------------------------------
  startRace() {
    this.audio.init();
    this.audio.resume();
    this.audio.uiClick();

    // clear preview
    if (this.previewMesh) {
      this.scene.remove(this.previewMesh);
      this.previewMesh = null;
    }

    // player vehicle
    const spec = CARS.find((c) => c.id === this.selectedCar) || CARS[0];
    const playerMesh = buildCarInstance(spec.id, this.low ? 'low' : 'high');
    this.scene.add(playerMesh);
    this.player = new Vehicle(spec, this.course, { isPlayer: true, name: 'You' });
    this.player.mesh = playerMesh;

    // AI
    this.vehicles = [this.player];
    this.ai = [];
    const pace = referencePace(spec, this.difficulty);
    const diff = difficultyParams(this.difficulty);
    const nAI = 3;
    for (let i = 0; i < nAI; i++) {
      const r = AI_ROSTER[i % AI_ROSTER.length];
      const aSpec = CARS.find((c) => c.id === r.id) || CARS[0];
      const mesh = buildCarInstance(aSpec.id, this.low ? 'low' : 'high');
      // simple livery tint
      mesh.traverse((o) => {
        if (o.isMesh && o.material && o.material.color && o.userData !== undefined) {
          // tint body panels only (phong with high shininess = paint)
        }
      });
      this.scene.add(mesh);
      const v = new Vehicle(aSpec, this.course, { name: r.name });
      v.mesh = mesh;
      v.aiColor = r.color;
      // normalise AI pace to the player's car so any car can win cleanly
      v.powerScale = 1;
      v.topOverride = (aSpec.stats.top / 3.6) * 1.02;
      this.vehicles.push(v);
      const driver = new AIDriver(v, this.course, {
        difficulty: this.difficulty,
        lane: r.lane * diff.line / 3,
        aggression: r.aggression,
        pace,
      });
      this.ai.push(driver);
    }

    // grid: player at the back for a race feel (P4 start, must overtake)
    const gridD = this.course.length * 0.004;
    const slots = [
      { d: gridD + 12, lat: -1.8 },
      { d: gridD + 7, lat: 1.8 },
      { d: gridD + 2, lat: -1.8 },
      { d: gridD - 3, lat: 1.8 },
    ];
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const s = slots[i % slots.length];
      v.placeAt(s.d, s.lat);
      v.progress = s.d;
      if (v.mesh) {
        v.mesh.position.copy(v.pos);
        v.mesh.rotation.y = v.yaw;
      }
    }
    // player last
    const pIdx = this.vehicles.indexOf(this.player);
    if (pIdx !== this.vehicles.length - 1) {
      const tmp = this.vehicles[pIdx];
      this.vehicles[pIdx] = this.vehicles[this.vehicles.length - 1];
      this.vehicles[this.vehicles.length - 1] = tmp;
    }

    this.state = 'countdown';
    this.countdown = 3.6;
    this.countdownTick = 4;
    this.raceTime = 0;
    this.finishTimer = 0;
    this.paused = false;
    this.rig.mode = 0;
    this.rig.ready = false;

    this.ui.showRace(this._isTouch());
    this.ui.setCountdown(3);
    this.audio.countdown(3);
  }

  toGarage() {
    // remove race vehicles
    for (const v of this.vehicles) {
      if (v.mesh) this.scene.remove(v.mesh);
    }
    this.vehicles = [];
    this.ai = [];
    this.player = null;
    this.state = 'menu';
    this.paused = false;
    this.ui.hideResults();
    this.ui.showMenu();
    this.previewCar(this.selectedCar);
  }

  resetPlayer() {
    if (!this.player || this.state === 'menu') return;
    this.player.resetToRoad();
    this.audio.uiClick();
  }

  toggleMute() {
    this.audio.init();
    this.audio.setMuted(!this.audio.muted);
    this.ui.toast(this.audio.muted ? 'Sound muted' : 'Sound on', 1200);
  }

  setPaused(p) {
    if (this.state !== 'racing' && this.state !== 'countdown') return;
    this.paused = p;
    this.ui.showPause(p);
    if (!p) this.audio.resume();
    else this.audio.uiClick();
  }

  _isTouch() {
    return ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  }

  // -------------------------------------------------------------------------
  update(dt) {
    this.time += dt;
    const input = this.input;

    if (this.state === 'menu') {
      this._updateMenu(dt);
    } else if (this.state === 'countdown') {
      if (!this.paused) this._updateCountdown(dt);
    } else if (this.state === 'racing') {
      if (!this.paused) this._updateRacing(dt);
    } else if (this.state === 'finished') {
      this._updateFinished(dt);
    }

    // global input actions
    if (input.actions.mute) this.toggleMute();
    if (input.actions.cam && this.state !== 'menu') {
      this.rig.nextMode();
      this.audio.uiClick();
    }
    if (input.actions.reset) this.resetPlayer();
    if (input.actions.pause) {
      if (this.state === 'finished') this.toGarage();
      else this.setPaused(!this.paused);
    }
    input.endFrame();
  }

  _updateMenu(dt) {
    this.menuAngle += dt * 0.16;
    if (this.previewMesh) {
      this.previewMesh.rotation.y += dt * 0.22;
    }
    const f = this.course.frameAt(14);
    const r = 10.2;
    const cx = f.pos.x + Math.cos(this.menuAngle) * r;
    const cz = f.pos.z + Math.sin(this.menuAngle) * r;
    const cy = f.pos.y + 3.5;
    this.camera.position.lerp(new THREE.Vector3(cx, cy, cz), 1 - Math.exp(-3 * dt));
    // shift the look target left so the car sits on the right of the frame
    const rightX = Math.sin(this.menuAngle), rightZ = -Math.cos(this.menuAngle);
    this.camera.lookAt(
      f.pos.x - rightX * 4.4,
      f.pos.y + 1.15,
      f.pos.z - rightZ * 4.4
    );
    if (Math.abs(this.camera.fov - 48) > 0.1) {
      this.camera.fov = damp(this.camera.fov, 48, 3, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  _updateCountdown(dt) {
    const controls = this.input.drive();
    // allow revving but no movement
    this.player.update(dt, {
      throttle: controls.throttle * 0.35,
      brake: controls.brake,
      steer: controls.steer,
      handbrake: 0,
    });
    this.player.vFwd *= 0.9;
    this.player.vel.multiplyScalar(0.9);
    this._syncMeshes(dt);

    this.countdown -= dt;
    const n = Math.ceil(this.countdown - 0.6);
    if (n < this.countdownTick) {
      this.countdownTick = n;
      if (n > 0) {
        this.ui.setCountdown(n);
        this.audio.countdown(n);
      }
    }
    if (this.countdown <= 0) {
      this.state = 'racing';
      this.ui.setCountdown(0);
      this.audio.countdown(0);
      setTimeout(() => this.ui.setCountdown(null), 700);
    }

    this.rig.update(dt, this.player, {});
    this._updateAudio();
  }

  _updateRacing(dt) {
    const controls = this.input.drive();
    this.raceTime += dt * 1000;

    // player
    this.player.update(dt, controls);

    // AI
    for (const d of this.ai) {
      d.update(dt, this.vehicles, this.time);
    }

    // collisions
    const hits = [];
    for (const v of this.vehicles) {
      const vh = collideWorld(v, this.grid, dt);
      for (const h of vh) hits.push(h);
    }
    const carHits = collideCars(this.vehicles);
    for (const h of carHits) hits.push(h);
    updateBreakables(this.grid, dt);

    // impact feedback
    this._impactCooldown = Math.max(0, this._impactCooldown - dt);
    let strongest = 0, bestType = 'solid';
    for (const h of hits) {
      if (h.strength > strongest) { strongest = h.strength; bestType = h.type; }
    }
    if (strongest > 0.14 && this._impactCooldown <= 0) {
      this._impactCooldown = 0.09;
      this.rig.addShake(strongest * 0.85);
      this.audio.impact(bestType === 'car' ? 'car' : bestType, strongest);
      if (bestType === 'solid' || bestType === 'car') {
        this.particles.burst(this.player.pos.x, this.player.pos.y + 0.5, this.player.pos.z, 8, {
          color: [0.9, 0.85, 0.7], spread: 4, vy: 2.5, life: 0.6, size: 1.1,
        });
      } else if (bestType === 'wood') {
        this.particles.burst(this.player.pos.x, this.player.pos.y + 0.4, this.player.pos.z, 6, {
          color: [0.62, 0.45, 0.26], spread: 3.5, vy: 3, life: 0.9, size: 0.9,
        });
      } else if (bestType === 'foliage') {
        this.particles.burst(this.player.pos.x, this.player.pos.y + 0.8, this.player.pos.z, 7, {
          color: [0.45, 0.62, 0.28], spread: 3, vy: 2, life: 1.0, size: 1.0,
        });
      }
    }

    // particles from driving
    this.particles.dustFromVehicle(this.player, dt, 1);
    for (const v of this.vehicles) {
      if (v !== this.player) this.particles.dustFromVehicle(v, dt, 0.45);
    }

    this._syncMeshes(dt);

    // camera
    this.rig.update(dt, this.player, {
      roll: clamp(-this.player.yawRate * 0.02, -0.05, 0.05),
    });

    // gear shift sound
    if (this.player.gear !== this._lastGear) {
      this.audio.gearShift(this.player.gear > this._lastGear);
      this._lastGear = this.player.gear;
    }

    // region ambience
    const prog = this.player.progress / this.course.length;
    const region = prog < 0.17 ? 'forest' : prog < 0.33 ? 'farmland' : prog < 0.47 ? 'village'
      : prog < 0.6 ? 'gorge' : prog < 0.74 ? 'gorge' : 'lake';
    if (region !== this._region) {
      this._region = region;
      this.audio.setRegion(region);
    }

    this._updateAudio();

    // UI
    this._uiTimer -= dt;
    if (this._uiTimer <= 0) {
      this._uiTimer = 0.06;
      this._updateHUD();
    }

    // finish
    const finishD = this.course.length * 0.965;
    if (!this.player.finished && this.player.progress >= finishD) {
      this._finishRace();
    }

    // water trap warning
    if (this.player.inWater && Math.abs(this.player.vFwd) < 2.5) {
      if (!this._waterWarn || this.time - this._waterWarn > 4) {
        this._waterWarn = this.time;
        this.ui.toast('Stuck in the water — press R to reset', 2600);
      }
    }
  }

  _updateFinished(dt) {
    // autopilot the player to a gentle stop
    const v = this.player;
    const speed = v.vFwd;
    const targetSpeed = Math.max(0, speed - dt * 6.5);
    const throttle = speed > targetSpeed + 0.5 ? 0 : 0.12;
    const brake = speed > 1.2 ? 0.55 : 0;

    // gentle steering to keep it on the road
    const f = this.course.frameAt(Math.min(this.course.length - 2, v.progress + 12));
    const desired = Math.atan2(f.pos.x - v.pos.x, f.pos.z - v.pos.z);
    let ang = desired - v.yaw;
    while (ang > Math.PI) ang -= Math.PI * 2;
    while (ang < -Math.PI) ang += Math.PI * 2;
    const steer = clamp(ang * 1.6, -0.7, 0.7);

    v.update(dt, { throttle, brake, steer, handbrake: 0 });
    for (const d of this.ai) d.update(dt, this.vehicles, this.time);
    for (const vv of this.vehicles) collideWorld(vv, this.grid, dt);
    collideCars(this.vehicles);
    updateBreakables(this.grid, dt);
    this._syncMeshes(dt);
    this.particles.dustFromVehicle(v, dt, 0.5);

    this.finishTimer += dt;
    this.rig.update(dt, v, { cinematic: this.finishTimer > 1.2 });
    this._updateAudio();
    this._updateHUD();
  }

  _finishRace() {
    const v = this.player;
    v.finished = true;
    v.finishTime = this.raceTime;

    // rank
    const order = [...this.vehicles].sort((a, b) => b.progress - a.progress);
    this.finishPos = order.indexOf(v) + 1;

    // best time
    const key = `${this.selectedCar}:${this.difficulty}`;
    const prev = this.best[key];
    const newBest = !prev || v.finishTime < prev;
    if (newBest) {
      this.best[key] = v.finishTime;
      saveJSON('r2k_best', this.best);
      this.ui.setBestTimes(this.best);
    }

    this.state = 'finished';
    this.finishTimer = 0;
    this.audio.finish();

    this.ui.showResults({
      won: this.finishPos === 1,
      position: this.finishPos,
      time: v.finishTime,
      best: this.best[key] || v.finishTime,
      newBest,
      carName: v.spec.name,
    });
  }

  _syncMeshes(dt) {
    for (const v of this.vehicles) {
      if (!v.mesh) continue;
      v.mesh.position.copy(v.pos);
      v.mesh.position.y = v.pos.y - 0.02;
      v.mesh.rotation.y = v.yaw;
      // body lean
      v.mesh.rotation.z = clamp(-v.yawRate * 0.06, -0.08, 0.08);
      v.mesh.rotation.x = clamp((v.brake - v.throttle * 0.4) * 0.022, -0.03, 0.03);
      const wheels = v.mesh.userData.wheels || [];
      for (const w of wheels) {
        w.rotation.x = v.wheelAngle;
        if (w.userData.front) w.rotation.y = v.steerSmooth * 0.62;
      }
    }
    if (this.previewMesh && this.state === 'menu') {
      // keep preview planted
      this.previewMesh.position.y = this.course.heightAt(
        this.previewMesh.position.x, this.previewMesh.position.z) + 0.32;
    }
  }

  _updateHUD() {
    const v = this.player;
    if (!v) return;
    const order = [...this.vehicles].sort((a, b) => b.progress - a.progress);
    const pos = order.indexOf(v) + 1;
    const key = `${this.selectedCar}:${this.difficulty}`;

    this.ui.updateHUD({
      time: this.raceTime,
      best: this.best[key],
      position: pos,
      total: this.vehicles.length,
      speedKmh: Math.abs(v.speedKmh),
      gear: v.gear,
      rpmNorm: clamp((v.rpm - 800) / (v.spec.physics.redline - 800), 0, 1),
      progress: clamp(v.progress / (this.course.length * 0.965), 0, 1),
      section: this.course.sectionName(v.progress),
    });

    this.ui.drawMinimap(v, this.vehicles.filter((o) => o !== v).map((o) => ({
      pos: o.pos, color: o.aiColor || '#d8a24a',
    })));
  }

  _updateAudio() {
    const v = this.player;
    if (!v) return;
    this.audio.update(1 / 60, {
      rpm: v.rpm,
      throttle: v.throttle,
      speedKmh: Math.abs(v.speedKmh),
      squeal: v.squeal || 0,
      surfaceType: v.surfaceType,
      offroad: v.offroad,
    });
  }
}
