// Original car garage: six cars with distinct silhouettes, built from closed lofted bodies,
// glass, wheels with tyres and rims, lights, grilles and details.
import * as THREE from 'three';

export const CARS = [
  { id: 'aurelia', name: 'Aurelia 250 GT', era: '1956', kind: 'Classic coupe', top: 0.74, accel: 0.58, grip: 0.62, color: 0x9c1f24, accent: 0xf2efe4,
    desc: 'Rounded hand-formed coupe. Smooth, stable and forgiving; the grand tourer of the group.', power: 1.00, mass: 1150, maxSpeedKmh: 215, weight: 0.62 },
  { id: 'barchetta', name: 'Spider 1957 Barchetta', era: '1957', kind: 'Open barchetta', top: 0.70, accel: 0.66, grip: 0.60, color: 0x1f5b8a, accent: 0xd9c27a,
    desc: 'Lightweight open roadster with a bare cockpit and a low screen. Quick off the line, easy to slide.', power: 0.97, mass: 880, maxSpeedKmh: 200, weight: 0.5 },
  { id: 'rallyx', name: 'Haute Rally 4', era: '1979', kind: 'Rally special', top: 0.66, accel: 0.78, grip: 0.82, color: 0xe2a317, accent: 0x222222,
    desc: 'Boxy rally special with a raised stance and big rally lamps. Strong grip on any surface.', power: 0.93, mass: 1080, maxSpeedKmh: 185, weight: 0.84 },
  { id: 'ducktail', name: 'Trinity Ducktail 911R', era: '1973', kind: 'Ducktail homologation', top: 0.78, accel: 0.70, grip: 0.66, color: 0xd8442c, accent: 0x111111,
    desc: 'Rear-engined homologation special with a ducktail spoiler. Balanced and precise through corners.', power: 1.03, mass: 1040, maxSpeedKmh: 225, weight: 0.6 },
  { id: 'widebody', name: 'Vortex Turbo Widebody', era: '1986', kind: 'Whale-tail turbo', top: 0.88, accel: 0.82, grip: 0.56, color: 0x2a2c33, accent: 0xe0b84a,
    desc: 'Turbocharged widebody with a huge whale-tail wing. Fastest in a straight line, a handful on the bends.', power: 1.12, mass: 1260, maxSpeedKmh: 250, weight: 0.72 },
  { id: 'transaxle', name: 'Mirage Transaxle 944S', era: '1988', kind: 'Front-engine transaxle', top: 0.72, accel: 0.62, grip: 0.76, color: 0x3a8a4a, accent: 0xe8e2cf,
    desc: 'Front-engine transaxle coupe with a tight balance and smooth gearing. Confident at high speed.', power: 0.98, mass: 1180, maxSpeedKmh: 215, weight: 0.66 },
  { id: 'awd', name: 'Tempest AWD 959X', era: '1990', kind: 'AWD supercar', top: 0.95, accel: 0.90, grip: 0.92, color: 0xf0f0f0, accent: 0x1a3c8a,
    desc: 'All-wheel drive supercar with monster traction. The benchmark: fast, planted and expensive.', power: 1.18, mass: 1400, maxSpeedKmh: 290, weight: 0.8 },
  { id: 'modern', name: 'Solenza GT 2024', era: '1996', kind: 'Modern classic', top: 0.82, accel: 0.76, grip: 0.84, color: 0x1f8c86, accent: 0xf2d25a,
    desc: 'Modern-classic GT with a clean profile, LED strips and a crisp chassis. Good all-round choice.', power: 1.07, mass: 1240, maxSpeedKmh: 235, weight: 0.7 },
];

// Shared materials
const paintCache = {};
function paint(color, metal = 0.1, rough = 0.35) {
  const k = color + '_' + metal + '_' + rough;
  if (!paintCache[k]) paintCache[k] = new THREE.MeshStandardMaterial({ color, metalness: metal * 0.5, roughness: rough });
  return paintCache[k];
}
const glassMat = new THREE.MeshStandardMaterial({ color: 0x0d1822, roughness: 0.05, metalness: 0.6, envMapIntensity: 1 });
const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, roughness: 0.15, metalness: 1 });
const blackMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 });
const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.95 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0xc9ccd2, roughness: 0.3, metalness: 0.85 });
const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0x444433, roughness: 0.2 });
const tailMat = new THREE.MeshStandardMaterial({ color: 0xb8161a, emissive: 0x330000, roughness: 0.3 });
const interiorMat = new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.9 });

