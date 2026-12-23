import * as THREE from 'three';
import { buildTrack, sectionAt, SECTIONS, START_S, FINISH_S, GRID, ROAD_HALF } from './track.js';
import { createWorld, makeEnvMap } from './world.js';
import { initCarMaterials, buildCar, CAR_SPECS, aiSpec } from './cars.js';
import { GameAudio } from './audio.js';
import { CarEntity, aiParams, AI_BASE_TOP } from './game.js';
import { safeStorage, fmtTime, clamp, damp, lerp, RNG } from './util.js';
import { makeBlobShadowTexture } from './textures.js';

const $ = (id) => document.getElementById(id);
const store = safeStorage();
const QUERY = new URLSearchParams(location.search);

// ---------------------------------------------------------------- toast / errors
let toastTimer = null, errCount = 0;
function toast(msg) {
  const t = $('toast'); if (!t) return;
  t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 4200);
}
window.addEventListener('error', (e) => {
  if (errCount++ < 4) toast('Unexpected problem: ' + (e.message || 'script error') + ' — the race continues.');
});
window.addEventListener('unhandledrejection', (e) => {
  if (errCount++ < 4) toast('Unexpected problem: ' + (e.reason && e.reason.message ? e.reason.message : 'operation failed'));
});

// ---------------------------------------------------------------- state
const state = {
  mode: 'loading', paused: false, carIndex: 0, difficulty: 'club', camMode: 0, muted: false,
  lowfx: false, isTouch: false, audioStarted: false, best: null, showFps: false,
};
let track, world, env, carMats, blobTex, renderer, scene, camera, audio;
let player = null, showcase = null, ais = [], aisBuilt = false;
let race = null, shake = 0, rustleCd = 0, finishCamInit = false;
let camCur = new THREE.Vector3(), lookCur = new THREE.Vector3(), camFov = 60, firstCam = true, menuT = 0;
let best = null, thumbs = {};
const keys = {};
const touchState = { left: false, right: false, gas: false, brake: false, hand: false };
const diffNotes = { rookie: 'A friendly run through the valley — room to learn the road.', club: 'A proper contest. Clean driving beats them.', pro: 'Fast, tidy opponents. Brake late and hit your apexes.' };
const diffLabels = { rookie: 'ROOKIE', club: 'CLUB', pro: 'PRO' };

// ---------------------------------------------------------------- boot
function showFatal() { $('loader').classList.add('hidden'); $('fatal').classList.remove('hidden'); }

function probeGL() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return { ok: false, name: '' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    return { ok: true, name };
  } catch (e) { return { ok: false, name: '' }; }
}

function boot() {
  const probe = probeGL();
  if (!probe.ok) { showFatal(); return; }
  const sw = /swiftshader|llvmpipe|software|basic render|swangle/i.test(probe.name);
  const lowMem = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 2;
  state.lowfx = QUERY.has('lowfx') ? true : QUERY.has('hq') ? false : (sw || lowMem);
  state.isTouch = QUERY.has('touch') ? true : (('ontouchstart' in window) || navigator.maxTouchPoints > 0 || (window.matchMedia && matchMedia('(pointer: coarse)').matches));
  document.body.classList.toggle('touch', state.isTouch);
  try {
    renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: !state.lowfx, powerPreference: 'high-performance', alpha: false, stencil: false });
  } catch (e) { showFatal(); return; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = !state.lowfx;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const pr = QUERY.has('pr') ? clamp(parseFloat(QUERY.get('pr')) || 1, 0.5, 2) : (state.lowfx ? Math.min(window.devicePixelRatio || 1, 1) : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setPixelRatio(pr);
  renderer.setSize(window.innerWidth, window.innerHeight);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.25, 2200);
  camera.position.set(0, 8, 20);
  audio = new GameAudio();
  state.muted = store.get('route2000.muted', '0') === '1';
  audio.muted = state.muted;
  best = parseFloat(store.get('route2000.best', '')) || null;
  if (!(best > 0)) best = null;

  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 200));

  // let the loader paint, then build the world
  setTimeout(() => {
    try {
      const t0 = performance.now();
      track = buildTrack();
      env = makeEnvMap(renderer);
      world = createWorld(scene, track, { lowfx: state.lowfx, env });
      carMats = initCarMaterials(env);
      blobTex = makeBlobShadowTexture();
      makeThumbs();
      setupMenu();
      setupMini();
      setupInput();
      const savedCar = store.get('route2000.car', '');
      const ci = CAR_SPECS.findIndex(s => s.id === savedCar);
      const savedDiff = store.get('route2000.difficulty', 'club');
      state.difficulty = ['rookie', 'club', 'pro'].includes(savedDiff) ? savedDiff : 'club';
      selectCar(ci >= 0 ? ci : 0, false);
      setDifficulty(state.difficulty, false);
      refreshBest();
      refreshSoundLabels();
      $('loader').classList.add('hidden');
      $('menu').classList.remove('hidden');
      state.mode = 'menu';
      last = performance.now();
      requestAnimationFrame(frame);
      console.info('[Route 2000] ready in ' + Math.round(performance.now() - t0) + ' ms · lowfx=' + state.lowfx + ' · ' + probe.name.slice(0, 60));
    } catch (e) {
      console.error(e);
      toast('Could not build the route: ' + (e && e.message ? e.message : e));
      showFatal();
    }
  }, 80);
}

