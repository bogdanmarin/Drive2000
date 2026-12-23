// DOM UI: garage cards, HUD, minimap, countdown, pause, results and toasts.
import { formatTime, clamp } from './util.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor(cars, diffs, handlers) {
    this.cars = cars;
    this.diffs = diffs;
    this.h = handlers;
    this.carIdx = 0;
    this.diffIdx = 1;
    this.toastTimer = 0;
    this.lastHud = {};
    this.buildCards();
    this.buildPills();
    $('startBtn').addEventListener('click', () => this.h.start());
    $('resumeBtn').addEventListener('click', () => this.h.resume());
    $('restartBtn').addEventListener('click', () => this.h.restart());
    $('garageBtn').addEventListener('click', () => this.h.garage());
    $('againBtn').addEventListener('click', () => this.h.restart());
    $('toGarageBtn').addEventListener('click', () => this.h.garage());
    $('btnPause').addEventListener('click', () => this.h.pause());
    $('btnSound').addEventListener('click', () => this.h.mute());
    $('btnCam').addEventListener('click', () => this.h.camera());
    $('btnReset').addEventListener('click', () => this.h.reset());
  }
  buildCards() {
    const wrap = $('carCards');
    wrap.innerHTML = '';
    this.cards = this.cars.map((c, i) => {
      const b = document.createElement('button');
      b.className = 'car-card';
      b.innerHTML = `<span class="num">${c.num}</span><div class="yr">${c.year}</div><div class="nm">${c.name}</div><div class="tg">${c.tag}</div>
        <div class="sw"><i style="background:#${c.color.toString(16).padStart(6, '0')}"></i><i style="background:#${c.color2.toString(16).padStart(6, '0')}"></i></div>`;
      b.addEventListener('click', () => this.selectCar(i, true));
      wrap.appendChild(b);
      return b;
    });
  }
  buildPills() {
    const wrap = $('diffPills');
    wrap.innerHTML = '';
    this.pills = this.diffs.map((d, i) => {
      const b = document.createElement('button');
      b.className = 'pill';
      b.innerHTML = `${d.name}<small>${d.blurb}</small>`;
      b.addEventListener('click', () => this.selectDiff(i));
      wrap.appendChild(b);
      return b;
    });
  }
  selectCar(i, notify) {
    this.carIdx = i;
    this.cards.forEach((c, k) => c.classList.toggle('sel', k === i));
    const c = this.cars[i];
    const bar = (v, max) => `<div class="stat-bar"><i style="width:${Math.round((v / max) * 100)}%"></i></div>`;
    $('carDetail').innerHTML = `<div class="meta">${c.year} · ${c.tag}</div><h2>${c.name}</h2><p>${c.blurb}</p>
      <div class="stats">
        <span>Top speed</span>${bar(c.stats.speed, 10)}<span class="stat-val">${Math.round(c.topSpeed * 3.6)} km/h</span>
        <span>Acceleration</span>${bar(c.stats.accel, 10)}<span class="stat-val">${(100 / (c.accel * 3.6)).toFixed(1)} s*</span>
        <span>Handling</span>${bar(c.stats.grip, 10)}<span class="stat-val">${c.grip.toFixed(2)} g</span>
      </div>`;
    if (notify && this.h.carChanged) this.h.carChanged(i);
  }
  selectDiff(i) {
    this.diffIdx = i;
    this.pills.forEach((p, k) => p.classList.toggle('sel', k === i));
    if (this.h.diffChanged) this.h.diffChanged(i);
  }
  setBest(text) { $('bestLine').textContent = text; }

  showMenu(v) { $('menu').classList.toggle('hidden', !v); }
  showHUD(v) { $('hud').classList.toggle('hidden', !v); }
  showTouch(v) { $('touch').classList.toggle('hidden', !v); }
  showPause(v) { $('pause').classList.toggle('hidden', !v); }
  showHint(v) { $('hint').classList.toggle('hidden', !v); }
  resultsVisible(v) { $('results').classList.toggle('hidden', !v); }
  setMuted(m) { $('btnSound').classList.toggle('off', m); $('btnSound').textContent = m ? '✕' : '♪'; }
  setCamLabel(name) { $('btnCam').textContent = name; }

  countdown(text) {
    const el = $('countNum');
    $('countdown').classList.remove('hidden');
    el.textContent = text;
    el.classList.toggle('go', text === 'GO');
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  }
  hideCountdown() { $('countdown').classList.add('hidden'); }

  toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
  }

  initMinimap(route) {
    this.route = route;
    const b = route.bounds;
    const pad = 26, size = 340;
    const sc = Math.min((size - pad * 2) / (b.maxX - b.minX), (size - pad * 2) / (b.maxZ - b.minZ));
    this.mm = {
      sc,
      ox: (size - (b.maxX - b.minX) * sc) / 2 - b.minX * sc,
      oz: (size - (b.maxZ - b.minZ) * sc) / 2 - b.minZ * sc,
    };
    this.mmPts = route.samples.filter((_, i) => i % 4 === 0).map((p) => [this.mm.ox + p.x * sc, this.mm.oz + p.z * sc]);
  }
  drawMinimap(cars, player) {
    const c = $('minimap');
    const ctx = c.getContext('2d');
    const { sc, ox, oz } = this.mm;
    ctx.clearRect(0, 0, 340, 340);
    // lake
    const L = this.route.lake;
    ctx.fillStyle = 'rgba(90,160,210,0.55)';
    ctx.beginPath(); ctx.ellipse(ox + L.cx * sc, oz + L.cz * sc, L.rx * sc * 0.9, L.rz * sc * 0.9, 0, 0, Math.PI * 2); ctx.fill();
    // route
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(21,23,28,0.9)'; ctx.lineWidth = 7;
    ctx.beginPath(); this.mmPts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    ctx.strokeStyle = '#f3ecd8'; ctx.lineWidth = 3.5;
    ctx.beginPath(); this.mmPts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    // section ticks
    ctx.fillStyle = 'rgba(243,236,216,0.6)';
    for (const s of this.route.sections.slice(1)) {
      const p = this.route.samples[Math.round((s.s0 / this.route.length) * (this.route.samples.length - 1))];
      ctx.fillRect(ox + p.x * sc - 2, oz + p.z * sc - 2, 4, 4);
    }
    // start / finish
    const st = this.route.samples[0];
    ctx.fillStyle = '#2f7a4a'; ctx.beginPath(); ctx.arc(ox + st.x * sc, oz + st.z * sc, 5, 0, 7); ctx.fill();
    const fi = this.route.samples[Math.round((this.route.finishS / this.route.length) * (this.route.samples.length - 1))];
    ctx.fillStyle = '#111'; ctx.fillRect(ox + fi.x * sc - 6, oz + fi.z * sc - 6, 12, 12);
    ctx.fillStyle = '#f3ecd8'; ctx.fillRect(ox + fi.x * sc - 6, oz + fi.z * sc - 6, 6, 6); ctx.fillRect(ox + fi.x * sc, oz + fi.z * sc, 6, 6);
    // cars
    for (const car of cars) {
      if (car === player) continue;
      ctx.fillStyle = '#9ec5ff'; ctx.strokeStyle = '#15171c'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ox + car.x * sc, oz + car.z * sc, 5.5, 0, 7); ctx.fill(); ctx.stroke();
    }
    if (player) {
      ctx.fillStyle = '#d8451e'; ctx.strokeStyle = '#f3ecd8'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(ox + player.x * sc, oz + player.z * sc, 7.5, 0, 7); ctx.fill(); ctx.stroke();
    }
  }

  updateHUD(s) {
    const L = this.lastHud;
    const speed = Math.round(Math.abs(s.speed) * 3.6);
    if (L.speed !== speed) { $('speedVal').textContent = speed; L.speed = speed; }
    if (L.gear !== s.gear) { $('gearVal').textContent = s.gear; L.gear = s.gear; }
    const rpm = Math.round(clamp(s.rpm, 0, 1.05) * 100);
    if (L.rpm !== rpm) { $('rpmBar').style.width = rpm + '%'; L.rpm = rpm; }
    const t = formatTime(s.time);
    if (L.time !== t) { $('raceTime').textContent = t; L.time = t; }
    const bt = s.best ? 'Best ' + formatTime(s.best) : 'Best --:--.--';
    if (L.best !== bt) { $('bestTime').textContent = bt; L.best = bt; }
    if (L.pos !== s.pos) { $('posNum').textContent = s.pos; L.pos = s.pos; }
    if (L.total !== s.total) { $('posTotal').textContent = '/' + s.total; L.total = s.total; }
    if (L.sec !== s.section) { $('sectionName').textContent = s.section; L.sec = s.section; }
    const prog = Math.round(clamp(s.progress, 0, 1) * 1000) / 10;
    if (L.prog !== prog) { $('progressFill').style.width = prog + '%'; L.prog = prog; }
    if (L.dots !== s.dots) {
      const d = $('progressDots');
      d.innerHTML = s.dots.map((x) => `<div class="dot${x.me ? ' me' : ''}" style="left:${x.p}%"></div>`).join('');
      L.dots = s.dots;
    }
  }

  showResults(r) {
    this.resultsVisible(true);
    $('resSub').textContent = r.section;
    $('resPos').textContent = r.pos;
    $('resPosTxt').textContent = r.pos === 1 ? 'st — winner' : r.pos === 2 ? 'nd place' : r.pos === 3 ? 'rd place' : 'th place';
    $('resTime').textContent = formatTime(r.time);
    $('resGap').textContent = r.pos === 1 ? '—' : '+' + formatTime(r.time - r.winnerTime).replace(/^0:/, '');
    $('resCar').textContent = r.car.name;
    $('resDiff').textContent = r.diff;
    $('resNewBest').classList.toggle('hidden', !r.newBest);
    $('resTable').innerHTML = r.table.map((row, i) => `<tr class="${row.me ? 'me' : ''}"><td>${i + 1}</td><td>${row.name}</td><td>${row.car}</td><td style="text-align:right">${row.done ? formatTime(row.time) : '—'}</td></tr>`).join('');
  }
}
