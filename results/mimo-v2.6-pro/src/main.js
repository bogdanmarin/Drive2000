// Route 2000 — bootstrap, renderer, sky, main loop
import * as THREE from 'three';
import { detectSoftwareRenderer, urlFlags, clamp, loadJSON, saveJSON } from './util.js';
import { Course, buildWorldGeometry, WATER_LEVEL } from './track.js';
import { buildWorld, updateWorld } from './world.js';
import { Particles } from './particles.js';
import { AudioEngine } from './audio.js';
import { Input } from './input.js';
import { UI } from './hud.js';
import { Game } from './game.js';

const flags = urlFlags();

function showFatal(msg) {
  const el = document.getElementById('nogl');
  const loading = document.getElementById('loading');
  if (loading) loading.style.display = 'none';
  if (el) {
    el.style.display = 'flex';
    const sub = el.querySelector('.sub');
    if (sub && msg) sub.innerHTML = msg;
  }
}

function toast(msg, ms = 4200) {
  const t = document.getElementById('toast');
  const inner = document.getElementById('toast-inner');
  if (!t) return;
  if (inner) inner.textContent = msg;
  t.style.display = 'block';
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.style.display = 'none'; }, ms);
}

// Visible error reporting — never leave a blank page
window.addEventListener('error', (e) => {
  try {
    toast('An error occurred: ' + (e.message || 'unknown') + ' — the game keeps running.', 6000);
    console.warn('[route2000]', e.message);
  } catch (err) { /* noop */ }
});
window.addEventListener('unhandledrejection', (e) => {
  try {
    toast('Something went wrong: ' + (e.reason && e.reason.message ? e.reason.message : e.reason), 6000);
  } catch (err) { /* noop */ }
});

// ---------------------------------------------------------------------------
// Sky + lighting
// ---------------------------------------------------------------------------
function makeSky(scene, low) {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, '#1f5fb8');
  g.addColorStop(0.32, '#4d8fdd');
  g.addColorStop(0.58, '#8fc0ea');
  g.addColorStop(0.78, '#d8e6ee');
  g.addColorStop(1.0, '#f0e2c8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const skyGeo = new THREE.SphereGeometry(2400, low ? 12 : 24, low ? 8 : 16);
  const skyMat = new THREE.MeshBasicMaterial({
    map: tex, side: THREE.BackSide, fog: false, depthWrite: false,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = -10;
  scene.add(sky);

  // sun disc
  const sc = document.createElement('canvas');
  sc.width = sc.height = 128;
  const sctx = sc.getContext('2d');
  const sg = sctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  sg.addColorStop(0, 'rgba(255,250,220,1)');
  sg.addColorStop(0.16, 'rgba(255,235,180,0.9)');
  sg.addColorStop(0.45, 'rgba(255,210,140,0.28)');
  sg.addColorStop(1, 'rgba(255,200,120,0)');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 128, 128);
  const sunTex = new THREE.CanvasTexture(sc);
  const sun = new THREE.Mesh(
    new THREE.PlaneGeometry(520, 520),
    new THREE.MeshBasicMaterial({
      map: sunTex, transparent: true, depthWrite: false, fog: false,
      blending: THREE.AdditiveBlending,
    })
  );
  sun.position.set(-900, 900, -1300);
  sun.renderOrder = -9;
  scene.add(sun);
  return { sky, sun };
}

function makeLights(scene, low) {
  const hemi = new THREE.HemisphereLight(0xbcd9f2, 0x6c7a52, 1.05);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2d8, 2.05);
  sun.position.set(-260, 340, -320);
  sun.castShadow = !low;
  if (!low) {
    sun.shadow.mapSize.set(2048, 2048);
    const d = 130;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.camera.near = 40;
    sun.shadow.camera.far = 900;
    sun.shadow.bias = -0.0012;
    sun.shadow.normalBias = 0.035;
  }
  scene.add(sun);
  scene.add(sun.target);

  let fill = null;
  if (!low) {
    fill = new THREE.DirectionalLight(0x9dc0e0, 0.36);
    fill.position.set(320, 160, 280);
    scene.add(fill);
  }

  return { hemi, sun, fill };
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function probeWebGL() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
    if (!gl) return { low: false, name: 'none', ok: false };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(
      dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    );
    const low = /swiftshader|llvmpipe|software|basic render|softwarerasterizer/i.test(name);
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return { low, name, ok: true };
  } catch (e) {
    return { low: false, name: 'unknown', ok: false };
  }
}

