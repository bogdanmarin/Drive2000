// Route 2000 - entry point: renderer, game state machine, AI, camera, HUD and input.
import * as THREE from 'three';
import { TRACK_LENGTH, sample, sectionName, heightAt, nearestOnTrack, roadHalfWidth } from './track.js';
import { buildWorld, colliders, animated, groundY, rng } from './world.js';
import { CARS, buildCar } from './cars.js';
import { DIFFICULTY, makeBody, step, tune, collideCars } from './physics.js';
import * as AU from './audio.js';

// ---------- URL params & capability detection ----------
const params = new URLSearchParams(location.search);
let lowFx = params.has('lowfx');
const hq = params.has('hq');
const pr = Math.min(2, Math.max(0.5, parseFloat(params.get('pr')) || (window.devicePixelRatio || 1)));

// ---------- Storage ----------
function store(key, val) { try { localStorage.setItem(key, val); } catch (e) { /* blocked */ } }
function load(key, def) { try { const v = localStorage.getItem(key); return v === null ? def : v; } catch (e) { return def; } }
let best = parseFloat(load('route2000.best', '0')) || 0;
let difficulty = load('route2000.diff', 'club');
if (!DIFFICULTY[difficulty]) difficulty = 'club';
let selectedCar = 0;

// ---------- Toast & error handling ----------
const toastEl = document.getElementById('toast');
function toast(msg, ms = 2600) {
  toastEl.textContent = msg; toastEl.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => toastEl.classList.remove('show'), ms);
}
window.addEventListener('error', e => { toast('Something went wrong: ' + (e.message || 'error')); });
window.addEventListener('unhandledrejection', e => { toast('Something went wrong (async).'); });

// ---------- WebGL setup ----------
const canvas = document.getElementById('c');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowFx, powerPreference: 'high-performance' });
} catch (e) {
  document.getElementById('nogl').style.display = 'flex';
  throw e;
}
const gl = renderer.getContext();
const dbg = gl.getExtension('WEBGL_debug_renderer_info');
const renderName = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '';
if (/swiftshader|llvmpipe|software/i.test(renderName)) lowFx = true;
renderer.setPixelRatio(lowFx ? 1 : (hq ? pr : Math.min(pr, 1.5)));
renderer.shadowMap.enabled = !lowFx;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const SKY = 0x8fc8ee;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(0xb8d9ea, 220, lowFx ? 1100 : 1700);
const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 3200);

// Lights
const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x4d6a2c, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
sun.position.set(-220, 340, 140);
sun.target.position.set(300, 0, 500);
sun.castShadow = !lowFx;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -220; sun.shadow.camera.right = 220;
sun.shadow.camera.top = 220; sun.shadow.camera.bottom = -220;
sun.shadow.camera.far = 900;
scene.add(sun, sun.target);

// Sky dome gradient
{
  const skyG = new THREE.SphereGeometry(2400, 24, 12);
  const skyM = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color(0x3a86c9) }, mid: { value: new THREE.Color(0x9fd3f2) }, hor: { value: new THREE.Color(0xdcefe9) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 hor; varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 c = mix(hor, mid, smoothstep(0.0, 0.25, h)); c = mix(c, top, smoothstep(0.25, 0.8, h)); gl_FragColor = vec4(c,1.0); }',
  });
  const sky = new THREE.Mesh(skyG, skyM);
  scene.add(sky);
  // Drifting clouds
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0x222222, transparent: true, opacity: 0.85 });
  for (let i = 0; i < 8; i++) {
    const c = new THREE.Group();
    for (let k = 0; k < 4; k++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(18 + Math.random() * 12, 10, 8), cloudMat);
      s.position.set(k * 22 - 30, Math.random() * 6, Math.random() * 10);
      s.scale.y = 0.45;
      c.add(s);
    }
    const a = (i / 8) * Math.PI * 2, r = 900 + Math.random() * 500;
    c.position.set(Math.cos(a) * r + 500, 260 + Math.random() * 60, Math.sin(a) * r + 600);
    scene.add(c);
    animated.push({ obj: c, kind: 'cloud', phase: Math.random() * 6 });
  }
  // Birds/flocks
  const birdMat = new THREE.MeshStandardMaterial({ color: 0x1f1f1f, roughness: 1 });
  const birds = new THREE.Group();
  for (let i = 0; i < 14; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.9), birdMat);
    b.position.set((Math.random() - 0.5) * 60, 0, (Math.random() - 0.5) * 60);
    birds.add(b);
  }
  birds.position.set(600, 120, 450);
  scene.add(birds);
  animated.push({ obj: birds, kind: 'flock', phase: 0 });
}

