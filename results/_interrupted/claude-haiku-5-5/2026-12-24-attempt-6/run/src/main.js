import * as THREE from 'three';
import { Route, buildWorld } from './world.js';
import { CAR_DEFS, buildCar, updateCarWheels } from './cars.js';
import { Audio } from './audio.js';

// ---------- Startup safety ----------
const $ = (id) => document.getElementById(id);
const toastEl = $('toast');
let toastT = 0;
function toast(msg, ms = 2600) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => toastEl.classList.remove('show'), ms);
}
window.addEventListener('error', (e) => toast('Error: ' + (e.message || 'unknown')));
window.addEventListener('unhandledrejection', (e) => toast('Error: ' + (e.reason && e.reason.message || 'promise')));

function safeGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
function safeSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* blocked */ } }

// ---------- URL params & quality ----------
const params = new URLSearchParams(location.search);
let lowFx = params.has('lowfx');
const hq = params.has('hq');
const prParam = parseFloat(params.get('pr') || '0');

function detectSoftwareGL(gl) {
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const r = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return /swiftshader|llvmpipe|software/i.test(r || '');
  } catch (e) { return false; }
}

// ---------- Renderer ----------
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ antialias: !lowFx, powerPreference: 'high-performance' });
} catch (e) {
  renderer = null;
}
if (!renderer) {
  $('webgl-fail').style.display = 'flex';
  throw new Error('WebGL unavailable');
}
const gl = renderer.getContext();
if (detectSoftwareGL(gl) && !params.has('hq')) lowFx = true;
const pr = prParam > 0 ? prParam : (lowFx ? 0.6 : Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setPixelRatio(pr);
renderer.shadowMap.enabled = !lowFx;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
$('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#8fc8f0');
scene.fog = new THREE.Fog('#b9dcf0', 120, lowFx ? 520 : 780);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1800);

// Lighting
const hemi = new THREE.HemisphereLight('#cfeaff', '#4c6a34', 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff3d6', 2.1);
sun.position.set(120, 180, 60);
sun.castShadow = !lowFx;
sun.shadow.mapSize.set(lowFx ? 512 : 1024, lowFx ? 512 : 1024);
sun.shadow.camera.left = -90; sun.shadow.camera.right = 90;
sun.shadow.camera.top = 90; sun.shadow.camera.bottom = -90;
sun.shadow.camera.far = 400;
scene.add(sun);
scene.add(sun.target);

// Sky gradient dome
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { top: { value: new THREE.Color('#2f7fd0') }, bottom: { value: new THREE.Color('#bfe2fa') } },
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(vP.y*1.4+0.1,0.0,1.0); gl_FragColor = vec4(mix(bottom, top, pow(h,0.7)),1.0); }',
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 24, 16), skyMat);
scene.add(sky);

// Sun glow sprite
// Clouds (drifting puffs)
const clouds = [];
{
  const cm = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false });
  for (let i = 0; i < 14; i++) {
    const g = new THREE.Group();
    for (let k = 0; k < 4; k++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(10 + Math.random() * 8, 10, 8), cm);
      s.position.set(k * 9 - 13, Math.random() * 3, Math.random() * 5);
      s.scale.y = 0.45;
      g.add(s);
    }
    g.position.set((Math.random() - 0.5) * 900, 150 + Math.random() * 40, (Math.random() - 0.5) * 900);
    clouds.push(g);
    scene.add(g);
  }
}

// Birds flock
const flock = [];
{
  const bm = new THREE.MeshBasicMaterial({ color: '#2a2a2a' });
  for (let i = 0; i < 18; i++) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.8), bm);
    g.add(b);
    const wL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.3), bm); wL.position.x = -0.55; g.add(wL);
    const wR = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.3), bm); wR.position.x = 0.55; g.add(wR);
    g.position.set(300 + Math.random() * 200, 60 + Math.random() * 40, 500 + Math.random() * 300);
    flock.push({ g, wL, wR, ph: Math.random() * 6, r: 60 + Math.random() * 60, cx: g.position.x, cz: g.position.z, speed: 0.1 + Math.random() * 0.2 });
    scene.add(g);
  }
}

// ---------- World & route ----------
const route = new Route();
const world = buildWorld(scene, route);
const colliders = world.colliders;
const finishIdx = route.pts.length - 1;
const START = route.pts[0];
const startNormal = route.tangents[0];

// Speed-sorted AI roster (3 AI)
const AI_DEFS = [
  { car: 'monte', name: 'Lucien Verdier', lane: -1.4, base: 0.94 },
  { car: 'vento', name: 'Mara Lind', lane: 1.2, base: 0.90 },
  { car: 'brumm', name: 'Oskar Feld', lane: 0.0, base: 0.92 },
];
const DIFF = {
  rookie: { label: 'Rookie', aiMul: 0.86, sumMul: 1.0, grip: 1.08, name: 'Rookie' },
  club: { label: 'Club', aiMul: 0.98, sumMul: 1.0, grip: 1.0, name: 'Club' },
  pro: { label: 'Pro', aiMul: 1.07, sumMul: 1.0, grip: 0.95, name: 'Pro' },
};

