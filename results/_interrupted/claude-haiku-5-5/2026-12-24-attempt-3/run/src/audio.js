// Procedural audio: engine, tyres, wind, collisions, countryside ambience.
// Everything is synthesized with Web Audio; nothing is loaded from disk.
let ctx = null, master = null, muted = false;
let engineOsc = [], engineGain = null, engineFilter = null;
let windGain = null, windFilter = null, noiseBuf = null;
let tyreGain = null, tyreFilter = null, ambGain = null;
let started = false;

export function initAudio() {
  if (ctx) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  } catch (e) { ctx = null; return; }
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
  // shared white noise buffer
  const len = ctx.sampleRate * 2;
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  setupEngine();
  setupWind();
  setupTyre();
  setupAmbience();
}

export function resumeAudio() {
  if (!ctx) initAudio();
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  started = true;
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.05);
}
export function isMuted() { return muted; }

function noiseSrc() {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(); return s;
}

function setupEngine() {
  engineGain = ctx.createGain(); engineGain.gain.value = 0;
  engineFilter = ctx.createBiquadFilter(); engineFilter.type = 'lowpass'; engineFilter.frequency.value = 900; engineFilter.Q.value = 2;
  // layered oscillators: fundamental + harmonics + sub
  const types = [['sawtooth', 1, 0.16], ['square', 2, 0.07], ['sawtooth', 0.5, 0.12], ['triangle', 3, 0.05]];
  for (const [type, mult, g] of types) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = 40 * mult;
    const og = ctx.createGain(); og.gain.value = g;
    o.connect(og); og.connect(engineFilter); o.start();
    engineOsc.push({ o, mult, og });
  }
  // rasp: filtered noise modulated with rpm
  const raspSrc = noiseSrc();
  const raspF = ctx.createBiquadFilter(); raspF.type = 'bandpass'; raspF.frequency.value = 700; raspF.Q.value = 1.5;
  const raspG = ctx.createGain(); raspG.gain.value = 0.08;
  raspSrc.connect(raspF); raspF.connect(raspG); raspG.connect(engineFilter);
  engineOsc.raspF = raspF;
  engineFilter.connect(engineGain); engineGain.connect(master);
}

function setupWind() {
  windGain = ctx.createGain(); windGain.gain.value = 0;
  windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 500; windFilter.Q.value = 0.7;
  const src = noiseSrc(); src.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
}

function setupTyre() {
  tyreGain = ctx.createGain(); tyreGain.gain.value = 0;
  tyreFilter = ctx.createBiquadFilter(); tyreFilter.type = 'bandpass'; tyreFilter.frequency.value = 1400; tyreFilter.Q.value = 3;
  const src = noiseSrc(); src.connect(tyreFilter); tyreFilter.connect(tyreGain); tyreGain.connect(master);
}

// Ambience: breeze + insects + birdsong (region-dependent)
let birdState = { region: 'forest', next: 0 };
let birdTimer = 0;
function setupAmbience() {
  ambGain = ctx.createGain(); ambGain.gain.value = 0.22;
  const src = noiseSrc();
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
  // slow breeze LFO on gain
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08;
  const lfoG = ctx.createGain(); lfoG.gain.value = 0.12;
  lfo.connect(lfoG); lfoG.connect(ambGain.gain); lfo.start();
  src.connect(f); f.connect(ambGain); ambGain.connect(master);
  // insect drone
  const ins = ctx.createOscillator(); ins.type = 'sine'; ins.frequency.value = 3200;
  const insG = ctx.createGain(); insG.gain.value = 0.008;
  const insLfo = ctx.createOscillator(); insLfo.frequency.value = 17;
  const insLG = ctx.createGain(); insLG.gain.value = 0.006;
  insLfo.connect(insLG); insLG.connect(insG.gain);
  ins.connect(insG); insG.connect(master); ins.start(); insLfo.start();
}

// Birdsong: short chirps. Region biases pitch and density.
const REGION_BIRDS = {
  forest: { base: 2600, density: 1.0 }, farm: { base: 2200, density: 0.7 },
  village: { base: 2900, density: 0.8 }, canyon: { base: 2000, density: 0.4 },
  lake: { base: 2400, density: 0.9 }
};
export function setRegion(name) { birdState.region = REGION_BIRDS[name] ? name : 'forest'; }
export function updateBirds(now, dt) {
  if (!ctx || muted || !started) return;
  birdTimer -= dt;
  if (birdTimer > 0) return;
  const R = REGION_BIRDS[birdState.region];
  birdTimer = (0.8 + Math.random() * 3.5) / R.density;
  if (Math.random() > R.density) return;
  // a short whistle pattern
  const n = 2 + Math.floor(Math.random() * 4);
  let t = ctx.currentTime + 0.01;
  for (let i = 0; i < n; i++) {
    const o = ctx.createOscillator(); o.type = 'sine';
    const g = ctx.createGain();
    const f0 = R.base * (0.8 + Math.random() * 0.4);
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * (1.2 + Math.random() * 0.4), t + 0.08);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.14);
    t += 0.12 + Math.random() * 0.12;
  }
}

// Per-frame engine/wind/tyre update.
export function updateCarAudio({ rpmNorm, throttle, speedNorm, offroad, skid, active }) {
  if (!ctx || !started) return;
  const t = ctx.currentTime;
  const base = 35 + rpmNorm * 110;
  engineOsc.forEach(({ o, mult }) => o.frequency.setTargetAtTime(base * mult, t, 0.03));
  if (engineOsc.raspF) engineOsc.raspF.frequency.setTargetAtTime(500 + rpmNorm * 1400, t, 0.03);
  engineFilter.frequency.setTargetAtTime(500 + rpmNorm * 1800 + throttle * 600, t, 0.05);
  engineGain.gain.setTargetAtTime(active ? (0.12 + 0.22 * throttle + 0.1 * rpmNorm) : 0.03, t, 0.05);
  windGain.gain.setTargetAtTime(active ? Math.min(0.2, speedNorm * 0.18) : 0, t, 0.2);
  windFilter.frequency.setTargetAtTime(300 + speedNorm * 900, t, 0.2);
  const tyreAmt = Math.max(offroad ? 0.18 : 0, skid);
  tyreGain.gain.setTargetAtTime(active ? Math.min(0.28, tyreAmt * 0.3) : 0, t, 0.08);
  tyreFilter.frequency.setTargetAtTime(offroad ? 500 : 1400 + skid * 600, t, 0.1);
}

// One-shot sounds
export function playThud(strength = 1) {
  if (!ctx || muted || !started) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.5 * strength, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.32);
  noiseBurst(0.25 * strength, 1200, 0.14);
}
export function playCrack() {
  if (!ctx || muted || !started) return;
  noiseBurst(0.3, 3000, 0.06, 'highpass');
}
export function playRustle() {
  if (!ctx || muted || !started) return;
  noiseBurst(0.12, 2600, 0.5, 'bandpass');
}
export function playGearBlip() {
  if (!ctx || muted || !started) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 180;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.1);
}
export function playCountdown(beepHigh) {
  if (!ctx || muted || !started) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = beepHigh ? 880 : 440;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + (beepHigh ? 0.5 : 0.25));
  o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.55);
}
function noiseBurst(vol, freq, dur, type = 'bandpass') {
  const t = ctx.currentTime;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = 1.2;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
}
