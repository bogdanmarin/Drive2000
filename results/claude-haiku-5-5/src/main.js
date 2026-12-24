// Route 2000 - game controller: state machine, physics, AI, camera, HUD, input.
import * as THREE from 'three';
import { CARS, buildCar } from './cars.js';
import { buildWorld, obstacles } from './world.js';
import { centre, dist as distArr, TRACK_LENGTH, sampleAt, nearestIndex, groundHeight, LAKE, sectionName, TRACK_HALF_WIDTH } from './track.js';
import * as AU from './audio.js';

// ---------- utilities ----------
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const wrapAngle = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), ms);
}
function safeGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

// ---------- settings / difficulty ----------
const DIFF = {
  rookie: { name: 'Rookie', aiSpeed: 0.86, aiCount: 3, playerGrip: 1.1 },
  club: { name: 'Club', aiSpeed: 0.95, aiCount: 4, playerGrip: 1.0 },
  pro: { name: 'Pro', aiSpeed: 1.02, aiCount: 5, playerGrip: 0.95 }
};
let difficulty = safeGet('r2000_diff') || 'club';
if (!DIFF[difficulty]) difficulty = 'club';
let selectedCar = 0;
let camMode = 0; // 0 chase, 1 close, 2 bonnet
const bestKey = 'r2000_best';
function loadBest() { return parseFloat(safeGet(bestKey) || '0') || 0; }

// ---------- renderer / scene ----------
const canvas = $('c');
const params = new URLSearchParams(location.search);
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  $('fatal').classList.remove('hidden'); $('fatalMsg').textContent = 'WebGL is not available in this browser. Try enabling hardware acceleration or another browser.';
  throw e;
}
const gl = renderer.getContext();
const dbg = gl.getExtension('WEBGL_debug_renderer_info');
const renderName = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '';
const software = /swiftshader|llvmpipe|software/i.test(renderName) || params.has('lowfx');
const LOW_FX = software && !params.has('hq');
const PR = Math.min(window.devicePixelRatio || 1, parseFloat(params.get('pr')) || (LOW_FX ? 1 : 1.5));
renderer.setPixelRatio(PR);
renderer.shadowMap.enabled = !LOW_FX;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const skyCol = new THREE.Color(0x8fd0f2);
scene.background = skyCol;
scene.fog = new THREE.Fog(0xa8dcf5, 120, 620);

const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2500);

// lights
const hemi = new THREE.HemisphereLight(0xcfeaff, 0x4a6a2a, 0.9); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d0, 1.6);
sun.position.set(-120, 220, 80);
sun.castShadow = !LOW_FX;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -120; sun.shadow.camera.right = 120; sun.shadow.camera.top = 120; sun.shadow.camera.bottom = -120;
sun.shadow.camera.far = 500; sun.shadow.bias = -0.0008;
scene.add(sun); scene.add(sun.target);

buildWorld(scene);

// clouds: simple drifting puffs
const clouds = [];
for (let i = 0; i < 14; i++) {
  const g = new THREE.Group();
  for (let k = 0; k < 4; k++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(rr(10, 16), 10, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.85 }));
    m.position.set(rr(-18, 18), rr(-2, 4), rr(-6, 6)); g.add(m);
  }
  g.position.set(rr(-300, 1200), rr(150, 230), rr(-200, 900));
  g.userData.speed = rr(0.5, 1.5);
  scene.add(g); clouds.push(g);
}
function rr(a, b) { return a + (b - a) * Math.random(); }

// birds (simple flock of V-shapes)
const birds = [];
for (let i = 0; i < 18; i++) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 0.15), new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 1 }));
  m.position.set(rr(0, 900), rr(40, 90), rr(0, 800));
  m.userData = { a: rr(0, 6.28), r: rr(40, 160), cx: rr(200, 700), cz: rr(200, 600), s: rr(0.1, 0.25) };
  scene.add(m); birds.push(m);
}

// swaying grass/reeds using vertex shader-free sine transform on a few instanced tufts
const tufts = [];
{
  const tg = new THREE.ConeGeometry(0.12, 0.8, 4); tg.translate(0, 0.4, 0);
  const tm = new THREE.MeshStandardMaterial({ color: 0x6a9a3a, roughness: 1 });
  for (let i = 0; i < 260; i++) {
    const cx = 500 + rr(-340, 340), cz = 300 + rr(-300, 300);
    const idx = nearestIndex(cx, cz, 0).index;
    const d = Math.hypot(centre[idx].x - cx, centre[idx].y - cz);
    if (d < 8) continue;
    const m = new THREE.Mesh(tg, tm);
    m.position.set(cx, groundHeight(cx, cz, idx) - 0.05, cz);
    m.userData.phase = rr(0, 6);
    scene.add(m); tufts.push(m);
  }
}