function onResize() {
  if (!renderer) return;
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------- car thumbnails
function makeThumbs() {
  const W = 384, H = 206;
  const pscene = new THREE.Scene();
  pscene.background = new THREE.Color(0x9cc3e8);
  pscene.environment = env;
  pscene.add(new THREE.HemisphereLight(0xe4f1ff, 0x6f7f66, 1.45));
  const dl = new THREE.DirectionalLight(0xfff1d8, 2.7); dl.position.set(5, 8, 6); pscene.add(dl);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(16, 36), new THREE.MeshLambertMaterial({ color: 0x5c7a52 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; pscene.add(ground);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(22, 3.4), new THREE.MeshLambertMaterial({ color: 0x565a60 }));
  road.rotation.x = -Math.PI / 2; road.position.y = -0.01; pscene.add(road);
  const cam = new THREE.PerspectiveCamera(29, W / H, 0.1, 80);
  cam.position.set(5.5, 2.35, 4.9); cam.lookAt(0.15, 0.6, 0);
  const prevPR = renderer.getPixelRatio();
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    renderer.setScissorTest(false);
    for (const spec of CAR_SPECS) {
      const car = buildCar(spec, carMats, { env, blobTex });
      car.group.rotation.y = 0.16;
      car.blob.material.opacity = 0.7;
      pscene.add(car.group);
      renderer.render(pscene, cam);
      thumbs[spec.id] = renderer.domElement.toDataURL('image/jpeg', 0.88);
      pscene.remove(car.group);
      car.group.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
    }
  } catch (e) {
    console.warn('thumbnail generation skipped', e);
  } finally {
    renderer.setPixelRatio(prevPR);
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
}

// ---------------------------------------------------------------- menu
function setupMenu() {
  const grid = $('carGrid');
  grid.innerHTML = '';
  CAR_SPECS.forEach((spec, i) => {
    const card = document.createElement('button');
    card.type = 'button'; card.className = 'car-card'; card.dataset.i = String(i);
    card.innerHTML = `<img src="${thumbs[spec.id] || ''}" alt="${spec.name}"><b>${spec.name}</b><span>${spec.year} · ${spec.stats.top} KM/H</span>`;
    card.addEventListener('click', () => selectCar(i, true));
    grid.appendChild(card);
  });
  $('diffPills').querySelectorAll('button').forEach(b => b.addEventListener('click', () => setDifficulty(b.dataset.diff, true)));
  $('startBtn').addEventListener('click', () => { audio.init(); startRace(); });
  $('menuSound').addEventListener('click', () => toggleMute());
  $('btnPause').addEventListener('click', () => togglePause());
  $('btnCam').addEventListener('click', () => cycleCam());
  $('btnReset').addEventListener('click', () => resetPlayer());
  $('btnMute').addEventListener('click', () => toggleMute());
  $('pResume').addEventListener('click', () => togglePause(false));
  $('pRestart').addEventListener('click', () => { state.paused = false; $('pause').classList.add('hidden'); startRace(); });
  $('pGarage').addEventListener('click', () => { state.paused = false; $('pause').classList.add('hidden'); toGarage(); });
  $('pCam').addEventListener('click', () => cycleCam());
  $('pSound').addEventListener('click', () => toggleMute());
  $('rAgain').addEventListener('click', () => startRace());
  $('rGarage').addEventListener('click', () => toGarage());
}

function refreshBest() {
  const txt = fmtTime(best || NaN);
  $('menuBest').textContent = txt;
  $('hudBest').textContent = txt;
}
function refreshSoundLabels() {
  $('menuSound').textContent = 'SOUND: ' + (state.muted ? 'OFF' : 'ON');
  $('pSound').textContent = 'SOUND: ' + (state.muted ? 'OFF' : 'ON');
  $('btnMute').textContent = state.muted ? 'MUTE' : 'SND';
  $('pCam').textContent = 'CAMERA: ' + ['CHASE', 'CLOSE', 'HOOD'][state.camMode];
}

function selectCar(i, persist) {
  state.carIndex = clamp(i, 0, CAR_SPECS.length - 1);
  const spec = CAR_SPECS[state.carIndex];
  $('thumbImg').src = thumbs[spec.id] || '';
  $('mName').textContent = spec.name;
  $('mMeta').textContent = `${spec.year} · ${spec.tag}`;
  $('mDesc').textContent = spec.desc;
  $('mNum').textContent = String(spec.num);
  const topPct = clamp((spec.stats.top - 150) / (250 - 150), 0, 1) * 80 + 20;
  const accPct = clamp((11.5 - spec.stats.accel) / (11.5 - 4.6), 0, 1) * 80 + 20;
  const gripPct = clamp((spec.stats.grip - 0.86) / (1.2 - 0.86), 0, 1) * 80 + 20;
  $('statTop').style.width = topPct + '%'; $('statTopV').textContent = spec.stats.top + ' km/h';
  $('statAcc').style.width = accPct + '%'; $('statAccV').textContent = '0–100 in ' + spec.stats.accel.toFixed(1) + ' s';
  $('statGrip').style.width = gripPct + '%'; $('statGripV').textContent = Math.round(spec.stats.grip * 100) + ' pts';
  $('mSpecs').innerHTML = `<span>LENGTH <b>${spec.L.toFixed(2)} m</b></span><span>WIDTH <b>${spec.W.toFixed(2)} m</b></span><span>WHEELS <b>${Math.round(spec.wheelR * 200)} cm</b></span><span>RACE NO. <b>${spec.num}</b></span>`;
  document.querySelectorAll('.car-card').forEach(c => c.classList.toggle('sel', +c.dataset.i === state.carIndex));
  if (persist) store.set('route2000.car', spec.id);
  if (state.mode === 'menu') buildShowcase();
}

function setDifficulty(d, persist) {
  state.difficulty = d;
  document.querySelectorAll('#diffPills button').forEach(b => b.classList.toggle('sel', b.dataset.diff === d));
  $('diffNote').textContent = diffNotes[d];
  if (persist) store.set('route2000.difficulty', d);
}

function toggleMute() {
  state.muted = !state.muted;
  store.set('route2000.muted', state.muted ? '1' : '0');
  audio.init(); audio.setMute(state.muted);
  refreshSoundLabels();
}
function cycleCam() {
  state.camMode = (state.camMode + 1) % 3;
  refreshSoundLabels();
  if (player) player.car.group.visible = true;
  if (player) player.car.bodyGroup.visible = state.camMode !== 2;
}

// ---------------------------------------------------------------- vehicle lifecycle
function disposeCar(car) {
  scene.remove(car.group);
  car.group.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
}
function buildShowcase() {
  if (showcase) { disposeCar(showcase.car); showcase = null; }
  const spec = CAR_SPECS[state.carIndex];
  const car = buildCar(spec, carMats, { env, blobTex });
  scene.add(car.group);
  const ent = new CarEntity(car, spec, track, world, { isPlayer: true });
  ent.place(2296, 2.0);
  showcase = { car, entity: ent };
}
function buildAI() {
  ais = [0, 1, 2].map((i) => {
    const spec = aiSpec(i);
    const car = buildCar(spec, carMats, { env, blobTex });
    scene.add(car.group);
    const ent = new CarEntity(car, spec, track, world);
    ent.aiTop = AI_BASE_TOP * [1.02, 1.0, 0.985][i];
    ent.aiName = spec.liver;
    return ent;
  });
  aisBuilt = true;
}
function hookEntity(e) {
  e.onImpact = (kind, strength, x, y, z, nx, nz, solid) => {
    audio.impact(strength, kind);
    shake = Math.min(1.5, shake + strength * 0.6);
    if (kind === 'wood' || kind === 'bale') {
      const col = kind === 'bale' ? [0.86, 0.73, 0.38] : [0.55, 0.4, 0.24];
      world.emit(x, y + 0.6, z, 12, { color: col, size: 0.55, spread: 3.4, vy: 2.8, life: 0.9, grav: 9, colorVar: true });
      world.emit(x, y + 0.3, z, 5, { color: [0.74, 0.68, 0.54], size: 0.75, spread: 1.4, vy: 0.9, life: 0.8 });
    } else {
      world.emit(x - nx * 0.2, y + 0.5, z - nz * 0.2, 9, { color: [0.8, 0.74, 0.64], size: 0.66, spread: 1.9, vy: 1.2, life: 0.85, colorVar: true });
    }
  };
  e.onShift = () => audio.blip(0.45);
  e.onRustle = (type) => {
    if (rustleCd > 0) return;
    if (type === 'splash') { rustleCd = 0.35; audio.splash(0.5); }
    else { rustleCd = 0.28; audio.rustle(0.24, 0.36); world.emit(e.x + Math.cos(e.heading) * 1.2, e.y + 0.7, e.z + Math.sin(e.heading) * 1.2, 4, { color: [0.36, 0.52, 0.22], size: 0.35, spread: 2.2, vy: 1.6, life: 0.7, grav: 4, colorVar: true }); }
  };
}

function startRace() {
  audio.init(); audio.setMute(state.muted);
  $('menu').classList.add('hidden');
  $('results').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('fatal').classList.add('hidden');
  $('hud').classList.remove('hidden');
  if (state.isTouch) $('touch').classList.remove('hidden');
  state.paused = false;
  state.camMode = 0;
  refreshSoundLabels();
  // player car: reuse the showcase car if it matches
  let pcar, pspec = CAR_SPECS[state.carIndex];
  if (showcase && showcase.entity.spec.id === pspec.id) {
    player = showcase.entity; pcar = showcase.car; showcase = null;
  } else {
    if (showcase) { disposeCar(showcase.car); showcase = null; }
    if (player && player.car) disposeCar(player.car);
    pcar = buildCar(pspec, carMats, { env, blobTex });
    scene.add(pcar.group);
    player = new CarEntity(pcar, pspec, track, world, { isPlayer: true });
  }
  hookEntity(player);
  if (!aisBuilt) buildAI();
  const gridT = [2.0, -2.0, 2.0, -2.0];
  player.place(GRID[0], gridT[0]);
  player.car.group.visible = true; player.car.bodyGroup.visible = true;
  ais.forEach((ai, i) => { ai.place(GRID[i + 1], gridT[i + 1]); ai.car.group.visible = true; });
  race = { time: 0, countdown: 3.0, goT: 0, finishT: 0, playerFinish: 0, pos: 4, newBest: false, resultsShown: false, lastCount: '', sectionId: '', livePos: 4 };
  state.mode = 'countdown';
  firstCam = true; finishCamInit = false; shake = 0; rustleCd = 0;
  camFov = 60;
  audio.setRegion('forest');
  $('count').classList.remove('hidden');
  showCount('3', false);
  $('hudTime').textContent = '0:00.000';
  refreshBest();
}

function toGarage() {
  if (state.mode === 'menu') return;
  if (player && player.car) { disposeCar(player.car); player = null; }
  for (const ai of ais) ai.car.group.visible = false;
  $('hud').classList.add('hidden'); $('touch').classList.add('hidden'); $('results').classList.add('hidden');
  $('pause').classList.add('hidden'); $('count').classList.add('hidden');
  $('menu').classList.remove('hidden');
  state.mode = 'menu'; state.paused = false; state.camMode = 0;
  refreshBest(); refreshSoundLabels();
  buildShowcase();
  firstCam = true;
  audio.update({ rpm: 0.1, throttle: 0, speed: 0, gear: 1, active: false });
}

// ---------------------------------------------------------------- countdown & results
function showCount(txt, go) {
  const el = $('countNum');
  el.textContent = txt; el.className = go ? 'go' : '';
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  $('count').classList.remove('hidden');
}
function hideCount() { $('count').classList.add('hidden'); }

function onPlayerFinish() {
  state.mode = 'finish';
  race.playerFinish = race.time;
  race.finishT = 0; race.resultsShown = false;
  race.pos = 1 + ais.filter(a => a.finished).length;
  finishCamInit = false;
  hideCount();
  audio.chime('go');
  if (best === null || race.playerFinish < best) {
    const isFirst = best === null;
    best = race.playerFinish; race.newBest = !isFirst || true;
    store.set('route2000.best', String(best));
  }
  refreshBest();
}

function showResults() {
  race.resultsShown = true;
  $('hud').classList.add('hidden');
  $('touch').classList.add('hidden');
  const pos = race.pos;
  const spec = player.spec;
  const ord = ['1st', '2nd', '3rd', '4th'][pos - 1] || (pos + 'th');
  $('resPos').textContent = ord; $('resPosOf').textContent = 'of ' + (ais.length + 1);
  const title = $('resTitle');
  title.textContent = pos === 1 ? 'VICTORY' : pos === 2 ? 'SO CLOSE' : pos === 3 ? 'ON THE PODIUM' : 'FINISHED';
  title.classList.toggle('win', pos === 1);
  $('resLine').textContent = pos === 1
    ? `You took the Route 2000 in the ${spec.name}. The lake road belongs to you.`
    : pos === 2 ? `Second across the line — the ${spec.name} ran beautifully all the way to the lake.`
    : pos === 3 ? `Third place at the belvédère. A clean run in the ${spec.name}.`
    : `Across the line in the ${spec.name}. The valley is quick today — try a lower class or a tighter line.`;
  $('resTime').textContent = fmtTime(race.playerFinish);
  $('resNew').classList.toggle('hidden', !race.newBest);
  $('resBest').textContent = fmtTime(best || NaN);
  $('resCar').textContent = spec.name;
  $('resDiff').textContent = diffLabels[state.difficulty];
  // standings
  const rows = [{ name: 'You · ' + spec.name, me: true, fin: true, t: race.playerFinish, s: player.s }];
  for (const ai of ais) rows.push({ name: ai.aiName + ' · ' + ai.spec.aiName, me: false, fin: ai.finished, t: ai.finishTime, s: ai.s });
  rows.sort((a, b) => {
    if (a.fin && b.fin) return a.t - b.t;
    if (a.fin) return -1;
    if (b.fin) return 1;
    return b.s - a.s;
  });
  const ol = $('resList'); ol.innerHTML = '';
  rows.forEach((r, i) => {
    const li = document.createElement('li'); if (r.me) li.className = 'me';
    li.innerHTML = `<span><i>${i + 1}</i>${r.name}</span><span>${r.fin ? fmtTime(r.t) : 'on course'}</span>`;
    ol.appendChild(li);
  });
  $('results').classList.remove('hidden');
}

// ---------------------------------------------------------------- input
function resetPlayer() {
  if (!player || !(state.mode === 'race' || state.mode === 'countdown')) return;
  if (state.mode === 'countdown') return;
  player.resetToRoad();
  toast('Car reset to the road');
  shake = 0.2;
}

function setupInput() {
  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
    keys[code] = true;
    if (e.repeat) return;
    if (code === 'KeyC') cycleCam();
    else if (code === 'KeyM') toggleMute();
    else if (code === 'KeyR') resetPlayer();
    else if (code === 'Escape') { if (state.mode === 'race' || state.mode === 'countdown' || state.mode === 'finish') togglePause(); }
    else if (code === 'Enter' || code === 'Space') {
      if (state.mode === 'menu') { audio.init(); startRace(); }
      else if (state.mode === 'finish' && race && race.resultsShown) startRace();
      else if (state.paused) togglePause(false);
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; for (const k in touchState) touchState[k] = false; if ((state.mode === 'race' || state.mode === 'countdown') && !state.paused) togglePause(true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && (state.mode === 'race' || state.mode === 'countdown') && !state.paused) togglePause(true); });

  // touch pads
  document.querySelectorAll('#touch .tbtn').forEach(btn => {
    const act = btn.dataset.act;
    const set = (v) => { touchState[act] = v; btn.classList.toggle('on', v); };
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } set(true); });
    const off = (e) => { set(false); };
    btn.addEventListener('pointerup', off); btn.addEventListener('pointercancel', off); btn.addEventListener('lostpointercapture', off);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  });
  $('gl').addEventListener('pointerdown', () => { if (!state.audioStarted) { state.audioStarted = true; audio.init(); audio.setMute(state.muted); } });
}