// Lofted body built from a set of cross-sections (width, height, z position, y centre).
// Produces a smooth closed loft by interpolating ellipses along z.
function loft(sections, segs = 14) {
  // sections: [{z, w, h, y, r}] where r = rounding of corners (0..1)
  const rings = [];
  for (const s of sections) {
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      // superellipse for a boxier-yet-rounded cross section
      const c = Math.cos(a), sn = Math.sin(a);
      const n = s.n || 2.6;
      const x = Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * (s.w / 2);
      const y = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n) * (s.h / 2) + s.y;
      ring.push([x, y, s.z]);
    }
    rings.push(ring);
  }
  const pos = [], idx = [];
  for (const r of rings) for (const p of r) pos.push(p[0], p[1], p[2]);
  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * segs + i, b = j * segs + ((i + 1) % segs);
      const c = (j + 1) * segs + i, d = (j + 1) * segs + ((i + 1) % segs);
      idx.push(a, c, b, b, c, d);
    }
  }
  // Caps
  const n0 = rings[0].length;
  const cap0 = pos.length / 3;
  pos.push(0, sections[0].y, sections[0].z);
  for (let i = 0; i < segs; i++) idx.push(cap0, i, (i + 1) % segs);
  const last = (rings.length - 1) * segs;
  const cap1 = pos.length / 3;
  pos.push(0, sections[sections.length - 1].y, sections[sections.length - 1].z);
  for (let i = 0; i < segs; i++) idx.push(cap1, last + (i + 1) % segs, last + i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Rectangular-ish tapered box for glass: a closed prism based on a trapezoid cross-section.
function glassPanel(points) {
  // points: array of [x,y,z] forming a convex polygon; creates two-sided flat glass
  const g = new THREE.BufferGeometry();
  const pos = [];
  for (const p of points) pos.push(p[0], p[1], p[2]);
  const idx = [];
  for (let i = 1; i < points.length - 1; i++) idx.push(0, i, i + 1);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Wheel: tyre torus-like shape with rim and hub; rotates about X (axle) when spinning.
function makeWheel(radius = 0.34, width = 0.26, rimColor) {
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16, 1), rubberMat);
  tyre.rotation.z = Math.PI / 2;
  g.add(tyre);
  // Rounded shoulders via torus
  const tor = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.03, 0.07, 6, 16), rubberMat);
  tor.rotation.y = Math.PI / 2;
  tor.position.x = width / 2 - 0.01;
  g.add(tor);
  const tor2 = tor.clone(); tor2.position.x = -width / 2 + 0.01;
  g.add(tor2);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.65, radius * 0.65, width * 1.02, 16), rimMat);
  rim.rotation.z = Math.PI / 2;
  g.add(rim);
  const face = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.6, radius * 0.6, width * 1.06, 16), paint(rimColor || 0x7c848e, 0.6, 0.3));
  face.rotation.z = Math.PI / 2;
  g.add(face);
  // spokes
  for (let k = 0; k < 5; k++) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(width * 1.1, radius * 0.9, 0.04), chromeMat);
    sp.rotation.x = (k / 5) * Math.PI * 2;
    g.add(sp);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width * 1.15, 12), chromeMat);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  return g;
}

