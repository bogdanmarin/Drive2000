import * as THREE from 'three';
import { Batcher } from './batch.js';

export const CARS = [
  {
    id: 'aurelia', name: 'Aurelia 250 GT', era: '1957', cls: 'Classic Coupé',
    desc: 'Supple chassis, long bonnet and a singing inline-six. Elegant and forgiving.',
    color: 0xe8ddc4, accent: 0xa62c28, style: 'coupe',
    length: 4.28, width: 1.70, wheelbase: 2.46, wheelR: 0.33, wheelW: 0.21,
    hoodH: 0.86, beltH: 0.90, roofH: 1.33, cabinZ0: -0.62, cabinZ1: 0.98, cabinW: 0.68,
    nose: 0.74, tail: 0.81, round: 0.72, chromeBumper: true, roundel: 12, spoke: 'wire',
    stats: { top: 212, accel: 66, grip: 72 },
    engine: { pitch: 1.0, cyl: 6, rasp: 0.35 }
  },
  {
    id: 'vela', name: 'Vela Barchetta', era: '1961', cls: 'Open Roadster',
    desc: 'Lightweight open tourer with a crisp rev limit. Pure wind-in-the-hair balance.',
    color: 0x2a5c8a, accent: 0xe9dfc5, style: 'roadster',
    length: 4.02, width: 1.64, wheelbase: 2.34, wheelR: 0.32, wheelW: 0.20,
    hoodH: 0.78, beltH: 0.84, roofH: 1.02, cabinZ0: -0.38, cabinZ1: 0.76, cabinW: 0.62,
    nose: 0.68, tail: 0.74, round: 0.78, chromeBumper: true, roundel: 7, spoke: 'wire',
    stats: { top: 204, accel: 74, grip: 78 },
    engine: { pitch: 1.18, cyl: 6, rasp: 0.45 }
  },
  {
    id: 'rallye', name: 'Rallye 1600 S', era: '1968', cls: 'Rally Special',
    desc: 'Short overhangs, wide arches and a eager four-cylinder built for forest lanes.',
    color: 0xd8d2c0, accent: 0x1f4d8f, style: 'rally',
    length: 4.04, width: 1.76, wheelbase: 2.38, wheelR: 0.34, wheelW: 0.22,
    hoodH: 0.87, beltH: 0.92, roofH: 1.36, cabinZ0: -0.66, cabinZ1: 0.90, cabinW: 0.69,
    nose: 0.78, tail: 0.85, round: 0.55, chromeBumper: false, roundel: 23, spoke: 'steel',
    spoiler: 'rally', stripes: true,
    stats: { top: 198, accel: 82, grip: 86 },
    engine: { pitch: 1.32, cyl: 4, rasp: 0.62 }
  },
  {
    id: 'sylphe', name: 'Sylphe Carré', era: '1971', cls: 'Homologation Special',
    desc: 'Fastback coupé with a ducktail and razor-sharp turn-in. A true driver’s car.',
    color: 0xd96b24, accent: 0x1b1c1e, style: 'ducktail',
    length: 4.24, width: 1.78, wheelbase: 2.42, wheelR: 0.34, wheelW: 0.24,
    hoodH: 0.84, beltH: 0.90, roofH: 1.30, cabinZ0: -0.58, cabinZ1: 1.30, cabinW: 0.69,
    nose: 0.72, tail: 0.86, round: 0.62, chromeBumper: false, roundel: 41, spoke: 'five',
    spoiler: 'ducktail', stripes: true,
    stats: { top: 226, accel: 84, grip: 85 },
    engine: { pitch: 1.12, cyl: 6, rasp: 0.55 }
  },
  {
    id: 'aventin', name: 'Aventin V8', era: '1974', cls: 'Transaxle Coupé',
    desc: 'Front-engine, rear-gearbox grand tourer. Long-legged and beautifully balanced.',
    color: 0xb9c0c4, accent: 0x8d2222, style: 'coupe',
    length: 4.42, width: 1.84, wheelbase: 2.56, wheelR: 0.35, wheelW: 0.24,
    hoodH: 0.88, beltH: 0.92, roofH: 1.28, cabinZ0: -0.48, cabinZ1: 1.05, cabinW: 0.72,
    nose: 0.76, tail: 0.88, round: 0.58, chromeBumper: true, roundel: 5, spoke: 'five',
    stats: { top: 236, accel: 86, grip: 82 },
    engine: { pitch: 0.82, cyl: 8, rasp: 0.68 }
  },
  {
    id: 'mistral', name: 'Mistral Turbo R', era: '1986', cls: 'Whale-tail Turbo',
    desc: 'Flared widebody, ferocious turbo surge and an unmistakable whale tail.',
    color: 0x24528f, accent: 0xd8dce0, style: 'whaletail',
    length: 4.30, width: 1.94, wheelbase: 2.40, wheelR: 0.35, wheelW: 0.27,
    hoodH: 0.80, beltH: 0.88, roofH: 1.28, cabinZ0: -0.55, cabinZ1: 0.92, cabinW: 0.73,
    nose: 0.68, tail: 0.84, round: 0.52, chromeBumper: false, roundel: 9, spoke: 'five',
    spoiler: 'whale', wide: true,
    stats: { top: 248, accel: 92, grip: 88 },
    engine: { pitch: 0.94, cyl: 6, rasp: 0.78, turbo: true }
  },
  {
    id: 'tempete', name: 'Tempête Quattro', era: '1993', cls: 'AWD Supercar',
    desc: 'All-wheel drive traction and a howling flat-six. Effortlessly fast everywhere.',
    color: 0xe3b92c, accent: 0x191d24, style: 'supercar',
    length: 4.26, width: 1.96, wheelbase: 2.42, wheelR: 0.35, wheelW: 0.28,
    hoodH: 0.76, beltH: 0.86, roofH: 1.24, cabinZ0: -0.62, cabinZ1: 0.86, cabinW: 0.74,
    nose: 0.62, tail: 0.84, round: 0.48, chromeBumper: false, roundel: 3, spoke: 'five',
    spoiler: 'wing', wide: true,
    stats: { top: 256, accel: 95, grip: 96 },
    engine: { pitch: 1.05, cyl: 6, rasp: 0.72, turbo: true }
  },
  {
    id: 'corsair', name: 'Corsair 2000', era: '1998', cls: 'Modern Classic',
    desc: 'Refined front-engine GT blending supple ride with precise, modern steering.',
    color: 0x1f5744, accent: 0xd9cba7, style: 'coupe',
    length: 4.36, width: 1.88, wheelbase: 2.50, wheelR: 0.35, wheelW: 0.25,
    hoodH: 0.86, beltH: 0.92, roofH: 1.32, cabinZ0: -0.58, cabinZ1: 1.06, cabinW: 0.72,
    nose: 0.72, tail: 0.88, round: 0.60, chromeBumper: false, roundel: 17, spoke: 'five',
    stats: { top: 242, accel: 89, grip: 91 },
    engine: { pitch: 0.90, cyl: 8, rasp: 0.52 }
  }
];

