import * as THREE from 'three';

// Original car garage. Stats are 0..10 scale.
export const CAR_DEFS = [
  { id: 'aurelia', name: 'Aurelia 250 GT', year: '1958', kind: 'Classic rounded coupe', top: 6.5, accel: 5.5, grip: 6.5,
    desc: 'A graceful lofted coupe. Smooth and forgiving, rewards a steady line.',
    body: '#a51f2c', accent: '#f2efe6', style: 'coupe' },
  { id: 'vento', name: 'Vento Spider', year: '1955', kind: 'Open barchetta roadster', top: 6.0, accel: 6.0, grip: 6.0,
    desc: 'Light open roadster with a bare cockpit. Nimble in the sweepers.',
    body: '#2e6fb0', accent: '#d9d4c2', style: 'barchetta' },
  { id: 'brumm', name: 'Brumm Rally 4', year: '1982', kind: 'Rally special', top: 6.2, accel: 7.0, grip: 8.0,
    desc: 'High ride, huge grip and a bark from the exhaust. Brilliant off-road.',
    body: '#e0a21b', accent: '#1d1d1d', style: 'rally' },
  { id: 'ducat', name: 'Ducat 911R', year: '1973', kind: 'Ducktail homologation special', top: 7.0, accel: 6.5, grip: 6.0,
    desc: 'Rear-engined homologation special with a big ducktail. Tricky but fast.',
    body: '#2b8a4f', accent: '#f4f1e8', style: 'ducktail' },
  { id: 'tornado', name: 'Tornado 3.0T', year: '1986', kind: 'Whale-tail turbo widebody', top: 8.2, accel: 8.0, grip: 5.0,
    desc: 'Turbo widebody with a whale-tail wing. Blistering acceleration, edgy grip.',
    body: '#c9202b', accent: '#101010', style: 'widebody' },
  { id: 'monte', name: 'Monte Lusso V8', year: '1967', kind: 'Front-engine transaxle coupe', top: 7.6, accel: 6.8, grip: 7.0,
    desc: 'Long-nose transaxle coupe with a big V8. Balanced and mature.',
    body: '#2a2e36', accent: '#c7b15e', style: 'transaxle' },
  { id: 'rivage', name: 'Rivage GT-R', year: '1992', kind: 'AWD supercar', top: 8.8, accel: 8.5, grip: 9.0,
    desc: 'All-wheel-drive supercar with a wedge body. The benchmark for grip.',
    body: '#f0f0ec', accent: '#1f3c8c', style: 'supercar' },
  { id: 'lumiere', name: 'Lumiere 360', year: '1997', kind: 'Modern classic', top: 8.0, accel: 7.8, grip: 8.5,
    desc: 'Modern classic with clean lines and a crisp chassis. Easy to live with.',
    body: '#d4a22e', accent: '#1b1b1b', style: 'modern' },
];

const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 24);
wheelGeo.rotateZ(Math.PI / 2);
const tyreMat = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.95 });
const rimMat = new THREE.MeshStandardMaterial({ color: '#c8c8cc', roughness: 0.35, metalness: 0.8 });
const chromeMat = new THREE.MeshStandardMaterial({ color: '#d8dce0', roughness: 0.2, metalness: 1 });
const glassMat = new THREE.MeshStandardMaterial({ color: '#16202a', roughness: 0.05, metalness: 0.5, transparent: true, opacity: 0.85 });
const lightMat = new THREE.MeshStandardMaterial({ color: '#fff7d6', emissive: '#fff3c0', emissiveIntensity: 0.6 });
const tailMat = new THREE.MeshStandardMaterial({ color: '#8a0c0c', emissive: '#5a0000', emissiveIntensity: 0.5 });
const grillMat = new THREE.MeshStandardMaterial({ color: '#0c0c0c', roughness: 0.6 });
const interiorMat = new THREE.MeshStandardMaterial({ color: '#2a2220', roughness: 0.85 });

function box(w, h, d, m) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.castShadow = true;
  return mesh;
}

function cyl(rt, rb, h, m, seg = 16) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  mesh.castShadow = true;
  return mesh;
}

