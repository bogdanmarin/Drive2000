import { chromium } from 'playwright';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const browser = await chromium.launch({
  executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
await page.goto('file://' + root + '/index.html');
await page.waitForTimeout(6000);
await page.screenshot({ path: root + '/tests/menu.png' });
console.log('menu shot', await page.evaluate(() => ({ cards: document.querySelectorAll('.car-card').length, webgl: !!document.querySelector('canvas').getContext('webgl2') })));
await page.click('#startBtn');
await page.waitForTimeout(5000);
await page.screenshot({ path: root + '/tests/countdown.png' });
await page.keyboard.down('KeyW');
await page.waitForTimeout(3500);
await page.keyboard.up('KeyW');
await page.screenshot({ path: root + '/tests/race.png' });
console.log('state', await page.evaluate(() => ({ speed: document.getElementById('speedVal').textContent, time: document.getElementById('hudTime').textContent, pos: document.getElementById('hudPos').textContent })));
await page.keyboard.press('Escape');
await page.waitForTimeout(500);
await page.screenshot({ path: root + '/tests/pause.png' });
console.log('ERRORS', JSON.stringify(errors, null, 1));
await browser.close();