const matCache = {};
function paintMat(hex) {
  const k = 'p' + hex;
  if (!matCache[k]) matCache[k] = new THREE.MeshPhongMaterial({ color: hex, shininess: 95, specular: 0x6b6b6b, side: THREE.DoubleSide });
  return matCache[k];
}
function chromeMat() {
  if (!matCache.chrome) matCache.chrome = new THREE.MeshPhongMaterial({ color: 0xd9dee3, specular: 0xffffff, shininess: 150 });
  return matCache.chrome;
}
function darkMat() {
  if (!matCache.dark) matCache.dark = new THREE.MeshLambertMaterial({ color: 0x202327, side: THREE.DoubleSide });
  return matCache.dark;
}
function glassMat() {
  if (!matCache.glass) matCache.glass = new THREE.MeshPhongMaterial({
    color: 0x243c4d, specular: 0xaad4ef, shininess: 140, transparent: true, opacity: 0.76, side: THREE.DoubleSide
  });
  return matCache.glass;
}
function rubberMat() {
  if (!matCache.rubber) matCache.rubber = new THREE.MeshLambertMaterial({ color: 0x1b1d20 });
  return matCache.rubber;
}
function rimMat() {
  if (!matCache.rim) matCache.rim = new THREE.MeshPhongMaterial({ color: 0xd4d7dc, specular: 0xffffff, shininess: 110 });
  return matCache.rim;
}

