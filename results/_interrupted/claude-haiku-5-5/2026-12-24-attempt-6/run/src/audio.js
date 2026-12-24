// All sound is synthesized at runtime with Web Audio. Audio starts after a user gesture.
export class Audio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ok = false;
    this.region = 'forest';
    this.lastBird = 0;
  }

  init() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.7;
      this.master.connect(this.ctx.destination);
      this.buildEngine();
      this.buildWind();
      this.buildSkid();
      this.buildGravel();
      this.ok = true;
    } catch (e) {
      this.ok = false;
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.05);
  }

  noise(duration = 2) {
    const len = Math.floor(this.ctx.sampleRate * duration);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    return src;
  }

  buildEngine() {
    const c = this.ctx;
    this.engineGain = c.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = c.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 900;
    this.engineFilter.Q.value = 2;
    this.engineFilter.connect(this.engineGain).connect(this.master);
    // Three layered oscillators: fundamental, second harmonic, sub
    this.osc = [];
    const types = ['sawtooth', 'square', 'triangle'];
    const gains = [0.12, 0.07, 0.18];
    for (let i = 0; i < 3; i++) {
      const o = c.createOscillator();
      o.type = types[i];
      o.frequency.value = 40;
      const g = c.createGain();
      g.gain.value = gains[i];
      o.connect(g).connect(this.engineFilter);
      o.start();
      this.osc.push({ o, g });
    }
    // Exhaust rasp: noise through bandpass
    const n = this.noise(2);
    this.raspFilter = c.createBiquadFilter();
    this.raspFilter.type = 'bandpass';
    this.raspFilter.frequency.value = 220;
    this.raspFilter.Q.value = 1.4;
    this.raspGain = c.createGain();
    this.raspGain.gain.value = 0;
    n.connect(this.raspFilter).connect(this.raspGain).connect(this.master);
    n.start();
  }

  buildWind() {
    const c = this.ctx;
    const n = this.noise(3);
    this.windFilter = c.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 500;
    this.windFilter.Q.value = 0.6;
    this.windGain = c.createGain();
    this.windGain.gain.value = 0.0;
    n.connect(this.windFilter).connect(this.windGain).connect(this.master);
    n.start();
    // Ambient breeze modulated by LFO
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.12;
    const lg = c.createGain();
    lg.gain.value = 0.02;
    lfo.connect(lg).connect(this.windGain.gain);
    lfo.start();
    this.ambGain = c.createGain();
    this.ambGain.gain.value = 0.035;
    const na = this.noise(3);
    this.ambFilter = c.createBiquadFilter();
    this.ambFilter.type = 'lowpass';
    this.ambFilter.frequency.value = 600;
    na.connect(this.ambFilter).connect(this.ambGain).connect(this.master);
    na.start();
    // Rustle layer (grass/leaves)
    const nr = this.noise(3);
    this.rustleFilter = c.createBiquadFilter();
    this.rustleFilter.type = 'highpass';
    this.rustleFilter.frequency.value = 2400;
    this.rustleGain = c.createGain();
    this.rustleGain.gain.value = 0.012;
    nr.connect(this.rustleFilter).connect(this.rustleGain).connect(this.master);
    nr.start();
  }

  buildSkid() {
    const c = this.ctx;
    const n = this.noise(2);
    this.skidFilter = c.createBiquadFilter();
    this.skidFilter.type = 'bandpass';
    this.skidFilter.frequency.value = 2200;
    this.skidFilter.Q.value = 3;
    this.skidGain = c.createGain();
    this.skidGain.gain.value = 0;
    n.connect(this.skidFilter).connect(this.skidGain).connect(this.master);
    n.start();
  }

  buildGravel() {
    const c = this.ctx;
    const n = this.noise(2);
    this.gravelFilter = c.createBiquadFilter();
    this.gravelFilter.type = 'bandpass';
    this.gravelFilter.frequency.value = 900;
    this.gravelFilter.Q.value = 0.9;
    this.gravelGain = c.createGain();
    this.gravelGain.gain.value = 0;
    n.connect(this.gravelFilter).connect(this.gravelGain).connect(this.master);
    n.start();
  }

  // Update continuously per frame
  update(dt, speedKmh, rpmNorm, throttle, offroad, skid, gearChange) {
    if (!this.ok || !this.ctx) return;
    const t = this.ctx.currentTime;
    const base = 35 + rpmNorm * 110;
    for (let i = 0; i < 3; i++) {
      const mult = [1, 2, 0.5][i];
      this.osc[i].o.frequency.setTargetAtTime(base * mult, t, 0.04);
      this.osc[i].g.gain.setTargetAtTime(0.14 + throttle * 0.06, t, 0.05);
    }
    this.engineFilter.frequency.setTargetAtTime(500 + rpmNorm * 1400 + throttle * 300, t, 0.05);
    this.engineGain.gain.setTargetAtTime(0.10 + throttle * 0.18 + rpmNorm * 0.08, t, 0.08);
    // exhaust rasp on overrun / high throttle
    const overrun = throttle < 0.1 && speedKmh > 60 ? 0.12 : 0;
    this.raspGain.gain.setTargetAtTime(overrun + throttle * 0.04, t, 0.05);
    this.raspFilter.frequency.setTargetAtTime(180 + rpmNorm * 300, t, 0.05);
    this.windGain.gain.setTargetAtTime(Math.min(0.35, speedKmh / 500), t, 0.2);
    this.windFilter.frequency.setTargetAtTime(400 + speedKmh * 3, t, 0.2);
    this.rustleGain.gain.setTargetAtTime(0.01 + Math.min(0.05, speedKmh / 1500), t, 0.4);
    this.skidGain.gain.setTargetAtTime(skid > 0 ? Math.min(0.5, skid) : 0, t, 0.05);
    this.gravelGain.gain.setTargetAtTime(offroad && speedKmh > 5 ? Math.min(0.4, speedKmh / 260) : 0, t, 0.1);
  }

  // One-shot sounds
  shift() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(260, t);
    o.frequency.exponentialRampToValueAtTime(140, t + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.14);
  }

  thud(strength = 0.6) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5 * strength, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.38);
    // crack layer
    const n = this.noise(0.3);
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1500;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.3 * strength, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    n.connect(f).connect(ng).connect(this.master);
    n.start(t);
    n.stop(t + 0.3);
  }

  rustle() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const n = this.noise(0.5);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 3200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    n.connect(f).connect(g).connect(this.master);
    n.start(t);
    n.stop(t + 0.45);
  }

  // Birdsong: short chirp phrases tuned by region
  bird(region) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const base = region === 'forest' ? 2800 : region === 'farm' ? 2200 : region === 'village' ? 3200 : region === 'canyon' ? 1600 : 2500;
    const notes = 2 + Math.floor(Math.random() * 3);
    for (let k = 0; k < notes; k++) {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      const s = t + k * (0.09 + Math.random() * 0.05);
      const f = base * (0.9 + Math.random() * 0.25);
      o.frequency.setValueAtTime(f, s);
      o.frequency.exponentialRampToValueAtTime(f * (1.2 + Math.random() * 0.4), s + 0.06);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.03, s + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, s + 0.07);
      o.connect(g).connect(this.master);
      o.start(s);
      o.stop(s + 0.09);
    }
  }

  // Called each frame to occasionally trigger birds/insects by region
  ambience(dt, region) {
    if (!this.ok) return;
    this.lastBird -= dt;
    if (this.lastBird <= 0) {
      this.bird(region);
      this.lastBird = 1.5 + Math.random() * 4;
    }
  }
}
