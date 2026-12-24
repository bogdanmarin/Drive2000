import * as THREE from 'three';
import { createTextures } from './textures.js';
import { Track, ROAD_HALF } from './track.js';
import { CARS, createCarMesh } from './cars.js';
import { World } from './world.js';
import { Car, Particles, DIFFICULTY, collideCars, aiInput } from './physics.js';
import { Audio } from './audio.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const forceLow = params.has('lowfx'), forceHQ = params.has('hq');
let lowfx = forceLow || (!forceHQ && detectSoftware());
let pr = parseFloat(params.get('pr') || '0');

function detectSoftware() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    const s = e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    return /swiftshader|llvmpipe|software|mesa offscreen/i.test(s);
  } catch (e) { return false; }
}

function toast(msg, ms = 4200) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.add('hidden'), ms);
}

function safeGet(key, fallback) {
  try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); }
  catch (e) { return fallback; }
}
function safeSet(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
}

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: !lowfx, powerPreference: 'high-performance' });
} catch (e) {
  $('fatal').classList.remove('hidden');
  $('fatal').innerHTML = '<div><h1>WebGL unavailable</h1><p>Route 2000 needs WebGL to render its 3D countryside. Please enable hardware acceleration or try a modern browser.</p></div>';
  throw e;
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setPixelRatio(pr > 0 ? Math.min(3, pr) : Math.min(lowfx ? 0.68 : 1.35, window.devicePixelRatio || 1));
renderer.setSize(innerWidth, innerHeight);
if (!lowfx) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
}
if (lowfx && !forceLow) toast('Software WebGL detected — LOW_FX mode enabled for smooth play.');

const T = createTextures();
const audio = new Audio();
const save = safeGet('route2000_v1', {});
let bestTime = typeof save.best === 'number' ? save.best : null;
let difficulty = DIFFICULTY[save.diff] ? save.diff : 'club';
let selected = CARS[0];

// ---------- MENU SCENE ----------
const menuScene = new THREE.Scene();
menuScene.fog = new THREE.Fog(0xc8dfee, 80, 420);
const menuCam = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 4000);
menuScene.add(new THREE.HemisphereLight(0xd6ebff, 0x6f7e4e, 1.15));
const menuSun = new THREE.DirectionalLight(0xfff0d0, 1.55);
menuSun.position.set(18, 26, -20);
menuScene.add(menuSun);
{
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 20, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){vD=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `varying vec3 vD; void main(){float h=clamp(vD.y,0.0,1.0);
      vec3 c=mix(vec3(0.78,0.88,0.94),vec3(0.18,0.46,0.80),pow(h,0.62));
      c+=vec3(1.0,0.86,0.58)*pow(max(dot(vD,normalize(vec3(0.45,0.62,-0.64))),0.0),90.0)*1.3;
      gl_FragColor=vec4(c,1.0);}`
  }));
  menuScene.add(sky);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshLambertMaterial({ map: T.grass.clone() }));
  ground.material.map.repeat.set(40, 40);
  ground.rotation.x = -Math.PI / 2;
  menuScene.add(ground);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.1, 0.18, 40), new THREE.MeshLambertMaterial({ map: T.asphalt.clone() }));
  pad.material.map.repeat.set(2, 2);
  pad.position.y = 0.05;
  menuScene.add(pad);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(6.9, 0.12, 6, 40), new THREE.MeshLambertMaterial({ color: 0xd8d2c0 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.14;
  menuScene.add(rim);
  // Distant menu scenery so backdrop is coherent
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2;
    const r = 45 + (i % 5) * 16;
    const isCon = i % 2 === 0;
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 3.2, 6), new THREE.MeshLambertMaterial({ color: 0x604733 }));
    trunk.position.y = 1.6; g.add(trunk);
    const c = new THREE.Mesh(isCon ? new THREE.ConeGeometry(2.6, 8, 7) : new THREE.IcosahedronGeometry(2.9, 1),
      new THREE.MeshLambertMaterial({ color: isCon ? 0x2e5234 : 0x477039 }));
    c.position.y = isCon ? 6 : 5; g.add(c);
    g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    menuScene.add(g);
  }
}
const previewPivot = new THREE.Group();
previewPivot.position.y = 0.14;
menuScene.add(previewPivot);
let previewCar = null;
function setPreview(spec) {
  if (previewCar) previewPivot.remove(previewCar);
  previewCar = createCarMesh(spec, T, lowfx);
  previewPivot.add(previewCar);
}