function archY(z, wheelZ, R) {
  const dz = z - wheelZ;
  if (Math.abs(dz) > R) return 0.30;
  return 0.33 + Math.sqrt(Math.max(0, R * R - dz * dz));
}

function bodyTop(s, z) {
  const L = s.length, front = -L / 2, rear = L / 2;
  const f = (z - front) / L;
  const t = Math.max(0, Math.min(1, f));
  let h;
  if (s.style === 'roadster') {
    h = s.hoodH * (0.82 + 0.18 * Math.sin(Math.min(1, t / 0.45) * Math.PI / 2));
    if (t > 0.40 && t < 0.78) h = 0.76;
    else if (t >= 0.78) h = s.tail * (1 - Math.pow((t - 0.78) / 0.22, 2) * 0.12);
  } else {
    const hoodEnd = (s.cabinZ0 - front) / L;
    if (t < hoodEnd) {
      h = s.nose + (s.hoodH - s.nose) * Math.pow(t / Math.max(0.01, hoodEnd), 0.65);
    } else {
      h = s.hoodH + (s.beltH - s.hoodH) * Math.min(1, (t - hoodEnd) * 3);
      if (t > 0.86) h -= (t - 0.86) / 0.14 * (s.beltH - s.tail);
    }
  }
  return h;
}

function bodyHalfW(s, z) {
  const L = s.length, t = (z + L / 2) / L;
  const base = s.width / 2;
  let w = base * (0.83 + 0.17 * Math.sin(Math.pow(Math.max(0, Math.min(1, t)), 0.7) * Math.PI));
  const fw = -s.wheelbase / 2, rw = s.wheelbase / 2;
  const flare = s.wide ? 0.12 : 0.06;
  for (const wz of [fw, rw]) {
    const d = (z - wz) / 0.56;
    if (Math.abs(d) < 1) w += flare * Math.cos(d * Math.PI / 2);
  }
  return w;
}