function readPlayerInput() {
  let thr = (keys.KeyW || keys.ArrowUp) ? 1 : 0;
  let brk = (keys.KeyS || keys.ArrowDown) ? 1 : 0;
  let steer = ((keys.KeyD || keys.ArrowRight) ? 1 : 0) - ((keys.KeyA || keys.ArrowLeft) ? 1 : 0);
  let hb = !!keys.Space;
  if (touchState.gas) thr = 1;
  if (touchState.brake) brk = 1;
  if (touchState.hand) hb = true;
  steer += (touchState.right ? 1 : 0) - (touchState.left ? 1 : 0);
  return { throttle: thr, brake: brk, steer: clamp(steer, -1, 1), handbrake: hb };
}

function togglePause(force) {
  if (!(state.mode === 'race' || state.mode === 'countdown' || state.mode === 'finish')) return;
  state.paused = force === undefined ? !state.paused : !!force;
  $('pause').classList.toggle('hidden', !state.paused);
  if (state.paused) { for (const k in keys) keys[k] = false; for (const k in touchState) touchState[k] = false; document.querySelectorAll('#touch .tbtn').forEach(b => b.classList.remove('on')); }
  refreshSoundLabels();
}

// ---------------------------------------------------------------- race step
function step(dt) {
  if (state.mode === 'countdown') {
    race.countdown -= dt;
    const disp = race.countdown > 2 ? '3' : race.countdown > 1 ? '2' : race.countdown > 0 ? '1' : '';
    if (disp && disp !== race.lastCount) {
      race.lastCount = disp; showCount(disp, false);
      if (audio.ready) { audio.init(); audio.chime('tick'); }
    }
    // let the driver rev on the line
    const inp = readPlayerInput();
    player.throttle = inp.throttle; player.brake = inp.brake;
    player.rpmN = damp(player.rpmN, inp.throttle > 0.1 ? 0.55 + 0.12 * Math.sin(performance.now() * 0.012) : 0.13, 5, dt);
    player.offroad = 0; player.slip = inp.throttle > 0.5 ? 0.15 : 0;
    if (race.countdown <= 0) {
      state.mode = 'race';
      race.goT = 0.95; race.lastCount = 'go';
      showCount('ALLEZ !', true);
      audio.chime('go');
    }
    return;
  }
  // race / finish
  const racing = state.mode === 'race';
  if (racing) race.time += dt; else race.finishT += dt;
  if (race.goT > 0) { race.goT -= dt; if (race.goT <= 0) hideCount(); }

  const inp = racing ? readPlayerInput() : player.autoInput(dt);
  player.updatePlayer(dt, inp);
  const ap = aiParams(state.difficulty);
  const info = { ...ap, playerS: player.s, others: ais, raceTime: race.time };
  for (const ai of ais) ai.updateAI(dt, info);
  carCarCollisions();
  aiSeparation();

  // section & ambience
  const sec = sectionAt(player.s);
  if (sec.id !== race.sectionId) {
    race.sectionId = sec.id;
    audio.setRegion(sec.id);
    $('hudSection').textContent = sec.name;
    $('progSection').textContent = sec.fr.toUpperCase();
  }
  // live position
  let ahead = 0;
  for (const ai of ais) {
    if (ai.finished || ai.s > player.s + 0.2) ahead++;
  }
  race.livePos = racing ? 1 + ahead : race.pos;

  if (racing && player.s >= FINISH_S) onPlayerFinish();
  if (state.mode === 'race' && (player.stuckT > 4.2 || (player.water > 0.85 && player.stuckT > 1.2 && Math.abs(player.vf) < 1.2))) {
    player.resetToRoad(); toast('Car reset to the road'); shake = 0.2;
  }
}

