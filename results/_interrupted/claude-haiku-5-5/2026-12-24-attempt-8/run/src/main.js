// Route 2000 — entry point: renderer, menu, race loop, HUD, input, storage.
import * as THREE from 'three';
import { SAMPLE_POINTS, SAMPLE_TANG, SAMPLE_NORM, ROAD_HALF, routePoint, routeTangent, roadHeightAt, nearest, groundHeight, sectionAt, regionAt, ROUTE_LENGTH, SECTIONS } from './track.js';
import { buildWorld } from './scenery.js';
import { CAR_LIST, buildCar, carStats } from './cars.js';
import { makeState, specFromStats, step, carContact } from './physics.js';
import * as AU from './audio.js';

// ---------- storage ----------
const store = {
  get(k, d) { try { const v = window.localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { window.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* blocked */ } },
};
const saved = store.get('route2000', { best: null, diff: 'club', car: 'bellezza' });

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const toast = (msg) => { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._h); toast._h = setTimeout(() => t.classList.remove('show'), 2200); };
window.addEventListener('error', (e) => { try { toast('Error: ' + (e.message || 'unknown')); } catch (_) {} });

// ---------- quality ----------
const params = new URLSearchParams(location.search);
let lowFx = params.has('lowfx');
const hq = params.has('hq');
let pr = Math.min(window.devicePixelRatio || 1, hq ? 2 : 1.5);
if (params.get('pr')) pr = parseFloat(params.get('pr')) || pr;

// ---------- renderer ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: !lowFx, powerPreference: 'high-performance' });
} catch (e) {
  $('fatal').classList.remove('hidden');
  throw e;
}
const gl = renderer.getContext();
const dbg = gl.getExtension('WEBGL_debug_renderer_info');
const rendererName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
if (/swiftshader|llvmpipe|software/i.test(rendererName)) lowFx = true;
renderer.setPixelRatio(lowFx ? 1 : pr);
renderer.shadowMap.enabled = !lowFx;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa8d8f0);
scene.fog = new THREE.Fog(0xbfe0f2, 300, 2200);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 4000);

// Lights
const hemi = new THREE.HemisphereLight(0xdff0ff, 0x4a6a3a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff3d6, 1.5);
sun.position.set(-120, 220, 90);
sun.castShadow = !lowFx;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -120; sun.shadow.camera.right = 120;
sun.shadow.camera.top = 120; sun.shadow.camera.bottom = -120;
sun.shadow.camera.far = 600;
scene.add(sun);
scene.add(sun.target);

// World
const world = buildWorld(scene);
// Make sure shadows are cast/received on scenery
scene.traverse((o) => { if (o.isMesh) { o.castShadow = !lowFx && o.userData.noShadow !== true; o.receiveShadow = !lowFx; } });

// ---------- state ----------
let view = 'menu';
let mode = null;   // 'race'
let diffKey = saved.diff || 'club';
let carId = saved.car || 'bellezza';
const DIFFS = {
  rookie: { power: 0.92, aiPace: 0.82, aiErr: 0.06, label: 'ROOKIE' },
  club: { power: 1.0, aiPace: 0.92, aiErr: 0.1, label: 'CLUB' },
  pro: { power: 1.05, aiPace: 1.0, aiErr: 0.14, label: 'PRO' },
};
let camMode = 'chase';
let player = null, playerMesh = null, playerSpec = null;
const aiList = [];
let raceState = 'idle'; // idle | countdown | running | finished
let countdownT = 0;
let raceT = 0;
let paused = false;
let finishT = null;
let placed = 0;
let camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camInit = false;
let finishView = false;
let camLean = 0, fovCur = 60;
let touchInput = { steer: 0, throttle: 0, brake: 0, handbrake: false };
const keys = new Set();
let resultsPlaced = 0;