// Build a car model from a spec. Returns {group, wheels:[fl,fr,rl,rr], body}.
export function buildCar(spec) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const col = spec.color, acc = spec.accent;
  const pm = paint(col, 0.45, 0.28);
  const wheelR = 0.34;
  const wheelZ = { front: 1.25, rear: -1.25 };
  const wheelX = 0.9;
  let R = {};

  if (spec.id === 'aurelia') {
    // Rounded classic coupé, fastback roof with complete glass house
    body.add(meshOf(loft([
      { z: 2.3, w: 1.2, h: 0.5, y: 0.55 },
      { z: 1.8, w: 1.75, h: 0.8, y: 0.55 },
      { z: 0.8, w: 1.85, h: 0.9, y: 0.6 },
      { z: -0.5, w: 1.85, h: 0.95, y: 0.62 },
      { z: -1.7, w: 1.8, h: 0.9, y: 0.6 },
      { z: -2.4, w: 1.4, h: 0.7, y: 0.55 },
    ]), pm));
    // Roof cabin with glass
    body.add(meshOf(loft([
      { z: 0.6, w: 1.4, h: 0.5, y: 1.25, n: 3 },
      { z: -0.1, w: 1.5, h: 0.6, y: 1.35, n: 3 },
      { z: -0.9, w: 1.4, h: 0.5, y: 1.25, n: 3 },
    ]), pm));
    addGlassCabin(body, [0.55, 1.12, 0.55], [0.63, 1.1, -0.9], 0.65);
    addLights(body, 0.6, 2.25, 0.5, 0x2a2a2a, 0.45);
    addTail(body, -2.2, 0.7);
    addGrille(body, 2.2, 0.62, 0.9);
    addChromeTrim(body, 0.7);
    addMirrors(body, 0.9, 0.9, 1.0);
    addSpoilerNone(body);
    addDoorLine(body, 1.6, -0.7, 1.0, 0.6);
    addBadge(body, acc, 0.0, 0.52, 2.5);
    R = { wheelBase: 2.6, track: 1.6 };
  } else if (spec.id === 'barchetta') {
    // Open roadster: body with cockpit cut-out, low windscreen, bare seats
    body.add(meshOf(loft([
      { z: 2.4, w: 1.1, h: 0.4, y: 0.42 },
      { z: 1.8, w: 1.6, h: 0.6, y: 0.5 },
      { z: 0.4, w: 1.7, h: 0.7, y: 0.52 },
      { z: -0.6, w: 1.7, h: 0.66, y: 0.52 },
      { z: -1.6, w: 1.62, h: 0.62, y: 0.5 },
      { z: -2.3, w: 1.3, h: 0.5, y: 0.45 },
    ]), pm));
    // Cockpit rim
    const rimCab = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.08, 8, 24, Math.PI), blackMat);
    body.add(rimCab);
    rimCab.scale.set(1.0, 0.55, 0.9);
    rimCab.position.set(0, 0.82, 0.1);
    rimCab.rotation.x = Math.PI / 2;
    // Interior tub
    const tub = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.2, 1.3), interiorMat);
    tub.position.set(0, 0.9, 0.2);
    body.add(tub);
    // Two seats
    for (const sx of [-0.4, 0.4]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.5), interiorMat);
      seat.position.set(sx, 1.05, 0.0);
      body.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.7, 0.12), interiorMat);
      back.position.set(sx, 1.25, -0.22);
      body.add(back);
    }
    // Low windscreen (glass)
    addGlassPanel(body, [[-0.75, 0.9, 0.6], [0.75, 0.9, 0.6], [0.7, 1.28, 0.2], [-0.7, 1.28, 0.2]]);
    addLights(body, 0.6, 2.25, 0.4, 0x2a2a2a, 0.35);
    addTail(body, -2.2, 0.55);
    addGrille(body, 2.25, 0.56, 0.7);
    addChromeTrim(body, 0.5);
    addMirrors(body, 0.8, 0.95, 0.6);
    addDoorLine(body, 1.5, -0.2, 0.9, 0.55);
    addBadge(body, acc, 0.0, 0.5, 2.4);
    R = { wheelBase: 2.5, track: 1.55 };
  } else if (spec.id === 'rallyx') {
    // Rally special: tall boxy body, raised stance, roof with glass, rally lamps, wide arches
    body.add(meshOf(loft([
      { z: 2.4, w: 1.6, h: 0.6, y: 0.62, n: 2.8 },
      { z: 1.6, w: 1.95, h: 0.9, y: 0.7, n: 2.8 },
      { z: 0.4, w: 2.0, h: 1.0, y: 0.75, n: 2.8 },
      { z: -0.8, w: 2.0, h: 1.0, y: 0.75, n: 2.8 },
      { z: -2.0, w: 1.85, h: 0.9, y: 0.7, n: 2.8 },
      { z: -2.5, w: 1.6, h: 0.6, y: 0.64, n: 2.8 },
    ]), pm));
    body.add(meshOf(loft([
      { z: 0.9, w: 1.7, h: 0.5, y: 1.6, n: 3 },
      { z: 0.1, w: 1.75, h: 0.6, y: 1.72, n: 3 },
      { z: -1.3, w: 1.7, h: 0.5, y: 1.6, n: 3 },
    ]), pm));
    addGlassCabin(body, [0.8, 1.6, 0.9], [0.84, 1.58, -1.3], 0.75);
    addLights(body, 0.6, 2.4, 0.6, 0x2a2a2a, 0.55);
    // Rally driving lamps
    for (const sx of [-0.85, 0.85]) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), headMat);
      lamp.position.set(sx, 1.25, 2.16);
      body.add(lamp);
    }
    addTail(body, -2.45, 0.7);
    addGrille(body, 2.35, 0.7, 1.4);
    addChromeTrim(body, 0.5);
    addMirrors(body, 1.1, 1.3, 1.2);
    addSpoilerNone(body);
    // Roof rack and spare
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 1.8), blackMat);
    rack.position.set(0, 1.84, -0.1);
    body.add(rack);
    addBadge(body, acc, 0.0, 0.64, 2.52);
    R = { wheelBase: 2.5, track: 1.8, wheelR: 0.38 };
  } else if (spec.id === 'ducktail') {
    // Rear-engined homologation special: tapered body, big ducktail spoiler
    body.add(meshOf(loft([
      { z: 2.3, w: 1.3, h: 0.45, y: 0.5 },
      { z: 1.7, w: 1.75, h: 0.7, y: 0.55 },
      { z: 0.6, w: 1.85, h: 0.8, y: 0.6 },
      { z: -0.6, w: 1.9, h: 0.86, y: 0.62 },
      { z: -1.8, w: 1.95, h: 0.9, y: 0.6 },
      { z: -2.5, w: 1.7, h: 0.7, y: 0.56 },
    ]), pm));
    body.add(meshOf(loft([
      { z: 0.5, w: 1.45, h: 0.45, y: 1.1, n: 3 },
      { z: -0.1, w: 1.5, h: 0.52, y: 1.2, n: 3 },
      { z: -1.1, w: 1.4, h: 0.4, y: 1.1, n: 3 },
    ]), pm));
    addGlassCabin(body, [0.45, 1.12, 0.5], [0.66, 1.1, -1.1], 0.6);
    addLights(body, 0.6, 2.25, 0.5, 0x2a2a2a, 0.42);
    addTail(body, -2.3, 0.66);
    addGrille(body, 2.2, 0.6, 0.8);
    addChromeTrim(body, 0.55);
    addMirrors(body, 0.9, 0.9, 0.85);
    // Ducktail spoiler (rear wing)
    const duck = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.07, 0.4), blackMat);
    duck.position.set(0, 1.0, -2.2);
    body.add(duck);
    const duckL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.35, 0.3), blackMat);
    duckL.position.set(-0.8, 0.85, -2.1);
    body.add(duckL);
    const duckR = duckL.clone(); duckR.position.x = 0.8;
    body.add(duckR);
    addDoorLine(body, 1.4, -0.5, 1.0, 0.6);
    addBadge(body, acc, 0.0, 0.6, 2.35);
    R = { wheelBase: 2.4, track: 1.6 };
  } else if (spec.id === 'widebody') {
    // Turbo widebody: flared arches, huge whale-tail wing, side intakes
    body.add(meshOf(loft([
      { z: 2.4, w: 1.6, h: 0.5, y: 0.5 },
      { z: 1.7, w: 2.1, h: 0.75, y: 0.55 },
      { z: 0.6, w: 2.3, h: 0.8, y: 0.6 },
      { z: -0.5, w: 2.3, h: 0.85, y: 0.6 },
      { z: -1.8, w: 2.25, h: 0.85, y: 0.6 },
      { z: -2.5, w: 1.9, h: 0.75, y: 0.58 },
    ]), pm));
    body.add(meshOf(loft([
      { z: 0.4, w: 1.7, h: 0.5, y: 1.05, n: 3 },
      { z: -0.2, w: 1.8, h: 0.55, y: 1.12, n: 3 },
      { z: -1.1, w: 1.7, h: 0.45, y: 1.05, n: 3 },
    ]), pm));
    addGlassCabin(body, [0.8, 1.04, 0.45], [0.86, 1.02, -1.15], 0.6);
    addLights(body, 0.7, 2.35, 0.5, 0x2a2a2a, 0.5);
    addTail(body, -2.45, 0.7);
    addGrille(body, 2.3, 0.6, 1.2);
    addChromeTrim(body, 0.6);
    addMirrors(body, 1.0, 1.0, 1.0);
    // Whale tail wing
    const tail = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 0.5), blackMat);
    tail.position.set(0, 1.25, -2.3);
    tail.rotation.x = -0.12;
    body.add(tail);
    const tailUp = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.45, 0.14), blackMat);
    tailUp.position.set(0, 1.0, -2.55);
    body.add(tailUp);
    // Side intakes
    for (const sx of [-1, 1]) {
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.8), blackMat);
      intake.position.set(sx * 1.2, 0.8, 0.1);
      body.add(intake);
    }
    addDoorLine(body, 1.7, -0.6, 1.0, 0.55);
    addBadge(body, acc, 0.0, 0.6, 2.4);
    R = { wheelBase: 2.55, track: 1.95, wheelR: 0.37 };
  } else if (spec.id === 'transaxle') {
    // Front-engine transaxle coupé: long nose, short tail, sleek glass
    body.add(meshOf(loft([
      { z: 2.6, w: 1.25, h: 0.45, y: 0.48 },
      { z: 2.0, w: 1.7, h: 0.65, y: 0.52 },
      { z: 0.8, w: 1.8, h: 0.78, y: 0.56 },
      { z: -0.4, w: 1.8, h: 0.82, y: 0.58 },
      { z: -1.5, w: 1.75, h: 0.8, y: 0.56 },
      { z: -2.2, w: 1.5, h: 0.7, y: 0.52 },
    ]), pm));
    body.add(meshOf(loft([
      { z: 0.6, w: 1.45, h: 0.5, y: 1.1, n: 3 },
      { z: -0.2, w: 1.5, h: 0.58, y: 1.2, n: 3 },
      { z: -1.2, w: 1.4, h: 0.5, y: 1.1, n: 3 },
    ]), pm));
    addGlassCabin(body, [0.55, 1.1, 0.55], [0.65, 1.08, -1.1], 0.6);
    addLights(body, 0.6, 2.4, 0.5, 0x2a2a2a, 0.42);
    addTail(body, -2.25, 0.62);
    addGrille(body, 2.5, 0.5, 1.0);
    addChromeTrim(body, 0.45);
    addMirrors(body, 0.9, 0.9, 0.9);
    addSpoilerNone(body);
    addDoorLine(body, 1.6, -0.6, 1.0, 0.55);
    addBadge(body, acc, 0.0, 0.5, 2.55);
    R = { wheelBase: 2.5, track: 1.6 };
  } else if (spec.id === 'awd') {
    // AWD supercar: low wedge body with side intakes, big rear diffuser and wing
    body.add(meshOf(loft([
      { z: 2.5, w: 1.3, h: 0.4, y: 0.4 },
      { z: 1.9, w: 1.95, h: 0.55, y: 0.44 },
      { z: 0.8, w: 2.15, h: 0.65, y: 0.5 },
      { z: -0.4, w: 2.2, h: 0.72, y: 0.52 },
      { z: -1.6, w: 2.15, h: 0.7, y: 0.5 },
      { z: -2.5, w: 1.9, h: 0.6, y: 0.46 },
    ]), pm));
    body.add(meshOf(loft([
      { z: 0.3, w: 1.6, h: 0.45, y: 0.95, n: 3 },
      { z: -0.2, w: 1.7, h: 0.5, y: 1.0, n: 3 },
      { z: -1.1, w: 1.5, h: 0.4, y: 0.95, n: 3 },
    ]), pm));
    addGlassCabin(body, [0.8, 0.95, 0.3], [0.85, 0.95, -1.1], 0.55);
    addLights(body, 0.7, 2.25, 0.35, 0x2a2a2a, 0.3);
    addTail(body, -2.45, 0.5);
    addGrille(body, 2.2, 0.45, 1.1);
    addChromeTrim(body, 0.4);
    addMirrors(body, 0.85, 0.85, 0.8);
    // Rear wing and side intakes
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 0.5), blackMat);
    wing.position.set(0, 1.25, -2.2);
    body.add(wing);
    for (const sx of [-1, 1]) {
      const wp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.05), blackMat);
      wp.position.set(sx * 0.7, 1.05, -2.2);
      body.add(wp);
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 1.0), blackMat);
      intake.position.set(sx * 1.25, 0.7, -0.1);
      body.add(intake);
    }
    addDoorLine(body, 1.5, -0.8, 0.9, 0.45);
    addBadge(body, acc, 0.0, 0.46, 2.45);
    R = { wheelBase: 2.5, track: 1.85, wheelR: 0.36 };
  } else if (spec.id === 'modern') {
    // Modern classic GT: clean smooth profile, LED strips and a glass roof
    body.add(meshOf(loft([
      { z: 2.4, w: 1.4, h: 0.45, y: 0.5 },
      { z: 1.8, w: 1.8, h: 0.66, y: 0.55 },
      { z: 0.7, w: 1.92, h: 0.76, y: 0.58 },
      { z: -0.5, w: 1.92, h: 0.8, y: 0.6 },
      { z: -1.7, w: 1.88, h: 0.8, y: 0.58 },
      { z: -2.4, w: 1.5, h: 0.66, y: 0.54 },
    ]), pm));
    body.add(meshOf(loft([
      { z: 0.6, w: 1.5, h: 0.5, y: 1.15, n: 3 },
      { z: -0.1, w: 1.6, h: 0.58, y: 1.25, n: 3 },
      { z: -1.1, w: 1.5, h: 0.5, y: 1.15, n: 3 },
    ]), pm));
    addGlassCabin(body, [0.6, 1.15, 0.6], [0.7, 1.13, -1.1], 0.62);
    addLights(body, 0.65, 2.3, 0.45, 0x2a2a2a, 0.45);
    // LED strip detail
    const led = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 0.05), headMat);
    led.position.set(0, 0.8, 2.2);
    body.add(led);
    addTail(body, -2.3, 0.66);
    addGrille(body, 2.25, 0.56, 0.95);
    addChromeTrim(body, 0.5);
    addMirrors(body, 0.95, 0.95, 0.9);
    addSpoilerNone(body);
    addDoorLine(body, 1.5, -0.7, 0.95, 0.55);
    addBadge(body, acc, 0.0, 0.58, 2.45);
    R = { wheelBase: 2.5, track: 1.7 };
  }

  // Wheels with arches (dark wheel-arch liners) placed at the corners
  const wr = R.wheelR || wheelR;
  const wx = (R.track || 1.6) / 2;
  const wbase = R.wheelBase || 2.5;
  const fz = wbase / 2, rz = -wbase / 2;
  const wheels = [];
  const corners = [[wx, fz, 'fl'], [-wx, fz, 'fr'], [wx, rz, 'rl'], [-wx, rz, 'rr']];
  for (const [x, z, n] of corners) {
    const pivot = new THREE.Group();
    pivot.position.set(x, wr, z);
    const wh = makeWheel(wr, 0.26, spec.accent === 0x111111 ? 0x8a9098 : undefined);
    if (x < 0) wh.rotation.y = Math.PI; // mirror rim detail orientation
    pivot.add(wh);
    root.add(pivot);
    // Wheel-arch liner (dark half-cylinder) behind the wheel
    const arch = new THREE.Mesh(new THREE.TorusGeometry(wr + 0.12, 0.09, 8, 16, Math.PI), blackMat);
    arch.rotation.z = Math.PI / 2;
    arch.rotation.y = Math.PI / 2;
    arch.position.set(x, wr, z);
    root.add(arch);
    wheels.push({ pivot, wheel: wh, front: n[0] === 'f', x, z, r: wr });
  }
  // Brake discs (behind spokes; visible through rims)
  return { group: root, body, wheels, spec, track: R.track || 1.6, wheelBase: R.wheelBase || 2.5, wheelR: wr };
}