function makeBodyLoft(s) {
  const stations = 34, ring = 16;
  const L = s.length, front = -L / 2;
  const wheelZ = [-s.wheelbase / 2, s.wheelbase / 2];
  const pos = [], uv = [], idx = [];
  const p = 1 / (0.55 + s.round * 0.6); // superellipse exponent
  for (let i = 0; i <= stations; i++) {
    const z = front + (i / stations) * L;
    const t = i / stations;
    const hw = bodyHalfW(s, z);
    const top = bodyTop(s, z);
    let bottom = 0.30;
    for (const wz of wheelZ) bottom = Math.max(bottom, archY(z, wz, s.wheelR + 0.085));
    // closed cross-section: flat-ish floor + rounded sides + crowned top
    for (let j = 0; j < ring; j++) {
      const a = (j / ring) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.55 + (1 - s.round) * 0.25);
      const sy = Math.sign(sa) * Math.pow(Math.abs(sa), 0.55 + (1 - s.round) * 0.35);
      const x = hw * sx;
      let y;
      if (sa >= 0) y = (bottom + top) * 0.5 + (top - bottom) * 0.5 * sy;
      else y = bottom + (0.28 - bottom) * (1 + sy);
      // slightly tuck underside in
      const x2 = sa < -0.3 ? x * 0.88 : x;
      pos.push(x2, y, z);
      uv.push(j / ring, t * 3);
    }
    if (i < stations) {
      const a = i * ring, b = (i + 1) * ring;
      for (let j = 0; j < ring; j++) {
        const k = (j + 1) % ring;
        idx.push(a + j, b + j, a + k, a + k, b + j, b + k);
      }
    }
  }
  // cap nose and tail
  const capFront = pos.length / 3;
  pos.push(0, (0.34 + s.nose) / 2, front); uv.push(0.5, 0);
  const capRear = pos.length / 3;
  pos.push(0, (0.34 + s.tail) / 2, L / 2); uv.push(0.5, 1);
  for (let j = 0; j < ring; j++) {
    const k = (j + 1) % ring;
    idx.push(capFront, k, j);
    const r0 = stations * ring;
    idx.push(capRear, r0 + j, r0 + k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function makeCabin(s, paint) {
  const g = new THREE.Group();
  const z0 = s.cabinZ0, z1 = s.cabinZ1;
  const w = s.cabinW, belt = s.beltH + 0.01, roof = s.roofH;
  const frontSlope = s.style === 'supercar' ? 0.62 : 0.48;
  const rw = w * (s.style === 'ducktail' ? 0.94 : 0.88);
  // Complete closed glass greenhouse (no holes); roof & pillars are overlaid in paint
  const vertices = new Float32Array([
    -w, belt, z0,  w, belt, z0,  -rw, roof, z0 + frontSlope,  rw, roof, z0 + frontSlope,
    -w, belt, z1,  w, belt, z1,  -rw, roof, z1 - 0.32,        rw, roof, z1 - 0.32
  ]);
  const indices = [
    0, 1, 2, 2, 1, 3,          // windscreen
    4, 6, 5, 5, 6, 7,          // rear window
    0, 2, 4, 2, 6, 4,          // left side
    1, 5, 3, 3, 5, 7,          // right side
    2, 3, 6, 6, 3, 7           // roof (covered by painted roof panel)
  ];
  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  cg.setIndex(indices); cg.computeVertexNormals();
  g.add(new THREE.Mesh(cg, glassMat()));

  // Painted roof panel, slightly proud of glass
  const roofShape = new THREE.BufferGeometry();
  const rz0 = z0 + frontSlope, rz1 = z1 - 0.32;
  const rv = new Float32Array([
    -rw - 0.02, roof + 0.012, rz0,  rw + 0.02, roof + 0.012, rz0,
    -rw - 0.02, roof + 0.022, (rz0 + rz1) / 2,  rw + 0.02, roof + 0.022, (rz0 + rz1) / 2,
    -rw - 0.02, roof + 0.012, rz1,  rw + 0.02, roof + 0.012, rz1
  ]);
  roofShape.setAttribute('position', new THREE.BufferAttribute(rv, 3));
  roofShape.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5]);
  roofShape.computeVertexNormals();
  g.add(new THREE.Mesh(roofShape, paint));

  // A, B, C pillars + chrome window trim
  const beam = (a, b, thick, mat) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const m = new THREE.Mesh(new THREE.BoxGeometry(thick, len, thick), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return m;
  };
  for (const sx of [-1, 1]) {
    g.add(beam(new THREE.Vector3(sx * w, belt, z0), new THREE.Vector3(sx * rw, roof + 0.01, rz0), 0.055, paint));
    g.add(beam(new THREE.Vector3(sx * w, belt, z1), new THREE.Vector3(sx * rw, roof + 0.01, rz1), 0.075, paint));
    if (s.style !== 'rally') {
      const bz = z0 + (z1 - z0) * 0.58;
      g.add(beam(new THREE.Vector3(sx * w, belt, bz), new THREE.Vector3(sx * rw, roof + 0.01, bz - 0.06), 0.05, paint));
    }
    // window sill chrome trim
    g.add(beam(new THREE.Vector3(sx * (w + 0.012), belt + 0.01, z0 + 0.02), new THREE.Vector3(sx * (w + 0.012), belt + 0.01, z1 - 0.02), 0.02, chromeMat()));
  }
  // windscreen & rear glass chrome frames
  g.add(beam(new THREE.Vector3(-w, belt, z0), new THREE.Vector3(w, belt, z0), 0.025, chromeMat()));
  g.add(beam(new THREE.Vector3(-rw, roof, rz0), new THREE.Vector3(rw, roof, rz0), 0.025, chromeMat()));
  g.add(beam(new THREE.Vector3(-w, belt, z1), new THREE.Vector3(w, belt, z1), 0.025, chromeMat()));
  g.add(beam(new THREE.Vector3(-rw, roof, rz1), new THREE.Vector3(rw, roof, rz1), 0.025, chromeMat()));
  return g;
}

