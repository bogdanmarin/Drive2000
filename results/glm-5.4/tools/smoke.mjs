// Headless smoke test: loads index.html from disk, reports console errors, drives a bit, screenshots.
import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import path from 'node:path';
const __dirname = path.dirname(new URL(import.meta.url).pathname);
const file = 'file://' + path.resolve(__dirname, '../index.html');
const query = process.argv[2] || '';
const mobile = process.argv.includes('--mobile');
const browser = await chromium.launch({
  executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const ctx = await browser.newContext(mobile ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message + '\n' + (e.stack || '')));
const t0 = Date.now();
await page.goto(file + query, { waitUntil: 'load' });
try { await page.waitForFunction(() => window.__r2000 && window.__r2000.game, null, { timeout: 90000 }); }
catch (e) { console.log('BOOT FAILED. console:', errors); await page.screenshot({ path: 'shots/fail.png' }); await browser.close(); process.exit(1); }
console.log('boot ms', Date.now() - t0, 'quality', JSON.stringify(await page.evaluate(() => ({ ...window.__r2000.quality, renderer: undefined }))));
await page.waitForTimeout(1500);
await page.screenshot({ path: `shots/${mobile ? 'mobile' : 'desktop'}-menu.png` });
console.log('errors after menu:', errors.length ? errors : 'none');
await browser.close();
