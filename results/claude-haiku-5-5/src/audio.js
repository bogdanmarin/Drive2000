// Procedural Web Audio: engine, tyres, wind, collisions, birds, ambience. No files.
let ctx = null, master = null, muted = false, started = false;
let engineOsc = [], engineGain = null, engineFilter = null;
let tyreGain = null, tyreFilter = null, windGain = null, windFilter = null;
let ambGain = null, birdTimer = 0, region = 'forest';
let noiseBuf = null;
const SAVE_KEY = 'r2000_muted';

export function initAudio() {
  if (ctx) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.6; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    buildEngine(); buildTyre(); buildWind(); buildAmbience();
    started = true;
  } catch (e) { ctx = null; }
}
export function resumeAudio() { if (ctx && ctx.state === 'suspended') ctx.resume(); }
export function setMuted(m) {
  muted = m;
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.6, ctx.currentTime, 0.05);
  try { localStorage.setItem(SAVE_KEY, m ? '1' : '0'); } catch (e) {}
}
export function isMuted() { return muted; }
try { muted = localStorage.getItem(SAVE_KEY) === '1'; } catch (e) {}

function noiseSource() {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(); return s;
}

function buildEngine() {
  engineFilter = ctx.createBiquadFilter(); engineFilter.type = 'lowpass'; engineFilter.frequency.value = 1200;
  engineGain = ctx.createGain(); engineGain.gain.value = 0;
  engineFilter.connect(engineGain); engineGain.connect(master);
  // layered: two saws + square + sub
  const types = [['sawtooth', 1, 0.22], ['square', 0.5, 0.12], ['sawtooth', 2.01, 0.1], ['triangle', 0.5, 0.25]];
  engineOsc = types.map(([t, mult, g]) => {
    const o = ctx.createOscillator(); o.type = t; o.frequency.value = 40;
    const gn = ctx.createGain(); gn.gain.value = g;
    o.connect(gn); gn.connect(engineFilter); o.start();
    return { o, mult };
  });
  // noise for exhaust rasp
  const ns = noiseSource(); const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 500; nf.Q.value = 1.2;
  const ng = ctx.createGain(); ng.gain.value = 0.08; ns.connect(nf); nf.connect(ng); ng.connect(engineGain);
  engineOsc.noiseGain = ng; engineOsc.noiseFilter = nf;
}

function buildTyre() {
  const ns = noiseSource(); tyreFilter = ctx.createBiquadFilter(); tyreFilter.type = 'bandpass'; tyreFilter.frequency.value = 1100; tyreFilter.Q.value = 2.5;
  tyreGain = ctx.createGain(); tyreGain.gain.value = 0;
  ns.connect(tyreFilter); tyreFilter.connect(tyreGain); tyreGain.connect(master);
}

function buildWind() {
  const ns = noiseSource(); windFilter = ctx.createBiquadFilter(); windFilter.type = 'lowpass'; windFilter.frequency.value = 500;
  windGain = ctx.createGain(); windGain.gain.value = 0.02;
  ns.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
  // slow breeze LFO
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08;
  const lg = ctx.createGain(); lg.gain.value = 0.02;
  lfo.connect(lg); lg.connect(windGain.gain); lfo.start();
}

function buildAmbience() {
  ambGain = ctx.createGain(); ambGain.gain.value = 0.25; ambGain.connect(master);
  // breeze (continuous, filtered noise)
  const ns = noiseSource(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.4;
  const g = ctx.createGain(); g.gain.value = 0.04;
  ns.connect(f); f.connect(g); g.connect(ambGain);
  // insects: high tremolo tone
  const ins = ctx.createOscillator(); ins.type = 'sine'; ins.frequency.value = 4200;
  const ig = ctx.createGain(); ig.gain.value = 0.0;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 22; const lg = ctx.createGain(); lg.gain.value = 0.006;
  lfo.connect(lg); lg.connect(ig.gain); ins.connect(ig); ig.connect(ambGain); ins.start(); lfo.start();
}

export function setRegion(r) { region = r; }

function chirp(freqs, dur, vol, pan) {
  if (!ctx) return;
  const t0 = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'sine';
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.02); g.gain.linearRampToValueAtTime(0, t0 + dur);
  let p = null;
  if (ctx.createStereoPanner) { p = ctx.createStereoPanner(); p.pan.value = pan || 0; o.connect(g); g.connect(p); p.connect(ambGain); }
  else { o.connect(g); g.connect(ambGain); }
  freqs.forEach((f, i) => o.frequency.setValueAtTime(f, t0 + (dur / freqs.length) * i));
  o.start(t0); o.stop(t0 + dur + 0.05);
}