// ---------- car physics model ----------
function makeCarBody(def, isPlayer) {
  const mesh = buildCar(def);
  scene.add(mesh);
  const ud = mesh.userData;
  return {
    def, mesh, isPlayer,
    x: 0, z: 0, heading: 0, vx: 0, vz: 0,
    speed: 0, yawRate: 0, steer: 0, throttle: 0, brake: 0, handbrake: false,
    rpm: 0.2, gear: 1, slip: 0, offroad: 0, wheelRot: 0,
    s: 0, lap: 0, finished: false, finishTime: 0, idx: 0, hint: 0,
    hitCool: 0, submerged: false, bounce: 0, shake: 0, lateralOffset: 0,
    wheels: ud.wheels, aiTarget: 0, aiLane: 0, aiSpeed: 1, aiOffset: 0,
    ghostTimer: 0, dead: false, destroyed: 0, cruise: 0
  };
}

// Physics params derived from car stats & difficulty
function carPhysics(c, diffMult) {
  const s = c.def;
  const maxV = (s.top / 3.6) * diffMult;       // m/s
  const accel = 4.5 + s.accel * 0.8;           // m/s^2 at low speed
  const grip = 2.2 + s.grip * 0.45;
  const turn = 0.55 + s.handling * 0.05;       // max steer rad
  return { maxV, accel, grip, turn };
}

// ---------- game state ----------
const game = {
  state: 'menu',         // menu | countdown | race | paused | finished
  t: 0, countdown: 0, raceTime: 0, cars: [], player: null,
  diff: DIFF[difficulty], cam: 0, camShake: 0,
  lastFinishPos: 0, finishOrder: 0, finishedAt: 0, autoCoast: false,
  fsec: 0, lastSect: '', lastProg: 0, gearTimer: 0, bestNew: false
};

// place car at start: centreline index 0 with heading
function placeCar(c, s, offset = 0) {
  const sp = sampleAt(s);
  c.s = s; c.x = sp.x + sp.tz * 0 + (-sp.tz) * offset; c.z = sp.z + sp.tx * 0 + sp.tx * offset;
  c.heading = Math.atan2(sp.tx, sp.tz);
  c.vx = c.vz = 0; c.speed = 0; c.idx = nearestIndex(c.x, c.z, 0).index; c.hint = c.idx;
  c.lap = 0; c.finished = false; c.finishTime = 0; c.hitCool = 0;
  c.mesh.position.set(c.x, groundHeight(c.x, c.z, c.idx) + 0.03, c.z);
  c.mesh.rotation.set(0, c.heading, 0);
}

function spawnRace() {
  for (const c of game.cars) scene.remove(c.mesh);
  game.cars = [];
  const player = makeCarBody(CARS[selectedCar], true);
  placeCar(player, 0, 0);
  game.cars.push(player);
  const aiDefs = CARS.filter((_, i) => i !== selectedCar);
  const picks = [];
  for (let i = 0; i < game.diff.aiCount; i++) picks.push(aiDefs[i % aiDefs.length]);
  picks.forEach((def, i) => {
    const ai = makeCarBody(def, false);
    const off = [-2.2, 2.2, 0, -2.2, 2.2][i % 5];
    const sStart = -(i + 1) * 9;  // grid behind player
    placeCar(ai, 0, off);
    ai.s = sStart; ai.aiLane = off; ai.aiSpeed = game.diff.aiSpeed * (0.94 + (i % 3) * 0.03);
    ai.aiOffset = off;
    game.cars.push(ai);
  });
  game.player = player;
  // AI grid spacing behind start
  game.cars.forEach((c, i) => { if (!c.isPlayer) { const sp = sampleAt(Math.max(0, c.s)); c.mesh.visible = true; } });
}

