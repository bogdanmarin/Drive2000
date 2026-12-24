import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import { pathToFileURL } from 'url';
import path from 'path';
const browser = await chromium.launch({ executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.goto(pathToFileURL(path.resolve('index.html')).href);
await page.waitForTimeout(2500);
const r = await page.evaluate(() => {
  const c = document.getElementById('c'); const gl = c.getContext('webgl2');
  let tris = 0, n = 0; const d = gl.drawElements.bind(gl);
  gl.drawElements = (mode, count, ...a) => { n++; tris += count; return d(mode, count, ...a); };
  return new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => res({ draws: n, indices: tris }))));
});
console.log(JSON.stringify(r));
await browser.close();