async function boot() {
  const canvas = document.getElementById('gl');
  const loading = document.getElementById('loading');

  const probe = probeWebGL();
  if (!probe.ok) {
    showFatal('WebGL could not start on this device.');
    return;
  }

  let low = probe.low || flags.lowfx;
  if (flags.hq) low = false;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !low,
      powerPreference: 'high-performance',
      stencil: false,
    });
  } catch (e) {
    showFatal('WebGL could not start on this device.');
    return;
  }

  if (!renderer.getContext()) {
    showFatal('WebGL could not start on this device.');
    return;
  }

  const info = detectSoftwareRenderer(renderer);
  low = low || info.low;
  if (flags.hq) low = false;

  const pixelRatio = flags.pr || (low ? 0.55 : Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !low;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  const fogColor = new THREE.Color(0xbcd3e2);
  scene.fog = new THREE.Fog(fogColor, low ? 260 : 160, low ? 1250 : 1450);

  const camera = new THREE.PerspectiveCamera(
    62, window.innerWidth / window.innerHeight, 0.35, 5200
  );
  camera.position.set(0, 16, -22);

  makeSky(scene, low);
  const lights = makeLights(scene, low);

  // ---- world ----
  const course = new Course();
  const built = buildWorldGeometry(course, { low });
  scene.add(built.group);

  const world = buildWorld(course, { low });
  scene.add(world.group);
  world.water = course._water;

  const particles = new Particles(scene, low ? 320 : 900);
  const audio = new AudioEngine();
  const input = new Input();
  const ui = new UI(course);

  const game = new Game({
    scene, camera, renderer, course, world,
    colliders: [...built.colliders, ...world.colliders],
    particles, audio, ui, input, low,
  });

  // reveal
  if (loading) loading.style.display = 'none';
  if (low) ui.setFxBadge('LOW FX');
  if (info.low && !flags.lowfx && !flags.hq) {
    ui.toast('Software renderer detected — lightweight mode enabled.', 4200);
  }

  // audio unlock on first gesture
  const unlock = () => {
    audio.init();
    audio.resume();
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
  window.addEventListener('touchstart', unlock, { once: true });

  // resize
  const onResize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 120));

  // main loop — fixed simulation step with a render-driven clock
  let last = performance.now();
  const FIXED = 1 / 60;
  let acc = 0;
  let fpsAcc = 0, fpsCount = 0, fpsTimer = 0;

  function simulate(steps) {
    for (let i = 0; i < steps; i++) game.update(FIXED);
    updateWorld(world, FIXED * steps, performance.now() / 1000, camera.position);
    particles.update(FIXED * steps);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dtRaw = (now - last) / 1000;
    last = now;

    try {
      // adaptive quality: if we are struggling, lower the pixel ratio once
      fpsAcc += dtRaw; fpsCount++; fpsTimer += dtRaw;
      if (fpsTimer > 2.5 && fpsCount > 4) {
        const avg = fpsAcc / fpsCount;
        fpsTimer = 0; fpsAcc = 0; fpsCount = 0;
        if (avg > 0.055 && renderer.getPixelRatio() > 0.42) {
          renderer.setPixelRatio(Math.max(0.42, renderer.getPixelRatio() * 0.78));
          renderer.setSize(window.innerWidth, window.innerHeight);
          ui.toast('Smoothing performance — reduced render resolution.', 2600);
        }
      }

      acc += Math.min(dtRaw, 0.25);
      let steps = 0;
      while (acc >= FIXED && steps < 12) {
        game.update(FIXED);
        acc -= FIXED;
        steps++;
      }
      if (acc > FIXED) acc = FIXED;
      updateWorld(world, Math.min(dtRaw, 0.25), now / 1000, camera.position);
      particles.update(Math.min(dtRaw, 0.25));

      // keep shadow frustum near the player
      const focus = game.player ? game.player.pos : (game.previewMesh ? game.previewMesh.position : camera.position);
      if (!low) {
        lights.sun.position.set(focus.x - 190, focus.y + 250, focus.z - 240);
        lights.sun.target.position.copy(focus);
        lights.sun.target.updateMatrixWorld();
      }

      renderer.render(scene, camera);
    } catch (err) {
      console.error('[route2000] frame error', err);
      toast('Render error: ' + (err && err.message ? err.message : err), 5000);
    }
  }
  requestAnimationFrame(frame);

  // expose for tests
  window.__r2k = {
    game, course, renderer, scene, camera, ui, audio, low, flags, THREE,
    step(seconds = 1) {
      const n = Math.min(1200, Math.round(seconds * 60));
      for (let i = 0; i < n; i++) game.update(1 / 60);
      updateWorld(world, seconds, performance.now() / 1000, camera.position);
      particles.update(seconds);
    },
  };
}

boot().catch((err) => {
  console.error(err);
  showFatal('Startup failed: ' + (err && err.message ? err.message : err));
});