// ---------- AI ----------
function updateAI(c, dt, others) {
  const ph = carPhysics(c, c.aiSpeed);
  // target speed: slower in corners
  const look = sampleAt(c.s + 40);
  const ahead = sampleAt(c.s + 12);
  const curv = Math.abs(wrapAngle(Math.atan2(look.tx, look.tz) - Math.atan2(ahead.tx, ahead.tz)));
  let target = ph.maxV * (1 - Math.min(0.42, curv * 2.8));
  // avoid other cars (slow when close ahead)
  for (const o of others) {
    if (o === c) continue;
    const dx = o.x - c.x, dz = o.z - c.z;
    const along = dx * Math.sin(c.heading) + dz * Math.cos(c.heading);
    const side = dx * Math.cos(c.heading) - dz * Math.sin(c.heading);
    if (along > 0 && along < 14 && Math.abs(side) < 3) target *= 0.85;
  }
  c.throttle = clamp((target - c.speed) * 0.45, -0.1, 1);
  c.brake = c.speed > target + 2 ? clamp((c.speed - target) * 0.15, 0, 1) : 0;
  // lane selection for overtaking: pick lane that avoids blocking car
  let laneTarget = c.aiOffset;
  for (const o of others) {
    if (o === c) continue;
    const dx = o.x - c.x, dz = o.z - c.z;
    const along = dx * Math.sin(c.heading) + dz * Math.cos(c.heading);
    if (along > 0 && along < 18) {
      const side = dx * Math.cos(c.heading) - dz * Math.sin(c.heading);
      laneTarget = side >= 0 ? -2.4 : 2.4;
    }
  }
  c.aiOffset = lerp(c.aiOffset, laneTarget, dt * 0.6);
  c.aiTarget = c.aiOffset;
  // steering toward target lane point on track ahead
  const tgt = sampleAt(c.s + 8);
  const tx = tgt.x + (-tgt.tz) * c.aiOffset, tz = tgt.z + tgt.tx * c.aiOffset;
  const desired = Math.atan2(tx - c.x, tz - c.z);
  const err = wrapAngle(desired - c.heading);
  c.steer = clamp(err * 1.2, -1, 1);
  c.handbrake = false;
}

// ---------- physics step ----------
function stepCar(c, dt, input) {
  const diffMult = c.isPlayer ? game.diff.playerGrip : 1;
  const ph = carPhysics(c, c.isPlayer ? 1 : c.aiSpeed);
  const sp = c.speed;
  // forward/back vectors (car forward is +Z local rotated by heading)
  const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
  const rx = fz, rz = -fx;
  // surface sampling
  const near = nearestIndex(c.x, c.z, c.hint);
  c.hint = near.index; c.idx = near.index;
  const dRoad = Math.sqrt(near.dist2);
  const onRoad = dRoad < TRACK_HALF_WIDTH + 0.4;
  c.offroad = onRoad ? 0 : clamp((dRoad - TRACK_HALF_WIDTH) / 6, 0, 1);
  const groundY = groundHeight(c.x, c.z, near.index);
  const lake = Math.hypot(c.x - LAKE.x, c.z - LAKE.z) < LAKE.r;
  c.submerged = lake && groundY < LAKE.level + 0.2;

  // engine
  const thr = input.throttle;
  let accelForce = thr * ph.accel * (1 - Math.min(1, sp / ph.maxV) ** 2) * (c.offroad > 0 ? 0.5 : 1);
  let brakeForce = input.brake * (sp > 0.5 ? 14 : 5);
  let drag = 0.0012 * sp * sp + 0.12 * sp / 30; // aero + rolling
  if (c.offroad > 0) drag += 1.6 * c.offroad * (sp / 10);
  if (c.submerged) drag += 6 * (sp / 10);
  const longAcc = accelForce - brakeForce * Math.sign(sp || 1) - drag * Math.sign(sp || 1) * (Math.abs(sp) > 0.05 ? 1 : 0);
  let newSpeed = sp + (longAcc) * dt;
  if (input.brake > 0 && sp < 0.3 && input.reverse) newSpeed = Math.max(-8, sp - 6 * dt);
  // steering
  const speedF = clamp(1 - Math.abs(newSpeed) / (ph.maxV * 1.4), 0.25, 1);
  const maxSteer = ph.turn * speedF * (c.isPlayer ? 1 : 0.95);
  c.steer = lerp(c.steer, clamp(input.steer, -1, 1) * maxSteer, Math.min(1, dt * 8));
  // handbrake: reduced rear grip -> yaw
  let grip = ph.grip * diffMult * (c.offroad > 0 ? 0.45 : 1) * (c.submerged ? 0.2 : 1);
  if (input.handbrake && Math.abs(newSpeed) > 4) grip *= 0.4;
  // yaw from steer
  const turnRate = (newSpeed * Math.tan(c.steer) / Math.max(1.5, ph.turn)) * 0.65;
  c.yawRate = lerp(c.yawRate, turnRate, Math.min(1, dt * grip * 1.2));
  c.heading += c.yawRate * dt;
  if (input.handbrake && Math.abs(newSpeed) > 6) c.heading += 0.9 * dt * Math.sign(c.steer || 0.5) * (c.isPlayer ? 0.4 : 0);
  // slip: lateral velocity bleeds slowly
  const vfx = Math.sin(c.heading) * newSpeed, vfz = Math.cos(c.heading) * newSpeed;
  c.slip = clamp(Math.abs(c.yawRate) * Math.abs(newSpeed) * 0.04, 0, 1);
  // position
  c.speed = newSpeed;
  c.x += vfx * dt; c.z += vfz * dt;
  // wheel animation: spin by distance travelled, front steer
  c.wheelRot += (newSpeed * dt) / c.def.wheelR;
  c.engineTarget = Math.abs(newSpeed);
  // rpm simulation
  const gratio = Math.abs(newSpeed) / Math.max(1, ph.maxV);
  c.rpm = lerp(c.rpm, clamp(0.18 + gratio * 0.82 + thr * 0.15, 0.15, 1), Math.min(1, dt * 6));
  c.gear = clamp(Math.floor(gratio * 6) + 1, 1, 6);
  // collisions with scenery
  resolveScenery(c, dt);
  // y placement: ground height + bounce
  const gy = groundHeight(c.x, c.z, c.idx);
  c.bounce = Math.max(0, c.bounce - dt * 3);
  const targetY = c.submerged ? LAKE.level : gy;
  c.mesh.position.set(c.x, targetY + 0.03 + c.bounce * 0.2, c.z);
  c.mesh.rotation.set(0, c.heading, 0);
  // roll/pitch cosmetic
  c.mesh.rotation.z = clamp(-c.yawRate * newSpeed * 0.003, -0.08, 0.08);
  c.mesh.rotation.x = clamp(-(input.brake - thr) * 0.02, -0.05, 0.05);
  // wheel visuals
  for (const w of c.wheels) {
    w.spin.rotation.x = c.wheelRot;  // rotate around axle (local X) in travel direction
    if (w.front) w.pivot.rotation.y = c.steer * 0.55;
  }
  // progress
  c.s = distArr[c.idx];
}


