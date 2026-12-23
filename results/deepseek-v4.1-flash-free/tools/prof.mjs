import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import path from 'node:path';
const url = 'file://' + path.resolve('index.html') + '?lowfx';
const browser = await chromium.launch({ executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(url);
await page.waitForFunction(() => window.__r2k && window.__r2k.state.mode === 'menu', null, { timeout: 90000 });
const r = await page.evaluate(() => {
  const rows = [];
  __r2k.scene.traverse(o => {
    if (!o.isMesh && !o.isInstancedMesh) return;
    const g = o.geometry; const tri = (g.index ? g.index.count : g.attributes.position.count) / 3;
    const n = o.isInstancedMesh ? o.count : 1;
    rows.push({ name: o.name || (o.material && o.material.type) || o.type, inst: n, tri: Math.round(tri * n) });
  });
  rows.sort((a,b) => b.tri - a.tri);
  const sum = rows.reduce((a,b)=>a+b.tri,0);
  return { sum, rows: rows.slice(0, 20) };
});
console.log(JSON.stringify(r, null, 1));
await browser.close();