// ---------- State ----------
const state = {
  mode: 'menu', // menu | countdown | race | finish | paused
  carId: 'aurelia',
  diff: 'club',
  muted: false,
  camMode: 'chase', // chase | close | hood
  best: { time: null },
  raceTime: 0,
  countdown: 0,
  finishTimer: 0,
  finishRank: 0,
  keys: {},
  touch: { steer: 0, throttle: 0, brake: 0, hand: 0 },
  placed: 0,
  nextCheck: 0,
  shake: 0,
};
const audio = new Audio();

// Storage (safe)
function loadStore() {
  try {
    const raw = safeGet('route2000');
    if (raw) {
      const s = JSON.parse(raw);
      if (s && s.best) state.best = s.best;
      if (s && s.diff && DIFF[s.diff]) state.diff = s.diff;
      if (s && s.carId) state.carId = s.carId;
    }
  } catch (e) { /* ignore */ }
}
function saveStore() {
  safeSet('route2000', JSON.stringify({ best: state.best, diff: state.diff, carId: state.carId }));
}
loadStore();

// ---------- Car instances ----------
// Car physics state
function makeCarState(def, opts) {
  return {
    def,
    x: 0, z: 0, y: 0, heading: 0, vx: 0, vz: 0, vy: 0,
    speed: 0, yawRate: 0, throttle: 0, brake: 0, steer: 0, steerVis: 0,
    rpm: 0.2, gear: 1, dist: 0, idx: 0, offroad: false, waterTimer: 0,
    spinAcc: 0, grip: 1, lap: 0, finished: false, finishT: 0,
    collideCD: 0, lastHit: 0, ...opts,
  };
}

const playerModel = { model: null, cs: null };
const aiList = [];

function clearCarModel(m) {
  if (m.model) { scene.remove(m.model.root); m.model = null; }
}

function spawnCar(carState, defOrId) {
  const def = typeof defOrId === 'string' ? CAR_DEFS.find((c) => c.id === defOrId) : defOrId;
  const model = buildCar(def);
  return { model, cs: carState, def };
}

// ---------- Input ----------
const keys = state.keys;
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  keys[e.code] = true;
  keys[e.key] = true;
  if (e.repeat) return;
  audio.init(); audio.resume();
  if (e.code === 'KeyC' && state.mode !== 'menu') { cycleCam(); }
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyR' && (state.mode === 'race' || state.mode === 'countdown')) resetToRoad();
  if (e.code === 'Escape') togglePause();
});
addEventListener('keyup', (e) => { keys[e.code] = false; keys[e.key] = false; });
function axis(pos, neg) {
  let v = 0;
  if (keys['KeyW'] || keys['ArrowUp'] || keys['KeyS'] && false) v += 0;
  return v;
}
function keyOn(...codes) { return codes.some((c) => keys[c]); }

// Touch controls
const touchPad = $('touch');
const TOUCH_MAP = { 'btn-left': 'left', 'btn-right': 'right', 'btn-gas': 'gas', 'btn-brake': 'brake', 'btn-hand': 'hand' };
const touchState = { left: false, right: false, gas: false, brake: false, hand: false };
for (const [id, key] of Object.entries(TOUCH_MAP)) {
  const el = $(id);
  if (!el) continue;
  const on = (e) => { e.preventDefault(); touchState[key] = true; el.classList.add('on'); audio.init(); audio.resume(); };
  const off = (e) => { e.preventDefault(); touchState[key] = false; el.classList.remove('on'); };
  el.addEventListener('touchstart', on, { passive: false });
  el.addEventListener('touchend', off, { passive: false });
  el.addEventListener('touchcancel', off, { passive: false });
  el.addEventListener('mousedown', on);
  el.addEventListener('mouseup', off);
  el.addEventListener('mouseleave', off);
}
$('btn-camera').addEventListener('click', () => { cycleCam(); audio.init(); });
$('btn-sound').addEventListener('click', () => toggleMute());
$('btn-reset').addEventListener('click', () => resetToRoad());
$('btn-pause').addEventListener('click', () => togglePause());

// ---------- Menu & UI ----------
function buildGarage() {
  const grid = $('cars');
  grid.innerHTML = '';
  for (const d of CAR_DEFS) {
    const c = document.createElement('button');
    c.className = 'card' + (d.id === state.carId ? ' sel' : '');
    c.innerHTML = `<div class="swatch" style="background:${d.body}"><span style="background:${d.accent}"></span></div>
      <div class="cname">${d.name}</div><div class="cyear">${d.year} · ${d.kind}</div>
      <div class="bars"><i style="width:${d.top * 10}%"></i><b>Top</b>
      <i style="width:${d.accel * 10}%"></i><b>Accel</b>
      <i style="width:${d.grip * 10}%"></i><b>Grip</b></div>
      <div class="cdesc">${d.desc}</div>`;
    c.addEventListener('click', () => { state.carId = d.id; saveStore(); buildGarage(); previewCar(); audio.init(); });
    grid.appendChild(c);
  }
  const dl = $('diffs');
  dl.innerHTML = '';
  for (const k of Object.keys(DIFF)) {
    const b = document.createElement('button');
    b.className = 'pill' + (state.diff === k ? ' sel' : '');
    b.textContent = DIFF[k].label;
    b.addEventListener('click', () => { state.diff = k; saveStore(); buildGarage(); });
    dl.appendChild(b);
  }
  const bt = state.best.time;
  $('best').textContent = bt ? 'Best: ' + fmtTime(bt) : 'Best: --:--.---';
}

