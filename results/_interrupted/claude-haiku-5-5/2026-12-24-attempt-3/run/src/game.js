// Route 2000 — main game: renderer, car physics, AI, collisions, cameras,
// race flow and HUD. Entry point is bootstrapped from main.js.
import * as THREE from 'three';
import { route, ROUTE_LENGTH, START, FINISH, ROAD_HALF, nearestIndex, nearestGlobal, lateralInfo, sampleAtS, roadHeight, sectionName } from './track.js';
import { buildMaterials, buildTerrain, buildRoad, buildScenery, makeSky, colliders, terrainHeight, isInLake } from './world.js';
import { CAR_DEFS, createCarModel, getCarDef } from './cars.js';
import * as AU from './audio.js';
const updateCarAudio = (args) => AU.updateCarAudio(args);

const LOW = window.__LOWFX === true;
const DIFF = {
  rookie: { name: 'Rookie', aiSpeed: 0.78, aiVar: 0.04, label: 'Relaxed AI' },
  club: { name: 'Club', aiSpeed: 0.9, aiVar: 0.06, label: 'Balanced AI' },
  pro: { name: 'Pro', aiSpeed: 1.0, aiVar: 0.08, label: 'Aggressive AI' }
};
const LAPS_NOTE = 'Point to point, one run.';

// ---- Storage (safe) ------------------------------------------------------
function storeGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
function storeSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* blocked */ } }
function loadRecord() {
  try { const j = JSON.parse(storeGet('route2000') || '{}'); return { best: j.best || null, diff: j.diff || 'club' }; }
  catch (e) { return { best: null, diff: 'club' }; }
}
function saveRecord(rec) { storeSet('route2000', JSON.stringify(rec)); }

// ---- Toast ----------------------------------------------------------------
export function toast(msg, ms = 2200) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), ms);
}
window.addEventListener('error', e => { toast('Runtime error: ' + (e.message || 'unknown')); });

// ---- Renderer setup -----------------------------------------------------
let renderer, scene, camera, sun, hemi;
let playerRig = null, aiRigs = [];
let roadMesh;
const clock = new THREE.Clock();
export const state = { mode: 'menu', difficulty: 'club', car: 'aurelia', camMode: 0, paused: false, muted: false };

function initRenderer() {
  const canvas = document.getElementById('gl');
  const pr = Math.min(window.devicePixelRatio || 1, LOW ? 1 : 1.5);
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !LOW, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(pr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = !LOW;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xcfe6f7, 180, LOW ? 700 : 900);
  camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 1800);
  hemi = new THREE.HemisphereLight(0xdfeeff, 0x4d6a3a, 0.9); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
  sun.position.set(-120, 220, 90);
  sun.castShadow = !LOW;
  sun.shadow.mapSize.set(LOW ? 512 : 1024, LOW ? 512 : 1024);
  const sc = sun.shadow.camera; sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 10; sc.far = 500;
  sun.shadow.bias = -0.0008;
  scene.add(sun); scene.add(sun.target);
  makeSky(scene);
  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  });
}

let worldBuilt = false;
function buildWorld() {
  if (worldBuilt) return;
  buildMaterials();
  buildTerrain(scene);
  roadMesh = buildRoad(scene);
  buildScenery(scene);
  worldBuilt = true;
}

// Ensure the sun follows the car so shadows stay sharp.
function updateSun(focus) {
  sun.target.position.copy(focus);
  sun.position.set(focus.x - 120, focus.y + 220, focus.z + 90);
}

// ---- Car rigs -------------------------------------------------------------
// A rig: group (root), car model (with wheels), physics state.
function makeRig(def, isPlayer, idx) {
  const model = createCarModel(def);
  const root = new THREE.Group();
  root.add(model.group);
  scene.add(root);
  const rig = {
    def, root, model, isPlayer,
    x: 0, z: 0, heading: 0, speed: 0, vx: 0, vz: 0, yaw: 0, yawRate: 0,
    steer: 0, throttle: 0, brake: 0, handbrake: false,
    idx: 0, s: 0, lap: 0, finished: false, finishTime: 0,
    offroad: false, inWater: false, sinkTimer: 0,
    wheelRot: 0, steerAng: 0, lean: 0,
    hint: 0, cpLast: 0, rpm: 0.2, gear: 1, skid: 0,
    ai: null, color: def.color, lastCollide: 0,
  };
  return rig;
}

// Physical constants per stat values
function carPhys(def) {
  const top = 26 + def.stats.top * 26;     // m/s (~ 93..150 km/h scaled)
  const accel = 4.5 + def.stats.accel * 6.5;
  const grip = 0.55 + def.stats.grip * 0.5;
  return { top, accel, grip, brake: 22, wheelbase: def.wb || 2.4 };
}