function meshOf(geo, material) {
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// Glass cabin built as a set of flat glass panels using a trapezoid (windscreen, rear, side).
function addGlassCabin(body, front, rear, height) {
  const [fx, fy, fz] = front;
  const [rx, ry, rz] = rear;
  const w = fx;
  // Windscreen
  addGlassPanel(body, [[-w, fy - 0.45, fz], [w, fy - 0.45, fz], [w * 0.85, fy + height * 0.2, fz - 0.35], [-w * 0.85, fy + height * 0.2, fz - 0.35]]);
  // Rear window
  addGlassPanel(body, [[-w * 0.8, ry - 0.2, rz], [w * 0.8, ry - 0.2, rz], [w * 0.7, ry + 0.25, rz - 0.15], [-w * 0.7, ry + 0.25, rz - 0.15]]);
  // Side windows
  for (const s of [-1, 1]) {
    addGlassPanel(body, [[s * w * 0.98, fy - 0.45, fz - 0.1], [s * w * 0.98, fy - 0.45, rz + 0.1], [s * w * 0.9, fy + 0.25, rz - 0.1], [s * w * 0.9, fy + 0.25, fz - 0.2]], s);
  }
  // Pillars: thin dark strips along the roof edge
  for (const s of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, Math.abs(fz - rz)), blackMat);
    pillar.position.set(s * (w + 0.02), fy + 0.02, (fz + rz) / 2);
    body.add(pillar);
  }
}