let preview = null;
function previewCar() {
  if (preview) { scene.remove(preview.root); }
  const def = CAR_DEFS.find((c) => c.id === state.carId);
  const m = buildCar(def);
  m.root.position.set(START.x, route.heightAt(START.x, START.z), START.z);
  scene.add(m.root);
  preview = m.root;
}

function fmtTime(t) {
  if (t == null) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function showScreen(id) {
  for (const s of ['menu', 'hud', 'pause', 'results', 'countdown']) {
    $(s).classList.toggle('hidden', s !== id);
  }
}

// ---------- Race setup ----------
let player = null;
function startRace() {
  audio.init(); audio.resume();
  for (const a of aiList) if (a.model) scene.remove(a.model.root);
  aiList.length = 0;
  if (playerModel.model) scene.remove(playerModel.model.root);
  if (preview) { scene.remove(preview); preview = null; }
  const def = CAR_DEFS.find((c) => c.id === state.carId);
  const pcs = makeCarState(def, { idx: 0, x: START.x, z: START.z, y: route.heightAt(START.x, START.z), heading: Math.atan2(startNormal.x, startNormal.z), grip: DIFF[state.diff].grip });
  const pm = buildCar(def);
  scene.add(pm.root);
  playerModel.model = pm;
  playerModel.cs = pcs;
  player = pcs;
  // AI cars positioned on grid, staggered behind the player
  AI_DEFS.forEach((ad, k) => {
    const d = CAR_DEFS.find((c) => c.id === ad.car);
    const idx = Math.max(0, 0 - (k + 1) * 14);
    const cs = makeCarState(d, { idx: 0, x: START.x, z: START.z, y: 0, heading: 0, grip: 1, ai: true, lane: ad.lane, base: ad.base, name: ad.name });
    const m = buildCar(d);
    scene.add(m.root);
    aiList.push({ model: m, cs, def: d });
    placeAtIdx(cs, -(k + 1) * 14, ad.lane);
  });
  placeAtIdx(player, 0, 0);
  state.raceTime = 0;
  state.finishTimer = 0;
  state.mode = 'countdown';
  state.countdown = 3.4;
  showScreen('countdown');
  $('hud').classList.remove('hidden');
  $('results').classList.add('hidden');
  $('touch').classList.toggle('hidden', !isTouch());
  $('cdText').textContent = '3';
  $('cdSub').textContent = DIFF[state.diff].label + ' · ' + def.name;
  scene.fog.far = lowFx ? 520 : 780;
  resetCamera();
}

function isTouch() { return matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window; }

function placeAtIdx(cs, _offsetIdx, lane) {
  const idx = Math.max(0, _offsetIdx > 0 ? Math.min(SAMPLE_COUNT, _offsetIdx) : 0);
  const i = Math.max(0, Math.min(route.pts.length - 1, idx));
  const p = route.pts[i];
  const n = route.normals[i];
  const t = route.tangents[i];
  const back = _offsetIdx < 0 ? _offsetIdx : 0;
  const offset = lane || 0;
  let x = p.x + n.x * offset - t.x * (-back) * 1.0;
  let z = p.z + n.z * offset - t.z * (-back) * 1.0;
  cs.x = x; cs.z = z;
  cs.y = route.heightAt(x, z);
  cs.idx = i;
  cs.heading = Math.atan2(t.x, t.z);
  cs.vx = 0; cs.vz = 0; cs.speed = 0;
}
const SAMPLE_COUNT = route.pts.length - 1;

// ---------- Camera ----------
let camPos = new THREE.Vector3();
let camLook = new THREE.Vector3();
const CAMS = ['chase', 'close', 'hood'];
function cycleCam() {
  state.camMode = CAMS[(CAMS.indexOf(state.camMode) + 1) % CAMS.length];
  toast('Camera: ' + state.camMode);
}
function resetCamera() {
  if (!player) return;
  camPos.set(player.x, player.y + 4, player.z);
  camLook.set(player.x, player.y + 1, player.z);
}

function updateCamera(dt) {
  if (!player) return;
  const cs = player;
  const h = cs.heading;
  const fwd = new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
  let desired, look;
  const lean = THREE.MathUtils.clamp(cs.yawRate * 0.08, -0.15, 0.15);
  if (state.camMode === 'chase') {
    const back = 7.5 + Math.min(3, cs.speed * 0.03);
    desired = new THREE.Vector3(cs.x - fwd.x * back, cs.y + 3.2 + Math.min(2, cs.speed * 0.02), cs.z - fwd.z * back);
    look = new THREE.Vector3(cs.x + fwd.x * 4, cs.y + 1.2, cs.z + fwd.z * 4);
  } else if (state.camMode === 'close') {
    desired = new THREE.Vector3(cs.x - fwd.x * 4.2, cs.y + 1.9, cs.z - fwd.z * 4.2);
    look = new THREE.Vector3(cs.x + fwd.x * 6, cs.y + 0.8, cs.z + fwd.z * 6);
  } else {
    // hood camera: sits on bonnet, looks forward
    desired = new THREE.Vector3(cs.x + fwd.x * 0.45, cs.y + 1.5, cs.z + fwd.z * 0.45);
    look = new THREE.Vector3(cs.x + fwd.x * 20, cs.y + 1.2, cs.z + fwd.z * 20);
  }
  const k = 1 - Math.exp(-dt * (state.camMode === 'hood' ? 30 : 6));
  camPos.lerp(desired, k);
  camLook.lerp(look, k);
  // Impact shake
  if (state.shake > 0) {
    state.shake = Math.max(0, state.shake - dt * 2.2);
    camPos.x += (Math.random() - 0.5) * state.shake * 0.6;
    camPos.y += (Math.random() - 0.5) * state.shake * 0.5;
  }
  // Keep camera above ground
  const groundY = route.heightAt(camPos.x, camPos.z) + 0.8;
  if (camPos.y < groundY) camPos.y = groundY;
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  camera.rotateZ(lean);
  const targetFov = 62 + Math.min(14, cs.speed * 0.11) + (state.camMode === 'hood' ? 6 : 0);
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
  camera.updateProjectionMatrix();
  // Keep sun shadow camera centred on player
  sun.position.set(cs.x + 120, cs.y + 180, cs.z + 60);
  sun.target.position.set(cs.x, cs.y, cs.z);
  sun.target.updateMatrixWorld();
}

// ---------- Physics ----------
// Speeds in m/s. Units: 1 unit = 1 m.
const PHYS = {
  drag: 0.12,
  rolling: 1.0,
  offroadDrag: 0.9,
  offroadGrip: 0.55,
  brakeForce: 22,
  engineForce: 1,
  handbrakeGrip: 0.35,
};

function carSpeedMax(def) { return 20 + def.top * 11; } // m/s

function stepCar(cs, dt, input, isAI = false) {
  const def = cs.def;
  const vmax = carSpeedMax(def);
  const accel = 4 + def.accel * 2.1; // m/s^2 at 0
  // Determine surface
  const rn = route.nearest(cs.x, cs.z, cs.idx);
  cs.idx = rn.idx;
  const onRoad = rn.dist <= route.half;
  const onShoulder = !onRoad && rn.dist <= route.half + 2.2;
  const nearWater = cs.y < -2.6;
  const offroad = !onRoad;
  cs.offroad = offroad;

  // Engine force
  let throttle = input.throttle;
  let brake = input.brake;
  let steer = input.steer;
  const forwardSpeed = cs.speed;

  // Acceleration with speed curve
  const speedRatio = Math.min(1, Math.abs(forwardSpeed) / vmax);
  let engine = throttle * accel * (1 - speedRatio * speedRatio) * PHYS.engineForce;
  if (offroad) engine *= 0.6;
  if (cs.waterTimer > 0) engine *= 0.2;
  let a = engine;

  // Braking / reverse
  if (brake > 0) {
    if (forwardSpeed > 0.5) a -= brake * PHYS.brakeForce;
    else a -= brake * 7; // reverse engage
  }
  // Drag and rolling resistance
  a -= Math.sign(forwardSpeed) * (PHYS.drag * forwardSpeed * forwardSpeed * 0.01 + PHYS.rolling * 0.2);
  if (offroad) a -= Math.sign(forwardSpeed) * PHYS.offroadDrag * 2.2;
  if (cs.waterTimer > 0) a -= Math.sign(forwardSpeed) * 9;

  cs.speed += a * dt;
  if (Math.abs(cs.speed) < 0.02 && throttle < 0.01 && brake < 0.01) cs.speed = 0;
  cs.speed = THREE.MathUtils.clamp(cs.speed, -6, vmax);

  // Steering: speed-sensitive, faster steer at low speed
  const speedAbs = Math.abs(cs.speed);
  const steerLimit = 0.62 - Math.min(0.45, speedAbs * 0.006);
  const targetSteer = THREE.MathUtils.clamp(steer, -1, 1) * steerLimit;
  cs.steerVis += (targetSteer - cs.steerVis) * Math.min(1, dt * 10);
  // Yaw based on steer and speed
  let grip = (def.grip / 10) * 0.9 + 0.15;
  if (offroad) grip *= PHYS.offroadGrip;
  if (input.hand) grip *= PHYS.handbrakeGrip;
  const yawAuth = (speedAbs / 12) * cs.steerVis * (cs.speed >= 0 ? 1 : -1) * (0.7 + grip * 0.45);
  cs.yawRate += (yawAuth * 3.2 - cs.yawRate * 3.5 * (1.0 - grip * 0.3)) * dt;
  if (input.hand) cs.yawRate += cs.steerVis * 0.6 * dt * Math.sign(cs.speed || 1) * speedAbs * 0.03;
  cs.heading += cs.yawRate * dt;

  // Lateral slip: cars keep velocity direction partially
  const fx = Math.sin(cs.heading), fz = Math.cos(cs.heading);
  cs.vx = fx * cs.speed;
  cs.vz = fz * cs.speed;
  cs.x += cs.vx * dt;
  cs.z += cs.vz * dt;
  cs.dist += Math.abs(cs.speed) * dt;

  // Slide / skid level
  const latSpeed = Math.abs(cs.yawRate) * speedAbs;
  cs.skid = input.hand || latSpeed > 9 ? Math.min(1, latSpeed / 14) : 0;

  // Terrain following: road height targets
  const targetY = route.heightAt(cs.x, cs.z) + (onRoad ? 0.1 : 0.0);
  cs.y += (targetY - cs.y) * Math.min(1, dt * 14);
  cs.y = Math.max(cs.y, targetY - 0.02);
  cs.y = THREE.MathUtils.lerp(cs.y, targetY, 0.5);
  cs.offroadTimer = offroad ? (cs.offroadTimer || 0) + dt : 0;

  // Water check (lake)
  const lakeD = Math.hypot(cs.x - 60, (cs.z - 1000) * 1.1);
  if (lakeD < 96 && cs.y < -2.0) {
    cs.waterTimer = Math.max(cs.waterTimer, 0.5);
  }
  if (cs.waterTimer > 0) cs.waterTimer -= dt;

  // RPM & gear (visual)
  const gearSpeed = [0, 12, 22, 34, 46, 60];
  let g = 1;
  for (let i = 1; i < gearSpeed.length; i++) if (speedAbs > gearSpeed[i]) g = i + 1;
  g = Math.min(6, g);
  if (g !== cs.gear && !isAI && Math.abs(cs.speed) > 0.5) {
    if (g > cs.gear) audio.shift();
    cs.gear = g;
  } else cs.gear = g;
  const gearMaxSpd = gearSpeed[Math.min(gearSpeed.length - 1, g - 1)];
  const gearMinSpd = gearSpeed[Math.max(0, g - 2)];
  const rpmNorm = THREE.MathUtils.clamp((speedAbs - gearMinSpd) / Math.max(1, (gearMaxSpd - gearMinSpd)), 0, 1);
  cs.rpm = 0.18 + rpmNorm * 0.75 + throttle * 0.08;
  cs.throttle = throttle;
  cs.brake = brake;
  cs.grip = grip;
  cs.rpmNorm = rpmNorm;
  cs.onRoad = onRoad;
  cs.nearWater = nearWater;
  cs.progressIdx = rn.idx;
  cs.lateral = rn.lateral;
  cs.dRoad = rn.dist;
}

// Scenery collision: push out from colliders and resolve effects.
function resolveWorld(cs, dt) {
  const r = 1.55; // car half-width/length approx
  let hitSoft = 0, hitHard = 0;
  for (const c of colliders) {
    const dx = cs.x - c.x, dz = cs.z - c.z;
    const d2 = dx * dx + dz * dz;
    const minD = (c.r || 1) + r * 0.5;
    if (d2 < minD * minD && d2 > 0.0001) {
      const d = Math.sqrt(d2);
      const pen = minD - d;
      const nx = dx / d, nz = dz / d;
      if (c.soft) {
        // foliage: slow the car and rustle
        cs.speed *= 0.96;
        cs.x += nx * pen * 0.6;
        cs.z += nz * pen * 0.6;
        if (Math.random() < 0.15) audio.rustle();
        hitSoft = Math.max(hitSoft, Math.abs(cs.speed));
        spawnLeaves(cs.x, cs.y + 0.8, cs.z, 2);
        if (c.breakable && Math.abs(cs.speed) > 6) {
          c.breakable = false; c.soft = true;
          breakProp(c);
          audio.thud(0.4);
        }
      } else {
        // solid: bounce and deflect
        cs.x += nx * pen;
        cs.z += nz * pen;
        const vn = cs.vx * nx + cs.vz * nz;
        if (vn < 0) {
          const bounce = 1.15;
          const dvx = (-(1 + bounce) * vn) * nx;
          const dvz = (-(1 + bounce) * vn) * nz;
          // convert velocity change into speed reduction along heading
          const nxH = Math.sin(cs.heading), nzH = Math.cos(cs.heading);
          const dot = (dvx * nxH + dvz * nzH);
          cs.speed = THREE.MathUtils.clamp(cs.speed - Math.abs(dot) * 0.35, -6, 80) * 0.6;
          cs.yawRate += (nx * nzH - nz * nxH) * Math.abs(vn) * 0.04;
        }
        if (Math.abs(cs.speed) > 4 || hitHard < 1) {
          hitHard = Math.max(hitHard, Math.abs(vn || cs.speed));
        }
        if (dt > 0 && Math.random() < 0.5) spawnDust(cs.x, cs.y + 0.4, cs.z, 3);
      }
    }
  }
  if (hitHard > 3) {
    audio.thud(Math.min(1, hitHard / 14));
    state.shake = Math.min(1.5, hitHard * 0.08);
    spawnDust(cs.x, cs.y + 0.5, cs.z, 6);
  }
}

// Dust/leaf particles
const particles = [];
const pGeo = new THREE.SphereGeometry(0.12, 6, 4);
const pMatDust = new THREE.MeshBasicMaterial({ color: '#c9b893', transparent: true, opacity: 0.6, depthWrite: false });
const pMatLeaf = new THREE.MeshBasicMaterial({ color: '#4e8a3a', transparent: true, opacity: 0.9, depthWrite: false });
function spawnDust(x, y, z, n) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(pGeo, pMatDust);
    m.position.set(x + (Math.random() - 0.5), y, z + (Math.random() - 0.5));
    m.userData = { v: new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2.5, (Math.random() - 0.5) * 3), life: 0.9 };
    scene.add(m);
    particles.push(m);
  }
}
function spawnLeaves(x, y, z, n) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(pGeo, pMatLeaf);
    m.position.set(x + (Math.random() - 0.5) * 1.5, y + Math.random(), z + (Math.random() - 0.5) * 1.5);
    m.userData = { v: new THREE.Vector3((Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2), life: 1.2 };
    scene.add(m);
    particles.push(m);
  }
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.userData.life -= dt;
    p.position.addScaledVector(p.userData.v, dt);
    p.userData.v.y -= 6 * dt;
    if (p.userData.life <= 0) { scene.remove(p); particles.splice(i, 1); }
  }
}