// ---- Placement -------------------------------------------------------------
function placeRig(rig, s, lateral = 0) {
  const p = sampleAtS(s);
  const nx = -p.tz, nz = p.tx;
  rig.x = p.x + nx * lateral; rig.z = p.z + nz * lateral;
  rig.heading = Math.atan2(p.tx, p.tz);
  rig.s = s; rig.speed = 0; rig.vx = 0; rig.vz = 0; rig.yawRate = 0;
  rig.hint = nearestIndex(rig.x, rig.z, 0);
  syncRig(rig);
}

function syncRig(rig) {
  const y = terrainOrRoad(rig) + 0;
  rig.root.position.set(rig.x, y, rig.z);
  rig.root.rotation.set(0, rig.heading, 0);
  // subtle lean: roll toward the turn (positive = lean to the right when turning right)
  rig.model.group.rotation.z = -rig.lean;
  rig.model.group.rotation.x = -rig.pitch || 0;
}

// Ground height under car: blend road and terrain
function terrainOrRoad(rig) {
  const idx = rig.hint;
  const r = route[idx];
  const off = Math.abs(lateralInfo(rig.x, rig.z, idx).off);
  const roadY = roadHeight(r.s) + 0.06;
  if (off < ROAD_HALF + 1.2) return roadY;
  const t = terrainHeight(rig.x, rig.z);
  return Math.max(t, roadY - 0.5) + 0.02;
}

// ---- Collision with scenery --------------------------------------------------
// Scans nearby colliders; pushes the rig out, reduces speed, spawns FX.
const CRAFT = { v: 0 };
const particles = [];
let shake = 0;
function spawnParticles(x, y, z, n, color, speed = 4) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }));
    m.position.set(x, y, z);
    scene.add(m);
    particles.push({ m, vx: (Math.random() - 0.5) * speed, vy: Math.random() * speed * 0.8 + 1, vz: (Math.random() - 0.5) * speed, life: 0.8 + Math.random() * 0.6 });
  }
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.vy -= 9.8 * dt;
    p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
    p.m.material.opacity = Math.max(0, p.life);
    if (p.life <= 0) { scene.remove(p.m); p.m.geometry.dispose(); p.m.material.dispose(); particles.splice(i, 1); }
  }
}

function collideWorld(rig, dt) {
  let hitSomething = false;
  for (const c of colliders) {
    if (c.hp <= 0 && c.type !== 'bale') continue; // broken posts/bales removed
    if (c.type === 'bale' && c.fallen) continue;
    const dx = rig.x - c.x, dz = rig.z - c.z;
    const dd = dx * dx + dz * dz;
    const rr = c.r + 1.5;
    if (dd > rr * rr) continue;
    const d = Math.sqrt(dd) || 0.0001;
    const pen = (c.r + 1.4) - d;
    if (pen <= 0) continue;
    const nx = dx / d, nz = dz / d;
    const vn = rig.vx * nx + rig.vz * nz;
    if (c.hard) {
      // solid: bounce and deflect
      rig.x += nx * pen; rig.z += nz * pen;
      if (vn < 0) {
        rig.vx -= (1 + 0.25) * vn * nx; rig.vz -= (1 + 0.25) * vn * nz;
        const impact = Math.min(1, -vn / 22);
        rig.speed *= 0.7;
        if (impact > 0.12) {
          spawnParticles(rig.x + nx * 1.2, rig.root.position.y + 0.6, rig.z + nz * 1.2, 10, 0x9a8e7d, 3);
          AU.playThud(impact);
          shake = Math.max(shake, impact * 0.55);
        }
        rig.yawRate += (Math.random() - 0.5) * 0.6 * impact;
      }
      hitSomething = true;
    } else {
      // soft: foliage compresses and slows the car
      if (vn < 0) {
        rig.vx *= 0.6; rig.vz *= 0.6; rig.speed *= 0.6;
        rig.x += nx * pen * 0.4; rig.z += nz * pen * 0.4;
        spawnParticles(rig.x + nx, rig.root.position.y + 0.9, rig.z + nz, 3, 0x3d7a2a, 2);
        if (Math.random() < 0.15) AU.playRustle();
      }
      // Props: posts/bales can be knocked over
      if (c.type === 'post' || c.type === 'bale') {
        if (c.obj && !c.fallen && rig.speed > 6) {
          c.fallen = true;
          c.obj.rotation.x = -Math.PI / 2 + 0.2;
          c.obj.position.y -= 0.2;
          AU.playCrack();
          spawnParticles(c.x, 1, c.z, 6, 0xcfb37a, 3);
        }
      }
    }
  }
  return hitSomething;
}