function carCarCollisions() {
  if (!player) return;
  for (const ai of ais) {
    const dx = player.x - ai.x, dz = player.z - ai.z;
    const d = Math.hypot(dx, dz), rr = 2.05;
    if (d >= rr || d < 1e-4) continue;
    const nx = dx / d, nz = dz / d, pen = rr - d;
    player.x += nx * pen * 0.62; player.z += nz * pen * 0.62;
    const f = track.frame(ai.s);
    const nt = nx * f.nx + nz * f.nz;
    ai.t = clamp(ai.t - nt * pen * 0.6, -4.8, 4.8);
    ai.v *= 0.955;
    const rvx = player.vx - ai.vx, rvz = player.vz - ai.vz;
    const vn = rvx * nx + rvz * nz;
    if (vn < 0) {
      player.vx -= 1.32 * vn * nx; player.vz -= 1.32 * vn * nz;
      player.vx *= 0.93; player.vz *= 0.93;
      const fx = Math.cos(player.heading), fz = Math.sin(player.heading);
      const cr = nx * fz - nz * fx;
      player.yawRate += clamp(-cr * (-vn) * 0.05 + (Math.random() - 0.5) * 0.2, -1.2, 1.2);
      if (-vn > 1.4) {
        const str = clamp(0.32 + (-vn) / 12, 0.3, 1.3);
        audio.impact(str, 'metal');
        shake = Math.min(1.4, shake + str * 0.75);
        const mx = (player.x + ai.x) / 2, mz = (player.z + ai.z) / 2, my = player.y + 0.7;
        world.emit(mx, my, mz, 8, { color: [1.0, 0.78, 0.36], size: 0.28, spread: 3.2, vy: 1.7, life: 0.38, grav: 9, colorVar: true });
        world.emit(mx, my - 0.2, mz, 4, { color: [0.9, 0.88, 0.82], size: 0.62, spread: 1.2, vy: 1.0, life: 0.6 });
      }
    }
  }
}
function aiSeparation() {
  for (let i = 0; i < ais.length; i++) for (let j = i + 1; j < ais.length; j++) {
    const a = ais[i], b = ais[j];
    const ds = b.s - a.s, dtl = b.t - a.t;
    if (Math.abs(ds) < 5 && Math.abs(dtl) < 2.0) {
      const push = (2.0 - Math.abs(dtl)) * 0.5 * 0.3;
      a.t = clamp(a.t + (dtl > 0 ? -push : push), -3.4, 3.4);
      b.t = clamp(b.t + (dtl > 0 ? push : -push), -3.4, 3.4);
      if (ds > 0) a.v *= 0.995;
    }
  }
}

