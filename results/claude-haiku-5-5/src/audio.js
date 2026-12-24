// Procedural audio via Web Audio: engine layers, tyre/gravel noise, impacts, ambience and birdsong.
let ctx = null, master = null, muted = false, started = false;
let engine = null, noiseSrc = null, noiseGain = null, ambGain = null, windGain = null, windFilter = null, rustleGain = null;
let birdTimer = 0;
let region = 'forest';

export function initAudio() {
  if (ctx) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.7;
    master.connect(ctx.destination);
  } catch (e) { ctx = null; }
}

export function resumeAudio() {
  initAudio();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume();
  if (!started) { started = true; startAmbience(); startEngine(); }
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.setTargetAtTime(muted ? 0 : 0.7, ctx.currentTime, 0.05);
}
export function isMuted() { return muted; }

function noiseBuffer(sec = 2) {
  const n = ctx.sampleRate * sec;
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) { last = (last + (Math.random() * 2 - 1) * 0.2) / 1.02; d[i] = last * 3.5; }
  return b;
}

function startAmbience() {
  // Wind: filtered noise, slowly modulated
  const wn = ctx.createBufferSource();
  wn.buffer = noiseBuffer(3); wn.loop = true;
  windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 500; windFilter.Q.value = 0.6;
  windGain = ctx.createGain(); windGain.gain.value = 0.12;
  wn.connect(windFilter).connect(windGain).connect(master);
  wn.start();
  // Leaves/grass rustle: high-passed noise with fluttering gain
  const rn = ctx.createBufferSource();
  rn.buffer = noiseBuffer(2); rn.loop = true;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
  rustleGain = ctx.createGain(); rustleGain.gain.value = 0.02;
  rn.connect(hp).connect(rustleGain).connect(master);
  rn.start();
  // LFO on wind volume
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.12;
  const lg = ctx.createGain(); lg.gain.value = 0.06;
  lfo.connect(lg).connect(windGain.gain);
  lfo.start();
  ambGain = ctx.createGain(); ambGain.gain.value = 0.5; ambGain.connect(master);
  // Birdsong scheduled from update()
  scheduleBirds();
}

export function setRegion(name) { region = name; }

// Chirp: a short pitched glide with a bit of vibrato
function chirp(t0, f0, f1, dur, vol) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(50, f1), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ambGain);
  o.start(t0); o.stop(t0 + dur + 0.05);
}

function birdPhrase(t) {
  const base = region === 'lake' ? 2600 : region === 'canyon' ? 1900 : region === 'village' ? 3000 : region === 'farmland' ? 2400 : 3400;
  const n = 2 + Math.floor(Math.random() * 4);
  let tt = t;
  for (let i = 0; i < n; i++) {
    const f = base * (0.8 + Math.random() * 0.5);
    chirp(tt, f, f * (0.6 + Math.random() * 0.8), 0.08 + Math.random() * 0.1, 0.05);
    tt += 0.12 + Math.random() * 0.15;
  }
}

function scheduleBirds() {
  // Insects: high tick
  setInterval(() => {
    if (!ctx || muted || ctx.state !== 'running') return;
    if (Math.random() < 0.6) birdPhrase(ctx.currentTime + 0.05);
  }, 2600);
}

export function updateAmbience(dt, speed) {
  if (!ctx || !started) return;
  // wind responds to speed slightly
  if (windFilter) windFilter.frequency.setTargetAtTime(400 + Math.min(900, speed * 6), ctx.currentTime, 0.2);
}

