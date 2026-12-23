export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.region = 'forest';
    this.birdTimer = 1.5;
    this.rustleTimer = 0;
    this.lastGear = 1;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(ctx.destination);

    const len = Math.floor(ctx.sampleRate * 2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 900;
    this.engineFilter.Q.value = 1.1;
    this.engineGain.connect(this.engineFilter);
    this.engineFilter.connect(this.master);

    this.osc = [];
    for (const [mul, vol, type] of [[1, 0.5, 'sawtooth'], [2.02, 0.22, 'square'], [0.5, 0.34, 'sawtooth']]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = 60 * mul;
      const g = ctx.createGain();
      g.gain.value = vol;
      o.connect(g); g.connect(this.engineGain); o.start();
      this.osc.push({ o, mul });
    }

    this.rasp = this.loopNoise('bandpass', 420, 0.9, 0.03);
    this.wind = this.loopNoise('lowpass', 520, 0.4, 0.0);
    this.offroad = this.loopNoise('bandpass', 850, 0.8, 0.0);
    this.squeal = this.loopNoise('bandpass', 2350, 5, 0.0);
    this.breeze = this.loopNoise('lowpass', 300, 0.3, 0.03);

    const ins = ctx.createOscillator();
    ins.type = 'square';
    ins.frequency.value = 4400;
    const insG = ctx.createGain();
    insG.gain.value = 0;
    ins.connect(insG); insG.connect(this.master); ins.start();
    this.insect = { ins, insG };

    this.ready = true;
    this.setRegion(this.region);
  }

  loopNoise(type, freq, q, gain) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start();
    return { src, f, g };
  }

  get on() { return !!this.ready; }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ready) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  setRegion(region) {
    this.region = region;
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const bug = region === 'farm' ? 0.006 : region === 'lake' ? 0.005 : region === 'village' ? 0.0025 : region === 'forest' ? 0.001 : 0.0;
    this.insect.insG.gain.setTargetAtTime(bug, t, 0.4);
    this.insect.ins.frequency.setTargetAtTime(region === 'lake' ? 3900 : 4500, t, 0.4);
  }

  engineUpdate(rpm, throttle, speed, offroad, slip, water) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const base = 44 + rpm * 168;
    for (const { o, mul } of this.osc) o.frequency.setTargetAtTime(base * mul, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(320 + rpm * 2500 + throttle * 600, t, 0.06);
    this.engineGain.gain.setTargetAtTime(0.075 + throttle * 0.085 + rpm * 0.05, t, 0.09);
    this.rasp.g.gain.setTargetAtTime(0.008 + throttle * 0.045 * rpm, t, 0.09);
    this.wind.g.gain.setTargetAtTime(Math.min(0.085, speed * 0.0015), t, 0.15);
    this.wind.f.frequency.setTargetAtTime(340 + speed * 8, t, 0.15);
    this.offroad.g.gain.setTargetAtTime(offroad ? Math.min(0.11, 0.03 + speed * 0.002) : 0, t, 0.08);
    this.squeal.g.gain.setTargetAtTime(Math.min(0.06, slip * 0.055), t, 0.05);
    this.breeze.g.gain.setTargetAtTime(water ? 0.06 : 0.035, t, 0.5);
    if (throttle < 0.12 && rpm > 0.55 && Math.random() < 0.09) this.crackle();
  }

  shift() {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(90, t + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.11);
  }

  crackle() {
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = 1400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.05, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + 0.06);
  }

  burst(type, freq, q, vol, dur, when = 0) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.02);
  }

  thud(force = 1) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(34, t + 0.24);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.42, 0.16 * force), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.28);
    this.burst('lowpass', 700, 0.7, Math.min(0.3, 0.1 * force), 0.18);
  }
  woodCrack() { this.burst('highpass', 900, 1.2, 0.18, 0.14); this.burst('bandpass', 2100, 2.5, 0.09, 0.1, 0.02); }
  rustle() { this.burst('bandpass', 1600, 0.8, 0.09, 0.32); }
  splash() { this.burst('lowpass', 900, 0.6, 0.15, 0.4); this.burst('bandpass', 2400, 1.5, 0.05, 0.2); }

  bird() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const r = this.region;
    const base = r === 'forest' ? 2500 + Math.random() * 1400
      : r === 'farm' ? 2100 + Math.random() * 900
      : r === 'village' ? 2800 + Math.random() * 700
      : r === 'gorge' ? 1500 + Math.random() * 500
      : 2000 + Math.random() * 800;
    const notes = 2 + Math.floor(Math.random() * 4);
    let when = 0;
    for (let i = 0; i < notes; i++) {
      const t = ctx.currentTime + when;
      const o = ctx.createOscillator();
      o.type = Math.random() < 0.4 ? 'triangle' : 'sine';
      const f0 = base * (0.85 + Math.random() * 0.3);
      const up = r === 'lake' ? 1.3 : 1.1;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f0 * up, t + 0.05);
      o.frequency.exponentialRampToValueAtTime(f0 * (r === 'lake' ? 0.7 : 0.95), t + 0.12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.035, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 0.15);
      when += 0.12 + Math.random() * 0.1;
    }
  }

  update(dt, rpm, throttle, speed, offroad, slip, water, region) {
    if (!this.ready) return;
    this.engineUpdate(rpm, throttle, speed, offroad, slip, water);
    if (region && region !== this.region) this.setRegion(region);
    this.birdTimer -= dt;
    if (this.birdTimer <= 0) {
      this.bird();
      const dense = this.region === 'forest' ? 1.4 : this.region === 'farm' ? 1.8 : 2.6;
      this.birdTimer = dense + Math.random() * 3.2;
    }
  }
}
