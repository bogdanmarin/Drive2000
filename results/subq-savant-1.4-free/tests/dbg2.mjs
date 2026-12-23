import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 200 } });
page.on('pageerror', e => console.log('ERR', String(e).slice(0,300)));
await page.goto('file:///work/bench/runs/subq-savant-1.4-free/index.html', { waitUntil: 'commit' });
await page.waitForTimeout(12000);
await page.click('#startBtn');
await page.waitForTimeout(7000);
console.log(JSON.stringify(await page.evaluate(() => {
  const d = window.__dbg; const p = d.player.group.position; const n = d.world.nearest(p.x, p.z);
  return { state: d.state, Ppos: d.P.pos.toArray(), car: p.toArray(), nearest: { lat: n.lat, i: n.i, sp: n.s.p.toArray(), dist: n.dist }, hAtCar: d.world.heightAt(p.x,p.z), hAtP: d.world.heightAt(d.P.pos.x,d.P.pos.z), cam: d.camera.position.toArray() };
}), null, 1));
await browser.close();