function addGlassPanel(body, pts, side = 1) {
  const g = glassPanel(pts);
  const m = new THREE.Mesh(g, glassMat);
  m.material = new THREE.MeshStandardMaterial({ color: 0x0c1a24, roughness: 0.04, metalness: 0.5, side: THREE.DoubleSide });
  body.add(m);
  // Glass trim (a thin black frame line)
  const rim = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.03), blackMat);
  body.add(rim);
}

function addLights(body, x, z, y, color, hgt) {
  for (const sx of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), headMat);
    h.scale.set(1.2, 0.8, 0.6);
    h.position.set(sx * 0.62, y + 0.1, z + 0.02);
    body.add(h);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 6, 16), chromeMat);
    bezel.position.set(sx * 0.62, y + 0.1, z + 0.05);
    body.add(bezel);
  }
}

function addTail(body, z, y) {
  for (const sx of [-1, 1]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.08), tailMat);
    t.position.set(sx * 0.62, y, z);
    body.add(t);
  }
  // Tail lamp bar
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.04), blackMat);
  bar.position.set(0, y, z - 0.02);
  body.add(bar);
  // Exhaust pipes
  for (const sx of [-0.45, 0.45]) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 8), chromeMat);
    ex.rotation.x = Math.PI / 2;
    ex.position.set(sx, y - 0.25, z - 0.1);
    body.add(ex);
  }
}

