// Drives a full race headlessly with synthetic keyboard input and screenshots key moments.
import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import path from 'node:path';
const file = 'file://' + path.resolve(process.cwd(), 'index.html') + (process.argv[2] || '');
const tag = process.argv[3] || 'race';
const browser = await chromium.launch({ headless: true, executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text().slice(0, 200)}`); });
await page.goto(file);
await page.waitForFunction(() => window.__r2000, null, { timeout: 90000 });
await page.waitForTimeout(500);
await page.click('#startBtn');
await page.waitForTimeout(1200);
await page.screenshot({ path: `shots/${tag}-countdown.png` });
// wait for GO then drive with a simple steering controller toward the road centre
await page.waitForFunction(() => window.__r2000.game.state === 'racing', null, { timeout: 15000 });
const t0 = Date.now();
let shots = 0;
while (Date.now() - t0 < 240000) {
  const st = await page.evaluate(() => {
    const g = window.__r2000.game, p = g.player;
    return { state: g.state, s: p.s, speed: p.speed, x: p.x, z: p.z, h: p.heading, surface: p.surface, gear: p.gear, rpm: p.rpm, pos: g.cars.indexOf(p), time: g.raceTime };
  });
  if (st.state === 'finished') { console.log('FINISHED', JSON.stringify(st)); break; }
  if (st.state === 'paused') await page.keyboard.press('Escape');
  // simple driver: steer toward a look-ahead point on the road, brake for corners
  const ctl = await page.evaluate(() => {
    const { game, route } = window.__r2000; const p = game.player;
    const S = route.samples; const idx = Math.min(S.length - 1, Math.round((p.s + 25 + Math.abs(p.speed) * 0.6) / route.length * (S.length - 1)));
    const t = S[idx];
    const desired = Math.atan2(t.x - p.x, t.z - p.z);
    let err = desired - p.heading; while (err > Math.PI) err -= 2 * Math.PI; while (err < -Math.PI) err += 2 * Math.PI;
    let curv = 0; for (let k = 0; k < 90; k += 6) { const q = S[Math.min(S.length - 1, Math.round((p.s + k) / route.length * (S.length - 1)))]; curv = Math.max(curv, Math.abs(q.curv)); }
    const vT = curv > 1e-4 ? Math.sqrt(7.5 / curv) : 99;
    return { steer: Math.max(-1, Math.min(1, -err * 2.5)), vT, speed: p.speed };
  });
  const keys = [];
  await page.keyboard.up('ArrowLeft'); await page.keyboard.up('ArrowRight');
  if (ctl.steer < -0.3) keys.push('ArrowLeft'); if (ctl.steer > 0.3) keys.push('ArrowRight');
  for (const k of keys) await page.keyboard.down(k);
  if (ctl.speed > ctl.vT + 2) { await page.keyboard.up('ArrowUp'); await page.keyboard.down('ArrowDown'); } else { await page.keyboard.up('ArrowDown'); await page.keyboard.down('ArrowUp'); }
  if (st.time > 2 && shots === 0) { await page.screenshot({ path: `shots/${tag}-drive1.png` }); shots++; }
  if (st.s > 700 && shots === 1) { await page.screenshot({ path: `shots/${tag}-drive2.png` }); shots++; }
  if (st.s > 1500 && shots === 2) { await page.screenshot({ path: `shots/${tag}-drive3.png` }); shots++; }
  if (st.s > 2200 && shots === 3) { await page.screenshot({ path: `shots/${tag}-drive4.png` }); shots++; }
  if (st.s > 2700 && shots === 4) { await page.screenshot({ path: `shots/${tag}-drive5.png` }); shots++; }
  if (Math.random() < 0.02) console.log(JSON.stringify(st));
  await page.waitForTimeout(120);
}
await page.keyboard.up('ArrowUp');
await page.waitForTimeout(4000);
await page.screenshot({ path: `shots/${tag}-finish.png` });
const res = await page.evaluate(() => ({ state: window.__r2000.game.state, best: window.__r2000.game.best, results: document.getElementById('results').className, table: document.getElementById('resTable').innerText }));
console.log('RESULT', JSON.stringify(res));
console.log('errors:', errors.length ? errors.slice(0, 10) : 'none');
await browser.close();
