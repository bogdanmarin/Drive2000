import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import { pathToFileURL } from 'url';
import path from 'path';
const browser = await chromium.launch({ executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errs = [];
page.on('pageerror', e => errs.push(e.message));
await page.goto(pathToFileURL(path.resolve('index.html')).href);
await page.waitForTimeout(1500);
// Expose a hook to step the simulation headlessly (test-only). Use requestAnimationFrame-independent stepping via the state object.
const out = await page.evaluate(() => {
  const H = window.__route2000;
  return { has: !!H, keys: Object.keys(H || {}) };
});
console.log(JSON.stringify(out));
console.log('errors', errs);
await browser.close();