// ---------- World ----------
let worldBuilt = false;
let raceStartD = 0;
function buildTheWorld() {
  if (worldBuilt) return;
  buildWorld(scene);
  worldBuilt = true;
}

// Cars: instantiate models; caching by id
const carModels = {};
function modelFor(spec) {
  if (!carModels[spec.id]) carModels[spec.id] = buildCar(spec);
  return carModels[spec.id];
}

// ---------- Race state ----------
const state = { mode: 'menu', raceT: 0, countdown: 0, cars: [], player: null, camMode: 0, paused: false, finished: false, finishT: 0, results: null, lapStart: 0, muted: false, wantSound: false };
const keys = {};
const touch = { steer: 0, throttle: 0, brake: 0, handbrake: false };
const input = { steer: 0, throttle: 0, brake: 0, handbrake: false };

function resetPlayerProgress() {
  state.raceT = 0; state.finished = false; state.finishT = 0;
}

// Build the grid: player + 4 AI placed behind the start line
function createRace() {
  buildTheWorld();
  // Remove existing cars from scene
  for (const c of state.cars) scene.remove(c.model.group);
  state.cars.length = 0;
  const spec = CARS[selectedCar];
  const diff = DIFFICULTY[difficulty];
  const startD = 4;
  const sidesX = [0, 0, 0, 0, 0];
  const aiPick = CARS.filter((c, i) => i !== selectedCar).slice(0, 4);
  const spec0 = CARS[selectedCar];
  // Player
  const playerModel = modelFor(spec0);
  const p = makeBody(spec0, 0, 0, 0);
  p.dHint = undefined;
  p.tune = tune(spec0);
  p.isPlayer = true;
  p.tag = 'P';
  p.diff = diff;
  p.progress = 0;
  placeOnGrid(p, startD, 0);
  p.model = playerModel;
  state.cars.push(p);
  // AI cars (behind and to the sides)
  for (let i = 0; i < 4; i++) {
    const sp = aiPick[i % aiPick.length];
    const m = modelFor(sp);
    const a = makeBody(sp, 0, 0, 0);
    a.tune = tune(sp);
    a.isPlayer = false;
    a.tag = 'A' + (i + 1);
    a.diff = diff;
    a.progress = 0;
    a.lane = (i % 2 === 0 ? -1 : 1) * (1.2 + (i >> 1) * 0.8);
    a.aiRand = Math.random();
    a.aiMood = 0.92 + Math.random() * 0.12;
    placeOnGrid(a, startD - 6 - i * 9, a.lane);
    a.model = m;
    state.cars.push(a);
  }
  for (const c of state.cars) scene.add(c.model.group);
  state.player = p;
  return state.cars;
}

function placeOnGrid(c, d, lateral) {
  const s = sample(d);
  const nx = -s.tan[1], nz = s.tan[0];
  c.x = s.p[0] + nx * lateral;
  c.z = s.p[1] + nz * lateral;
  c.heading = Math.atan2(s.tan[0], s.tan[1]);
  c.speed = 0; c.vx = 0; c.vz = 0; c.yaw = 0; c.steer = 0;
  c.d = d; c.dHint = undefined;
  c.lap = 0;
  c.finished = false;
  c.finishTime = 0;
  c.roll = 0; c.pitch = 0; c.wheelAngle = 0;
  c.wheelRot = 0;
  c.passed = false;
}

