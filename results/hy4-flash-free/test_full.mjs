import { chromium } from '/opt/toolchains/browser/app/node_modules/playwright/index.mjs';
const base = 'file:///work/bench/runs/hy4-flash-free/index.html';
const browser = await chromium.launch({
  executablePath: '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push('PAGEERR ' + e.message));
await page.goto(base + '?lowfx');
await page.waitForTimeout(1200);
await page.click('#startBtn');
await page.waitForFunction(() => __R2.state.mode === 'race', { timeout: 25000 });
console.log('Race started. Countdown OK.');
const wheel0 = await page.evaluate(() => __R2.player.wheels[0].rotation.x);
await page.keyboard.down('KeyW');
await page.waitForTimeout(2200);
await page.keyboard.up('KeyW');
const drive = await page.evaluate(() => ({
  wheelDelta: __R2.player.wheels[0].rotation.x, speed: __R2.player.speed,
  gear: __R2.player.gear, rpm: __R2.player.rpm, s: __R2.player.s
}));
console.log('Drive:', { wheelDelta: (drive.wheelDelta - wheel0).toFixed(2), speed: drive.speed.toFixed(1), gear: drive.gear, s: drive.s.toFixed(1) });

// Region screenshots + scenery/collider checks
const regions = [['forest', 0.26], ['village', 0.55], ['gorge', 0.68], ['lake', 0.84], ['finish', 0.878]];
for (const [name, f] of regions) {
  await page.evaluate(frac => {
    const p = __R2.player;
    p.place(__R2.track.length * frac, 0);
    p.speed = 18; p.slide = 0; p.yawRate = 0;
    __R2.state.camInit = false;
    __R2.cars.slice(0, 4).forEach((c, i) => c.place(__R2.track.length * frac + 25 + i * 7, i % 2 ? 2.5 : -2.5));
  }, f);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `region_${name}.png` });
  console.log(name, await page.evaluate(() => ({ section: document.getElementById('sectionName').textContent, pos: document.getElementById('posNum').textContent })));
}

// Solid collision test
const collision = await page.evaluate(() => {
  const c = __R2.world.colliders.find(c => c.type === 'solid' && (c.kind === 'rock' || c.kind === 'tree' || c.kind === 'conifer' || c.kind === 'broad') && c.s !== undefined);
  const solid = __R2.world.colliders.find(c => c.type === 'solid' && Math.abs(c.x) < 600 && c.z < 0);
  if (!solid) return 'no solid';
  const p = __R2.player;
  p.place(__R2.track.nearest(solid.x, solid.z).s, 0);
  p.x = solid.x + solid.r + 1.3; p.z = solid.z; p.yaw = Math.atan2(1, 0) + Math.PI / 2;
  p.speed = 22; p.slide = 0; p.yawRate = 0; p.shake = 0;
  return { kind: solid.kind, distBefore: Math.hypot(p.x - solid.x, p.z - solid.z) };
});
await page.keyboard.down('KeyW');
await page.waitForTimeout(1200);
await page.keyboard.up('KeyW');
console.log('Collision test:', collision, await page.evaluate(() => ({ speed: __R2.player.speed.toFixed(1), shake: __R2.player.shake.toFixed(2) })));

// Breakable collision test
const brk = await page.evaluate(() => {
  const c = __R2.world.colliders.find(c => c.type === 'breakable' && c.alive);
  if (!c) return null;
  const p = __R2.player;
  p.x = c.x + c.r + 1.2; p.z = c.z; p.yaw = Math.PI / 2; p.speed = 15; p.slide = 0; p.shake = 0;
  return { kind: c.kind, x: c.x, z: c.z };
});
await page.keyboard.down('KeyW');
await page.waitForTimeout(900);
await page.keyboard.up('KeyW');
console.log('Breakable:', brk, 'broken:', await page.evaluate(() => __R2.world.breakables.length));

// Finish flow
await page.evaluate(() => {
  const p = __R2.player;
  p.place(__R2.track.finishS - 22, 0);
  p.speed = 26; p.slide = 0; p.yawRate = 0;
  __R2.state.camInit = false;
});
await page.keyboard.down('KeyW');
await page.waitForFunction(() => __R2.state.mode === 'finish', { timeout: 20000 });
await page.keyboard.up('KeyW');
await page.waitForTimeout(1400);
await page.screenshot({ path: 'finish.png' });
console.log('Finish:', await page.evaluate(() => ({
  pos: document.getElementById('finishPos').textContent,
  time: document.getElementById('finishTime').textContent,
  visible: !document.getElementById('finishPanel').classList.contains('hidden'),
  saved: localStorage.getItem('route2000_v1')
})));

// Reload persistence
await page.reload();
await page.waitForTimeout(1000);
console.log('After reload best:', await page.textContent('#menuBest'), 'diff:', await page.evaluate(() => document.querySelector('.pill.sel').dataset.diff));
console.log('ERRORS:', errors.length ? errors : 'none');
await browser.close();
