// Procedural audio via Web Audio: engine, tyres, wind, impacts, birds and ambience.
let ctx = null, master = null, sfxBus = null, ambBus = null;
let muted = false;
let engine = null, wind = null, tyre = null, gravel = null, amb = null;
let birdTimer = 0, cricket = null;
let region = 'forest';
let lastRegion = '';

export function initAudio() {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
    ambBus = ctx.createGain(); ambBus.gain.value = 0.5; ambBus.connect(master);
    startEngine();
    startWind();
    startTyre();
    startAmbience();
  } catch (e) { ctx = null; }
  return ctx;
}

export function resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); }

export function setMuted(m) {
  muted = m;
  if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.05);
}
export function isMuted() { return muted; }

function noiseBuffer(seconds = 2) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function startEngine() {
  // Layered oscillators: fundamental, 2nd, 3rd harmonics + saw; exhaust rasp via bandpass noise
  const g = ctx.createGain(); g.gain.value = 0;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1200;
  const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
  const o2 = ctx.createOscillator(); o2.type = 'square';
  const o3 = ctx.createOscillator(); o3.type = 'triangle';
  const sub = ctx.createOscillator(); sub.type = 'sine';
  const g1 = ctx.createGain(); g1.gain.value = 0.18;
  const g2 = ctx.createGain(); g2.gain.value = 0.08;
  const g3 = ctx.createGain(); g3.gain.value = 0.1;
  const gs = ctx.createGain(); gs.gain.value = 0.12;
  o1.connect(g1); o2.connect(g2); o3.connect(g3); sub.connect(gs);
  g1.connect(f); g2.connect(f); g3.connect(f); gs.connect(f);
  f.connect(g); g.connect(sfxBus);
  // rasp (noise through bandpass)
  const rn = ctx.createBufferSource(); rn.buffer = noiseBuffer(); rn.loop = true;
  const rbp = ctx.createBiquadFilter(); rbp.type = 'bandpass'; rbp.frequency.value = 500; rbp.Q.value = 1.4;
  const rg = ctx.createGain(); rg.gain.value = 0.0;
  rn.connect(rbp); rbp.connect(rg); rg.connect(g);
  o1.start(); o2.start(); o3.start(); sub.start(); rn.start();
  engine = { g, f, o1, o2, o3, sub, rg, rbp };
}

function startWind() {
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(3); src.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 500;
  const g = ctx.createGain(); g.gain.value = 0;
  src.connect(bp); bp.connect(g); g.connect(ambBus);
  src.start();
  wind = { g, bp };
}

function startTyre() {
  // Gravel / surface noise
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(2); src.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.7;
  const g = ctx.createGain(); g.gain.value = 0;
  src.connect(bp); bp.connect(g); g.connect(sfxBus);
  src.start();
  gravel = { g, bp };
  // Tyre squeal: triangle with vibrato
  const so = ctx.createOscillator(); so.type = 'sawtooth'; so.frequency.value = 900;
  const sg = ctx.createGain(); sg.gain.value = 0;
  const sf = ctx.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 1400; sf.Q.value = 6;
  so.connect(sf); sf.connect(sg); sg.connect(sfxBus); so.start();
  tyre = { g: sg, o: so, f: sf };
}

function startAmbience() {
  // Continuous insects/cricket-like chirp driver: scheduled via timers in tick()
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(2); src.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'highpass'; bp.frequency.value = 3000;
  const g = ctx.createGain(); g.gain.value = 0.0;
  src.connect(bp); bp.connect(g); g.connect(ambBus); src.start();
  amb = { g };
}

