import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import { pathToFileURL } from 'url';
import path from 'path';
const browser = await chromium.launch({ executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', e => errs.push(e.message));
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(pathToFileURL(path.resolve('index.html')).href);
await page.waitForTimeout(2000);
await page.click('#btnStart');
// Wait for race mode
await page.waitForFunction(() => window.__route2000.state.mode === 'race', null, { timeout: 60000 });
// Drive: throttle full, steer gently, and step frames until finished or budget reached
const res = await page.evaluate(async () => {
  const S = window.__route2000.state;
  const keys = { w: true };
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }));
  const t0 = performance.now();
  // Wait up to 100s of wall time for the race to finish
  return await new Promise(resolve => {
    const tick = () => {
      if (S.mode === 'finished' || S.mode === 'cinema' || S.mode === 'menu' || performance.now() - t0 > 100000 || S.player.finished) {
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w' }));
        resolve({ mode: S.mode, raceT: S.raceT, d: S.player.d, speed: S.player.speed, finished: S.player.finished, finishTime: S.player.finishTime, pos: S.player.finishPos });
      } else setTimeout(tick, 500);
    };
    tick();
  });
});
console.log(JSON.stringify(res));
console.log('errors', errs.length, errs.slice(0,5));
await browser.close();
