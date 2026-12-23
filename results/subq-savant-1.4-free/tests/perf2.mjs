import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
page.on('pageerror', e => console.log('ERR', String(e).slice(0,200)));
await page.goto('file:///work/bench/runs/subq-savant-1.4-free/index.html?pr=0.5', { waitUntil: 'commit' });
await page.waitForTimeout(20000);
console.log(await page.evaluate(() => window.__prof));
await browser.close();
