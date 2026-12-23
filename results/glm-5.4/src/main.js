// Route 2000 — a point-to-point Normandie road race. Bootstraps the renderer, world,
// cars, race flow, cameras, audio and UI, and runs the fixed-step simulation loop.
import * as THREE from 'three';
import { buildRoute, sampleAt } from './route.js';
import { buildTrack, buildSky, buildClouds } from './track.js';
import { buildScenery } from './scenery.js';
import { buildCar } from './carmodel.js';
import { CARS, DIFFICULTIES, aiGrid } from './cars.js';
import { createCarState, stepCar, resolveCarPair, resetToRoad } from './physics.js';
import { createAI, aiInput } from './ai.js';
import { GameAudio } from './audio.js';
import { Input } from './input.js';
import { CarCamera } from './camera.js';
import { Particles } from './particles.js';
import { UI } from './ui.js';
import { storage, clamp, lerp, wrapAngle, mulberry32 } from './util.js';

const SAVE = { car: 'r2000.car', diff: 'r2000.diff', best: 'r2000.best', mute: 'r2000.mute' };

function showFatal(msg) {
  const el = document.getElementById('webgl-error');
  document.getElementById('webgl-error-msg').textContent = msg;
  el.classList.remove('hidden');
}

function detectQuality() {
  const params = new URLSearchParams(location.search);
  let low = params.has('lowfx');
  const hq = params.has('hq');
  const prParam = parseFloat(params.get('pr'));
  let gl = null;
  try {
    const c = document.createElement('canvas');
    gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
  } catch (e) { gl = null; }
  if (!gl) return { fail: true };
  let name = '';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) name = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
  } catch (e) { /* ignore */ }
  const software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && innerWidth < 1100);
  if (!hq && (low || software || mobile)) low = true;
  const touch = params.has('touch') || mobile || navigator.maxTouchPoints > 0;
  return {
    low, software, mobile, touch, rendererName: name,
    shadows: !low,
    terrainRes: low ? 150 : 224,
    fogFar: low ? 760 : 1400,
    pixelRatio: clamp(isFinite(prParam) && prParam > 0 ? prParam : low ? 1 : Math.min(devicePixelRatio || 1, 1.75), 0.5, 3),
    particles: low ? 300 : 700,
    grassDensity: low ? 0.45 : 1,
  };
}

