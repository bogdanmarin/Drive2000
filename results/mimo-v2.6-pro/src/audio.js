// Route 2000 — fully procedural Web Audio (no files, no network)
import { clamp, lerp } from './util.js';

function noiseBuffer(ctx, seconds = 2, pink = false) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (pink) {
      b0 = 0.99765 * b0 + w * 0.0990460;
      b1 = 0.96300 * b1 + w * 0.2965164;
      b2 = 0.57000 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
    } else {
      d[i] = w;
    }
  }
  return buf;
}

function makeShaper(ctx, amount = 24) {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return curve;
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.master = null;
    this._birdTimer = 2.5;
    this._insectTimer = 0;
    this._lastCrackle = 0;
    this._region = 'forest';
    this._impacts = [];
  }

  init() {
    if (this.ready) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
    } catch (e) {
      return false;
    }
    const ctx = this.ctx;

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    // gentle limiter-ish compressor
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.knee.value = 22;
    this.comp.ratio.value = 8;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.18;
    this.master.connect(this.comp);
    this.comp.connect(ctx.destination);

    this.noiseBuf = noiseBuffer(ctx, 2, false);
    this.pinkBuf = noiseBuffer(ctx, 3, true);

    // ---------------- ENGINE ----------------
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0.0;
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 800;
    this.engFilter.Q.value = 1.1;
    this.engShaper = ctx.createWaveShaper();
    this.engShaper.curve = makeShaper(ctx, 12);
    this.engGain.connect(this.engFilter);
    this.engFilter.connect(this.engShaper);
    this.engShaper.connect(this.master);

    this.osc1 = ctx.createOscillator(); this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator(); this.osc2.type = 'square';
    this.osc3 = ctx.createOscillator(); this.osc3.type = 'sawtooth';
    this.osc1G = ctx.createGain(); this.osc1G.gain.value = 0.5;
    this.osc2G = ctx.createGain(); this.osc2G.gain.value = 0.22;
    this.osc3G = ctx.createGain(); this.osc3G.gain.value = 0.16;
    this.osc1.connect(this.osc1G); this.osc2.connect(this.osc2G); this.osc3.connect(this.osc3G);
    this.osc1G.connect(this.engGain); this.osc2G.connect(this.engGain); this.osc3G.connect(this.engGain);

    // exhaust rasp (bandpassed noise, amplitude follows rpm)
    this.raspGain = ctx.createGain(); this.raspGain.gain.value = 0.0;
    this.raspFilter = ctx.createBiquadFilter();
    this.raspFilter.type = 'bandpass';
    this.raspFilter.frequency.value = 420;
    this.raspFilter.Q.value = 1.6;
    this.raspSrc = ctx.createBufferSource();
    this.raspSrc.buffer = this.noiseBuf; this.raspSrc.loop = true;
    this.raspSrc.connect(this.raspFilter);
    this.raspFilter.connect(this.raspGain);
    this.raspGain.connect(this.engGain);

    this.osc1.start(); this.osc2.start(); this.osc3.start(); this.raspSrc.start();

    // ---------------- WIND ----------------
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.0;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 500;
    this.windFilter.Q.value = 0.55;
    this.windSrc = ctx.createBufferSource();
    this.windSrc.buffer = this.pinkBuf; this.windSrc.loop = true;
    this.windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    this.windSrc.start();

    // ---------------- TYRES ----------------
    this.tyreGain = ctx.createGain(); this.tyreGain.gain.value = 0;
    this.tyreFilter = ctx.createBiquadFilter();
    this.tyreFilter.type = 'bandpass';
    this.tyreFilter.frequency.value = 1450;
    this.tyreFilter.Q.value = 3.2;
    this.tyreSrc = ctx.createBufferSource();
    this.tyreSrc.buffer = this.noiseBuf; this.tyreSrc.loop = true;
    this.tyreSrc.connect(this.tyreFilter);
    this.tyreFilter.connect(this.tyreGain);
    this.tyreGain.connect(this.master);
    this.tyreSrc.start();

    // ---------------- SURFACE (gravel/grass) ----------------
    this.surfGain = ctx.createGain(); this.surfGain.gain.value = 0;
    this.surfFilter = ctx.createBiquadFilter();
    this.surfFilter.type = 'bandpass';
    this.surfFilter.frequency.value = 2400;
    this.surfFilter.Q.value = 0.9;
    this.surfSrc = ctx.createBufferSource();
    this.surfSrc.buffer = this.noiseBuf; this.surfSrc.loop = true;
    this.surfSrc.connect(this.surfFilter);
    this.surfFilter.connect(this.surfGain);
    this.surfGain.connect(this.master);
    this.surfSrc.start();

    // ---------------- AMBIENCE ----------------
    this.ambGain = ctx.createGain(); this.ambGain.gain.value = 0.16;
    this.ambFilter = ctx.createBiquadFilter();
    this.ambFilter.type = 'lowpass';
    this.ambFilter.frequency.value = 620;
    this.ambSrc = ctx.createBufferSource();
    this.ambSrc.buffer = this.pinkBuf; this.ambSrc.loop = true;
    this.ambSrc.connect(this.ambFilter);
    this.ambFilter.connect(this.ambGain);
    this.ambGain.connect(this.master);
    this.ambSrc.start();

    // insect bed (AM noise)
    this.insectGain = ctx.createGain(); this.insectGain.gain.value = 0.0;
    this.insectFilter = ctx.createBiquadFilter();
    this.insectFilter.type = 'bandpass';
    this.insectFilter.frequency.value = 5200;
    this.insectFilter.Q.value = 6;
    this.insectSrc = ctx.createBufferSource();
    this.insectSrc.buffer = this.noiseBuf; this.insectSrc.loop = true;
    this.insectLFO = ctx.createOscillator();
    this.insectLFO.frequency.value = 11;
    this.insectLFOG = ctx.createGain(); this.insectLFOG.gain.value = 0.5;
    this.insectAM = ctx.createGain(); this.insectAM.gain.value = 0.5;
    this.insectSrc.connect(this.insectFilter);
    this.insectFilter.connect(this.insectAM);
    this.insectLFO.connect(this.insectLFOG);
    this.insectLFOG.connect(this.insectAM.gain);
    this.insectAM.connect(this.insectGain);
    this.insectGain.connect(this.master);
    this.insectSrc.start(); this.insectLFO.start();

    this.ready = true;
    return true;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, t, 0.05);
    }
  }

  // region: 'forest' | 'farmland' | 'village' | 'gorge' | 'lake'
  setRegion(region) {
    this._region = region;
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const amb = {
      forest: { g: 0.20, f: 520 },
      farmland: { g: 0.17, f: 700 },
      village: { g: 0.13, f: 820 },
      gorge: { g: 0.15, f: 380 },
      lake: { g: 0.19, f: 640 },
    }[region] || { g: 0.16, f: 620 };
    this.ambGain.gain.setTargetAtTime(amb.g, t, 1.2);
    this.ambFilter.frequency.setTargetAtTime(amb.f, t, 1.2);
    const ins = (region === 'farmland' || region === 'lake') ? 0.032 : (region === 'forest' ? 0.016 : 0.006);
    this.insectGain.gain.setTargetAtTime(ins, t, 1.5);
  }

  update(dt, s) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // engine
    const rpm = clamp(s.rpm || 900, 600, 9000);
    const f0 = (rpm / 60) * 1.9;
    const throttle = clamp(s.throttle || 0, 0, 1);
    const load = clamp(throttle * 0.85 + clamp((s.speedKmh || 0) / 160, 0, 0.35), 0, 1.2);
    const revBlend = clamp((rpm - 900) / 6500, 0, 1);

    this.osc1.frequency.setTargetAtTime(f0, t, 0.035);
    this.osc2.frequency.setTargetAtTime(f0 * 0.5, t, 0.035);
    this.osc3.frequency.setTargetAtTime(f0 * 2.02, t, 0.035);
    this.osc1G.gain.setTargetAtTime(0.34 + revBlend * 0.32, t, 0.08);
    this.osc2G.gain.setTargetAtTime(0.10 + revBlend * 0.18, t, 0.08);
    this.osc3G.gain.setTargetAtTime(0.05 + revBlend * 0.22 + throttle * 0.12, t, 0.08);
    this.engFilter.frequency.setTargetAtTime(340 + throttle * 2400 + revBlend * 2600, t, 0.08);
    this.engGain.gain.setTargetAtTime(0.16 + load * 0.34, t, 0.07);

    this.raspGain.gain.setTargetAtTime(0.02 + throttle * 0.11 + revBlend * 0.13, t, 0.08);
    this.raspFilter.frequency.setTargetAtTime(320 + revBlend * 1500, t, 0.1);

    // overrun crackle
    if (throttle < 0.08 && rpm > 3200 && (s.speedKmh || 0) > 40) {
      this._lastCrackle -= dt;
      if (this._lastCrackle <= 0) {
        this._lastCrackle = 0.05 + Math.random() * 0.16;
        this._noiseBurst(900 + Math.random() * 1800, 0.045, 0.05 + Math.random() * 0.07, 4.5);
      }
    }

    // wind
    const spd = clamp((s.speedKmh || 0) / 240, 0, 1);
    this.windGain.gain.setTargetAtTime(spd * 0.34 + (s.offroad ? 0.04 : 0), t, 0.2);
    this.windFilter.frequency.setTargetAtTime(360 + spd * 1500, t, 0.25);

    // tyres
    const squeal = clamp(s.squeal || 0, 0, 1);
    this.tyreGain.gain.setTargetAtTime(squeal * 0.24, t, 0.06);
    this.tyreFilter.frequency.setTargetAtTime(1100 + squeal * 1500 + spd * 500, t, 0.08);

    // surface noise
    const surf = s.surfaceType || 'asphalt';
    const surfLevel = surf === 'asphalt' ? 0.012 + spd * 0.03
      : surf === 'gravel' ? 0.16
      : surf === 'water' ? 0.22
      : 0.11;
    this.surfGain.gain.setTargetAtTime(surfLevel * (0.35 + spd), t, 0.1);
    this.surfFilter.frequency.setTargetAtTime(
      surf === 'water' ? 900 : (surf === 'asphalt' ? 2200 : 3100), t, 0.2);

    // birds / ambience scheduling
    this._birdTimer -= dt;
    if (this._birdTimer <= 0) {
      this._birdTimer = 1.4 + Math.random() * 4.2;
      this.bird(this._region);
    }
  }

  _noiseBurst(freq, q, gain, dur) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random() * 1.4);
    src.stop(t + dur + 0.05);
  }

  bird(region) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;

    const patterns = {
      forest: [
        { f0: 2100, f1: 3100, dur: 0.12, reps: 3, gap: 0.1, type: 'sine', gain: 0.055 },
        { f0: 1500, f1: 2400, dur: 0.09, reps: 5, gap: 0.07, type: 'triangle', gain: 0.045 },
        { f0: 900, f1: 1600, dur: 0.22, reps: 2, gap: 0.16, type: 'sine', gain: 0.05 },
      ],
      farmland: [
        { f0: 1800, f1: 2200, dur: 0.14, reps: 2, gap: 0.22, type: 'triangle', gain: 0.05 },
        { f0: 2600, f1: 1900, dur: 0.1, reps: 4, gap: 0.12, type: 'sine', gain: 0.04 },
        { f0: 1200, f1: 1700, dur: 0.3, reps: 1, gap: 0, type: 'sine', gain: 0.05 },
      ],
      village: [
        { f0: 3200, f1: 3800, dur: 0.06, reps: 6, gap: 0.05, type: 'square', gain: 0.028 },
        { f0: 2400, f1: 2000, dur: 0.09, reps: 3, gap: 0.1, type: 'triangle', gain: 0.04 },
      ],
      gorge: [
        { f0: 1400, f1: 2300, dur: 0.3, reps: 1, gap: 0, type: 'sine', gain: 0.06 },
        { f0: 2000, f1: 1600, dur: 0.18, reps: 2, gap: 0.25, type: 'sine', gain: 0.05 },
      ],
      lake: [
        { f0: 1100, f1: 700, dur: 0.55, reps: 2, gap: 0.3, type: 'sawtooth', gain: 0.035 },
        { f0: 2800, f1: 3400, dur: 0.08, reps: 3, gap: 0.14, type: 'sine', gain: 0.045 },
        { f0: 1600, f1: 1200, dur: 0.4, reps: 1, gap: 0, type: 'triangle', gain: 0.05 },
      ],
    };
    const list = patterns[region] || patterns.forest;
    const p = list[(Math.random() * list.length) | 0];
    for (let i = 0; i < p.reps; i++) {
      const start = t + i * (p.dur + p.gap);
      const osc = ctx.createOscillator();
      osc.type = p.type;
      const g = ctx.createGain();
      const f0 = p.f0 * (0.94 + Math.random() * 0.12);
      const f1 = p.f1 * (0.94 + Math.random() * 0.12);
      osc.frequency.setValueAtTime(f0, start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(80, f1), start + p.dur);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(p.gain, start + p.dur * 0.22);
      g.gain.exponentialRampToValueAtTime(0.0001, start + p.dur);
      osc.connect(g); g.connect(this.master);
      osc.start(start);
      osc.stop(start + p.dur + 0.03);
    }
  }

  impact(type, strength = 0.6) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const s = clamp(strength, 0.1, 1);

    if (type === 'solid' || type === 'car') {
      // low thud
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const g = ctx.createGain();
      osc.frequency.setValueAtTime(type === 'car' ? 150 : 110, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.16);
      g.gain.setValueAtTime(0.42 * s, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + 0.26);
      this._noiseBurst(320, 0.7, 0.28 * s, 0.16);
      if (type === 'car') {
        // metallic ring
        for (const f of [340, 512]) {
          const o = ctx.createOscillator();
          o.type = 'triangle';
          o.frequency.value = f * (0.97 + Math.random() * 0.06);
          const gg = ctx.createGain();
          gg.gain.setValueAtTime(0.07 * s, t);
          gg.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
          o.connect(gg); gg.connect(this.master);
          o.start(t); o.stop(t + 0.32);
        }
      }
    } else if (type === 'wood') {
      this._noiseBurst(1100, 2.2, 0.3 * s, 0.13);
      this._noiseBurst(2600, 3.5, 0.16 * s, 0.07);
      const osc = ctx.createOscillator();
      osc.type = 'square';
      const g = ctx.createGain();
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(180, t + 0.07);
      g.gain.setValueAtTime(0.1 * s, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      osc.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + 0.11);
    } else if (type === 'foliage') {
      this._noiseBurst(3200, 1.1, 0.12 * s, 0.28);
      this._noiseBurst(6800, 1.6, 0.07 * s, 0.2);
    } else {
      this._noiseBurst(800, 1, 0.18 * s, 0.12);
    }
  }

  gearShift(up = true) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(up ? 240 : 320, t);
    osc.frequency.exponentialRampToValueAtTime(up ? 520 : 180, t + 0.07);
    g.gain.setValueAtTime(0.055, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    osc.connect(g); g.connect(this.master);
    osc.start(t); osc.stop(t + 0.13);
    // blip
    this._noiseBurst(1400, 2, 0.05, 0.06);
  }

  beep(freq = 660, dur = 0.14, gain = 0.16) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  countdown(n) {
    if (n <= 0) {
      this.beep(880, 0.42, 0.2);
      this.beep(1320, 0.42, 0.1);
    } else {
      this.beep(520, 0.16, 0.16);
    }
  }

  finish() {
    if (!this.ready) return;
    const notes = [523, 659, 784, 1046, 1318];
    notes.forEach((f, i) => {
      setTimeout(() => this.beep(f, 0.5, 0.13), i * 130);
    });
  }

  uiClick() {
    this.beep(880, 0.05, 0.07);
  }
}