// ---------- car meshes ----------
const carCache = new Map();
function makeCarMesh(id, color) {
  const built = buildCar(id);
  return built;
}
function clearCarMesh(obj) { if (obj) scene.remove(obj.group); }
function placeCarMesh(sel) {
  if (playerMesh) scene.remove(playerMesh.group);
  playerMesh = makeCarMesh(sel);
  playerMesh.group.traverse((o) => { if (o.isMesh) { o.castShadow = !lowFx; o.receiveShadow = !lowFx; } });
  scene.add(playerMesh.group);
}

// ---------- menu ----------
function buildMenu() {
  const wrap = $('carCards');
  wrap.innerHTML = '';
  CAR_LIST.forEach((c) => {
    const card = document.createElement('div');
    card.className = 'card' + (c.id === carId ? ' sel' : '');
    card.dataset.id = c.id;
    card.innerHTML = `<div class="sw" style="background:#${c.color.toString(16).padStart(6, '0')}"></div><b>${c.name}</b><small>${c.tag}</small>`;
    card.onclick = () => { carId = c.id; saved.car = carId; store.set('route2000', saved); buildMenu(); showCarInfo(); previewCar(); AU.resume(); };
    wrap.appendChild(card);
  });
  document.querySelectorAll('#diffPills button').forEach((b) => {
    b.classList.toggle('sel', b.dataset.d === diffKey);
    b.onclick = () => { diffKey = b.dataset.d; saved.diff = diffKey; store.set('route2000', saved); buildMenu(); };
  });
  const bestEl = $('bestTime');
  bestEl.textContent = saved.best ? fmtTime(saved.best) : '--';
  showCarInfo();
}
function showCarInfo() {
  const c = carStats(carId);
  const bar = (v) => `<span class="bar"><i style="width:${Math.round(v * 100)}%"></i></span>`;
  $('carInfo').innerHTML = `<b>${c.name}</b> — ${c.desc}<br>` +
    `Top speed ${bar(c.top)} · Acceleration ${bar(c.accel)} · Grip ${bar(c.grip)}`;
}
function previewCar() {
  if (view === 'menu') placeCarMesh(carId);
}

// ---------- utils ----------
function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

// ---------- race setup ----------
const START = { x: SAMPLE_POINTS[0].x, z: SAMPLE_POINTS[0].z };
function startRace() {
  AU.initAudio(); AU.resume();
  view = 'race';
  $('menu').classList.add('hidden');
  $('results').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('touch').classList.toggle('on', isTouch());
  const spec0 = carStats(carId);
  playerSpec = specFromStats(spec0);
  placeCarMesh(carId);
  // Build AI cars
  aiList.forEach((a) => scene.remove(a.mesh.group));
  aiList.length = 0;
  const aiIds = CAR_LIST.filter((c) => c.id !== carId).slice(0, 4);
  const ds = DIFFS[diffKey];
  aiIds.forEach((c, k) => {
    const mesh = buildCar(c.id);
    scene.add(mesh.group);
    const stats = c;
    const spec = specFromStats(stats);
    const offset = (k - 1.5) * 3.2;
    const s0 = 0.0;
    const pt = routePoint(0.0005);
    const st = makeState(START.x + SAMPLE_NORM[0].x * offset - SAMPLE_TANG[0].x * (6 + k * 6), START.z + SAMPLE_NORM[0].z * offset - SAMPLE_TANG[0].z * (6 + k * 6), 0);
    st.heading = Math.atan2(SAMPLE_TANG[0].x, SAMPLE_TANG[0].z);
    aiList.push({ mesh, spec, st, stats, lane: offset, pace: (0.82 + k * 0.03) * ds.aiPace, err: ds.aiErr, side: 0, phase: Math.random() * 6, finished: false, finishT: null, id: c.id, name: c.name, color: c.color, lap: 0, progress: 0, aiSteer: 0 });
  });
  // player
  const ps = makeState(START.x, START.z, Math.atan2(SAMPLE_TANG[0].x, SAMPLE_TANG[0].z));
  ps.x = START.x - SAMPLE_TANG[0].x * 4; ps.z = START.z - SAMPLE_TANG[0].z * 4;
  ps.heading = Math.atan2(SAMPLE_TANG[0].x, SAMPLE_TANG[0].z);
  player = ps;
  player.finished = false;
  raceT = 0; finishT = null; finishView = false; camInit = false; camLean = 0;
  raceState = 'countdown'; countdownT = 3.9;
  AU.playChime(440, 0.15);
  $('countdown').textContent = '';
  // Hide touch until race
  placeCamInitial();
  updateHUDStatic();
  toast(`${carStats(carId).name} · ${DIFFS[diffKey].label}`);
}
function placeCamInitial() {
  const ch = playerMesh.group;
  ch.position.set(player.x, player.y, player.z);
  ch.rotation.y = player.heading;
}