function boot() {
  const quality = detectQuality();
  if (quality.fail) { showFatal('Your browser could not start WebGL. Please enable hardware acceleration or try a recent Chrome, Edge, Firefox or Safari.'); return; }
  const canvas = document.getElementById('gl');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !quality.low, powerPreference: 'high-performance', stencil: false });
  } catch (e) {
    showFatal('WebGL could not be initialised on this device (' + (e && e.message ? e.message : 'unknown error') + '). Try updating your browser or enabling hardware acceleration.');
    return;
  }
  renderer.setPixelRatio(quality.pixelRatio);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.enabled = quality.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  quality.renderer = renderer;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.3, 4500);
  camera.position.set(0, 3, -8);

  // --- lights ---
  const sunDir = new THREE.Vector3(0.55, 0.72, -0.42).normalize();
  const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x5f7a3c, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d2, 2.6);
  sun.castShadow = quality.shadows;
  sun.shadow.mapSize.set(quality.low ? 1024 : 2048, quality.low ? 1024 : 2048);
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 420;
  sun.shadow.camera.left = -70; sun.shadow.camera.right = 70; sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.05;
  scene.add(sun); scene.add(sun.target);

  // --- world ---
  const t0 = performance.now();
  const route = buildRoute();
  buildSky(scene, sunDir, quality);
  const track = buildTrack(scene, route, quality);
  const scenery = buildScenery(scene, track, route, quality);
  const clouds = buildClouds(scene, quality);
  const particles = new Particles(scene, quality.particles);
  const buildMs = performance.now() - t0;

  const L = route.lake;
  const isWater = (x, z, y) => y < 0.3 && Math.hypot((x - L.cx) / L.rx, (z - L.cz) / L.rz) < 1.25;

  const world = {
    track, scenery, time: 0,
    isWater,
    emit(type, data) { handleEvent(type, data); },
  };

  // --- game state ---
  const audio = new GameAudio();
  const input = new Input();
  const cam = new CarCamera(camera);
  const game = {
    state: 'menu', cars: [], player: null, ais: [], models: new Map(), aiEntries: [],
    raceTime: 0, countdown: 0, best: storage.get(SAVE.best, {}) || {}, diffIdx: clamp(storage.get(SAVE.diff, 1) | 0, 0, 2),
    carIdx: clamp(storage.get(SAVE.car, 0) | 0, 0, CARS.length - 1), muted: !!storage.get(SAVE.mute, false),
    acc: 0, menuAngle: 0, resultsAt: 0, finishOrder: [], lowFx: quality.low, quality, buildMs, shake: 0,
  };
  if (!DIFFICULTIES[game.diffIdx]) game.diffIdx = 1;
  if (!CARS[game.carIdx]) game.carIdx = 0;

  const ui = new UI(CARS, DIFFICULTIES, {
    start: () => startRace(),
    resume: () => setPaused(false),
    restart: () => startRace(),
    garage: () => toGarage(),
    pause: () => setPaused(game.state !== 'paused'),
    mute: () => toggleMute(),
    camera: () => cycleCamera(),
    reset: () => resetPlayer(),
    carChanged: (i) => { game.carIdx = i; storage.set(SAVE.car, i); showcase(); updateBestLine(); },
    diffChanged: (i) => { game.diffIdx = i; storage.set(SAVE.diff, i); updateBestLine(); },
  });
  ui.selectCar(game.carIdx, false);
  ui.selectDiff(game.diffIdx);
  ui.initMinimap(route);
  ui.setMuted(game.muted);
  audio.muted = game.muted;
  updateBestLine();

  const modelKey = (spec, color, roundel) => `${spec.id}:${color}:${roundel || ''}`;
  function getModel(spec, color, roundel) {
    const key = modelKey(spec, color, roundel);
    if (!game.models.has(key)) {
      const spec2 = roundel && roundel !== spec.roundel ? { ...spec, roundel } : spec;
      game.models.set(key, buildCar(spec2, color));
    }
    return game.models.get(key);
  }

  function makeCar(spec, color, roundel, extra) {
    const model = getModel(spec, color, roundel);
    const car = createCarState(spec, extra);
    car.model = model;
    car.group = model.group;
    car.wheelBase = spec.axles[0] - spec.axles[1];
    car.groundAt = (x, z) => track.groundHeight(x, z);
    scene.add(car.group);
    return car;
  }

  // --- showcase car for the garage ---
  let showcaseCar = null;
  function showcase() {
    if (showcaseCar) scene.remove(showcaseCar.group);
    const spec = CARS[game.carIdx];
    showcaseCar = makeCar(spec, spec.color, null, { isPlayer: true });
    const p = sampleAt(route.samples, 2);
    showcaseCar.x = p.x; showcaseCar.z = p.z; showcaseCar.y = p.y + 0.08; showcaseCar.heading = p.heading;
    syncVisual(showcaseCar, 0);
    game.cars = [showcaseCar]; game.player = showcaseCar;
  }

  function startRace() {
    audio.start();
    for (const c of game.cars) scene.remove(c.group);
    game.cars = []; game.ais = []; game.aiEntries = []; game.finishOrder = [];
    const spec = CARS[game.carIdx];
    const rng = mulberry32(1000 + game.carIdx);
    const grid = aiGrid(spec.id, rng);
    const diff = DIFFICULTIES[game.diffIdx];
    // grid: AI in front (slots 0-2), player at the back
    const slots = [];
    for (let i = 0; i < 4; i++) slots.push({ s: 6 + i * 6.5, lane: i % 2 === 0 ? 1.9 : -1.9 });
    grid.forEach((e, i) => {
      const car = makeCar(e.car, e.color, e.roundel, { name: e.name, isPlayer: false });
      const p = sampleAt(route.samples, slots[i].s);
      car.x = p.x + -Math.cos(p.heading) * slots[i].lane; car.z = p.z + Math.sin(p.heading) * slots[i].lane;
      car.y = p.y + 0.08; car.heading = p.heading; car.s = p.s;
      game.ais.push(createAI(car, diff, route, i));
      game.cars.push(car);
    });
    const player = makeCar(spec, spec.color, null, { isPlayer: true, name: 'You' });
    const p = sampleAt(route.samples, slots[3].s);
    player.x = p.x - Math.cos(p.heading) * slots[3].lane; player.z = p.z + Math.sin(p.heading) * slots[3].lane;
    player.y = p.y + 0.08; player.heading = p.heading; player.s = p.s;
    game.player = player;
    game.cars.push(player);
    for (const c of game.cars) syncVisual(c, 0);
    game.raceTime = 0; game.countdown = 3.6; game.acc = 0; game.resultsAt = 0;
    game.state = 'countdown';
    cam.cinematic = null; cam.mode = 0; cam.initialised = false;
    ui.showMenu(false); ui.showPause(false); ui.resultsVisible(false); ui.showHUD(true); ui.showTouch(quality.touch);
    ui.hideCountdown();
    for (const c of game.cars) { c.finished = false; c.finishTime = 0; }
    ui.setCamLabel('Cam');
    countdownStep(3);
  }

  let lastCount = null;
  function countdownStep(n) {
    game.countdown = n > 0 ? n : 0.8;
    lastCount = n;
    ui.countdown(n > 0 ? String(n) : 'GO');
    if (n > 0) audio.tone(660, 660, 0.18, 0.25, 'square'); else audio.tone(990, 990, 0.4, 0.3, 'square');
  }

  function toGarage() {
    game.state = 'menu';
    ui.showMenu(true); ui.showHUD(false); ui.showPause(false); ui.resultsVisible(false); ui.showTouch(false); ui.hideCountdown(); ui.showHint(false);
    for (const c of game.cars) scene.remove(c.group);
    showcaseCar = null;
    showcase();
    updateBestLine();
  }

  function setPaused(v) {
    if (v && (game.state === 'racing' || game.state === 'countdown')) { game.state = 'paused'; ui.showPause(true); }
    else if (!v && game.state === 'paused') { game.state = lastCount && lastCount <= 0 ? 'racing' : 'countdown'; ui.showPause(false); }
  }

  function toggleMute() {
    game.muted = !game.muted;
    audio.setMuted(game.muted);
    storage.set(SAVE.mute, game.muted);
    ui.setMuted(game.muted);
    ui.toast(game.muted ? 'Sound muted' : 'Sound on');
  }

  function cycleCamera() {
    const names = ['Cam', 'Close', 'Bonnet'];
    const m = cam.cycle();
    ui.setCamLabel(names[m]);
    if (game.state !== 'menu') ui.toast(names[m] === 'Cam' ? 'Chase camera' : names[m] === 'Close' ? 'Close chase camera' : 'Bonnet camera');
  }

  function resetPlayer() {
    if (game.state !== 'racing' && game.state !== 'finished') return;
    resetToRoad(game.player, track, route);
    syncVisual(game.player, 0);
    ui.showHint(false);
    audio.thud(0.3);
  }

  function updateBestLine() {
    const d = DIFFICULTIES[game.diffIdx];
    const b = game.best[d.id];
    ui.setBest(b ? `Best on ${d.name}: ${fmt(b)} · ${CARS[game.carIdx].name}` : `No best time yet on ${d.name}`);
  }
  const fmt = (t) => {
    const m = Math.floor(t / 60), s = Math.floor(t % 60), cs = Math.floor((t * 100) % 100);
    return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  };

  // --- events from physics ---
  function handleEvent(type, data) {
    const player = game.player;
    if (type === 'shift') {
      if (data.car === player || (player && dist2d(data.car, player) < 30)) audio.shift();
      return;
    }
    if (type === 'impact') {
      const near = player && dist2d(data.car, player) < 60;
      if (data.car === player) { cam.addShake(0.35 + data.strength * 0.6); }
      if (near) {
        audio.thud(data.strength);
        if (data.kind === 'tree' || data.kind === 'pole' || data.kind === 'railing') audio.wood(data.strength * 0.7);
      }
      const col = data.kind === 'rock' || data.kind === 'wall' || data.kind === 'building' ? 0xb0a890 : 0x9a7a52;
      particles.burst(data.x, track.groundHeight(data.x, data.z) + 0.4, data.z, Math.round(6 + data.strength * 14), col, 3 + data.strength * 5, 0.6, 0.8, -1.5);
      if (data.strength > 0.5) particles.burst(data.x, track.groundHeight(data.x, data.z) + 0.6, data.z, 8, 0xffd080, 6, 0.25, 0.4, -9);
    } else if (type === 'rustle') {
      const near = player && dist2d(data.car, player) < 50;
      if (near) audio.rustle(data.strength);
      particles.burst(data.x, track.groundHeight(data.x, data.z) + 0.9, data.z, 5, 0x6a9a3a, 2.5, 0.3, 1.1, -1.2);
      if (data.car === player) cam.addShake(0.12 * data.strength);
    } else if (type === 'break') {
      const near = player && dist2d(data.car, player) < 60;
      if (near) { if (data.kind === 'bale') audio.thud(data.strength * 0.8); else audio.wood(data.strength); }
      const col = data.kind === 'bale' ? 0xd8b84a : 0x9a7a52;
      particles.burst(data.x, track.groundHeight(data.x, data.z) + 0.6, data.z, 10, col, 4, 0.35, 0.9, -3);
      if (data.car === player) cam.addShake(0.2 * data.strength);
    } else if (type === 'carhit') {
      const near = player && (data.a === player || data.b === player || dist2d(data.a, player) < 60);
      if (near) audio.carHit(data.strength);
      if (data.a === player || data.b === player) cam.addShake(0.3 + data.strength * 0.5);
      particles.burst(data.x, track.groundHeight(data.x, data.z) + 0.6, data.z, 8, 0xddd4c0, 3, 0.4, 0.6, -1);
      if (data.strength > 0.5) particles.burst(data.x, track.groundHeight(data.x, data.z) + 0.6, data.z, 10, 0xffd080, 5, 0.2, 0.35, -9);
    }
  }
  const dist2d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

  // --- visual sync ---
  const tmpA = new THREE.Vector3();
  function syncVisual(car, dt) {
    const g = car.group;
    g.position.set(car.x, car.y, car.z);
    g.rotation.set(0, car.heading, 0);
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading), rx = -Math.cos(car.heading), rz = Math.sin(car.heading);
    const wb = car.wheelBase;
    const yF = track.groundHeight(car.x + fx * wb * 0.5, car.z + fz * wb * 0.5), yB = track.groundHeight(car.x - fx * wb * 0.5, car.z - fz * wb * 0.5);
    const yL = track.groundHeight(car.x + rx * 0.8, car.z + rz * 0.8), yR = track.groundHeight(car.x - rx * 0.8, car.z - rz * 0.8);
    const pitchT = -Math.atan2(yF - yB, wb) - car.accelF * 0.004;
    const rollT = Math.atan2(yL - yR, 1.6) + car.latA * 0.0045;
    car.pitch = dt ? lerp(car.pitch || 0, pitchT, Math.min(1, dt * 10)) : pitchT;
    car.roll = dt ? lerp(car.roll || 0, rollT, Math.min(1, dt * 10)) : rollT;
    g.rotation.set(car.pitch, car.heading, car.roll, 'YXZ');
    for (const w of car.model.wheels) {
      w.spin.rotation.x = car.wheelSpin;
      if (w.front) w.pivot.rotation.y = -car.steer;
    }
  }

  // --- input bindings ---
  input.onAnyKey(() => audio.start());
  input.on('pause', () => { if (game.state === 'menu') return; setPaused(game.state !== 'paused'); });
  input.on('camera', () => { if (game.state !== 'menu') cycleCamera(); });
  input.on('reset', () => resetPlayer());
  input.on('mute', () => toggleMute());
  input.on('confirm', () => { if (game.state === 'menu') startRace(); });
  if (quality.touch) {
    input.bindButton(document.getElementById('tcLeft'), 'steer', -1);
    input.bindButton(document.getElementById('tcRight'), 'steer', 1);
    input.bindButton(document.getElementById('tcGas'), 'throttle', 1);
    input.bindButton(document.getElementById('tcBrake'), 'brake', 1);
    input.bindButton(document.getElementById('tcHB'), 'handbrake', 1);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });
  window.addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    particles.setScale(innerHeight);
  });
  particles.setScale(innerHeight);

  // --- race helpers ---
  function rankCars() {
    const done = game.cars.filter((c) => c.finished).sort((a, b) => a.finishTime - b.finishTime);
    const running = game.cars.filter((c) => !c.finished).sort((a, b) => b.s - a.s);
    return [...done, ...running];
  }
  function finishCar(car) {
    car.finished = true;
    car.finishTime = game.raceTime;
    game.finishOrder.push(car);
    if (car === game.player) {
      const d = DIFFICULTIES[game.diffIdx];
      const rank = rankCars();
      const pos = rank.indexOf(car) + 1;
      const prev = game.best[d.id];
      const newBest = !prev || car.finishTime < prev;
      if (newBest) { game.best[d.id] = car.finishTime; storage.set(SAVE.best, game.best); }
      game.state = 'finished';
      game.resultsAt = 1.4;
      game.playerPos = pos; game.newBest = newBest;
      ui.showHint(false);
      audio.tone(880, 1320, 0.5, 0.2, 'triangle'); audio.tone(1320, 1760, 0.6, 0.15, 'triangle', 0.25);
      updateBestLine();
      // cinematic vantage: camera on the far side of the car from the lake, looking across it
      const lx = L.cx - car.x, lz = L.cz - car.z, ll = Math.hypot(lx, lz) || 1;
      cam.cinematic = { x: car.x - (lx / ll) * 9 + 3, y: car.y + 3.2, z: car.z - (lz / ll) * 9, fov: 46, lambda: 0.9 };
      ui.resultsVisible(false);
    }
  }
  function autopilot(car, dt) {
    const p = sampleAt(route.samples, car.s + 8 + Math.max(0, car.speed) * 0.5);
    const tx = p.x - Math.cos(p.heading) * 1.9, tz = p.z + Math.sin(p.heading) * 1.9;
    const err = wrapAngle(Math.atan2(tx - car.x, tz - car.z) - car.heading);
    const stopS = route.finishS + 165;
    const vT = clamp((stopS - car.s) * 0.32, 0, 14);
    const speed = Math.max(0, car.speed);
    return { throttle: speed < vT - 0.5 ? 0.5 : 0, brake: speed > vT + 0.6 ? 0.6 : speed < 0.4 && vT < 0.5 ? 1 : 0, steer: clamp(-err * 2.5, -1, 1), handbrake: false };
  }

  // --- simulation step ---
  const STEP = 1 / 120;
  function simulate(dt) {
    game.acc += dt;
    let steps = 0;
    const active = game.state === 'racing' || game.state === 'countdown' || game.state === 'finished';
    while (game.acc >= STEP && steps < 6) {
      const h = STEP;
      world.time += h;
      if (active) {
        for (const ai of game.ais) {
          const inp = game.state === 'countdown' ? ZERO : aiInput(ai, game.cars, game.player, h, world.time);
          stepCar(ai.car, inp, h, world);
        }
        let pin = ZERO;
        if (game.state === 'racing') pin = { throttle: input.throttle, brake: input.brake, steer: input.steer, handbrake: input.handbrake };
        else if (game.state === 'finished') pin = autopilot(game.player, h);
        stepCar(game.player, pin, h, world);
        for (let i = 0; i < game.cars.length; i++) for (let j = i + 1; j < game.cars.length; j++) resolveCarPair(game.cars[i], game.cars[j], world);
        if (game.state === 'racing') {
          game.raceTime += h;
          for (const c of game.cars) if (!c.finished && c.s >= route.finishS) finishCar(c);
        } else if (game.state === 'countdown') {
          game.countdown -= h;
          const n = Math.ceil(game.countdown - 0.8);
          if (n !== lastCount && n >= 0) countdownStep(n);
          if (game.countdown <= 0) { game.state = 'racing'; ui.hideCountdown(); }
        }
      }
      game.acc -= STEP; steps++;
    }
    if (steps >= 6) game.acc = 0;
  }

  const ZERO = { throttle: 0, brake: 0, steer: 0, handbrake: false };

  // --- per-frame effects ---
  let dustAcc = 0;
  function effects(dt) {
    const p = game.player;
    if (!p || game.state === 'menu') return;
    const speed = Math.abs(p.speed);
    // dust / smoke from the driven wheels
    dustAcc += dt * (p.surface !== 'road' ? speed * 1.4 : 0) + dt * (p.slip > 2.5 && speed > 4 ? 14 : 0);
    while (dustAcc > 1) {
      dustAcc -= 1;
      const fx = Math.sin(p.heading), fz = Math.cos(p.heading), rx = -Math.cos(p.heading), rz = Math.sin(p.heading);
      const side = Math.random() < 0.5 ? -1 : 1;
      const bx = p.x - fx * p.wheelBase * 0.3 + rx * side * 0.8, bz = p.z - fz * p.wheelBase * 0.3 + rz * side * 0.8;
      const grass = p.surface === 'grass', gravel = p.surface === 'gravel';
      const col = p.slip > 2.5 && !grass && !gravel ? 0xd8d4cc : grass ? 0x8f9a5a : gravel ? 0xb8a98a : 0xcfc8b8;
      particles.spawn(bx, p.y + 0.2, bz, p.vx * 0.25 + (Math.random() - 0.5) * 1.5, 0.8 + Math.random() * 1.2, p.vz * 0.25 + (Math.random() - 0.5) * 1.5, col, grass ? 1.1 : 1.4, 0.9 + Math.random() * 0.5, -0.4, 1.8);
    }
    // AI dust when off-road
    for (const ai of game.ais) {
      const c = ai.car;
      if (c.surface !== 'road' && Math.abs(c.speed) > 6 && Math.random() < dt * 10 && dist2d(c, p) < 80) {
        particles.spawn(c.x, c.y + 0.2, c.z, c.vx * 0.2, 1, c.vz * 0.2, 0xb8a98a, 1.3, 0.9, -0.3, 1.8);
      }
    }
    // reset hint when stuck in water or wedged against scenery
    ui.showHint(game.state === 'racing' && (p.inWater || p.stuck > 2.5));
  }

  // --- HUD ---
  let hudAcc = 0;
  function updateHud(dt) {
    const p = game.player;
    if (!p) return;
    const rank = rankCars();
    const pos = rank.indexOf(p) + 1;
    const dots = game.cars.map((c) => ({ p: clamp(c.s / route.finishS, 0, 1) * 100, me: c === p }));
    hudAcc += dt;
    if (hudAcc > 0.08) {
      hudAcc = 0;
      ui.updateHUD({
        speed: p.speed, gear: p.gear, rpm: p.rpm, time: game.raceTime, best: game.best[DIFFICULTIES[game.diffIdx].id],
        pos, total: game.cars.length, section: track.sectionAt(p.s), progress: p.s / route.finishS, dots,
      });
    }
    ui.drawMinimap(game.cars, p);
    // results table refresh while the AI finish
    if (game.state === 'finished' && game.resultsAt > 0) {
      game.resultsAt -= dt;
      if (game.resultsAt <= 0) renderResults();
    } else if (game.state === 'finished' && Math.random() < dt * 2) renderResults();
  }
  function renderResults() {
    const rank = rankCars();
    const d = DIFFICULTIES[game.diffIdx];
    const winner = rank[0];
    ui.showResults({
      section: 'Belvédère des Bruyères', pos: game.playerPos, time: game.player.finishTime, winnerTime: winner.finished ? winner.finishTime : game.player.finishTime,
      car: game.player.spec, diff: d.name, newBest: game.newBest,
      table: rank.map((c) => ({ name: c.name || 'You', car: c.spec.name, done: c.finished, time: c.finishTime, me: c === game.player })),
    });
  }

  // --- main loop ---
  let last = performance.now();
  const sunOffset = sunDir.clone().multiplyScalar(180);
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = now / 1000;
    if (game.state !== 'paused') {
      simulate(dt);
      for (const c of game.cars) syncVisual(c, dt);
      effects(dt);
      particles.update(dt);
      scenery.update(dt, t);
      track.update(dt, t);
      clouds.update(dt);
    }
    // camera
    if (game.state === 'menu' && showcaseCar) {
      game.menuAngle += dt * 0.22;
      const c = showcaseCar;
      const a = game.menuAngle;
      const px = c.x + Math.sin(a) * 6.5, pz = c.z + Math.cos(a) * 6.5;
      camera.position.set(px, Math.max(c.y + 2.0, track.groundHeight(px, pz) + 1.2), pz);
      camera.up.set(0, 1, 0);
      camera.lookAt(c.x, c.y + 0.7, c.z);
      if (Math.abs(camera.fov - 50) > 0.1) { camera.fov = 50; camera.updateProjectionMatrix(); }
      cam.initialised = false;
    } else if (game.player) {
      cam.update(dt, game.player, game.player.yawRate);
    }
    // shadow camera follows the player
    const focus = game.player || { x: 0, y: 0, z: 0 };
    sun.position.set(focus.x + sunOffset.x, focus.y + sunOffset.y, focus.z + sunOffset.z);
    sun.target.position.set(focus.x, focus.y, focus.z);
    sun.target.updateMatrixWorld();

    updateHud(dt);
    audio.update(dt, game.player, game.state === 'paused' || game.state === 'menu', game.player ? game.player.surface : 'road', game.player ? track.sectionAt(game.player.s) : '', true);
    renderer.render(scene, camera);
  }

  // error surface
  window.addEventListener('error', (e) => { ui.toast('Something went wrong: ' + (e.message || 'unknown error')); });
  window.addEventListener('unhandledrejection', (e) => { ui.toast('Something went wrong: ' + (e.reason && e.reason.message ? e.reason.message : 'unknown error')); });

  showcase();
  if (quality.software || quality.low) ui.toast(quality.software ? 'Software rendering detected — Low-FX mode enabled. Add ?hq to force full quality.' : 'Low-FX mode enabled. Add ?hq to force full quality.');
  window.__r2000 = {
    game, route, track, startRace, toGarage, cam, ui, quality, scene,
    teleport(s, lane = 0) {
      const p = sampleAt(route.samples, s);
      const c = game.player;
      c.x = p.x - Math.cos(p.heading) * lane; c.z = p.z + Math.sin(p.heading) * lane; c.y = p.y + 0.08; c.heading = p.heading; c.vx = 0; c.vz = 0; c.s = s; c.hint = Math.round((s / route.length) * (route.samples.length - 1));
      syncVisual(c, 0); cam.initialised = false;
    },
  };
  requestAnimationFrame(frame);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
