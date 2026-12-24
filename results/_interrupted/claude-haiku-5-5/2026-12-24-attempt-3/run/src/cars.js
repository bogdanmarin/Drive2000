// Garage: six original cars built from lathe/extruded profiles so bodies are
// smooth and closed. Each car is built in a local frame: +Z forward, origin on
// ground under the centre of the car, wheel hubs at x=±track/2.
import * as THREE from 'three';

export const CAR_DEFS = [
  {
    id: 'aurelia', name: 'Aurelia 250 GT', tag: 'Classic rounded coupe', era: '1958',
    color: 0x9b1c2c, accent: 0xf2f2f2, desc: 'Rounded coupe with a wide grille and a sweet, lazy chassis.',
    stats: { top: 0.72, accel: 0.6, grip: 0.7 }, body: 'coupe', wheelR: 0.34, track: 1.36, wb: 2.4, len: 4.4, wid: 1.66
  },
  {
    id: 'barchetta', name: 'Barchetta Spider', tag: 'Open roadster', era: '1955',
    color: 0x1f6f8b, accent: 0xe9dcb8, desc: 'Open two-seater, light and sharp, but tricky with its tail.',
    stats: { top: 0.66, accel: 0.74, grip: 0.62 }, body: 'roadster', wheelR: 0.33, track: 1.3, wb: 2.2, len: 3.9, wid: 1.6
  },
  {
    id: 'scrambler', name: 'Scrambler 4WD', tag: 'Rally special', era: '1984',
    color: 0xd9822b, accent: 0x222222, desc: 'High-riding all-wheel rally car. Grips everywhere, slower in a straight line.',
    stats: { top: 0.6, accel: 0.78, grip: 0.9 }, body: 'rally', wheelR: 0.4, track: 1.44, wb: 2.4, len: 4.1, wid: 1.7
  },
  {
    id: 'ducat', name: 'Ducat Homologation', tag: 'Ducktail special', era: '1972',
    color: 0x2a9d4b, accent: 0xf7e26b, desc: 'Lightweight ducktail coupe, razor-sharp handling with modest top speed.',
    stats: { top: 0.68, accel: 0.7, grip: 0.78 }, body: 'ducktail', wheelR: 0.34, track: 1.4, wb: 2.3, len: 4.2, wid: 1.7
  },
  {
    id: 'tempesta', name: 'Tempesta Turbo', tag: 'Whale-tail widebody', era: '1988',
    color: 0x2b2f3a, accent: 0xff7a1a, desc: 'Turbocharged widebody with a whale-tail. Brutal torque, nervous on throttle.',
    stats: { top: 0.86, accel: 0.9, grip: 0.58 }, body: 'widebody', wheelR: 0.36, track: 1.58, wb: 2.4, len: 4.5, wid: 1.9
  },
  {
    id: 'vento', name: 'Vento GT', tag: 'Modern classic', era: '1996',
    color: 0xd7d1c4, accent: 0x1c3f7a, desc: 'Front-engine transaxle coupe. Balanced, forgiving and fast enough to win.',
    stats: { top: 0.8, accel: 0.8, grip: 0.82 }, body: 'coupe', wheelR: 0.35, track: 1.44, wb: 2.5, len: 4.4, wid: 1.8
  }
];

// ---- Shared materials -----------------------------------------------------
const MAT = {
  glass: new THREE.MeshStandardMaterial({ color: 0x18222d, roughness: 0.08, metalness: 0.4 }),
  tyre: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xc9ced6, roughness: 0.3, metalness: 0.8 }),
  rimDark: new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.4, metalness: 0.6 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xe6e9ee, roughness: 0.15, metalness: 1 }),
  black: new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.7 }),
  light: new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0x665522, roughness: 0.3 }),
  tail: new THREE.MeshStandardMaterial({ color: 0xc81d1d, emissive: 0x330000, roughness: 0.3 }),
  interior: new THREE.MeshStandardMaterial({ color: 0x3c2a22, roughness: 0.9 }),
  exhaust: new THREE.MeshStandardMaterial({ color: 0x555b62, roughness: 0.4, metalness: 0.8 })
};
const paintCache = new Map();
function paint(color) {
  if (!paintCache.has(color)) paintCache.set(color, new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.1 }));
  return paintCache.get(color);
}