// ---- Engine: layered oscillators ----
function startEngine() {
  const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
  const o2 = ctx.createOscillator(); o2.type = 'square';
  const o3 = ctx.createOscillator(); o3.type = 'triangle';
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 800; f.Q.value = 2;
  const g = ctx.createGain(); g.gain.value = 0;
  const og = ctx.createGain(); og.gain.value = 0.05;
  o1.connect(f); o2.connect(f); o3.connect(f);
  f.connect(g).connect(master);
  // exhaust rasp: filtered noise through a bandpass
  const nsrc = ctx.createBufferSource();
  nsrc.buffer = noiseBuffer(1); nsrc.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 220; bp.Q.value = 1.5;
  noiseGain = ctx.createGain(); noiseGain.gain.value = 0;
  nsrc.connect(bp).connect(noiseGain).connect(master);
  nsrc.start();
  // Tyre noise (road/gravel) layer
  const tsrc = ctx.createBufferSource();
  tsrc.buffer = noiseBuffer(2); tsrc.loop = true;
  const tbp = ctx.createBiquadFilter(); tbp.type = 'bandpass'; tbp.frequency.value = 1200; tbp.Q.value = 0.8;
  const tgain = ctx.createGain(); tgain.gain.value = 0;
  tsrc.connect(tbp).connect(tgain).connect(master);
  tsrc.start();
  engine = { o1, o2, o3, f, g, tgain, tbp, noiseGain, bp };
  o1.start(); o2.start(); o3.start();
}

export function updateEngine(rpm, throttle, speedKmh, onRoad, surface) {
  if (!engine || !ctx || muted) return;
  const hz = 28 + rpm / 60;
  const t = ctx.currentTime;
  engine.o1.frequency.setTargetAtTime(hz, t, 0.04);
  engine.o2.frequency.setTargetAtTime(hz * 2.01, t, 0.04);
  engine.o3.frequency.setTargetAtTime(hz * 0.5, t, 0.04);
  engine.f.frequency.setTargetAtTime(500 + throttle * 1400 + rpm * 0.05, t, 0.05);
  const vol = 0.04 + throttle * 0.07 + (rpm / 7600) * 0.04;
  engine.g.gain.setTargetAtTime(vol, t, 0.05);
  engine.noiseGain.gain.setTargetAtTime(0.01 + throttle * 0.05, t, 0.05);
  engine.bp.frequency.setTargetAtTime(140 + rpm * 0.05, t, 0.05);
  // Tyre/gravel
  let tg = Math.min(0.12, speedKmh / 1000 * 1.2);
  if (surface === 'grass') tg = Math.max(tg, 0.05 + speedKmh / 800);
  if (surface === 'water') tg = 0.03;
  engine.tgain.gain.setTargetAtTime(tg, t, 0.1);
  engine.tbp.frequency.setTargetAtTime(surface === 'grass' ? 700 : 1400, t, 0.1);
}

export function playGearShift() {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = 'square'; o.frequency.setValueAtTime(260, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.08);
  g.gain.setValueAtTime(0.1, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  o.connect(g).connect(master); o.start(t); o.stop(t + 0.12);
}

export function playSqueal(strength) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(900 + strength * 200, t);
  o.frequency.linearRampToValueAtTime(1200 + strength * 300, t + 0.3);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03 * strength, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  o.connect(g).connect(master); o.start(t); o.stop(t + 0.4);
}

// Impact thud: low sine with a noise burst
export function playImpact(strength = 0.6, kind = 'thud') {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(kind === 'wood' ? 200 : 90, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
  g.gain.setValueAtTime(0.5 * strength, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g).connect(master); o.start(t); o.stop(t + 0.35);
  const n = ctx.createBufferSource(); n.buffer = noiseBuffer(0.4);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = kind === 'wood' ? 1800 : 600;
  const ng = ctx.createGain(); ng.gain.setValueAtTime(0.35 * strength, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  n.connect(bp).connect(ng).connect(master); n.start(t); n.stop(t + 0.25);
}

export function playRustle(strength = 0.5) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const n = ctx.createBufferSource(); n.buffer = noiseBuffer(0.6);
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.12 * strength, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
  n.connect(hp).connect(g).connect(master); n.start(t); n.stop(t + 0.55);
}

export function playCheer() {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  for (let i = 0; i < 4; i++) chirp(t + i * 0.09, 700 + i * 150, 1200 + i * 120, 0.12, 0.04);
}
export function playUI(kind = 'click') {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(kind === 'go' ? 880 : 520, t);
  g.gain.setValueAtTime(0.1, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g).connect(master); o.start(t); o.stop(t + 0.15);
}