// Car-to-car contact
function collideCars(a, b) {
  const dx = a.x - b.x, dz = a.z - b.z;
  const d = Math.hypot(dx, dz);
  const minD = 2.6;
  if (d >= minD || d < 0.001) return;
  const nx = dx / d, nz = dz / d;
  const pen = minD - d;
  a.x += nx * pen * 0.5; a.z += nz * pen * 0.5;
  b.x -= nx * pen * 0.5; b.z -= nz * pen * 0.5;
  const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (rel < 0) {
    a.vx -= rel * nx * 0.6; a.vz -= rel * nz * 0.6;
    b.vx += rel * nx * 0.6; b.vz += rel * nz * 0.6;
    a.speed *= 0.75; b.speed *= 0.75;
    a.yawRate += 0.8 * (Math.random() - 0.5) + 0.6 * (-rel / 10); // small yaw kick
    b.yawRate -= 0.8 * (Math.random() - 0.5) + 0.6 * (-rel / 10);
    const imp = Math.min(1, -rel / 18);
    if (imp > 0.1) {
      AU.playThud(imp);
      spawnParticles((a.x + b.x) / 2, 1, (a.z + b.z) / 2, 12, 0xd8d2c0, 4);
      if (a.isPlayer || b.isPlayer) shake = Math.max(shake, imp * 0.8);
    }
  }
}

// Water and off-road
function surfaceAt(rig) {
  const idx = nearestIndex(rig.x, rig.z, rig.hint);
  rig.hint = idx;
  const off = Math.abs(lateralInfo(rig.x, rig.z, idx).off);
  rig.offroad = off > ROAD_HALF + 0.5;
  rig.inWater = isInLake(rig.x, rig.z) && terrainHeight(rig.x, rig.z) < 0;
  return { off, idx };
}

// ---- Physics -------------------------------------------------------------------
// Arcade bicycle-ish model in XZ. heading: 0 = +Z.
function stepRig(rig, input, dt, phys) {
  const fwd = { x: Math.sin(rig.heading), z: Math.cos(rig.heading) };
  const right = { x: fwd.z, z: -fwd.x };
  // Project velocity into forward/side
  let vf = rig.vx * fwd.x + rig.vz * fwd.z;
  let vs = rig.vx * right.x + rig.vz * right.z;
  const surfaceGrip = rig.offroad ? 0.45 : 1.0;
  const dragOff = rig.offroad ? 0.985 : 1.0;
  const speedAbs = Math.abs(vf);

  // Engine / brake
  let acc = 0;
  const topSpeed = phys.top * (rig.offroad ? 0.6 : 1) * (rig.inWater ? 0.2 : 1);
  if (input.throttle > 0) {
    const availability = Math.max(0, 1 - speedAbs / topSpeed);
    acc += phys.accel * input.throttle * availability * (rig.offroad ? 0.55 : 1);
  }
  if (input.brake > 0) {
    if (vf > 0.5) acc -= phys.brake * input.brake;
    else if (vf > -phys.top * 0.3) acc -= phys.accel * 0.8 * input.brake;
  }
  // Rolling resistance and drag
  acc -= 0.12 * vf + 0.0015 * vf * Math.abs(vf);
  if (rig.offroad) acc -= 4 * Math.sign(vf);
  if (rig.inWater) acc -= 16 * Math.sign(vf);
  vf += acc * dt;
  if (Math.abs(vf) < 0.02 && input.throttle === 0) vf = 0;

  // Steering: speed-sensitive, nonlinear
  const sens = 1.0 / (1 + Math.abs(vf) / 22) * 0.9 + 0.4;
  rig.steerAng += (input.steer * 0.55 * sens - rig.steerAng) * Math.min(1, dt * 9);
  const yawTarget = vf * Math.tan(rig.steerAng) / phys.wheelbase;
  // Lateral grip: returns side velocity; handbrake reduces it
  const gripNow = phys.grip * surfaceGrip * (input.handbrake ? 0.35 : 1);
  const gripAmt = Math.min(1, gripNow * dt * 12);
  rig.yawRate += (yawTarget - rig.yawRate) * Math.min(1, dt * (input.handbrake ? 4 : 7));
  if (input.handbrake && speedAbs > 6) rig.yawRate += input.steer * 0.5 * dt * 3;
  rig.heading += rig.yawRate * dt;
  rig.skid = Math.min(1, Math.abs(vs) * 0.12 + (input.handbrake ? 0.45 : 0));
  vs *= (1 - gripAmt * (input.handbrake ? 0.25 : 1));

  // Recompose velocity
  const nf = { x: Math.sin(rig.heading), z: Math.cos(rig.heading) };
  const nr = { x: nf.z, z: -nf.x };
  rig.vx = nf.x * vf + nr.x * vs;
  rig.vz = nf.z * vf + nr.z * vs;
  rig.speed = Math.abs(vf);
  rig.x += rig.vx * dt; rig.z += rig.vz * dt;
  rig.lean += ((-rig.yawRate * vf * 0.02) - rig.lean) * Math.min(1, dt * 6);
  rig.lean = Math.max(-0.12, Math.min(0.12, rig.lean));
  rig.pitch = (acc * 0.002);
}

// ---- Input ----------------------------------------------------------------------
const keys = new Set();
const touch = { steer: 0, throttle: 0, brake: 0, handbrake: false };
const inputState = { throttle: 0, brake: 0, steer: 0, handbrake: false };
window.addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (state.mode === 'race') {
    if (e.code === 'KeyC') toggleCam();
    if (e.code === 'KeyR') resetCar();
    if (e.code === 'KeyM') toggleMute();
    if (e.code === 'Escape') togglePause();
  } else if (e.code === 'KeyM') toggleMute();
  AU.resumeAudio();
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