// ---- Body profile -----------------------------------------------------------
// Builds a closed body from a cross-section sweep: each station has a width,
// bottom y, top y, and a z centre. Gives smooth lofted bodywork.
function bodyFromStations(stations, color) {
  // stations: [{z, w, y0, y1, hw?}] ordered front->back (z increasing forward).
  // We loft an ellipse-ish cross section between stations.
  const SEG = 14;
  const pos = [], idx = [];
  const ringsPer = SEG + 1;
  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    const cy = (s.y0 + s.y1) / 2, ry = (s.y1 - s.y0) / 2;
    for (let k = 0; k <= SEG; k++) {
      const a = (k / SEG) * Math.PI * 2;
      // superellipse-ish profile: flatter bottom
      const cx = Math.cos(a);
      const sy = Math.sin(a);
      const x = cx * s.w;
      const y = cy + sy * ry * (sy > 0 ? 1 : 0.55);
      pos.push(x, y, s.z);
    }
  }
  for (let i = 0; i < stations.length - 1; i++) {
    for (let k = 0; k < SEG; k++) {
      const a = i * ringsPer + k, b = a + 1, c = a + ringsPer, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  // end caps
  const capIdx = (ring, flip) => {
    const center = pos.length / 3;
    let cx = 0, cy = 0; const s = stations[ring];
    cy = (s.y0 + s.y1) / 2;
    pos.push(0, cy, s.z);
    for (let k = 0; k < SEG; k++) {
      const a = ring * ringsPer + k, b = a + 1;
      if (flip) idx.push(center, b, a); else idx.push(center, a, b);
    }
  };
  capIdx(0, false);
  capIdx(stations.length - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, paint(color));
}

// Greenhouse: cabin shape as a smaller lofted body placed on top.
function cabin(stations, color) {
  return bodyFromStations(stations, color);
}

function wheel(r, track, z, ground = 0, steerable = false) {
  const g = new THREE.Group();
  // tyre: torus-like via cylinder + rounded ring (use TorusGeometry for tread)
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.28, 24), MAT.tyre);
  tyre.rotation.z = Math.PI / 2;
  g.add(tyre);
  const sidewall = new THREE.Mesh(new THREE.TorusGeometry(r * 0.86, r * 0.14, 8, 24), MAT.tyre);
  sidewall.rotation.y = Math.PI / 2;
  g.add(sidewall);
  const rimOuter = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.3, 20), MAT.rim);
  rimOuter.rotation.z = Math.PI / 2;
  g.add(rimOuter);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.22, r * 0.22, 0.34, 12), MAT.rimDark);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  for (let k = 0; k < 5; k++) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.06, r * 0.9, 0.06), MAT.rimDark);
    sp.rotation.x = (k / 5) * Math.PI * 2;
    sp.position.x = 0.0;
    g.add(sp);
  }
  return g;
}

// Wheel group: rotates around its own axle (local X). The steering pivot sits
// above it, so the wheel rotates with spin inside a steer group.
function wheelAssembly(r, x, z, steer) {
  const pivot = new THREE.Group();
  pivot.position.set(x, r, z);
  const spin = new THREE.Group();
  spin.add(wheel(r, 0, 0));
  pivot.add(spin);
  return { pivot, spin, steer };
}