// ---------- RACE SCENE (built lazily) ----------
let raceScene = null, track = null, world = null, particles = null;
let cars = [], player = null, sunLight = null;
let raceBuilt = false;

function buildRace() {
  if (raceBuilt) return;
  raceBuilt = true;
  track = new Track();
  raceScene = new THREE.Scene();
  raceScene.fog = new THREE.Fog(0xc8dfee, lowfx ? 110 : 150, lowfx ? 980 : 1350);
  raceScene.add(new THREE.HemisphereLight(0xd4ebff, 0x6b7b4c, 1.02));
  const amb = new THREE.AmbientLight(0xffffff, 0.16);
  raceScene.add(amb);
  sunLight = new THREE.DirectionalLight(0xfff2d6, 1.42);
  sunLight.position.set(140, 220, -170);
  if (!lowfx) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 20; sunLight.shadow.camera.far = 620;
    sunLight.shadow.camera.left = -85; sunLight.shadow.camera.right = 85;
    sunLight.shadow.camera.top = 85; sunLight.shadow.camera.bottom = -85;
    sunLight.shadow.bias = -0.0008;
    raceScene.add(sunLight.target);
  }
  raceScene.add(sunLight);
  raceScene.add(track.buildMesh(T, lowfx));
  world = new World(track, T, lowfx);
  raceScene.add(world.group);
  particles = new Particles(raceScene, lowfx ? 100 : 180);
}

// ---------- GAME STATE ----------
const state = {
  mode: 'menu', // menu|countdown|race|paused|finish
  cameraMode: 0,
  countdown: 3.5,
  raceTime: 0,
  finishPos: 1,
  newBest: false,
  camPos: new THREE.Vector3(),
  camLook: new THREE.Vector3(),
  camInit: false,
  cinematicT: 0
};
const input = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const keys = {};
const touchInput = { left: false, right: false, gas: false, brake: false, hand: false };
const raceCam = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.15, 5400);
let lastGear = 1;

function startRace() {
  buildRace();
  audio.start();
  // clear old cars
  for (const c of cars) raceScene.remove(c.mesh);
  cars = [];
  const aiSpecs = CARS.filter(c => c.id !== selected.id);
  // shuffle AI specs deterministically by selection
  const start = CARS.indexOf(selected);
  const order = [0, 1, 2, 3].map(i => aiSpecs[(start + i * 2 + 1) % aiSpecs.length]);
  const grid = [
    { s: 38, d: -2.0 }, { s: 32, d: 2.0 }, { s: 26, d: -2.0 }, { s: 20, d: 2.0 }, { s: 14, d: -1.9 }
  ];
  for (let i = 0; i < 5; i++) {
    const spec = i === 4 ? selected : order[i];
    const mesh = createCarMesh(spec, T, lowfx);
    if (!lowfx) {
      mesh.traverse(o => { if (o.isMesh && o.material && o.material.shininess) o.castShadow = true; });
      if (mesh.userData.shadow) mesh.userData.shadow.visible = false;
    }
    raceScene.add(mesh);
    const car = new Car(spec, mesh, track, i < 4, (i % 2 ? 2.0 : -2.0) + (i - 2) * 0.35);
    car.place(grid[i].s, grid[i].d);
    car.gridS = grid[i].s;
    cars.push(car);
  }
  player = cars[4];
  state.mode = 'countdown';
  state.countdown = 3.6;
  state.raceTime = 0;
  state.camInit = false;
  state.cinematicT = 0;
  state.finishPos = 5;
  state.newBest = false;
  lastGear = 1;
  $('menu').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('pauseOverlay').classList.add('hidden');
  $('finishPanel').classList.add('hidden');
  $('countdown').classList.remove('hidden');
  updateTouchVisibility();
}

function returnToMenu() {
  state.mode = 'menu';
  $('menu').classList.remove('hidden');
  $('hud').classList.add('hidden');
  $('pauseOverlay').classList.add('hidden');
  $('finishPanel').classList.add('hidden');
  $('countdown').classList.add('hidden');
  $('touch').classList.remove('on');
  audio.update(0.016, null, false, 'farmland');
}

