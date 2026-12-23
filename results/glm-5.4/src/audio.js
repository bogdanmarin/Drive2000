// Everything you hear is synthesised at runtime with Web Audio: a layered engine with
// overrun crackle, tyres, wind, gravel, impacts and a countryside ambience with regional birdsong.
import { clamp } from './util.js';

const REGION_BIRDS = {
  'Forêt de la Hêtre': 'blackbird',
  'Plateau de Bray': 'skylark',
  'Sainte-Aurore': 'sparrow',
  'Gorge du Loup': 'cuckoo',
  'Lac des Bruyères': 'gull',
  'Belvédère': 'gull',
};

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.region = 'Forêt de la Hêtre';
    this.nextBird = 0;
    this.crackleUntil = 0;
    this.lastRpm = 0.2;
    this.lastThrottle = 0;
    this.bellAt = 40;
  }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) { this.ctx = null; return; }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.ratio.value = 4; this.comp.attack.value = 0.005; this.comp.release.value = 0.2;
    this.master.connect(this.comp).connect(ctx.destination);

    // shared noise buffer
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseSource = (dest) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf; src.loop = true;
      src.connect(dest); src.start(0, Math.random() * 1.5);
      return src;
    };

    // ---- engine bus ----
    this.engine = ctx.createGain(); this.engine.gain.value = 0;
    this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 800; this.engFilter.Q.value = 0.7;
    this.shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = (i / 512) - 1; curve[i] = Math.tanh(x * 2.2); }
    this.shaper.curve = curve;
    this.engine.connect(this.shaper).connect(this.engFilter).connect(this.master);
    const mk = (type, gain) => {
      const o = ctx.createOscillator(); o.type = type;
      const g = ctx.createGain(); g.gain.value = gain;
      o.connect(g).connect(this.engine); o.start();
      return { o, g };
    };
    this.osc = [mk('sawtooth', 0.42), mk('square', 0.28), mk('sawtooth', 0.22), mk('sine', 0.1), mk('sine', 0.25)];
    this.osc[2].o.detune.value = 9;
    this.exhBP = ctx.createBiquadFilter(); this.exhBP.type = 'bandpass'; this.exhBP.frequency.value = 900; this.exhBP.Q.value = 0.9;
    this.exhGain = ctx.createGain(); this.exhGain.gain.value = 0;
    // route noise -> bandpass -> gain
    const nSrc = ctx.createBufferSource(); nSrc.buffer = this.noiseBuf; nSrc.loop = true;
    nSrc.connect(this.exhBP).connect(this.exhGain).connect(this.engine); nSrc.start(0, 0.3);

    // ---- tyres ----
    this.squealBP = ctx.createBiquadFilter(); this.squealBP.type = 'bandpass'; this.squealBP.frequency.value = 1900; this.squealBP.Q.value = 14;
    this.squealGain = ctx.createGain(); this.squealGain.gain.value = 0;
    const sq = ctx.createBufferSource(); sq.buffer = this.noiseBuf; sq.loop = true;
    sq.connect(this.squealBP).connect(this.squealGain).connect(this.master); sq.start(0, 0.9);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 7; const lfoG = ctx.createGain(); lfoG.gain.value = 300;
    lfo.connect(lfoG).connect(this.squealBP.frequency); lfo.start();

    // ---- wind ----
    this.windLP = ctx.createBiquadFilter(); this.windLP.type = 'lowpass'; this.windLP.frequency.value = 350;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    const wn = ctx.createBufferSource(); wn.buffer = this.noiseBuf; wn.loop = true;
    wn.connect(this.windLP).connect(this.windGain).connect(this.master); wn.start(0, 1.1);

    // ---- gravel / grass rumble ----
    this.gravelBP = ctx.createBiquadFilter(); this.gravelBP.type = 'bandpass'; this.gravelBP.frequency.value = 320; this.gravelBP.Q.value = 1.2;
    this.gravelGain = ctx.createGain(); this.gravelGain.gain.value = 0;
    const gn = ctx.createBufferSource(); gn.buffer = this.noiseBuf; gn.loop = true;
    gn.connect(this.gravelBP).connect(this.gravelGain).connect(this.master); gn.start(0, 0.6);

    // ---- ambience: breeze + leaf rustle + crickets ----
    this.breezeGain = ctx.createGain(); this.breezeGain.gain.value = 0.0;
    const bz = ctx.createBufferSource(); bz.buffer = this.noiseBuf; bz.loop = true;
    const bzLP = ctx.createBiquadFilter(); bzLP.type = 'lowpass'; bzLP.frequency.value = 260;
    bz.connect(bzLP).connect(this.breezeGain).connect(this.master); bz.start(0, 0.2);
    const bzLfo = ctx.createOscillator(); bzLfo.frequency.value = 0.09; const bzLfoG = ctx.createGain(); bzLfoG.gain.value = 0.045;
    bzLfo.connect(bzLfoG).connect(this.breezeGain.gain); bzLfo.start();
    this.leafGain = ctx.createGain(); this.leafGain.gain.value = 0.0;
    const lf = ctx.createBufferSource(); lf.buffer = this.noiseBuf; lf.loop = true;
    const lfBP = ctx.createBiquadFilter(); lfBP.type = 'bandpass'; lfBP.frequency.value = 3200; lfBP.Q.value = 0.6;
    lf.connect(lfBP).connect(this.leafGain).connect(this.master); lf.start(0, 0.5);
    const lfLfo = ctx.createOscillator(); lfLfo.frequency.value = 0.31; const lfLfoG = ctx.createGain(); lfLfoG.gain.value = 0.02;
    lfLfo.connect(lfLfoG).connect(this.leafGain.gain); lfLfo.start();
    this.leafGain.gain.value = 0.025;
    this.breezeGain.gain.value = 0.06;
    this.cricketGain = ctx.createGain(); this.cricketGain.gain.value = 0;
    const cr = ctx.createOscillator(); cr.type = 'square'; cr.frequency.value = 4400;
    const crAM = ctx.createOscillator(); crAM.type = 'square'; crAM.frequency.value = 24;
    const crAMG = ctx.createGain(); crAMG.gain.value = 0.5;
    const crHalf = ctx.createGain(); crHalf.gain.value = 0.5;
    crAM.connect(crAMG); cr.connect(crHalf);
    const crMix = ctx.createGain(); crMix.gain.value = 0.5;
    crHalf.connect(crMix); crAMG.connect(crMix.gain);
    crMix.connect(this.cricketGain).connect(this.master);
    cr.start(); crAM.start();
    this.bellAt = ctx.currentTime + 35;
    this.nextBird = ctx.currentTime + 1.5;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  // ---- one-shots ----
  burst(freq, q, dur, gain, type = 'bandpass', when = 0) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  tone(freq, endFreq, dur, gain, type = 'sine', when = 0) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (endFreq !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  thud(strength) {
    this.tone(90, 38, 0.28, 0.5 * strength + 0.15);
    this.burst(420, 0.8, 0.16, 0.4 * strength, 'lowpass');
  }
  wood(strength) {
    this.burst(1300, 3, 0.09, 0.6 * strength);
    this.burst(700, 2, 0.18, 0.4 * strength, 'bandpass', 0.03);
    this.thud(strength * 0.6);
  }
  rustle(strength) {
    this.burst(2600, 0.8, 0.45, 0.35 * strength);
    this.burst(4200, 0.7, 0.3, 0.2 * strength, 'bandpass', 0.08);
  }
  carHit(strength) {
    this.thud(strength);
    this.tone(420, 380, 0.35, 0.25 * strength, 'triangle');
    this.tone(640, 600, 0.22, 0.15 * strength, 'sine', 0.01);
  }
  shift() { this.burst(2200, 2, 0.03, 0.25); this.burst(500, 1.5, 0.05, 0.2, 'lowpass', 0.01); }

  bird() {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const out = ctx.createGain();
    if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; out.connect(pan).connect(this.master); } else out.connect(this.master);
    const species = REGION_BIRDS[this.region] || 'blackbird';
    const vol = 0.09 + Math.random() * 0.05;
    const note = (f0, f1, t0, dur, g = 1, type = 'sine') => {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f0, t + t0); o.frequency.exponentialRampToValueAtTime(f1, t + t0 + dur);
      const gg = ctx.createGain(); gg.gain.setValueAtTime(0, t + t0); gg.gain.linearRampToValueAtTime(vol * g, t + t0 + dur * 0.2); gg.gain.exponentialRampToValueAtTime(0.0001, t + t0 + dur);
      o.connect(gg).connect(out); o.start(t + t0); o.stop(t + t0 + dur + 0.02);
    };
    if (species === 'blackbird') {
      const n = 2 + Math.floor(Math.random() * 3);
      let t0 = 0;
      for (let i = 0; i < n; i++) { const f = 2000 + Math.random() * 1500; note(f, f * (0.7 + Math.random() * 0.6), t0, 0.12 + Math.random() * 0.12, 1); t0 += 0.18 + Math.random() * 0.2; }
    } else if (species === 'skylark') {
      let t0 = 0;
      for (let i = 0; i < 24; i++) { const f = 3800 + Math.random() * 1400; note(f, f * 1.08, t0, 0.05, 0.7, 'triangle'); t0 += 0.062; }
    } else if (species === 'sparrow') {
      let t0 = 0;
      for (let i = 0; i < 4 + Math.floor(Math.random() * 3); i++) { note(2900, 2400, t0, 0.045, 0.8, 'triangle'); t0 += 0.09; }
    } else if (species === 'cuckoo') {
      note(680, 640, 0, 0.18, 1); note(560, 520, 0.42, 0.22, 1);
      note(680, 640, 1.6, 0.18, 0.35); note(560, 520, 2.0, 0.22, 0.35);
    } else {
      note(1900, 900, 0, 0.45, 1, 'triangle'); note(2100, 1000, 0.5, 0.35, 0.7, 'triangle');
      if (Math.random() < 0.5) note(1500, 1100, 1.1, 0.3, 0.5, 'sine');
    }
    this.nextBird = t + 1.8 + Math.random() * 4.5;
  }
  bell() {
    const base = 392;
    [1, 2.0, 2.4, 3.0, 4.2].forEach((m, i) => this.tone(base * m, base * m * 0.995, 2.8 - i * 0.4, 0.12 / (i + 1), 'sine'));
    this.bellAt = this.ctx.currentTime + 75 + Math.random() * 60;
  }

  // ---- per-frame ----
  update(dt, car, paused, surface, region, isPlayer) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    if (this.region !== region) this.region = region;
    const rpm = car ? clamp(car.rpm, 0.1, 1.05) : 0.12;
    const throttle = car ? car.throttle : 0;
    const speed = car ? Math.abs(car.speed) : 0;
    const f = 46 + rpm * 215;
    const ratios = [1, 0.5, 2.0, 3.0, 0.5];
    for (let i = 0; i < this.osc.length; i++) {
      const target = f * ratios[i];
      this.osc[i].o.frequency.setTargetAtTime(target, now, 0.04);
    }
    const engGain = paused || !isPlayer ? 0 : 0.16 + throttle * 0.22 + rpm * 0.08;
    this.engine.gain.setTargetAtTime(engGain, now, 0.05);
    this.engFilter.frequency.setTargetAtTime(500 + rpm * 2600 + throttle * 900, now, 0.08);
    this.exhBP.frequency.setTargetAtTime(500 + rpm * 1400, now, 0.1);
    this.exhGain.gain.setTargetAtTime(paused ? 0 : throttle * 0.22 + rpm * 0.05, now, 0.08);
    // overrun crackle when the throttle is lifted at high revs
    if (isPlayer && !paused && this.lastThrottle > 0.5 && throttle === 0 && rpm > 0.55) this.crackleUntil = now + 1.1;
    if (now < this.crackleUntil && Math.random() < 0.35) this.burst(260 + Math.random() * 200, 2.5, 0.05, 0.5 + Math.random() * 0.4);
    this.lastThrottle = throttle;
    // tyres
    const slip = car ? car.slip : 0;
    const sq = !paused && isPlayer && speed > 6 ? clamp((slip - 1.6) / 5, 0, 1) * 0.45 : 0;
    this.squealGain.gain.setTargetAtTime(sq, now, 0.06);
    this.windGain.gain.setTargetAtTime(!paused ? clamp((speed / 60) ** 2 * 0.4, 0, 0.4) : 0, now, 0.15);
    const off = surface === 'grass' ? 0.5 : surface === 'gravel' ? 0.35 : 0;
    this.gravelGain.gain.setTargetAtTime(!paused && isPlayer ? off * clamp(speed / 20, 0, 1) * 0.6 : 0, now, 0.08);
    this.gravelBP.frequency.setTargetAtTime(surface === 'grass' ? 420 : 300, now, 0.2);
    // ambience
    const crickets = region === 'Plateau de Bray' || region === 'Lac des Bruyères' || region === 'Belvédère';
    this.cricketGain.gain.setTargetAtTime(crickets ? 0.012 : 0.0, now, 0.5);
    if (!paused && now > this.nextBird) this.bird();
    if (!paused && region === 'Sainte-Aurore' && now > this.bellAt) this.bell();
  }
}