// ---- Car builders ------------------------------------------------------------
// Coupe: lofted body + glasshouse + four wheels.
function buildCoupe(def) {
  const g = new THREE.Group();
  const L = def.len, W = def.wid;
  const body = bodyFromStations([
    { z: -L / 2 + 0.2, w: W * 0.28, y0: 0.45, y1: 0.85 },
    { z: -L / 2 + 0.8, w: W * 0.45, y0: 0.42, y1: 1.0 },
    { z: -L / 2 + 1.4, w: W * 0.5, y0: 0.42, y1: 1.05 },
    { z: -0.3, w: W * 0.5, y0: 0.42, y1: 1.1 },
    { z: 0.3, w: W * 0.5, y0: 0.42, y1: 1.12 },
    { z: L * 0.22, w: W * 0.5, y0: 0.42, y1: 1.06 },
    { z: L * 0.38, w: W * 0.48, y0: 0.42, y1: 0.98 },
    { z: L / 2 - 0.2, w: W * 0.4, y0: 0.42, y1: 0.8 }
  ], def.color);
  g.add(body);
  // Greenhouse (closed roof)
  const roof = cabin([
    { z: -0.3, w: W * 0.36, y0: 1.08, y1: 1.12 },
    { z: 0.2, w: W * 0.4, y0: 1.1, y1: 1.5 },
    { z: 0.8, w: W * 0.4, y0: 1.12, y1: 1.62 },
    { z: 1.3, w: W * 0.4, y0: 1.1, y1: 1.5 },
    { z: 1.8, w: W * 0.38, y0: 1.08, y1: 1.12 }
  ], def.accent === 0xf2f2f2 ? 0x1f2326 : def.accent);
  g.add(roof);
  // Glass band (windscreen + rear glass, side windows)
  const glassSide = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.36, 1.9), MAT.glass);
  glassSide.position.set(W * 0.38, 1.3, 0.5); g.add(glassSide);
  const glassSideL = glassSide.clone(); glassSideL.position.x = -W * 0.38; g.add(glassSideL);
  return { group: g, wheelsAt: [[-def.track / 2, L * 0.31], [def.track / 2, L * 0.31], [-def.track / 2, -L * 0.3], [def.track / 2, -L * 0.3]], lights: L / 2 };
}

function buildRoadster(def) {
  const g = new THREE.Group();
  const L = def.len, W = def.wid;
  g.add(bodyFromStations([
    { z: -L / 2 + 0.2, w: W * 0.3, y0: 0.45, y1: 0.85 },
    { z: -L / 2 + 0.9, w: W * 0.46, y0: 0.4, y1: 0.95 },
    { z: -0.5, w: W * 0.5, y0: 0.4, y1: 1.02 },
    { z: 0.6, w: W * 0.5, y0: 0.4, y1: 1.1 },
    { z: L * 0.3, w: W * 0.5, y0: 0.4, y1: 1.0 },
    { z: L / 2 - 0.2, w: W * 0.4, y0: 0.4, y1: 0.8 }
  ], def.color));
  // Cockpit: interior tub, seats, and a windscreen
  g.add(bodyFromStations([
    { z: -0.2, w: W * 0.42, y0: 0.95, y1: 1.12 },
    { z: 0.3, w: W * 0.46, y0: 0.98, y1: 1.12 },
    { z: 0.8, w: W * 0.42, y0: 0.95, y1: 1.12 }
  ], 0x3c2a22));
  const seatA = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.42, 0.6), MAT.interior); seatA.position.set(0.42, 1.0, 0.2); g.add(seatA);
  const seatB = seatA.clone(); seatB.position.x = -0.42; g.add(seatB);
  const ws = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 0.5, 0.05), MAT.glass);
  ws.position.set(0, 1.25, -0.4); ws.rotation.x = -0.25; g.add(ws);
  // Fairing headrest
  const hump = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.28, 0.6), paint(def.accent)); hump.position.set(0, 1.12, 0.9); g.add(hump);
  return { group: g, wheelsAt: [[-def.track / 2, L * 0.31], [def.track / 2, L * 0.31], [-def.track / 2, -L * 0.3], [def.track / 2, -L * 0.3]], lights: L / 2 };
}