function breakProp(c) {
  // Visual knock-over: props are removed from colliders and hidden (simplified)
  c.r = 0.1;
}

// Car to car collision
function carContact(a, b) {
  const dx = a.x - b.x, dz = a.z - b.z;
  const d2 = dx * dx + dz * dz;
  const minD = 2.4;
  if (d2 < minD * minD && d2 > 0.0001) {
    const d = Math.sqrt(d2);
    const nx = dx / d, nz = dz / d;
    const pen = (minD - d) * 0.5;
    a.x += nx * pen; a.z += nz * pen;
    b.x -= nx * pen; b.z -= nz * pen;
    const relV = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
    if (relV < 0) {
      a.speed *= 0.72; b.speed *= 0.72;
      a.yawRate += 1.2 * (nz > 0 ? 1 : -1) * 0.5;
      b.yawRate -= 1.2 * (nz > 0 ? 1 : -1) * 0.5;
      const impact = Math.abs(relV);
      audio.thud(Math.min(1, impact / 12));
      state.shake = Math.min(1.5, state.shake + impact * 0.05);
      spawnDust((a.x + b.x) / 2, a.y + 0.6, (a.z + b.z) / 2, 8);
    }
  }
}

// AI driver: follows route with lane offset, avoids nearby cars
function aiDrive(ai, dt) {
  const cs = ai.cs;
  const look = 14 + cs.speed * 0.5;
  const target = Math.min(SAMPLE_COUNT, cs.idx + Math.floor(look / (route.length / SAMPLE_COUNT)));
  const p = route.pts[target];
  const n = route.normals[target];
  const lane = cs.lane;
  const tx = p.x + n.x * lane, tz = p.z + n.z * lane;
  // avoidance: sidestep when a car is close ahead
  let avoid = 0;
  const others = [player].concat(aiList.filter((o) => o !== ai).map((o) => o.cs));
  for (const o of others) {
    const dx = o.x - cs.x, dz = o.z - cs.z;
    const dist = Math.hypot(dx, dz);
    const ahead = dx * Math.sin(cs.heading) + dz * Math.cos(cs.heading);
    if (ahead > 0 && ahead < 10 && dist < 6) {
      const side = dx * Math.cos(cs.heading) - dz * Math.sin(cs.heading);
      avoid += side > 0 ? -2.0 : 2.0;
    }
  }
  const tgtX = tx + n.x * avoid, tgtZ = tz + n.z * avoid;
  const dX = tgtX - cs.x, dZ = tgtZ - cs.z;
  const desiredHeading = Math.atan2(dX, dZ);
  let err = desiredHeading - cs.heading;
  while (err > Math.PI) err -= Math.PI * 2;
  while (err < -Math.PI) err += Math.PI * 2;
  const steer = THREE.MathUtils.clamp(err * 2.2, -1, 1);
  const vmax = carSpeedMax(cs.def) * cs.base * DIFF[state.diff].aiMul;
  let throttle = 1, brake = 0;
  if (Math.abs(err) > 0.7) { throttle = 0.4; brake = 0.3; }
  if (cs.speed > vmax) { throttle = 0; brake = 0.2; }
  // AI boost near start to stay in race
  stepCarAI(cs, dt, { throttle, brake, steer });
}

