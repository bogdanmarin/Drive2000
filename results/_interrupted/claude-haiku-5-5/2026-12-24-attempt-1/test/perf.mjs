import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import { pathToFileURL } from 'url';
import path from 'path';
const browser = await chromium.launch({ executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.goto(pathToFileURL(path.resolve('index.html')).href);
await page.waitForTimeout(2500);
const r = await page.evaluate(() => {
  const c = document.getElementById('c');
  const gl = c.getContext('webgl2') || c.getContext('webgl');
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return { renderer: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'n/a', w: c.width, h: c.height, dpr: devicePixelRatio };
});
console.log(JSON.stringify(r));
await browser.close();