function resetToRoad() {
  if (!player || state.mode === 'menu') return;
  const n = track.nearest(player.x, player.z);
  player.place(Math.max(8, n.s), Math.max(-3.6, Math.min(3.6, n.d)));
  player.speed = Math.min(player.speed, 8);
  player.slide = 0; player.yawRate = 0;
  state.camInit = false;
  toast('Car reset to road', 1400);
}

function setCamera(mode) {
  state.cameraMode = (mode + 3) % 3;
  toast(['Chase camera', 'Close camera', 'Bonnet camera'][state.cameraMode], 1100);
}

function togglePause() {
  if (state.mode === 'race' || state.mode === 'countdown') {
    state.prevMode = state.mode;
    state.mode = 'paused';
    $('pauseOverlay').classList.remove('hidden');
  } else if (state.mode === 'paused') {
    state.mode = state.prevMode || 'race';
    $('pauseOverlay').classList.add('hidden');
  }
}

function currentInputs() {
  if (state.mode !== 'race' && state.mode !== 'countdown') return { throttle: 0, brake: 0, steer: 0, handbrake: false };
  let steer = 0;
  if (keys.KeyA || keys.ArrowLeft || touchInput.left) steer -= 1;
  if (keys.KeyD || keys.ArrowRight || touchInput.right) steer += 1;
  const throttle = (keys.KeyW || keys.ArrowUp || touchInput.gas) ? 1 : 0;
  const brake = (keys.KeyS || keys.ArrowDown || touchInput.brake) ? 1 : 0;
  const handbrake = !!(keys.Space || touchInput.hand);
  return { steer, throttle, brake, handbrake };
}

function positionOf(car) {
  const s = car.s + Math.max(0, car.speed) * 0.02;
  let p = 1;
  for (const o of cars) if (o !== car && (o.finished ? track.length + 1000 - o.finishTime * 0.001 : o.s) > (car.finished ? track.length + 1000 - car.finishTime * 0.001 : s)) p++;
  return p;
}

function finishRace() {
  player.finished = true;
  player.finishTime = state.raceTime;
  state.mode = 'finish';
  state.finishPos = positionOf(player);
  if (bestTime === null || state.raceTime < bestTime) {
    bestTime = state.raceTime;
    state.newBest = true;
    safeSet('route2000_v1', { best: bestTime, diff: difficulty });
  }
  audio.fanfare();
  $('finishPos').textContent = `P${state.finishPos} / 5`;
  $('finishTime').textContent = fmt(state.raceTime);
  $('finishBest').textContent = fmt(bestTime);
  $('finishCar').textContent = `${selected.name} · ${DIFFICULTY[difficulty].label}`;
  $('finishNew').classList.toggle('hidden', !state.newBest);
  $('finishPanel').classList.remove('hidden');
  $('countdown').classList.add('hidden');
}