// ---------- AI driving ----------
function aiControl(a, dt) {
  // Follow the route with a lane offset; target at lookahead along the spline
  const st = a.st;
  const n = nearest(st.x, st.z, st.hint);
  const look = Math.max(14, Math.min(40, Math.abs(st.speed) * 1.6));
  const ti = Math.min(SAMPLE_POINTS.length - 1, n.idx + Math.floor(look / 1.2));
  const tp = SAMPLE_POINTS[ti], tn = SAMPLE_NORM[ti];
  // avoidance: steer away from nearby cars
  let avoid = 0;
  const others = [player, ...aiList.map((b) => b.st)].filter((o) => o && o !== st);
  for (const o of others) {
    const dx = o.x - st.x, dz = o.z - st.z;
    const d = Math.hypot(dx, dz);
    if (d < 9 && d > 0.1) {
      // local right/left: dot with right vector
      const fwdX = Math.sin(st.heading), fwdZ = Math.cos(st.heading);
      const ahead = dx * fwdX + dz * fwdZ;
      const side = dx * fwdZ - dz * fwdX;
      if (ahead > 0 && ahead < 9) avoid += -Math.sign(side || 1) * (9 - d) * 0.05;
    }
  }
  const laneTarget = a.lane + Math.sin(raceT * 0.6 + a.phase) * 0.8 * (1 - a.err * 0) + avoid * 6;
  const tx = tp.x + tn.x * laneTarget, tz = tp.z + tn.z * laneTarget;
  const dx = tx - st.x, dz = tz - st.z;
  const desired = Math.atan2(dx, dz);
  let diff = desired - st.heading;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  // Corner speed: look at curvature ahead
  const tang1 = SAMPLE_TANG[ti], tang0 = SAMPLE_TANG[n.idx];
  const curv = 1 - Math.max(-1, Math.min(1, tang0.x * tang1.x + tang0.z * tang1.z));
  const kmh = Math.abs(st.speed) * 3.6;
  const targetKmh = (a.spec.maxSpeed * 3.6) * a.pace * (1 - curv * 2.4) * (1 - Math.abs(steer) * 0.1);
  let throttle = 0, brake = 0;
  if (kmh < targetKmh - 3) throttle = 1; else if (kmh > targetKmh + 4) brake = 0.8;
  if (throttle && Math.abs(steer) > 0.85) throttle = 0.6;
  return { throttle, brake, steer, handbrake: false };
}

// ---------- update ----------
const clock = new THREE.Clock();
let lastT = 0;
let simTime = 0;

function readInput() {
  const k = keys;
  const left = k.has('ArrowLeft') || k.has('KeyA') || touchInput.left;
  const right = k.has('ArrowRight') || k.has('KeyD') || touchInput.right;
  let steer = (right ? 1 : 0) - (left ? 1 : 0);
  if (touchInput.steerAnalog) steer = touchInput.steerAnalog;
  const fwd = k.has('ArrowUp') || k.has('KeyW') || touchInput.gas;
  const back = k.has('ArrowDown') || k.has('KeyS') || touchInput.brk;
  const hb = k.has('Space') || touchInput.hand;
  return { steer, throttle: fwd ? 1 : 0, brake: back ? 1 : 0, handbrake: hb };
}