function makeWheel(s, side, T) {
  const R = s.wheelR, W = s.wheelW;
  const spin = new THREE.Group();
  const parts = new THREE.Group();
  const lathePts = [
    new THREE.Vector2(0.205, -W * 0.5),
    new THREE.Vector2(R * 0.86, -W * 0.52),
    new THREE.Vector2(R * 0.97, -W * 0.44),
    new THREE.Vector2(R, -W * 0.30),
    new THREE.Vector2(R, W * 0.30),
    new THREE.Vector2(R * 0.97, W * 0.44),
    new THREE.Vector2(R * 0.86, W * 0.52),
    new THREE.Vector2(0.205, W * 0.5),
    new THREE.Vector2(0.205, -W * 0.5)
  ];
  let tg = new THREE.LatheGeometry(lathePts, 12);
  tg.rotateZ(Math.PI / 2);
  parts.add(new THREE.Mesh(tg, rubberMat()));

  // Rim dish
  const rimPts = [
    new THREE.Vector2(0.0, -W * 0.30),
    new THREE.Vector2(0.215, -W * 0.30),
    new THREE.Vector2(0.225, 0),
    new THREE.Vector2(0.215, W * 0.36),
    new THREE.Vector2(0.16, W * 0.40),
    new THREE.Vector2(0.0, W * 0.36)
  ];
  let rg = new THREE.LatheGeometry(rimPts, 12);
  rg.rotateZ(Math.PI / 2);
  parts.add(new THREE.Mesh(rg, rimMat()));

  // Spokes on outer face (outer face is +X for right side, -X for left side)
  const outer = side > 0 ? W * 0.40 : -W * 0.40;
  const count = s.spoke === 'wire' ? 10 : 5;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const thin = s.spoke === 'wire' ? 0.014 : 0.042;
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.17, thin), s.spoke === 'steel' ? darkMat() : chromeMat());
    sp.position.set(outer, Math.cos(a) * 0.105, Math.sin(a) * 0.105);
    sp.rotation.x = -a;
    parts.add(sp);
  }
  // Hub cap
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 12), chromeMat());
  hub.rotation.z = Math.PI / 2;
  hub.position.x = outer + (side > 0 ? 0.012 : -0.012);
  parts.add(hub);
  // Brake disc visible through spokes
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.015, 14), darkMat());
  disc.rotation.z = Math.PI / 2;
  disc.position.x = outer * 0.45;
  parts.add(disc);
  const wb = new Batcher();
  wb.bakeGroup(parts);
  wb.flush(spin);
  return spin;
}

function addLightBar(parent, s, T) {
  const zF = -s.length / 2 + 0.05, zR = s.length / 2 - 0.05;
  const hwF = bodyHalfW(s, zF), hwR = bodyHalfW(s, zR);
  const headMat = new THREE.MeshPhongMaterial({ color: 0xfff4d4, emissive: 0x554c2e, specular: 0xffffff, shininess: 120 });
  const tailMat = new THREE.MeshPhongMaterial({ color: 0xc9231d, emissive: 0x440906, specular: 0xffaaaa, shininess: 80 });
  for (const sx of [-1, 1]) {
    const lx = sx * hwF * (s.style === 'supercar' ? 0.62 : 0.64);
    const ly = Math.min(bodyTop(s, zF) - 0.09, 0.70);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.018, 6, 16), chromeMat());
    bezel.position.set(lx, ly, zF - 0.015);
    parent.add(bezel);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), headMat);
    lens.scale.set(1, 1, 0.45);
    lens.position.set(lx, ly, zF - 0.01);
    parent.add(lens);
    if (s.style === 'rally') {
      const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 10), headMat);
      fog.rotation.x = Math.PI / 2;
      fog.position.set(sx * hwF * 0.38, 0.46, zF - 0.03);
      parent.add(fog);
    }
    const rx = sx * hwR * 0.65;
    const ry = Math.min(bodyTop(s, zR) - 0.10, 0.72);
    const tbez = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.03), chromeMat());
    tbez.position.set(rx, ry, zR + 0.01);
    parent.add(tbez);
    const tlens = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.085, 0.025), tailMat);
    tlens.position.set(rx, ry, zR + 0.028);
    parent.add(tlens);
  }
  return tailMat;
}