// Scenery collisions: circles & boxes from world.obstacles
const TMP = { nx: 0, nz: 0 };
function resolveScenery(c, dt) {
  const carR = 1.0;
  const cx = c.x, cz = c.z;
  for (const o of obstacles) {
    if (!o.type) continue;
    if (o.type === 'circle') {
      const dx = cx - o.x, dz = cz - o.z;
      const d2 = dx * dx + dz * dz;
      const rr2 = (o.r + carR * 0.9) ** 2;
      if (d2 < rr2 && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const push = (o.r + carR * 0.9) - d;
        const nx = dx / d, nz = dz / d;
        c.x += nx * push; c.z += nz * push;
        if (o.hard) {
          const vn = c.speed * (Math.sin(c.heading) * nx + Math.cos(c.heading) * nz);
          c.speed *= 0.2; c.yawRate += (Math.random() - 0.5) * 1.2;
          c.shake = Math.max(c.shake, 0.6); if (c.isPlayer) { AU.thud(0.6, 'solid'); spark(o.x, o.z); }
        } else {
          c.speed *= 0.82;
          if (c.isPlayer) AU.rustle(0.2);
          o.hp = (o.hp || 0) + 1;
          if (o.kind === 'hay' || o.kind === 'fence' || o.kind === 'post') { o.dead = true; }
        }
      }
    } else if (o.type === 'box') {
      // oriented box in XZ
      const cs = Math.cos(o.rot), sn = Math.sin(o.rot);
      const lx = (cx - o.x) * cs - (cz - o.z) * sn;
      const lz = (cx - o.x) * sn + (cz - o.z) * cs;
      const ex = o.hx + carR * 0.9, ez = o.hz + carR * 0.9;
      if (Math.abs(lx) < ex && Math.abs(lz) < ez) {
        const px = ex - Math.abs(lx), pz = ez - Math.abs(lz);
        let nlx = 0, nlz = 0;
        if (px < pz) nlx = Math.sign(lx) || 1; else nlz = Math.sign(lz) || 1;
        const push = px < pz ? px : pz;
        const wx = nlx * cs + nlz * sn, wz = -nlx * sn + nlz * cs;
        c.x += wx * push; c.z += wz * push;
        c.speed *= 0.2;
        c.shake = Math.max(c.shake, 0.6);
        if (c.isPlayer) AU.thud(0.7, 'solid');
      }
    }
  }
  // lake: keep off the water, slow when submerged
  // end barrier handled as obstacle box
}

function spark(x, z) { /* particle burst handled by fx */ fxBurst(x, 0.8, z, 6, 0xbba88a); }

