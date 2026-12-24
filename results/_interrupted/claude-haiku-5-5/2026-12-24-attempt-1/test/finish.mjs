import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import { pathToFileURL } from 'url';
import path from 'path';
const browser = await chromium.launch({ executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errs = [];
page.on('pageerror', e => errs.push(e.message));
await page.goto(pathToFileURL(path.resolve('index.html')).href);
await page.waitForTimeout(1500);
await page.click('#btnStart');
await page.waitForFunction(() => window.__route2000.state.mode === 'race', null, { timeout: 90000 });
// Hold throttle; poll state. Rendering is slow so we just observe progress over real time.
await page.keyboard.down('w');
for (let i = 0; i < 12; i++) {
  await page.waitForTimeout(5000);
  const s = await page.evaluate(() => { const S = window.__route2000.state; const p = S.player; return { mode: S.mode, raceT: +S.raceT.toFixed(1), d: +p.d.toFixed(0), speed: +p.speed.toFixed(1), off: +p.offRoad.toFixed(2), ai: S.cars.slice(1).map(c => +c.d.toFixed(0)) }; });
  console.log(JSON.stringify(s));
  if (s.mode !== 'race') break;
}
await page.keyboard.up('w');
console.log('errors', errs);
await browser.close();
