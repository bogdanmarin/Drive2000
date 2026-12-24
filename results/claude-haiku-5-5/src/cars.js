// Original car garage. Each car is built from smooth lofted profiles (LatheGeometry
// / ExtrudeGeometry) plus glass, trim, lights, and four fully-modelled wheels.
// Local frame: +Z is forward (nose), +X is right, +Y is up. Car sits on y=0 at tyre contact.
import * as THREE from 'three';

const GLASS = new THREE.MeshStandardMaterial({ color: 0x14222e, roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.88 });
const CHROME = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.15, metalness: 0.95 });
const RUBBER = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.95 });
const RIM = new THREE.MeshStandardMaterial({ color: 0xc9cdd3, roughness: 0.3, metalness: 0.8 });
const LIGHT_H = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0x444433, roughness: 0.2 });
const LIGHT_T = new THREE.MeshStandardMaterial({ color: 0xb01818, emissive: 0x330000, roughness: 0.3 });
const BLACK = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.6 });
const INTERIOR = new THREE.MeshStandardMaterial({ color: 0x2a1e18, roughness: 0.9 });

// Define car designs. Dimensions in metres.
// body profile: array of [z, halfWidth, yBottom, yTop] stations along length (front->back by z descending)
export const CARS = [
  { id: 'sonata', name: 'Sonata 56', era: '1956', kind: 'Classic rounded coupe', color: 0x1c5c8c, accent: 0xf2e3a0,
    top: 188, accel: 6, handling: 7, grip: 6, desc: 'A rounded, bell-shaped coupe with a gentle character. Forgiving and smooth.',
    body: 'coupe', L: 4.3, W: 1.7, H: 1.22, wheelR: 0.34, wheelW: 0.22, track: 1.42, wb: 2.5 },
  { id: 'barchetta', name: 'Barchetta 62', era: '1962', kind: 'Open barchetta roadster', color: 0xc8402a, accent: 0xffffff,
    top: 196, accel: 7, handling: 8, grip: 6, desc: 'Open two-seat roadster with a tiny windscreen. Light and nimble through corners.',
    body: 'roadster', L: 3.9, W: 1.6, H: 1.05, wheelR: 0.33, wheelW: 0.21, track: 1.36, wb: 2.3 },
  { id: 'rally', name: 'Hillside Rally', era: '1972', kind: 'Rally special', color: 0x2f7a3a, accent: 0xffcc22,
    top: 180, accel: 8, handling: 8, grip: 9, desc: 'Tall, tough and planted. Built for gravel and rough edges; excellent grip.',
    body: 'rally', L: 4.0, W: 1.72, H: 1.28, wheelR: 0.37, wheelW: 0.24, track: 1.46, wb: 2.4 },
  { id: 'ducktail', name: 'Ducktail GT', era: '1978', kind: 'Ducktail homologation special', color: 0xe8e4d0, accent: 0x1b1b1b,
    top: 205, accel: 7, handling: 7, grip: 7, desc: 'Ducktail tail and wide arches. Balanced, with strong straight-line pace.',
    body: 'ducktail', L: 4.2, W: 1.78, H: 1.16, wheelR: 0.34, wheelW: 0.25, track: 1.48, wb: 2.4 },
  { id: 'whale', name: 'Whale Turbo 85', era: '1985', kind: 'Whale-tail turbo widebody', color: 0xd9a92a, accent: 0x222222,
    top: 228, accel: 9, handling: 5, grip: 6, desc: 'Turbo widebody with a whale-tail spoiler. Explosive acceleration, demands respect.',
    body: 'widebody', L: 4.3, W: 1.9, H: 1.14, wheelR: 0.36, wheelW: 0.28, track: 1.58, wb: 2.45 },
  { id: 'transaxle', name: 'Transaxle 88', era: '1988', kind: 'Front-engine transaxle coupe', color: 0x7a2a5c, accent: 0xdddddd,
    top: 214, accel: 7, handling: 9, grip: 7, desc: 'Front engine, rear transaxle, nearly perfect weight balance. Precise and fun.',
    body: 'wedge', L: 4.2, W: 1.74, H: 1.16, wheelR: 0.33, wheelW: 0.23, track: 1.44, wb: 2.4 },
  { id: 'awd', name: 'Quattra 94', era: '1994', kind: 'AWD supercar', color: 0xf0f0f0, accent: 0xe03a2a,
    top: 240, accel: 9, handling: 8, grip: 8, desc: 'All-wheel drive hypercar with huge grip and a huge top speed. The fastest in the garage.',
    body: 'supercar', L: 4.4, W: 1.92, H: 1.14, wheelR: 0.36, wheelW: 0.28, track: 1.6, wb: 2.5 },
  { id: 'modern', name: 'Heritage Nine', era: '1998', kind: 'Modern classic', color: 0x25905a, accent: 0xf5d36b,
    top: 222, accel: 8, handling: 8, grip: 8, desc: 'A modern take on classic lines. A well-rounded all-rounder for any driver.',
    body: 'modern', L: 4.3, W: 1.8, H: 1.2, wheelR: 0.35, wheelW: 0.24, track: 1.5, wb: 2.45 }
];