// ---------- particles / fx ----------
const fx = [];
function fxBurst(x, y, z, n, color) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 4, 3), new THREE.MeshBasicMaterial({ color }));
    m.position.set(x, y, z);
    m.userData = { v: new THREE.Vector3(rr(-3, 3), rr(1, 4), rr(-3, 3)), life: 0.7 };
    scene.add(m); fx.push(m);
  }
}
function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    f.userData.life -= dt;
    f.userData.v.y -= 9.8 * dt;
    f.position.addScaledVector(f.userData.v, dt);
    if (f.userData.life <= 0) { scene.remove(f); fx.splice(i, 1); }
  }
}

// car-to-car collisions
function carCollisions(dt) {
  for (let i = 0; i < game.cars.length; i++) for (let j = i + 1; j < game.cars.length; j++) {
    const a = game.cars[i], b = game.cars[j];
    const dx = b.x - a.x, dz = b.z - a.z;
    const d = Math.hypot(dx, dz);
    const minD = 2.1;
    if (d < minD && d > 1e-4) {
      const nx = dx / d, nz = dz / d;
      const push = (minD - d) / 2;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      const va = a.speed, vb = b.speed;
      a.speed *= 0.7; b.speed *= 0.7;
      a.yawRate += (Math.random() - 0.5) * 0.6; b.yawRate -= (Math.random() - 0.5) * 0.6;
      a.bounce = 0.6; b.bounce = 0.6;
      if (a.isPlayer || b.isPlayer) {
        const p = a.isPlayer ? a : b;
        p.shake = Math.max(p.shake, 0.8);
        AU.thud(0.5, 'metal');
        fxBurst((a.x + b.x) / 2, 0.8, (a.z + b.z) / 2, 8, 0xffe0a0);
      }
    }
  }
}

// ---------- camera ----------
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
function updateCamera(dt, target) {
  const p = target;
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  let back, up, look;
  if (camMode === 0) { back = 7; up = 2.6; look = 4; }
  else if (camMode === 1) { back = 4.2; up = 1.6; look = 2; }
  else { back = -0.4; up = 1.2; look = 8; }
  const cx = p.x - fx * back, cz = p.z - fz * back;
  const gy = groundHeight(p.x, p.z, p.idx);
  let cy = Math.max(p.mesh.position.y, gy) + up;
  const sh = p.shake * 0.25;
  camPos.set(cx + rr(-sh, sh), Math.max(cy, gy + 1.0) + rr(-sh, sh), cz);
  const lerpF = 1 - Math.exp(-dt * 5);
  camera.position.lerp(camPos, lerpF);
  camLook.set(p.x + fx * look, p.mesh.position.y + 1.0, p.z + fz * look);
  camera.lookAt(camLook);
  // speed FOV
  const targetFov = 60 + clamp(Math.abs(p.speed) / 3, 0, 14);
  if (Math.abs(camera.fov - targetFov) > 0.05) { camera.fov += (targetFov - camera.fov) * lerpF; camera.updateProjectionMatrix(); }
}

// ---------- input ----------
const keys = {};
const touchState = { gas: false, brake: false, left: false, right: false, hand: false };
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.code === 'KeyM') { AU.setMuted(!AU.isMuted()); toast(AU.isMuted() ? 'Sound off' : 'Sound on', 1200); }
  if (e.code === 'KeyC' && game.state === 'race') { camMode = (camMode + 1) % 3; toast(['Chase cam', 'Close cam', 'Bonnet cam'][camMode], 1000); }
  if (e.code === 'KeyR' && game.state === 'race') resetToRoad(game.player);
  if (e.code === 'Escape') { if (game.state === 'race') pauseGame(); else if (game.state === 'paused') resumeGame(); }
  if (game.state === 'menu') {
    if (e.code === 'Enter') startRace();
  }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (game.state === 'race') pauseGame(); });

function readInput() {
  const gas = keys.KeyW || keys.ArrowUp || touchState.gas;
  const brk = keys.KeyS || keys.ArrowDown || touchState.brake;
  const left = keys.KeyA || keys.ArrowLeft || touchState.left;
  const right = keys.KeyD || keys.ArrowRight || touchState.right;
  const hand = keys.Space || touchState.hand;
  return {
    throttle: gas ? 1 : 0,
    brake: brk ? 1 : 0,
    reverse: brk,
    steer: (left ? 1 : 0) - (right ? 1 : 0),
    handbrake: !!hand
  };
}

