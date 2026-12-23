import * as THREE from 'three';
import { World, SECTIONS } from './world.js';
import { CAR_DEFS, createCar } from './cars.js';
import { AudioEngine } from './audio.js';
import { clamp, lerp, damp, fmtTime, ordinal, guardStorage } from './util.js';

const params = new URLSearchParams(location.search);
const storage = guardStorage();
const audio = new AudioEngine();
const canvas = document.getElementById('game');
const $ = (id) => document.getElementById(id);

function showToast(msg, ms = 2800) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), ms);
}
window.addEventListener('error', (e) => {
  if (e && e.message) showToast('Runtime: ' + e.message);
});

const isTouch = (('ontouchstart' in window) || navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches) && innerWidth < 1400;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: params.has('hq'), powerPreference: 'high-performance' });
} catch (err) {
  $('webglError').classList.remove('hidden');
  throw err;
}

let low = params.has('lowfx') ? true : params.has('hq') ? false : false;
if (!params.has('lowfx') && !params.has('hq')) {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
    low = /swiftshader|llvmpipe|software|mesa offscreen/i.test(String(name));
  } catch (e) { low = true; }
}
const pr = parseFloat(params.get('pr') || '') || (low ? 0.55 : Math.min(devicePixelRatio || 1, 1.5));
renderer.setPixelRatio(pr);
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = low ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.shadowMap.enabled = !low;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc9dce0);
scene.fog = new THREE.Fog(0xc9dce0, low ? 70 : 130, low ? 300 : 560);

const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.25, 3000);
camera.position.set(0, 4, -8);

function makeEnv() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  const grd = ctx.createLinearGradient(0, 0, 0, 64);
  grd.addColorStop(0, '#7fa8cf'); grd.addColorStop(0.5, '#d3e2e4'); grd.addColorStop(0.52, '#6d7f57'); grd.addColorStop(1, '#3b4a30');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = 'rgba(255,246,220,.95)';
  ctx.beginPath(); ctx.arc(96, 16, 6, 0, 7); ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(tex).texture;
  pmrem.dispose(); tex.dispose();
  return env;
}
if (!low) { try { scene.environment = makeEnv(); } catch (e) { } }

const world = new World(scene, { low });

const sun = world.sun;
const sunOffset = new THREE.Vector3(70, 130, -55);
scene.add(sun.target);

const aiDefs = [
  { def: CAR_DEFS[2], paint: 0x2b5fa8, number: 7, name: 'Renard #7' },
  { def: CAR_DEFS[4], paint: 0x1f6a4a, number: 12, name: 'Vautour #12' },
  { def: CAR_DEFS[0], paint: 0x8a2b2b, number: 3, name: 'Aigle #3' },
];

let selected = clamp(parseInt(storage.getItem('route2000.car') || '0', 10) || 0, 0, CAR_DEFS.length - 1);
let difficulty = clamp(parseInt(storage.getItem('route2000.diff') || '1', 10) || 0, 0, 2);
let best = parseFloat(storage.getItem('route2000.best') || '');
if (!isFinite(best) || best <= 0) best = null;

let player = null;
const P = {
  pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: 0, steer: 0,
  progress: 0, finished: false, finishTime: 0, autopilot: false, lastGear: 1, gear: 1, rpm: 0
};

const matCache = new Map();
function cheapify(root) {
  if (!low) return;
  root.traverse((o) => {
    if (!o.isMesh || !o.material || !o.material.isMeshStandardMaterial) return;
    const src = o.material;
    let m = matCache.get(src.uuid);
    if (!m) {
      m = new THREE.MeshPhongMaterial({
        color: src.color, map: src.map, emissive: src.emissive, emissiveIntensity: src.emissiveIntensity,
        transparent: src.transparent, opacity: src.opacity, side: src.side, shininess: src.metalness > 0.5 ? 90 : 34,
        specular: new THREE.Color(src.metalness > 0.5 ? 0x777777 : 0x222222), vertexColors: src.vertexColors,
      });
      matCache.set(src.uuid, m);
    }
    o.material = m;
  });
}
function makePlayerCar(idx) {
  if (player) { scene.remove(player.group); }
  player = createCar(CAR_DEFS[idx]);
  cheapify(player.group);
  scene.add(player.group);
  P.car = player;
  const sp = poseCarAt(player.group, world.startU - 0.004, -0.4);
  P.pos.copy(player.group.position);
  P.heading = Math.atan2(sp.tan.x, sp.tan.z);
  player.group.rotation.y = P.heading;
}
function poseCarAt(group, u, lat) {
  const s = world.sampleAt(clamp(u, 0, 1));
  const x = s.p.x + s.nor.x * lat, z = s.p.z + s.nor.z * lat;
  group.position.set(x, s.p.y + 0.02, z);
  group.rotation.y = Math.atan2(s.tan.x, s.tan.z);
  return s;
}
makePlayerCar(selected);