// ---------- AI ----------
function aiStep(c, dt) {
  const near = nearestOnTrack(c.x, c.z, c.dHint); c.dHint = near.idx; c.d = near.d;
  const look = Math.min(TRACK_LENGTH - 1, near.d + 18 + Math.abs(c.speed) * 0.8);
  const tgt = sample(look);
  const nx = -tgt.tan[1], nz = tgt.tan[0];
  // Lane selection: avoid nearby cars
  let laneOff = c.lane || 0;
  for (const o of state.cars) {
    if (o === c || o.finished) continue;
    const dx = o.x - c.x, dz = o.z - c.z;
    const fwd = dx * Math.sin(c.heading) + dz * Math.cos(c.heading);
    const lat = dx * Math.cos(c.heading) - dz * Math.sin(c.heading);
    if (fwd > 0 && fwd < 14 && Math.abs(lat) < 3) {
      laneOff += (lat > 0 ? -1 : 1) * 0.5;
    }
  }
  laneOff = Math.max(-3.2, Math.min(3.2, laneOff));
  c.lane = c.lane + (laneOff - c.lane) * Math.min(1, dt * 0.8);
  const tx = tgt.p[0] + nx * c.lane, tz = tgt.p[1] + nz * c.lane;
  const desired = Math.atan2(tx - c.x, tz - c.z);
  let diffAng = desired - c.heading;
  while (diffAng > Math.PI) diffAng -= Math.PI * 2;
  while (diffAng < -Math.PI) diffAng += Math.PI * 2;
  // Corner speed limit from curvature
  const ahead = sample(Math.min(TRACK_LENGTH, near.d + 40));
  const curv = Math.abs(Math.atan2(ahead.tan[0] * tgt.tan[1] - ahead.tan[1] * tgt.tan[0], ahead.tan[0] * tgt.tan[0] + ahead.tan[1] * tgt.tan[1]));
  const diff = c.diff;
  const cruise = c.tune.topMs * diff.aiSpeed * c.aiMood * (1 - Math.min(0.55, curv * 2.2));
  let throttle = 0, brake = 0;
  if (c.speed < cruise) throttle = 1; else brake = Math.min(1, (c.speed - cruise) * 0.4);
  if (c.speed < 2 && c.offRoad > 0.5) throttle = 1;
  // Occasional mistakes
  if (Math.random() < diff.aiMistake * dt * 2) { c.mistake = 0.6; }
  if (c.mistake > 0) { c.mistake -= dt; brake = 0.3; throttle = 0.4; }
  const steer = Math.max(-1, Math.min(1, diffAng * 2.2));
  step(c, { throttle, brake, steer, handbrake: curv > 0.55 && c.speed > 22 && Math.abs(diffAng) > 0.7 }, dt, diff, false);
}

