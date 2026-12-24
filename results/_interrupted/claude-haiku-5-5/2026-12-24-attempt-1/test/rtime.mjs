import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import { pathToFileURL } from 'url';
import path from 'path';
const browser = await chromium.launch({ executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.goto(pathToFileURL(path.resolve('index.html')).href);
await page.waitForTimeout(2500);
const r = await page.evaluate(() => {
  const c = document.getElementById('c'); const gl = c.getContext('webgl2');
  // time raw drawElements of a trivial call count via readPixels sync
  const t0 = performance.now();
  for (let i = 0; i < 10; i++) { gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4)); }
  return (performance.now() - t0) / 10;
});
console.log('ms per sync readPixels', r.toFixed(2));
await browser.close();
