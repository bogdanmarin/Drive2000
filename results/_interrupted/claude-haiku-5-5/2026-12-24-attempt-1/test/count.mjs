import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
import { pathToFileURL } from 'url';
import path from 'path';
const browser = await chromium.launch({ executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(pathToFileURL(path.resolve('index.html')).href);
await page.waitForTimeout(2000);
console.log(await page.evaluate(() => JSON.stringify(window.__route2000 ? {low: window.__route2000.lowFx} : {})));
await browser.close();