// touch controls
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
function bindTouch(id, onDown, onUp) {
  const el = $(id); if (!el) return;
  const d = (e) => { e.preventDefault(); onDown(); };
  const u = (e) => { e.preventDefault(); onUp(); };
  el.addEventListener('pointerdown', d); el.addEventListener('pointerup', u);
  el.addEventListener('pointercancel', u); el.addEventListener('pointerleave', u);
}
bindTouch('tGas', () => touchState.gas = true, () => touchState.gas = false);
bindTouch('tBrake', () => touchState.brake = true, () => touchState.brake = false);
bindTouch('tLeft', () => touchState.left = true, () => touchState.left = false);
bindTouch('tRight', () => touchState.right = true, () => touchState.right = false);
bindTouch('tHand', () => touchState.hand = true, () => touchState.hand = false);
$('tCam').addEventListener('pointerdown', (e) => { e.preventDefault(); camMode = (camMode + 1) % 3; });
$('tReset').addEventListener('pointerdown', (e) => { e.preventDefault(); if (game.state === 'race') resetToRoad(game.player); });
$('tMute').addEventListener('pointerdown', (e) => { e.preventDefault(); AU.setMuted(!AU.isMuted()); });
$('pauseBtn').addEventListener('click', () => { if (game.state === 'race') pauseGame(); });

// ---------- reset to road ----------
function resetToRoad(c) {
  if (!c) return;
  const near = nearestIndex(c.x, c.z, c.hint);
  const sp = sampleAt(distArr[near.index]);
  c.x = sp.x; c.z = sp.z; c.heading = Math.atan2(sp.tx, sp.tz);
  c.speed = 0; c.yawRate = 0; c.hint = near.index; c.idx = near.index;
  toast('Reset to road', 1000);
}

// ---------- menus ----------
function buildMenu() {
  const wrap = $('cars'); wrap.innerHTML = '';
  CARS.forEach((c, i) => {
    const el = document.createElement('div');
    el.className = 'card-car' + (i === selectedCar ? ' sel' : '');
    el.innerHTML = `<div class="sw" style="background:#${c.color.toString(16).padStart(6, '0')}"></div><b>${c.name}</b><small>${c.era} &middot; ${c.kind}</small>`;
    el.addEventListener('click', () => { selectedCar = i; buildMenu(); showCarInfo(); });
    wrap.appendChild(el);
  });
  showCarInfo();
  document.querySelectorAll('#diffs button').forEach(b => {
    b.classList.toggle('sel', b.dataset.d === difficulty);
    b.onclick = () => { difficulty = b.dataset.d; game.diff = DIFF[difficulty]; safeSet('r2000_diff', difficulty); buildMenu(); };
  });
  const best = loadBest();
  $('best').textContent = best ? `Best time: ${fmt(best)} (${DIFF[difficulty].name})` : 'No best time yet';
}
function showCarInfo() {
  const c = CARS[selectedCar];
  const bar = (v) => '&#9632;'.repeat(v) + '<span style="color:#405">&#9632;</span>'.repeat(0) + '&#9633;'.repeat(10 - v);
  $('carinfo').innerHTML = `<b>${c.name}</b> &middot; ${c.kind}<br>${c.desc}<div class="stats">`
    + `<span>Top ${c.top} km/h</span><span>Accel ${c.accel}/10</span><span>Grip ${c.grip}/10</span><span>Handling ${c.handling}/10</span></div>`;
}