// ---------------------------------------------------------------- camera
const _desired = new THREE.Vector3(), _look = new THREE.Vector3(), _tv = new THREE.Vector3();
function updateCamera(dt) {
  if (state.mode === 'menu' || state.mode === 'loading') {
    const ent = showcase ? showcase.entity : null;
    if (!ent) return;
    menuT += dt;
    const fx = Math.cos(ent.heading), fz = Math.sin(ent.heading);
    const ang = 0.82 + Math.sin(menuT * 0.15) * 0.42;
    const r = 6.9, h = 1.75 + 0.3 * Math.sin(menuT * 0.11 + 1);
    const dx = fx * Math.cos(ang) - fz * Math.sin(ang), dz = fx * Math.sin(ang) + fz * Math.cos(ang);
    _desired.set(ent.x + dx * r, ent.y + h, ent.z + dz * r);
    _look.set(ent.x + fx * -0.2, ent.y + 0.62, ent.z + fz * -0.2);
    if (firstCam) { camCur.copy(_desired); lookCur.copy(_look); camFov = 42; firstCam = false; }
    camCur.lerp(_desired, 1 - Math.exp(-3.5 * dt));
    lookCur.lerp(_look, 1 - Math.exp(-4 * dt));
    camera.position.copy(camCur); camera.lookAt(lookCur);
    camFov = damp(camFov, 42, 3, dt);
    camera.fov = camFov; camera.updateProjectionMatrix();
    return;
  }
  if (!player) return;
  const p = player, dims = p.car.dims;
  const fx = Math.cos(p.heading), fz = Math.sin(p.heading);
  const spdN = clamp(Math.abs(p.vf) / 64, 0, 1.15);
  if (state.mode === 'finish') {
    if (!finishCamInit) { finishCamInit = true; if (firstCam) { camCur.copy(camera.position); lookCur.copy(camera.position).add(_tv.set(fx * 10, 0, fz * 10)); } }
    const k = 1 - Math.exp(-1.25 * dt);
    const f = track.frame(2498);
    _desired.set(f.x + f.nx * -5.4, f.y + 4.5 + Math.sin(race.finishT * 0.22) * 0.3, f.z + f.nz * -5.4);
    const tf = track.frame(2438);
    _look.set(tf.x + tf.nx * 2.2, tf.y + 1.3, tf.z + tf.nz * 2.2);
    camCur.lerp(_desired, k); lookCur.lerp(_look, k);
    camera.position.copy(camCur);
    camera.lookAt(lookCur);
    camFov = damp(camFov, 50, 1.6, dt);
    camera.fov = camFov; camera.updateProjectionMatrix();
    return;
  }
  let fovT = 60;
  if (state.camMode === 2) {
    const lx = dims.L * 0.5 - 0.62, ly = dims.height * 0.70 + 0.28;
    _desired.set(p.x + fx * lx, p.y + ly, p.z + fz * lx);
    _look.set(p.x + fx * (lx + 20), p.y + ly + 0.9 - spdN * 0.8, p.z + fz * (lx + 20));
    if (firstCam) { camCur.copy(_desired); lookCur.copy(_look); firstCam = false; }
    camCur.lerp(_desired, 1 - Math.exp(-24 * dt));
    lookCur.lerp(_look, 1 - Math.exp(-14 * dt));
    camera.position.copy(camCur);
    camera.lookAt(lookCur);
    camera.rotateZ(-p.roll * 0.7);
    fovT = 66 + spdN * 14;
  } else {
    const close = state.camMode === 1;
    const back = (close ? 4.4 : 6.3) + spdN * (close ? 1.5 : 2.4);
    const height = (close ? 1.95 : 2.55) + spdN * 0.55;
    _desired.set(p.x - fx * back, p.y + height, p.z - fz * back);
    const groundHere = world.terrainY(Math.max(0, p.s - back), p.t);
    if (_desired.y < groundHere + 1.2) _desired.y = groundHere + 1.2;
    _look.set(p.x + fx * (4.5 + spdN * 7), p.y + 1.18, p.z + fz * (4.5 + spdN * 7));
    if (firstCam) { camCur.copy(_desired); lookCur.copy(_look); firstCam = false; }
    camCur.lerp(_desired, 1 - Math.exp(-(close ? 7 : 5.2) * dt));
    lookCur.lerp(_look, 1 - Math.exp(-7.5 * dt));
    camera.position.copy(camCur);
    camera.lookAt(lookCur);
    fovT = (close ? 62 : 59) + spdN * 15;
  }
  if (shake > 0.001) {
    const s = shake * 0.22;
    camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; camera.position.z += (Math.random() - 0.5) * s;
    camera.rotateZ((Math.random() - 0.5) * s * 0.06);
  }
  camFov = damp(camFov, fovT, 3.2, dt);
  if (Math.abs(camera.fov - camFov) > 0.02) { camera.fov = camFov; camera.updateProjectionMatrix(); }
}

