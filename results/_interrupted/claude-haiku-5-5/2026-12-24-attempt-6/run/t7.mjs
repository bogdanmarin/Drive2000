import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
const b = await chromium.launch({ executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = [];
p.on('pageerror', e => errs.push('PAGEERR: ' + e.message));
p.on('console', m => { if (m.type()==='error') errs.push('console: '+m.text()); });
await p.goto('file:///work/bench/runs/claude-haiku-5-5/index.html?lowfx');
await p.waitForTimeout(2500);
await p.click('#btn-start');
await p.waitForFunction(() => window.__r2k.state.mode === 'race', null, { timeout: 90000 });
await p.keyboard.down('KeyW');
// drive until finished or timeout
let done = false;
for (let k = 0; k < 120 && !done; k++) {
  await p.waitForTimeout(1500);
  done = await p.evaluate(() => window.__r2k.state.mode !== 'race');
}
await p.keyboard.up('KeyW');
const s = await p.evaluate(() => ({ mode: window.__r2k.state.mode, idx: window.__r2k.player.idx, t: window.__r2k.state.raceTime, best: window.__r2k.state.best }));
console.log(JSON.stringify(s));
await p.waitForTimeout(3000);
await p.screenshot({ path: '/tmp/finish.png' });
console.log(errs.slice(0,20).join('\n') || 'no errors');
await b.close();