function fmt(t) {
  if (t == null) return '--:--.--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

// ---------- RENDER LOOP ----------
const clock = new THREE.Clock();
let hudAccum = 0;
function simulate(dt, time) {
  const diff = DIFFICULTY[difficulty];
  const inp = currentInputs();
  player._input = inp;
  if (state.mode === 'countdown') {
    const prev = Math.ceil(state.countdown);
    state.countdown -= dt;
    const now = Math.ceil(state.countdown);
    const label = state.countdown > 0.4 ? Math.max(1, now) : 'GO!';
    $('countNum').textContent = label;
    if (now !== prev && now > 0) audio.beep(520, 0.15, 0.2, 'triangle');
    if (state.countdown <= 0.4 && prev > 0) audio.beep(880, 0.35, 0.24, 'triangle');
    if (state.countdown <= 0) {
      state.mode = 'race';
      $('countdown').classList.add('hidden');
    }
  }
  const driving = state.mode === 'race' || state.mode === 'finish';
  if (driving) {
    if (state.mode === 'race') state.raceTime += dt;
    for (const c of cars) {
      let ci;
      if (c === player) {
        ci = state.mode === 'finish' ? aiInput(c, cars, world, diff, player) : inp;
        if (state.mode === 'finish') {
          ci.throttle = Math.max(0, 0.35 - c.speed * 0.045);
          ci.steer = Math.max(-0.5, Math.min(0.5, ci.steer));
        }
      } else ci = aiInput(c, cars, world, diff, player);
      c.update(dt, ci, world, particles, audio, diff, player);
      c._input = ci;
      if (c.gear !== lastGear && c === player) { audio.shift(); lastGear = c.gear; }
      if (c === player && !c.finished && c.s >= track.finishS && state.mode === 'race') finishRace();
    }
    collideCars(cars, particles, audio, impact => {
      player.shake = Math.max(player.shake, 0.3 + impact * 0.5);
    });
    world.update(dt, time);
    particles.update(dt);
    audio.update(dt, player, true, track.regionAt(player.s).id);
    if (player.offroad && Math.abs(player.speed) > 7 && Math.random() < dt * 14) {
      particles.emit(player.x, player.y + 0.25, player.z, 2, player.inWater ? 0x8db9c4 : 0xb6a077, 2, 2, 0.75);
    }
    if (player.shake > 0) player.shake = Math.max(0, player.shake - dt * 1.6);
    if (!lowfx && sunLight) {
      sunLight.position.set(player.x + 140, player.y + 220, player.z - 170);
      sunLight.target.position.set(player.x, player.y, player.z);
      sunLight.target.updateMatrixWorld();
    }
  } else {
    world.update(dt * 0.3, time);
    audio.update(dt, null, false, 'farmland');
  }
  updateCamera(dt, time);
  hudAccum += dt;
  if (hudAccum > 0.06) { hudAccum = 0; updateHUD(); }
}

function frame() {
  requestAnimationFrame(frame);
  const raw = Math.min(0.4, clock.getDelta());
  const time = clock.elapsedTime;
  try {
    if (state.mode === 'menu') {
      previewPivot.rotation.y += raw * 0.42;
      const a = time * 0.10;
      menuCam.position.set(Math.sin(a) * 8.8, 3.1 + Math.sin(time * 0.35) * 0.25, Math.cos(a) * 8.8);
      menuCam.lookAt(0, 0.85, 0);
      renderer.render(menuScene, menuCam);
      return;
    }
    if (!raceBuilt) return;
    if (state.mode !== 'paused') {
      const steps = Math.max(1, Math.min(14, Math.ceil(raw / 0.03)));
      const dt = raw / steps;
      for (let i = 0; i < steps; i++) simulate(dt, time);
    }
    renderer.render(raceScene, raceCam);
  } catch (err) {
    console.error(err);
    toast('Runtime issue: ' + (err && err.message ? err.message : 'unknown'));
  }
}

function updateCamera(dt, time) {
  const c = player;
  const f = c.forward, r = c.right;
  let desired = new THREE.Vector3(), look = new THREE.Vector3();
  let fov = 62;
  if (state.mode === 'finish') {
    state.cinematicT += dt;
    const a = state.cinematicT * 0.24 + 0.6;
    desired.set(c.x + Math.cos(a) * 13 - f.x * 5, c.y + 5.2 + Math.sin(a * 0.7) * 1.4, c.z + Math.sin(a) * 13 - f.z * 5);
    // Aim slightly toward lake / belvedere vista
    const L = track.lake;
    look.set(c.x * 0.6 + L.x * 0.4, c.y + 1.4, c.z * 0.6 + L.z * 0.4);
    fov = 56;
  } else if (state.cameraMode === 0) {
    const back = 6.5 + Math.min(2.0, Math.abs(c.speed) * 0.03);
    desired.set(c.x - f.x * back, c.y + 2.55, c.z - f.z * back);
    look.set(c.x + f.x * 8, c.y + 1.10, c.z + f.z * 8);
    fov = 60 + Math.min(14, Math.abs(c.speed) * 0.23);
  } else if (state.cameraMode === 1) {
    desired.set(c.x - f.x * 4.5, c.y + 1.85, c.z - f.z * 4.5);
    look.set(c.x + f.x * 12, c.y + 1.05, c.z + f.z * 12);
    fov = 64 + Math.min(14, Math.abs(c.speed) * 0.22);
  } else {
    desired.set(c.x + f.x * 0.55 + r.x * 0.0, c.y + c.spec.beltH + 0.22, c.z + f.z * 0.55);
    look.set(c.x + f.x * 20, c.y + c.spec.beltH + 0.05, c.z + f.z * 20);
    fov = 66 + Math.min(12, Math.abs(c.speed) * 0.2);
    state.camPos.copy(desired);
    state.camLook.copy(look);
    raceCam.position.copy(desired);
    raceCam.lookAt(look);
    raceCam.fov = fov; raceCam.updateProjectionMatrix();
    return;
  }
  if (!state.camInit) {
    state.camPos.copy(desired); state.camLook.copy(look); state.camInit = true;
  } else {
    const k = 1 - Math.exp(-dt * (state.mode === 'finish' ? 2.2 : 7.5));
    state.camPos.lerp(desired, k);
    state.camLook.lerp(look, Math.min(1, k * 1.4));
  }
  raceCam.position.copy(state.camPos);
  if (c.shake > 0.001) {
    raceCam.position.x += (Math.random() - 0.5) * c.shake * 0.55;
    raceCam.position.y += (Math.random() - 0.5) * c.shake * 0.45;
  }
  raceCam.lookAt(state.camLook);
  // subtle lean into corners
  raceCam.rotateZ(Math.max(-0.035, Math.min(0.035, -c.yawRate * 0.018)));
  raceCam.fov += (fov - raceCam.fov) * Math.min(1, dt * 4);
  raceCam.updateProjectionMatrix();
}

const mapCanvas = $('minimap');
const mctx = mapCanvas.getContext('2d');
let mapBounds = null;
function computeMapBounds() {
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const p of track.pos) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  const pad = 22;
  mapBounds = { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
}
function mapPt(x, z) {
  const b = mapBounds, w = mapCanvas.width, h = mapCanvas.height;
  return [12 + (x - b.minX) / (b.maxX - b.minX) * (w - 24), 12 + (z - b.minZ) / (b.maxZ - b.minZ) * (h - 24)];
}
function drawMinimap() {
  if (!mapBounds) computeMapBounds();
  const w = mapCanvas.width, h = mapCanvas.height;
  mctx.clearRect(0, 0, w, h);
  mctx.strokeStyle = 'rgba(235,228,205,0.85)'; mctx.lineWidth = 2.4;
  mctx.beginPath();
  for (let i = 0; i <= track.N; i += 6) {
    const [x, y] = mapPt(track.pos[i].x, track.pos[i].z);
    if (i === 0) mctx.moveTo(x, y); else mctx.lineTo(x, y);
  }
  mctx.stroke();
  const [fx, fy] = mapPt(track.point(track.finishS, 0).x, track.point(track.finishS, 0).z);
  mctx.fillStyle = '#e3b354'; mctx.fillRect(fx - 3, fy - 3, 6, 6);
  for (const c of cars) {
    const [x, y] = mapPt(c.x, c.z);
    mctx.fillStyle = c === player ? '#e34b38' : '#7fb9e8';
    mctx.beginPath(); mctx.arc(x, y, c === player ? 4 : 3, 0, 6.28); mctx.fill();
  }
}

function updateHUD() {
  const pos = positionOf(player);
  $('posNum').innerHTML = `P${pos} <small>/ 5</small>`;
  $('hudTime').textContent = fmt(state.raceTime);
  $('hudBest').textContent = fmt(bestTime);
  $('sectionName').textContent = track.regionAt(player.s).name;
  $('progFill').style.width = `${Math.max(0, Math.min(100, player.s / track.finishS * 100))}%`;
  $('speedVal').innerHTML = `${Math.round(Math.abs(player.speed) * 3.6)}<small>KM/H</small>`;
  $('gearVal').textContent = player.gear === 0 ? 'R' : String(player.gear);
  $('rpmFill').style.width = `${Math.max(4, Math.min(100, (player.rpm - 1000) / 7200 * 100))}%`;
  $('offroadWarn').classList.toggle('hidden', !(player.offroad || player.inWater));
  $('offroadWarn').textContent = player.inWater ? 'WATER — PRESS R TO RESET' : 'OFF ROAD — GRIP LOST';
  drawMinimap();
}

// ---------- UI WIRING ----------
function renderCarList() {
  const el = $('carList');
  el.innerHTML = '';
  CARS.forEach((c, i) => {
    const b = document.createElement('button');
    b.className = 'card' + (c === selected ? ' sel' : '');
    const hex = '#' + c.color.toString(16).padStart(6, '0');
    b.innerHTML = `<span class="swatch" style="background:${hex}"></span>
      <span><span class="cname">${c.name}</span><br><span class="cera">${c.era} · ${c.cls}</span></span>
      <span class="cnum">${String(i + 1).padStart(2, '0')}</span>`;
    b.onclick = () => selectCar(c);
    el.appendChild(b);
  });
}
function renderDetail() {
  const s = selected;
  $('detailName').textContent = s.name;
  $('detailEra').textContent = `${s.era} · ${s.cls}`;
  $('detailDesc').textContent = s.desc;
  const set = (id, v, unit) => {
    $('bar' + id).style.width = v + '%';
    $('val' + id).textContent = unit;
  };
  set('Top', s.stats.top, `${s.stats.top} km/h`);
  set('Acc', s.stats.accel, `${s.stats.accel}/100`);
  set('Grip', s.stats.grip, `${s.stats.grip}/100`);
  setPreview(s);
}
function selectCar(c) {
  selected = c;
  audio.start();
  audio.beep(480, 0.05, 0.08, 'triangle');
  renderCarList(); renderDetail();
}
function renderDiff() {
  document.querySelectorAll('.pill').forEach(p => p.classList.toggle('sel', p.dataset.diff === difficulty));
  $('menuBest').textContent = fmt(bestTime);
}

document.querySelectorAll('.pill').forEach(p => p.onclick = () => {
  difficulty = p.dataset.diff;
  safeSet('route2000_v1', { best: bestTime, diff: difficulty });
  audio.start(); audio.beep(560, 0.06, 0.08, 'triangle');
  renderDiff();
});
$('startBtn').onclick = () => startRace();
$('againBtn').onclick = () => startRace();
$('finishGarage').onclick = () => returnToMenu();
$('resumeBtn').onclick = () => togglePause();
$('restartBtn').onclick = () => startRace();
$('pauseGarage').onclick = () => returnToMenu();
$('pauseBtn').onclick = () => togglePause();
$('camBtn').onclick = () => setCamera(state.cameraMode + 1);
$('resetBtn').onclick = () => resetToRoad();
$('muteBtn').onclick = () => {
  audio.start(); audio.setMuted(!audio.muted);
  $('muteBtn').textContent = audio.muted ? 'SND OFF' : 'SND ON';
  $('menuMute').textContent = audio.muted ? 'SOUND OFF' : 'SOUND ON';
};
$('menuMute').onclick = () => $('muteBtn').onclick();

function updateTouchVisibility() {
  const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0 || params.has('touch');
  $('touch').classList.toggle('on', isTouch && state.mode !== 'menu');
}
const bindHold = (id, key) => {
  const el = $(id);
  const set = v => { touchInput[key] = v; el.classList.toggle('press', v); audio.start(); };
  el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); set(true); });
  el.addEventListener('pointerup', e => { e.preventDefault(); set(false); });
  el.addEventListener('pointercancel', () => set(false));
};
bindHold('tLeft', 'left'); bindHold('tRight', 'right');
bindHold('tGas', 'gas'); bindHold('tBrake', 'brake'); bindHold('tHand', 'hand');