// ---------- Input ----------
window.addEventListener('keydown', e => {
  AU.resumeAudio();
  const k = e.key;
  if (k === 'Escape') { togglePause(); e.preventDefault(); return; }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(k)) e.preventDefault();
  keys[k.toLowerCase()] = true;
  if (k.toLowerCase() === 'c' && state.mode === 'race') { state.camMode = (state.camMode + 1) % 3; toast(['Chase', 'Close', 'Bonnet'][state.camMode] + ' camera', 1000); }
  if (k.toLowerCase() === 'm') toggleMute();
  if (k.toLowerCase() === 'r' && state.mode === 'race' && !state.paused) resetCar();
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

function readInput() {
  const left = keys['a'] || keys['arrowleft'];
  const right = keys['d'] || keys['arrowright'];
  const up = keys['w'] || keys['arrowup'];
  const down = keys['s'] || keys['arrowdown'];
  let steer = (right ? 1 : 0) - (left ? 1 : 0);
  if (touch.steer) steer = touch.steer;
  input.steer = Math.max(-1, Math.min(1, steer));
  input.throttle = up || touch.throttle ? 1 : 0;
  input.brake = down || touch.brake ? 1 : 0;
  input.handbrake = !!(keys[' '] || touch.handbrake);
}

// Touch
function bindHold(id, fn) {
  const el = document.getElementById(id);
  if (!el) return;
  const on = (e) => { e.preventDefault(); AU.resumeAudio(); fn(true); el.classList.add('held'); };
  const off = (e) => { e.preventDefault(); fn(false); el.classList.remove('held'); };
  el.addEventListener('touchstart', on, { passive: false });
  el.addEventListener('touchend', off, { passive: false });
  el.addEventListener('touchcancel', off, { passive: false });
  el.addEventListener('mousedown', on);
  el.addEventListener('mouseup', off);
  el.addEventListener('mouseleave', off);
}
bindHold('btn-throttle', v => touch.throttle = v);
bindHold('btn-brake', v => touch.brake = v);
bindHold('btn-hand', v => touch.handbrake = v);
bindHold('btn-left', v => touch.steer = v ? -1 : (touch.steer === -1 ? 0 : touch.steer));
bindHold('btn-right', v => touch.steer = v ? 1 : (touch.steer === 1 ? 0 : touch.steer));
document.getElementById('btn-cam')?.addEventListener('click', () => { AU.resumeAudio(); state.camMode = (state.camMode + 1) % 3; });
document.getElementById('btn-reset')?.addEventListener('click', () => { AU.resumeAudio(); resetCar(); });
document.getElementById('btn-mute')?.addEventListener('click', () => { AU.resumeAudio(); toggleMute(); });
document.getElementById('btn-pause')?.addEventListener('click', () => { AU.resumeAudio(); togglePause(); });

function toggleMute() {
  state.muted = !state.muted;
  AU.setMuted(state.muted);
  const b = document.getElementById('btn-mute'); if (b) b.textContent = state.muted ? 'Sound off' : 'Sound on';
  toast(state.muted ? 'Muted' : 'Sound on', 800);
}

// ---------- Game flow ----------
const $ = id => document.getElementById(id);
function show(id, on) { $(id).classList.toggle('hidden', !on); }

function buildGarage() {
  const list = $('cars');
  list.innerHTML = '';
  CARS.forEach((c, i) => {
    const card = document.createElement('div');
    card.className = 'card' + (i === selectedCar ? ' sel' : '');
    card.innerHTML = `<div class="cn">${c.name}</div><div class="ce">${c.era} · ${c.kind}</div>
      <div class="stat"><span>Top</span><i style="width:${c.top * 100}%"></i></div>
      <div class="stat"><span>Accel</span><i style="width:${c.accel * 100}%"></i></div>
      <div class="stat"><span>Grip</span><i style="width:${c.grip * 100}%"></i></div>
      <div class="cd">${c.desc}</div>`;
    card.onclick = () => { selectedCar = i; AU.playUI(); buildGarage(); updateGaragePreview(); };
    list.appendChild(card);
  });
  updateGaragePreview();
  const dl = $('diffs'); dl.innerHTML = '';
  for (const k of Object.keys(DIFFICULTY)) {
    const b = document.createElement('button');
    b.className = 'pill' + (k === difficulty ? ' sel' : '');
    b.textContent = DIFFICULTY[k].label;
    b.onclick = () => { difficulty = k; store('route2000.diff', k); AU.playUI(); buildGarage(); };
    dl.appendChild(b);
  }
  $('best').textContent = best ? `Best time: ${fmtTime(best)}` : 'No best time yet';
}

function updateGaragePreview() {
  const c = CARS[selectedCar];
  $('carName').textContent = c.name;
  $('carDesc').textContent = c.desc;
}

// Pre-race preview: the garage shows the car on the road
let previewCar = null;
function showPreview() {
  buildTheWorld();
  // Place the car model on the start grid
  const spec = CARS[selectedCar];
  const m = modelFor(spec);
  if (previewCar) scene.remove(previewCar.group);
  previewCar = m;
  scene.add(m.group);
  const s = sample(6);
  const nx = -s.tan[1], nz = s.tan[0];
  m.group.position.set(s.p[0], s.h + 0.02, s.p[1]);
  m.group.rotation.y = Math.atan2(s.tan[0], s.tan[1]);
  // Hide the other cars by removing; players' race car will be added later
  state.mode = 'menu';
}

function startGame() {
  AU.resumeAudio(); AU.playUI('go');
  if (previewCar) { scene.remove(previewCar.group); previewCar = null; }
  createRace();
  resetPlayerProgress();
  state.mode = 'countdown';
  state.countdown = 3.4;
  state.camMode = state.camMode || 0;
  state.paused = false;
  state.lastSect = '';
  show('menu', false); show('results', false); show('pause', false);
  show('hud', true); show('controls', true);
  hudCount.classList.remove('hidden');
  hudCount.textContent = '3';
  updateHUD();
}

function togglePause() {
  if (state.mode !== 'race' && state.mode !== 'countdown') return;
  state.paused = !state.paused;
  show('pause', state.paused);
}

function resetCar() {
  // Reset to road at nearest on-track position facing forward
  const p = state.player;
  if (!p || p.finished) return;
  const near = nearestOnTrack(p.x, p.z, p.dHint);
  const d = Math.max(0, near.d - 3);
  const s = sample(d);
  p.x = s.p[0]; p.z = s.p[1];
  p.heading = Math.atan2(s.tan[0], s.tan[1]);
  p.speed = 0; p.vx = 0; p.vz = 0; p.yaw = 0;
  p.dHint = undefined;
  toast('Reset to road', 900);
}

function finishRace() {
  const p = state.player;
  const rank = state.cars.filter(c => c.finished).length;
  const pos = p.finishPos;
  const t = p.finishTime;
  let newBest = false;
  if (!best || t < best) { best = t; store('route2000.best', String(best)); newBest = true; }
  state.results = { pos, t, newBest, car: CARS[selectedCar].name, diff: DIFFICULTY[difficulty].label, rank };
  $('resPos').textContent = ordinal(pos);
  $('resTime').textContent = fmtTime(t);
  $('resBest').textContent = newBest ? 'New best time' : `Best: ${fmtTime(best)}`;
  $('resCar').textContent = `${CARS[selectedCar].name} · ${DIFFICULTY[difficulty].label}`;
  show('results', true);
  AU.playCheer();
}

function ordinal(n) { return n + (['st', 'nd', 'rd'][((n + 90) % 100 - 10) % 10 - 1] || 'th'); }

function fmtTime(s) {
  if (!isFinite(s)) return '--:--.---';
  const m = Math.floor(s / 60);
  const r = (s - m * 60).toFixed(2).padStart(5, '0');
  return `${m}:${r}`;
}

// ---------- HUD ----------
const hudSpeed = $('hSpeed'), hudGear = $('hGear'), hudRpm = $('hRpm'), hudTime = $('hTime'), hudBest = $('hBest'), hudPos = $('hPos'), hudSect = $('hSect'), hudBar = $('hBar'), hudCount = $('countdown');
function updateHUD() {
  const p = state.player; if (!p) return;
  const kmh = Math.round(Math.abs(p.speed) * 3.6);
  hudSpeed.textContent = kmh;
  hudGear.textContent = p.gear < 0 ? 'R' : (p.gear === 0 ? 'N' : p.gear);
  hudRpm.style.width = Math.min(100, p.rpm / 76) + '%';
  hudRpm.classList.toggle('redline', p.rpm > 7000);
  hudTime.textContent = fmtTime(state.raceT);
  hudBest.textContent = best ? fmtTime(best) : '--';
  const order = state.cars.slice().sort((a, b) => progressOf(b) - progressOf(a));
  const pos = order.indexOf(p) + 1;
  hudPos.textContent = ordinal(pos);
  hudSect.textContent = sectionName(p.d);
  hudBar.style.width = Math.min(100, progressOf(p) / TRACK_LENGTH * 100) + '%';
  drawMinimap();
}

function progressOf(c) {
  return c.finished ? TRACK_LENGTH + 1000 - c.finishTime : c.d + (c.lap || 0) * 0;
}

// Minimap: path of the route from the centreline and car dots.
let mm = null, mmCtx = null, mmBounds = null;
function initMinimap() {
  mm = $('minimap');
  if (!mm) return;
  mmCtx = mm.getContext('2d');
  // compute bounds of the track
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (let d = 0; d <= TRACK_LENGTH; d += 20) {
    const s = sample(d); minX = Math.min(minX, s.p[0]); maxX = Math.max(maxX, s.p[0]); minZ = Math.min(minZ, s.p[1]); maxZ = Math.max(maxZ, s.p[1]);
  }
  mmBounds = { minX, maxX, minZ, maxZ };
  // Draw static path once
  const w = mm.width, h = mm.height;
  mmCtx.clearRect(0, 0, w, h);
  mmCtx.strokeStyle = 'rgba(255,255,255,0.85)';
  mmCtx.lineWidth = 3;
  mmCtx.beginPath();
  for (let d = 0; d <= TRACK_LENGTH; d += 10) {
    const s = sample(d);
    const [x, y] = mmMap(s.p[0], s.p[1]);
    if (d === 0) mmCtx.moveTo(x, y); else mmCtx.lineTo(x, y);
  }
  mmCtx.stroke();
  mmStatic = mmCtx.getImageData(0, 0, w, h);
}
let mmStatic = null;
function mmMap(x, z) {
  const b = mmBounds, w = mm.width, h = mm.height, pad = 10;
  const sx = (w - pad * 2) / (b.maxX - b.minX), sz = (h - pad * 2) / (b.maxZ - b.minZ);
  const s = Math.min(sx, sz);
  return [pad + (x - b.minX) * s, pad + (z - b.minZ) * s];
}
function drawMinimap() {
  if (!mmCtx) return;
  mmCtx.putImageData(mmStatic, 0, 0);
  for (const c of state.cars) {
    const [x, y] = mmMap(c.x, c.z);
    mmCtx.fillStyle = c.isPlayer ? '#ffcc33' : '#e8553a';
    mmCtx.beginPath(); mmCtx.arc(x, y, c.isPlayer ? 5 : 3.5, 0, Math.PI * 2); mmCtx.fill();
  }
}

// ---------- Camera ----------
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
let shake = 0;
let fovCur = 60;
function updateCamera(dt) {
  const p = state.player;
  const m = p.model.group;
  const h = p.heading;
  const fx = Math.sin(h), fz = Math.cos(h);
  const speed = Math.abs(p.speed);
  let back, up, lookAhead;
  if (state.camMode === 0) { back = 7.2 + speed * 0.03; up = 2.8; lookAhead = 6; }
  else if (state.camMode === 1) { back = 4.2; up = 1.8; lookAhead = 4; }
  else { back = 0.2; up = 1.25; lookAhead = 20; }
  const target = new THREE.Vector3(p.x - fx * back, p.y + up + 0.3, p.z - fz * back);
  if (state.camMode === 2) target.set(p.x + fx * 0.25 + Math.cos(h) * 0.0, p.y + up, p.z + fz * 0.25);
  const k = Math.min(1, dt * (state.camMode === 2 ? 14 : 4.5));
  camPos.lerp(target, k);
  camera.position.copy(camPos);
  if (state.camMode === 2) {
    camera.position.set(p.x + fx * 0.3, p.y + up, p.z + fz * 0.3);
  }
  // Look target
  camLook.set(p.x + fx * lookAhead, p.y + 1.0, p.z + fz * lookAhead);
  camera.lookAt(camLook);
  // Lean into corners
  camera.rotation.z += -p.yaw * 0.03;
  // Speed FOV
  const f = 60 + Math.min(14, speed * 0.12);
  fovCur += (f - fovCur) * Math.min(1, dt * 3);
  camera.fov = fovCur;
  // Shake
  if (shake > 0) {
    camera.position.x += (Math.random() - 0.5) * shake * 0.6;
    camera.position.y += (Math.random() - 0.5) * shake * 0.4;
    shake = Math.max(0, shake - dt * 2.5);
  }
  camera.updateProjectionMatrix();
}

// Finish-line cinematic: after finishing, move camera to a view of the finish landscape
let cinematicT = 0;
function updateFinishCam(dt) {
  const end = sample(TRACK_LENGTH - 20);
  const ax = end.p[0], az = end.p[1];
  cinematicT += dt * 0.07;
  const r = 36 + Math.sin(cinematicT * 3) * 2;
  const ang = cinematicT;
  const cx = ax + Math.cos(ang) * r, cz = az + Math.sin(ang) * r;
  camera.position.set(cx, groundY(cx, cz) + 6, cz);
  camera.lookAt(ax + 10, end.h + 2, az + 6);
  camera.fov = 56;
  camera.updateProjectionMatrix();
}

// ---------- Renderer loop ----------
let last = performance.now();
let acc = 0;
const FIXED = 1 / 60;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  try {
    if (state.mode === 'menu') {
      // idle animation of the preview car
      if (previewCar) previewCar.group.rotation.y += dt * 0.25;
      camera.position.set(-16, 3.4, 14);
      camera.lookAt(0, 1.2, 0);
      if (previewCar) {
        // Camera looks at the preview car on the road
        const s = sample(6);
        camera.position.set(s.p[0] - 9 - s.tan[0] * 2, s.h + 3.2, s.p[1] - 9 - s.tan[1] * 2);
        camera.lookAt(s.p[0] + s.tan[0] * 2, s.h + 1.0, s.p[1] + s.tan[1] * 2);
      }
      renderer.render(scene, camera);
      animate(dt);
      return;
    }
    if (state.paused) { renderer.render(scene, camera); return; }
    if (state.mode === 'countdown') {
      state.countdown -= Math.min(dt, 0.1);
      const n = Math.ceil(state.countdown);
      if (n > 0 && n <= 3) { hudCount.textContent = n; }
      else if (state.countdown > -0.9) { hudCount.textContent = 'GO'; }
      if (state.countdown <= 0) { state.mode = 'race'; hudCount.classList.add('hidden'); AU.playUI('go'); setTimeout(() => hudCount.classList.add('hidden'), 0); }
      hudCount.classList.remove('hidden');
      // drive the world while waiting (no throttle)
      readInput();
      input.throttle = 0; input.brake = 1;
      physicsTick(dt, true);
      updateCamera(dt);
      renderer.render(scene, camera);
      updateHUD();
      animate(dt);
      return;
    }
    if (state.mode === 'race') {
      acc += dt;
      while (acc >= FIXED) {
        const p = state.player;
        if (!p.finished) state.raceT += FIXED;
        readInput();
        physicsTick(FIXED, false);
        acc -= FIXED;
      }
      // Check finish: player and AI
      updateCamera(dt);
      renderer.render(scene, camera);
      updateHUD();
      animate(dt);
      return;
    }
    if (state.mode === 'finished') {
      // Coast player to a stop, AI keep racing
      const p = state.player;
      readInput();
      input.throttle = 0; input.brake = p.speed > 2 ? 0.3 : 0;
      acc += dt;
      while (acc >= FIXED) { physicsTick(FIXED, false); acc -= FIXED; }
      if (Math.abs(p.speed) < 0.5 || state.finishT > 8) {
        state.mode = 'cinema';
      }
      updateFinishCam(dt);
      renderer.render(scene, camera);
      updateHUD();
      animate(dt);
      return;
    }
    if (state.mode === 'cinema') {
      acc += dt;
      while (acc >= FIXED) { physicsTick(FIXED, false); acc -= FIXED; }
      updateFinishCam(dt);
      renderer.render(scene, camera);
      animate(dt);
      return;
    }
  } catch (e) {
    console.error(e);
    toast('Render error: ' + (e && e.message ? e.message : e));
  }
}

