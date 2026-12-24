// Web Audio: synthesized engine, tyre, wind, collisions, countryside ambience. No audio files.
'use strict';
(function () {
  const AU = {};
  let ctx = null, master = null, muted = false;
  let engine = null, wind = null, ambience = null, tyre = null;

  function noiseBuf(c, sec) {
    const b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  AU.init = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.6;
      master.connect(ctx.destination);
      // Engine: two detuned sawtooth/square oscillators through lowpass
      const eg = ctx.createGain(); eg.gain.value = 0;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
      const o2 = ctx.createOscillator(); o2.type = 'square';
      const g1 = ctx.createGain(); g1.gain.value = 0.12;
      const g2 = ctx.createGain(); g2.gain.value = 0.06;
      o1.connect(g1); o2.connect(g2); g1.connect(lp); g2.connect(lp); lp.connect(eg); eg.connect(master);
      o1.start(); o2.start();
      engine = { o1, o2, eg, lp };
      // Wind / noise bed
      const ns = ctx.createBufferSource(); ns.buffer = noiseBuf(ctx, 2); ns.loop = true;
      const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 500; wf.Q.value = 0.7;
      const wg = ctx.createGain(); wg.gain.value = 0.05;
      ns.connect(wf); wf.connect(wg); wg.connect(master); ns.start();
      wind = { ns, wf, wg };
      // Tyre/road noise
      const tn = ctx.createBufferSource(); tn.buffer = noiseBuf(ctx, 2); tn.loop = true;
      const tf = ctx.createBiquadFilter(); tf.type = 'highpass'; tf.frequency.value = 1400;
      const tg = ctx.createGain(); tg.gain.value = 0;
      tn.connect(tf); tf.connect(tg); tg.connect(master); tn.start();
      tyre = { tn, tf, tg };
      // Countryside ambience: gentle breeze plus birdsong chirp scheduler
      AU.ambient();
    } catch (e) { ctx = null; }
  };

  AU.setMuted = function (m) {
    muted = m;
    if (master) master.gain.value = m ? 0 : 0.6;
  };

  // Called each frame from game: throttle 0..1, rpm, slip 0..1, offroad 0..1, speed
  AU.update = function (throttle, speed, slip, offroad) {
    if (!ctx || !engine) return;
    const t = ctx.currentTime;
    const f = 40 + speed * 3.2 + throttle * 30;
    engine.o1.frequency.setTargetAtTime(f, t, 0.05);
    engine.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    engine.lp.frequency.setTargetAtTime(500 + throttle * 1200, t, 0.1);
    engine.eg.gain.setTargetAtTime(0.10 + throttle * 0.12, t, 0.05);
    tyre.tg.gain.setTargetAtTime(Math.min(0.5, speed * 0.01 + slip * 0.4 + offroad * 0.2), t, 0.1);
    wind.wg.gain.setTargetAtTime(0.03 + speed * 0.0015, t, 0.3);
  };

  AU.thud = function (v) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.25);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.7 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.32);
  };

  AU.rustle = function (v) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx, 0.5);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2500;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.25 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + 0.45);
  };

  AU.shift = function () {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 180;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.13);
  };

  // Countryside ambience: breeze + birds on a timer
  AU.ambient = function () {
    if (!ctx) return;
    const bird = () => {
      if (!ctx || muted) { setTimeout(bird, 2000); return; }
      const t = ctx.currentTime;
      const n = 2 + Math.floor(Math.random()*4);
      for (let i = 0; i < n; i++) {
        const o = ctx.createOscillator(); o.type = 'sine';
        const f0 = 2200 + Math.random()*1200;
        o.frequency.setValueAtTime(f0, t + i*0.12);
        o.frequency.exponentialRampToValueAtTime(f0*1.3, t + i*0.12 + 0.05);
        o.frequency.exponentialRampToValueAtTime(f0*0.9, t + i*0.12 + 0.09);
        const g = ctx.createGain(); g.gain.setValueAtTime(0, t + i*0.12);
        g.gain.linearRampToValueAtTime(0.05, t + i*0.12 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + i*0.12 + 0.11);
        o.connect(g); g.connect(master); o.start(t + i*0.12); o.stop(t + i*0.12 + 0.12);
      }
      setTimeout(bird, 2500 + Math.random()*4000);
    };
    setTimeout(bird, 1500);
  };

  window.AU = AU;
})();