// Per-frame update
export function updateAudio(dt, speedKmh, rpmFrac, throttle, slip, offroad, windSpeed, regionName, t) {
  if (!ctx || !engine) return;
  const now = ctx.currentTime;
  const base = 38 + rpmFrac * 135;
  engine.o1.frequency.setTargetAtTime(base, now, 0.05);
  engine.o2.frequency.setTargetAtTime(base * 2.01, now, 0.05);
  engine.o3.frequency.setTargetAtTime(base * 3.02, now, 0.05);
  engine.sub.frequency.setTargetAtTime(base * 0.5, now, 0.05);
  engine.f.frequency.setTargetAtTime(700 + rpmFrac * 1800 + throttle * 600, now, 0.05);
  engine.g.gain.setTargetAtTime(0.1 + throttle * 0.1 + rpmFrac * 0.12, now, 0.06);
  engine.rg.gain.setTargetAtTime(0.06 + throttle * 0.14 + (1 - throttle) * 0.05 * rpmFrac, now, 0.05);
  engine.rbp.frequency.setTargetAtTime(400 + rpmFrac * 1400, now, 0.05);
  wind.g.gain.setTargetAtTime(0.02 + Math.min(0.12, speedKmh / 1200), now, 0.2);
  wind.bp.frequency.setTargetAtTime(300 + speedKmh * 4, now, 0.2);
  gravel.g.gain.setTargetAtTime(offroad ? 0.25 : 0.0, now, 0.08);
  gravel.bp.frequency.setTargetAtTime(900 + speedKmh * 3, now, 0.1);
  tyre.g.gain.setTargetAtTime(slip > 0.5 ? Math.min(0.18, (slip - 0.5) * 0.3) : 0.0, now, 0.08);
  tyre.o.frequency.setTargetAtTime(700 + slip * 400, now, 0.1);

  // Ambience per region: birds / insects / breeze
  if (regionName !== lastRegion) { lastRegion = regionName; region = regionName; }
  birdTimer -= dt;
  if (birdTimer <= 0 && !muted) {
    birdTimer = 0.8 + Math.random() * 2.5;
    playBirdChirp(region);
  }
}

export function setAmbience(on) {
  if (!ctx || !amb) return;
  amb.g.gain.setTargetAtTime(on ? 0.02 : 0, ctx.currentTime, 0.5);
}

// Birdsong: short FM chirps. Pattern depends on region.
function playBirdChirp(region) {
  if (!ctx || muted) return;
  const now = ctx.currentTime;
  const patterns = {
    forest: { base: 2600, count: 3, step: 0.12, vibr: 22 },
    farm: { base: 1900, count: 2, step: 0.2, vibr: 12 },
    village: { base: 2300, count: 4, step: 0.09, vibr: 30 },
    canyon: { base: 1500, count: 2, step: 0.25, vibr: 8 },
    lake: { base: 2100, count: 3, step: 0.15, vibr: 18 },
  };
  const p = patterns[region] || patterns.forest;
  for (let k = 0; k < p.count; k++) {
    const t0 = now + k * p.step + Math.random() * 0.03;
    const o = ctx.createOscillator(); o.type = 'sine';
    const g = ctx.createGain(); g.gain.value = 0;
    const f0 = p.base * (0.9 + Math.random() * 0.25);
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(f0 * (1.2 + Math.random() * 0.3), t0 + 0.08);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.95, t0 + 0.16);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
    o.connect(g); g.connect(ambBus);
    o.start(t0); o.stop(t0 + 0.2);
  }
}

// One-shot sounds
export function playThud(strength = 0.5) {
  if (!ctx || muted) return;
  const now = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(120, now); o.frequency.exponentialRampToValueAtTime(40, now + 0.3);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(0.6 * strength + 0.05, now + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
  o.connect(g); g.connect(sfxBus); o.start(now); o.stop(now + 0.4);
  noiseBurst(0.12 * strength, 1200, 0.2);
}

export function playCrack(strength = 0.5) {
  if (!ctx || muted) return;
  noiseBurst(0.25 * strength, 2600, 0.12);
  noiseBurst(0.1 * strength, 600, 0.3);
}

export function playRustle(strength = 0.3) {
  if (!ctx || muted) return;
  noiseBurst(0.2 * strength, 3400, 0.4);
}

export function playShift() {
  if (!ctx || muted) return;
  const now = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'square';
  o.frequency.setValueAtTime(260, now); o.frequency.exponentialRampToValueAtTime(140, now + 0.08);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.06, now); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
  o.connect(g); g.connect(sfxBus); o.start(now); o.stop(now + 0.12);
}

export function playChime(freq = 660, dur = 0.5) {
  if (!ctx || muted) return;
  const now = ctx.currentTime;
  [freq, freq * 1.5].forEach((f, i) => {
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.18 / (i + 1), now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g); g.connect(sfxBus); o.start(now); o.stop(now + dur + 0.05);
  });
}

function noiseBurst(vol, freq, dur) {
  const now = ctx.currentTime;
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(0.6);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 1;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  src.connect(bp); bp.connect(g); g.connect(sfxBus);
  src.start(now, Math.random() * 0.3); src.stop(now + dur + 0.05);
}