function buildRally(def) {
  const g = new THREE.Group();
  const L = def.len, W = def.wid;
  g.add(bodyFromStations([
    { z: -L / 2 + 0.2, w: W * 0.36, y0: 0.7, y1: 1.0 },
    { z: -L / 2 + 0.9, w: W * 0.5, y0: 0.62, y1: 1.12 },
    { z: -0.2, w: W * 0.52, y0: 0.6, y1: 1.2 },
    { z: 0.8, w: W * 0.52, y0: 0.6, y1: 1.2 },
    { z: L * 0.3, w: W * 0.5, y0: 0.6, y1: 1.14 },
    { z: L / 2 - 0.2, w: W * 0.42, y0: 0.6, y1: 0.95 }
  ], def.color));
  // high cabin with roof
  g.add(bodyFromStations([
    { z: -0.6, w: W * 0.4, y0: 1.2, y1: 1.3 },
    { z: 0.2, w: W * 0.44, y0: 1.2, y1: 1.85 },
    { z: 0.9, w: W * 0.44, y0: 1.2, y1: 1.9 },
    { z: 1.4, w: W * 0.4, y0: 1.2, y1: 1.3 }
  ], def.color));
  const gl = new THREE.Mesh(new THREE.BoxGeometry(W * 0.84, 0.46, 0.04), MAT.glass); gl.position.set(0, 1.6, 0.16); g.add(gl);
  // roof rally lights
  for (let i = -1; i <= 1; i += 2) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.18, 10), MAT.light); l.rotation.x = Math.PI / 2; l.position.set(i * 0.5, 2.0, -0.3); g.add(l);
  }
  // roof rack
  const rack = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.06, 1.4), MAT.black); rack.position.set(0, 2.0, 0.2); g.add(rack);
  // big front bumper guard
  g.add(new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.3, 0.18), MAT.black).translateZ(L / 2 - 0.02).translateY(0.42));
  return { group: g, wheelsAt: [[-def.track / 2, L * 0.31], [def.track / 2, L * 0.31], [-def.track / 2, -L * 0.3], [def.track / 2, -L * 0.3]], lights: L / 2 };
}

function buildDucktail(def) {
  const g = new THREE.Group();
  const L = def.len, W = def.wid;
  g.add(bodyFromStations([
    { z: -L / 2 + 0.2, w: W * 0.3, y0: 0.45, y1: 0.85 },
    { z: -L / 2 + 0.8, w: W * 0.45, y0: 0.42, y1: 0.98 },
    { z: -0.4, w: W * 0.5, y0: 0.42, y1: 1.02 },
    { z: 0.6, w: W * 0.5, y0: 0.42, y1: 1.06 },
    { z: L * 0.3, w: W * 0.5, y0: 0.42, y1: 1.02 },
    { z: L / 2 - 0.4, w: W * 0.42, y0: 0.42, y1: 0.9 }
  ], def.color));
  g.add(bodyFromStations([
    { z: -0.4, w: W * 0.36, y0: 1.04, y1: 1.08 },
    { z: 0.2, w: W * 0.4, y0: 1.06, y1: 1.45 },
    { z: 0.9, w: W * 0.38, y0: 1.06, y1: 1.5 },
    { z: 1.3, w: W * 0.36, y0: 1.04, y1: 1.12 }
  ], 0x1e2226));
  // ducktail spoiler: a narrow wedge at the tail
  const duck = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.12, 0.6), paint(def.accent));
  duck.position.set(0, 1.18, L / 2 - 0.35); duck.rotation.x = -0.25; g.add(duck);
  const duckL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, 0.6), paint(def.accent)); duckL.position.set(W * 0.42, 1.12, L / 2 - 0.45); g.add(duckL);
  const duckR = duckL.clone(); duckR.position.x = -W * 0.42; g.add(duckR);
  // Mirror-like side glass
  const gs = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.32, 1.6), MAT.glass); gs.position.set(W * 0.4, 1.25, 0.6); g.add(gs);
  const gsL = gs.clone(); gsL.position.x = -W * 0.4; g.add(gsL);
  return { group: g, wheelsAt: [[-def.track / 2, L * 0.31], [def.track / 2, L * 0.31], [-def.track / 2, -L * 0.3], [def.track / 2, -L * 0.3]], lights: L / 2 };
}