// Build a smooth body from a lofted cross-section along Z.
// stations: [z, halfWidth, yBottom, yTop, roundness]  (front to back order not required)
function loftBody(stations, mat) {
  // Build a single closed mesh via Lathe-like ring stacking
  const rings = stations.length, seg = 22;
  const pos = [], idx = [];
  for (let r = 0; r < rings; r++) {
    const [z, hw, yb, yt, rnd] = stations[r];
    const cy = (yb + yt) / 2, hh = (yt - yb) / 2;
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      // superellipse for smooth boxy-to-round cross-section
      const cs = Math.cos(a), sn = Math.sin(a);
      const e = rnd || 0.5;
      const x = Math.sign(cs) * Math.pow(Math.abs(cs), e) * hw;
      const y = cy + Math.sign(sn) * Math.pow(Math.abs(sn), e) * hh;
      pos.push(x, y, z);
    }
  }
  for (let r = 0; r < rings - 1; r++) for (let s = 0; s < seg; s++) {
    const a = r * (seg + 1) + s, b = a + seg + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  // cap front and back
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

// Smooth cabin/greenhouse from stations (same format), but no lower sill
function capMesh(stations, mat) { return loftBody(stations, mat); }

function wheel(r, w, isFront, rimStyle) {
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 28), RUBBER);
  tyre.rotation.z = Math.PI / 2; g.add(tyre);
  const sidewall = new THREE.Mesh(new THREE.TorusGeometry(r * 0.88, w * 0.18, 8, 28), RUBBER);
  sidewall.rotation.y = Math.PI / 2; g.add(sidewall);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.66, r * 0.66, w * 1.02, 20), RIM);
  rim.rotation.z = Math.PI / 2; g.add(rim);
  // spokes
  for (let k = 0; k < 5; k++) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(w * 1.04, r * 0.52, 0.05), CHROME);
    sp.rotation.x = (k / 5) * Math.PI;
    g.add(sp);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.2, r * 0.2, w * 1.1, 12), CHROME);
  hub.rotation.z = Math.PI / 2; g.add(hub);
  return g;
}

// generic body station factory
function stationsFor(kind, L, W, H) {
  const hw = W / 2;
  switch (kind) {
    case 'roadster': return [
      [L / 2, hw * 0.55, 0.28, 0.6, 0.55], [L / 2 - 0.5, hw * 0.88, 0.25, 0.7, 0.45],
      [L / 4, hw * 0.98, 0.24, 0.82, 0.4], [0.2, hw * 0.98, 0.22, 0.85, 0.4],
      [-L / 4, hw * 0.96, 0.24, 0.8, 0.45], [-L / 2 + 0.4, hw * 0.8, 0.26, 0.72, 0.55], [-L / 2, hw * 0.6, 0.3, 0.6, 0.6]];
    case 'widebody': return [
      [L / 2, hw * 0.6, 0.2, 0.55, 0.55], [L / 2 - 0.4, hw * 0.92, 0.2, 0.7, 0.45],
      [L / 4, hw, 0.2, 0.95, 0.4], [-0.2, hw, 0.2, 1.05, 0.4],
      [-L / 3, hw, 0.22, 0.95, 0.45], [-L / 2, hw * 0.9, 0.24, 0.78, 0.5]];
    case 'rally': return [
      [L / 2, hw * 0.7, 0.4, 0.82, 0.5], [L / 2 - 0.3, hw * 0.95, 0.35, 0.95, 0.4],
      [L / 4, hw, 0.32, 1.02, 0.35], [-L / 4, hw, 0.32, 1.02, 0.35], [-L / 2, hw * 0.9, 0.35, 0.92, 0.4]];
    default: return [
      [L / 2, hw * 0.7, 0.26, 0.7, 0.5], [L / 2 - 0.4, hw * 0.92, 0.24, 0.78, 0.4],
      [L / 4, hw, 0.22, 0.92, 0.35], [0, hw, 0.22, 0.98, 0.35],
      [-L / 4, hw, 0.24, 0.92, 0.38], [-L / 2 + 0.3, hw * 0.92, 0.26, 0.82, 0.42], [-L / 2, hw * 0.7, 0.3, 0.72, 0.5]];
  }
}

