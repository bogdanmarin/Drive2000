// Car definitions and procedural car meshes. Car local frame: +Z forward, +X right, +Y up, origin at ground under centre.
'use strict';
const CARS = {};

// Shape helper: builds a body from a set of cross-sections (length-wise), giving a lofted body.
// sections: array of {z, w (half width), y0 (bottom), y1 (top), r (roundness 0..1)}
CARS.loft = function (m, sections, col, glassCol, opts) {
  opts = opts || {};
  const seg = 10;
  // Build rings of points for each section: superellipse-ish cross section
  const rings = sections.map((s) => {
    const ring = [];
    for (let j = 0; j <= seg; j++) {
      const a = Math.PI * 2 * j / seg;
      const cx = Math.cos(a), sy = Math.sin(a);
      const x = s.w * Math.sign(cx) * Math.pow(Math.abs(cx), 0.5 + s.r * 0.3);
      const yc = (s.y0 + s.y1) / 2, yh = (s.y1 - s.y0) / 2;
      const y = yc + yh * Math.sign(sy) * Math.pow(Math.abs(sy), 0.6 + s.r * 0.4);
      ring.push([x, y, s.z]);
    }
    return ring;
  });
  for (let i = 0; i < rings.length - 1; i++) {
    const A = rings[i], B = rings[i+1];
    for (let j = 0; j < seg; j++) {
      const a0 = A[j], a1 = A[j+1], b0 = B[j], b1 = B[j+1];
      // outward-facing winding handled by normal computed from geometry
      const cA = (i === 0 || i === rings.length-2) ? col : col;
      m.tri(a0, b0, b1, cA);
      m.tri(a0, b1, a1, cA);
    }
  }
  // Caps (nose and tail) - fill with a fan from centroid
  const cap = (ring, col2) => {
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < seg; j++) { cx += ring[j][0]; cy += ring[j][1]; cz += ring[j][2]; }
    cx /= seg; cy /= seg; cz /= seg;
    for (let j = 0; j < seg; j++) m.tri([cx,cy,cz], ring[j], ring[j+1], col2);
  };
  cap(rings[0], col);
  cap(rings[rings.length-1], col);
};

// Mirror-safe quad for wheel arches etc.
CARS.wheel = function (m, x, y, z, radius, width, tyre, rim, isFront) {
  // Tyre: cylinder along X axis (axle along X). Build a ring of quads: tread + side faces.
  const seg = 16;
  const pt = (a, r, xx) => [x + xx, y + Math.cos(a)*r, z + Math.sin(a)*r];
  for (let j = 0; j < seg; j++) {
    const a0 = 2*Math.PI*j/seg, a1 = 2*Math.PI*(j+1)/seg;
    // tread (outer)
    m.quad(pt(a0, radius, -width/2), pt(a0, radius, width/2), pt(a1, radius, width/2), pt(a1, radius, -width/2), tyre, 0);
    // sidewalls
    for (const sx of [-1, 1]) {
      const xx = sx*width/2;
      m.tri([x+xx, y, z], pt(a0, radius, xx), pt(a1, radius, xx), sx > 0 ? [0.08,0.08,0.09] : [0.08,0.08,0.09], 0);
    }
  }
  // Rim: disc on each side, with a hub
  for (const sx of [-1, 1]) {
    const xx = sx * (width/2 + 0.01);
    const rr = radius * 0.62;
    for (let j = 0; j < seg; j++) {
      const a0 = 2*Math.PI*j/seg, a1 = 2*Math.PI*(j+1)/seg;
      m.tri([x+xx, y, z], [x+xx, y+Math.cos(a0)*rr, z+Math.sin(a0)*rr], [x+xx, y+Math.cos(a1)*rr, z+Math.sin(a1)*rr], rim, 0);
    }
    // hub
    const hr = radius * 0.2;
    for (let j = 0; j < seg; j++) {
      const a0 = 2*Math.PI*j/seg, a1 = 2*Math.PI*(j+1)/seg;
      m.tri([x+xx*1.02, y, z], [x+xx*1.02, y+Math.cos(a0)*hr, z+Math.sin(a0)*hr], [x+xx*1.02, y+Math.cos(a1)*hr, z+Math.sin(a1)*hr], [0.7,0.7,0.72], 0);
    }
  }
};

