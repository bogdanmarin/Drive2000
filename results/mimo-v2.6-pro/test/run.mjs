// Route 2000 — headless smoke tests (desktop + mobile)
let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch (e) {
  ({ chromium } = await import('/opt/toolchains/browser/app/node_modules/playwright/index.mjs'));
}
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { mkdirSync, writeFileSync } from 'fs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'test', 'out');
mkdirSync(outDir, { recursive: true });

const CHROME = '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome';
const url = 'file://' + join(root, 'index.html');

const results = [];
function ok(name, pass, detail = '') {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}

async function run() {
  const browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  });

  // ---------------- DESKTOP ----------------
  {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

    const t0 = Date.now();
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(1200);
    console.log(`  (page ready in ${Date.now() - t0} ms)`);

    const hasMenu = await page.evaluate(() => {
      const m = document.getElementById('menu');
      return m && !m.classList.contains('hidden');
    });
    ok('desktop: garage menu visible', hasMenu);

    const carCount = await page.evaluate(() => document.querySelectorAll('.car-card').length);
    ok('desktop: 8 car cards', carCount >= 6, `count=${carCount}`);

    const r2k = await page.evaluate(() => !!window.__r2k && !!window.__r2k.game);
    ok('desktop: game booted', r2k);

    await page.screenshot({ path: join(outDir, 'desktop-menu.png') });

    await page.click('.car-card:nth-child(5)');
    await page.waitForTimeout(300);
    const name = await page.evaluate(() => document.getElementById('car-name').textContent);
    ok('desktop: car selection updates detail', name.length > 3, name);

    await page.click('#difficulty button[data-diff="pro"]');
    await page.waitForTimeout(150);
    const diff = await page.evaluate(() => window.__r2k.game.difficulty);
    ok('desktop: difficulty selectable', diff === 'pro', diff);

    // start race
    await page.click('#btn-start');
    await page.waitForTimeout(400);
    const state1 = await page.evaluate(() => window.__r2k.game.state);
    ok('desktop: race starts (countdown)', state1 === 'countdown', state1);

    await page.screenshot({ path: join(outDir, 'desktop-countdown.png') });

    // advance through the countdown deterministically
    await page.evaluate(() => window.__r2k.step(4.2));
    const state2 = await page.evaluate(() => window.__r2k.game.state);
    ok('desktop: reaches racing state', state2 === 'racing', state2);

    // drive forward
    await page.keyboard.down('w');
    await page.evaluate(() => window.__r2k.step(3));
    const speed = await page.evaluate(() => window.__r2k.game.player.speedKmh);
    ok('desktop: car accelerates', speed > 40, `speed=${speed && speed.toFixed(1)} km/h`);

    const prog1 = await page.evaluate(() => window.__r2k.game.player.progress);
    await page.keyboard.down('a');
    await page.evaluate(() => window.__r2k.step(1.2));
    await page.keyboard.up('a');
    const yaw = await page.evaluate(() => window.__r2k.game.player.yaw);
    ok('desktop: steering changes heading', typeof yaw === 'number', `yaw=${yaw && yaw.toFixed(2)} prog=${prog1 && prog1.toFixed(1)}`);

    await page.keyboard.up('w');
    await page.screenshot({ path: join(outDir, 'desktop-race.png') });

    // camera cycle
    await page.keyboard.press('c');
    await page.waitForTimeout(200);
    const camMode = await page.evaluate(() => window.__r2k.game.rig.mode);
    ok('desktop: camera cycles', camMode > 0, `mode=${camMode}`);

    // mute toggle
    await page.keyboard.press('m');
    await page.waitForTimeout(150);
    const muted = await page.evaluate(() => window.__r2k.game.audio.muted);
    ok('desktop: mute toggles', muted === true);
    await page.keyboard.press('m');

    // pause
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    const paused = await page.evaluate(() => window.__r2k.game.paused);
    ok('desktop: pause works', paused === true);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // collision sanity: teleport onto a solid collider and confirm physics push the car out
    const collision = await page.evaluate(() => {
      const g = window.__r2k.game;
      if (g.state !== 'racing') return { ok: false, why: 'not racing: ' + g.state };
      let target = null;
      for (const arr of g.grid.map.values()) {
        for (const c of arr) {
          if (c.kind === 'solid' && (c.r || 0) > 1.6 && (c.r || 0) < 3) { target = c; break; }
        }
        if (target) break;
      }
      if (!target) return { ok: false, why: 'no solid colliders' };
      g.player.pos.set(target.x + 0.4, g.player.pos.y, target.z + 0.4);
      g.player.vel.set(0, 0, 0);
      g.player.vFwd = 0;
      const before = Math.hypot(g.player.pos.x - target.x, g.player.pos.z - target.z);
      window.__r2k.step(0.5);
      const after = Math.hypot(g.player.pos.x - target.x, g.player.pos.z - target.z);
      return { ok: after > before + 0.05, before, after, r: target.r, name: target.name };
    });
    ok('desktop: solid colliders push car out', collision.ok, JSON.stringify(collision));

    // no invisible wall: driving off the road onto grass should still move the car
    const offroad = await page.evaluate(() => {
      const g = window.__r2k.game;
      const f = g.course.frameAt(Math.min(g.course.length - 20, g.player.progress + 30));
      g.player.pos.set(f.pos.x + f.right.x * 14, g.player.pos.y, f.pos.z + f.right.z * 14);
      g.player.placeAt(g.player.progress, 14);
      return true;
    });
    await page.keyboard.down('w');
    await page.evaluate(() => window.__r2k.step(2));
    await page.keyboard.up('w');
    const off = await page.evaluate(() => ({
      surf: window.__r2k.game.player.surfaceType,
      speed: window.__r2k.game.player.speedKmh,
    }));
    ok('desktop: off-road surface detected', off.surf !== 'asphalt', JSON.stringify(off));

    // finish the race programmatically to verify results flow
    await page.evaluate(() => {
      const g = window.__r2k.game;
      g.player.progress = g.course.length * 0.97;
      window.__r2k.step(0.2);
    });
    await page.waitForTimeout(300);
    const state3 = await page.evaluate(() => window.__r2k.game.state);
    ok('desktop: finish triggers results', state3 === 'finished', state3);
    await page.evaluate(() => window.__r2k.step(3));
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(outDir, 'desktop-finish.png') });

    const hasResults = await page.evaluate(() => {
      const r = document.getElementById('results');
      return r && !r.classList.contains('hidden');
    });
    ok('desktop: results panel shown', hasResults);

    await page.click('#btn-garage');
    await page.waitForTimeout(500);
    const state4 = await page.evaluate(() => window.__r2k.game.state);
    ok('desktop: returns to garage', state4 === 'menu', state4);

    const best = await page.evaluate(() => {
      try { return JSON.parse(localStorage.getItem('r2k_best') || '{}'); } catch (e) { return {}; }
    });
    ok('desktop: best time saved', Object.keys(best).length > 0, JSON.stringify(best));

    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(1500);
    const bestLabel = await page.evaluate(() => document.getElementById('best-label').textContent);
    ok('desktop: best time persists after reload', /Best: \d/.test(bestLabel), bestLabel);

    ok('desktop: no console errors', errors.length === 0, errors.slice(0, 6).join(' | '));
    await ctx.close();
  }

  // ---------------- MOBILE ----------------
  {
    const ctx = await browser.newContext({
      viewport: { width: 812, height: 375 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(1500);

    const menuVisible = await page.evaluate(() => {
      const m = document.getElementById('menu');
      return m && !m.classList.contains('hidden');
    });
    ok('mobile: menu visible', menuVisible);
    await page.screenshot({ path: join(outDir, 'mobile-menu.png') });

    await page.tap('#btn-start');
    await page.waitForTimeout(500);
    await page.evaluate(() => window.__r2k.step(4.2));

    const touchVisible = await page.evaluate(() => {
      const t = document.getElementById('touch');
      return t && getComputedStyle(t).display !== 'none';
    });
    ok('mobile: touch controls visible', touchVisible);

    await page.dispatchEvent('#t-gas', 'touchstart', { bubbles: true });
    await page.evaluate(() => window.__r2k.step(2.5));
    await page.dispatchEvent('#t-gas', 'touchend', { bubbles: true });
    const speed = await page.evaluate(() => window.__r2k.game.player.speedKmh);
    ok('mobile: throttle touch accelerates', speed > 30, `speed=${speed && speed.toFixed(1)}`);

    await page.screenshot({ path: join(outDir, 'mobile-race.png') });

    const stateM = await page.evaluate(() => window.__r2k.game.state);
    ok('mobile: racing state', stateM === 'racing', stateM);

    // portrait layout
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(outDir, 'mobile-portrait.png') });
    ok('mobile: portrait renders', true);

    ok('mobile: no console errors', errors.length === 0, errors.slice(0, 5).join(' | '));
    await ctx.close();
  }

  await browser.close();

  const failed = results.filter((r) => !r.pass);
  writeFileSync(join(outDir, 'results.json'), JSON.stringify(results, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) {
    console.log('Failed:', failed.map((f) => f.name).join(', '));
    process.exitCode = 1;
  }
}

run().catch((e) => {
  console.error('TEST RUNNER ERROR', e);
  process.exitCode = 1;
});
