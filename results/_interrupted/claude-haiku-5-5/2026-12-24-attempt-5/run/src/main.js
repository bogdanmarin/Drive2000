// Route 2000 - main application: setup, game loop, race logic, HUD, input.
'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---------- Toast ----------
  function toast(msg) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
  }
  window.addEventListener('error', (e) => { try { toast('Error: ' + (e.message || 'unknown')); } catch (_) {} });

  // ---------- Quality / WebGL detection ----------
  const params = new URLSearchParams(location.search);
  function detectLowFx(gl) {
    if (params.has('lowfx')) return true;
    if (params.has('hq')) return false;
    try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      if (/swiftshader|llvmpipe|software/i.test(String(r))) return true;
    } catch (e) {}
    return false;
  }

  // ---------- Setup canvas and renderer ----------
  const canvas = $('gl');
  let rend = null, lowfx = false;
  try {
    rend = new R.Renderer(canvas, { lowfx: false });
  } catch (e) {
    const m = $('nogl'); if (m) m.style.display = 'flex';
    throw e;
  }
  const gl = rend.gl;
  lowfx = detectLowFx(gl);
  const pr = parseFloat(params.get('pr')) || (lowfx ? 0.75 : Math.min(1.5, window.devicePixelRatio || 1));
  G.lowfx = lowfx;

  function resize() {
    const w = Math.floor(window.innerWidth * pr), h = Math.floor(window.innerHeight * pr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------- World ----------
  W.init();
  SC.build(gl);
  const M = SC.meshes;
  const carCache = {};
  function carFor(id) {
    if (!carCache[id]) carCache[id] = CARS.get(gl, id);
    return carCache[id];
  }

  // ---------- Sky ----------
  // Clear colour uses sky gradient approximated; fog colour matches horizon.
  const SKY = [0.55, 0.78, 0.95];
  const FOG = [0.70, 0.84, 0.94];

  // ---------- Game state ----------
  const prefs = G.loadPrefs();
  const state = {
    mode: 'menu',        // menu | countdown | race | finished | paused
    diff: prefs.diff,
    carId: 'vantage',
    best: prefs.best,
    t: 0, countdown: 3.0, goT: 0,
    player: null, ais: [], results: null,
    cam: 'chase', camPos: [0, 5, -10], camTgt: [0, 1, 0],
    shake: 0, muted: false,
    pos: 1,
  };

  function startRace(carId) {
    const start = W.at(0);
    const p = G.makeCar(carFor(carId).def, start.x, start.z, Math.atan2(start.tx, start.tz));
    p.y = W.groundY(p.x, p.z);
    p.isPlayer = true; p.label = 'You';
    state.player = p;
    state.ais = [];
    const ids = G.AI_DEF.slice();
    for (let i = 0; i < 3; i++) {
      const id = ids[i];
      const off = (i + 1) * 9;
      const pos = W.at(-off);
      const ai = G.makeCar(carFor(id).def, start.x - start.tx*off + (i%2?2:-2)*start.tz, start.z - start.tz*off - (i%2?2:-2)*start.tx, Math.atan2(start.tx, start.tz));
      ai.isAI = true; ai.label = ['Vaux', 'Brigand', 'Ostra'][i];
      ai.ai = { lane: (i % 2 ? 1 : -1) * 1.2, aggr: 0.4 + i*0.1 };
      ai.color = carFor(id).def.color;
      ai.carId = id;
      state.ais.push(ai);
    }
    state.mode = 'countdown';
    state.countdown = 3.2;
    state.t = 0;
    state.results = null;
    state.finished = false;
    hideOverlays();
    setHud(true);
    sfx.start && sfx.start();
  }

  // ---------- Input ----------
  const keys = {};
  const touch = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'KeyC' && state.mode === 'race') { state.cam = state.cam === 'chase' ? 'close' : state.cam === 'close' ? 'hood' : 'chase'; }
    if (e.code === 'KeyM') toggleMute();
    if (e.code === 'Escape') togglePause();
    if (e.code === 'KeyR' && state.mode === 'race') resetCar();
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function readInput() {
    const throttle = (keys.KeyW || keys.ArrowUp ? 1 : 0) + touch.throttle;
    const brake = (keys.KeyS || keys.ArrowDown ? 1 : 0) + touch.brake;
    const steer = clamp((keys.KeyA || keys.ArrowLeft ? -1 : 0) + (keys.KeyD || keys.ArrowRight ? 1 : 0) + touch.steer, -1, 1);
    const handbrake = !!(keys.Space) || touch.handbrake;
    return { throttle: clamp(throttle, 0, 1), brake: clamp(brake, 0, 1), steer, handbrake };
  }

  function resetCar() {
    const p = state.player;
    if (!p) return;
    // find nearest road position
    const pr = W.project(p.x, p.z);
    const s = Math.max(0, pr.dist - 2);
    const at = W.at(s);
    p.x = at.x; p.z = at.z; p.yaw = Math.atan2(at.tx, at.tz);
    p.vx = p.vz = 0; p.yawRate = 0; p.steer = 0;
    p.y = W.groundY(p.x, p.z);
    toast('Reset to road');
  }

  // ---------- Pause / mute ----------
  function togglePause() {
    if (state.mode === 'race' || state.mode === 'countdown') { state.mode = 'paused'; $('pause').classList.add('show'); }
    else if (state.mode === 'paused') { state.mode = state.countdown > 0 ? 'countdown' : 'race'; $('pause').classList.remove('show'); }
  }
  function toggleMute() {
    state.muted = !state.muted;
    if (window.AU) AU.setMuted(state.muted);
    toast(state.muted ? 'Muted' : 'Sound on');
  }

  // ---------- Overlays ----------
  function hideOverlays() {
    $('menu').classList.add('hidden');
    $('results').classList.remove('show');
    $('pause').classList.remove('show');
  }
  function setHud(on) { $('hud').classList.toggle('show', on); $('touch').classList.toggle('show', on); }

  // ---------- Garage / menu UI ----------
  function buildMenu() {
    const grid = $('cars');
    grid.innerHTML = '';
    for (const def of CARS.DEFS) {
      const card = document.createElement('div');
      card.className = 'car' + (def.id === state.carId ? ' sel' : '');
      const bar = (v) => `<div class="bar"><i style="width:${Math.round(v*100)}%"></i></div>`;
      card.innerHTML = `<div class="nm">${def.name}</div><div class="tag">${def.tag}</div>
        <div class="st"><span>Top</span>${bar(def.stats.top)}<span>Accel</span>${bar(def.stats.accel)}<span>Grip</span>${bar(def.stats.grip)}</div>
        <div class="desc">${def.desc}</div>`;
      card.onclick = () => { state.carId = def.id; buildMenu(); };
      grid.appendChild(card);
    }
    const pills = $('diffs');
    pills.innerHTML = '';
    for (const k of Object.keys(G.DIFF)) {
      const b = document.createElement('button');
      b.className = 'pill' + (state.diff === k ? ' sel' : '');
      b.textContent = G.DIFF[k].name;
      b.onclick = () => { state.diff = k; G.store.set('route2000.diff', k); buildMenu(); };
      pills.appendChild(b);
    }
    $('best').textContent = state.best ? fmtTime(state.best) : '--:--.---';
    $('menu').classList.remove('hidden');
  }
  function fmtTime(t) {
    if (t == null || !isFinite(t)) return '--:--.---';
    const m = Math.floor(t/60), s = (t%60);
    return `${String(m).padStart(2,'0')}:${s.toFixed(2).padStart(5,'0')}`;
  }

  $('start').onclick = () => { ensureAudio(); startRace(state.carId); };
  $('again').onclick = () => { ensureAudio(); startRace(state.carId); };
  $('garage').onclick = () => { hideOverlays(); setHud(false); state.mode = 'menu'; buildMenu(); };
  $('resume').onclick = () => togglePause();
  $('pausegarage').onclick = () => { $('pause').classList.remove('show'); setHud(false); state.mode = 'menu'; buildMenu(); };
  $('mutebtn').onclick = toggleMute;
  $('camb').onclick = () => { state.cam = state.cam === 'chase' ? 'close' : state.cam === 'close' ? 'hood' : 'chase'; };
  $('resetb').onclick = () => resetCar();
  $('pausebtn').onclick = () => togglePause();

  // Touch controls
  function bindHold(id, fn) {
    const el = $(id); if (!el) return;
    const on = (e) => { e.preventDefault(); fn(true); };
    const off = (e) => { e.preventDefault(); fn(false); };
    el.addEventListener('touchstart', on, { passive: false });
    el.addEventListener('touchend', off, { passive: false });
    el.addEventListener('touchcancel', off, { passive: false });
    el.addEventListener('mousedown', on);
    el.addEventListener('mouseup', off);
    el.addEventListener('mouseleave', off);
  }
  bindHold('tgas', (v) => touch.throttle = v ? 1 : 0);
  bindHold('tbrk', (v) => touch.brake = v ? 1 : 0);
  bindHold('thb', (v) => touch.handbrake = v);
  bindHold('tleft', (v) => touch.steer = v ? -1 : (touch.steer < 0 ? 0 : touch.steer));
  bindHold('tright', (v) => touch.steer = v ? 1 : (touch.steer > 0 ? 0 : touch.steer));

  // ---------- Audio (lazy, after gesture) ----------
  let sfx = {};
  function ensureAudio() { if (window.AU) AU.init(); }

  // ---------- Race logic ----------
  function updateAI(ai, dt, player) {
    // Target: follow route at lane offset, speed by difficulty
    const dif = G.DIFF[state.diff];
    const pr = W.project(ai.x, ai.z);
    const look = W.at(pr.dist + 14);
    // desired speed = base * diff, slower into corners
    const curv = Math.abs(W.at(pr.dist + 25).tx * pr.tz - W.at(pr.dist + 25).tz * pr.tx);
    const base = G.carParams(ai.def).maxSpeed * dif.aiSpeed * (0.82 + 0.18*(ai.ai.aggr));
    const target = base * (1 - curv * 2.2);
    const laneOff = ai.ai.lane + Math.sin(state.t*0.5 + ai.ai.aggr*6) * 0.8;
    const tx = look.x - look.tz*laneOff * 0, tz = look.z;
    // steer towards lane target
    const lx = look.x + (-look.tz)*laneOff, lz = look.z + look.tx*laneOff;
    const dx = lx - ai.x, dz = lz - ai.z;
    const desired = Math.atan2(dx, dz);
    let d = desired - ai.yaw;
    while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
    const steer = clamp(d * 2.4, -1, 1);
    // avoidance from player
    if (player) {
      const ex = player.x - ai.x, ez = player.z - ai.z, ed = Math.hypot(ex, ez);
      if (ed < 9 && ed > 0.1) {
        const relF = ex*Math.sin(ai.yaw) + ez*Math.cos(ai.yaw);
        if (relF > 0 && relF < 9) {
          ai.ai.lane += (ex*Math.cos(ai.yaw) - ez*Math.sin(ai.yaw) > 0 ? -1 : 1) * dt * 0.8;
        }
      }
    }
    ai.ai.lane = clamp(ai.ai.lane, -3.2, 3.2);
    const sp = Math.hypot(ai.vx, ai.vz);
    const throttle = sp < target ? 1 : 0.0;
    const brake = sp > target * 1.05 ? 1 : 0;
    G.stepCar(ai, { throttle, brake, steer, handbrake: false }, dt, { surf: SURF.road, aiMul: dif.aiSpeed });
  }

  const SURF = {
    road: { drag: 0, grip: 1.0, speedCap: 1.0 },
    grass: { drag: 0.6, grip: 0.55, speedCap: 0.6 },
    water: { drag: 2.0, grip: 0.3, speedCap: 0.25 },
  };

  function surfaceAt(c) {
    const pr = W.project(c.x, c.z);
    if (W.inLake(c.x, c.z) && c.y < W.LAKE.y + 0.5) return SURF.water;
    const off = Math.abs(pr.lat);
    if (off < W.ROAD_HALF) return SURF.road;
    if (off < W.ROAD_HALF + W.SHOULDER) return { drag: 0.15, grip: 0.9, speedCap: 0.9 };
    return SURF.grass;
  }

  // Collide a car with scenery colliders (circle). Pushes out, reduces speed.
  function collideWorld(c, dt) {
    for (const k of SC.colliders) {
      if (!k.alive) continue;
      const dx = c.x - k.x, dz = c.z - k.z;
      const d = Math.hypot(dx, dz), R0 = k.r + 1.1;
      if (d >= R0 || d < 0.001) continue;
      const nx = dx/d, nz = dz/d;
      // push out
      const pen = R0 - d;
      c.x += nx*pen; c.z += nz*pen;
      const vn = c.vx*nx + c.vz*nz;
      if (vn < 0) {
        const hard = -vn;
        const restitution = (k.kind === 'rock' || k.kind === 'building') ? 0.45 : 0.1;
        c.vx -= (1 + restitution) * vn * nx;
        c.vz -= (1 + restitution) * vn * nz;
        if (hard > 3) {
          if (k.kind === 'rock' || k.kind === 'building') { thud(hard); shake(0.6); spawnDust(c.x, c.z, 4); }
          else if (k.kind === 'tree' || k.kind === 'bush') { leaves(hard); shake(0.2); }
          else if (k.kind === 'hay' || k.kind === 'post' || k.kind === 'fence') { knock(hard); k.alive = k.kind === 'hay' ? false : k.alive; }
        }
        c.hits++;
        // foliage slows heavily
        if (k.kind === 'tree' || k.kind === 'bush') { c.vx *= 0.8; c.vz *= 0.8; }
      }
      if (k.barrier) { c.x -= nx*0.5; c.z -= nz*0.5; }
    }
  }

  // Car-car collision (AI <-> player and AI <-> AI)
  function collideCars(a, b) {
    const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz), R0 = 2.4;
    if (d >= R0 || d < 0.001) return;
    const nx = dx/d, nz = dz/d;
    const pen = (R0 - d) * 0.5;
    a.x += nx*pen; a.z += nz*pen; b.x -= nx*pen; b.z -= nz*pen;
    const rvn = (a.vx-b.vx)*nx + (a.vz-b.vz)*nz;
    if (rvn < 0) {
      const j = -rvn * 0.7;
      a.vx += nx*j*0.5; a.vz += nz*j*0.5; b.vx -= nx*j*0.5; b.vz -= nz*j*0.5;
      a.yawRate += (Math.random()-0.5) * 0.8; b.yawRate -= (Math.random()-0.5) * 0.8;
      if (-rvn > 2) { thud(-rvn); shake(0.5); }
    }
  }

  // ---------- Effects ----------
  function thud(v) { if (window.AU) AU.thud(clamp(v/12, 0.1, 1)); }
  function leaves(v) { if (window.AU) AU.rustle(clamp(v/10, 0.1, 1)); }
  function knock(v) { if (window.AU) AU.thud(0.3); }
  function spawnDust(x, z, n) { /* particles handled in render */ }
  function shake(a) { state.shake = Math.min(1, state.shake + a); }

  // ---------- Camera ----------
  function updateCamera(dt) {
    const c = state.player;
    const yaw = c.yaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    let dist, height, look;
    if (state.cam === 'chase') { dist = 9.5; height = 3.6; look = 1.2; }
    else if (state.cam === 'close') { dist = 6.2; height = 2.3; look = 1.0; }
    else { dist = -0.9; height = 1.25; look = 1.0; }
    const tgt = [c.x - fx*dist, c.y + height, c.z - fz*dist];
    const k = 1 - Math.exp(-dt * 6);
    state.camPos[0] += (tgt[0] - state.camPos[0]) * k;
    state.camPos[1] += (tgt[1] - state.camPos[1]) * k;
    state.camPos[2] += (tgt[2] - state.camPos[2]) * k;
    const lookAt = [c.x + fx*(state.cam === 'hood' ? 8 : 4), c.y + look, c.z + fz*(state.cam === 'hood' ? 8 : 4)];
    state.camTgt = lookAt;
  }

  // ---------- Rendering ----------
  let timeSeconds = 0;
  function render(dt, t) {
    resize();
    gl.clearColor(SKY[0], SKY[1], SKY[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const aspect = canvas.width / canvas.height;
    const fovBase = state.cam === 'hood' ? 1.1 : 1.0;
    const shakeX = (Math.random()-0.5) * state.shake * 0.4;
    const shakeY = (Math.random()-0.5) * state.shake * 0.4;
    state.shake *= Math.exp(-dt*3.5);
    const eye = [state.camPos[0]+shakeX, state.camPos[1]+shakeY, state.camPos[2]];
    const view = R.mat4.lookAt(eye, state.camTgt, [0,1,0]);
    const proj = R.mat4.perspective(fovBase, aspect, 0.4, 2600);
    const vp = R.mat4.mul(proj, view);
    gl.useProgram(rend.prog);
    gl.uniformMatrix4fv(rend.u.uVP, false, vp);
    gl.uniform3f(rend.u.uCamPos, eye[0], eye[1], eye[2]);
    gl.uniform1f(rend.u.uTime, t);
    gl.uniform1f(rend.u.uWind, 1.0);
    gl.uniform3f(rend.u.uSunDir, 0.45, 0.8, 0.35);
    gl.uniform3f(rend.u.uFogCol, FOG[0], FOG[1], FOG[2]);
    gl.uniform1f(rend.u.uAmbient, 0.85);
    gl.uniform1f(rend.u.uBright, 1.0);

    // Terrain/road/water/props
    const id = R.mat4.create();
    draw(M.terrain, id, 0);
    draw(M.road, id, 0);
    draw(M.water, id, 0);
    draw(M.props, id, 0);
    draw(M.misc, id, 0);
    draw(M.rocks, id, 0);
    draw(M.foliage, id, 0.0);

    // Cars
    const cars = [state.player, ...state.ais];
    for (const c of cars) drawCar(c, t);
  }

  function draw(mesh, m, sway) {
    if (!mesh || !mesh.count) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    const stride = 40;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 36);
    gl.uniformMatrix4fv(rend.u.uM, false, m);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  function drawCar(c, t) {
    const cc = carFor(c.carId || c.def.id);
    const pos = [c.x, c.y, c.z];
    const body = R.mat4.trs([c.x, c.y, c.z], c.yaw, c.pitch || 0, c.roll || 0, 1);
    draw(cc.body, body, 0);
    for (const w of cc.wheels) {
      // wheel local: axle along X, rolling around X. Use spin about axle.
      const local = R.mat4.trs([w.x, w.y, w.z], w.front ? c.steer * 0.5 : 0, c.wheelSpin, 0, 1);
      const m = R.mat4.mul(body, local);
      draw(w.mesh, m, 0);
    }
  }

  // ---------- Main loop ----------
  let last = performance.now();
  let tAcc = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    tAcc += dt;
    try {
      update(dt);
      render(dt, tAcc);
      updateHud(dt);
    } catch (e) {
      console.error(e);
      toast('Runtime error: ' + (e && e.message));
    }
    requestAnimationFrame(frame);
  }

  function update(dt) {
    if (state.mode === 'menu') {
      // slowly orbit camera over the car model
      const yawO = tAcc * 0.25;
      state.camPos = [Math.sin(yawO)*-16, 4.5, Math.cos(yawO)*-16 - 0];
      state.camTgt = [0, 1.0, 0];
      // make a fake player for the menu view at route start, so the car stands on the road
      if (!state.menuCar) state.menuCar = G.makeCar(carFor(state.carId).def, 0, 0, 0);
      state.menuCar.carId = state.carId;
      state.menuCar.x = 0; state.menuCar.z = 0; state.menuCar.y = 0; state.menuCar.yaw = 0;
      state.player = state.menuCar;
      state.ais = [];
      updateCameraMenu();
      return;
    }
    if (state.mode === 'paused') return;

    if (state.mode === 'countdown') {
      state.countdown -= dt;
      if (state.countdown <= 0) { state.mode = 'race'; state.goT = 0; toast('GO!'); }
      updateCar(state.player, dt, true);
      updateCamera(dt);
      updateAIs(dt);
      return;
    }
    if (state.mode === 'race') {
      state.t += dt;
      updateCar(state.player, dt, false);
      updateAIs(dt);
      updateCamera(dt);
      updateProgress();
      return;
    }
    if (state.mode === 'finished') {
      // coast player to stop then auto-pilot the camera to finish vista
      state.player.finishT += dt;
      updateCar(state.player, dt, true);
      updateAIs(dt);
      updateCameraFinish(dt);
      return;
    }
  }

  function updateCameraMenu() {
    const c = state.player;
    if (!c) return;
    const k = 1;
    state.camPos[0] = state.camPos[0];
    state.camPos[1] = state.camPos[1];
  }
  function updateCameraFinish(dt) {
    // slow orbit above the lake vista
    const yaw = state.finishYaw || (state.finishYaw = 0);
    const r = 40, cx = W.LAKE.x, cz = W.LAKE.z;
    const ang = state.finishAng = (state.finishAng || 0) + dt * 0.04;
    state.camPos = [cx + Math.cos(ang)*r, 14, cz + Math.sin(ang)*r];
    state.camTgt = [cx, 2, cz];
  }

  function updateCar(c, dt, frozen) {
    if (!c) return;
    const inp = frozen ? { throttle: 0, brake: 0, steer: 0, handbrake: false } : readInput();
    if (state.mode === 'finished' || (state.mode === 'countdown' && !frozen)) { /* no-op */ }
    // Countdown: car is held
    if (state.mode === 'countdown') { c.vx = c.vz = 0; c.yawRate = 0; }
    const surf = surfaceAt(c);
    G.stepCar(c, inp, dt, { surf });
    collideWorld(c, dt);
    // ground height
    c.y = W.groundY(c.x, c.z);
    // lake: sink and trap
    if (W.inLake(c.x, c.z) && c.y < W.LAKE.y + 0.1) c.inWater = true; else c.inWater = false;
    // lap progress
    const pr = W.project(c.x, c.z);
    if (!c.progress) c.progress = 0;
    c.s = pr.dist;
    // finish detection: passed near route end
    if (!c.finished && state.mode === 'race' && c.s >= W.C.len - 6) {
      c.finished = true; c.finishTime = state.t;
      finishRace();
    }
    // pitch/roll visual (roll with lateral speed)
    c.roll = clamp(-(c.lv || 0) * 0.02, -0.12, 0.12);
    c.pitch = clamp((c.fv || 0) * 0.0, -0.1, 0.1);
    // wheel spin rate
  }

  function updateAIs(dt) {
    for (const ai of state.ais) {
      if (ai.finished) { G.stepCar(ai, {throttle:0,brake:1,steer:0,handbrake:false}, dt, {surf: SURF.road}); continue; }
      updateAI(ai, dt, state.player);
      collideWorld(ai, dt);
      ai.y = W.groundY(ai.x, ai.z);
      const pr = W.project(ai.x, ai.z); ai.s = pr.dist;
      if (ai.s >= W.C.len - 6 && !ai.finished) { ai.finished = true; ai.finishTime = state.t; }
    }
    // car-car collisions
    const cars = [state.player, ...state.ais];
    for (let i = 0; i < cars.length; i++) for (let j = i+1; j < cars.length; j++) collideCars(cars[i], cars[j]);
  }

  function updateProgress() {
    // positions: higher s is ahead
    const all = [state.player, ...state.ais];
    const sorted = all.slice().sort((a,b) => b.s - a.s);
    state.pos = sorted.indexOf(state.player) + 1;
  }

  function finishRace() {
    state.mode = 'finished';
    const t = state.player.finishTime;
    const isBest = state.best == null || t < state.best;
    if (isBest) { state.best = t; G.store.set('route2000.best', String(t)); }
    state.results = { time: t, pos: state.pos, best: isBest, car: carFor(state.carId).def.name };
    // show results after a short delay
    setTimeout(() => showResults(), 1400);
  }

  function showResults() {
    const r = state.results;
    const posTxt = ['1st','2nd','3rd','4th'][r.pos-1] || (r.pos+'th');
    $('rpos').textContent = posTxt;
    $('rtime').textContent = fmtTime(r.time);
    $('rcar').textContent = r.car;
    $('rbest').textContent = r.best ? 'NEW BEST!' : 'Best ' + fmtTime(state.best);
    $('results').classList.add('show');
  }

  // ---------- HUD ----------
  let hudT = 0;
  function updateHud(dt) {
    if (state.mode !== 'race' && state.mode !== 'countdown' && state.mode !== 'finished') return;
    const c = state.player;
    if (!c) return;
    const kmh = Math.round(c.speed * 3.6 * 1.5); // display scaling
    $('spd').textContent = kmh;
    const rp = G.rpmFromSpeed(c.speed);
    $('gear').textContent = rp.gear;
    $('rpm').textContent = rp.rpm;
    $('rpmbar').style.width = Math.round((rp.rpm / 6900) * 100) + '%';
    $('time').textContent = fmtTime(state.t);
    $('best').textContent = state.best ? fmtTime(state.best) : '--:--.---';
    $('posn').textContent = state.pos + '/4';
    $('sec').textContent = W.sectionName(c.s || 0);
    $('prog').style.width = Math.round(clamp((c.s||0)/W.C.len, 0, 1) * 100) + '%';
    const cd = $('cd');
    if (state.mode === 'countdown') {
      const n = Math.ceil(state.countdown);
      cd.textContent = n > 0 ? String(n) : 'GO!';
      cd.classList.add('show');
    } else cd.classList.remove('show');
  }

  // ---------- Startup ----------
  buildMenu();
  setHud(false);
  $('menu').classList.remove('hidden');
  requestAnimationFrame((n) => { last = n; requestAnimationFrame(frame); });
  if (!window.AU) window.AU = null;
  window.__route2000 = { state, startRace, toast };
})();