function stepCarAI(cs, dt, input) {
  // reuse physics with a cap
  const vmax = carSpeedMax(cs.def) * cs.base * DIFF[state.diff].aiMul;
  const save = cs.def;
  stepCar(cs, dt, { throttle: input.throttle, brake: input.brake, steer: input.steer, hand: false }, true);
  if (cs.speed > vmax) cs.speed = vmax;
}

// Race progress and finishing
let rankCache = [];
function computeRanks() {
  const all = [player].concat(aiList.map((a) => a.cs));
  all.sort((a, b) => (b.progress || 0) - (a.progress || 0));
  return all;
}

// Count progress (0..1)
function progressOf(cs) { return cs.idx / SAMPLE_COUNT; }

// ---------- Controls mapping ----------
function playerInput() {
  let throttle = 0, brake = 0, steer = 0, hand = false;
  if (keyOn('KeyW', 'ArrowUp') || touchState.gas) throttle = 1;
  if (keyOn('KeyS', 'ArrowDown') || touchState.brake) brake = 1;
  if (keyOn('KeyA', 'ArrowLeft') || touchState.left) steer -= 1;
  if (keyOn('KeyD', 'ArrowRight') || touchState.right) steer += 1;
  if (keyOn('Space') || touchState.hand) hand = true;
  // Reverse when stopped and holding brake
  if (brake > 0 && player.speed < 0.5) { /* reverse allowed */ }
  return { throttle, brake, steer, hand };
}

