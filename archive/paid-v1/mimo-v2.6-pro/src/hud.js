// Route 2000 — HUD, garage menu, overlays
import { clamp, lerp, fmtTime } from './util.js';
import { CARS } from './cars.js';
import { SECTIONS } from './track.js';

export class UI {
  constructor(course) {
    this.course = course;
    this.el = {};
    const ids = [
      'hud', 'section-name', 'progress-fill', 'position', 'timer', 'best',
      'speed', 'gear', 'rpm-fill', 'minimap', 'menu', 'pause-overlay', 'results',
      'countdown', 'toast', 'nogl', 'garage-cars', 'car-name', 'car-year', 'car-era',
      'car-desc', 'stat-top', 'stat-accel', 'stat-grip', 'stat-top-fill', 'stat-accel-fill',
      'stat-grip-fill', 'btn-start', 'difficulty', 'results-title', 'results-pos',
      'results-time', 'results-best', 'results-car', 'btn-again', 'btn-garage',
      'btn-resume', 'btn-quit', 'controls-help', 'best-label', 'fx-badge', 'touch',
      'hud-buttons', 'pause-time', 'finish-banner', 'toast-inner',
    ];
    for (const id of ids) this.el[id] = document.getElementById(id);
    this.minimapCtx = this.el.minimap ? this.el.minimap.getContext('2d') : null;
    this.selectedCar = CARS[0].id;
    this.difficulty = 'club';
    this.bestTimes = {};
    this._buildGarage();
  }

  _buildGarage() {
    const wrap = this.el['garage-cars'];
    if (!wrap) return;
    wrap.innerHTML = '';
    for (const car of CARS) {
      const card = document.createElement('button');
      card.className = 'car-card';
      card.dataset.id = car.id;
      card.innerHTML = `
        <div class="car-card-swatch" style="background:#${car.body.toString(16).padStart(6, '0')}"></div>
        <div class="car-card-name">${car.name}</div>
        <div class="car-card-year">${car.year}</div>
        <div class="car-card-stats">
          <span>${car.stats.top} km/h</span>
          <span>${car.stats.accel}s</span>
        </div>`;
      card.addEventListener('click', () => {
        this.selectCar(car.id);
        this.onCarSelect && this.onCarSelect(car.id);
      });
      wrap.appendChild(card);
    }

    if (this.el.difficulty) {
      this.el.difficulty.querySelectorAll('button').forEach((b) => {
        b.addEventListener('click', () => {
          this.setDifficulty(b.dataset.diff);
          this.onDifficulty && this.onDifficulty(b.dataset.diff);
        });
      });
    }

    const cam = (id, fn) => {
      const b = document.getElementById(id);
      if (b) b.addEventListener('click', fn);
    };
    cam('btn-start', () => this.onStart && this.onStart());
    cam('btn-again', () => this.onAgain && this.onAgain());
    cam('btn-garage', () => this.onGarage && this.onGarage());
    cam('btn-resume', () => this.onResume && this.onResume());
    cam('btn-quit', () => this.onQuit && this.onQuit());
  }

  selectCar(id) {
    this.selectedCar = id;
    const car = CARS.find((c) => c.id === id) || CARS[0];
    if (this.el['car-name']) this.el['car-name'].textContent = car.name;
    if (this.el['car-year']) this.el['car-year'].textContent = String(car.year);
    if (this.el['car-era']) this.el['car-era'].textContent = car.era;
    if (this.el['car-desc']) this.el['car-desc'].textContent = car.desc;
    const setBar = (k, v, max) => {
      const f = this.el[`stat-${k}-fill`];
      if (f) f.style.width = `${clamp(v / max * 100, 6, 100)}%`;
      const t = this.el[`stat-${k}`];
      if (t) t.textContent = k === 'accel' ? `${v}s` : (k === 'top' ? `${v} km/h` : `${v}/10`);
    };
    setBar('top', car.stats.top, 300);
    setBar('accel', car.stats.accel, 11);
    setBar('grip', car.stats.grip, 10);
    document.querySelectorAll('.car-card').forEach((c) => {
      c.classList.toggle('selected', c.dataset.id === id);
    });
  }