function addDetails(g, s, T) {
  const L = s.length, zF = -L / 2, zR = L / 2;
  const hwF = bodyHalfW(s, zF), hwR = bodyHalfW(s, zR);
  const paint = paintMat(s.color), chrome = chromeMat(), dark = darkMat();

  // Front grille + chrome surround
  const grilleW = s.style === 'supercar' ? 0.66 : 0.58;
  const grille = new THREE.Mesh(new THREE.BoxGeometry(grilleW, 0.17, 0.04), dark);
  grille.position.set(0, 0.55, zF - 0.018);
  g.add(grille);
  for (let k = -2; k <= 2; k++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(grilleW * 0.94, 0.012, 0.02), chrome);
    slat.position.set(0, 0.55 + k * 0.03, zF - 0.032);
    g.add(slat);
  }
  const gframe = new THREE.Mesh(new THREE.BoxGeometry(grilleW + 0.05, 0.21, 0.02), chrome);
  gframe.position.set(0, 0.55, zF - 0.01);
  g.add(gframe);
  const innerG = new THREE.Mesh(new THREE.BoxGeometry(grilleW, 0.17, 0.025), dark);
  innerG.position.set(0, 0.55, zF - 0.026);
  g.add(innerG);

  // Bumpers: curved chrome or integrated body-coloured bar
  const bumperMat = s.chromeBumper ? chrome : paint;
  for (const [z, dir] of [[zF, -1], [zR, 1]]) {
    const hw = Math.abs(z - zF) < 0.1 ? hwF : hwR;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.92, 0.10, 0.12), bumperMat);
    bar.position.set(0, 0.43, z + dir * 0.04);
    g.add(bar);
    for (const sx of [-1, 1]) {
      const over = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.26), bumperMat);
      over.position.set(sx * hw * 0.88, 0.43, z - dir * 0.07);
      g.add(over);
    }
  }

  // Mirrors, door seams and handles
  for (const sx of [-1, 1]) {
    const mz = s.cabinZ0 + 0.10;
    const mw = bodyHalfW(s, mz);
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.025, 0.03), chrome);
    stalk.position.set(sx * (mw + 0.04), s.beltH + 0.06, mz);
    g.add(stalk);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.075, 0.10), s.chromeBumper ? chrome : paint);
    housing.position.set(sx * (mw + 0.12), s.beltH + 0.08, mz);
    g.add(housing);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.055, 0.075), chrome);
    glass.position.set(sx * (mw + 0.12) - sx * 0.065, s.beltH + 0.08, mz + 0.02);
    g.add(glass);
    // Door seam line
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.36, 0.012), dark);
    seam.position.set(sx * (mw + 0.003), 0.62, s.cabinZ0 + 0.02);
    g.add(seam);
    const seam2 = seam.clone();
    seam2.position.z = s.cabinZ1 * 0.72;
    g.add(seam2);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.028, 0.13), chrome);
    handle.position.set(sx * (mw + 0.015), s.beltH - 0.12, s.cabinZ1 * 0.45);
    g.add(handle);
  }

  // Exhaust pipes
  for (const sx of [-1, 1]) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.18, 10), chrome);
    ex.rotation.x = Math.PI / 2;
    ex.position.set(sx * 0.42, 0.34, zR + 0.08);
    g.add(ex);
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 10), dark);
    hole.rotation.x = Math.PI / 2;
    hole.position.set(sx * 0.42, 0.34, zR + 0.17);
    g.add(hole);
  }

  // Spoilers
  if (s.spoiler === 'ducktail') {
    const duck = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.055, 0.34), paint);
    duck.position.set(0, bodyTop(s, zR - 0.34) + 0.09, zR - 0.34);
    duck.rotation.x = -0.32;
    g.add(duck);
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.10, 0.32), paint);
      side.position.set(sx * 0.70, bodyTop(s, zR - 0.34) + 0.05, zR - 0.34);
      g.add(side);
    }
  } else if (s.spoiler === 'whale') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.07, 0.40), paint);
    wing.position.set(0, s.beltH + 0.25, zR - 0.30);
    wing.rotation.x = 0.12;
    g.add(wing);
    for (const sx of [-1, 1]) {
      const sup = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.24), paint);
      sup.position.set(sx * 0.66, s.beltH + 0.11, zR - 0.30);
      g.add(sup);
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.42), paint);
      ep.position.set(sx * 0.89, s.beltH + 0.26, zR - 0.30);
      g.add(ep);
    }
  } else if (s.spoiler === 'wing' || s.spoiler === 'rally') {
    const h = s.spoiler === 'rally' ? 0.22 : 0.20;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.055, 0.30), dark);
    wing.position.set(0, s.beltH + h, zR - 0.28);
    wing.rotation.x = 0.10;
    g.add(wing);
    for (const sx of [-1, 1]) {
      const sup = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, 0.12), dark);
      sup.position.set(sx * 0.55, s.beltH + h * 0.5, zR - 0.28);
      g.add(sup);
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.14, 0.30), s.accent ? paintMat(s.accent) : dark);
      ep.position.set(sx * 0.81, s.beltH + h + 0.02, zR - 0.28);
      g.add(ep);
    }
  }

  // Accent racing stripes
  if (s.stripes) {
    for (const sx of [-1, 1]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.012, s.length * 0.80), paintMat(s.accent));
      stripe.position.set(sx * 0.18, bodyTop(s, 0) + 0.006, -0.05);
      stripe.rotation.x = 0.015;
      g.add(stripe);
    }
  }

  // Racing roundels on doors
  if (T.roundel && s.roundel) {
    const numberCanvas = document.createElement('canvas');
    numberCanvas.width = 128; numberCanvas.height = 128;
    const nc = numberCanvas.getContext('2d');
    nc.drawImage(T.roundel.image, 0, 0);
    nc.fillStyle = '#18283c';
    nc.font = 'bold 62px Georgia, serif';
    nc.textAlign = 'center'; nc.textBaseline = 'middle';
    nc.fillText(String(s.roundel), 64, 68);
    const rtex = new THREE.CanvasTexture(numberCanvas);
    rtex.colorSpace = THREE.SRGBColorSpace;
    const rmat = new THREE.MeshBasicMaterial({ map: rtex, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    for (const sx of [-1, 1]) {
      const z = 0.12, mw = bodyHalfW(s, z);
      const disc = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.44), rmat);
      disc.position.set(sx * (mw + 0.012), 0.68, z);
      disc.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      g.add(disc);
    }
  }

  // Badge plate on nose
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.02), chrome);
  badge.position.set(0, 0.66, zF - 0.03);
  g.add(badge);
}

