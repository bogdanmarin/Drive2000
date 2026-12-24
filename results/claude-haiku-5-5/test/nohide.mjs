import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import { pathToFileURL } from 'url';
import path from 'path';
const browser = await chromium.launch({ executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.goto(pathToFileURL(path.resolve('index.html')).href);
await page.waitForTimeout(2500);
const fps = () => page.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(); function f() { n++; if (performance.now() - t0 < 4000) requestAnimationFrame(f); else r(n / 4); } requestAnimationFrame(f); }));
console.log('fps full', await fps());
// Measure with an empty GL canvas clear only: time a raw clear loop
const clear = await page.evaluate(() => {
  const c = document.getElementById('c'); const gl = c.getContext('webgl2');
  const t0 = performance.now(); for (let i = 0; i < 60; i++) { gl.clearColor(0.1,0.2,0.3,1); gl.clear(gl.COLOR_BUFFER_BIT); gl.finish(); }
  return (performance.now() - t0) / 60;
});
console.log('ms per clear+finish', clear.toFixed(2));
await browser.close();
