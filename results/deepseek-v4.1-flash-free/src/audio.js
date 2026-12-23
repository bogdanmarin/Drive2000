import { clamp, lerp } from './util.js';

export class GameAudio {
  constructor() {
    this.ctx = null; this.ready = false; this.muted = false; this.region = 'forest';
    this.timer = 1.5; this.vol = 0.85; this.insectGain = 0.02; this.waterGain = 0;
    this.lastGear = 0; this.overrun = 0;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      const master = this.master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.vol;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18;
      master.connect(comp); comp.connect(ctx.destination);

      // noise buffer
      const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const nd = nb.getChannelData(0);
      let last = 0;
      for (let i = 0; i < nd.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.06 * w) / 1.06; nd[i] = w * 0.7 + last * 1.6; }
      this.noiseBuf = nb;
      const noise = () => { const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true; s.start(); return s; };
      const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };
      const filt = (type, f, q = 1) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };

      // ---- engine chain
      this.engGain = gain(0);
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) { const x = (i / 128) - 1; curve[i] = Math.tanh(x * 2.2); }
      shaper.curve = curve;
      this.engFilter = filt('lowpass', 600, 2.2);
      this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth';
      this.o2 = ctx.createOscillator(); this.o2.type = 'square';
      this.o3 = ctx.createOscillator(); this.o3.type = 'sawtooth';
      const g1 = gain(0.5), g2 = gain(0.32), g3 = gain(0.18);
      this.o1.connect(g1); this.o2.connect(g2); this.o3.connect(g3);
      g1.connect(this.engFilter); g2.connect(this.engFilter); g3.connect(this.engFilter);
      this.engFilter.connect(shaper); shaper.connect(this.engGain); this.engGain.connect(master);
      [this.o1, this.o2, this.o3].forEach(o => o.start());
      // exhaust rasp
      this.exhGain = gain(0);
      const exhF = filt('bandpass', 190, 1.1);
      const exhSrc = noise(); exhSrc.connect(exhF); exhF.connect(this.exhGain); this.exhGain.connect(master);
      // wind
      this.windGain = gain(0);
      const windF = filt('bandpass', 520, 0.7);
      const windSrc = noise(); windSrc.connect(windF); windF.connect(this.windGain); this.windGain.connect(master);
      // tyre squeal
      this.tyreGain = gain(0);
      this.tyreF = filt('bandpass', 1650, 6);
      const tyreSrc = noise(); tyreSrc.connect(this.tyreF); this.tyreF.connect(this.tyreGain); this.tyreGain.connect(master);
      // offroad / gravel
      this.offGain = gain(0);
      const offF = filt('lowpass', 620, 0.9);
      const offSrc = noise(); offSrc.connect(offF); offF.connect(this.offGain); this.offGain.connect(master);
      // water
      this.waterGainN = gain(0);
      const watF = filt('bandpass', 380, 0.8);
      const watSrc = noise(); watSrc.connect(watF); watF.connect(this.waterGainN); this.waterGainN.connect(master);
      // ambience breeze
      this.ambGain = gain(0.045);
      const ambF = filt('lowpass', 480, 0.6);
      const ambSrc = noise(); ambSrc.connect(ambF); ambF.connect(this.ambGain); this.ambGain.connect(master);
      // insects bed
      this.insGain = gain(0.0);
      this.insF = filt('bandpass', 5100, 14);
      const insSrc = noise(); insSrc.connect(this.insF); this.insF.connect(this.insGain); this.insGain.connect(master);
      // insect tremolo
      const lfo = ctx.createOscillator(); lfo.frequency.value = 23;
      const lfoG = gain(0.012);
      lfo.connect(lfoG); lfoG.connect(this.insGain.gain); lfo.start();
      this.ready = true;
    } catch (e) { this.ready = false; }
  }

  setMute(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.vol, this.ctx.currentTime, 0.05);
  }

  setRegion(id) {
    this.region = id;
    const m = { forest: [0.075, 0.016, 440, 2600], farm: [0.06, 0.03, 380, 4200], village: [0.05, 0.02, 420, 900], gorge: [0.09, 0.004, 300, 4200], lake: [0.065, 0.022, 520, 1400] }[id] || [0.07, 0.02, 420, 1000];
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.ambGain.gain.setTargetAtTime(m[0], t, 0.6);
    this.insGain.gain.setTargetAtTime(m[1], t, 0.8);
    this.insF.frequency.setTargetAtTime(m[3], t, 0.5);
  }

  update(st) {
    if (!this.ready || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const rpm = clamp(st.rpm || 0, 0, 1.2), thr = clamp(st.throttle || 0, 0, 1);
    const spd = Math.abs(st.speed || 0), gear = st.gear || 1, active = st.active !== false;
    let f = 38 + rpm * 148;
    if (!active) f *= 0.4;
    this.o1.frequency.setTargetAtTime(f, t, 0.03);
    this.o2.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    this.o3.frequency.setTargetAtTime(f * 2.012, t, 0.03);
    this.engFilter.frequency.setTargetAtTime(260 + rpm * 1900 + thr * 700, t, 0.05);
    const eg = active ? (0.09 + thr * 0.14 + rpm * 0.09) * (0.35 + 0.65 * Math.min(1, spd / 12 + thr)) : 0.03;
    this.engGain.gain.setTargetAtTime(eg, t, 0.05);
    this.exhGain.gain.setTargetAtTime(active ? (0.02 + thr * 0.10 + rpm * 0.07) : 0, t, 0.06);
    this.windGain.gain.setTargetAtTime(clamp(spd / 75, 0, 1) * 0.23, t, 0.15);
    const slip = clamp(st.slip || 0, 0, 1);
    this.tyreGain.gain.setTargetAtTime(slip * 0.16, t, 0.05);
    this.tyreF.frequency.setTargetAtTime(1300 + slip * 900, t, 0.1);
    this.offGain.gain.setTargetAtTime(active ? clamp(st.offroad || 0, 0, 1) * Math.min(1, spd / 14) * 0.4 : 0, t, 0.07);
    this.waterGainN.gain.setTargetAtTime(active ? clamp(st.water || 0, 0, 1) * 0.3 : 0, t, 0.1);

    // gear shift blip
    if (active && gear !== this.lastGear && this.lastGear !== 0) {
      this.blip(0.55);
    }
    this.lastGear = gear;
    // overrun crackle
    if (active && thr < 0.08 && rpm > 0.45 && spd > 8) {
      this.overrun += 0.016;
      if (this.overrun > 0.09 + Math.random() * 0.15) { this.overrun = 0; this.crackle(0.25 + rpm * 0.35); }
    } else this.overrun = 0;

    // ambience events
    this.timer -= 1 / 60;
    if (this.timer <= 0) {
      this.timer = this.nextEvent();
      if (!this.muted) this.playAmbience();
    }
  }

  nextEvent() {
    switch (this.region) {
      case 'forest': return 0.8 + Math.random() * 2.0;
      case 'farm': return 1.4 + Math.random() * 2.6;
      case 'village': return 2.5 + Math.random() * 4.5;
      case 'gorge': return 1.8 + Math.random() * 2.8;
      case 'lake': return 1.0 + Math.random() * 2.4;
      default: return 2;
    }
  }
  playAmbience() {
    const r = Math.random(), reg = this.region;
    if (reg === 'village' && r < 0.22) { this.bell(); return; }
    if (reg === 'lake' && r < 0.42) { this.gull(); return; }
    if (reg === 'forest' && r < 0.75) { this.bird(); return; }
    if (reg === 'gorge' && r < 0.4) { this.rustle(0.25, 0.5); }
    if (r < 0.82) this.bird(); else if (reg !== 'gorge') this.rustle(0.12, 0.6);
  }

  // ---- one-shots
  _env(node, t, a, peak, d) {
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  _pan() {
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.random() * 1.6 - 0.8; p.connect(this.master); return p;
    }
    return this.master;
  }
  bird() {
    if (!this.ready) return;
    const ctx = this.ctx, t0 = ctx.currentTime + 0.02, out = this._pan();
    const n = 2 + Math.floor(Math.random() * 4);
    const base = 2200 + Math.random() * 1800;
    for (let i = 0; i < n; i++) {
      const t = t0 + i * (0.11 + Math.random() * 0.08);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = Math.random() < 0.5 ? 'sine' : 'triangle';
      const f0 = base * (0.85 + Math.random() * 0.4), f1 = f0 * (0.72 + Math.random() * 0.7);
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + 0.09);
      this._env(g, t, 0.012, 0.07 + Math.random() * 0.04, 0.08);
      o.connect(g); g.connect(out);
      o.start(t); o.stop(t + 0.16);
    }
  }
  gull() {
    if (!this.ready) return;
    const ctx = this.ctx, out = this._pan();
    for (let i = 0; i < 3; i++) {
      const t = ctx.currentTime + 0.02 + i * 0.26;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(1500 - i * 60, t);
      o.frequency.exponentialRampToValueAtTime(880, t + 0.18);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 3;
      this._env(g, t, 0.02, 0.055, 0.2);
      o.connect(f); f.connect(g); g.connect(out);
      o.start(t); o.stop(t + 0.28);
    }
  }
  bell() {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.05, out = this.master;
    const parts = [[196, 0.075], [392, 0.045], [587, 0.03], [784, 0.018], [1174, 0.012]];
    for (const [fr, amp] of parts) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = fr * (1 + (Math.random() - 0.5) * 0.004);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 3.4);
    }
  }
  rustle(vol = 0.2, dur = 0.4) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400 + Math.random() * 1800; f.Q.value = 0.8;
    const g = ctx.createGain(); this._env(g, t, 0.05, vol, dur);
    src.connect(f); f.connect(g); g.connect(this._pan());
    src.start(t, Math.random()); src.stop(t + dur + 0.15);
  }
  blip(vol = 0.5) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2800; f.Q.value = 1.4;
    const g = ctx.createGain(); this._env(g, t, 0.008, 0.12 * vol, 0.09);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random()); src.stop(t + 0.14);
  }
  crackle(vol = 0.3) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 320 + Math.random() * 300; f.Q.value = 2;
    const g = ctx.createGain(); this._env(g, t, 0.004, 0.18 * vol + 0.05, 0.045);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random()); src.stop(t + 0.08);
  }
  impact(strength = 1, kind = 'metal') {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = clamp(strength, 0.15, 2);
    // low thud
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(kind === 'wood' ? 150 : 95, t);
    o.frequency.exponentialRampToValueAtTime(kind === 'wood' ? 70 : 38, t + 0.18);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.42 * s, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22 + 0.1 * s);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.4);
    // noise burst
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = kind === 'wood' ? 'bandpass' : kind === 'rock' ? 'lowpass' : 'bandpass';
    f.frequency.value = kind === 'wood' ? 900 : kind === 'rock' ? 420 : 1500;
    f.Q.value = kind === 'wood' ? 1.2 : 0.8;
    const g2 = ctx.createGain(); this._env(g2, t, 0.004, 0.3 * s, kind === 'wood' ? 0.16 : 0.22);
    src.connect(f); f.connect(g2); g2.connect(this.master);
    src.start(t, Math.random()); src.stop(t + 0.35);
    if (kind === 'wood') {
      for (let i = 0; i < 3; i++) {
        const tt = t + 0.01 + i * 0.035 + Math.random() * 0.02;
        const o2 = ctx.createOscillator(), g3 = ctx.createGain();
        o2.type = 'square'; o2.frequency.setValueAtTime(520 + Math.random() * 500, tt);
        o2.frequency.exponentialRampToValueAtTime(180, tt + 0.06);
        this._env(g3, tt, 0.004, 0.09 * s, 0.06);
        o2.connect(g3); g3.connect(this.master); o2.start(tt); o2.stop(tt + 0.1);
      }
    }
  }
  splash(vol = 0.5) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(420, t + 0.45); f.Q.value = 1;
    const g = ctx.createGain(); this._env(g, t, 0.02, 0.3 * vol, 0.45);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random()); src.stop(t + 0.6);
  }
  chime(kind = 'go') {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    const fr = kind === 'go' ? [660, 990] : [440];
    for (const f0 of fr) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = f0;
      this._env(g, t, 0.01, 0.16, kind === 'go' ? 0.55 : 0.22);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.9);
    }
  }
}
