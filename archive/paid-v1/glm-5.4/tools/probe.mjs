import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import path from 'node:path';
const file = 'file://' + path.resolve(process.cwd(), 'index.html') + (process.argv[2] || '');
const browser = await chromium.launch({ headless: true, executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(file);
await page.waitForFunction(() => window.__r2000, null, { timeout: 90000 });
await page.waitForTimeout(800);
const info = await page.evaluate(() => {
  const out = [];
  window.__r2000.scene.traverse((o) => {
    if (o.isMesh) out.push([o.name, o.geometry.attributes.position ? o.geometry.attributes.position.count : 0, o.material.vertexColors, o.visible]);
  });
  const g = window.__r2000.game, c = g.player, near = window.__r2000.track;
  return { meshes: out.length, names: out.slice(0, 40), carY: c.y, groundAtCar: near.groundHeight(c.x, c.z), terrainAt: near.terrainAt(c.x, c.z), camPos: window.__r2000.cam.camera.position.toArray().map((v) => +v.toFixed(1)) };
});
console.log(JSON.stringify(info));
await page.evaluate(() => { window.__r2000.scene.getObjectByName('farTerrain').visible = false; window.__r2000.ui.showMenu(false); });
await page.waitForTimeout(500);
await page.screenshot({ path: 'shots/probe-nofar.png' });
await browser.close();
