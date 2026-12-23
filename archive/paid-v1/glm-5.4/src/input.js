// Keyboard and touch input. Exposes a single frame-stable input object.
import { clamp } from './util.js';

export class Input {
  constructor() {
    this.keys = new Set();
    this.touch = { steer: 0, throttle: 0, brake: 0, handbrake: false };
    this.touchActive = false;
    this.handlers = {};
    this.anyKeyHandlers = [];
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      for (const h of this.anyKeyHandlers) h();
      const map = { KeyC: 'camera', KeyR: 'reset', KeyM: 'mute', Escape: 'pause', KeyP: 'pause', Enter: 'confirm' };
      if (map[e.code] && this.handlers[map[e.code]]) this.handlers[map[e.code]]();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.releaseAll(); });
  }
  on(name, fn) { this.handlers[name] = fn; }
  onAnyKey(fn) { this.anyKeyHandlers.push(fn); }
  releaseAll() {
    this.touch.throttle = 0; this.touch.brake = 0; this.touch.steer = 0; this.touch.handbrake = false;
    document.querySelectorAll('.tcbtn.active').forEach((b) => b.classList.remove('active'));
  }
  // Bind an on-screen control to a touch action.
  bindButton(el, action, value) {
    const set = (v) => {
      if (action === 'steer') this.touch.steer = v;
      else if (action === 'throttle') this.touch.throttle = v;
      else if (action === 'brake') this.touch.brake = v;
      else if (action === 'handbrake') this.touch.handbrake = !!v;
      this.touchActive = true;
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      el.classList.add('active');
      set(value);
      for (const h of this.anyKeyHandlers) h();
    });
    const clear = () => { el.classList.remove('active'); set(0); };
    el.addEventListener('pointerup', clear);
    el.addEventListener('pointercancel', clear);
    el.addEventListener('lostpointercapture', clear);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  get throttle() { return this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : this.touch.throttle; }
  get brake() { return this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : this.touch.brake; }
  get steer() {
    let s = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) s -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) s += 1;
    if (s === 0) s = this.touch.steer;
    return clamp(s, -1, 1);
  }
  get handbrake() { return this.keys.has('Space') || this.touch.handbrake; }
}