// Build a rounded body from a set of profile slices (lofted). slices: [{z, w, y0, y1}]
// Produces a closed box-like loft with rounded corners via vertices along each slice.
function loft(slices, material, segs = 10) {
  const verts = [];
  const idx = [];
  const n = segs * 2;
  for (const s of slices) {
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const x = Math.cos(a) * s.w * 0.5;
      const y = s.y + Math.sin(a) * s.h * 0.5;
      verts.push(x, y, s.z);
    }
  }
  const sl = slices.length;
  for (let k = 0; k < sl - 1; k++) {
    for (let i = 0; i < segs; i++) {
      const a = k * segs + i, b = k * segs + ((i + 1) % segs);
      const c = (k + 1) * segs + i, d = (k + 1) * segs + ((i + 1) % segs);
      idx.push(a, c, b, b, c, d);
    }
  }
  // caps
  const capStart = verts.length / 3;
  verts.push(0, slices[0].y, slices[0].z);
  for (let i = 0; i < segs; i++) idx.push(capStart, (i + 1) % segs, i);
  const capEnd = verts.length / 3;
  verts.push(0, slices[sl - 1].y, slices[sl - 1].z);
  const off = (sl - 1) * segs;
  for (let i = 0; i < segs; i++) idx.push(capEnd, off + i, off + ((i + 1) % segs));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.castShadow = true;
  return m;
}

function wheel(radius = 0.36, width = 0.28) {
  const w = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 28), tyreMat);
  tyre.rotation.z = Math.PI / 2; tyre.castShadow = true;
  w.add(tyre);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 20), rimMat);
  rim.rotation.z = Math.PI / 2; w.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width + 0.04, 10), chromeMat);
  hub.rotation.z = Math.PI / 2; w.add(hub);
  for (let k = 0; k < 5; k++) {
    const spoke = box(width + 0.03, radius * 0.5, 0.06, chromeMat);
    spoke.rotation.x = (k / 5) * Math.PI * 2;
    w.add(spoke);
  }
  return w;
}