window.addEventListener('keydown', e => {
  audio.start();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true;
  if (e.code === 'Escape') togglePause();
  if (e.code === 'KeyC') setCamera(state.cameraMode + 1);
  if (e.code === 'KeyR') resetToRoad();
  if (e.code === 'KeyM') $('muteBtn').onclick();
  if (state.mode === 'menu') {
    if (e.code === 'ArrowRight' || e.code === 'KeyD') selectCar(CARS[(CARS.indexOf(selected) + 1) % CARS.length]);
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') selectCar(CARS[(CARS.indexOf(selected) + CARS.length - 1) % CARS.length]);
    if (e.code === 'Enter') startRace();
  }
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
window.addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  menuCam.aspect = raceCam.aspect = innerWidth / innerHeight;
  menuCam.updateProjectionMatrix(); raceCam.updateProjectionMatrix();
  updateTouchVisibility();
});
window.addEventListener('error', e => toast('Error: ' + e.message));
window.addEventListener('unhandledrejection', e => toast('Error: ' + (e.reason && e.reason.message || 'promise')));

window.__R2 = { state, renderer, get player() { return player; }, get track() { return track; }, get raceScene() { return raceScene; }, get world() { return world; }, get cars() { return cars; } };
renderCarList(); renderDetail(); renderDiff();
requestAnimationFrame(frame);