// birdsong varies by region
export function updateAmbience(dt) {
  if (!ctx || muted) return;
  birdTimer -= dt;
  if (birdTimer <= 0) {
    birdTimer = 1.2 + Math.random() * 3.5;
    const burst = Math.floor(2 + Math.random() * 3);
    const base = { forest: 2600, farm: 2100, village: 2300, canyon: 1800, lake: 2900 }[region] || 2400;
    const pan = Math.random() * 1.6 - 0.8;
    for (let i = 0; i < burst; i++) {
      setTimeout(() => {
        const f = base * (0.85 + Math.random() * 0.35);
        chirp([f, f * 1.2, f * 0.9, f * 1.35], 0.08 + Math.random() * 0.1, 0.05, pan);
      }, i * 140);
    }
  }
}

// per-frame: speed in m/s, rpm 0..1, throttle 0..1, offroad 0..1, slip 0..1, gearRatio
export function updateCar(s) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const rpm = s.rpm; // 0..1
  const freq = 35 + rpm * 110;
  for (const e of engineOsc) e.o.frequency.setTargetAtTime(freq * e.mult, t, 0.05);
  engineFilter.frequency.setTargetAtTime(900 + rpm * 2400 + s.throttle * 800, t, 0.05);
  const ev = s.throttle > 0.05 ? 0.18 : 0.10;
  engineGain.gain.setTargetAtTime(Math.min(0.35, 0.05 + rpm * 0.25 + ev * s.throttle * 0.4), t, 0.08);
  engineOsc.noiseGain.gain.setTargetAtTime(0.02 + s.throttle * 0.08 + (s.throttle < 0.05 && rpm > 0.4 ? 0.12 : 0), t, 0.05);
  tyreGain.gain.setTargetAtTime(Math.min(0.2, s.slip * 0.25 + s.offroad * 0.08), t, 0.08);
  tyreFilter.frequency.setTargetAtTime(900 + s.slip * 900, t, 0.1);
  windGain.gain.setTargetAtTime(0.015 + Math.min(0.12, s.speed * 0.0015), t, 0.15);
  windFilter.frequency.setTargetAtTime(380 + s.speed * 10, t, 0.2);
  // offroad gravel
  if (s.offroad > 0.2) tyreGain.gain.setTargetAtTime(0.14, t, 0.08);
}

export function gearShift() {
  if (!ctx || muted) return;
  const t = ctx.currentTime; const o = ctx.createOscillator(); o.type = 'square';
  const g = ctx.createGain(); o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.06);
  g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.1);
}

export function thud(vol = 0.5, kind = 'solid') {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(kind === 'metal' ? 220 : 110, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.4);
  // crack / rustle noise
  const ns = ctx.createBufferSource(); ns.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = kind === 'leaf' ? 'highpass' : 'bandpass';
  f.frequency.value = kind === 'leaf' ? 2000 : 1400; f.Q.value = 1.5;
  const ng = ctx.createGain(); ng.gain.setValueAtTime(vol * 0.7, t); ng.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'leaf' ? 0.5 : 0.18));
  ns.connect(f); f.connect(ng); ng.connect(master); ns.start(t, Math.random());
  ns.stop(t + 0.6);
}

export function rustle(vol = 0.25) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const ns = ctx.createBufferSource(); ns.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
  ns.connect(f); f.connect(g); g.connect(master); ns.start(t, Math.random()); ns.stop(t + 0.5);
}

export function splash() {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const ns = ctx.createBufferSource(); ns.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.8;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
  ns.connect(f); f.connect(g); g.connect(master); ns.start(t, Math.random()); ns.stop(t + 0.9);
}

export function beep(freq = 660, dur = 0.15, vol = 0.2) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = freq;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