function resetToRoad() {
  if (!player) return;
  const i = Math.max(0, player.idx);
  const p = route.pts[i], t = route.tangents[i];
  player.x = p.x; player.z = p.z; player.y = route.heightAt(p.x, p.z);
  player.heading = Math.atan2(t.x, t.z);
  player.speed = 0; player.yawRate = 0; player.waterTimer = 0;
  toast('Reset to road');
}

// ---------- HUD ----------
const hud = {
  speed: $('hSpeed'), gear: $('hGear'), rpm: $('hRpm'), time: $('hTime'), best: $('hBest'),
  pos: $('hPos'), bar: $('hBarFill'), sect: $('hSect'), map: $('minimap'),
};
const mm = hud.map.getContext('2d');

function drawMinimap() {
  const W = hud.map.width, H = hud.map.height;
  mm.clearRect(0, 0, W, H);
  mm.fillStyle = 'rgba(12,20,16,0.55)'; mm.fillRect(0, 0, W, H);
  // bounds
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of route.pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
  const pad = 10;
  const sc = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxZ - minZ));
  const tx = (x) => pad + (x - minX) * sc;
  const ty = (z) => pad + (z - minZ) * sc;
  mm.strokeStyle = '#e8d9a6'; mm.lineWidth = 2.5;
  mm.beginPath();
  route.pts.forEach((p, i) => { if (i % 4 === 0) (i ? mm.lineTo(tx(p.x), ty(p.z)) : mm.moveTo(tx(p.x), ty(p.z))); });
  mm.stroke();
  // Dots
  const cars = [[player, '#ff4a3a']].concat(aiList.map((a, i) => [a.cs, ['#3aa0ff', '#8ee04b', '#ffd34a'][i % 3]]));
  for (const [cs, col] of cars) {
    mm.fillStyle = col;
    mm.beginPath(); mm.arc(tx(cs.x), ty(cs.z), cs === player ? 4 : 3, 0, Math.PI * 2); mm.fill();
  }
}

