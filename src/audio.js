export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ready = false;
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
      this.master.gain.value = this.muted ? 0 : 0.55;
      this.master.connect(ctx.destination);

      // engine: two oscillators through a low-pass filter
      this.engGain = ctx.createGain();
      this.engGain.gain.value = 0;
      this.engFilter = ctx.createBiquadFilter();
      this.engFilter.type = 'lowpass';
      this.engFilter.frequency.value = 500;
      this.engFilter.Q.value = 1.1;
      this.osc1 = ctx.createOscillator();
      this.osc1.type = 'sawtooth';
      this.osc1.frequency.value = 60;
      this.osc2 = ctx.createOscillator();
      this.osc2.type = 'square';
      this.osc2.frequency.value = 30;
      const g2 = ctx.createGain();
      g2.gain.value = 0.45;
      this.osc1.connect(this.engFilter);
      this.osc2.connect(g2); g2.connect(this.engFilter);
      this.engFilter.connect(this.engGain);
      this.engGain.connect(this.master);
      this.osc1.start();
      this.osc2.start();

      // shared noise buffer
      const len = Math.floor(ctx.sampleRate * 2);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      // tyre skid
      this.noise = ctx.createBufferSource();
      this.noise.buffer = buf;
      this.noise.loop = true;
      this.skidFilter = ctx.createBiquadFilter();
      this.skidFilter.type = 'bandpass';
      this.skidFilter.frequency.value = 1500;
      this.skidFilter.Q.value = 1.4;
      this.skidGain = ctx.createGain();
      this.skidGain.gain.value = 0;
      this.noise.connect(this.skidFilter);
      this.skidFilter.connect(this.skidGain);
      this.skidGain.connect(this.master);

      // wind / road noise
      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = 'lowpass';
      this.windFilter.frequency.value = 420;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0;
      this.noise.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.master);
      this.noise.start();

      this.ready = true;
    } catch (e) {
      this.ready = false;
    }
  }

  update(rpm01, throttle, speed01, skid, active) {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    const freq = 52 + rpm01 * 165;
    this.osc1.frequency.setTargetAtTime(freq, t, 0.04);
    this.osc2.frequency.setTargetAtTime(freq * 0.5, t, 0.04);
    const targetGain = active ? 0.10 + throttle * 0.12 + rpm01 * 0.03 : 0;
    this.engGain.gain.setTargetAtTime(targetGain, t, 0.08);
    this.engFilter.frequency.setTargetAtTime(320 + throttle * 1500 + rpm01 * 900, t, 0.08);
    this.skidGain.gain.setTargetAtTime(active ? Math.min(0.28, skid * 0.28) : 0, t, 0.05);
    this.windGain.gain.setTargetAtTime(active ? speed01 * speed01 * 0.14 : 0, t, 0.12);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.55, this.ctx.currentTime, 0.05);
    return this.muted;
  }
}
