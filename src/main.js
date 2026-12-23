import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CARS, CAR_LIST, DIFFICULTIES } from './config.js';
import { createTrack, buildTerrain, ROAD_HALF, SHOULDER, START_S } from './track.js';
import { buildCar } from './car.js';
import { buildScenery } from './scenery.js';
import { Input } from './input.js';
import { GameAudio } from './audio.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

function storageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}
function showError(msg) {
  const box = document.getElementById('error-toast');
  if (box) { box.textContent = msg; box.classList.add('show'); }
}
function showFatal(msg) {
  const fatal = document.getElementById('fatal');
  if (fatal) { fatal.textContent = msg; fatal.hidden = false; }
  const cards = document.getElementById('car-cards');
  if (cards) cards.style.display = 'none';
  const cta = document.querySelector('.menu-cta');
  if (cta) cta.style.display = 'none';
  const label = document.querySelector('.field-label');
  if (label) label.style.display = 'none';
  const btn = document.getElementById('start-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'UNAVAILABLE'; btn.style.opacity = '0.5'; }
  const overlay = document.getElementById('overlay');
  if (overlay) overlay.classList.add('show');
  showError(msg);
}
window.addEventListener('error', (e) => {
  if (e && e.message) showError('Error: ' + e.message);
});
window.addEventListener('unhandledrejection', (e) => {
  const r = e && e.reason;
  showError('Error: ' + (r && r.message ? r.message : String(r || 'unknown')));
});

// ============================================================
// RENDERER / SCENE
// ============================================================
function detectSoftwareGL() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return /swiftshader|llvmpipe|software|basic render/i.test(String(r));
  } catch { return false; }
}
const params = new URLSearchParams(location.search);
const LOW_FX = (detectSoftwareGL() && !params.has('hq')) || params.has('lowfx');
const forcedPR = parseFloat(params.get('pr')) || 0;

const canvas = document.getElementById('game');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !LOW_FX, powerPreference: 'high-performance' });
} catch (err) {
  showFatal('3D graphics (WebGL) could not start in this browser. Enable hardware acceleration or open this file in a recent Chrome, Edge, Firefox or Safari.');
  throw err;
}
const isMobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 820;
renderer.setPixelRatio(LOW_FX ? 1 : Math.min(window.devicePixelRatio || 1, forcedPR || (isMobile ? 1.5 : 1.6)));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = !LOW_FX;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.62;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc7dbe9, 240, 1350);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.25, 4200);
camera.position.set(0, 5, 12);