function updateHUD() {
  const kmh = Math.abs(player.speed) * 3.6;
  hud.speed.textContent = Math.round(kmh);
  hud.gear.textContent = player.speed < -0.2 ? 'R' : (player.speed < 0.5 ? 'N' : String(player.gear));
  hud.rpm.style.width = Math.round(player.rpm * 100) + '%';
  hud.time.textContent = fmtTime(state.raceTime);
  hud.best.textContent = state.best.time ? fmtTime(state.best.time) : '--:--.---';
  const rank = computeRanks().indexOf(player) + 1;
  const suf = rank === 1 ? 'st' : rank === 2 ? 'nd' : rank === 3 ? 'rd' : 'th';
  hud.pos.textContent = rank + suf + ' / ' + (aiList.length + 1);
  const prog = Math.min(1, player.idx / SAMPLE_COUNT);
  hud.bar.style.width = (prog * 100).toFixed(1) + '%';
  hud.sect.textContent = route.sectionAt(prog);
  drawMinimap();
}

// ---------- Finish ----------
function finishRace() {
  if (state.mode !== 'race') return;
  state.mode = 'finish';
  state.finishTimer = 0;
  const rank = computeRanks().indexOf(player) + 1;
  const d = DIFF[state.diff].label;
  let newBest = false;
  if (!state.best.time || state.raceTime < state.best.time) { state.best.time = state.raceTime; newBest = true; saveStore(); }
  $('resPos').textContent = rank + (rank === 1 ? 'st' : rank === 2 ? 'nd' : rank === 3 ? 'rd' : 'th') + ' place';
  $('resTime').textContent = fmtTime(state.raceTime);
  $('resBest').textContent = newBest ? 'New best!' : 'Best ' + fmtTime(state.best.time);
  $('resCar').textContent = CAR_DEFS.find((c) => c.id === state.carId).name + ' · ' + d;
  $('results').classList.remove('hidden');
}

// ---------- Mode loop ----------
function togglePause() {
  if (state.mode === 'race' || state.mode === 'countdown') {
    state.pausedFrom = state.mode;
    state.mode = 'paused';
    $('pause').classList.remove('hidden');
  } else if (state.mode === 'paused') {
    state.mode = state.pausedFrom || 'race';
    $('pause').classList.add('hidden');
  }
}
function toggleMute() {
  state.muted = !state.muted;
  audio.init();
  audio.setMuted(state.muted);
  $('btn-sound').textContent = state.muted ? '🔇' : '🔊';
  toast(state.muted ? 'Muted' : 'Sound on');
}