function addGrille(body, z, y, w) {
  const g = new THREE.Mesh(new THREE.BoxGeometry(w, 0.28, 0.06), blackMat);
  g.position.set(0, y, z);
  body.add(g);
  for (let i = -3; i <= 3; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.02), chromeMat);
    slat.position.set(i * (w / 7), y, z + 0.04);
    body.add(slat);
  }
}

function addChromeTrim(body, y) {
  for (const sx of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 3.6), chromeMat);
    bar.position.set(sx * 1.02, y, -0.1);
    body.add(bar);
  }
  // Bumpers
  const bf = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 0.2), chromeMat);
  bf.position.set(0, 0.35, 2.45);
  body.add(bf);
  const br = bf.clone(); br.position.z = -2.55;
  body.add(br);
}

function addMirrors(body, x, y, z) {
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.04), blackMat);
    arm.position.set(sx * 0.9, y - 0.05, 0.95);
    body.add(arm);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.08), blackMat);
    m.position.set(sx * 1.06, y, 0.95);
    body.add(m);
  }
}

function addSpoilerNone(body) {
  // Nothing; intentionally clean tail for classic cars
}

function addDoorLine(body, zFront, zRear, yLevel, hgt) {
  for (const sx of [-1, 1]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, Math.abs(zFront - zRear)), blackMat);
    line.position.set(sx * 1.02, yLevel, (zFront + zRear) / 2);
    body.add(line);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.04), chromeMat);
    handle.position.set(sx * 1.03, yLevel + 0.12, zRear + 0.05);
    body.add(handle);
  }
}

function addBadge(body, color, x, y, z) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), new THREE.MeshStandardMaterial({ color, roughness: 0.4 }));
  m.position.set(x, y, z);
  body.add(m);
  // Roundel (racing style): white ring and red stripe
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.2, 16), chromeMat);
  ring.position.set(x, y, z + 0.005);
  body.add(ring);
}

// Stats helper for the garage UI.
export function statBars(spec) {
  return { top: spec.top, accel: spec.accel, grip: spec.grip };
}
