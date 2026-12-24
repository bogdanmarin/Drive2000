// Game: state machine (menu / countdown / race / finished), physics, AI, camera, HUD, input, audio.
'use strict';
const G = {};

G.DIFF = {
  rookie: { name: 'Rookie', aiSpeed: 0.78, aiRand: 0.04 },
  club:   { name: 'Club',   aiSpeed: 0.90, aiRand: 0.06 },
  pro:    { name: 'Pro',    aiSpeed: 1.00, aiRand: 0.08 },
};
G.AI_DEF = ['ducktail', 'supercar', 'widebody'];

// ---- Storage (guarded) ----
G.store = {
  get(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} },
};
G.loadPrefs = function () {
  let best = null, diff = 'club';
  try { best = parseFloat(G.store.get('route2000.best')) || null; } catch (e) {}
  try { diff = G.store.get('route2000.diff') || 'club'; } catch (e) {}
  return { best, diff: G.DIFF[diff] ? diff : 'club' };
};

// ---- Physics for one car ----
// car state: x,z,yaw,vx,vz (world), speed, steer angle, wheel spin, y (height), pitch/roll visuals
G.makeCar = function (def, x, z, yaw) {
  return {
    def, x, z, yaw, vx: 0, vz: 0, y: 0, wheelSpin: 0, steer: 0,
    s: 0, lap: 0, finished: false, finishT: 0, rpm: 0, gear: 1, speed: 0,
    onRoad: true, offRoadK: 0, inWater: false, pitch: 0, roll: 0, rollV: 0,
    yawRate: 0, hits: 0, lastHitT: 0, crash: 0, throttle: 0, brake: 0,
  };
};

// Derived car parameters from def stats
G.carParams = function (def) {
  const st = def.stats;
  return {
    maxSpeed: def.maxSpeed,      // m/s-ish units (display in km/h = v*3.6 ... we scale)
    accel: 9 * def.accelK * def.power,
    grip: 0.55 + 0.45 * st.grip,
    steerRate: 2.4 * def.steerK,
    brakeDecel: 28,
    drag: 0.07,
  };
};

// Step one car. inp: {throttle, brake, steer(-1..1), handbrake}. dt seconds.
G.stepCar = function (c, inp, dt, opts) {
  const p = c.params || (c.params = G.carParams(c.def));
  const fwdx = Math.sin(c.yaw), fwdz = Math.cos(c.yaw);
  // project velocity into forward / lateral
  let fv = c.vx*fwdx + c.vz*fwdz;      // forward speed
  let lv = c.vx*fwdz - c.vz*fwdx;      // lateral speed (right of car = (cos, -sin)? defined below)
  // Surface factors
  const surf = opts.surf; // {drag, grip, speedCap}
  const maxV = p.maxSpeed * surf.speedCap * (opts.aiMul || 1);
  // throttle & brakes
  let accel = 0;
  if (inp.throttle > 0) accel += p.accel * inp.throttle * Math.max(0.15, 1 - Math.abs(fv) / (maxV*1.05));
  if (inp.brake > 0) {
    if (fv > 0.5) accel -= p.brakeDecel * inp.brake;
    else accel -= p.accel * 0.6 * inp.brake; // reverse
  }
  fv += accel * dt;
  // rolling/air drag and surface drag
  fv -= fv * (0.03 + surf.drag) * dt;
  if (Math.abs(fv) < 0.05 && inp.throttle === 0 && inp.brake === 0) fv *= 0.9;
  fv = Math.max(-maxV*0.25, Math.min(maxV, fv));

  // steering: speed-sensitive
  const sp = Math.abs(fv);
  const steerMax = 0.62 * (1 / (1 + sp * 0.018));
  const steerTarget = inp.steer * steerMax;
  c.steer += (steerTarget - c.steer) * Math.min(1, 10 * dt);
  // yaw rate from steering, with direction sign flipped when reversing
  const rate = p.steerRate * (sp / (1 + sp*0.05)) * Math.sign(fv || 1) * (c.steer / (steerMax||1));
  c.yawRate += (rate - c.yawRate) * Math.min(1, 8 * dt);
  c.yaw += c.yawRate * dt * (0.6 + 0.4 * Math.min(1, sp / 6));

  // lateral grip (friction), handbrake reduces grip on rear
  const grip = p.grip * surf.grip * (inp.handbrake ? 0.25 : 1);
  lv *= Math.exp(-grip * 8 * dt);
  // handbrake induces yaw kick
  if (inp.handbrake && sp > 4) c.yawRate += (inp.steer * 0.8) * dt * 3;

  // recompose world velocity (forward dir fwd=(sin,cos), lateral dir = (cos, -sin))
  const nfwdx = Math.sin(c.yaw), nfwdz = Math.cos(c.yaw);
  const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
  c.vx = nfwdx*fv + rx*lv;
  c.vz = nfwdz*fv + rz*lv;
  c.speed = Math.hypot(c.vx, c.vz);
  c.fv = fv;
  c.lv = lv;
  c.x += c.vx * dt;
  c.z += c.vz * dt;
  c.wheelSpin += fv * dt / p.wheelR;
  return c;
};

// Engine RPM and gear approximations for display
G.rpmFromSpeed = function (speed) {
  const g = [0, 12, 22, 33, 46, 60, 75];
  let gear = 1;
  for (let i = 1; i < g.length; i++) if (speed >= g[i-1]) gear = i;
  const lo = g[gear-1] || 0, hi = g[gear] || 90;
  const rpm = 900 + 6000 * Math.min(1, Math.max(0, (speed - lo) / Math.max(1, hi - lo)));
  return { gear, rpm: Math.round(rpm) };
};

window.G = G;