// ---------------------------------------------------------------- HUD + minimap
let hudT = 0;
function updateHUD(dt) {
  if (!player || !race) return;
  hudT += dt; if (hudT < 0.05) return; hudT = 0;
  const p = player;
  $('hudTime').textContent = fmtTime(state.mode === 'finish' ? race.playerFinish : race.time);
  $('hudPos').textContent = String(race.livePos || race.pos || 4);
  $('spdNum').textContent = String(Math.round(p.kmh));
  $('gearNum').textContent = p.vf < -0.6 ? 'R' : String(p.gear);
  $('rpmNum').textContent = String(Math.round(p.rpm / 10) * 10);
  const arc = $('rpmArc');
  const rr = clamp(p.rpmN, 0, 1);
  arc.style.strokeDashoffset = String(330 * (1 - rr));
  arc.classList.toggle('hot', rr > 0.87);
  const pct = clamp((p.s - START_S) / (FINISH_S - START_S), 0, 1) * 100;
  $('progFill').style.width = pct.toFixed(1) + '%';
  $('progCar').style.left = pct.toFixed(1) + '%';
}

// minimap
const mini = { pts: [], map: null };
function setupMini() {
  const cv = $('mini');
  // progress tick marks at section boundaries
  const pb = document.querySelector('.pbar');
  for (const sec of SECTIONS) {
    if (sec.s0 <= START_S) continue;
    const u = document.createElement('u');
    u.style.left = clamp((sec.s0 - START_S) / (FINISH_S - START_S), 0, 1) * 100 + '%';
    pb.appendChild(u);
  }
  let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
  for (let i = 0; i <= track.n; i += 5) {
    const s = track.samples[i];
    if (s.x < minx) minx = s.x; if (s.x > maxx) maxx = s.x;
    if (s.z < minz) minz = s.z; if (s.z > maxz) maxz = s.z;
  }
  const W = 300, pad = 26;
  const sc = Math.min((W - pad * 2) / (maxx - minx), (W - pad * 2) / (maxz - minz));
  const ox = (W - (maxx - minx) * sc) / 2, oz = (W - (maxz - minz) * sc) / 2;
  mini.map = (x, z) => [ox + (x - minx) * sc, W - (oz + (z - minz) * sc)];
  mini.pts = [];
  for (let i = 0; i <= track.n; i += 8) { const s = track.samples[i]; mini.pts.push(mini.map(s.x, s.z)); }
  mini.start = mini.map(track.samples[Math.round(START_S / track.step)].x, track.samples[Math.round(START_S / track.step)].z);
  mini.finish = mini.map(track.samples[Math.round(FINISH_S / track.step)].x, track.samples[Math.round(FINISH_S / track.step)].z);
  mini.ctx = cv.getContext('2d');
}
function drawMinimap() {
  const ctx = mini.ctx; if (!ctx || !mini.pts.length) return;
  const W = 300;
  ctx.clearRect(0, 0, W, W);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  mini.pts.forEach((pt, i) => { if (i === 0) ctx.moveTo(pt[0], pt[1]); else ctx.lineTo(pt[0], pt[1]); });
  ctx.strokeStyle = 'rgba(6,12,9,0.85)'; ctx.lineWidth = 22; ctx.stroke();
  ctx.strokeStyle = '#e9e0c8'; ctx.lineWidth = 11; ctx.stroke();
  ctx.strokeStyle = 'rgba(179,43,40,0.85)'; ctx.lineWidth = 3; ctx.setLineDash([12, 14]); ctx.stroke(); ctx.setLineDash([]);
  for (const [pt, col, lbl] of [[mini.start, '#3b6e4d', 'D'], [mini.finish, '#b32b28', 'A']]) {
    ctx.beginPath(); ctx.arc(pt[0], pt[1], 15, 0, 6.3); ctx.fillStyle = '#0c1511'; ctx.fill();
    ctx.beginPath(); ctx.arc(pt[0], pt[1], 11, 0, 6.3); ctx.fillStyle = col; ctx.fill();
    ctx.fillStyle = '#f3ecd9'; ctx.font = 'bold 15px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(lbl, pt[0], pt[1] + 1);
  }
  const dot = (x, z, r, fill, stroke) => {
    const p = mini.map(x, z);
    ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 6.3); ctx.fillStyle = fill; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = stroke; ctx.stroke();
  };
  for (const ai of ais) dot(ai.x, ai.z, 9, '#3d7fd6', '#f3ecd9');
  if (player) dot(player.x, player.z, 12, '#d6ab4a', '#7a1d1a');
}