function buildWidebody(def) {
  const g = new THREE.Group();
  const L = def.len, W = def.wid;
  g.add(bodyFromStations([
    { z: -L / 2 + 0.2, w: W * 0.36, y0: 0.45, y1: 0.8 },
    { z: -L / 2 + 0.9, w: W * 0.5, y0: 0.42, y1: 0.98 },
    { z: -0.2, w: W * 0.54, y0: 0.42, y1: 1.08 },
    { z: 0.8, w: W * 0.54, y0: 0.42, y1: 1.1 },
    { z: L * 0.3, w: W * 0.52, y0: 0.42, y1: 1.04 },
    { z: L / 2 - 0.2, w: W * 0.44, y0: 0.42, y1: 0.86 }
  ], def.color));
  g.add(bodyFromStations([
    { z: -0.4, w: W * 0.38, y0: 1.05, y1: 1.1 },
    { z: 0.2, w: W * 0.42, y0: 1.08, y1: 1.5 },
    { z: 0.9, w: W * 0.4, y0: 1.08, y1: 1.55 },
    { z: 1.4, w: W * 0.36, y0: 1.05, y1: 1.12 }
  ], 0x1b1e24));
  // Widebody fender flares: boxes at each wheel arch (reads as flare)
  for (const sx of [-1, 1]) {
    for (const zz of [L * 0.31, -L * 0.3]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 1.2), paint(def.color));
      f.position.set(sx * (W * 0.52), 0.8, zz); g.add(f);
    }
  }
  // whale-tail spoiler
  const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 0.1, 0.5), paint(def.accent));
  wing.position.set(0, 1.4, L / 2 - 0.25); wing.rotation.x = -0.15; g.add(wing);
  const sup = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.4, 0.14), paint(def.accent));
  sup.position.set(W * 0.3, 1.2, L / 2 - 0.25); g.add(sup);
  const sup2 = sup.clone(); sup2.position.x = -W * 0.3; g.add(sup2);
  // Side intake and tail glass
  const gs = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.32, 1.6), MAT.glass); gs.position.set(W * 0.44, 1.26, 0.6); g.add(gs);
  const gsL = gs.clone(); gsL.position.x = -W * 0.44; g.add(gsL);
  return { group: g, wheelsAt: [[-def.track / 2, L * 0.31], [def.track / 2, L * 0.31], [-def.track / 2, -L * 0.3], [def.track / 2, -L * 0.3]], lights: L / 2 };
}

function buildVento(def) {
  const g = new THREE.Group();
  const L = def.len, W = def.wid;
  g.add(bodyFromStations([
    { z: -L / 2 + 0.2, w: W * 0.32, y0: 0.45, y1: 0.85 },
    { z: -L / 2 + 0.9, w: W * 0.48, y0: 0.42, y1: 0.96 },
    { z: -0.3, w: W * 0.52, y0: 0.42, y1: 1.04 },
    { z: 0.4, w: W * 0.52, y0: 0.42, y1: 1.08 },
    { z: L * 0.3, w: W * 0.5, y0: 0.42, y1: 1.04 },
    { z: L / 2 - 0.2, w: W * 0.4, y0: 0.42, y1: 0.84 }
  ], def.color));
  g.add(bodyFromStations([
    { z: -0.3, w: W * 0.38, y0: 1.06, y1: 1.1 },
    { z: 0.2, w: W * 0.42, y0: 1.08, y1: 1.44 },
    { z: 0.9, w: W * 0.42, y0: 1.08, y1: 1.46 },
    { z: 1.5, w: W * 0.38, y0: 1.06, y1: 1.1 }
  ], 0x1e262f));
  const gs = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.3, 1.6), MAT.glass); gs.position.set(W * 0.4, 1.24, 0.6); g.add(gs);
  const gsL = gs.clone(); gsL.position.x = -W * 0.4; g.add(gsL);
  // Racing stripe in accent color down roof
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, L * 0.78), paint(def.accent)); stripe.position.set(0, 1.13, 0); g.add(stripe);
  return { group: g, wheelsAt: [[-def.track / 2, L * 0.31], [def.track / 2, L * 0.31], [-def.track / 2, -L * 0.3], [def.track / 2, -L * 0.3]], lights: L / 2 };
}

