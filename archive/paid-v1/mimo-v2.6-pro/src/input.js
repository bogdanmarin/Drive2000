// Route 2000 — keyboard + touch input
import { clamp } from './util.js';

export class Input {
  constructor() {
    this.keys = new Set();
    this.touch = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
    this.actions = { cam: false, mute: false, reset: false, pause: false };
    this._pressed = new Set();
    this.anyGesture = false;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      this._pressed.add(k);
      this.anyGesture = true;
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) {
        e.preventDefault();
      }
    }, { passive: false });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touch.steer = 0; this.touch.throttle = 0;
      this.touch.brake = 0; this.touch.handbrake = 0;
    });

    const anyTouch = () => { this.anyGesture = true; };
    window.addEventListener('touchstart', anyTouch, { passive: true });
    window.addEventListener('pointerdown', anyTouch, { passive: true });
  }

  consume(key) {
    const k = key.toLowerCase();
    if (this._pressed.has(k)) {
      this._pressed.delete(k);
      return true;
    }
    return false;
  }

  endFrame() {
    this._pressed.clear();
    this.actions.cam = false;
    this.actions.mute = false;
    this.actions.reset = false;
    this.actions.pause = false;
  }

  bindButton(id, onStart, onEnd) {
    const el = document.getElementById(id);
    if (!el) return;
    const start = (e) => {
      e.preventDefault();
      this.anyGesture = true;
      el.classList.add('active');
      onStart && onStart();
    };
    const end = (e) => {
      e.preventDefault();
      el.classList.remove('active');
      onEnd && onEnd();
    };
    el.addEventListener('touchstart', start, { passive: false });
    el.addEventListener('touchend', end, { passive: false });
    el.addEventListener('touchcancel', end, { passive: false });
    el.addEventListener('mousedown', start);
    window.addEventListener('mouseup', end);
  }

  // Gather driving controls for this frame
  drive() {
    const k = this.keys;
    let throttle = 0, brake = 0, steer = 0, handbrake = 0;

    if (k.has('w') || k.has('arrowup')) throttle = 1;
    if (k.has('s') || k.has('arrowdown')) brake = 1;
    if (k.has('a') || k.has('arrowleft')) steer -= 1;
    if (k.has('d') || k.has('arrowright')) steer += 1;
    if (k.has(' ')) handbrake = 1;

    throttle = Math.max(throttle, this.touch.throttle);
    brake = Math.max(brake, this.touch.brake);
    handbrake = Math.max(handbrake, this.touch.handbrake);
    steer = clamp(steer + this.touch.steer, -1, 1);

    if (this.consume('c')) this.actions.cam = true;
    if (this.consume('m')) this.actions.mute = true;
    if (this.consume('r')) this.actions.reset = true;
    if (this.consume('escape') || this.consume('p')) this.actions.pause = true;

    return { throttle, brake, steer, handbrake };
  }
}