function fmt(t) {
  if (!isFinite(t) || t <= 0) return '--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

function showScreen(name) {
  for (const id of ['menu', 'pause', 'results']) $(id).classList.add('hidden');
  $('hud').classList.add('hidden');
  if (name === 'hud') $('hud').classList.remove('hidden');
  else $(name).classList.remove('hidden');
  $('touch').classList.toggle('hidden', !(isTouch && name === 'hud'));
}

function startRace() {
  AU.initAudio(); AU.resumeAudio();
  game.state = 'countdown';
  game.countdown = 3.6; game.cdStart = performance.now();
  game.raceTime = 0; game.finishOrder = 0; game.bestNew = false; game.autoCoast = false;
  game.diff = DIFF[difficulty];
  spawnRace();
  showScreen('hud');
  $('countdown').classList.remove('hidden');
  $('results').classList.add('hidden');
  $('timer').textContent = '0:00.00';
  $('best2').textContent = 'Best ' + fmt(loadBest());
  camMode = 0;
}

function pauseGame() { game.state = 'paused'; showScreen('pause'); }
function resumeGame() { game.state = game.prevState || 'race'; showScreen('hud'); }

function finishRace(c) {
  if (c.finished) return;
  c.finished = true;
  c.finishTime = game.raceTime;
  game.finishOrder++;
  c.place = game.finishOrder;
  if (c.isPlayer) {
    game.state = 'finished'; game.autoCoast = true; game.resultPlace = game.finishOrder;
    const prev = loadBest();
    game.bestNew = !prev || c.finishTime < prev;
    if (game.bestNew) safeSet(bestKey, String(c.finishTime));
    AU.beep(660, 0.12, 0.2); setTimeout(() => AU.beep(880, 0.25, 0.2), 130);
    setTimeout(showResults, 3800);
  }
}

function showResults() {
  const p = game.player;
  game.state = 'results';
  const diffName = DIFF[difficulty].name;
  $('resTitle').textContent = game.resultPlace === 1 ? 'VICTORY' : 'FINISH';
  $('resBody').innerHTML = `
    <div>Position: <b>${game.resultPlace} / ${game.cars.length}</b></div>
    <div>Time: <b>${fmt(p.finishTime)}</b></div>
    <div>Car: <b>${p.def.name}</b></div>
    <div>Difficulty: <b>${diffName}</b></div>
    <div>${game.bestNew ? '<span class="newbest">NEW BEST TIME!</span>' : 'Best: ' + fmt(loadBest())}</div>`;
  $('results').classList.remove('hidden');
  game.resultsShown = true;
}

// ---------- HUD ----------
function updateHUD(dt) {
  const p = game.player;
  const kmh = Math.round(Math.abs(p.speed) * 3.6);
  $('spd').textContent = kmh;
  $('gear').textContent = p.speed < -0.5 ? 'R' : (Math.abs(p.speed) < 0.3 ? 'N' : p.gear);
  $('rpm').style.width = (p.rpm * 100).toFixed(0) + '%';
  $('timer').textContent = fmt(game.raceTime);
  const prog = clamp(p.s / TRACK_LENGTH, 0, 1);
  $('progfill').style.width = (prog * 100).toFixed(1) + '%';
  // position
  const ordered = game.cars.slice().sort((a, b) => (b.finished ? 1e9 - (b.finishTime || 0) : b.s) - (a.finished ? 1e9 - (a.finishTime || 0) : a.s));
  const pos = ordered.indexOf(p) + 1;
  $('pos').textContent = `${pos}/${game.cars.length}`;
  $('sect').textContent = sectionName(prog);
  $('lap').textContent = `Dist ${(p.s / 1000).toFixed(2)} / ${(TRACK_LENGTH / 1000).toFixed(2)} km`;
  drawMinimap();
}

const mm = $('minimap').getContext('2d');
function drawMinimap() {
  const c = mm; const W = 150, H = 150;
  c.clearRect(0, 0, W, H);
  c.save(); c.beginPath(); c.arc(75, 75, 72, 0, Math.PI * 2); c.clip();
  // route bounds ~ x:[-20,1040], z:[-80,760]
  const sc = 0.13, ox = 60, oz = 50;
  const tx = (x) => 75 + (x - 500) * sc, ty = (z) => 75 + (z - 330) * sc;
  c.strokeStyle = '#d9c27a'; c.lineWidth = 3; c.beginPath();
  for (let i = 0; i < centre.length; i += 3) { const px = tx(centre[i].x), py = ty(centre[i].y); if (i === 0) c.moveTo(px, py); else c.lineTo(px, py); }
  c.stroke();
  // lake
  c.fillStyle = 'rgba(60,140,190,.6)'; c.beginPath(); c.arc(tx(LAKE.x), ty(LAKE.z), LAKE.r * sc, 0, Math.PI * 2); c.fill();
  // cars
  for (const k of game.cars) {
    c.fillStyle = k.isPlayer ? '#ffd54a' : '#e8563a';
    c.beginPath(); c.arc(tx(k.x), ty(k.z), k.isPlayer ? 4.5 : 3.2, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

// ---------- countdown ----------
function updateCountdown(dt) {
  game.countdown = 3.6 - (performance.now() - game.cdStart) / 1000;
  const n = Math.ceil(game.countdown);
  const el = $('countdown');
  if (game.countdown > 0.6) { el.textContent = n > 3 ? '' : String(Math.min(3, n)); if (n <= 3 && n !== game._lastN) { AU.beep(520, 0.15, 0.2); game._lastN = n; } }
  else if (game.countdown > 0) { el.textContent = 'GO!'; if (game._lastN !== 0) { AU.beep(880, 0.3, 0.25); game._lastN = 0; } }
  else { el.classList.add('hidden'); game.state = 'race'; game._lastN = null; }
  if (game.countdown <= -1 && game.state === 'race') { /* nothing */ }
}

// ---------- main loop ----------
let last = performance.now();
let frameCount = 0, fpsT = 0;
const clock = new THREE.Clock();
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

function tick() {
  requestAnimationFrame(tick);
  const now = performance.now();
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  game.t += dt;
  if (game.state === 'race' || game.state === 'countdown' || game.state === 'finished') {
    if (game.state === 'race') game.raceTime += dt;
    if (game.state === 'countdown') updateCountdown(dt);
    const p = game.player;
    // physics
    for (const c of game.cars) {
      if (c.isPlayer) {
        const inp = (game.state === 'race') ? readInput() : { throttle: 0, brake: 0, steer: 0, handbrake: false };
        if (game.state === 'race' && game.autoCoast === false) stepCar(c, dt, inp);
        else if (game.state === 'race' || game.state === 'finished') stepCar(c, dt, { throttle: 0, brake: 0.4, steer: 0, handbrake: false });
        else stepCar(c, dt, inp);
      } else {
        if (game.state === 'race' || game.state === 'finished') {
          updateAI(c, dt, game.cars);
          stepCar(c, dt, { throttle: c.throttle, brake: c.brake, steer: c.steer, handbrake: false, reverse: false });
        }
      }
      if (c.shake > 0) c.shake = Math.max(0, c.shake - dt * 2);
      // finish detection along track
      if (!c.finished && game.state === 'race' && c.s >= TRACK_LENGTH - 6 && c.s > 0) finishRace(c);
      // if AI finished, mark
    }
    carCollisions(dt);
    // AI finishing: after player finish, let AI keep going
    if (game.state === 'race' || game.state === 'finished') {
      for (const c of game.cars) if (!c.isPlayer && !c.finished && c.s >= TRACK_LENGTH - 6) finishRace(c);
    }
    if (game.state === 'race') updateHUD(dt);
    if (game.state === 'finished' || game.state === 'race') updateCamera(dt, p);
    AU.updateCar({ rpm: p.rpm, throttle: readInput().throttle, offroad: p.offroad, slip: p.slip, speed: Math.abs(p.speed) });
    AU.updateAmbience(dt);
    // motion for fx
    updateFx(dt);
    // ambient life
    for (const cl of clouds) { cl.position.x += cl.userData.speed * dt * 3; if (cl.position.x > 1300) cl.position.x = -320; }
    for (const b of birds) {
      b.userData.a += b.userData.s * dt;
      b.position.set(b.userData.cx + Math.cos(b.userData.a) * b.userData.r, 60 + Math.sin(b.userData.a * 0.5) * 8, b.userData.cz + Math.sin(b.userData.a) * b.userData.r);
      b.rotation.y = -b.userData.a + Math.PI / 2;
    }
    for (const t of tufts) t.rotation.z = Math.sin(game.t * 2 + t.userData.phase) * 0.15;
  } else {
    // menu idle: slow camera orbit over the route
    const a = game.t * 0.04;
    const pts = sampleAt(260 + Math.sin(game.t * 0.05) * 60);
    camera.position.set(pts.x + Math.cos(a) * 14, groundHeight(pts.x, pts.z, 0) + 6, pts.z + Math.sin(a) * 14);
    camera.lookAt(pts.x, groundHeight(pts.x, pts.z, 0) + 2, pts.z);
    for (const cl of clouds) { cl.position.x += cl.userData.speed * dt * 3; if (cl.position.x > 1300) cl.position.x = -320; }
    for (const b of birds) { b.userData.a += b.userData.s * dt; b.position.set(b.userData.cx + Math.cos(b.userData.a) * b.userData.r, 60 + Math.sin(b.userData.a * 0.5) * 8, b.userData.cz + Math.sin(b.userData.a) * b.userData.r); }
    for (const t of tufts) t.rotation.z = Math.sin(game.t * 2 + t.userData.phase) * 0.15;
    AU.updateAmbience(dt);
  }
  if (game.state === 'menu' || game.state === 'results' || game.state === 'paused') {
    // keep rendering the world behind overlays
    if (game.state === 'paused') { /* frozen */ }
  }
  // render
  renderer.render(scene, camera);
}

// ---------- start up ----------
window.addEventListener('error', (e) => { toast('Something went wrong: ' + (e.message || 'error'), 4000); });
buildMenu();
showScreen('menu');
$('startBtn').addEventListener('click', startRace);
$('resumeBtn').addEventListener('click', resumeGame);
$('restartBtn').addEventListener('click', startRace);
$('garageBtn').addEventListener('click', () => { game.state = 'menu'; showScreen('menu'); buildMenu(); });
$('againBtn').addEventListener('click', startRace);
$('garage2Btn').addEventListener('click', () => { game.state = 'menu'; showScreen('menu'); buildMenu(); });
document.body.addEventListener('pointerdown', () => AU.initAudio(), { once: true });
game.state = 'menu';
tick();
window.__r2000 = { game, scene, camera, renderer, LOW_FX, software };