function readInput() {
  const up = keys.has('KeyW') || keys.has('ArrowUp');
  const down = keys.has('KeyS') || keys.has('ArrowDown');
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  inputState.throttle = Math.max(up ? 1 : 0, touch.throttle);
  inputState.brake = Math.max(down ? 1 : 0, touch.brake);
  inputState.steer = (right ? 1 : 0) - (left ? 1 : 0) + touch.steer;
  inputState.steer = Math.max(-1, Math.min(1, inputState.steer));
  inputState.handbrake = keys.has('Space') || touch.handbrake;
  return inputState;
}

// ---- Race state ----------------------------------------------------------------
const race = {
  phase: 'idle', // countdown, running, finished
  t: 0, countdown: 3.2, finishedPos: 0, timeOut: 0,
  rankings: [], playerCamTime: 0, endTimer: 0
};
const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 62, lean: 0, shakeT: 0 };

function toggleCam() { state.camMode = (state.camMode + 1) % 3; toast(['Chase cam', 'Close cam', 'Bonnet cam'][state.camMode], 1000); }
function toggleMute() { state.muted = !state.muted; AU.setMuted(state.muted); toast(state.muted ? 'Muted' : 'Sound on', 900); syncMuteBtn(); }
function togglePause() {
  if (race.phase === 'finished') return;
  state.paused = !state.paused;
  document.getElementById('pause').classList.toggle('show', state.paused);
}
function resetCar() {
  if (!playerRig) return;
  const idx = nearestGlobal(playerRig.x, playerRig.z);
  const s = route[idx].s;
  const sp = Math.max(0, s - 6);
  placeRig(playerRig, sp, 0);
  playerRig.speed = 0; playerRig.vx = 0; playerRig.vz = 0; playerRig.yawRate = 0;
  toast('Reset to road', 1000);
}

export function syncMuteBtn() {
  const b = document.getElementById('btn-mute');
  if (b) b.textContent = state.muted ? 'Sound: Off' : 'Sound: On';
}

// ---- AI ------------------------------------------------------------------------
// AI follows the centreline with a target lateral offset; avoids the player
// and other cars when they are close. Speed scales with difficulty.
function updateAI(rig, dt, others, diffCfg) {
  if (!rig.ai) rig.ai = { lat: 0, want: 0, tOff: 0, phase: Math.random() * 6 };
  const ai = rig.ai;
  ai.phase += dt;
  // Target lane offset varies gently, avoids other cars.
  let avoid = 0;
  for (const o of others) {
    if (o === rig) continue;
    const dx = o.x - rig.x, dz = o.z - rig.z;
    const d = Math.hypot(dx, dz);
    if (d < 14 && o.s > rig.s - 2 && o.s < rig.s + 14) {
      const { off } = lateralInfo(o.x, o.z, rig.hint);
      avoid += (off > 0 ? -1 : 1) * (14 - d) * 0.22;
    }
  }
  ai.tOff = Math.max(-3.2, Math.min(3.2, Math.sin(ai.phase * 0.55) * 1.4 + avoid));
  // Lookahead: target point along route
  const ahead = Math.max(12, Math.min(38, rig.speed * 1.4));
  const tgtS = rig.s + ahead;
  const tp = sampleAtS(tgtS);
  const nx = -tp.tz, nz = tp.tx;
  const tx = tp.x + nx * ai.tOff, tz = tp.z + nz * ai.tOff;
  // Steering toward target
  const dx = tx - rig.x, dz = tz - rig.z;
  const want = Math.atan2(dx, dz);
  let diff = want - rig.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  // Target speed on curves: slow for sharper bends
  const curv = Math.abs(lateralInfo(tp.x, tp.z, 0).off) * 0; // placeholder
  const bend = Math.abs(Math.atan2(tp.tz, tp.tx) - Math.atan2(sampleAtS(rig.s + 40).tz, sampleAtS(rig.s + 40).tx));
  const corner = Math.min(1, bend * 3);
  const vmax = rig.phys.top * diffCfg.aiSpeed * (1 - corner * 0.28) * (0.94 + Math.random() * 0.02 * diffCfg.aiVar * 10);
  const throttle = rig.speed < vmax ? 1 : 0;
  const brake = rig.speed > vmax + 2 ? Math.min(1, (rig.speed - vmax) / 6) : 0;
  return { throttle, brake, steer, handbrake: false };
}