// Build a full car mesh by style. Returns {mesh: {buf,count}, wheels: [..]} where wheels are separate meshes.
CARS.DEFS = [
  {
    id: 'vantage', name: 'Aster 58 Coupé', tag: 'Classic rounded coupé', color: [0.78, 0.12, 0.14], accent: [0.95, 0.9, 0.7],
    stats: { top: 0.72, accel: 0.6, grip: 0.7 }, desc: 'Lofted 1950s coupé. Smooth, forgiving and comfortable on fast sweepers.',
    style: 'coupe', wheelR: 0.34, wheelW: 0.26, track: 0.78, wb: 1.7, bodyLen: 4.3, power: 1.0, mass: 1.0, maxSpeed: 52, accelK: 0.42, gripK: 1.0, steerK: 0.85,
  },
  {
    id: 'roadster', name: 'Lumen Barchetta', tag: 'Open barchetta roadster', color: [0.12, 0.42, 0.72], accent: [0.95, 0.95, 0.95],
    stats: { top: 0.62, accel: 0.7, grip: 0.8 }, desc: 'Light open two-seater with a low windscreen. Playful, agile and direct.',
    style: 'roadster', wheelR: 0.32, wheelW: 0.24, track: 0.74, wb: 1.6, bodyLen: 3.9, power: 0.9, mass: 0.85, maxSpeed: 48, accelK: 0.5, gripK: 1.05, steerK: 1.1,
  },
  {
    id: 'rally', name: 'Scout Rally 4x4', tag: 'Rally special, high stance', color: [0.92, 0.55, 0.10], accent: [0.2, 0.2, 0.2],
    stats: { top: 0.55, accel: 0.75, grip: 0.95 }, desc: 'Tall-set rally car with big tyres and a roof-mounted light bar. Grips everywhere.',
    style: 'rally', wheelR: 0.42, wheelW: 0.34, track: 0.84, wb: 1.8, bodyLen: 4.0, power: 0.9, mass: 1.1, maxSpeed: 44, accelK: 0.55, gripK: 1.25, steerK: 0.95,
  },
  {
    id: 'ducktail', name: 'Ducktail GT Homologation', tag: 'Ducktail homologation special', color: [0.95, 0.85, 0.15], accent: [0.1, 0.1, 0.1],
    stats: { top: 0.8, accel: 0.8, grip: 0.6 }, desc: 'Lightweight race-bred coupé with a rear ducktail. Fast, but demands respect.',
    style: 'ducktail', wheelR: 0.33, wheelW: 0.28, track: 0.8, wb: 1.75, bodyLen: 4.2, power: 1.1, mass: 0.95, maxSpeed: 58, accelK: 0.55, gripK: 0.85, steerK: 0.9,
  },
  {
    id: 'widebody', name: 'Turbo Whale 930-T', tag: 'Whale-tail turbo widebody', color: [0.08, 0.08, 0.10], accent: [0.95, 0.3, 0.1],
    stats: { top: 0.9, accel: 0.9, grip: 0.7 }, desc: 'Widebody turbo with a whale-tail spoiler. Brutal acceleration, twitchy at the limit.',
    style: 'widebody', wheelR: 0.36, wheelW: 0.36, track: 0.95, wb: 1.9, bodyLen: 4.4, power: 1.3, mass: 1.15, maxSpeed: 66, accelK: 0.7, gripK: 0.85, steerK: 0.8,
  },
  {
    id: 'transaxle', name: 'Vitesse 944-S', tag: 'Front-engine transaxle coupé', color: [0.20, 0.55, 0.30], accent: [0.9, 0.9, 0.9],
    stats: { top: 0.7, accel: 0.65, grip: 0.85 }, desc: 'Balanced transaxle coupé with a long nose and a rear-mounted gearbox. Predictable and planted.',
    style: 'transaxle', wheelR: 0.33, wheelW: 0.27, track: 0.8, wb: 1.85, bodyLen: 4.4, power: 1.0, mass: 1.0, maxSpeed: 56, accelK: 0.5, gripK: 1.0, steerK: 0.95,
  },
  {
    id: 'supercar', name: 'Kestrel AWD Supercar', tag: 'AWD supercar', color: [0.92, 0.92, 0.94], accent: [0.85, 0.08, 0.1],
    stats: { top: 0.95, accel: 0.95, grip: 1.0 }, desc: 'All-wheel-drive mid-engined supercar. Fastest car in the garage, with huge grip.',
    style: 'supercar', wheelR: 0.36, wheelW: 0.34, track: 0.92, wb: 2.0, bodyLen: 4.3, power: 1.45, mass: 1.25, maxSpeed: 72, accelK: 0.85, gripK: 1.3, steerK: 0.9,
  },
  {
    id: 'modern', name: 'Corvane Classic 90s', tag: 'Modern classic', color: [0.55, 0.12, 0.45], accent: [0.9, 0.85, 0.2],
    stats: { top: 0.78, accel: 0.72, grip: 0.82 }, desc: 'Reimagined 90s grand tourer with a clean, sharp body. Well rounded all-rounder.',
    style: 'modern', wheelR: 0.34, wheelW: 0.28, track: 0.82, wb: 1.8, bodyLen: 4.3, power: 1.1, mass: 1.0, maxSpeed: 60, accelK: 0.6, gripK: 1.0, steerK: 0.95,
  },
];