function makeRoadsterInterior(g, s) {
  const paint = paintMat(s.color), dark = darkMat(), chrome = chromeMat();
  const w = s.cabinW, z0 = s.cabinZ0, z1 = s.cabinZ1;
  // Interior tub floor & dashboard
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w * 1.9, 0.04, z1 - z0), dark);
  floor.position.set(0, 0.56, (z0 + z1) / 2);
  g.add(floor);
  const dash = new THREE.Mesh(new THREE.BoxGeometry(w * 1.9, 0.14, 0.16), paint);
  dash.position.set(0, 0.78, z0 + 0.12);
  g.add(dash);
  for (const sx of [-1, 1]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.48), new THREE.MeshLambertMaterial({ color: 0x6d4832 }));
    seat.position.set(sx * 0.34, 0.62, 0.12);
    g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.48, 0.11), new THREE.MeshLambertMaterial({ color: 0x6d4832 }));
    back.position.set(sx * 0.34, 0.86, 0.36);
    back.rotation.x = -0.16;
    g.add(back);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.09), new THREE.MeshLambertMaterial({ color: 0x6d4832 }));
    head.position.set(sx * 0.34, 1.13, 0.40);
    g.add(head);
    // roll hoop
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 6, 12, Math.PI), chrome);
    hoop.position.set(sx * 0.34, 0.90, 0.50);
    g.add(hoop);
  }
  // Steering wheel
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 6, 14), dark);
  sw.position.set(-0.34, 0.86, z0 + 0.28);
  sw.rotation.x = 0.42;
  g.add(sw);
  // Windscreen glass + chrome frame
  const ws = new THREE.Mesh(new THREE.BoxGeometry(w * 1.86, 0.30, 0.014), glassMat());
  ws.position.set(0, 0.96, z0 + 0.04);
  ws.rotation.x = -0.30;
  g.add(ws);
  const topFrame = new THREE.Mesh(new THREE.BoxGeometry(w * 1.90, 0.026, 0.026), chrome);
  topFrame.position.set(0, 1.10, z0 - 0.01);
  g.add(topFrame);
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.32, 0.026), chrome);
    post.position.set(sx * w * 0.92, 0.96, z0 + 0.04);
    post.rotation.x = -0.30;
    g.add(post);
  }
  // Tonneau cover behind cockpit
  const tonneau = new THREE.Mesh(new THREE.BoxGeometry(w * 1.96, 0.06, 0.36), paint);
  tonneau.position.set(0, 0.79, z1 - 0.10);
  g.add(tonneau);
}