// ---- Race setup ------------------------------------------------------------------
const RACE_SEEDS = [{ lat: -1.6 }, { lat: 1.4 }, { lat: -0.2 }, { lat: 2.2 }, { lat: -2.2 }];
function startRace(difficulty, carId) {
  state.difficulty = difficulty; state.car = carId;
  const rec = loadRecord(); rec.diff = difficulty; saveRecord(rec);
  AU.resumeAudio();
  clearRigs();
  const def = getCarDef(carId);
  playerRig = makeRig(def, true, 0);
  playerRig.phys = carPhys(def);
  scene.add(playerRig.root);
  placeRig(playerRig, 2, 0);
  aiRigs = [];
  const aiDefs = CAR_DEFS.filter(c => c.id !== carId).slice(0, 4);
  // Opponents lineup
  aiDefs.forEach((d, i) => {
    const r = makeRig(Object.assign({}, d, { color: d.color }), false, i + 1);
    r.phys = carPhys(d);
    placeRig(r, 2 - (i + 1) * 9, RACE_SEEDS[i].lat);
    aiRigs.push(r);
  });
  race.phase = 'countdown'; race.countdown = 3.2; race.t = 0;
  state.mode = 'race'; state.paused = false;
  document.getElementById('menu').classList.add('hidden');
  document.getElementById('hud').classList.add('show');
  document.getElementById('results').classList.remove('show');
  document.getElementById('pause').classList.remove('show');
  document.getElementById('mobile').classList.toggle('show', isTouch());
  setRegion('forest');
  rebuildMinimap();
  state.camMode = 0;
  toast('Get ready!', 1400);
}

function clearRigs() {
  if (playerRig) { scene.remove(playerRig.root); }
  for (const r of aiRigs) scene.remove(r.root);
  playerRig = null; aiRigs = [];
}

function setRegion(name) { AU.setRegion(name); }

// Region by progress
function regionAt(f) {
  if (f < 0.12) return 'forest';
  if (f < 0.28) return 'farm';
  if (f < 0.42) return 'village';
  if (f < 0.72) return 'canyon';
  return 'lake';
}

// ---- Race update ------------------------------------------------------------------
function updateRace(dt) {
  if (!playerRig) return;
  const diffCfg = DIFF[state.difficulty] || DIFF.club;
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    const n = Math.ceil(race.countdown);
    const label = race.countdown > 0.4 ? String(n) : 'GO!';
    if (race.countdown > 0 && n !== race._lastN) { race._lastN = n; AU.playCountdown(false); showCountdown(label); }
    if (race.countdown <= 0.4 && !race._go) { race._go = true; AU.playCountdown(true); showCountdown('GO!'); }
    if (race.countdown <= -0.5) { race.phase = 'running'; hideCountdown(); }
  }
  const input = race.phase === 'running' ? readInput() : { throttle: 0, brake: 0, steer: 0, handbrake: false };
  if (race.phase === 'finished') { input.throttle = 0; input.brake = 0.4; input.steer = 0; }
  // Player physics
  const pRig = playerRig;
  surfaceAt(pRig);
  if (race.phase === 'finished' && pRig.finishTime) {
    // auto-pilot coast to stop
    pRig.throttle = 0; pRig.brake = 1;
  }
  stepRig(pRig, input, dt, pRig.phys);
  collideWorld(pRig, dt);
  // AI
  for (const r of aiRigs) {
    surfaceAt(r);
    const ai = updateAI(r, dt, [pRig, ...aiRigs], diffCfg);
    stepRig(r, ai, dt, r.phys);
    collideWorld(r, dt);
  }
  // Car-to-car
  const all = [pRig, ...aiRigs];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) collideCars(all[i], all[j]);

  // progress and placing
  for (const r of all) {
    r.hint = nearestIndex(r.x, r.z, r.hint);
    const li = lateralInfo(r.x, r.z, r.hint);
    r.s = route[r.hint].s + li.along * 0;
    syncRig(r);
  }
  // finish detection
  if (race.phase === 'running' || race.phase === 'finished') {
    if (!pRig.finished && pRig.s >= ROUTE_LENGTH - 4) {
      pRig.finished = true;
      pRig.finishTime = race.t;
      race.phase = 'finished';
      race.finishedPos = 1 + aiRigs.filter(r => r.finished && r.finishTime < pRig.finishTime).length;
      onFinish();
    }
  }
  for (const r of aiRigs) {
    if (!r.finished && r.s >= ROUTE_LENGTH - 4) { r.finished = true; r.finishTime = race.t; }
  }
  // AI keep driving after the end
  if (race.phase !== 'idle') race.t += race.phase === 'running' ? dt : 0;
  updateParticles(dt);
  updateCarAudio({
    rpmNorm: Math.min(1, pRig.speed / pRig.phys.top),
    throttle: input.throttle, speedNorm: Math.min(1, pRig.speed / pRig.phys.top),
    offroad: pRig.offroad, skid: pRig.skid, active: race.phase !== 'idle'
  });
  updateBirdRegion(pRig);
  updateHud(dt);
  updateMinimap();
}

function updateBirdRegion(rig) {
  const f = rig.s / ROUTE_LENGTH;
  AU.setRegion(regionAt(f));
}