const ais = aiDefs.map((d, i) => {
  const car = createCar(d.def, { paint: d.paint, number: d.number });
  cheapify(car.group);
  car.group.visible = false;
  scene.add(car.group);
  return { ...d, car, dist: world.startDist, lat: 0, baseLat: i % 2 ? -1.8 : 1.8, speed: 0, pos: new THREE.Vector3(), s: world.sampleAt(0), finished: false, finishTime: 0, progress: 0 };
});

const keys = {};
let touchSteerL = false, touchSteerR = false, touchGas = false, touchBrake = false, touchHand = false;

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (keys[e.code]) return;
  keys[e.code] = true;
  if (e.code === 'KeyC') cycleCamera();
  if (e.code === 'KeyR' && (state === 'race' || state === 'countdown')) resetToRoad();
  if (e.code === 'KeyM') toggleSound();
  if (e.code === 'Escape') {
    if (state === 'race' || state === 'countdown') pauseRace();
    else if (state === 'paused') resumeRace();
  }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

function bindHold(id, set) {
  const el = $(id);
  if (!el) return;
  const on = (e) => { e.preventDefault(); el.classList.add('on'); set(true); };
  const off = () => { el.classList.remove('on'); set(false); };
  el.addEventListener('pointerdown', on);
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, off);
}
bindHold('tLeft', (v) => touchSteerL = v);
bindHold('tRight', (v) => touchSteerR = v);
bindHold('tGas', (v) => touchGas = v);
bindHold('tBrake', (v) => touchBrake = v);
bindHold('tHand', (v) => touchHand = v);
$('tCam').addEventListener('pointerdown', (e) => { e.preventDefault(); cycleCamera(); });
$('tReset').addEventListener('pointerdown', (e) => { e.preventDefault(); if (state === 'race' || state === 'countdown') resetToRoad(); });
$('tSound').addEventListener('pointerdown', (e) => { e.preventDefault(); toggleSound(); });

let state = 'menu';
let countdown = 0, raceTime = 0, finishTimer = 0, shake = 0, camMode = 0;
let cinematic = 0;
const camTarget = new THREE.Vector3();
const clock = new THREE.Clock();
let elapsed = 0;

function cycleCamera() {
  camMode = (camMode + 1) % 3;
  showToast(['Chase camera', 'Close camera', 'Bonnet camera'][camMode], 1200);
}
function toggleSound() {
  const muted = audio.toggleMute();
  showToast(muted ? 'Sound muted' : 'Sound on', 1200);
}
function setDiff(d) {
  difficulty = d;
  storage.setItem('route2000.diff', String(d));
  document.querySelectorAll('.pill').forEach(p => p.classList.toggle('sel', +p.dataset.diff === d));
}

const carList = $('carList');
CAR_DEFS.forEach((c, i) => {
  const card = document.createElement('div');
  card.className = 'car-card' + (i === selected ? ' sel' : '');
  card.innerHTML = `<span class="cc-swatch" style="background:#${c.paint.toString(16).padStart(6, '0')}"></span>
    <div class="cc-year">${c.year} · ${c.maker.toUpperCase()}</div>
    <div class="cc-name">${c.name}</div>
    <div class="cc-tag">${c.tag}</div>`;
  card.addEventListener('click', () => {
    if (state !== 'menu') return;
    selected = i;
    storage.setItem('route2000.car', String(i));
    document.querySelectorAll('.car-card').forEach((el, k) => el.classList.toggle('sel', k === i));
    makePlayerCar(i);
    updateStatsPanel();
  });
  carList.appendChild(card);
});

function updateStatsPanel() {
  const c = CAR_DEFS[selected];
  $('statName').textContent = c.name;
  $('statSub').textContent = `${c.year} · ${c.tag}`;
  $('statDesc').textContent = c.desc;
  $('statTopV').textContent = c.stats.top + ' km/h';
  $('statAccV').textContent = c.stats.accel.toFixed(1) + ' m/s²';
  $('statGripV').textContent = c.stats.grip.toFixed(1);
  $('statTop').style.width = clamp(c.stats.top / 270 * 100, 8, 100) + '%';
  $('statAcc').style.width = clamp(c.stats.accel / 12 * 100, 8, 100) + '%';
  $('statGrip').style.width = clamp(c.stats.grip / 10.5 * 100, 8, 100) + '%';
  $('statDrive').textContent = c.drive;
  $('statMass').textContent = c.mass + ' kg';
}
updateStatsPanel();
setDiff(difficulty);
$('menuBest').textContent = 'Best ' + fmtTime(best);
$('menuMode').textContent = low ? 'LOW FX' : 'HIGH FX';
document.querySelectorAll('.pill').forEach(p => p.addEventListener('click', () => setDiff(+p.dataset.diff)));