// sky dome + sun direction
const sunDir = new THREE.Vector3().setFromSphericalCoords(
  1, THREE.MathUtils.degToRad(90 - 40), THREE.MathUtils.degToRad(298)
);
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
  toneMapped: false,
  uniforms: {
    topColor: { value: new THREE.Color(0x2c6abb) },
    midColor: { value: new THREE.Color(0x78b0e6) },
    horizonColor: { value: new THREE.Color(0xd9e8f4) },
    groundColor: { value: new THREE.Color(0xb9cdd8) },
    sunDir: { value: sunDir.clone() },
    sunColor: { value: new THREE.Color(0xfff2d0) },
  },
  vertexShader: `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    varying vec3 vDir;
    uniform vec3 topColor;
    uniform vec3 midColor;
    uniform vec3 horizonColor;
    uniform vec3 groundColor;
    uniform vec3 sunDir;
    uniform vec3 sunColor;
    void main() {
      vec3 d = normalize(vDir);
      float y = d.y;
      vec3 col;
      if (y >= 0.0) {
        float t = pow(clamp(y, 0.0, 1.0), 0.55);
        col = mix(horizonColor, midColor, smoothstep(0.0, 0.26, t));
        col = mix(col, topColor, smoothstep(0.22, 0.92, t));
      } else {
        col = mix(horizonColor, groundColor, smoothstep(0.0, -0.18, y));
      }
      float sd = max(dot(d, normalize(sunDir)), 0.0);
      col += sunColor * pow(sd, 48.0) * 0.22;
      col += sunColor * pow(sd, 900.0) * 2.2;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), skyMat);
sky.scale.setScalar(3200);
sky.frustumCulled = false;
if (!LOW_FX) scene.add(sky);
renderer.setClearColor(0xc7dbe9, 1);
if (LOW_FX) scene.background = new THREE.Color(0x9ec3e4);

const hemi = new THREE.HemisphereLight(0xd2e4ff, 0x5a6b42, 0.42);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff0d6, 2.8);
sun.castShadow = !LOW_FX;
sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
sun.shadow.camera.left = -75;
sun.shadow.camera.right = 75;
sun.shadow.camera.top = 75;
sun.shadow.camera.bottom = -75;
sun.shadow.camera.near = 20;
sun.shadow.camera.far = 420;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.04;
scene.add(sun);
scene.add(sun.target);

// reflections for car paint
try {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
} catch (e) {
  console.warn('Route 2000: environment reflections unavailable', e);
}

// ============================================================
// WORLD
// ============================================================
const track = createTrack();
track.setFlatExtra(LOW_FX ? 34 : 15);
scene.add(track.roadMesh, track.shoulderMesh);
scene.add(buildTerrain(track, LOW_FX ? 90 : 140));
buildScenery(scene, track);

// ============================================================
// CARS & RACE STATE
// ============================================================
const audio = new GameAudio();
let playerCfg = CARS.faucon;
let playerCar = null;
const player = {
  x: 0, y: 0, z: 0, yaw: 0, vLong: 0, vLat: 0, steer: 0,
  s: 14, lateral: 0, hint: -1, offRoad: false, wallContact: false,
  pitch: 0, roll: 0, bodyPitch: 0, prevVLong: 0, slip: 0,
  gear: '1', rpm01: 0.15, finished: false, finishTime: 0, rank: 4,
  wheelSpin: 0, latAcc: 0,
};

const AI_DEFS = [
  { base: 'rallye', color: 0xd9a21c, accent: 0x1c1c1c, number: '27' },
  { base: 'montclair', color: 0x8c2a2a, accent: 0xf1e8cf, number: '8' },
  { base: 'faucon', color: 0xe3ddca, accent: 0x1f3a5f, number: '64' },
];
const AI_GRID = [
  { s: START_S - 20, lat: 1.5, factor: 0.86 },
  { s: START_S - 14, lat: -1.5, factor: 0.90 },
  { s: START_S - 8, lat: 1.5, factor: 0.83 },
];
let ais = [];

const aiLimitCache = new Map();
function buildAiLimit(cfg, maxV, skill, aLat) {
  const key = cfg.key + ':' + maxV.toFixed(2) + ':' + skill.toFixed(2) + ':' + aLat.toFixed(1);
  if (aiLimitCache.has(key)) return aiLimitCache.get(key);
  const N = track.N;
  const lim = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const k = Math.max(0.0007, track.samples[i].curv);
    lim[i] = Math.min(maxV, Math.sqrt(aLat / k));
  }
  const ds = track.total / N;
  for (let i = N - 1; i >= 0; i--) {
    lim[i] = Math.min(lim[i], Math.sqrt(lim[i + 1] * lim[i + 1] + 2 * 7.0 * ds));
  }
  for (let i = 0; i <= N; i++) lim[i] *= skill;
  aiLimitCache.set(key, lim);
  return lim;
}

function disposeObject(obj) {
  scene.remove(obj);
  obj.traverse(o => {
    if (o.isMesh) {
      if (o.geometry) o.geometry.dispose();
      // materials are shared per car instance; disposing is safe here since each car builds its own
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
        else o.material.dispose();
      }
    }
  });
}

function setupCars() {
  if (playerCar) disposeObject(playerCar);
  for (const ai of ais) disposeObject(ai.car);
  ais = [];

  playerCar = buildCar(playerCfg);
  scene.add(playerCar);

  AI_DEFS.forEach((def, i) => {
    const base = CARS[def.base];
    const cfg = { ...base, ...def, key: 'ai' + i };
    const car = buildCar(cfg);
    scene.add(car);
    const maxV = Math.min(cfg.maxSpeed, playerCfg.maxSpeed * difficulty.top + 1.5);
    const skill = difficulty.skill * (0.96 + i * 0.03);
    ais.push({
      cfg, car, s: AI_GRID[i].s, v: 0, offset: AI_GRID[i].lat, baseOffset: AI_GRID[i].lat,
      phase: i * 2.1, maxV, lim: buildAiLimit(cfg, maxV, skill, difficulty.aLat),
      finished: false, finishTime: 0, yaw: 0, wheelSpin: 0, avoid: 0,
    });
  });
}

// ============================================================
// PARTICLES (tyre smoke / dust)
// ============================================================
const smokeTex = (() => {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
})();
const particles = [];
for (let i = 0; i < 36; i++) {
  const mat = new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.visible = false;
  scene.add(sp);
  particles.push({ sp, life: 0, max: 1, vx: 0, vy: 0, vz: 0, size: 1, active: false });
}
let particleIdx = 0;
let emitTimer = 0;
function emitParticle(x, y, z, color, size, life) {
  const p = particles[particleIdx];
  particleIdx = (particleIdx + 1) % particles.length;
  p.active = true; p.life = life; p.max = life;
  p.size = size;
  p.sp.position.set(x, y, z);
  p.sp.material.color.setHex(color);
  p.sp.material.opacity = 0.55;
  p.sp.scale.setScalar(size);
  p.sp.visible = true;
  p.vx = (Math.random() - 0.5) * 1.5;
  p.vy = 0.7 + Math.random() * 0.8;
  p.vz = (Math.random() - 0.5) * 1.5;
}
function updateParticles(dt) {
  for (const p of particles) {
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) { p.active = false; p.sp.visible = false; continue; }
    const k = p.life / p.max;
    p.sp.position.x += p.vx * dt;
    p.sp.position.y += p.vy * dt;
    p.sp.position.z += p.vz * dt;
    p.sp.scale.setScalar(p.size * (1.8 - k));
    p.sp.material.opacity = 0.5 * k;
  }
}

// ============================================================
// GAME STATE
// ============================================================
let state = 'menu'; // menu | countdown | racing | finished
let paused = false;
let raceTime = 0;
let raceClock = 0;
let countdownT = 0;
let countdownShown = null;
let messageTimer = 0;
let messageOverride = '';
let currentSection = '';
let finishShown = false;
let shake = 0;
let camMode = 0;
let camPos = new THREE.Vector3();
let camLook = new THREE.Vector3();
let camFov = 58;
let bestTime = parseFloat(storageGet('route2000.best.normandie') || '0') || 0;
let difficulty = DIFFICULTIES[storageGet('route2000.difficulty') || 'club'] || DIFFICULTIES.club;
let collisionCooldown = 0;
let lastGear = '1';

const ZERO_INPUT = { steer: 0, gas: false, brake: false, handbrake: false };

// ============================================================
// INPUT
// ============================================================
const input = new Input({
  onReset: () => { if (state === 'racing' || state === 'countdown') resetToRoad(); },
  onCamera: () => cycleCamera(),
  onMute: () => toggleMute(),
  onPause: () => togglePause(),
  isDriving: () => state === 'racing' || state === 'countdown',
});

// ============================================================
// UI ELEMENTS
// ============================================================
const $ = (id) => document.getElementById(id);
const el = {
  overlay: $('overlay'), result: $('result'), pause: $('pause'),
  startBtn: $('start-btn'), againBtn: $('again-btn'), garageBtn: $('garage-btn'),
  resumeBtn: $('resume-btn'), restartBtn: $('restart-btn'), quitBtn: $('quit-btn'),
  carCards: $('car-cards'), bestMenu: $('best-menu'),
  carName: $('car-name'), pos: $('pos'), time: $('time'), best: $('best'),
  progressFill: $('progress-fill'), message: $('message'), countdown: $('countdown'),
  speedValue: $('speed-value'), gearValue: $('gear-value'), rpmFill: $('rpm-fill'),
  minimap: $('minimap'), resultTitle: $('result-title'), resultPos: $('result-pos'),
  resultTime: $('result-time'), resultBest: $('result-best'), resultMsg: $('result-msg'),
  soundBtn: $('btn-sound'),
};

function fmtTime(sec) {
  if (!isFinite(sec) || sec < 0) return '--:--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const t = Math.floor((sec * 10) % 10);
  return `${m}:${String(s).padStart(2, '0')}.${t}`;
}

function buildMenu() {
  el.carCards.innerHTML = '';
  CAR_LIST.forEach(cfg => {
    const card = document.createElement('button');
    card.className = 'car-card' + (cfg.key === playerCfg.key ? ' selected' : '');
    card.dataset.key = cfg.key;
    card.type = 'button';
    const hex = '#' + cfg.color.toString(16).padStart(6, '0');
    const top = Math.round(cfg.maxSpeed * 3.6);
    const pct = (v, max) => Math.round(clamp(v / max, 0, 1) * 100);
    card.innerHTML = `
      <div class="car-top">
        <span class="car-swatch" style="background:${hex}"></span>
        <div>
          <div class="car-title">${cfg.name}</div>
          <div class="car-era">${cfg.era}</div>
        </div>
      </div>
      <div class="car-stats">
        <div class="car-stat"><span>Top</span><div class="bar"><i style="width:${pct(cfg.maxSpeed, 57)}%"></i></div><b>${top}</b></div>
        <div class="car-stat"><span>Accel</span><div class="bar"><i style="width:${pct(cfg.accel, 12.2)}%"></i></div><b>${cfg.power}</b></div>
        <div class="car-stat"><span>Grip</span><div class="bar"><i style="width:${pct(cfg.grip, 11.6)}%"></i></div><b>${Math.round(cfg.grip * 10)}</b></div>
      </div>
      <div class="car-desc">${cfg.desc}</div>
    `;
    card.addEventListener('click', () => {
      if (state !== 'menu') return;
      playerCfg = cfg;
      document.querySelectorAll('.car-card').forEach(c => c.classList.toggle('selected', c.dataset.key === cfg.key));
      setupCars();
      resetRace();
      el.carName.textContent = cfg.name;
    });
    el.carCards.appendChild(card);
  });
  el.bestMenu.textContent = bestTime ? 'Best: ' + fmtTime(bestTime) : 'No time set yet';
  document.querySelectorAll('.diff-pill').forEach(b => {
    b.classList.toggle('selected', b.dataset.diff === difficulty.key);
  });
}

function setDifficulty(key) {
  if (!DIFFICULTIES[key]) return;
  difficulty = DIFFICULTIES[key];
  storageSet('route2000.difficulty', key);
  setupCars();
  if (state !== 'racing' && state !== 'countdown') resetRace();
  document.querySelectorAll('.diff-pill').forEach(b => {
    b.classList.toggle('selected', b.dataset.diff === key);
  });
}

function showMessage(text, dur = 1.6) {
  messageOverride = text;
  messageTimer = dur;
  hudCache.msg = null;
}

// ============================================================
// RACE LIFECYCLE
// ============================================================
function placeCarAt(mesh, s, lateral, yaw) {
  const p = track.sampleAtS(s);
  mesh.position.set(p.x + p.lx * lateral, p.y + 0.03, p.z + p.lz * lateral);
  mesh.rotation.set(0, yaw, 0);
}

function resetRace() {
  raceTime = 0;
  raceClock = 0;
  countdownT = 3.2;
  countdownShown = null;
  finishShown = false;
  messageTimer = 0;
  messageOverride = '';
  currentSection = '';
  paused = false;
  shake = 0;
  collisionCooldown = 0;
  lastGear = '1';
  el.countdown.classList.remove('show');

  const startS = START_S - 26;
  currentSection = sectionFor(startS / track.total);
  const p = track.sampleAtS(startS);
  const yaw = Math.atan2(-p.tx, -p.tz);
  Object.assign(player, {
    x: p.x - p.lx * 1.5, z: p.z - p.lz * 1.5, y: p.y + 0.03, yaw,
    vLong: 0, vLat: 0, steer: 0, s: startS, hint: Math.floor(startS / track.total * track.N),
    offRoad: false, wallContact: false, pitch: 0, roll: 0, bodyPitch: 0, prevVLong: 0,
    slip: 0, gear: '1', rpm01: 0.15, finished: false, finishTime: 0, rank: 4, latAcc: 0,
  });
  if (playerCar) {
    playerCar.position.set(player.x, player.y, player.z);
    playerCar.rotation.set(0, player.yaw, 0);
    const ud = playerCar.userData;
    ud.body.rotation.set(0, 0, 0);
    ud.wheels.forEach(w => { w.spin.rotation.x = 0; w.pivot.rotation.y = 0; });
  }
  ais.forEach((ai, i) => {
    ai.s = AI_GRID[i].s;
    ai.v = 0;
    ai.offset = AI_GRID[i].lat;
    ai.finished = false;
    ai.finishTime = 0;
    const sp = track.sampleAtS(ai.s);
    ai.yaw = Math.atan2(-sp.tx, -sp.tz);
    ai.car.position.set(sp.x + sp.lx * ai.offset, sp.y + 0.03, sp.z + sp.lz * ai.offset);
    ai.car.rotation.set(0, ai.yaw, 0);
  });
  for (const pt of particles) { pt.active = false; pt.sp.visible = false; }
  snapCamera();
  updateHud(true);
}

function startRace() {
  try {
    audio.init();
    resetRace();
    state = 'countdown';
    el.overlay.classList.remove('show');
    el.result.classList.remove('show');
    el.pause.classList.remove('show');
    paused = false;
  } catch (err) {
    state = 'menu';
    showFatal('Could not start the race: ' + (err && err.message ? err.message : err));
  }
}

function togglePause() {
  if (state !== 'racing' && state !== 'countdown') return;
  paused = !paused;
  el.pause.classList.toggle('show', paused);
  if (paused) { input.clearTouch(); }
}

function toggleMute() {
  audio.init();
  const m = audio.toggleMute();
  el.soundBtn.textContent = m ? 'SND OFF' : 'SND';
  el.soundBtn.classList.toggle('off', m);
}

function cycleCamera() {
  camMode = (camMode + 1) % 3;
  const names = ['Chase camera', 'Close camera', 'Bonnet camera'];
  if (state === 'racing' || state === 'countdown') showMessage(names[camMode], 1.2);
}

function resetToRoad() {
  const s = clamp(player.s, START_S - 30, track.finishS - 4);
  const p = track.sampleAtS(s);
  player.x = p.x; player.z = p.z; player.y = p.y + 0.03;
  player.yaw = Math.atan2(-p.tx, -p.tz);
  player.vLong = 0; player.vLat = 0; player.steer = 0;
  player.hint = Math.floor(s / track.total * track.N);
  shake = 0;
  showMessage('Car reset', 1.0);
}

function finishRace() {
  player.finished = true;
  player.finishTime = raceClock;
  state = 'finished';
  const ahead = ais.filter(a => a.finished && a.finishTime <= player.finishTime).length;
  player.rank = 1 + ahead;
  const isBest = !bestTime || raceTime < bestTime;
  if (isBest) {
    bestTime = raceTime;
    storageSet('route2000.best.normandie', String(bestTime));
  }
  const suffix = ['st', 'nd', 'rd', 'th'][Math.min(player.rank - 1, 3)];
  el.resultTitle.textContent = player.rank === 1 ? 'Victory!' : 'Normandie Complete';
  el.resultPos.textContent = `${player.rank}${suffix} place · 4 cars`;
  el.resultTime.textContent = fmtTime(raceTime);
  el.resultBest.textContent = (isBest ? 'New best! ' : 'Best: ') + fmtTime(bestTime);
  const avg = (track.finishS - START_S) / raceTime * 3.6;
  el.resultMsg.textContent = `${playerCfg.name} · Avg ${avg.toFixed(1)} km/h`;
  finishShown = true;
  setTimeout(() => {
    if (state === 'finished') el.result.classList.add('show');
  }, 1300);
}

// ============================================================
// PHYSICS
// ============================================================
function updatePlayer(dt) {
  const cfg = playerCfg;
  const active = state === 'racing';
  const inp = active ? input.get() : ZERO_INPUT;
  const speedAbs = Math.abs(player.vLong);
  const speed01 = clamp(player.vLong / cfg.maxSpeed, 0, 1.05);

  // steering with speed sensitivity
  const maxSteerNow = cfg.maxSteer * (0.50 + 0.50 / (1 + speedAbs * 0.032));
  const steerTarget = inp.steer * maxSteerNow;
  const steerRate = inp.steer !== 0 ? 4.8 : 6.8;
  player.steer += clamp(steerTarget - player.steer, -steerRate * dt, steerRate * dt);

  // throttle / brake
  if (inp.gas) {
    if (player.vLong < -0.5) player.vLong += cfg.brake * dt;
    else {
      const curve = 1 - 0.80 * Math.pow(Math.min(1, speed01), 1.55);
      player.vLong += cfg.accel * curve * dt;
    }
  }
  if (inp.brake) {
    if (player.vLong > 0.4) player.vLong -= cfg.brake * dt;
    else player.vLong = Math.max(-cfg.reverse, player.vLong - cfg.reverse * 2.4 * dt);
  }
  // drag & rolling resistance
  const dragLoss = cfg.drag * player.vLong * Math.abs(player.vLong);
  if (!inp.gas && !inp.brake) {
    const s = Math.sign(player.vLong);
    player.vLong -= s * Math.min(Math.abs(player.vLong), (cfg.rolling + Math.abs(dragLoss)) * dt);
  } else {
    player.vLong -= dragLoss * dt;
  }
  if (inp.handbrake) {
    const s = Math.sign(player.vLong);
    player.vLong -= s * Math.min(Math.abs(player.vLong), 5.5 * dt);
  }
  player.vLong = clamp(player.vLong, -cfg.reverse * 1.6, cfg.maxSpeed * 1.01);

  // yaw dynamics (grip-limited bicycle model)
  let yawRate = 0;
  if (speedAbs > 0.25) {
    const desired = (player.vLong / cfg.wheelbase) * Math.tan(player.steer);
    const gripAccel = cfg.grip * (inp.handbrake ? 0.62 : 1) * (player.offRoad ? 0.7 : 1);
    const maxYaw = gripAccel / Math.max(4, speedAbs);
    yawRate = clamp(desired, -maxYaw, maxYaw);
    if (inp.handbrake) yawRate += player.steer * 1.0 * Math.sign(player.vLong) * clamp(speedAbs / 14, 0, 1);
  }
  const dpsi = yawRate * dt;
  player.yaw += dpsi;

  // lateral slip
  player.vLat += player.vLong * dpsi;
  const latGrip = (inp.handbrake ? 2.9 : cfg.grip) * (player.offRoad ? 0.62 : 1);
  const latRate = inp.handbrake ? 2.2 : 9.0;
  let dLat = -player.vLat * Math.min(1, latRate * dt);
  const maxLat = latGrip * dt;
  dLat = clamp(dLat, -maxLat, maxLat);
  player.vLat = clamp(player.vLat + dLat, -24, 24);
  // gentle straight-line stability assist
  if (Math.abs(player.steer) < 0.05 && Math.abs(player.vLat) > 0.15) {
    player.vLat *= Math.exp(-1.6 * dt);
  }

  // move in world
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
  player.x += (fx * player.vLong + rx * player.vLat) * dt;
  player.z += (fz * player.vLong + rz * player.vLat) * dt;

  // road query
  const info = track.infoAt(player.x, player.z, player.hint);
  player.hint = info.index;
  player.s = info.s;
  player.lateral = info.lateral;
  const limit = ROAD_HALF + SHOULDER + 0.35;
  if (info.dist > limit) {
    const over = info.dist - limit;
    const dir = Math.sign(info.lateral) || 1;
    player.x -= info.lx * dir * over;
    player.z -= info.lz * dir * over;
    const intoWall = dir > 0 ? Math.max(0, -player.vLat) : Math.max(0, player.vLat);
    if (dir > 0 && player.vLat < 0) player.vLat = 0;
    if (dir < 0 && player.vLat > 0) player.vLat = 0;
    if (!player.wallContact && intoWall > 4) {
      player.vLong *= 0.9;
      shake = Math.max(shake, Math.min(0.55, intoWall * 0.03));
      if (audio.thump) audio.thump(Math.min(1, intoWall / 16));
    }
    player.wallContact = true;
    player.vLong *= Math.exp(-0.7 * dt);
  } else {
    player.wallContact = false;
  }
  player.offRoad = info.dist > ROAD_HALF + 0.45;
  if (player.offRoad && info.dist <= limit) player.vLong *= Math.exp(-0.14 * dt);

  // ground height + slope pitch
  const onRoad = info.dist <= ROAD_HALF + 0.35;
  const yTarget = onRoad ? info.p.y + 0.03 : track.groundY(player.x, player.z, player.hint) + 0.01;
  player.y = damp(player.y, yTarget, 12, dt);
  const ahead = track.groundY(player.x + fx * 1.6, player.z + fz * 1.6, player.hint);
  const behind = track.groundY(player.x - fx * 1.6, player.z - fz * 1.6, player.hint);
  player.pitch = damp(player.pitch, Math.atan2(ahead - behind, 3.2), 7, dt);

  // body roll / pitch
  const longAcc = (player.vLong - player.prevVLong) / Math.max(dt, 0.0001);
  player.prevVLong = player.vLong;
  const latAcc = player.vLong * yawRate;
  player.roll = damp(player.roll, clamp(-latAcc * 0.0075, -0.08, 0.08), 6, dt);
  player.bodyPitch = damp(player.bodyPitch, clamp(longAcc * 0.004, -0.045, 0.045), 6, dt);
  player.slip = clamp(Math.abs(player.vLat) / 9, 0, 1);
  player.latAcc = latAcc;

  // apply visuals
  playerCar.position.set(player.x, player.y, player.z);
  playerCar.rotation.set(player.pitch, player.yaw, 0);
  const ud = playerCar.userData;
  ud.body.rotation.z = player.roll;
  ud.body.rotation.x = player.bodyPitch;
  const spin = (player.vLong / cfg.wheelRadius) * dt;
  for (const w of ud.wheels) {
    w.spin.rotation.x -= spin;
    if (w.front) w.pivot.rotation.y = player.steer;
  }

  // particles: tyre smoke & dust
  emitTimer -= dt;
  if (emitTimer <= 0 && active && Math.abs(player.vLong) > 5) {
    const drifting = player.slip > 0.3 || (inp.handbrake && Math.abs(player.vLong) > 6);
    if (drifting || player.offRoad) {
      emitTimer = player.offRoad ? 0.035 : 0.05;
      const backX = player.x - fx * 1.25, backZ = player.z - fz * 1.25;
      const side = Math.random() < 0.5 ? -0.72 : 0.72;
      const px = backX + rx * side, pz = backZ + rz * side;
      emitParticle(px, player.y + 0.15, pz, player.offRoad ? 0xb7a37c : 0xd8d8d8, player.offRoad ? 0.9 : 0.7, player.offRoad ? 0.8 : 0.65);
    } else emitTimer = 0.05;
  }
}

function updateAI(dt) {
  const racing = state === 'racing' || state === 'finished';
  for (let i = 0; i < ais.length; i++) {
    const ai = ais[i];
    if (!racing) continue;
    const idx = clamp(Math.round(ai.s / track.total * track.N), 0, track.N);
    let target = ai.lim[idx];
    if (ai.finished || ai.s > track.finishS) target = 0;
    // gentle rubber band keeps the pack together
    if (state === 'racing' && !ai.finished) {
      const gap = ai.s - player.s;
      if (gap > 55) target *= 0.94;
      else if (gap < -55) target *= 1.05;
    }
    // avoid the car directly ahead
    let shift = 0;
    for (let j = 0; j < ais.length; j++) {
      if (i === j) continue;
      const other = ais[j];
      const ahead = other.s - ai.s;
      if (ahead > 0.5 && ahead < 9.5) {
        const dOff = other.offset - ai.offset;
        if (Math.abs(dOff) < 2.4) {
          const k = 1 - ahead / 9.5;
          target *= 1 - 0.45 * k;
          shift -= (dOff >= 0 ? 1 : -1) * (2.4 - Math.abs(dOff)) * (0.5 + k * 0.6);
        }
      }
    }
    ai.avoid = damp(ai.avoid, clamp(shift, -2.6, 2.6), 2.5, dt);
    const accel = 7.2 + difficulty.aLat * 0.35;
    const decel = 11 + difficulty.aLat;
    if (ai.v < target) ai.v = Math.min(target, ai.v + accel * dt);
    else ai.v = Math.max(target, ai.v - decel * dt);
    ai.v = Math.max(0, ai.v);
    ai.s = Math.min(track.total - 3, ai.s + ai.v * dt);
    if (!ai.finished && ai.s >= track.finishS) {
      ai.finished = true;
      ai.finishTime = raceClock;
    }
    const offTarget = clamp(ai.baseOffset + Math.sin(ai.s * 0.013 + ai.phase) * 1.0 + ai.avoid, -ROAD_HALF + 2.0, ROAD_HALF - 2.0);
    ai.offset = damp(ai.offset, offTarget, 1.6, dt);
    const p = track.sampleAtS(ai.s);
    const yaw = Math.atan2(-p.tx, -p.tz);
    const pitch = Math.asin(clamp(p.ty, -0.3, 0.3));
    ai.yaw = yaw;
    ai.car.position.set(p.x + p.lx * ai.offset, p.y + 0.03, p.z + p.lz * ai.offset);
    ai.car.rotation.set(pitch, yaw, 0);
    const p2 = track.sampleAtS(ai.s + 4);
    let dyaw = Math.atan2(-p2.tx, -p2.tz) - yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const steer = clamp(dyaw * 1.5, -0.45, 0.45);
    ai.wheelSpin -= (ai.v / ai.cfg.wheelRadius) * dt;
    const ud = ai.car.userData;
    for (const w of ud.wheels) {
      w.spin.rotation.x = ai.wheelSpin;
      if (w.front) w.pivot.rotation.y = steer;
    }
    // slight body roll from cornering
    const curv = track.samples[idx].curv;
    ud.body.rotation.z = damp(ud.body.rotation.z, clamp(curv * ai.v * ai.v * 0.0016, -0.06, 0.06), 4, dt);
  }
}

function carCircles(x, z, yaw, cfg) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const off = cfg.length * 0.23;
  const r = cfg.width * 0.5 + 0.05;
  return [
    { x: x + fx * off, z: z + fz * off, r },
    { x: x - fx * off, z: z - fz * off, r },
  ];
}

function collidePlayerAI() {
  if (state !== 'racing') return;
  const pC = carCircles(player.x, player.z, player.yaw, playerCfg);
  for (const ai of ais) {
    if (Math.abs(ai.s - player.s) > 14) continue;
    const aC = carCircles(ai.car.position.x, ai.car.position.z, ai.yaw, ai.cfg);
    let best = null;
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 2; j++) {
        const dx = pC[i].x - aC[j].x, dz = pC[i].z - aC[j].z;
        const d2 = dx * dx + dz * dz;
        const rr = pC[i].r + aC[j].r;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 0.001;
          const overlap = rr - d;
          if (!best || overlap > best.overlap) {
            best = {
              overlap, nx: dx / d, nz: dz / d,
              cx: (pC[i].x + aC[j].x) / 2, cz: (pC[i].z + aC[j].z) / 2,
            };
          }
        }
      }
    }
    if (!best) continue;
    const sep = best.overlap * 0.7;
    player.x += best.nx * sep;
    player.z += best.nz * sep;
    const afx = -Math.sin(ai.yaw), afz = -Math.cos(ai.yaw);
    const alx = -Math.cos(ai.yaw), alz = Math.sin(ai.yaw);
    // push the AI car in its track coordinates
    ai.s = clamp(ai.s - (best.nx * afx + best.nz * afz) * best.overlap * 0.45, 0, track.total - 3);
    ai.offset = clamp(ai.offset - (best.nx * alx + best.nz * alz) * best.overlap * 0.6, -ROAD_HALF + 1.8, ROAD_HALF - 1.8);
    // impulse exchange
    const pfx = -Math.sin(player.yaw), pfz = -Math.cos(player.yaw);
    const prx = Math.cos(player.yaw), prz = -Math.sin(player.yaw);
    let pvx = pfx * player.vLong + prx * player.vLat;
    let pvz = pfz * player.vLong + prz * player.vLat;
    const avx = afx * ai.v, avz = afz * ai.v;
    const rel = (pvx - avx) * best.nx + (pvz - avz) * best.nz;
    if (rel < 0) {
      const j = -(1 + 0.16) * rel * 0.55;
      pvx += best.nx * j; pvz += best.nz * j;
      player.vLong = pvx * pfx + pvz * pfz;
      player.vLat = (pvx * prx + pvz * prz) * 0.82;
      ai.v = Math.max(0, ai.v - j * (best.nx * afx + best.nz * afz) * 0.85);
      const impact = Math.min(1, -rel / 15);
      if (collisionCooldown <= 0 && impact > 0.05) {
        collisionCooldown = 0.22;
        shake = Math.max(shake, 0.2 + impact * 0.5);
        if (audio.thump) audio.thump(impact);
        for (let k = 0; k < 3; k++) {
          emitParticle(best.cx, 0.5, best.cz, 0xdedbd2, 0.5 + impact * 0.5, 0.45);
        }
      }
    } else {
      player.vLat *= 0.985;
    }
  }
}

function updateRanking() {
  const ahead = ais.filter(a => (a.finished && !player.finished) || a.s > player.s).length;
  player.rank = clamp(1 + ahead, 1, 4);
}

// ============================================================
// CAMERA
// ============================================================
function computeCamera(dt, snap) {
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  const speedK = clamp(Math.abs(player.vLong) / playerCfg.maxSpeed, 0, 1);
  let targetPos, targetLook, fov;

  if (camMode === 2) {
    // bonnet cam: transform a local offset by the car matrix
    const localPos = new THREE.Vector3(0, 1.12, 0.22);
    const localLook = new THREE.Vector3(0, 0.95, -24);
    playerCar.updateMatrixWorld();
    targetPos = localPos.applyMatrix4(playerCar.matrixWorld);
    targetLook = localLook.applyMatrix4(playerCar.matrixWorld);
    fov = 64 + speedK * 6;
    camPos.copy(targetPos);
    camLook.copy(targetLook);
  } else {
    const close = camMode === 1;
    const dist = (close ? 4.9 : 7.3) + speedK * (close ? 0.7 : 1.4);
    const height = (close ? 2.0 : 2.9) + speedK * 0.2;
    const lookSide = player.steer * 4.0;
    targetPos = new THREE.Vector3(player.x - fx * dist, player.y + height, player.z - fz * dist);
    targetLook = new THREE.Vector3(
      player.x + fx * (close ? 6.5 : 5.6) - Math.cos(player.yaw) * lookSide,
      player.y + (close ? 0.85 : 0.95),
      player.z + fz * (close ? 6.5 : 5.6) + Math.sin(player.yaw) * lookSide
    );
    fov = 56 + speedK * 10;
    if (snap) {
      camPos.copy(targetPos); camLook.copy(targetLook);
    } else {
      camPos.x = damp(camPos.x, targetPos.x, 5.5, dt);
      camPos.y = damp(camPos.y, targetPos.y, 4.5, dt);
      camPos.z = damp(camPos.z, targetPos.z, 5.5, dt);
      camLook.x = damp(camLook.x, targetLook.x, 7, dt);
      camLook.y = damp(camLook.y, targetLook.y, 7, dt);
      camLook.z = damp(camLook.z, targetLook.z, 7, dt);
    }
    // keep above ground
    const gy = track.groundY(camPos.x, camPos.z, player.hint) + 0.7;
    if (camPos.y < gy) camPos.y = gy;
  }

  camFov = damp(camFov, fov, 3, dt);
  if (Math.abs(camera.fov - camFov) > 0.02) {
    camera.fov = camFov;
    camera.updateProjectionMatrix();
  }
  camera.position.copy(camPos);
  if (shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake * 0.7;
    camera.position.z += (Math.random() - 0.5) * shake;
  }
  camera.lookAt(camLook);
}
function snapCamera() { computeCamera(0.016, true); }

// ============================================================
// HUD / MINIMAP
// ============================================================
const mm = el.minimap;
const mctx = mm.getContext('2d');
const mmBounds = (() => {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of track.samples) {
    if (s.p.x < minX) minX = s.p.x; if (s.p.x > maxX) maxX = s.p.x;
    if (s.p.z < minZ) minZ = s.p.z; if (s.p.z > maxZ) maxZ = s.p.z;
  }
  return { minX: minX - 30, maxX: maxX + 30, minZ: minZ - 30, maxZ: maxZ + 30 };
})();
function mmPoint(x, z) {
  const w = mm.width, h = mm.height, pad = 12;
  const sx = (w - pad * 2) / (mmBounds.maxX - mmBounds.minX);
  const sz = (h - pad * 2) / (mmBounds.maxZ - mmBounds.minZ);
  const sc = Math.min(sx, sz);
  const ox = (w - (mmBounds.maxX - mmBounds.minX) * sc) / 2;
  const oy = (h - (mmBounds.maxZ - mmBounds.minZ) * sc) / 2;
  return { x: ox + (x - mmBounds.minX) * sc, y: oy + (z - mmBounds.minZ) * sc };
}
function drawMinimap() {
  const w = mm.width, h = mm.height;
  mctx.clearRect(0, 0, w, h);
  mctx.lineJoin = 'round'; mctx.lineCap = 'round';
  // road
  mctx.strokeStyle = 'rgba(20,24,18,0.75)'; mctx.lineWidth = 6;
  mctx.beginPath();
  track.samples.forEach((s, i) => { const p = mmPoint(s.p.x, s.p.z); i ? mctx.lineTo(p.x, p.y) : mctx.moveTo(p.x, p.y); });
  mctx.stroke();
  mctx.strokeStyle = '#e6dcba'; mctx.lineWidth = 3;
  mctx.beginPath();
  track.samples.forEach((s, i) => { const p = mmPoint(s.p.x, s.p.z); i ? mctx.lineTo(p.x, p.y) : mctx.moveTo(p.x, p.y); });
  mctx.stroke();
  // start & finish
  const ps = mmPoint(track.samples[Math.round(START_S / track.total * track.N)].p.x, track.samples[Math.round(START_S / track.total * track.N)].p.z);
  mctx.fillStyle = '#8fe08f'; mctx.beginPath(); mctx.arc(ps.x, ps.y, 3.5, 0, Math.PI * 2); mctx.fill();
  const pe = mmPoint(track.samples[Math.round(track.finishS / track.total * track.N)].p.x, track.samples[Math.round(track.finishS / track.total * track.N)].p.z);
  mctx.fillStyle = '#ffffff'; mctx.fillRect(pe.x - 3, pe.y - 3, 6, 6);
  // AI dots
  for (const ai of ais) {
    const p = mmPoint(ai.car.position.x, ai.car.position.z);
    mctx.fillStyle = '#' + ai.cfg.color.toString(16).padStart(6, '0');
    mctx.strokeStyle = '#10140f'; mctx.lineWidth = 1.5;
    mctx.beginPath(); mctx.arc(p.x, p.y, 4, 0, Math.PI * 2); mctx.fill(); mctx.stroke();
  }
  // player arrow
  const p = mmPoint(player.x, player.z);
  mctx.save();
  mctx.translate(p.x, p.y);
  mctx.rotate(-player.yaw);
  mctx.fillStyle = '#ff5a45'; mctx.strokeStyle = '#ffffff'; mctx.lineWidth = 1.5;
  mctx.beginPath();
  mctx.moveTo(0, -6.5); mctx.lineTo(4.5, 5); mctx.lineTo(0, 2.8); mctx.lineTo(-4.5, 5);
  mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
}

const hudCache = {};
function setText(node, key, value) {
  if (hudCache[key] !== value) { hudCache[key] = value; node.textContent = value; }
}
function updateHud(force = false) {
  const kmh = Math.round(Math.abs(player.vLong) * 3.6);
  setText(el.speedValue, 'speed', String(kmh));
  setText(el.gearValue, 'gear', player.gear);
  setText(el.time, 'time', fmtTime(raceTime));
  setText(el.best, 'best', bestTime ? fmtTime(bestTime) : '--:--');
  setText(el.pos, 'pos', `P${player.rank} / 4`);
  const rpmPct = Math.round(clamp(player.rpm01, 0, 1) * 100);
  if (force || hudCache.rpm !== rpmPct) {
    hudCache.rpm = rpmPct;
    el.rpmFill.style.width = rpmPct + '%';
    el.rpmFill.classList.toggle('hot', rpmPct > 78);
  }
  const prog = clamp((player.s - START_S) / (track.finishS - START_S), 0, 1);
  const progPct = Math.round(prog * 1000) / 10;
  if (force || hudCache.prog !== progPct) {
    hudCache.prog = progPct;
    el.progressFill.style.width = progPct + '%';
  }
  if (messageTimer > 0) messageTimer -= 1 / 60;
  let msg = player.offRoad && state === 'racing' ? 'OFF ROAD' : currentSection;
  if (messageTimer > 0 && messageOverride) msg = messageOverride;
  if (hudCache.msg !== msg) { hudCache.msg = msg; el.message.textContent = msg; }
  el.message.classList.toggle('warn', player.offRoad && state === 'racing');
}

function sectionFor(t) {
  if (t < 0.21) return 'Forêt de Normandie';
  if (t < 0.35) return 'Campagne';
  if (t < 0.51) return 'Village';
  if (t < 0.70) return 'Collines';
  if (t < 0.985) return 'Gorges';
  return 'Arrivée';
}

// ============================================================
// MAIN LOOP
// ============================================================
let lastTs = 0;
let menuAngle = 0.85;
function updateSun() {
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  sun.position.set(player.x + sunDir.x * 190, player.y + sunDir.y * 190 + 20, player.z + sunDir.z * 190);
  sun.target.position.set(player.x + fx * 15, player.y, player.z + fz * 15);
  sun.target.updateMatrixWorld();
}

function simulate(dt, ts) {
  if (state === 'countdown') {
    countdownT -= dt;
    const n = Math.ceil(countdownT);
    if (n !== countdownShown && n > 0) {
      countdownShown = n;
      el.countdown.textContent = String(n);
      el.countdown.classList.remove('pop');
      void el.countdown.offsetWidth;
      el.countdown.classList.add('show', 'pop');
    }
    const inp = input.get();
    player.rpm01 = 0.14 + (inp.gas ? 0.55 : 0) + Math.sin(ts * 0.02) * 0.015;
    player.gear = '1';
    if (countdownT <= 0) {
      state = 'racing';
      raceTime = 0;
      raceClock = 0;
      const touchDevice = window.matchMedia('(pointer: coarse)').matches;
      showMessage(touchDevice ? 'Hold A to accelerate' : 'Hold W / \u2191 to accelerate', 2.6);
      el.countdown.textContent = 'GO!';
      el.countdown.classList.remove('pop');
      void el.countdown.offsetWidth;
      el.countdown.classList.add('show', 'pop');
      setTimeout(() => el.countdown.classList.remove('show'), 900);
    }
  }

  if (collisionCooldown > 0) collisionCooldown -= dt;
  if (state === 'racing' || state === 'finished') {
    if (state === 'racing') { raceTime += dt; raceClock += dt; }
    else raceClock += dt;
    updatePlayer(dt);
    updateAI(dt);
    collidePlayerAI();
    updateParticles(dt);

    // gear + rpm
    const speed01 = clamp(player.vLong / playerCfg.maxSpeed, 0, 1.05);
    const bounds = [0.20, 0.39, 0.59, 0.80, 1.05];
    const inp = input.get();
    if (player.vLong < -0.4) {
      player.gear = 'R';
      player.rpm01 = clamp(0.2 + Math.abs(player.vLong) / playerCfg.reverse * 0.6, 0, 1);
    } else {
      let g = 0;
      while (g < 4 && speed01 > bounds[g]) g++;
      const lo = g === 0 ? 0 : bounds[g - 1];
      const frac = clamp((speed01 - lo) / (bounds[g] - lo), 0, 1);
      player.rpm01 = 0.28 + frac * 0.68;
      if (speed01 < 0.012) player.rpm01 = 0.16 + (inp.gas ? 0.5 : 0);
      player.gear = String(g + 1);
    }
    if (state === 'racing' && player.gear !== lastGear) {
      lastGear = player.gear;
      if (audio.shift) audio.shift();
    }
    if (state === 'racing') {
      updateRanking();
      if (!player.finished && player.s >= track.finishS) finishRace();
      const sec = sectionFor(player.s / track.total);
      if (sec !== currentSection) {
        currentSection = sec;
        showMessage(sec, 1.6);
      }
    }
    computeCamera(dt, false);
    updateSun();
    const sp01 = clamp(Math.abs(player.vLong) / playerCfg.maxSpeed, 0, 1);
    const skid = state === 'racing'
      ? clamp((player.slip - 0.15) * 1.4 + (inp.handbrake && Math.abs(player.vLong) > 4 ? 0.6 : 0), 0, 1)
      : 0;
    audio.update(dt, {
      rpm01: player.rpm01,
      throttle: state === 'racing' && inp.gas ? 1 : 0,
      speed01: sp01, skid, active: state === 'racing',
      offRoad: player.offRoad && state === 'racing',
    });
  } else if (state === 'countdown') {
    computeCamera(dt, false);
    updateSun();
    audio.update(dt, { rpm01: player.rpm01, throttle: input.get().gas ? 1 : 0, speed01: 0, skid: 0, active: true, offRoad: false });
  } else {
    // menu idle: slow orbit around the car (front 3/4 start)
    const t = menuAngle + ts * 0.00012;
    const cx = player.x + Math.cos(t) * 9.6, cz = player.z - Math.sin(t) * 9.6;
    camPos.x = damp(camPos.x, cx, 2, dt);
    camPos.y = damp(camPos.y, player.y + 2.35, 2, dt);
    camPos.z = damp(camPos.z, cz, 2, dt);
    camLook.x = damp(camLook.x, player.x, 3, dt);
    camLook.y = damp(camLook.y, player.y + 0.72, 3, dt);
    camLook.z = damp(camLook.z, player.z, 3, dt);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    camFov = damp(camFov, 42, 2, dt);
    camera.fov = camFov; camera.updateProjectionMatrix();
    sun.position.set(player.x + sunDir.x * 190, player.y + sunDir.y * 190 + 20, player.z + sunDir.z * 190);
    sun.target.position.set(player.x, player.y, player.z);
    sun.target.updateMatrixWorld();
    audio.update(dt, { rpm01: 0.15, throttle: 0, speed01: 0, skid: 0, active: false, offRoad: false });
  }
  shake = Math.max(0, shake - dt * 2.2);
}

const appEl = document.getElementById('app');
let overlayOpenCache = null;
function frame(ts) {
  requestAnimationFrame(frame);
  const rawDt = Math.min(0.12, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  if (!paused) {
    const steps = Math.max(1, Math.ceil(rawDt / 0.033));
    const dt = rawDt / steps;
    for (let i = 0; i < steps; i++) simulate(dt, ts);
  }
  if (!LOW_FX) sky.position.copy(camera.position);
  updateHud();
  drawMinimap();
  renderer.render(scene, camera);
  const overlayOpen = !!document.querySelector('.overlay.show');
  if (overlayOpen !== overlayOpenCache) {
    overlayOpenCache = overlayOpen;
    appEl.classList.toggle('overlay-open', overlayOpen);
  }
}

// ============================================================
// EVENTS / INIT
// ============================================================
el.startBtn.addEventListener('click', startRace);
document.querySelectorAll('.diff-pill').forEach(b => {
  b.addEventListener('click', () => setDifficulty(b.dataset.diff));
});
el.againBtn.addEventListener('click', () => { el.result.classList.remove('show'); startRace(); });
el.garageBtn.addEventListener('click', () => {
  el.result.classList.remove('show');
  state = 'menu';
  resetRace();
  el.overlay.classList.add('show');
  buildMenu();
});
el.resumeBtn.addEventListener('click', () => { paused = false; el.pause.classList.remove('show'); });
el.restartBtn.addEventListener('click', () => { paused = false; el.pause.classList.remove('show'); startRace(); });
el.quitBtn.addEventListener('click', () => {
  paused = false; el.pause.classList.remove('show');
  state = 'menu';
  resetRace();
  el.overlay.classList.add('show');
  buildMenu();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// init
setupCars();
buildMenu();
el.carName.textContent = playerCfg.name;
resetRace();
el.overlay.classList.add('show');
requestAnimationFrame(frame);

// small hook for automated testing / debugging
window.__route = {
  player, track, get playerCar() { return playerCar; }, get camera() { return camera; },
  get state() { return state; }, get raceTime() { return raceTime; },
  get ais() { return ais; }, startRace, resetRace, LOW_FX, input, audio, get camMode() { return camMode; },
  setMenuAngle(a) { menuAngle = a; },
  skipCountdown() { if (state === 'countdown') countdownT = 0.001; },
  step(n = 1, draw = true) {
    for (let i = 0; i < n; i++) simulate(1 / 60, performance.now());
    if (draw) { updateHud(); drawMinimap(); }
  },
  renderer,
};
