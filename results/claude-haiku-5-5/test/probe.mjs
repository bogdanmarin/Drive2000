import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import { pathToFileURL } from 'url';
import path from 'path';
const browser = await chromium.launch({ executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', e => console.log('pageerror', e.message));
await page.goto(pathToFileURL(path.resolve('index.html')).href);
await page.waitForTimeout(2000);
const fps = await page.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(); function f() { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else r(n / 3); } requestAnimationFrame(f); }));
console.log('fps menu', fps);
await page.click('#btnStart');
for (let i = 0; i < 6; i++) { await page.waitForTimeout(1000); console.log(await page.evaluate(() => JSON.stringify({m: window.__route2000.state.mode, c: window.__route2000.state.countdown, raceT: window.__route2000.state.raceT}))); }
await browser.close();