  setDifficulty(diff) {
    this.difficulty = diff;
    if (this.el.difficulty) {
      this.el.difficulty.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('selected', b.dataset.diff === diff);
      });
    }
    this.updateBestLabel();
  }

  setBestTimes(best) {
    this.bestTimes = best || {};
    this.updateBestLabel();
  }

  updateBestLabel() {
    const key = `${this.selectedCar}:${this.difficulty}`;
    const b = this.bestTimes[key];
    if (this.el['best-label']) {
      this.el['best-label'].textContent = b ? `Best: ${fmtTime(b)}` : 'Best: —';
    }
  }

  showMenu() {
    this._set('menu', true);
    this._set('hud', false);
    this._set('results', false);
    this._set('pause-overlay', false);
    this._set('countdown', false);
    this._set('finish-banner', false);
    this.updateBestLabel();
  }

  showRace(showTouch) {
    this._set('menu', false);
    this._set('hud', true);
    this._set('results', false);
    this._set('pause-overlay', false);
    this._set('touch', !!showTouch);
    this._set('hud-buttons', true);
    this._set('finish-banner', false);
  }

  showPause(show) {
    this._set('pause-overlay', show);
    if (show && this.el['pause-time']) {
      this.el['pause-time'].textContent = fmtTime(this._time || 0);
    }
  }

  showResults(data) {
    this._set('results', true);
    this._set('finish-banner', true);
    if (this.el['results-title']) this.el['results-title'].textContent = data.won ? 'VICTORY' : 'FINISHED';
    if (this.el['results-pos']) this.el['results-pos'].textContent = `P${data.position}`;
    if (this.el['results-time']) this.el['results-time'].textContent = fmtTime(data.time);
    if (this.el['results-best']) {
      this.el['results-best'].textContent = data.newBest
        ? 'NEW BEST'
        : `Best ${fmtTime(data.best)}`;
      this.el['results-best'].classList.toggle('new-best', !!data.newBest);
    }
    if (this.el['results-car']) this.el['results-car'].textContent = data.carName;
  }

  hideResults() {
    this._set('results', false);
    this._set('finish-banner', false);
  }

  setCountdown(n) {
    const el = this.el.countdown;
    if (!el) return;
    if (n === null) { el.style.display = 'none'; return; }
    el.style.display = 'flex';
    el.textContent = n > 0 ? String(n) : 'GO!';
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('pulse');
  }

  toast(msg, ms = 3200) {
    const t = this.el.toast;
    const inner = this.el['toast-inner'];
    if (!t) return;
    if (inner) inner.textContent = msg;
    t.style.display = 'block';
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => { t.style.display = 'none'; }, ms);
  }

  setFxBadge(text) {
    if (this.el['fx-badge']) this.el['fx-badge'].textContent = text;
  }

  _set(id, show) {
    const el = this.el[id];
    if (!el) return;
    if (id === 'touch' || id === 'hud-buttons') {
      el.style.display = show ? 'flex' : 'none';
    } else if (id === 'countdown' || id === 'toast' || id === 'nogl') {
      el.style.display = show ? 'flex' : 'none';
    } else {
      el.classList.toggle('hidden', !show);
    }
  }

  // ---------------------------------------------------------------------------
  updateHUD(state) {
    this._time = state.time;
    if (this.el['section-name']) this.el['section-name'].textContent = state.section;
    if (this.el['progress-fill']) this.el['progress-fill'].style.width = `${state.progress * 100}%`;
    if (this.el.position) this.el.position.textContent = `P${state.position}/${state.total}`;
    if (this.el.timer) this.el.timer.textContent = fmtTime(state.time);
    if (this.el.best) this.el.best.textContent = state.best ? fmtTime(state.best) : '--:--.---';
    if (this.el.speed) this.el.speed.textContent = String(Math.max(0, Math.round(state.speedKmh)));
    if (this.el.gear) this.el.gear.textContent = state.gear === 0 ? 'R' : String(state.gear);
    if (this.el['rpm-fill']) {
      this.el['rpm-fill'].style.width = `${clamp(state.rpmNorm * 100, 0, 100)}%`;
      this.el['rpm-fill'].classList.toggle('redline', state.rpmNorm > 0.88);
    }
  }

  drawMinimap(player, opponents, progress) {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const canvas = this.el.minimap;
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // background
    ctx.fillStyle = 'rgba(12,18,22,0.55)';
    ctx.fillRect(0, 0, W, H);

    // compute bounds once
    if (!this._mapBounds) {
      let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
      for (const s of this.course.samples) {
        minX = Math.min(minX, s.pos.x); maxX = Math.max(maxX, s.pos.x);
        minZ = Math.min(minZ, s.pos.z); maxZ = Math.max(maxZ, s.pos.z);
      }
      const pad = 18;
      const sc = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxZ - minZ));
      this._mapBounds = {
        sc,
        ox: (W - (maxX - minX) * sc) / 2 - minX * sc,
        oz: (H - (maxZ - minZ) * sc) / 2 - minZ * sc,
      };
    }
    const b = this._mapBounds;
    const px = (x) => x * b.sc + b.ox;
    const pz = (z) => z * b.sc + b.oz;

    // course line
    ctx.beginPath();
    for (let i = 0; i < this.course.samples.length; i += 4) {
      const s = this.course.samples[i];
      const x = px(s.pos.x), y = pz(s.pos.z);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(226,214,180,0.75)';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // finish marker
    const fin = this.course.samples[this.course.samples.length - 1];
    ctx.fillStyle = '#e8e0c8';
    ctx.fillRect(px(fin.pos.x) - 3, pz(fin.pos.z) - 3, 6, 6);

    // opponents
    for (const o of opponents || []) {
      ctx.beginPath();
      ctx.arc(px(o.pos.x), pz(o.pos.z), 3.2, 0, Math.PI * 2);
      ctx.fillStyle = o.color || '#d8a24a';
      ctx.fill();
    }

    // player
    if (player) {
      const x = px(player.pos.x), y = pz(player.pos.z);
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#f4f0e2';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#1a2a33';
      ctx.stroke();
    }
  }
}