let last = performance.now();
let frameAvg = 16;
let fpsTimer = 0, fpsFrames = 0;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.mode === 'paused' || state.mode === 'menu') {
    renderer.render(scene, camera);
    return;
  }
  const step = dt;
  if (state.mode === 'countdown') {
    state.countdown -= step;
    const n = Math.ceil(state.countdown - 0.4);
    $('cdText').textContent = n > 0 ? String(n) : 'GO';
    if (state.countdown <= 0) {
      state.mode = 'race';
      $('countdown').classList.add('hidden');
      $('cdText').textContent = '';
      toast('GO!');
    } else if (state.countdown < 0.4) {
      $('cdText').textContent = 'GO';
      $('countdown').classList.remove('hidden');
    }
  }
  if (state.mode === 'race' || state.mode === 'countdown' || state.mode === 'finish') {
    if (state.mode === 'race') {
      state.raceTime += step;
      const input = playerInput();
      stepCar(player, step, input);
      resolveWorld(player, step);
      // AI
      for (const a of aiList) {
        aiDrive(a, step);
        resolveWorld(a.cs, step);
      }
      // Car-car collisions
      for (const a of aiList) carContact(player, a.cs);
      for (let i = 0; i < aiList.length; i++) for (let j = i + 1; j < aiList.length; j++) carContact(aiList[i].cs, aiList[j].cs);
      // Progress check
      if (player.idx >= SAMPLE_COUNT - 2) finishRace();
      // Audio
      const rpmN = player.rpmNorm || 0;
      audio.update(step, Math.abs(player.speed) * 3.6, rpmN, player.throttle, player.offroad, player.skid || 0, false);
      audio.ambience(step, route.regionAt(player.idx / SAMPLE_COUNT));
      updateHUD();
    } else if (state.mode === 'finish') {
      state.finishTimer += step;
      // Coast to a stop
      stepCar(player, step, { throttle: 0, brake: 0.4, steer: 0, hand: false });
      resolveWorld(player, step);
      for (const a of aiList) { aiDrive(a, step); resolveWorld(a.cs, step); }
      audio.update(step, Math.abs(player.speed) * 3.6, 0.2, 0, false, 0, false);
    }
    // Car model sync
    syncModel(playerModel, player, step);
    for (const a of aiList) syncModel(a, a.cs, step);
    updateParticles(step);
    updateFlock(step);
    for (const c of clouds) {
      c.position.x += step * 3;
      if (c.position.x > 600) c.position.x = -600;
    }
    updateCamera(step);
  }
  // Shadow / render
  renderer.render(scene, camera);
  // Stats
  fpsFrames++;
  fpsTimer += step;
  if (fpsTimer > 2) {
    const fps = fpsFrames / fpsTimer;
    if (!lowFx && fps < 22 && !params.has('hq')) {
      // auto downgrade when slow
      lowFx = true;
      renderer.shadowMap.enabled = false;
      renderer.setPixelRatio(0.6);
      toast('Performance mode enabled');
    }
    fpsFrames = 0; fpsTimer = 0;
  }
}

function syncModel(m, cs, dt) {
  if (!m || !m.model) return;
  const root = m.model.root;
  root.position.set(cs.x, cs.y + m.model.groundY - 0.1, cs.z);
  root.rotation.y = cs.heading;
  // Body roll/pitch
  m.model.body.rotation.z = THREE.MathUtils.clamp(-cs.yawRate * 0.02 * Math.min(1, Math.abs(cs.speed) / 20), -0.06, 0.06);
  m.model.body.rotation.x = THREE.MathUtils.clamp(-(cs.throttle - cs.brake) * 0.02, -0.04, 0.04);
  // Wheels spin with distance travelled and steer
  const dist = (cs.speed || 0) * dt;
  for (const w of m.model.wheels) {
    if (w.steer && w.front) w.steer.rotation.y = cs.steerVis;
  }
  updateCarWheels(m.model, dist, cs.steerVis);
}

// Flock birds animate
function updateFlock(dt) {
  for (const f of flock) {
    f.ph += dt * 6;
    const a = f.ph * f.speed * 0.3;
    f.g.position.x = f.cx + Math.cos(a) * f.r;
    f.g.position.z = f.cz + Math.sin(a) * f.r;
    f.g.position.y = 70 + Math.sin(f.ph * 0.2) * 6;
    f.g.rotation.y = -a + Math.PI / 2;
    f.wL.rotation.z = Math.sin(f.ph) * 0.7;
    f.wR.rotation.z = -Math.sin(f.ph) * 0.7;
  }
}

// ---------- Resize ----------
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.domElement.style.width = w + 'px';
  renderer.domElement.style.height = h + 'px';
}
addEventListener('resize', resize);
resize();

// ---------- Hooks for buttons ----------
$('btn-start').addEventListener('click', () => { audio.init(); audio.resume(); startRace(); });
$('btn-again').addEventListener('click', () => startRace());
$('btn-garage').addEventListener('click', () => toGarage());
$('btn-resume').addEventListener('click', () => togglePause());
$('btn-quit').addEventListener('click', () => toGarage());
$('btn-mute-menu').addEventListener('click', () => toggleMute());

function toGarage() {
  state.mode = 'menu';
  for (const a of aiList) if (a.model) scene.remove(a.model.root);
  aiList.length = 0;
  if (playerModel.model) { scene.remove(playerModel.model.root); playerModel.model = null; }
  player = null;
  $('results').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('hud').classList.add('hidden');
  $('countdown').classList.add('hidden');
  $('touch').classList.add('hidden');
  $('menu').classList.remove('hidden');
  buildGarage();
  previewCar();
  camera.position.set(START.x + 8, route.heightAt(START.x, START.z) + 5, START.z + 10);
  camera.lookAt(START.x, route.heightAt(START.x, START.z) + 1.2, START.z);
  // keep camera fov normal
  camera.fov = 60; camera.updateProjectionMatrix();
}

// Initial screen
buildGarage();
previewCar();
toGarage();
camera.fov = 60; camera.updateProjectionMatrix();
camera.position.set(START.x + 8, route.heightAt(START.x, START.z) + 5, START.z + 10);
camera.lookAt(START.x, route.heightAt(START.x, START.z) + 1.2, START.z);
requestAnimationFrame((t) => { last = t; loop(t); });

// Expose for testing
window.__r2k = { state, get player() { return player; }, route, aiList, startRace, finishRace, toGarage, togglePause, resetToRoad, stepTo: null, audio };
