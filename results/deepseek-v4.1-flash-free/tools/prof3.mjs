import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import path from 'node:path';
const url = 'file://' + path.resolve('index.html') + '?lowfx';
const browser = await chromium.launch({ executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(url);
await page.waitForFunction(() => window.__r2k && window.__r2k.state.mode === 'menu', null, { timeout: 90000 });
async function fps(label, ms=5000) {
  await page.evaluate(() => { window.__f=0; window.__t0=performance.now(); cancelAnimationFrame(window.__raf); const f=()=>{window.__f++; window.__raf=requestAnimationFrame(f);}; window.__raf=requestAnimationFrame(f); });
  await page.waitForTimeout(ms);
  const r = await page.evaluate(() => ({ f: window.__f, dt: (performance.now()-window.__t0)/1000 }));
  console.log(label, (r.f/r.dt).toFixed(1), 'fps');
}
await fps('baseline 1280x720');
await page.evaluate(() => { __r2k.renderer.setSize(320, 180); __r2k.renderer.setPixelRatio(1); });
await fps('canvas 320x180');
await page.evaluate(() => { document.getElementById('menu').style.display='none'; });
await fps('no menu overlay');
await page.evaluate(() => { __r2k.state.mode='x'; });
await browser.close();
