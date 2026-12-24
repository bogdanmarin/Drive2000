import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';

const url = 'file:///work/bench/runs/hy4-flash-free/index.html' + (process.argv[2] || '');
const mobile = process.argv.includes('--mobile');
const browser = await chromium.launch({
  executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const context = await browser.newContext({
  viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 },
  hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 1
});
const page = await context.newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(2500);
await page.screenshot({ path: mobile ? 'shot_menu_mobile.png' : 'shot_menu.png' });
console.log('MENU errors:', errors.length ? errors : 'none');
console.log('Menu visible:', await page.isVisible('#menu'), 'cards:', await page.locator('.card').count());
if (!mobile) {
  await page.click('#startBtn');
  await page.waitForTimeout(4500);
  await page.screenshot({ path: 'shot_race_start.png' });
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(3500);
  await page.screenshot({ path: 'shot_driving.png' });
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyD');
  await page.screenshot({ path: 'shot_turn.png' });
  console.log('HUD speed:', await page.textContent('#speedVal'), 'pos:', await page.textContent('#posNum'), 'section:', await page.textContent('#sectionName'));
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'shot_cam.png' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  console.log('Pause visible:', await page.isVisible('#pauseOverlay'));
  await page.click('#resumeBtn');
}
console.log('ALL errors:', errors.length ? errors : 'none');
await browser.close();
