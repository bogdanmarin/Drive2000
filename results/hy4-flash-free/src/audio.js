function noiseBuffer(ctx, sec = 2) {
  const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

export class Audio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ready = false;
    this.region = 'farmland';
    this.birdTimer = 1.5;
    this.lastThrottle = 0;
    this.crackleTimer = 0;
  }

  start() {
    if (this.ready) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.55;
      this.master.connect(ctx.destination);
      const nb = noiseBuffer(ctx, 2);
      const loopNoise = () => {
        const s = ctx.createBufferSource();
        s.buffer = nb; s.loop = true; s.start();
        return s;
      };
      this.nb = nb;

      // Engine oscillators
      this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
      this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 700;
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) { const x = (i / 255) * 2 - 1; curve[i] = Math.tanh(x * 2.6); }
      shaper.curve = curve;
      this.engFilter.connect(shaper); shaper.connect(this.engGain); this.engGain.connect(this.master);
      this.osc1 = ctx.createOscillator(); this.osc1.type = 'sawtooth';
      this.osc2 = ctx.createOscillator(); this.osc2.type = 'triangle';
      this.osc3 = ctx.createOscillator(); this.osc3.type = 'square';
      const g1 = ctx.createGain(); g1.gain.value = 0.48;
      const g2 = ctx.createGain(); g2.gain.value = 0.34;
      const g3 = ctx.createGain(); g3.gain.value = 0.16;
      this.osc1.connect(g1); g1.connect(this.engFilter);
      this.osc2.connect(g2); g2.connect(this.engFilter);
      this.osc3.connect(g3); g3.connect(this.engFilter);
      this.osc1.start(); this.osc2.start(); this.osc3.start();
      // Exhaust rasp
      this.rasp = loopNoise();
      this.raspFilter = ctx.createBiquadFilter(); this.raspFilter.type = 'bandpass'; this.raspFilter.frequency.value = 420; this.raspFilter.Q.value = 1.8;
      this.raspGain = ctx.createGain(); this.raspGain.gain.value = 0;
      this.rasp.connect(this.raspFilter); this.raspFilter.connect(this.raspGain); this.raspGain.connect(this.master);

      // Tyre squeal, wind, off-road noise
      const mkNoise = (type, freq, Q) => {
        const src = loopNoise();
        const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.value = freq; flt.Q.value = Q;
        const gn = ctx.createGain(); gn.gain.value = 0;
        src.connect(flt); flt.connect(gn); gn.connect(this.master);
        return { src, flt, gn };
      };
      this.squeal = mkNoise('bandpass', 1450, 6);
      this.wind = mkNoise('lowpass', 480, 0.7);
      this.gravel = mkNoise('bandpass', 950, 1.1);
      this.breeze = mkNoise('bandpass', 320, 0.8);
      this.breeze.gn.gain.value = 0.025;
      // Insects
      this.ins = ctx.createOscillator(); this.ins.type = 'sine'; this.ins.frequency.value = 4200;
      const insLfo = ctx.createOscillator(); insLfo.frequency.value = 17;
      const lfoG = ctx.createGain(); lfoG.gain.value = 0.004;
      this.insGain = ctx.createGain(); this.insGain.gain.value = 0.004;
      insLfo.connect(lfoG); lfoG.connect(this.insGain.gain);
      this.ins.connect(this.insGain); this.insGain.connect(this.master);
      this.ins.start(); insLfo.start();
      this.ready = true;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch (e) { this.ready = false; }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.04);
  }

  update(dt, car, active, region) {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.region = region;
    if (!active || !car) {
      this.engGain.gain.setTargetAtTime(0, t, 0.08);
      this.raspGain.gain.setTargetAtTime(0, t, 0.08);
      this.squeal.gn.gain.setTargetAtTime(0, t, 0.08);
      this.wind.gn.gain.setTargetAtTime(0.01, t, 0.2);
      this.gravel.gn.gain.setTargetAtTime(0, t, 0.08);
    } else {
      const S = car.spec.engine;
      const freq = (car.rpm / 60) * (S.cyl / 4) * S.pitch * 1.6;
      this.osc1.frequency.setTargetAtTime(freq, t, 0.025);
      this.osc2.frequency.setTargetAtTime(freq * 0.5, t, 0.025);
      this.osc3.frequency.setTargetAtTime(freq * 1.51, t, 0.025);
      this.engFilter.frequency.setTargetAtTime(350 + car.rpm * 0.21 + car.speed * 3, t, 0.05);
      const load = 0.09 + Math.min(1, car.rpm / 7800) * 0.14;
      this.engGain.gain.setTargetAtTime(load, t, 0.045);
      this.raspFilter.frequency.setTargetAtTime(260 + car.rpm * 0.11, t, 0.05);
      this.raspGain.gain.setTargetAtTime((0.012 + S.rasp * 0.02) * Math.min(1, car.rpm / 5000), t, 0.05);
      // overrun crackle
      if (this.lastThrottle > 0.35 && car._input && car._input.throttle < 0.1 && car.rpm > 3200) this.crackleTimer = 0.35;
      this.crackleTimer -= dt;
      if (this.crackleTimer > 0 && Math.random() < dt * 18) this.crackle();
      if (car._input) this.lastThrottle = car._input.throttle;
      // Tyre squeal
      const slip = Math.min(1, (Math.abs(car.slide) + Math.abs(car.yawRate * car.speed) * 0.07) / 9);
      const sq = slip > 0.32 ? (slip - 0.32) * 0.13 : 0;
      this.squeal.gn.gain.setTargetAtTime(sq, t, 0.06);
      this.squeal.flt.frequency.setTargetAtTime(1200 + slip * 700, t, 0.08);
      // Wind & offroad
      this.wind.gn.gain.setTargetAtTime(Math.min(0.10, car.speed * 0.0016), t, 0.12);
      this.wind.flt.frequency.setTargetAtTime(320 + car.speed * 14, t, 0.15);
      const off = (car.offroad ? 0.06 : 0) + (car.inWater ? 0.09 : 0);
      this.gravel.gn.gain.setTargetAtTime(off * Math.min(1, Math.abs(car.speed) / 16), t, 0.08);
      this.insGain.gain.setTargetAtTime(region === 'forest' || region === 'farmland' ? 0.004 : 0.0015, t, 0.6);
    }
    // Region-dependent birdsong
    this.birdTimer -= dt;
    if (this.birdTimer <= 0) {
      this.bird();
      this.birdTimer = 1.2 + Math.random() * 3.0;
    }
  }

  beep(freq = 660, dur = 0.14, vol = 0.18, type = 'sine') {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }

  shift() { this.beep(190, 0.06, 0.08, 'triangle'); }
  crackle() { this.beep(90 + Math.random() * 110, 0.045, 0.06, 'sawtooth'); }

  thud(intensity = 0.7, stone = false) {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime, ctx = this.ctx;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(stone ? 140 : 95, t);
    o.frequency.exponentialRampToValueAtTime(36, t + 0.18);
    g.gain.setValueAtTime(0.32 * intensity, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.24);
    const n = ctx.createBufferSource(); n.buffer = this.nb;
    const f = ctx.createBiquadFilter(); f.type = stone ? 'bandpass' : 'lowpass';
    f.frequency.value = stone ? 700 : 340;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.22 * intensity, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    n.connect(f); f.connect(ng); ng.connect(this.master);
    n.start(t, Math.random()); n.stop(t + 0.17);
  }

  wood(intensity = 0.6) {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime, ctx = this.ctx;
    for (let k = 0; k < 3; k++) {
      const tt = t + k * 0.025;
      const n = ctx.createBufferSource(); n.buffer = this.nb;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900 + k * 550; f.Q.value = 3;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16 * intensity, tt);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.07);
      n.connect(f); f.connect(g); g.connect(this.master);
      n.start(tt, Math.random()); n.stop(tt + 0.09);
    }
  }

  foliage(intensity = 0.5) {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime, ctx = this.ctx;
    const n = ctx.createBufferSource(); n.buffer = this.nb;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.09 * intensity, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    n.connect(f); f.connect(g); g.connect(this.master);
    n.start(t, Math.random()); n.stop(t + 0.35);
  }

  bird() {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime, ctx = this.ctx;
    const reg = this.region;
    const notes = reg === 'lark' ? 5 : reg === 'swallow' ? 4 : reg === 'raven' ? 2 : reg === 'gull' ? 2 : 3;
    const base = reg === 'raven' ? 520 : reg === 'gull' ? 1050 : reg === 'thrush' ? 1500 : 2200 + Math.random() * 600;
    for (let i = 0; i < notes; i++) {
      const tt = t + i * (reg === 'raven' ? 0.28 : 0.11);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = reg === 'raven' ? 'sawtooth' : 'sine';
      const f0 = base * (0.9 + Math.random() * 0.35);
      o.frequency.setValueAtTime(f0, tt);
      o.frequency.exponentialRampToValueAtTime(f0 * (reg === 'gull' ? 0.65 : 1.35), tt + 0.09);
      g.gain.setValueAtTime(0.0001, tt);
      g.gain.linearRampToValueAtTime(reg === 'gull' ? 0.025 : 0.018, tt + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.12);
      o.connect(g); g.connect(this.master); o.start(tt); o.stop(tt + 0.14);
    }
  }

  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.beep(f, 0.28, 0.14, 'triangle'), i * 120));
  }
}