const marks = $('progressMarks');
SECTIONS.slice(1).forEach(s => {
  const i = document.createElement('i');
  i.style.left = (s.t0 * 100) + '%';
  marks.appendChild(i);
});

const rpmBar = $('rpmBar');
for (let i = 0; i < 14; i++) rpmBar.appendChild(document.createElement('i'));

function startRace() {
  audio.init();
  $('menu').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('results').classList.add('hidden');
  $('pause').classList.add('hidden');
  if (isTouch) $('touch').classList.remove('hidden');
  for (const a of ais) a.car.group.visible = true;
  resetRace();
}
function resetRace() {
  const s0 = poseCarAt(player.group, world.startU - 0.006, -0.6);
  P.pos.copy(player.group.position);
  P.vel.set(0, 0, 0);
  P.heading = Math.atan2(s0.tan.x, s0.tan.z);
  P.steer = 0; P.finished = false; P.autopilot = false; P.finishTime = 0; P.progress = world.startDist;
  player.group.rotation.y = P.heading;
  ais.forEach((a, i) => {
    a.dist = world.startDist + 13 + i * 9;
    a.speed = 0;
    a.lat = a.baseLat;
    a.finished = false;
    a.finishTime = 0;
    a.progress = a.dist;
    const s = world.sampleAt(clamp(a.dist / world.length, 0, 1));
    a.pos.set(s.p.x + s.nor.x * a.lat, s.p.y, s.p.z + s.nor.z * a.lat);
    a.car.group.position.copy(a.pos);
    a.car.group.rotation.y = Math.atan2(s.tan.x, s.tan.z);
    a.car.group.visible = true;
  });
  raceTime = 0;
  countdown = 3.55;
  finishTimer = 0;
  cinematic = 0;
  state = 'countdown';
  camMode = camMode || 0;
  $('countdown').classList.remove('hidden');
  $('countNum').className = '';
  $('countNum').textContent = '3';
  $('results').classList.add('hidden');
  $('pause').classList.add('hidden');
  camTarget.copy(P.pos).add(new THREE.Vector3(0, 1, 0));
  camera.position.copy(P.pos).add(new THREE.Vector3(0, 3.2, -9));
}

function backToMenu() {
  state = 'menu';
  $('menu').classList.remove('hidden');
  $('hud').classList.add('hidden');
  $('results').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('countdown').classList.add('hidden');
  $('touch').classList.add('hidden');
  for (const a of ais) a.car.group.visible = false;
  const sp = poseCarAt(player.group, world.startU - 0.004, -0.4);
  P.pos.copy(player.group.position);
  P.heading = Math.atan2(sp.tan.x, sp.tan.z);
  player.group.rotation.y = P.heading;
}

function pauseRace() {
  state = 'paused';
  $('pause').classList.remove('hidden');
  $('pauseCar').textContent = CAR_DEFS[selected].name;
  $('pauseDiff').textContent = ['Rookie', 'Club', 'Pro'][difficulty];
  $('pauseTime').textContent = fmtTime(raceTime);
}
function resumeRace() {
  state = 'race';
  $('pause').classList.add('hidden');
}
$('startBtn').addEventListener('click', startRace);
$('resumeBtn').addEventListener('click', resumeRace);
$('restartBtn').addEventListener('click', () => { $('pause').classList.add('hidden'); resetRace(); });
$('garageBtn').addEventListener('click', backToMenu);
$('againBtn').addEventListener('click', () => { $('results').classList.add('hidden'); resetRace(); });
$('toGarageBtn').addEventListener('click', backToMenu);

function resetToRoad() {
  const near = world.nearest(P.pos.x, P.pos.z);
  const s = near.s;
  P.pos.set(s.p.x, s.p.y + 0.02, s.p.z);
  P.heading = Math.atan2(s.tan.x, s.tan.z);
  P.vel.set(0, 0, 0);
  P.progress = s.dist;
  player.group.position.copy(P.pos);
  player.group.rotation.y = P.heading;
  showToast('Back on the road', 1200);
}

function inputState() {
  const left = keys.KeyA || keys.ArrowLeft || touchSteerL;
  const right = keys.KeyD || keys.ArrowRight || touchSteerR;
  return {
    steer: (left ? 1 : 0) - (right ? 1 : 0),
    throttle: (keys.KeyW || keys.ArrowUp || touchGas) ? 1 : 0,
    brake: (keys.KeyS || keys.ArrowDown || touchBrake) ? 1 : 0,
    hand: !!(keys.Space || touchHand),
  };
}

const tmpF = new THREE.Vector3(), tmpL = new THREE.Vector3(), tmpN = new THREE.Vector3();