function update(dt) {
  if (view !== 'race') return;
  if (paused) return;

  // Countdown
  if (raceState === 'countdown') {
    countdownT -= dt;
    const n = Math.ceil(countdownT);
    if (countdownT > 0 && $('countdown').dataset.v !== String(n)) {
      $('countdown').dataset.v = String(n);
      $('countdown').textContent = n > 0 ? String(n) : '';
      AU.playChime(n > 0 ? 440 : 880, 0.2);
    }
    if (countdownT <= 0) {
      raceState = 'running';
      $('countdown').textContent = 'GO!';
      setTimeout(() => { $('countdown').textContent = ''; }, 900);
      AU.playChime(880, 0.4);
    }
  }

  const running = raceState === 'running' || raceState === 'finished';
  if (running && raceState === 'running') raceT += dt;

  const input = readInput();
  const diff = DIFFS[diffKey];
  const pIn = raceState === 'running' ? input : { steer: 0, throttle: 0, brake: 0, handbrake: false };
  if (raceState === 'finished') {
    // auto-pilot coast to stop
    const st = player;
    const feed = { steer: 0, throttle: 0, brake: Math.abs(st.speed) > 2 ? 0.5 : 1, handbrake: Math.abs(st.speed) < 2 };
    step(player, playerSpec, feed, dt, world.colliders, diff);
  } else if (raceState === 'countdown') {
    step(player, playerSpec, pIn, dt, world.colliders, diff);
  } else {
    step(player, playerSpec, pIn, dt, world.colliders, diff);
  }
  // Handle events from player
  if (player.events) {
    for (const ev of player.events) {
      if (ev.type === 'crack') AU.playCrack(ev.s);
      else if (ev.type === 'thud') AU.playThud(ev.s);
      else if (ev.type === 'rustle') AU.playRustle(ev.s * 0.4);
      else if (ev.type === 'prop') AU.playCrack(0.2);
    }
    if (player.events.length) player.shake = Math.max(player.shake, 0.12);
    player.events.length = 0;
  }

  // AI
  if (raceState !== 'countdown' || true) {
    for (const a of aiList) {
      if (raceState === 'countdown') { a.st.speed = 0; continue; }
      if (a.finished) {
        step(a.st, a.spec, { steer: 0, throttle: 0, brake: 1, handbrake: false }, dt, world.colliders, diff);
        continue;
      }
      const ctl = aiControl(a, dt);
      step(a.st, a.spec, ctl, dt, world.colliders, diff);
      if (a.st.events) a.st.events.length = 0;
    }
  }

  // Car-to-car collisions
  const cars = [player, ...aiList.map((a) => a.st)];
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const c = carContact(cars[i], cars[j]);
    if (c && c.impact > 2.5) {
      AU.playThud(Math.min(1, c.impact / 15));
      if (i === 0 || j === 0) { player.shake = Math.max(player.shake, Math.min(0.9, c.impact * 0.05)); player.bump = Math.min(1, c.impact / 15); }
      spawnDust(c.x, c.z, 12, 0xc8b89a);
    }
  }

  // Race progress & finish
  const fl = SAMPLE_POINTS.length - 1;
  if (raceState === 'running') {
    const frac = player.s;
    if (!player.finished && frac >= 0.985 && player.hint >= fl - 25) {
      player.finished = true;
      raceState = 'finished';
      finishT = raceT;
      onFinish();
    }
  }
  // AI finish
  for (const a of aiList) {
    if (!a.finished && a.st.s >= 0.985 && a.st.hint >= fl - 25) {
      a.finished = true; a.finishT = raceT;
    }
  }
  // Positions
  const ranked = [{ n: 'You', p: player.s + (player.finished ? 10 : 0), t: player.finished ? finishT : null }, ...aiList.map((a) => ({ n: a.name, p: a.st.s + (a.finished ? 10 : 0), t: a.finished ? a.finishT : null }))];
  ranked.sort((x, y) => y.p - x.p);
  placed = ranked.findIndex((r) => r.n === 'You') + 1;

  // Sync meshes
  syncMesh(playerMesh, player, dt, true);
  aiList.forEach((a) => syncMesh(a.mesh, a.st, dt, false));
  // Wheels
  spinWheels(playerMesh, player.speed, player.wheelAngle, dt);
  aiList.forEach((a) => spinWheels(a.mesh, a.st.speed, a.st.wheelAngle, dt));

  // Audio
  const rpmF = player.rpm || 0.15;
  AU.updateAudio(dt, Math.abs(player.speed) * 3.6, rpmF, player.throttle, player.slip, player.offroad, player.speed, regionAt(player.s), simTime);

  // Particles
  updateParticles(dt);

  // HUD
  updateHUD(ranked);
}

