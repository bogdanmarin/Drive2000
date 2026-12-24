// Headless smoke test: load index.html from file://, collect console errors, screenshot, start race, drive.
const { chromium } = require('/opt/toolchains/browser/app/node_modules/playwright');
const path = require('path');
const url = 'file://' + path.resolve(__dirname, '..', 'index.html') + (process.argv[2] || '');
const out = process.argv[3] || '/work/bench/tmp/claude-haiku-5-5/';
(async () => {
  const browser = await chromium.launch({
    executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push('[' + m.type() + '] ' + m.text()); });
  page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: out + 'menu.png' });
  await page.click('#start');
  await page.waitForTimeout(4500);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(4000);
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(800);
  await page.keyboard.up('KeyA');
  await page.waitForTimeout(2000);
  await page.keyboard.up('KeyW');
  const st = await page.evaluate(() => { const s = window.__route2000 && window.__route2000.state; return s ? { mode: s.mode, t: s.t, s: s.player && s.player.s, speed: s.player && s.player.speed, x: s.player && s.player.x, z: s.player && s.player.z } : null; });
  console.log('state', JSON.stringify(st));
  await page.screenshot({ path: out + 'race.png' });
  console.log('errors:', errs.length ? errs.slice(0, 20).join('\n') : 'none');
  await browser.close();
})().catch((e) => { console.error('TEST FAIL', e); process.exit(1); });