// ---- Camera ----------------------------------------------------------------
function updateCamera(dt) {
  if (!playerRig) return;
  const p = playerRig;
  const fwd = new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading));
  const y = p.root.position.y;
  let dist, height, fovTarget = 62;
  if (state.camMode === 0) { dist = 9.5; height = 3.4; fovTarget = 62 + Math.min(16, p.speed * 0.25); }
  else if (state.camMode === 1) { dist = 5.2; height = 2.2; fovTarget = 58 + Math.min(10, p.speed * 0.15); }
  else { dist = -0.6; height = 1.25; fovTarget = 72; }
  let target;
  if (race.phase === 'finished' && p.finished) {
    // cinematic finish view: pull back to show the belvedere and vista
    const f = route[route.length - 1];
    const back = new THREE.Vector3(f.x - f.tx * 28, 16, f.z - f.tz * 28);
    const look = new THREE.Vector3(f.x + f.tx * 30, roadHeight(ROUTE_LENGTH) + 2, f.z + f.tz * 30);
    cam.pos.lerp(back, Math.min(1, dt * 0.9));
    cam.look.lerp(look, Math.min(1, dt * 1.2));
    camera.position.copy(cam.pos); camera.lookAt(cam.look);
    camera.fov += (58 - camera.fov) * Math.min(1, dt * 2);
    camera.updateProjectionMatrix();
    return;
  }
  target = new THREE.Vector3(p.x - fwd.x * dist, y + height, p.z - fwd.z * dist);
  if (state.camMode === 2) target = new THREE.Vector3(p.x + fwd.x * 0.7, y + 1.25, p.z + fwd.z * 0.7);
  // damp position
  cam.pos.lerp(target, Math.min(1, dt * (state.camMode === 2 ? 40 : 6)));
  const lookAt = new THREE.Vector3(p.x + fwd.x * 6, y + 1.2, p.z + fwd.z * 6);
  cam.look.lerp(lookAt, Math.min(1, dt * (state.camMode === 2 ? 40 : 8)));
  // shake
  shake = Math.max(0, shake - dt * 1.5);
  const sh = shake * 0.5;
  camera.position.set(cam.pos.x + (Math.random() - 0.5) * sh, cam.pos.y + (Math.random() - 0.5) * sh, cam.pos.z + (Math.random() - 0.5) * sh);
  camera.lookAt(cam.look);
  camera.fov += (fovTarget - camera.fov) * Math.min(1, dt * 3);
  camera.updateProjectionMatrix();
  // keep camera above ground
  const cy = terrainHeight(camera.position.x, camera.position.z);
  if (camera.position.y < cy + 0.6) camera.position.y = cy + 0.6;
}

// ---- Results -----------------------------------------------------------------
let finishFired = false;
function onFinish() {
  if (finishFired) return; finishFired = true;
  const time = playerRig.finishTime;
  const rec = loadRecord();
  let isBest = false;
  if (!rec.best || time < rec.best) { rec.best = time; isBest = true; }
  rec.diff = state.difficulty;
  saveRecord(rec);
  setTimeout(() => showResults(time, isBest), 1400);
}
function showResults(time, isBest) {
  const pos = race.finishedPos;
  const total = 1 + aiRigs.length;
  const def = getCarDef(state.car);
  document.getElementById('res-pos').textContent = ordinal(pos) + ' of ' + total;
  document.getElementById('res-time').textContent = fmtTime(time);
  document.getElementById('res-best').textContent = isBest ? 'NEW BEST!' : 'Best ' + fmtTime(loadRecord().best || time);
  document.getElementById('res-car').textContent = def.name + ' · ' + DIFF[state.difficulty].name;
  document.getElementById('results').classList.add('show');
}
function ordinal(n) { return n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : (n % 10 < 4 ? n % 10 : 0)] || 'th'); }
function fmtTime(t) {
  if (!isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60), s = t - m * 60;
  return String(m).padStart(2, '0') + ':' + (s < 10 ? '0' : '') + s.toFixed(2).padStart(5, '0');
}

// ---- HUD -----------------------------------------------------------------------
function showCountdown(txt) {
  const el = document.getElementById('countdown');
  el.textContent = txt; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); el.classList.add('show');
}
function hideCountdown() { document.getElementById('countdown').classList.remove('show'); }

function updateHud(dt) {
  if (!playerRig) return;
  const p = playerRig;
  const kmh = Math.round(p.speed * 3.6);
  const top = p.phys.top;
  const rpmN = Math.min(1, p.speed / top);
  document.getElementById('hud-speed').textContent = kmh;
  const gear = Math.min(6, Math.max(1, 1 + Math.floor(rpmN * 6)));
  document.getElementById('hud-gear').textContent = p.speed < 0.5 ? 'N' : gear;
  document.getElementById('rpm-fill').style.width = (30 + rpmN * 70) + '%';
  if (race.phase !== 'idle') document.getElementById('hud-time').textContent = fmtTime(race.t);
  const f = Math.min(1, p.s / ROUTE_LENGTH);
  document.getElementById('hud-progress').style.width = (f * 100).toFixed(1) + '%';
  document.getElementById('hud-section').textContent = sectionName(f);
  const pos = 1 + aiRigs.filter(r => r.s > p.s).length;
  document.getElementById('hud-pos').textContent = ordinal(pos) + ' / ' + (1 + aiRigs.length);
  const best = loadRecord().best;
  document.getElementById('hud-best').textContent = best ? fmtTime(best) : '--:--';
  document.getElementById('hud-off').classList.toggle('show', p.offroad && !p.inWater);
  document.getElementById('hud-water').classList.toggle('show', p.inWater);
}