function syncMesh(m, st, dt, isPlayer) {
  const g = m.group;
  g.position.set(st.x, st.y + 0.05, st.z);
  g.rotation.y = st.heading;
  // lean: sway from yaw rate and lateral G
  const rollT = -st.yawRate * Math.min(1, Math.abs(st.speed) / 25) * 0.04;
  g.rotation.z += (rollT - g.rotation.z) * 0.15;
  g.rotation.x += (0 - g.rotation.x) * 0.1;
}

function spinWheels(m, speed, steer, dt) {
  if (!m || !m.wheels) return;
  const rot = speed / (m.wr || 0.36) * dt;
  const all = [...m.wheels.front, ...m.wheels.rear];
  all.forEach((w) => { w.rotation.x = (w.rotation.x + rot) % (Math.PI * 2); });
  // Front steer
  m.wheels.front.forEach((w) => { w.rotation.y = steer * 0.6; });
}

// Shared particle system
const particles = [];
const partGeo = new THREE.SphereGeometry(0.2, 5, 4);
const partMat = new THREE.MeshBasicMaterial({ color: 0xc8b89a, transparent: true, opacity: 0.6 });
function spawnDust(x, z, n, color) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(partGeo, partMat.clone());
    m.material.color.setHex(color);
    m.position.set(x, groundHeight(x, z, 0) + 0.3, z);
    scene.add(m);
    particles.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 4, 1 + Math.random() * 2, (Math.random() - 0.5) * 4), life: 0.9 + Math.random() * 0.4 });
  }
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.v.y -= 6 * dt;
    p.m.position.addScaledVector(p.v, dt);
    p.m.scale.multiplyScalar(1 + dt * 1.2);
    p.m.material.opacity = Math.max(0, p.life * 0.6);
    if (p.life <= 0) { scene.remove(p.m); p.m.material.dispose(); particles.splice(i, 1); }
  }
}

// ---------- HUD ----------
let bestShown = saved.best;
function updateHUDStatic() {
  $('hBest').textContent = saved.best ? fmtTime(saved.best) : '--';
  $('hTime').textContent = '0.00';
}
let hudTimer = 0;
function updateHUD(ranked) {
  hudTimer -= 0;
  const kmh = Math.abs(player.speed) * 3.6;
  $('hSpeed').textContent = String(Math.round(kmh));
  const gear = player.speed < -0.5 ? 'R' : (kmh < 2 ? 'N' : String(player.gear));
  $('hGear').textContent = gear;
  $('hRpm').style.width = Math.round(player.rpm * 100) + '%';
  $('hTime').textContent = raceState === 'running' || raceState === 'finished' ? raceT.toFixed(2) : '0.00';
  $('hPos').textContent = `P${placed}`;
  $('hSection').textContent = sectionAt(player.s);
  $('hProg').style.width = Math.round(player.s * 100) + '%';
  drawMinimap(ranked);
}

