// Headless smoke test: loads index.html from file://, collects console errors, screenshots menu and race.
import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import { pathToFileURL } from 'url';
import path from 'path';

const file = pathToFileURL(path.resolve('index.html')).href;
const out = process.env.OUT || 'shots';
const browser = await chromium.launch({
  executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errors = [];
async function run(name, viewport, actions) {
  const page = await browser.newPage({ viewport });
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${name}] ${m.type()}: ${m.text()}`); });
  page.on('pageerror', e => errors.push(`[${name}] pageerror: ${e.message}`));
  await page.goto(file, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${out}/${name}-menu.png` });
  if (actions) await actions(page, name);
  await page.close();
}
const { mkdirSync } = await import('fs');
mkdirSync(out, { recursive: true });
await run('desktop', { width: 1280, height: 720 }, async (page, name) => {
  await page.click('#btnStart');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${name}-countdown.png` });
  await page.keyboard.down('w');
  await page.waitForTimeout(6000);
  await page.keyboard.down('d');
  await page.waitForTimeout(1200);
  await page.keyboard.up('d');
  await page.screenshot({ path: `${out}/${name}-driving.png` });
  await page.keyboard.up('w');
  const hud = await page.evaluate(() => window.__route2000 && window.__route2000.state.player && ({ d: window.__route2000.state.player.d, speed: window.__route2000.state.player.speed, mode: window.__route2000.state.mode }));
  console.log('HUD state', JSON.stringify(hud));
});
await run('mobile', { width: 390, height: 844 }, null);
await browser.close();
console.log('errors:', errors.length);
for (const e of errors.slice(0, 30)) console.log(e);