function updatePlayer(dt) {
  const cfg = P.car.cfg;
  const stats = cfg.stats;
  const top = stats.top / 3.6;
  let inp = inputState();
  if (P.autopilot) {
    const near = world.nearest(P.pos.x, P.pos.z);
    const s = near.s;
    const want = Math.atan2(s.tan.x, s.tan.z);
    let diff = ((want - P.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    inp = { steer: clamp(diff * 2.4, -1, 1), throttle: P.vel.length() < 5 ? 0.4 : 0, brake: P.vel.length() > 9 ? 1 : 0, hand: false };
  }
  const near = world.nearest(P.pos.x, P.pos.z);
  const latAbs = Math.abs(near.lat);
  const offroad = latAbs > 7.1;
  const water = world.inWater(P.pos.x, P.pos.z);

  P.steer = damp(P.steer, inp.steer, 9, dt);
  tmpF.set(Math.sin(P.heading), 0, Math.cos(P.heading));
  let fwdSpeed = P.vel.dot(tmpF);

  if (inp.throttle > 0) P.vel.addScaledVector(tmpF, stats.accel * inp.throttle * (1 - clamp(fwdSpeed / top, 0, 1) * 0.84) * dt);
  if (inp.brake > 0) {
    if (fwdSpeed > 0.8) P.vel.addScaledVector(tmpF, -15 * inp.brake * dt);
    else P.vel.addScaledVector(tmpF, -5.2 * inp.brake * dt);
  }

  P.vel.multiplyScalar(1 - (0.18 + P.vel.length() * 0.0032) * dt);

  fwdSpeed = P.vel.dot(tmpF);
  const latPart = tmpL.copy(P.vel).addScaledVector(tmpF, -fwdSpeed);
  const gripK = stats.grip * (inp.hand ? 0.2 : 1) * (offroad ? 0.52 : 1) * (water ? 0.35 : 1);
  latPart.multiplyScalar(Math.exp(-gripK * dt));
  P.vel.copy(tmpF.clone().multiplyScalar(fwdSpeed)).add(latPart);

  const spd = P.vel.length();
  const dir = fwdSpeed >= -0.4 ? 1 : -1;
  P.heading += P.steer * dir * clamp(spd / 7, 0, 1) * (1.45 - 0.7 * clamp(spd / top, 0, 1)) * (inp.hand ? 1.75 : 1) * dt;
  if (inp.hand) P.vel.multiplyScalar(1 - 1.1 * dt);

  if (offroad) P.vel.multiplyScalar(1 - 0.85 * dt);
  if (water) P.vel.multiplyScalar(1 - 3.4 * dt);
  const maxS = top * (offroad ? 0.52 : 1) * (water ? 0.18 : 1);
  if (P.vel.length() > maxS) P.vel.setLength(maxS);

  P.pos.addScaledVector(P.vel, dt);
  collideWorld(dt);

  P.progress = world.nearest(P.pos.x, P.pos.z).s.dist;
  const gh = water ? world.waterY - 0.15 : world.heightAt(P.pos.x, P.pos.z);
  player.group.position.set(P.pos.x, damp(player.group.position.y, gh + 0.02, 14, dt), P.pos.z);
  player.group.rotation.y = P.heading;
  const body = player.group.userData.body;
  if (body) {
    body.rotation.z = damp(body.rotation.z, -P.steer * clamp(spd / top, 0, 1) * 0.09, 6, dt);
    body.rotation.x = damp(body.rotation.x, -clamp((inp.throttle - inp.brake) * 0.03, -0.05, 0.05) * clamp(spd / top, 0, 1), 5, dt);
  }
  for (const w of P.car.wheels) {
    w.spin.rotation.x += fwdSpeed / w.radius * dt;
    if (w.front) w.pivot.rotation.y = P.steer * 0.42;
  }

  const gearSpan = top / 5;
  P.gear = fwdSpeed < -0.5 ? 0 : clamp(Math.floor(Math.max(fwdSpeed, 0) / gearSpan) + 1, 1, 5);
  P.rpm = clamp(0.16 + ((Math.max(fwdSpeed, 0) % gearSpan) / gearSpan) * 0.84, 0.1, 1);
  if (P.gear !== P.lastGear && P.gear > 0 && !P.autopilot) { audio.shift(); P.lastGear = P.gear; }

  audio.update(dt, P.rpm, inp.throttle, spd, offroad, Math.abs(fwdSpeed - spd) * 0.12 + (inp.hand ? 0.4 : 0), water, world.sectionAt(clamp(P.progress / world.length, 0, 1)).amb);
  if (!P.finished && P.progress >= world.finishDist) finishRace();
  if (water && spd > 3 && Math.random() < 0.2) { audio.splash(); spawnParticles(P.pos, 'water', 3); }
  if (shake < 0.02 && Math.abs(body?.rotation.z || 0) > 0.07) { }
  return { spd, throttle: inp.throttle, hand: inp.hand, offroad };
}

let hitCooldown = 0;
function collideWorld(dt) {
  hitCooldown -= dt;
  const hits = world.queryColliders(P.pos.x, P.pos.z, 2.6);
  for (const c of hits) {
    if (c.dead) continue;
    const dx = P.pos.x - c.x, dz = P.pos.z - c.z;
    const d = Math.hypot(dx, dz);
    const rr = c.r + 1.15;
    if (d >= rr || d < 0.0001) continue;
    const nx = dx / d, nz = dz / d;
    if (c.kind === 'solid') {
      P.pos.x = c.x + nx * rr;
      P.pos.z = c.z + nz * rr;
      const vn = P.vel.x * nx + P.vel.z * nz;
      if (vn < 0) {
        P.vel.x -= nx * vn * 1.45;
        P.vel.z -= nz * vn * 1.45;
        const imp = clamp(-vn * 0.16, 0.1, 1.4);
        P.vel.multiplyScalar(0.7);
        P.heading += (Math.random() - 0.5) * 0.2 * imp;
        shake = Math.max(shake, imp);
        if (-vn > 1.4 && hitCooldown <= 0) {
          hitCooldown = 0.18;
          audio.thud(imp * 1.3);
          spawnParticles(P.pos, 'dust', 8 + Math.floor(imp * 8));
        }
      }
    } else if (c.kind === 'soft') {
      P.vel.multiplyScalar(1 - clamp(2.4 * dt, 0, 0.4));
      if (P.vel.length() > 5 && Math.random() < 0.3) { audio.rustle(); spawnParticles(P.pos, 'leaf', 4); }
    } else if (c.kind === 'prop' && c.prop && !c.prop.knocked) {
      if (P.vel.length() > 1.5) {
        world.knockProp(c.prop, new THREE.Vector3(nx, 0, nz), P.vel.length() * 0.4);
        audio.woodCrack();
        spawnParticles(P.pos, c.prop.type === 'hay' ? 'straw' : 'wood', 8);
        P.vel.multiplyScalar(0.93);
        shake = Math.max(shake, 0.25);
      }
    }
  }
  const carNear = world.nearest(P.pos.x, P.pos.z);
  for (const a of ais) {
    const dx = P.pos.x - a.pos.x, dz = P.pos.z - a.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 2.6 && d > 0.01) {
      const nx = dx / d, nz = dz / d;
      P.pos.x += nx * (2.6 - d) * 0.55;
      P.pos.z += nz * (2.6 - d) * 0.55;
      a.lat = clamp(a.lat - (nx * a.s.nor.x + nz * a.s.nor.z) * (2.6 - d) * 0.4, -3.4, 3.4);
      a.speed *= 0.94;
      const vn = P.vel.x * nx + P.vel.z * nz;
      if (vn < 0) { P.vel.x -= nx * vn * 1.25; P.vel.z -= nz * vn * 1.25; }
      P.vel.multiplyScalar(0.92);
      if (hitCooldown <= 0) {
        hitCooldown = 0.25;
        shake = Math.max(shake, 0.55);
        audio.thud(1.1);
        spawnParticles(P.pos, 'dust', 10);
      }
    }
  }
}

function updateAI(dt) {
  const playerTop = CAR_DEFS[selected].stats.top / 3.6;
  const diff = difficulty;
  for (let k = 0; k < ais.length; k++) {
    const a = ais[k];
    if (a.finished) {
      a.speed = damp(a.speed, 0, 2, dt);
      a.dist += a.speed * dt;
    } else {
      const u = clamp(a.dist / world.length, 0, 1);
      const look = world.sampleAt(clamp(u + 0.006, 0, 1));
      const look2 = world.sampleAt(clamp(u + 0.014, 0, 1));
      const rad = Math.min(look.radius, look2.radius);
      const latAccel = 8.2 + diff * 2.3;
      let target = Math.min(playerTop * (0.83 + diff * 0.055), Math.sqrt(latAccel * Math.max(rad, 14)));
      target = Math.max(target, 9);
      let lane = a.baseLat;
      for (const o of ais) {
        if (o === a) continue;
        const dp = o.dist - a.dist;
        if (dp > 0 && dp < 20 && Math.abs(o.lat - a.lat) < 2.6) { lane = a.lat + (a.lat >= o.lat ? 2.8 : -2.8); target *= 0.94; }
      }
      const dpP = P.progress - a.dist;
      if (dpP > 0 && dpP < 18 && Math.abs(carNearLat() - a.lat) < 2.6) { lane = a.lat + (a.lat >= carNearLat() ? 2.8 : -2.8); target *= 0.96; }
      if (diff === 0) target *= 0.94 + Math.sin(elapsed * 0.3 + k) * 0.03;
      a.lat = damp(a.lat, clamp(lane, -3.1, 3.1), 1.6, dt);
      a.speed = damp(a.speed, target, 1.15, dt);
      a.dist += a.speed * dt;
      if (a.dist >= world.finishDist) { a.finished = true; a.finishTime = raceTime; }
    }
    a.progress = a.dist;
    const u = clamp(a.dist / world.length, 0, 1);
    const s = world.sampleAt(u);
    a.s = s;
    a.pos.set(s.p.x + s.nor.x * a.lat, s.p.y + 0.02, s.p.z + s.nor.z * a.lat);
    a.car.group.position.copy(a.pos);
    a.car.group.rotation.y = Math.atan2(s.tan.x, s.tan.z);
    for (const w of a.car.wheels) w.spin.rotation.x += a.speed / w.radius * dt;
    a.car.group.visible = true;
  }
}
function carNearLat() {
  const n = world.nearest(P.pos.x, P.pos.z);
  return n.lat;
}

function finishRace() {
  P.finished = true;
  P.finishTime = raceTime;
  P.autopilot = true;
  const pos = 1 + ais.filter(a => a.finished || a.progress > P.progress).length;
  const isBest = best == null || P.finishTime < best;
  if (isBest) { best = P.finishTime; storage.setItem('route2000.best', String(best)); $('menuBest').textContent = 'Best ' + fmtTime(best); }
  state = 'finished';
  finishTimer = 0;
  cinematic = 0;
  $('countdown').classList.add('hidden');
  fillResults(pos, isBest);
}
function fillResults(pos, isBest) {
  $('resKicker').textContent = isBest ? 'Route 2000 · New personal best' : 'Route 2000 · Belvédère finish';
  $('resTitle').textContent = isBest ? 'A record run through Normandie' : 'Village run complete';
  $('resPos').innerHTML = `${pos}<small>${ordinal(pos)} place</small>`;
  $('resTime').textContent = fmtTime(P.finishTime);
  $('resBest').textContent = fmtTime(best);
  $('resCar').textContent = CAR_DEFS[selected].name;
  $('resDiff').textContent = ['Rookie', 'Club', 'Pro'][difficulty];
  $('resNote').textContent = isBest ? 'Clean lines, brave braking. The lake has rarely looked this good.' : 'A clean run. Brake later, steer less, and the record is yours.';
}

function updateHud() {
  $('hudTime').textContent = fmtTime(raceTime);
  $('hudBest').textContent = fmtTime(best);
  const kmh = Math.round((state === 'countdown' ? 0 : P.vel.length()) * 3.6);
  $('speedVal').textContent = kmh;
  $('gearVal').textContent = P.gear === 0 ? 'R' : P.gear;
  const pos = 1 + ais.filter(a => a.progress > P.progress).length;
  $('hudPos').textContent = pos + '/4';
  const sec = world.sectionAt(clamp(P.progress / world.length, 0, 1));
  $('hudSection').textContent = sec.name;
  $('mmSection').textContent = sec.short;
  $('progressFill').style.width = clamp(P.progress / world.finishDist * 100, 0, 100) + '%';
  const lit = Math.round(P.rpm * 14);
  [...rpmBar.children].forEach((el, i) => { el.className = i < lit ? (i > 11 ? 'on red' : 'on') : ''; });
}

const mmCanvas = $('minimap');
const mmCtx = mmCanvas.getContext('2d');
let mmBounds = null;
function calcMmBounds() {
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const s of world.samples) { minX = Math.min(minX, s.p.x); maxX = Math.max(maxX, s.p.x); minZ = Math.min(minZ, s.p.z); maxZ = Math.max(maxZ, s.p.z); }
  mmBounds = { minX, maxX, minZ, maxZ };
}
calcMmBounds();
function mmPoint(x, z) {
  const pad = 14, W = mmCanvas.width, H = mmCanvas.height;
  const sx = (W - pad * 2) / Math.max(1, mmBounds.maxX - mmBounds.minX);
  const sz = (H - pad * 2) / Math.max(1, mmBounds.maxZ - mmBounds.minZ);
  const s = Math.min(sx, sz);
  const ox = pad + ((W - pad * 2) - (mmBounds.maxX - mmBounds.minX) * s) / 2;
  const oy = pad + ((H - pad * 2) - (mmBounds.maxZ - mmBounds.minZ) * s) / 2;
  return [ox + (x - mmBounds.minX) * s, oy + (z - mmBounds.minZ) * s];
}
let mmTick = 0;
function drawMinimap() {
  if (mmTick++ % 2) return;
  mmCtx.clearRect(0, 0, 180, 180);
  mmCtx.lineJoin = 'round';
  mmCtx.beginPath();
  world.samples.forEach((s, i) => {
    const [x, y] = mmPoint(s.p.x, s.p.z);
    if (i === 0) mmCtx.moveTo(x, y); else mmCtx.lineTo(x, y);
  });
  mmCtx.strokeStyle = 'rgba(243,234,214,.28)'; mmCtx.lineWidth = 5; mmCtx.stroke();
  mmCtx.strokeStyle = 'rgba(243,234,214,.55)'; mmCtx.lineWidth = 2; mmCtx.stroke();
  const fs = mmPoint(world.sampleAt(world.finishU).p.x, world.sampleAt(world.finishU).p.z);
  mmCtx.fillStyle = '#d8b25e'; mmCtx.fillRect(fs[0] - 3, fs[1] - 3, 6, 6);
  const st = mmPoint(world.sampleAt(world.startU).p.x, world.sampleAt(world.startU).p.z);
  mmCtx.fillStyle = 'rgba(243,234,214,.8)'; mmCtx.fillRect(st[0] - 2.5, st[1] - 2.5, 5, 5);
  const colors = ['#c95f4a', '#7fb08a', '#8fa8d8'];
  ais.forEach((a, i) => {
    const [x, y] = mmPoint(a.pos.x, a.pos.z);
    mmCtx.fillStyle = colors[i % 3];
    mmCtx.beginPath(); mmCtx.arc(x, y, 3, 0, 7); mmCtx.fill();
  });
  const [px, py] = mmPoint(P.pos.x, P.pos.z);
  mmCtx.fillStyle = '#f3ead6';
  mmCtx.beginPath(); mmCtx.arc(px, py, 4.2, 0, 7); mmCtx.fill();
  mmCtx.strokeStyle = '#b23a2b'; mmCtx.lineWidth = 2;
  mmCtx.beginPath(); mmCtx.arc(px, py, 4.2, 0, 7); mmCtx.stroke();
}