// Build a car mesh. Returns { body: Mesh, wheels: [meshFL, meshFR, meshRL, meshRR] }
// Wheels are separate meshes built at origin (axle along X, rotation about X), positioned via matrix.
CARS.build = function (gl, def) {
  const m = new R.Mesh();
  const col = def.color, acc = def.accent;
  const glass = [0.10, 0.16, 0.22];
  const chrome = [0.82, 0.84, 0.88];
  const black = [0.05, 0.05, 0.06];
  const L = def.bodyLen, hw = def.track / 2 + 0.22; // body half width (incl. arches)
  const st = def.style;
  const H = 0.46 + (st === 'rally' ? 0.22 : 0);      // body bottom clearance
  const TOP = st === 'rally' ? 1.25 : (st === 'supercar' ? 0.92 : (st === 'roadster' ? 0.95 : 1.1));
  const hz = L / 2;

  // Main body - a lofted hull with nose and tail sections
  const sections = [
    { z: -hz,        w: hw*0.62, y0: H+0.10, y1: H+0.36, r: 0.8 },
    { z: -hz+0.35,   w: hw*0.86, y0: H+0.04, y1: H+0.5, r: 0.6 },
    { z: -hz+0.9,    w: hw*0.98, y0: H, y1: H+0.58, r: 0.5 },
    { z: -0.6,       w: hw,      y0: H, y1: TOP*0.74 + 0.1, r: 0.3 },
    { z: 0.6,        w: hw,      y0: H, y1: TOP*0.74 + 0.1, r: 0.3 },
    { z: hz-0.9,     w: hw*0.98, y0: H, y1: H+0.6, r: 0.5 },
    { z: hz-0.35,    w: hw*0.86, y0: H+0.06, y1: H+0.5, r: 0.6 },
    { z: hz,         w: hw*0.62, y0: H+0.12, y1: H+0.34, r: 0.8 },
  ];
  CARS.loft(m, sections, col);

  // Cabin/greenhouse (roof + glass). Closed cars have roof; roadster has a windscreen and seats instead.
  const cabZ0 = st === 'roadster' ? -0.2 : -0.5;
  const cabZ1 = st === 'roadster' ? 0.3 : 0.9;
  const cabH = st === 'roadster' ? TOP : TOP;
  const cabW = hw * 0.8;
  if (st === 'roadster') {
    // open cockpit: dark interior floor + seats + windscreen frame
    m.box([0, H+0.56, 0.1], [cabW*0.8, 0.06, 0.6], [0.14,0.12,0.1]);
    m.box([-0.45, H+0.75, 0.1], [0.3, 0.16, 0.3], [0.1,0.08,0.08]);
    m.box([0.45, H+0.75, 0.1], [0.3, 0.16, 0.3], [0.1,0.08,0.08]);
    // windscreen (sloped)
    const wz = -0.4, wy = H+0.62;
    m.quad([-cabW*0.8, wy, wz], [cabW*0.8, wy, wz], [cabW*0.8, wy+0.42, wz+0.22], [-cabW*0.8, wy+0.42, wz+0.22], glass, 0);
    // side hump/bulge behind seats
    m.ellipsoid([0, H+0.78, -0.2], [cabW*0.95, 0.25, 0.5], col, 10, 6);
  } else {
    // greenhouse: lofted roof with glass band
    const gSec = [
      { z: cabZ0,        w: cabW*0.55, y0: H+0.5, y1: H+0.55, r: 0.6 },
      { z: cabZ0+0.35,   w: cabW*0.85, y0: H+0.55, y1: cabH, r: 0.6 },
      { z: cabZ1-0.35,   w: cabW*0.9,  y0: H+0.55, y1: cabH, r: 0.6 },
      { z: cabZ1,        w: cabW*0.55, y0: H+0.5, y1: H+0.55, r: 0.6 },
    ];
    // roof shell (paint colour)
    CARS.loft(m, gSec, col);
    // glass wraps on sides/windscreen: thin glass boxes
    const wsZ = cabZ0 + 0.1;
    m.quad([-cabW*0.82, H+0.56, wsZ], [cabW*0.82, H+0.56, wsZ], [cabW*0.9, cabH-0.05, cabZ0+0.38], [-cabW*0.9, cabH-0.05, cabZ0+0.38], glass, 0);
    // rear window
    m.quad([-cabW*0.88, H+0.56, cabZ1-0.1], [cabW*0.88, H+0.56, cabZ1-0.1], [cabW*0.9, cabH-0.05, cabZ1-0.4], [-cabW*0.9, cabH-0.05, cabZ1-0.4], glass, 0);
    // side windows
    for (const sx of [-1, 1]) {
      const x = sx * (cabW*0.92);
      m.quad([x, H+0.56, cabZ0+0.3], [x, H+0.56, cabZ1-0.3], [x, cabH-0.08, cabZ1-0.4], [x, cabH-0.08, cabZ0+0.4], glass, 0);
    }
    // roof trim line
    m.box([0, cabH-0.02, (cabZ0+cabZ1)/2], [cabW*0.9, 0.02, 0.1], black);
  }

  // Front fascia: grille, headlights, bumper
  const nz = hz - 0.08;
  m.box([0, H+0.18, nz], [hw*0.6, 0.12, 0.1], black);
  m.box([0, H+0.22, nz+0.06], [hw*0.5, 0.06, 0.05], chrome); // grille bar
  for (const sx of [-1, 1]) {
    m.ellipsoid([sx*hw*0.62, H+0.36, hz-0.5], [0.16, 0.12, 0.1], [0.95,0.95,0.8], 6, 4);
    m.box([sx*hw*0.55, H+0.2, hz+0.02], [0.16, 0.06, 0.06], black);
    // tail light
    m.box([sx*hw*0.7, H+0.4, -hz-0.02], [0.18, 0.08, 0.05], [0.8,0.05,0.05]);
  }
  // bumpers
  m.box([0, H+0.1, hz+0.05], [hw*0.95, 0.06, 0.1], black);
  m.box([0, H+0.1, -hz-0.05], [hw*0.95, 0.06, 0.1], black);

  // Mirrors
  for (const sx of [-1, 1]) m.box([sx*(cabW+0.12), H+0.6, cabZ0+0.9], [0.05, 0.08, 0.1], black);

  // Door trim lines and handles
  for (const sx of [-1, 1]) {
    m.box([sx*hw*0.98, H+0.32, 0.1], [0.02, 0.02, 1.2], black);
  }

  // Exhaust pipes
  for (const sx of [-0.25, 0.25]) m.cylinder([sx*hw*0.4, H+0.08, -hz-0.02], 0.05, 0.04, chrome, 6);

  // Racing roundel / badge
  m.cylinder([0, H+0.5, hz-0.2], 0.12, 0.02, acc, 8);

  // Style-specific: spoilers, ducktail, whale-tail, rally light bar, supercar intake
  if (st === 'ducktail') {
    m.box([0, H+0.7, -hz+0.2], [hw*0.85, 0.05, 0.25], black);
    m.box([0, H+0.6, -hz+0.5], [hw*0.9, 0.05, 0.3], col);
    for (const sx of [-1,1]) m.box([sx*hw*0.6, H+0.52, -hz+0.3], [0.04, 0.12, 0.04], black);
  }
  if (st === 'widebody') {
    // whale tail spoiler
    m.box([0, H+0.78, -hz+0.25], [hw*0.92, 0.06, 0.18], black);
    m.box([0, H+0.95, -hz+0.1], [hw*0.7, 0.1, 0.06], col);
    // front splitter
    m.box([0, H-0.02, hz+0.1], [hw*1.0, 0.03, 0.18], black);
    // widebody flares: wide dark wheel arch sides
    for (const sx of [-1,1]) m.box([sx*hw*1.02, H+0.18, 0], [0.06, 0.18, L*0.36], black);
    // turbo intake on hood
    m.box([0, H+0.6, hz-1.2], [0.25, 0.04, 0.4], black);
  }
  if (st === 'rally') {
    // light bar on roof
    m.box([0, TOP+0.1, 0.1], [0.7, 0.05, 0.06], black);
    for (const sx of [-0.5,-0.2,0.2,0.5]) m.ellipsoid([sx, TOP+0.12, 0.4], [0.06,0.06,0.06], [1,1,0.8], 4, 3);
    // roof rack
    m.box([0, TOP+0.05, 0], [0.9, 0.04, 0.02], black);
    // snorkel
    m.cylinder([-hw*0.7, H+0.9, -0.6], 0.06, 0.4, black, 6);
  }
  if (st === 'supercar') {
    // mid-engine intake behind cabin
    m.box([0, H+0.9, -0.3], [hw*0.5, 0.05, 0.6], black);
    // large rear wing
    m.box([0, H+0.92, -hz+0.1], [hw*0.9, 0.04, 0.2], acc);
    for (const sx of [-1,1]) m.box([sx*hw*0.6, H+0.7, -hz+0.1], [0.04, 0.2, 0.06], black);
    // front splitter
    m.box([0, H-0.02, hz+0.1], [hw*0.95, 0.03, 0.2], black);
    // side scoops
    for (const sx of [-1,1]) m.box([sx*hw*1.0, H+0.25, -0.5], [0.05, 0.1, 0.5], black);
  }
  if (st === 'transaxle') {
    // long nose bulge
    m.box([0, H+0.3, hz-0.1], [hw*0.7, 0.12, 0.4], col);
    // rear spoiler (small lip)
    m.box([0, H+0.75, -hz+0.45], [hw*0.7, 0.04, 0.15], black);
  }
  if (st === 'modern') {
    // rear lip spoiler
    m.box([0, H+0.7, -hz+0.25], [hw*0.8, 0.04, 0.2], black);
  }
  if (st === 'coupe') {
    // wing mirrors chrome, small rear spoiler line
    m.box([0, H+0.62, -hz+0.3], [hw*0.9, 0.03, 0.12], black);
  }

  const body = m.build(gl);

  // wheels: 4 separate meshes built at origin, plus positions
  const wheels = [];
  const wr = def.wheelR, ww = def.wheelW;
  const wm = new R.Mesh();
  CARS.wheel(wm, 0, 0, 0, wr, ww, [0.09, 0.09, 0.10], [0.78,0.78,0.8], false);
  const wheelMesh = wm.build(gl);
  const wx = def.track / 2, wz = def.wb / 2;
  // positions: FL, FR, RL, RR. y = wheel centre height
  wheels.push({ mesh: wheelMesh, x: -wx, y: wr, z: wz, front: true });
  wheels.push({ mesh: wheelMesh, x: wx, y: wr, z: wz, front: true });
  wheels.push({ mesh: wheelMesh, x: -wx, y: wr, z: -wz, front: false });
  wheels.push({ mesh: wheelMesh, x: wx, y: wr, z: -wz, front: false });
  return { body, wheels, def };
};

// Garage build: each car body from its own def. Simple helper for the cache.
CARS.cache = {};
CARS.get = function (gl, id) {
  if (!CARS.cache[id]) {
    const def = CARS.DEFS.find(d => d.id === id);
    CARS.cache[id] = CARS.build(gl, def);
  }
  return CARS.cache[id];
};