// ---------------------------------------------------------------- main loop
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000; last = now;
  const dt = clamp(isFinite(raw) ? raw : 0.016, 0.0001, 0.05);
  if (state.mode === 'loading') return;
  try {
    if (!state.paused) {
      if (state.mode === 'countdown' || state.mode === 'race' || state.mode === 'finish') step(dt);
      else menuT += 0;
      rustleCd = Math.max(0, rustleCd - dt);
      shake = Math.max(0, shake - dt * 2.6);
      updateCamera(dt);
      if (state.mode !== 'menu') updateHUD(dt);
      if (state.mode === 'race' || state.mode === 'finish' || state.mode === 'countdown') {
        audio.update({
          rpm: player ? player.rpmN : 0.12, throttle: player ? player.throttle : 0, speed: player ? player.vf : 0,
          gear: player ? player.gear : 1, slip: player ? player.slip : 0, offroad: player ? player.offroad : 0,
          water: player ? player.water : 0, active: state.mode !== 'countdown',
        });
        drawMinimap();
      } else {
        audio.update({ rpm: 0.1, throttle: 0, speed: 0, gear: 1, active: false });
      }
      if (state.mode === 'finish' && race && !race.resultsShown && race.finishT > 1.6) showResults();
      if (state.mode === 'countdown') { /* keep cam behind grid car */ }
    } else {
      audio.update({ rpm: 0.1, throttle: 0, speed: 0, gear: 1, active: false });
    }
    world.update(state.paused ? 0 : dt, camera.position);
  } catch (e) {
    if (errCount++ < 4) { console.error(e); toast('Race glitch recovered: ' + (e && e.message ? e.message : e)); }
  }
  renderer.render(scene, camera);
}

// debug / test hook
window.__r2k = {
  state, startRace, toGarage, toggleMute, cycleCam,
  get player() { return player; }, get ais() { return ais; }, get race() { return race; },
  get track() { return track; }, get world() { return world; }, get scene() { return scene; }, get renderer() { return renderer; }, get camera() { return camera; },
  teleport(s, t = 0) { if (player) { player.place(s, t); firstCam = true; } },
  forceFinish() { if (player && state.mode === 'race') { player.place(FINISH_S + 1, 0); } },
};

boot();