const particles = (() => {
  const MAX = 320;
  const pos = new Float32Array(MAX * 3), col = new Float32Array(MAX * 3), alpha = new Float32Array(MAX), size = new Float32Array(MAX);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 aColor; attribute float aAlpha; attribute float aSize; varying vec3 vC; varying float vA;
      void main(){ vC = aColor; vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aSize * (340.0 / max(1.0,-mv.z)); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; varying float vA;
      void main(){ vec2 d = gl_PointCoord - 0.5; float m = smoothstep(0.5, 0.08, length(d)); if(m<0.02) discard; gl_FragColor = vec4(vC, vA * m); }`
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  const pool = Array.from({ length: MAX }, () => ({ life: 0, max: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), c: new THREE.Color(), size: 1, g: 0 }));
  let head = 0;
  const palettes = {
    dust: [0xbdab88, 0xa8946c], leaf: [0x3f6a32, 0x6d8c3e], wood: [0x7a5a38, 0x5a3f26],
    water: [0x8fb6c4, 0xc4dde4], straw: [0xd0b264, 0xb08e44], spark: [0xffc46a, 0xff8a3a]
  };
  return {
    spawn(p, kind, count, speed = 1) {
      const pal = palettes[kind] || palettes.dust;
      for (let i = 0; i < count; i++) {
        const q = pool[head]; head = (head + 1) % MAX;
        q.life = q.max = 0.5 + Math.random() * 0.8;
        q.p.copy(p).add(new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.3 + Math.random() * 0.6, (Math.random() - 0.5) * 1.4));
        q.v.set((Math.random() - 0.5) * 4 * speed, (1 + Math.random() * 3) * speed, (Math.random() - 0.5) * 4 * speed);
        q.c.set(pal[Math.floor(Math.random() * pal.length)]);
        q.size = kind === 'leaf' ? 3.5 : kind === 'wood' ? 3 : 2.5;
        q.g = kind === 'water' ? 9 : kind === 'dust' ? 0.6 : 2.6;
      }
    },
    update(dt) {
      for (let i = 0; i < MAX; i++) {
        const q = pool[i];
        if (q.life > 0) {
          q.life -= dt;
          q.v.y -= q.g * dt;
          q.v.multiplyScalar(1 - 1.1 * dt);
          q.p.addScaledVector(q.v, dt);
          const f = Math.max(q.life / q.max, 0);
          pos[i * 3] = q.p.x; pos[i * 3 + 1] = q.p.y; pos[i * 3 + 2] = q.p.z;
          col[i * 3] = q.c.r; col[i * 3 + 1] = q.c.g; col[i * 3 + 2] = q.c.b;
          alpha[i] = f; size[i] = q.size * (0.6 + f * 0.8);
        } else alpha[i] = 0;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aColor.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
    }
  };
})();
function spawnParticles(p, kind, n, speed = 1) { particles.spawn(p, kind, n, speed); }

const desiredCam = new THREE.Vector3(), desiredLook = new THREE.Vector3(), shakeOff = new THREE.Vector3();
function updateCamera(dt) {
  const cfg = P.car.cfg;
  const fwd = new THREE.Vector3(Math.sin(P.heading), 0, Math.cos(P.heading));
  const spd = P.vel.length();
  let k = 6;
  if (state === 'menu') {
    const a = elapsed * 0.22;
    const cp = player.group.position;
    desiredCam.set(cp.x + Math.sin(a) * 7.6, cp.y + 2.7, cp.z + Math.cos(a) * 7.6);
    desiredLook.copy(cp).add(new THREE.Vector3(0, 0.7, 0));
    k = 2.4;
  } else if (state === 'finished' || state === 'results') {
    const bel = world.belvedere.position;
    const lake = world.lakeCenter;
    const eye = bel.clone().add(new THREE.Vector3(0, 11, 0));
    const toLake = lake.clone().sub(bel).setY(0).normalize();
    eye.addScaledVector(toLake, -14);
    desiredCam.copy(eye);
    desiredLook.set(lake.x, world.waterY + 4, lake.z);
    k = 1.5;
    cinematic = Math.min(1, cinematic + dt * 0.4);
  } else if (camMode === 2) {
    desiredCam.copy(P.pos).addScaledVector(fwd, cfg.dims.L * 0.22);
    desiredCam.y += cfg.dims.H + 0.28;
    desiredLook.copy(P.pos).addScaledVector(fwd, 24); desiredLook.y += 1.0;
    k = 14;
  } else if (camMode === 1) {
    desiredCam.copy(P.pos).addScaledVector(fwd, -5.4); desiredCam.y += 2.25;
    desiredLook.copy(P.pos).addScaledVector(fwd, 7); desiredLook.y += 0.9;
    k = 9;
  } else {
    desiredCam.copy(P.pos).addScaledVector(fwd, -8.6); desiredCam.y += 3.15;
    desiredLook.copy(P.pos).addScaledVector(fwd, 8); desiredLook.y += 1.0;
    k = 6.5;
  }
  camera.position.lerp(desiredCam, 1 - Math.exp(-k * dt));
  camTarget.lerp(desiredLook, 1 - Math.exp(-(k + 2) * dt));
  camera.lookAt(camTarget);
  const speedFactor = clamp(spd / 60, 0, 1);
  const targetFov = state === 'menu' ? 46 : state === 'finished' || state === 'results' ? 56 : 58 + speedFactor * 12;
  camera.fov = damp(camera.fov, targetFov, 3, dt);
  camera.updateProjectionMatrix();
  if (state === 'race' || state === 'countdown') camera.rotateZ(-P.steer * 0.02 * speedFactor);
  if (shake > 0.001) {
    shakeOff.set((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(shake * 0.22);
    camera.position.add(shakeOff);
    shake *= Math.exp(-5 * dt);
  }
}

function tick() {
  const rawDt = Math.min(clock.getDelta(), 0.25);
  const dt = Math.min(rawDt, 0.05);
  elapsed += rawDt;
  world.update(dt, elapsed);
  world.sky && world.sky.position.copy(camera.position);
  if (world.sun && sun.target) {
    sun.position.copy(P.pos).add(sunOffset);
    sun.target.position.copy(P.pos);
  }
  if (state === 'countdown') {
    countdown -= rawDt;
    const n = Math.ceil(countdown - 0.55);
    if (countdown <= 0.55) {
      if ($('countNum').textContent !== 'GO!') { $('countNum').textContent = 'GO!'; $('countNum').className = 'go show'; }
      if (countdown <= 0) { state = 'race'; $('countdown').classList.add('hidden'); }
    } else if (n > 0) {
      const cur = $('countNum');
      if (cur.textContent !== String(n)) {
        cur.textContent = String(n);
        cur.className = '';
        void cur.offsetWidth;
        cur.className = 'show';
      }
    }
    updateAI(dt * 0);
    updateCamera(dt);
  } else if (state === 'race') {
    raceTime += rawDt;
    const steps = Math.max(1, Math.ceil(rawDt / 0.05));
    const sdt = rawDt / steps;
    for (let i = 0; i < steps; i++) { updatePlayer(sdt); updateAI(sdt); }
    updateCamera(rawDt);
    updateHud();
    drawMinimap();
  } else if (state === 'finished' || state === 'results') {
    finishTimer += rawDt;
    const steps2 = Math.max(1, Math.ceil(rawDt / 0.05));
    const sdt2 = rawDt / steps2;
    for (let i = 0; i < steps2; i++) { updatePlayer(sdt2 * 0.85); updateAI(sdt2); }
    updateCamera(rawDt);
    updateHud();
    drawMinimap();
    if (state === 'finished' && finishTimer > 2.4) {
      state = 'results';
      $('results').classList.remove('hidden');
    }
  } else if (state === 'paused') {
    updateCamera(rawDt);
  } else if (state === 'menu') {
    updateCamera(rawDt);
  }
  particles.update(rawDt);
  renderer.render(scene, camera);
  window.__dbg = { P, world, get state(){ return state; }, get player(){ return player; }, ais, camera };
requestAnimationFrame(tick);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'race') pauseRace();
});

if (isTouch) document.body.classList.add('touch');
window.__dbg = { P, world, get state(){ return state; }, get player(){ return player; }, ais, camera };
requestAnimationFrame(tick);