const mm = $('minimap').getContext('2d');
let mmBounds = null;
function computeMinimapBounds() {
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (let i = 0; i < SAMPLE_POINTS.length; i += 8) {
    const p = SAMPLE_POINTS[i];
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  mmBounds = { minX, maxX, minZ, maxZ };
}
computeMinimapBounds();
function drawMinimap(ranked) {
  const c = $('minimap'); const w = c.width, h = c.height;
  mm.clearRect(0, 0, w, h);
  const b = mmBounds; const pad = 12;
  const sc = Math.min((w - pad * 2) / (b.maxX - b.minX), (h - pad * 2) / (b.maxZ - b.minZ));
  const tx = (x) => pad + (x - b.minX) * sc;
  const tz = (z) => pad + (z - b.minZ) * sc;
  mm.strokeStyle = '#c9a24a'; mm.lineWidth = 3;
  mm.beginPath();
  for (let i = 0; i < SAMPLE_POINTS.length; i += 6) {
    const p = SAMPLE_POINTS[i];
    if (i === 0) mm.moveTo(tx(p.x), tz(p.z)); else mm.lineTo(tx(p.x), tz(p.z));
  }
  mm.stroke();
  // start/finish
  const f = SAMPLE_POINTS[SAMPLE_POINTS.length - 1];
  mm.fillStyle = '#fff'; mm.fillRect(tx(f.x) - 3, tz(f.z) - 3, 6, 6);
  // cars
  mm.fillStyle = '#' + (0xf0e4c6).toString(16);
  aiList.forEach((a) => {
    mm.beginPath(); mm.arc(tx(a.st.x), tz(a.st.z), 3.4, 0, Math.PI * 2);
    mm.fillStyle = '#' + a.color.toString(16).padStart(6, '0'); mm.fill();
  });
  mm.beginPath(); mm.arc(tx(player.x), tz(player.z), 4.4, 0, Math.PI * 2);
  mm.fillStyle = '#ffffff'; mm.fill(); mm.strokeStyle = '#d8402c'; mm.lineWidth = 2; mm.stroke();
}

// ---------- finish ----------
function onFinish() {
  const t = finishT;
  const isBest = !saved.best || t < saved.best;
  if (isBest) { saved.best = t; store.set('route2000', saved); }
  $('bestTime').textContent = fmtTime(saved.best);
  AU.playChime(660, 0.8);
  setTimeout(() => {
    const standings = [{ n: 'You', t: finishT }, ...aiList.map((a) => ({ n: a.name, t: a.finishT }))]
      .sort((x, y) => (x.t == null ? 1e9 : x.t) - (y.t == null ? 1e9 : y.t));
    const rows = standings.map((r, i) => `${i + 1}. ${r.n} — ${r.t != null ? fmtTime(r.t) : 'DNF'}`).join('<br>');
    $('resBody').innerHTML = `<b>Position:</b> ${placedFinal()}<br>` +
      `<b>Time:</b> ${fmtTime(finishT)}<br>` +
      (isBest ? `<b>New best!</b><br>` : `<b>Best:</b> ${fmtTime(saved.best)}<br>`) +
      `<b>Car:</b> ${carStats(carId).name}<br><br>` + rows;
    $('results').classList.remove('hidden');
  }, 1800);
  finishView = true;
}
function placedFinal() {
  // position relative to finishers
  let p = 1;
  for (const a of aiList) if (a.finished && a.finishT < finishT) p++;
  return `P${p} of ${aiList.length + 1}`;
}

// ---------- camera ----------
const _tmp = new THREE.Vector3();
function updateCamera(dt) {
  const ch = playerMesh.group;
  const hx = Math.sin(player.heading), hz = Math.cos(player.heading);
  const speed = Math.abs(player.speed);
  let desired, look, fov = 60;
  if (camMode === 'chase') {
    desired = new THREE.Vector3(player.x - hx * 8.5, player.y + 3.6, player.z - hz * 8.5);
    look = new THREE.Vector3(player.x + hx * 4, player.y + 1.2, player.z + hz * 4);
    fov = 60 + Math.min(14, speed * 0.25);
  } else if (camMode === 'close') {
    desired = new THREE.Vector3(player.x - hx * 4.6, player.y + 1.9, player.z - hz * 4.6);
    look = new THREE.Vector3(player.x + hx * 6, player.y + 0.8, player.z + hz * 6);
    fov = 68 + Math.min(12, speed * 0.2);
  } else { // bonnet
    desired = new THREE.Vector3(player.x + hx * 0.4, player.y + 1.15, player.z + hz * 0.4);
    look = new THREE.Vector3(player.x + hx * 30, player.y + 0.9, player.z + hz * 30);
    fov = 72;
  }
  if (finishView && raceState === 'finished') {
    // cinematic view of finish vista
    const fi = SAMPLE_POINTS.length - 1;
    const fp = SAMPLE_POINTS[fi];
    desired = new THREE.Vector3(fp.x + 40, 22, fp.z + 60);
    look = new THREE.Vector3(fp.x, 2, fp.z - 40);
    fov = 58;
  }
  if (!camInit) { camPos.copy(desired); camLook.copy(look); camInit = true; }
  const k = 1 - Math.exp(-dt * (camMode === 'bonnet' ? 18 : 6));
  camPos.lerp(desired, finishView ? 1 - Math.exp(-dt * 1.2) : k);
  camLook.lerp(look, finishView ? 1 - Math.exp(-dt * 1.4) : k);
  // Shake
  if (player.shake > 0) {
    player.shake = Math.max(0, player.shake - dt * 2.5);
    camPos.x += (Math.random() - 0.5) * player.shake * 0.8;
    camPos.y += (Math.random() - 0.5) * player.shake * 0.6;
  }
  // keep camera above ground
  const gh = groundHeight(camPos.x, camPos.z, player.hint);
  if (camPos.y < gh + 1.0) camPos.y = gh + 1.0;
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  fovCur += (fov - fovCur) * Math.min(1, dt * 4);
  if (Math.abs(camera.fov - fovCur) > 0.05) { camera.fov = fovCur; camera.updateProjectionMatrix(); }
  // Sun follows player
  sun.position.set(player.x - 120, 220, player.z + 90);
  sun.target.position.set(player.x, 0, player.z);
  sun.target.updateMatrixWorld();
}

// ---------- input ----------
function isTouch() { return ('ontouchstart' in window) || (navigator.maxTouchPoints > 0); }
window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
  if (code === 'KeyM') { AU.setMuted(!AU.isMuted()); toast(AU.isMuted() ? 'Muted' : 'Sound on'); }
  if (view === 'race') {
    if (code === 'Escape' && raceState !== 'finished') { togglePause(); }
    if (code === 'KeyC') { camMode = camMode === 'chase' ? 'close' : camMode === 'close' ? 'bonnet' : 'chase'; toast('Camera: ' + camMode); }
    if (code === 'KeyR') { resetPlayer(); }
  }
  keys.add(code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

function togglePause() {
  paused = !paused;
  $('pause').classList.toggle('hidden', !paused);
}
$('resumeBtn').onclick = togglePause;
$('restartBtn').onclick = () => { $('pause').classList.add('hidden'); paused = false; startRace(); };
$('garageBtn').onclick = () => { toGarage(); };
$('againBtn').onclick = () => { $('results').classList.add('hidden'); startRace(); };
$('backBtn').onclick = () => { toGarage(); };
$('startBtn').onclick = () => { AU.initAudio(); AU.resume(); startRace(); };

function toGarage() {
  view = 'menu';
  paused = false;
  raceState = 'idle';
  $('pause').classList.add('hidden');
  $('results').classList.add('hidden');
  $('hud').classList.add('hidden');
  $('touch').classList.remove('on');
  $('menu').classList.remove('hidden');
  finishView = false;
  aiList.forEach((a) => scene.remove(a.mesh.group));
  aiList.length = 0;
  placeCarMesh(carId);
  buildMenu();
  camInit = false;
  // camera cinematic over starting straight
  camPos.set(START.x - 25, 6, START.z + 32);
  camLook.set(START.x, 1, START.z - 40);
}

function resetPlayer() {
  if (!player || raceState === 'finished') return;
  // respawn on nearest road point, facing along route
  const n = nearest(player.x, player.z, player.hint);
  const p = SAMPLE_POINTS[n.idx], t = SAMPLE_TANG[n.idx];
  player.x = p.x; player.z = p.z; player.y = roadHeightAt(n.idx);
  player.heading = Math.atan2(t.x, t.z);
  player.vx = player.vz = 0; player.speed = 0; player.yawRate = 0; player.wheelAngle = 0;
  player.hint = n.idx;
  toast('Reset to road');
}

// Touch controls
function bindHold(id, onDown, onUp) {
  const el = $(id);
  if (!el) return;
  const down = (e) => { e.preventDefault(); el.classList.add('on'); AU.initAudio(); AU.resume(); onDown(); };
  const up = (e) => { e.preventDefault(); el.classList.remove('on'); onUp(); };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', up);
}
bindHold('tLeft', () => { touchInput.left = true; }, () => { touchInput.left = false; });
bindHold('tRight', () => { touchInput.right = true; }, () => { touchInput.right = false; });
bindHold('tGas', () => { touchInput.gas = true; }, () => { touchInput.gas = false; });
bindHold('tBrake', () => { touchInput.brk = true; }, () => { touchInput.brk = false; });
bindHold('tHand', () => { touchInput.hand = true; }, () => { touchInput.hand = false; });
bindHold('tReset', () => {}, () => {});
$('tReset').addEventListener('click', resetPlayer);
$('tCam').addEventListener('click', () => { camMode = camMode === 'chase' ? 'close' : camMode === 'close' ? 'bonnet' : 'chase'; toast('Camera: ' + camMode); });
$('tMute').addEventListener('click', () => { AU.setMuted(!AU.isMuted()); toast(AU.isMuted() ? 'Muted' : 'Sound on'); });
$('tPause').addEventListener('click', () => { if (view === 'race' && raceState !== 'finished') togglePause(); });

// ---------- resize ----------
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- main loop ----------
let frameCount = 0;
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now() / 1000;
  const dt = Math.min(0.05, now - (lastT || now));
  lastT = now;
  simTime += dt;
  try {
    world.animated.forEach((cb) => cb(simTime, dt));
    if (view === 'race' && !paused) update(dt);
    if (view === 'race') { updateCamera(dt); }
    else if (view === 'menu') {
      // slow cinematic around the start
      const a = simTime * 0.05;
      camPos.set(START.x + Math.cos(a) * 22 - 6, 5, START.z + Math.sin(a) * 22 - 30);
      camLook.set(START.x, 1.2, START.z - 20);
      camera.position.copy(camPos); camera.lookAt(camLook);
      if (playerMesh) { playerMesh.group.rotation.y += 0.004; }
    }
    renderer.render(scene, camera);
    frameCount++;
  } catch (e) {
    console.error(e);
    toast('Runtime error: ' + (e && e.message ? e.message : e));
  }
}

// Lighting etc: show touch if touch device
if (isTouch()) $('touch').classList.add('on');
buildMenu();
placeCarMesh(carId);
camPos.set(START.x - 25, 6, START.z + 32);
camLook.set(START.x, 1, START.z - 40);
requestAnimationFrame(frame);

// Expose for testing
window.__route2000 = { get player() { return player; }, get ai() { return aiList; }, get raceState() { return raceState; }, get raceT() { return raceT; }, startRace, resetPlayer, get placed() { return placed; }, get lowFx() { return lowFx; }, get renderer() { return rendererName; }, setCam: (m) => { camMode = m; }, keys, get countdown() { return countdownT; }, togglePause, get view() { return view; }, get camMode() { return camMode; } };