// Builds car model. Returns { root, wheels: [{pivot, spin, front, x, z}], brake, exhaust, bodyParts }
export function buildCar(def) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const bodyMat = new THREE.MeshStandardMaterial({ color: def.body, roughness: 0.35, metalness: 0.25 });
  const accentMat = new THREE.MeshStandardMaterial({ color: def.accent, roughness: 0.4, metalness: 0.15 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.5, metalness: 0.3 });
  let wheelR = 0.36, wheelW = 0.28, tyreOff = 0.8, axleFront = 1.35, axleRear = -1.3, groundY = 0.36;

  const style = def.style;
  if (style === 'coupe' || style === 'modern' || style === 'transaxle' || style === 'supercar' || style === 'widebody' || style === 'ducktail' || style === 'rally') {
    // Shared closed-body loft
    const sl = [];
    const profile = style === 'supercar' ? [
      [-2.2, 1.2, 0.5, 0.5], [-1.4, 1.9, 0.7, 0.6], [-0.1, 2.0, 1.1, 0.4], [1.0, 1.9, 0.9, 0.4], [2.0, 1.5, 0.5, 0.45], [2.5, 1.0, 0.35, 0.3]
    ] : style === 'rally' ? [
      [-2.0, 1.6, 0.7, 0.65], [-1.2, 1.9, 1.0, 0.65], [0.0, 1.9, 1.05, 0.6], [1.2, 1.8, 0.9, 0.6], [2.0, 1.6, 0.6, 0.5]
    ] : style === 'widebody' ? [
      [-2.1, 1.9, 0.45, 0.5], [-1.3, 2.3, 0.85, 0.6], [0.0, 2.3, 1.1, 0.55], [1.2, 2.2, 0.9, 0.55], [2.1, 1.8, 0.55, 0.45]
    ] : style === 'transaxle' ? [
      [-2.6, 1.5, 0.45, 0.45], [-1.6, 1.7, 0.75, 0.55], [0.2, 1.8, 0.95, 0.55], [1.6, 1.6, 0.75, 0.5], [2.4, 1.2, 0.4, 0.35]
    ] : style === 'ducktail' ? [
      [-2.2, 1.6, 0.6, 0.5], [-1.3, 1.85, 0.9, 0.6], [0.0, 1.8, 1.0, 0.55], [1.2, 1.7, 0.8, 0.55], [2.0, 1.4, 0.45, 0.45]
    ] : style === 'modern' ? [
      [-2.2, 1.7, 0.55, 0.5], [-1.2, 1.95, 0.9, 0.6], [0.2, 1.95, 1.0, 0.6], [1.4, 1.8, 0.8, 0.55], [2.2, 1.5, 0.45, 0.45]
    ] : [
      [-2.3, 1.6, 0.6, 0.5], [-1.4, 1.85, 0.9, 0.6], [0.0, 1.85, 1.0, 0.55], [1.3, 1.75, 0.8, 0.55], [2.1, 1.4, 0.45, 0.45]
    ];
    for (const [z, w, y, h] of profile) sl.push({ z, w, y: y + 0.45, h });
    const shell = loft(sl, bodyMat, 12);
    body.add(shell);
    // Cabin (glass greenhouse)
    const cabinProfile = style === 'supercar' ? [[-0.9, 1.4, 1.3, 0.55], [0.0, 1.5, 1.7, 0.5], [0.9, 1.3, 1.35, 0.5]]
      : style === 'rally' ? [[-1.0, 1.5, 1.45, 0.55], [0.1, 1.6, 1.6, 0.55], [1.0, 1.4, 1.45, 0.5]]
      : style === 'widebody' ? [[-0.9, 1.6, 1.5, 0.55], [0.1, 1.7, 1.8, 0.55], [1.0, 1.5, 1.5, 0.5]]
      : [[-0.9, 1.5, 1.35, 0.55], [0.0, 1.6, 1.6, 0.55], [0.9, 1.4, 1.35, 0.5]];
    const glassSl = cabinProfile.map(([z, w, y, h]) => ({ z, w, y: y + 0.45, h }));
    body.add(loft(glassSl, glassMat, 12));
    // Bonnet / hood line stripe accent
    body.add(box(1.1, 0.05, 2.7, accentMat).translateY(1.4 + 0.45).translateZ(1.0));
    // Lights and grille
    const fz = profile[profile.length - 1][0] + 0.02;
    body.add(box(1.6, 0.22, 0.05, grillMat).translateY(0.85).translateZ(fz));
    body.add(box(0.36, 0.14, 0.06, lightMat).translateX(0.65).translateY(1.2).translateZ(fz));
    body.add(box(0.36, 0.14, 0.06, lightMat).translateX(-0.65).translateY(1.2).translateZ(fz));
    body.add(box(0.36, 0.14, 0.06, tailMat).translateX(0.65).translateY(1.2).translateZ(-profile[0][0] - 0.02));
    body.add(box(0.36, 0.14, 0.06, tailMat).translateX(-0.65).translateY(1.2).translateZ(-profile[0][0] - 0.02));
    // Mirrors
    body.add(box(0.12, 0.14, 0.22, darkMat).translateX(1.0).translateY(1.85).translateZ(0.7));
    body.add(box(0.12, 0.14, 0.22, darkMat).translateX(-1.0).translateY(1.85).translateZ(0.7));
    // Exhaust tips
    const ex = cyl(0.09, 0.09, 0.2, chromeMat, 10);
    ex.rotation.x = Math.PI / 2;
    ex.position.set(0.5, 0.65, profile[0][0] - 0.1);
    body.add(ex);
    const ex2 = ex.clone(); ex2.position.x = -0.5; body.add(ex2);
    // Door lines + handles
    body.add(box(0.03, 0.04, 1.6, darkMat).translateX(1.0).translateY(1.25).translateZ(0.0));
    body.add(box(0.03, 0.04, 1.6, darkMat).translateX(-1.0).translateY(1.25).translateZ(0.0));
    // Interior seats/dash visible through glass
    body.add(box(0.8, 0.5, 0.6, interiorMat).translateX(0.5).translateY(1.0).translateZ(-0.2));
    body.add(box(0.8, 0.5, 0.6, interiorMat).translateX(-0.5).translateY(1.0).translateZ(-0.2));
    // Badge roundel
    const badge = cyl(0.22, 0.22, 0.04, accentMat, 16);
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, 1.15, fz + 0.02);
    body.add(badge);

    // Style specifics
    if (style === 'rally') {
      // Roof light bar, snorkel, big spoiler
      body.add(box(1.4, 0.1, 0.25, darkMat).translateY(2.45 + 0.45).translateZ(0.2));
      const sp = box(2.1, 0.15, 0.5, darkMat).translateY(2.2 + 0.45).translateZ(-2.0);
      body.add(sp);
      body.add(cyl(0.1, 0.1, 1.4, darkMat, 8).translateY(1.5 + 0.45).translateX(0.9).translateZ(0.8));
    }
    if (style === 'ducktail') {
      // Big ducktail spoiler
      const duck = box(2.3, 0.12, 0.55, darkMat);
      duck.position.set(0, 1.85 + 0.45, -2.1);
      duck.rotation.x = -0.15;
      body.add(duck);
      body.add(box(0.12, 0.4, 0.1, darkMat).translateX(0.9).translateY(1.6 + 0.45).translateZ(-2.1));
      body.add(box(0.12, 0.4, 0.1, darkMat).translateX(-0.9).translateY(1.6 + 0.45).translateZ(-2.1));
      // Fender arch flares (rear)
      body.add(box(0.2, 0.25, 1.2, darkMat).translateX(1.3).translateY(0.85).translateZ(-1.1));
      body.add(box(0.2, 0.25, 1.2, darkMat).translateX(-1.3).translateY(0.85).translateZ(-1.1));
    }
    if (style === 'widebody') {
      // Whale tail wing and wide arches
      const tail = box(2.6, 0.14, 0.4, darkMat);
      tail.position.set(0, 2.05 + 0.45, -2.2);
      tail.rotation.x = 0.2;
      body.add(tail);
      body.add(box(0.14, 0.7, 0.14, darkMat).translateX(0.9).translateY(1.6 + 0.45).translateZ(-2.1));
      body.add(box(0.14, 0.7, 0.14, darkMat).translateX(-0.9).translateY(1.6 + 0.45).translateZ(-2.1));
      body.add(box(0.5, 0.2, 0.5, accentMat).translateX(0.7).translateY(0.7).translateZ(2.0));
      body.add(box(2.1, 0.12, 0.25, darkMat).translateY(0.45).translateZ(2.3));
      // Rear side intakes
      body.add(box(0.05, 0.4, 0.9, darkMat).translateX(1.0).translateY(1.0).translateZ(-0.6));
      body.add(box(0.05, 0.4, 0.9, darkMat).translateX(-1.0).translateY(1.0).translateZ(-0.6));
    }
    if (style === 'supercar') {
      // Splitter + rear diffuser fins
      body.add(box(2.4, 0.08, 0.5, darkMat).translateY(0.42).translateZ(2.5));
      body.add(box(1.6, 0.25, 0.55, darkMat).translateY(1.2 + 0.45).translateZ(-2.3));
      body.add(box(0.18, 0.4, 0.5, darkMat).translateX(0.8).translateY(1.4 + 0.45).translateZ(-2.3));
    }
    if (style === 'transaxle') {
      // Front-engine long bonnet vents + fastback tail
      body.add(box(0.8, 0.06, 1.2, grillMat).translateY(1.9).translateZ(0.5));
      body.add(box(1.8, 0.12, 0.4, darkMat).translateY(1.6 + 0.45).translateZ(-2.1));
    }
    if (style === 'modern') {
      // Clean rear diffuser and tail spoiler lip
      body.add(box(2.1, 0.1, 0.35, darkMat).translateY(1.85 + 0.45).translateZ(-2.0));
    }
    if (style === 'coupe') {
      body.add(box(1.8, 0.1, 0.35, darkMat).translateY(1.5 + 0.45).translateZ(-2.0));
    }
  } else if (style === 'barchetta') {
    // Open roadster: sculpted body, cockpit tub, windscreen, fenders, seats, tonneau
    const sl = [
      { z: -2.1, w: 1.4, y: 0.7, h: 0.5 },
      { z: -1.0, w: 1.9, y: 0.8, h: 0.7 },
      { z: 0.2, w: 2.0, y: 0.9, h: 0.8 },
      { z: 1.4, w: 1.85, y: 0.9, h: 0.7 },
      { z: 2.3, w: 1.3, y: 0.8, h: 0.5 },
    ];
    body.add(loft(sl, bodyMat, 12));
    // Cockpit interior
    body.add(box(2.0, 0.2, 1.7, interiorMat).translateY(1.3).translateZ(0.1));
    body.add(box(1.5, 0.45, 0.45, interiorMat).translateY(1.5).translateZ(-0.3));
    // Seats
    body.add(box(0.65, 0.7, 0.6, interiorMat).translateX(0.55).translateY(1.5).translateZ(0.5));
    body.add(box(0.65, 0.7, 0.6, interiorMat).translateX(-0.55).translateY(1.5).translateZ(0.5));
    // Windscreen frame + glass
    const ws = box(2.0, 0.65, 0.06, glassMat).translateY(1.9).translateZ(0.0);
    ws.rotation.x = -0.35;
    body.add(ws);
    body.add(box(2.1, 0.08, 0.12, chromeMat).translateY(2.2).translateZ(-0.03));
    // Fenders (front and rear)
    body.add(box(0.5, 0.25, 1.6, bodyMat).translateX(1.5).translateY(0.5).translateZ(1.2));
    body.add(box(0.5, 0.25, 1.6, bodyMat).translateX(-1.5).translateY(0.5).translateZ(1.2));
    body.add(box(0.5, 0.25, 1.4, bodyMat).translateX(1.5).translateY(0.5).translateZ(-1.5));
    body.add(box(0.5, 0.25, 1.4, bodyMat).translateX(-1.5).translateY(0.5).translateZ(-1.5));
    // Headlights + grille, tail
    body.add(box(1.5, 0.2, 0.05, grillMat).translateY(0.8).translateZ(2.32));
    body.add(box(0.3, 0.12, 0.06, lightMat).translateX(0.7).translateY(1.0).translateZ(2.3));
    body.add(box(0.3, 0.12, 0.06, lightMat).translateX(-0.7).translateY(1.0).translateZ(2.3));
    body.add(box(0.3, 0.12, 0.06, tailMat).translateX(0.7).translateY(1.0).translateZ(-2.1));
    body.add(box(0.3, 0.12, 0.06, tailMat).translateX(-0.7).translateY(1.0).translateZ(-2.1));
    // Tonneau cover behind seats
    body.add(box(1.8, 0.3, 0.8, accentMat).translateY(1.5).translateZ(-1.0));
    // Racing stripe
    body.add(box(0.5, 0.03, 4.2, accentMat).translateY(1.02).translateZ(0.0));
    // Mirrors
    body.add(box(0.12, 0.14, 0.22, darkMat).translateX(1.1).translateY(2.1).translateZ(0.3));
    body.add(box(0.12, 0.14, 0.22, darkMat).translateX(-1.1).translateY(2.1).translateZ(0.3));
    body.add(cyl(0.11, 0.11, 0.3, chromeMat, 10).translateX(0.6).translateY(0.7).translateZ(-2.3).rotateX(Math.PI / 2));
    body.add(cyl(0.11, 0.11, 0.3, chromeMat, 10).translateX(-0.6).translateY(0.7).translateZ(-2.3).rotateX(Math.PI / 2));
  }

  // Wheels: pivot group positions wheel at axle and receives steering (front) and spin
  const wheels = [];
  const wheelPositions = [
    { x: tyreOff, z: axleFront, front: true },
    { x: -tyreOff, z: axleFront, front: true },
    { x: tyreOff + 0.08, z: axleRear, front: false },
    { x: -tyreOff - 0.08, z: axleRear, front: false },
  ];
  for (const wp of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wp.x, groundY, wp.z);
    const steer = new THREE.Group(); // yaw for front wheels
    const spin = new THREE.Group();  // rotates around x (axle)
    spin.add(wheel(wheelR, wheelW));
    steer.add(spin);
    pivot.add(steer);
    // Wheel arch (dark arch rim) so wheels sit in visible arches
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.05, 8, 20, Math.PI), darkMat);
    arch.rotation.z = Math.PI / 2;
    arch.rotation.y = Math.PI / 2;
    arch.position.set(wp.x > 0 ? 0.04 : -0.04, 0.5, 0);
    pivot.add(arch);
    root.add(pivot);
    wheels.push({ steer, spin, front: wp.front, x: wp.x, z: wp.z, rot: 0 });
  }
  // Brake glow: lights array
  return { root, body, wheels, groundY, wheelR, def };
}

// Car physics-visible helper: spin wheels by distance travelled. Front wheels steer.
export function updateCarWheels(model, distanceTravelled, steerAngle) {
  for (const w of model.wheels) {
    w.spin.rotation.x += distanceTravelled / model.wheelR;
    if (w.front) w.steer.rotation.y = steerAngle;
  }
}