// Physics for all cars; handles progress/finish and audio events.
function physicsTick(dt, idle) {
  const p = state.player;
  // Update the player first
  if (!p.finished) {
    if (!idle) {
      step(p, { throttle: input.throttle, brake: input.brake, steer: input.steer, handbrake: input.handbrake }, dt, p.diff, true);
    } else {
      step(p, { throttle: 0, brake: 1, steer: 0, handbrake: false }, dt, p.diff, true);
    }
  } else {
    step(p, { throttle: 0, brake: p.speed > 1 ? 0.4 : 0, steer: 0, handbrake: false }, dt, p.diff, true);
  }
  // AI
  for (const c of state.cars) {
    if (c === p) continue;
    if (c.finished) { step(c, { throttle: 0, brake: 0.5, steer: 0, handbrake: false }, dt, c.diff, false); continue; }
    if (idle) step(c, { throttle: 0, brake: 1, steer: 0, handbrake: false }, dt, c.diff, false);
    else aiStep(c, dt);
  }
  // Car-car collisions
  for (let i = 0; i < state.cars.length; i++) for (let j = i + 1; j < state.cars.length; j++) {
    const a = state.cars[i], b = state.cars[j];
    const hit = collideCars(a, b);
    if (hit) {
      AU.playImpact(hit.strength, 'thud');
      shake = Math.max(shake, 0.5 + hit.strength * 1.2);
      spawnParticles(hit.x, hit.z, 16);
    }
  }
  // Impact flags from scenery
  for (const c of state.cars) {
    if (c.impactFlag) {
      const f = c.impactFlag; c.impactFlag = null;
      AU.playImpact(f.strength, f.kind);
      if (c.isPlayer) shake = Math.max(shake, 0.25 + f.strength * 1.0);
      spawnParticles(f.x, f.z, 10);
    }
    if (c.isPlayer && c.rustle) { c.rustle = false; AU.playRustle(0.6); }
  }
  // Progress and finish checks
  for (const c of state.cars) {
    if (c.finished) continue;
    if (c.d > TRACK_LENGTH - 4 && c.speed > 0.1) {
      // Crossing the finish: determine position order
      const t = c.isPlayer ? state.raceT : state.raceT;
      c.finished = true;
      c.finishTime = c.isPlayer ? state.raceT : state.raceT + 0.4;
      const finishedCount = state.cars.filter(o => o.finished).length;
      c.finishPos = finishedCount;
      if (c.isPlayer) { state.mode = 'finished'; state.finishT = 0; setTimeout(() => finishRace(), 900); }
    }
  }
  if (state.mode === 'finished') state.finishT += dt;
  // Player must always progress; use AI lanes after finish
  // Engine audio
  const p2 = state.player;
  AU.updateEngine(p2.rpm, Math.max(input.throttle, touch.throttle), Math.abs(p2.speed) * 3.6, p2.onRoad, p2.surface);
  AU.updateAmbience(dt, Math.abs(p2.speed) * 3.6);
  AU.setRegion(regionFor(p2.d));
  if (p2 && p2.wheelSpin && Math.random() < 0.05) AU.playSqueal(0.6);
  updateProps(dt);
  animateCars(dt);
}