export function buildCar(def) {
  const g = new THREE.Group();
  const paintM = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.28, metalness: 0.35 });
  const accentM = new THREE.MeshStandardMaterial({ color: def.accent, roughness: 0.4, metalness: 0.2 });
  const L = def.L, W = def.W, H = def.H;
  const hw = W / 2;

  // Lower body (closed, smooth loft)
  const lowerSt = stationsFor(def.body, L, W, H);
  const lower = loftBody(lowerSt, paintM);
  lower.castShadow = true; g.add(lower);
  // Floor/underbody so the car is closed from below
  const floor = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 0.12, L * 0.9), BLACK);
  floor.position.set(0, 0.2, 0); g.add(floor);

  // Cabin / greenhouse (closed cars) or windscreen (open)
  const cabinZ = def.body === 'roadster' ? -0.1 : -0.2;
  if (def.body === 'roadster') {
    // Open cockpit: seats + windscreen + roll hoop
    const seat = new THREE.Mesh(new THREE.BoxGeometry(W * 0.7, 0.35, 0.8), INTERIOR);
    seat.position.set(0, H * 0.62, 0.2); g.add(seat);
    const seatB = new THREE.Mesh(new THREE.BoxGeometry(W * 0.7, 0.5, 0.15), INTERIOR);
    seatB.position.set(0, H * 0.86, -0.12); g.add(seatB);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(W * 0.84, 0.36, 0.04), GLASS);
    ws.position.set(0, H * 0.95, 0.7); ws.rotation.x = -0.32; g.add(ws);
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 6, 12, Math.PI), CHROME);
    hoop.rotation.set(0, 0, 0); hoop.position.set(0, H * 0.94, -0.4); g.add(hoop);
  } else {
    const cabinSt = [
      [L * 0.16, hw * 0.78, H * 0.6, H * 1.02, 0.4],
      [L * 0.02, hw * 0.82, H * 0.6, H * 1.1, 0.35],
      [-L * 0.14, hw * 0.8, H * 0.62, H * 1.06, 0.4],
      [-L * 0.26, hw * 0.72, H * 0.66, H * 0.98, 0.45]
    ];
    const cabin = capMesh(cabinSt, GLASS);
    cabin.position.z = cabinZ; g.add(cabin);
    // Pillars/roof trim: thin ring
    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(W * 0.74, 0.05, L * 0.3), paintM);
    roofTrim.position.set(0, H * 1.04, cabinZ); g.add(roofTrim);
    // Seats hint
    const seat = new THREE.Mesh(new THREE.BoxGeometry(W * 0.6, 0.3, 0.6), INTERIOR);
    seat.position.set(0, H * 0.78, cabinZ + 0.2); g.add(seat);
  }

  // Windscreen glass band (keeps front view closed)
  const ws2 = new THREE.Mesh(new THREE.BoxGeometry(W * 0.76, H * 0.38, 0.05), GLASS);
  ws2.position.set(0, H * 0.84, cabinZ + L * 0.2); ws2.rotation.x = 0.55; g.add(ws2);

  // Headlights & taillights
  const hl = (x) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), LIGHT_H); m.scale.set(1.2, 0.8, 0.5); m.position.set(x, H * 0.6, L / 2 - 0.05); g.add(m); };
  const tl = (x) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.05), LIGHT_T); m.position.set(x, H * 0.62, -L / 2 + 0.05); g.add(m); };
  hl(-hw * 0.6); hl(hw * 0.6);
  tl(-hw * 0.6); tl(hw * 0.6);

  // Grille & bumpers
  const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.5, 0.2, 0.05), CHROME);
  grille.position.set(0, H * 0.4, L / 2 + 0.02); g.add(grille);
  const bumperF = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.16, 0.12), BLACK);
  bumperF.position.set(0, 0.32, L / 2 - 0.02); g.add(bumperF);
  const bumperR = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.16, 0.12), BLACK);
  bumperR.position.set(0, 0.32, -L / 2 + 0.02); g.add(bumperR);
  // exhaust
  const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8), CHROME);
  ex.rotation.x = Math.PI / 2; ex.position.set(hw * 0.4, 0.3, -L / 2 - 0.1); g.add(ex);

  // Spoilers / special details per body
  if (def.body === 'ducktail') {
    const duck = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.08, 0.5), accentM);
    duck.position.set(0, H * 1.02, -L / 2 + 0.2); duck.rotation.x = -0.2; g.add(duck);
  }
  if (def.body === 'widebody') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.08, 0.45), accentM);
    wing.position.set(0, H * 1.15, -L / 2 + 0.25); wing.rotation.x = -0.12; g.add(wing);
    const wingP = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.5), accentM);
    wingP.position.set(W * 0.4, H * 1.05, -L / 2 + 0.25); g.add(wingP);
    const wingP2 = wingP.clone(); wingP2.position.x = -W * 0.4; g.add(wingP2);
    // flared arches
    for (const sx of [-1, 1]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.06, 8, 20, Math.PI), BLACK);
      arch.rotation.z = Math.PI / 2; arch.position.set(sx * hw * 0.98, 0.42, L * 0.26); g.add(arch);
    }
  }
  if (def.body === 'supercar') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 0.84, 0.06, 0.32), accentM);
    wing.position.set(0, H * 1.2, -L / 2 + 0.25); g.add(wing);
    const wingS = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.35, 0.3), BLACK);
    wingS.position.set(W * 0.38, H * 1.05, -L / 2 + 0.25); g.add(wingS);
    const wingS2 = wingS.clone(); wingS2.position.x = -W * 0.38; g.add(wingS2);
  }
  if (def.body === 'rally') {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.8, 0.06, 0.06), BLACK);
    bar.position.set(0, H * 1.1, cabinZ + L * 0.1); g.add(bar);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), LIGHT_H);
    lamp.position.set(0, H * 1.12, L / 2 - 0.1); g.add(lamp);
  }
  if (def.body === 'wedge' || def.body === 'modern') {
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(W * 0.8, 0.05, 0.28), accentM);
    spoiler.position.set(0, H * 1.08, -L / 2 + 0.3); g.add(spoiler);
  }

  // Wheels: four separate groups, rotated about axle (X) only
  const wheels = [];
  const wz = L * 0.3;
  const tw = def.track / 2;
  const positions = [
    { x: -tw, z: wz, front: true }, { x: tw, z: wz, front: true },
    { x: -tw, z: -wz, front: false }, { x: tw, z: -wz, front: false }
  ];
  const WZ_FIX = 0; // placeholder
  for (const p of positions) {
    const wg = wheel(def.wheelR, def.wheelW, p.front, def.body);
    const pivot = new THREE.Group();   // steering pivot (front only)
    pivot.add(wg);
    pivot.position.set(p.x, def.wheelR, p.z);
    g.add(pivot);
    wheels.push({ pivot, spin: wg, front: p.front, x: p.x, z: p.z });
    // arch
    const arch = new THREE.Mesh(new THREE.TorusGeometry(def.wheelR * 1.12, 0.05, 8, 20, Math.PI), BLACK);
    arch.rotation.set(0, Math.PI / 2, 0);
    arch.position.set(p.x, def.wheelR, p.z);
    arch.rotation.z = p.x < 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(arch);
  }

  // Mirrors
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.2), paintM);
    m.position.set(sx * (hw + 0.05), H * 0.92, cabinZ + L * 0.18); g.add(m);
  }

  g.userData = { wheels, def, wheelR: def.wheelR, rollD: 0 };
  return g;
}
