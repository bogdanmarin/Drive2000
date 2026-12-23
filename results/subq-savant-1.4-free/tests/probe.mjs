import { chromium } from 'playwright';
console.log('launching');
const browser = await chromium.launch({
  executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
console.log('launched');
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('console', m => console.log('CONSOLE', m.type(), m.text().slice(0,200)));
page.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0,300)));
console.log('goto');
try {
  await page.goto('file:///work/bench/runs/subq-savant-1.4-free/index.html', { waitUntil: 'commit', timeout: 20000 });
  console.log('loaded dom');
} catch (e) { console.log('GOTO FAIL', String(e).slice(0,200)); }
await page.waitForTimeout(30000);
console.log('title', await page.title());
await browser.close();
