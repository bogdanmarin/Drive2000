import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import path from 'node:path';
const url = 'file://' + path.resolve('index.html') + '?lowfx';
const browser = await chromium.launch({ executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(url);
await page.waitForFunction(() => window.__r2k && window.__r2k.state.mode === 'menu', null, { timeout: 90000 });
const r = await page.evaluate(async () => {
  const R = __r2k.renderer, S = __r2k.scene, C = __r2k.camera;
  const t = [];
  for (let i = 0; i < 4; i++) { const a = performance.now(); R.render(S, C); R.getContext().finish(); t.push(Math.round(performance.now() - a)); }
  const gl = R.getContext();
  return { t, info: R.info.render, size: [R.domElement.width, R.domElement.height], gl: gl.getParameter(gl.RENDERER) };
});
console.log(r);
await browser.close();