// Region for birdsong flavour
function regionFor(d) {
  const u = d / TRACK_LENGTH;
  if (u < 0.22) return 'forest';
  if (u < 0.52) return 'farmland';
  if (u < 0.6) return 'village';
  if (u < 0.84) return 'canyon';
  return 'lake';
}

// Particles (dust/leaves): simple points
const partGeo = new THREE.BufferGeometry();
const PMAX = 240;
const partPos = new Float32Array(PMAX * 3);
const partVel = new Float32Array(PMAX * 3);
const partLife = new Float32Array(PMAX);
partGeo.setAttribute('position', new THREE.BufferAttribute(partPos, 3));
const partMat = new THREE.PointsMaterial({ color: 0xc9b58a, size: 0.6, transparent: true, opacity: 0.85, depthWrite: false });
const parts = new THREE.Points(partGeo, partMat);
scene.add(parts);
let partIdx = 0;
function spawnParticles(x, z, n) {
  const y = groundY(x, z) + 0.5;
  for (let i = 0; i < n; i++) {
    const k = partIdx++ % PMAX;
    partPos[k * 3] = x; partPos[k * 3 + 1] = y; partPos[k * 3 + 2] = z;
    partVel[k * 3] = (Math.random() - 0.5) * 4; partVel[k * 3 + 1] = 1.5 + Math.random() * 3; partVel[k * 3 + 2] = (Math.random() - 0.5) * 4;
    partLife[k] = 0.8 + Math.random() * 0.6;
  }
}
function updateParticles(dt) {
  for (let k = 0; k < PMAX; k++) {
    if (partLife[k] > 0) {
      partLife[k] -= dt;
      partPos[k * 3] += partVel[k * 3] * dt;
      partPos[k * 3 + 1] += partVel[k * 3 + 1] * dt;
      partPos[k * 3 + 2] += partVel[k * 3 + 2] * dt;
      partVel[k * 3 + 1] -= 9 * dt;
      if (partLife[k] <= 0) partPos[k * 3 + 1] = -999;
    }
  }
  partGeo.attributes.position.needsUpdate = true;
}

