export class Input {
  constructor(handlers = {}) {
    this.keys = new Set();
    this.touch = { left: false, right: false, gas: false, brake: false, handbrake: false };
    this.handlers = handlers;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyR' && this.handlers.onReset) this.handlers.onReset();
      if (e.code === 'KeyC' && this.handlers.onCamera) this.handlers.onCamera();
      if (e.code === 'KeyM' && this.handlers.onMute) this.handlers.onMute();
      if (e.code === 'Escape' && this.handlers.onPause) this.handlers.onPause();
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.clearTouch(); });

    this.bindHold('btn-left', 'left');
    this.bindHold('btn-right', 'right');
    this.bindHold('btn-gas', 'gas');
    this.bindHold('btn-brake', 'brake');
    this.bindHold('btn-handbrake', 'handbrake');
    const bindTap = (id, fn) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); });
    };
    bindTap('btn-reset', () => this.handlers.onReset && this.handlers.onReset());
    bindTap('btn-cam', () => this.handlers.onCamera && this.handlers.onCamera());
    bindTap('btn-sound', () => this.handlers.onMute && this.handlers.onMute());
    document.addEventListener('touchmove', (e) => {
      if (this.handlers.isDriving && this.handlers.isDriving()) e.preventDefault();
    }, { passive: false });
    document.addEventListener('contextmenu', (e) => { if (e.target.closest('.touch-btn, .touch-small')) e.preventDefault(); });
  }

  bindHold(id, prop) {
    const el = document.getElementById(id);
    if (!el) return;
    const down = (e) => {
      e.preventDefault();
      this.touch[prop] = true;
      el.classList.add('active');
      try { el.setPointerCapture(e.pointerId); } catch {}
    };
    const up = (e) => {
      this.touch[prop] = false;
      el.classList.remove('active');
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  }

  clearTouch() {
    for (const k of Object.keys(this.touch)) this.touch[k] = false;
    document.querySelectorAll('.touch-btn.active, .touch-small.active').forEach(el => el.classList.remove('active'));
  }

  get() {
    const k = this.keys;
    const left = k.has('ArrowLeft') || k.has('KeyA') || this.touch.left;
    const right = k.has('ArrowRight') || k.has('KeyD') || this.touch.right;
    const gas = k.has('ArrowUp') || k.has('KeyW') || this.touch.gas;
    const brake = k.has('ArrowDown') || k.has('KeyS') || this.touch.brake;
    const handbrake = k.has('Space') || this.touch.handbrake;
    return { steer: (left ? 1 : 0) - (right ? 1 : 0), gas, brake, handbrake };
  }
}