// ---- Minimap ------------------------------------------------------------------
let mm = null, mmCtx = null, mmBounds = null;
function rebuildMinimap() {
  mm = document.getElementById('minimap');
  if (!mm) return;
  mm.width = 180; mm.height = 180;
  mmCtx = mm.getContext('2d');
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const r of route) { x0 = Math.min(x0, r.x); x1 = Math.max(x1, r.x); z0 = Math.min(z0, r.z); z1 = Math.max(z1, r.z); }
  mmBounds = { x0, x1, z0, z1 };
  // draw static route once to offscreen
  const off = document.createElement('canvas'); off.width = 180; off.height = 180;
  const g = off.getContext('2d');
  g.fillStyle = 'rgba(10,20,14,0.55)'; g.fillRect(0, 0, 180, 180);
  g.strokeStyle = '#e8e2cf'; g.lineWidth = 3; g.beginPath();
  route.forEach((r, i) => { const [px, py] = mmPt(r.x, r.z); if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); });
  g.stroke();
  g.fillStyle = '#e25b2b'; g.beginPath(); const [fx, fy] = mmPt(FINISH.x, FINISH.z); g.arc(fx, fy, 4, 0, 7); g.fill();
  mmCtx._base = off;
}
function mmPt(x, z) {
  const pad = 12, w = 180 - pad * 2;
  const sc = Math.min(w / (mmBounds.x1 - mmBounds.x0), w / (mmBounds.z1 - mmBounds.z0));
  const px = pad + (x - mmBounds.x0) * sc;
  const py = 180 - pad - (z - mmBounds.z0) * sc;
  return [px, py];
}
function updateMinimap() {
  if (!mmCtx || !mmCtx._base) return;
  mmCtx.clearRect(0, 0, 180, 180);
  mmCtx.drawImage(mmCtx._base, 0, 0);
  const dot = (rig, col, r) => { const [px, py] = mmPt(rig.x, rig.z); mmCtx.fillStyle = col; mmCtx.beginPath(); mmCtx.arc(px, py, r, 0, 7); mmCtx.fill(); };
  for (const r of aiRigs) dot(r, '#' + r.color.toString(16).padStart(6, '0'), 3);
  dot(playerRig, '#ffd34a', 4.5);
}

// ---- Garage / menu ----------------------------------------------------------------
function buildGarage() {
  const el = document.getElementById('cars');
  el.innerHTML = '';
  for (const c of CAR_DEFS) {
    const card = document.createElement('button');
    card.className = 'car-card' + (c.id === state.car ? ' sel' : '');
    card.dataset.id = c.id;
    card.innerHTML = `<div class="car-name">${c.name}</div>
      <div class="car-tag">${c.tag} · ${c.era}</div>
      <div class="stat"><span>Top</span><i style="width:${c.stats.top * 100}%"></i></div>
      <div class="stat"><span>Accel</span><i style="width:${c.stats.accel * 100}%"></i></div>
      <div class="stat"><span>Grip</span><i style="width:${c.stats.grip * 100}%"></i></div>
      <div class="car-desc">${c.desc}</div>`;
    card.addEventListener('click', () => { state.car = c.id; buildGarage(); previewCar(c); });
    el.appendChild(card);
  }
}
function buildDiffPills() {
  const el = document.getElementById('diffs');
  el.innerHTML = '';
  for (const k of Object.keys(DIFF)) {
    const b = document.createElement('button');
    b.className = 'pill' + (state.difficulty === k ? ' sel' : '');
    b.textContent = DIFF[k].name;
    b.title = DIFF[k].label;
    b.addEventListener('click', () => { state.difficulty = k; buildDiffPills(); });
    el.appendChild(b);
  }
}

// Menu preview: show the selected car on the road at the start, slow orbit.
let previewRig = null;
function previewCar(def) {
  if (previewRig) scene.remove(previewRig.root);
  const d = getCarDef(def.id);
  previewRig = makeRig(d, false, 9);
  previewRig.root.position.set(START.x, roadHeight(0) + 0.06, START.z);
  previewRig.root.rotation.y = Math.atan2(START.tx, START.tz);
  scene.add(previewRig.root);
  const nm = document.getElementById('menu-carname');
  if (nm) nm.textContent = d.name + ' — ' + d.desc;
}
function clearPreview() { if (previewRig) { scene.remove(previewRig.root); previewRig = null; } }