// Props animation (broken bales/posts fall over)
function updateProps(dt) {
  for (const c of colliders) {
    if (c.broken && c.type === 'post' && c.vx !== undefined) {
      // fall over
    }
  }
  updateParticles(dt);
}

// Animate cars: wheel spin, steer, body roll
function animateCars(dt) {
  for (const c of state.cars) {
    const m = c.model;
    if (!m) continue;
    const g = m.group;
    g.position.set(c.x, c.y || groundY(c.x, c.z), c.z);
    g.rotation.set(0, 0, 0);
    // heading: forward is +Z in model space; heading from atan2(sin, cos) along +Z
    g.rotation.y = c.heading;
    // Body roll (visual)
    const bodyRoll = c.roll || 0;
    m.body.rotation.z = bodyRoll * 0.8;
    m.body.rotation.x = c.pitch || 0;
    // Wheels: spin around the axle (X) in direction of travel, steer front wheels around Y
    c.wheelRot = (c.wheelRot || 0) + (c.speed * dt / (m.wheelR || 0.34));
    for (const w of m.wheels) {
      w.wheel.rotation.x = -c.wheelRot;
      if (w.front) {
        w.pivot.rotation.y = -c.steer * 0.55;
      }
    }
  }
  // Shadow/ground follow for the car's Y: use ground at car position
  for (const c of state.cars) {
    c.y = groundY(c.x, c.z);
    if (c.model) c.model.group.position.y = c.y;
  }
}