export function createCarMesh(spec, T, lowfx = false) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  const paint = paintMat(spec.color);
  body.add(new THREE.Mesh(makeBodyLoft(spec), paint));
  if (spec.style === 'roadster') makeRoadsterInterior(body, spec);
  else body.add(makeCabin(spec, paint));

  const tailMat = addLightBar(body, spec, T);
  addDetails(body, spec, T);

  // Wheel wells (dark liners) + flared arch lips + wheels
  const wheels = [], steerPivots = [];
  const fz = -spec.wheelbase / 2, rz = spec.wheelbase / 2;
  for (const wz of [fz, rz]) {
    for (const sx of [-1, 1]) {
      const trackX = sx * (bodyHalfW(spec, wz) - spec.wheelW * 0.35);
      const liner = new THREE.Mesh(new THREE.CylinderGeometry(spec.wheelR + 0.085, spec.wheelR + 0.085, spec.wheelW + 0.08, 12, 1, false, 0, Math.PI), darkMat());
      liner.rotation.z = Math.PI / 2;
      liner.position.set(trackX, spec.wheelR + 0.02, wz);
      body.add(liner);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(spec.wheelR + 0.095, 0.035, 6, 14, Math.PI), paint);
      lip.rotation.y = Math.PI / 2;
      lip.position.set(sx * (bodyHalfW(spec, wz) - 0.01), spec.wheelR + 0.02, wz);
      body.add(lip);
      const pivot = new THREE.Group();
      pivot.position.set(trackX, spec.wheelR, wz);
      const spin = makeWheel(spec, sx, T);
      pivot.add(spin);
      g.add(pivot);
      wheels.push(spin);
      if (wz === fz) steerPivots.push(pivot);
    }
  }
  const batch = new Batcher();
  batch.bakeGroup(body);
  batch.flush(g);

  const shGeo = new THREE.CircleGeometry(spec.length * 0.56, 16);
  shGeo.rotateX(-Math.PI / 2);
  shGeo.scale(0.52, 1, 1);
  const sh = new THREE.Mesh(shGeo, new THREE.MeshBasicMaterial({ color: 0x111a12, transparent: true, opacity: 0.34, depthWrite: false }));
  sh.position.y = 0.04;
  g.add(sh);

  g.userData = { wheels, steerPivots, tailMat, spec, shadow: sh };
  return g;
}
