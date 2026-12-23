/**
 * Route 2000 sound: layered engine, tyres, wind, gravel, impacts and a
 * procedural countryside soundscape (breeze, birdsong) built with Web Audio.
 */
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.clock = 0;
    this.birdTimer = 1.2;
    this.popTimer = 0.3;
    this.noiseBuf = null;
  }

  init() {
    try {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          const p = this.ctx.resume();
          if (p && p.catch) p.catch(() => {});
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;

      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.62;
      this.master.connect(ctx.destination);

      // shared looping noise buffer
      const len = Math.floor(ctx.sampleRate * 2);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      const mkNoise = (offset = 0) => {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.start(0, offset % 1.8);
        return src;
      };

      // ---------- engine: flat-six layers ----------
      this.engGain = ctx.createGain();
      this.engGain.gain.value = 0;
      this.engFilter = ctx.createBiquadFilter();
      this.engFilter.type = 'lowpass';
      this.engFilter.frequency.value = 450;
      this.engFilter.Q.value = 1.4;
      this.engHP = ctx.createBiquadFilter();
      this.engHP.type = 'highpass';
      this.engHP.frequency.value = 35;
      this.engHP.connect(this.engFilter);
      this.engFilter.connect(this.engGain);
      this.engGain.connect(this.master);
      this.oscs = [];
      const mkOsc = (type, gain, freqMul) => {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = 60 * freqMul;
        const g = ctx.createGain();
        g.gain.value = gain;
        o.connect(g);
        g.connect(this.engHP);
        o.start();
        this.oscs.push({ o, freqMul });
      };
      mkOsc('sawtooth', 0.5, 1.0);
      mkOsc('square', 0.3, 0.5);
      mkOsc('sawtooth', 0.16, 2.005);
      mkOsc('triangle', 0.1, 3.0);

      this.raspFilter = ctx.createBiquadFilter();
      this.raspFilter.type = 'bandpass';
      this.raspFilter.frequency.value = 320;
      this.raspFilter.Q.value = 1.2;
      this.raspGain = ctx.createGain();
      this.raspGain.gain.value = 0;
      mkNoise(0.3).connect(this.raspFilter);
      this.raspFilter.connect(this.raspGain);
      this.raspGain.connect(this.master);

      // ---------- tyres ----------
      this.skidGain = ctx.createGain();
      this.skidGain.gain.value = 0;
      const s1 = ctx.createBiquadFilter(); s1.type = 'bandpass'; s1.frequency.value = 1050; s1.Q.value = 2.6;
      const s2 = ctx.createBiquadFilter(); s2.type = 'bandpass'; s2.frequency.value = 1550; s2.Q.value = 3.2;
      const g1 = ctx.createGain(); g1.gain.value = 1.0;
      const g2 = ctx.createGain(); g2.gain.value = 0.6;
      mkNoise(0.7).connect(s1); s1.connect(g1); g1.connect(this.skidGain);
      mkNoise(1.1).connect(s2); s2.connect(g2); g2.connect(this.skidGain);
      this.skidGain.connect(this.master);

      // ---------- wind ----------
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0;
      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = 'lowpass';
      this.windFilter.frequency.value = 380;
      this.windFilter.Q.value = 0.7;
      const wHP = ctx.createBiquadFilter(); wHP.type = 'highpass'; wHP.frequency.value = 80;
      mkNoise(1.4).connect(wHP); wHP.connect(this.windFilter); this.windFilter.connect(this.windGain);
      this.windGain.connect(this.master);

      // ---------- gravel / off-road ----------
      this.gravelGain = ctx.createGain();
      this.gravelGain.gain.value = 0;
      const gHP = ctx.createBiquadFilter(); gHP.type = 'highpass'; gHP.frequency.value = 700;
      const gBP = ctx.createBiquadFilter(); gBP.type = 'bandpass'; gBP.frequency.value = 2300; gBP.Q.value = 0.8;
      mkNoise(0.1).connect(gHP); gHP.connect(gBP); gBP.connect(this.gravelGain);
      this.gravelGain.connect(this.master);

      // ---------- ambience: breeze + birds ----------
      this.ambGain = ctx.createGain();
      this.ambGain.gain.value = 0.06;
      const ambLP = ctx.createBiquadFilter(); ambLP.type = 'lowpass'; ambLP.frequency.value = 560; ambLP.Q.value = 0.5;
      const ambHP = ctx.createBiquadFilter(); ambHP.type = 'highpass'; ambHP.frequency.value = 110;
      mkNoise(0.95).connect(ambHP); ambHP.connect(ambLP); ambLP.connect(this.ambGain);
      if (ctx.createStereoPanner) {
        this.ambPan = ctx.createStereoPanner();
        this.ambGain.connect(this.ambPan);
        this.ambPan.connect(this.master);
      } else {
        this.ambPan = null;
        this.ambGain.connect(this.master);
      }
      this.birdBus = ctx.createGain();
      this.birdBus.gain.value = 0.6;
      this.birdBus.connect(this.master);

      this.ready = true;
    } catch (e) {
      this.ready = false;
    }
  }

  update(dt, p = {}) {
    if (!this.ready) return;
    const { rpm01 = 0.15, throttle = 0, speed01 = 0, skid = 0, active = false, offRoad = false } = p;
    this.clock += dt;
    const t = this.ctx.currentTime;
    const base = 46 + rpm01 * 180;

    for (const { o, freqMul } of this.oscs) o.frequency.setTargetAtTime(base * freqMul, t, 0.035);
    const cut = 300 + throttle * 1500 + rpm01 * 1300;
    this.engFilter.frequency.setTargetAtTime(cut, t, 0.06);
    this.engFilter.Q.setTargetAtTime(1.0 + throttle * 1.2, t, 0.08);
    this.engGain.gain.setTargetAtTime(active ? 0.11 + throttle * 0.13 + rpm01 * 0.04 : 0, t, 0.08);
    this.raspFilter.frequency.setTargetAtTime(base * 4.2, t, 0.05);
    this.raspGain.gain.setTargetAtTime(active ? 0.025 + throttle * 0.07 + rpm01 * 0.03 : 0, t, 0.08);

    this.skidGain.gain.setTargetAtTime(active ? Math.min(0.38, Math.pow(skid, 1.25) * 0.36) : 0, t, 0.05);
    this.windGain.gain.setTargetAtTime(Math.min(0.26, speed01 * speed01 * 0.25), t, 0.12);
    this.windFilter.frequency.setTargetAtTime(300 + speed01 * 950, t, 0.15);
    const rough = 0.75 + 0.25 * Math.sin(this.clock * 31);
    this.gravelGain.gain.setTargetAtTime(active && offRoad ? Math.min(0.3, 0.07 + speed01 * 0.23) * rough : 0, t, 0.06);

    // exhaust crackle on overrun
    if (active && throttle < 0.1 && rpm01 > 0.45) {
      this.popTimer -= dt;
      if (this.popTimer <= 0) {
        this.popTimer = 0.12 + Math.random() * 0.4;
        this.pop(Math.min(1, rpm01));
      }
    } else {
      this.popTimer = 0.15;
    }

    // countryside: breeze + birdsong
    const breeze = 0.045 + 0.02 * Math.sin(this.clock * 0.35) + 0.012 * Math.sin(this.clock * 0.83 + 1.2);
    this.ambGain.gain.setTargetAtTime(breeze + speed01 * 0.025, t, 0.3);
    if (this.ambPan) this.ambPan.pan.setTargetAtTime(Math.sin(this.clock * 0.17) * 0.45, t, 0.4);
    this.birdTimer -= dt;
    if (this.birdTimer <= 0) {
      this.birdTimer = 0.9 + Math.random() * 2.9;
      this.chirp();
    }
  }

  panToBirdBus(osc, gain, pan) {
    try {
      const ctx = this.ctx;
      osc.connect(gain);
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        gain.connect(p);
        p.connect(this.birdBus);
      } else {
        gain.connect(this.birdBus);
      }
      osc.onended = () => { try { gain.disconnect(); } catch (e) {} };
    } catch (e) {}
  }

  chirp() {
    if (!this.ctx || this.muted) return;
    try {
      const ctx = this.ctx;
      let t = ctx.currentTime + 0.02;
      // occasional soft dove coo
      if (Math.random() < 0.17) {
        for (let i = 0; i < 2; i++) {
          const dur = 0.27;
          const o = ctx.createOscillator();
          o.type = 'sine';
          o.frequency.setValueAtTime(640, t);
          o.frequency.linearRampToValueAtTime(560, t + dur);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(0.026, t + 0.06);
          g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
          this.panToBirdBus(o, g, Math.random() * 1.3 - 0.65);
          o.start(t); o.stop(t + dur + 0.02);
          t += dur + 0.09;
        }
        return;
      }
      const notes = 1 + Math.floor(Math.random() * 3);
      const base = 2000 + Math.random() * 2100;
      for (let i = 0; i < notes; i++) {
        const dur = 0.05 + Math.random() * 0.1;
        const o = ctx.createOscillator();
        o.type = Math.random() < 0.6 ? 'sine' : 'triangle';
        const f0 = base * (0.85 + Math.random() * 0.3);
        const f1 = f0 * (0.65 + Math.random() * 0.75);
        o.frequency.setValueAtTime(f0, t);
        o.frequency.exponentialRampToValueAtTime(Math.max(500, f1), t + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.026 + Math.random() * 0.03, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
        this.panToBirdBus(o, g, Math.random() * 1.6 - 0.8);
        o.start(t); o.stop(t + dur + 0.03);
        t += dur + 0.035 + Math.random() * 0.05;
      }
    } catch (e) {}
  }

  pop(intensity) {
    if (!this.ctx || this.muted) return;
    try {
      const ctx = this.ctx, t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 140 + Math.random() * 190;
      f.Q.value = 1.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.015 + 0.045 * intensity, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0006, t + 0.1);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t, Math.random() * 1.5, 0.14);
    } catch (e) {}
  }

  shift() {
    if (!this.ctx || this.muted) return;
    try {
      const ctx = this.ctx, t = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(70, t + 0.08);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.045, t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.1);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 0.12);
    } catch (e) {}
  }

  thump(intensity = 0.5) {
    if (!this.ctx || this.muted) return;
    try {
      const ctx = this.ctx, t = ctx.currentTime;
      const k = Math.min(1.2, Math.max(0.15, intensity));
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(110 + 40 * k, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.26 * k, t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.22);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 0.24);
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 900 + 700 * k;
      f.Q.value = 0.9;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.15 * k, t);
      ng.gain.exponentialRampToValueAtTime(0.0005, t + 0.14);
      src.connect(f); f.connect(ng); ng.connect(this.master);
      src.start(t, Math.random() * 1.5, 0.16);
    } catch (e) {}
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.62, this.ctx.currentTime, 0.05);
    return this.muted;
  }
}