// Common: lights, grille, mirrors, exhausts, door handles, badge, wheels
function addDetails(g, def) {
  const L = def.len, W = def.wid;
  // headlights front (two)
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), MAT.light);
    hl.rotation.x = Math.PI / 2; hl.scale.set(1.4, 1, 0.5); hl.position.set(sx * W * 0.32, 0.72, L / 2 - 0.12); g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.06), MAT.tail); tl.position.set(sx * W * 0.34, 0.82, -L / 2 + 0.02); g.add(tl);
  }
  // front grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.5, 0.22, 0.06), MAT.black); grille.position.set(0, 0.6, L / 2 - 0.05); g.add(grille);
  const chrome = new THREE.Mesh(new THREE.BoxGeometry(W * 0.52, 0.04, 0.08), MAT.chrome); chrome.position.set(0, 0.72, L / 2 - 0.04); g.add(chrome);
  // rear exhausts
  for (const sx of [-1, 1]) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.3, 8), MAT.exhaust);
    ex.rotation.x = Math.PI / 2; ex.position.set(sx * 0.3, 0.34, -L / 2 - 0.02); g.add(ex);
  }
  // door handles and mirrors
  for (const sx of [-1, 1]) {
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.2), paint(def.color));
    mir.position.set(sx * (W * 0.52 + 0.1), 1.12, 0.1); g.add(mir);
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.06), MAT.chrome);
    h.position.set(sx * (W * 0.5 + 0.02), 0.88, 0.3); g.add(h);
  }
  // roundel badge
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 14), MAT.chrome);
  badge.rotation.x = Math.PI / 2; badge.position.set(0, 0.7, L / 2 + 0.01); g.add(badge);
}

function buildCar(def) {
  const builder = { coupe: buildCoupe, roadster: buildRoadster, rally: buildRally, ducktail: buildDucktail, widebody: buildWidebody }[def.body] || buildVento;
  const built = builder(def);
  const g = built.group;
  if (def.id === 'vento') {
    // no extra ring
  }
  addDetails(g, def);

  // Wheels: steering pivot for front pair, spin axis along X.
  const wheels = [];
  built.wheelsAt.forEach(([x, z], idx) => {
    const front = z > 0;
    const pivot = new THREE.Group();
    pivot.position.set(x, def.wheelR, z);
    const spin = new THREE.Group();
    // Wheel model: built along X axis so spin about X rolls forward.
    const w = wheel(def.wheelR, 0, 0);
    spin.add(w);
    pivot.add(spin);
    g.add(pivot);
    wheels.push({ pivot, spin, front, x, z, r: def.wheelR });
  });

  // wheel arches: dark arch boxes over each wheel (blocks visible gaps)
  for (const [x, z] of built.wheelsAt) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(def.wheelR + 0.08, 0.1, 6, 16, Math.PI), MAT.black);
    arch.rotation.y = Math.PI / 2;
    arch.position.set(x, def.wheelR + 0.22, z);
    g.add(arch);
  }
  // floor/underside: dark plate so underside isn't empty
  const floor = new THREE.Mesh(new THREE.BoxGeometry(def.wid * 0.8, 0.1, def.len * 0.9), MAT.black);
  floor.position.set(0, 0.16, 0); g.add(floor);

  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { group: g, wheels, def };
}

// Create a car rig for a given definition. The rig provides a stable group
// (position/rotation) and the wheel spin/steer nodes.
export function createCarModel(def) {
  const built = buildCar(def);
  return built;
}

export function getCarDef(id) {
  return CAR_DEFS.find(c => c.id === id) || CAR_DEFS[0];
}

// Opponent liveries: alter paint colour while keeping the same model.
export function opponentDefs(playerId) {
  const others = CAR_DEFS.filter(c => c.id !== playerId);
  return others.slice(0, 5);
}

// Light tint helper for AI variants
export function tintDef(def, color) {
  return Object.assign({}, def, { color });
}