function showMenu() {
  state.mode = 'menu'; clearRigs();
  document.getElementById('menu').classList.remove('hidden');
  document.getElementById('hud').classList.remove('show');
  document.getElementById('results').classList.remove('show');
  document.getElementById('pause').classList.remove('show');
  document.getElementById('mobile').classList.remove('show');
  finishFired = false;
  const def = getCarDef(state.car);
  previewCar(def);
  race.phase = 'idle';
  // Menu camera: orbiting the car on the road start
  setRegion('forest');
  buildGarage(); buildDiffPills();
  const best = loadRecord().best;
  document.getElementById('menu-best').textContent = best ? 'Best: ' + fmtTime(best) : 'No best time yet';
}

// ---- Touch controls -----------------------------------------------------------------
function isTouch() { return ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0; }
function setupTouch() {
  const hold = (id, onDown, onUp) => {
    const el = document.getElementById(id);
    if (!el) return;
    const down = e => { e.preventDefault(); el.classList.add('on'); onDown(); };
    const up = e => { e.preventDefault(); el.classList.remove('on'); onUp(); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  };
  hold('t-left', () => touch.steer = -1, () => touch.steer = 0);
  hold('t-right', () => touch.steer = 1, () => touch.steer = 0);
  hold('t-gas', () => touch.throttle = 1, () => touch.throttle = 0);
  hold('t-brake', () => touch.brake = 1, () => touch.brake = 0);
  hold('t-hand', () => touch.handbrake = true, () => touch.handbrake = false);
  const tap = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', e => { e.preventDefault(); fn(); }); };
  tap('t-cam', toggleCam); tap('t-reset', resetCar); tap('t-mute', toggleMute); tap('t-pause', togglePause);
}

// ---- Start-up & loop ---------------------------------------------------------------
export function startGame() {
  const rec = loadRecord();
  state.difficulty = rec.diff && DIFF[rec.diff] ? rec.diff : 'club';
  state.car = CAR_DEFS[0].id;
  initRenderer();
  buildWorld();
  showMenu();
  // Menu camera framing the road start
  let t0 = 0;
  const frame = () => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    if (state.mode === 'menu') {
      t0 += dt;
      const f = START;
      const ang = t0 * 0.12;
      const cx = f.x + Math.cos(ang) * 0 - f.tx * 8, cz = f.z - f.tz * 8;
      camera.position.set(cx + Math.sin(ang) * 7, roadHeight(0) + 3, cz + Math.cos(ang) * 7);
      camera.lookAt(f.x + f.tx * 6, roadHeight(0) + 1.5, f.z + f.tz * 6);
      if (previewRig) previewRig.root.rotation.y = Math.atan2(f.tx, f.tz) + Math.sin(t0 * 0.4) * 0.08;
    } else if (!state.paused) {
      updateRace(dt);
      updateCamera(dt);
      if (playerRig) updateSun(playerRig.root.position);
      updateWheelsAll(dt);
    }
    updateBirds(dt);
    renderer.render(scene, camera);
  };
  frame();
  setupTouch();
  wireUi();
}

function updateBirds(dt) {
  AU.updateBirds(performance.now() / 1000, dt);
}

// Wheels: spin with forward speed, steer front wheels only.
function updateWheelsAll(dt) {
  if (playerRig) animateCar(playerRig, dt);
  for (const r of aiRigs) animateCar(r, dt);
}
function animateCar(rig, dt) {
  const signed = rig.vx * Math.sin(rig.heading) + rig.vz * Math.cos(rig.heading);
  rig.wheelRot += (signed / Math.max(0.2, rig.model.wheels[0].r)) * dt;
  for (const w of rig.model.wheels) {
    w.spin.rotation.x = rig.wheelRot;
    if (w.front) w.pivot.rotation.y = rig.steerAng * 0.5;
  }
}

function wireUi() {
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', e => { e.preventDefault(); fn(); }); };
  on('btn-start', () => startRace(state.difficulty, state.car));
  on('btn-retry', () => startRace(state.difficulty, state.car));
  on('btn-restart', () => { document.getElementById('pause').classList.remove('show'); state.paused = false; startRace(state.difficulty, state.car); });
  on('btn-garage', () => showMenu());
  on('btn-resume', () => togglePause());
  on('btn-quit', () => { state.paused = false; document.getElementById('pause').classList.remove('show'); showMenu(); });
  on('btn-mute', () => toggleMute());
  on('btn-cam', () => toggleCam());
  on('btn-reset', () => resetCar());
  on('btn-pause', () => togglePause());
  on('btn-help', () => document.getElementById('help').classList.toggle('show'));
  syncMuteBtn();
}

export function pauseLoopOk() { return true; }
export { race, playerRig as _rig };
// Debug handle for automated tests (read-only use).
window.__R2K = { get rig() { return playerRig; }, race, state, aiRigs: () => aiRigs, startRace };