// Ambient animations (sway, bob, flock, clouds)
let animT = 0;
function animate(dt) {
  animT += dt;
  for (const a of animated) {
    if (a.kind === 'sway') a.obj.rotation.z = Math.sin(animT * 1.6 + a.phase) * (a.amp || 0.1);
    else if (a.kind === 'bob') a.obj.position.y = -2.6 + Math.sin(animT * 0.8 + a.phase) * 0.07;
    else if (a.kind === 'cloud') { a.obj.position.x += dt * 3; if (a.obj.position.x > 1300) a.obj.position.x = -800; }
    else if (a.kind === 'flock') { a.obj.position.x += dt * 6; a.obj.rotation.y = Math.sin(animT * 0.2) * 0.1; if (a.obj.position.x > 1200) a.obj.position.x = -600; a.obj.position.y = 120 + Math.sin(animT * 0.7) * 6; }
    else if (a.kind === 'water') { a.obj.position.y = -3.2 + Math.sin(animT * 0.9) * 0.02; }
  }
}

// ---------- Boot ----------
function boot() {
  try {
    initMinimap();
  } catch (e) { console.warn(e); }
  resize();
  buildGarage();
  buildTheWorld();
  showPreview();
  show('menu', true);
  state.mode = 'menu';
  requestAnimationFrame(frame);
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  document.body.classList.toggle('portrait', h > w);
}
window.addEventListener('resize', resize);

// Buttons
$('btnStart').onclick = () => { AU.resumeAudio(); startGame(); };
$('btnResume').onclick = () => togglePause();
$('btnRestart').onclick = () => { show('pause', false); state.paused = false; startGame(); };
$('btnGarage').onclick = () => { show('pause', false); state.paused = false; backToGarage(); };
$('btnAgain').onclick = () => startGame();
$('btnBack').onclick = () => backToGarage();

function backToGarage() {
  state.mode = 'menu';
  state.paused = false;
  show('hud', false); show('controls', false); show('results', false); show('pause', false);
  hudCount.classList.add('hidden');
  show('menu', true);
  buildGarage();
  showPreview();
}

// Input for shake in fixed loop
// Lowfx notice
if (lowFx) toast('Low-effects mode active', 2200);

// Start
try { boot(); } catch (e) { console.error(e); toast('Startup problem: ' + e.message, 6000); }

window.__route2000 = { state, CARS, lowFx, setCar: i => { selectedCar = i; }, startGame, get shake() { return shake; } };
