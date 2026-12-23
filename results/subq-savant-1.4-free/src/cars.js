import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp } from './util.js';

const SHARED = {
  chrome: new THREE.MeshStandardMaterial({ color: 0xd7dee0, metalness: 0.9, roughness: 0.18 }),
  darkChrome: new THREE.MeshStandardMaterial({ color: 0x7d8486, metalness: 0.85, roughness: 0.34 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x9db7c0, metalness: 0.4, roughness: 0.06, transparent: true, opacity: 0.5, side: THREE.DoubleSide }),
  glassDark: new THREE.MeshStandardMaterial({ color: 0x2a363a, metalness: 0.5, roughness: 0.12, transparent: true, opacity: 0.82, side: THREE.DoubleSide }),
  trim: new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.6, metalness: 0.2 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.94 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xb9bcbe, metalness: 0.9, roughness: 0.3 }),
  rimGold: new THREE.MeshStandardMaterial({ color: 0xb08b46, metalness: 0.9, roughness: 0.32 }),
  head: new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffe9b0, emissiveIntensity: 0.85, roughness: 0.08, metalness: 0.3 }),
  tail: new THREE.MeshStandardMaterial({ color: 0x8d140c, emissive: 0x6e0d07, emissiveIntensity: 0.9, roughness: 0.3 }),
  amber: new THREE.MeshStandardMaterial({ color: 0xd98b22, emissive: 0x8a4d08, emissiveIntensity: 0.6, roughness: 0.3 }),
  well: new THREE.MeshStandardMaterial({ color: 0x0c0e10, roughness: 1 }),
  straw: new THREE.MeshStandardMaterial({ color: 0xc9a95c, roughness: 0.95 }),
};

function paint(hex) {
  return new THREE.MeshStandardMaterial({ color: hex, metalness: 0.25, roughness: 0.38 });
}

function loftGeo(sections, segs = 16, cap = true) {
  const pos = [], idx = [];
  for (const s of sections) {
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const c = Math.cos(a), sn = Math.sin(a);
      const n = s.n || 2.7;
      const px = Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * (s.w / 2);
      const py = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n) * (s.h / 2);
      pos.push(px, s.y + py, s.z);
    }
  }
  for (let r = 0; r < sections.length - 1; r++) {
    for (let i = 0; i < segs; i++) {
      const a = r * segs + i, b = r * segs + ((i + 1) % segs);
      const c = (r + 1) * segs + i, d = (r + 1) * segs + ((i + 1) % segs);
      idx.push(a, b, c, b, d, c);
    }
  }
  if (cap) {
    const first = sections[0], last = sections[sections.length - 1];
    const ci0 = pos.length / 3; pos.push(0, first.y, first.z);
    const ci1 = ci0 + 1; pos.push(0, last.y, last.z);
    for (let i = 0; i < segs; i++) {
      idx.push(ci0, (i + 1) % segs, i);
      const base = (sections.length - 1) * segs;
      idx.push(ci1, base + i, base + ((i + 1) % segs));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

function makeWheel(r, width, rimMat, spokes = 5) {
  const wheel = new THREE.Group();
  const spin = new THREE.Group();
  const tyreGeo = new THREE.CylinderGeometry(r, r, width, 18, 1);
  tyreGeo.rotateZ(Math.PI / 2);
  spin.add(new THREE.Mesh(tyreGeo, SHARED.rubber));
  const shoulder = new THREE.TorusGeometry(r * 0.92, width * 0.16, 8, 18);
  shoulder.rotateY(Math.PI / 2);
  const s1 = new THREE.Mesh(shoulder, SHARED.rubber); s1.position.x = width * 0.34; spin.add(s1);
  const s2 = s1.clone(); s2.position.x = -width * 0.34; spin.add(s2);
  const rimGeo = new THREE.CylinderGeometry(r * 0.6, r * 0.6, width * 1.02, 16);
  rimGeo.rotateZ(Math.PI / 2);
  spin.add(new THREE.Mesh(rimGeo, rimMat));
  const lip = new THREE.TorusGeometry(r * 0.61, 0.022, 6, 18);
  lip.rotateY(Math.PI / 2); lip.translate(width * 0.5, 0, 0);
  spin.add(new THREE.Mesh(lip, rimMat));
  const hub = new THREE.CylinderGeometry(r * 0.13, r * 0.13, width * 1.1, 10);
  hub.rotateZ(Math.PI / 2); spin.add(new THREE.Mesh(hub, SHARED.chrome));
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const sp = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, r * 0.56, 0.035), rimMat);
    sp.position.set(0, Math.cos(a) * r * 0.28, Math.sin(a) * r * 0.28);
    sp.rotation.x = a;
    spin.add(sp);
  }
  mergeByMaterial(spin);
  wheel.add(spin);
  return { wheel, spin };
}

function roundelTexture(num, bg = '#efe7d2', ink = '#1b2b22') {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(64, 64, 60, 0, 7); ctx.fill();
  ctx.strokeStyle = ink; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(64, 64, 55, 0, 7); ctx.stroke();
  ctx.fillStyle = ink; ctx.font = 'bold 64px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(num), 64, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export const CAR_DEFS = [
  {
    id: 'aigle', name: 'Aigle 1600', year: 1959, tag: 'Rounded coupé', maker: 'Aigle',
    shape: 'round', paint: 0xe6d9bc, accent: 0x8c2f24, interior: 0x7a3a2a, roof: 'closed',
    dims: { L: 4.05, W: 1.66, H: 1.28, wheelbase: 2.4, track: 1.36, wheelR: 0.32 },
    stats: { top: 188, accel: 6.8, grip: 7.6 }, drive: 'RWD', mass: 940,
    desc: 'The genteel opener: a rounded 1950s coupé with a torquey four-pot. Forgiving, talkative, and happiest sweeping through hedgerows.'
  },
  {
    id: 'mistral', name: 'Mistral Barchetta', year: 1962, tag: 'Open roadster', maker: 'Mistral',
    shape: 'roadster', paint: 0x1f4a33, accent: 0xc9a15a, interior: 0xa8754a, roof: 'open',
    dims: { L: 3.82, W: 1.58, H: 1.06, wheelbase: 2.28, track: 1.3, wheelR: 0.31 },
    stats: { top: 198, accel: 8.0, grip: 8.1 }, drive: 'RWD', mass: 830,
    desc: 'No roof, no radio, no regrets. The barchetta trades weight for wind, with razor steering and a spine-tingling exhaust note.'
  },
  {
    id: 'renard', name: 'Renard Rallye', year: 1971, tag: 'Rally special', maker: 'Renard',
    shape: 'rally', paint: 0xd8a327, accent: 0x20242a, interior: 0x25272b, roof: 'closed',
    dims: { L: 3.94, W: 1.72, H: 1.36, wheelbase: 2.34, track: 1.42, wheelR: 0.34 },
    stats: { top: 204, accel: 8.7, grip: 9.1 }, drive: 'AWD', mass: 1080,
    desc: 'A homologation rally weapon: short gears, lamp pod blazing and grip for days. Point it at a muddy lane and it simply digs in.'
  },
  {
    id: 'pelerin', name: 'Pélerin 3.0 RS', year: 1973, tag: 'Ducktail special', maker: 'Pélerin',
    shape: 'duck', paint: 0xf0ece0, accent: 0x1f3d7a, interior: 0x1b1d20, roof: 'closed',
    dims: { L: 4.12, W: 1.78, H: 1.22, wheelbase: 2.42, track: 1.48, wheelR: 0.33 },
    stats: { top: 226, accel: 9.5, grip: 8.5 }, drive: 'RWD', mass: 1030,
    desc: 'The homologation hero. Light, nervous and rewardingly snappy, with a ducktail pinned to its rump and a flat-six howl.'
  },
  {
    id: 'vautour', name: 'Vautour Turbo', year: 1979, tag: 'Whale-tail widebody', maker: 'Vautour',
    shape: 'whale', paint: 0xb2261e, accent: 0x15171a, interior: 0x1a1b1e, roof: 'closed',
    dims: { L: 4.3, W: 1.94, H: 1.26, wheelbase: 2.48, track: 1.62, wheelR: 0.35 },
    stats: { top: 246, accel: 10.3, grip: 8.1 }, drive: 'RWD', mass: 1210,
    desc: 'Wide hips, a whale tail and a turbo that arrives like a thunderclap. The fastest thing here in a straight line — and the most demanding out of one.'
  },
  {
    id: 'grifon', name: 'Grifon Quattro', year: 1991, tag: 'AWD supercar', maker: 'Grifon',
    shape: 'wedge', paint: 0x8d9aa6, accent: 0x24282e, interior: 0x2a2724, roof: 'closed',
    dims: { L: 4.26, W: 1.86, H: 1.15, wheelbase: 2.46, track: 1.56, wheelR: 0.34 },
    stats: { top: 258, accel: 10.9, grip: 9.7 }, drive: 'AWD', mass: 1360,
    desc: 'The modern classic: a techno-loaded AWD supercar with heroic grip and a broad, effortless powerband. Heavy, but almost unshakeable.'
  },
];

function bodySections(cfg) {
  const { L, W, H } = cfg.dims;
  const hl = L / 2;
  const base = [
    { z: -hl, w: 0.7 * W, h: 0.42 * H, y: 0.4 * H },
    { z: -hl * 0.82, w: 0.9 * W, h: 0.55 * H, y: 0.42 * H },
    { z: -hl * 0.5, w: 0.98 * W, h: 0.62 * H, y: 0.45 * H },
    { z: -hl * 0.1, w: 1.0 * W, h: 0.66 * H, y: 0.46 * H },
    { z: hl * 0.3, w: 0.92 * W, h: 0.58 * H, y: 0.44 * H },
    { z: hl * 0.66, w: 0.82 * W, h: 0.46 * H, y: 0.42 * H },
    { z: hl * 0.88, w: 0.72 * W, h: 0.36 * H, y: 0.4 * H },
    { z: hl, w: 0.62 * W, h: 0.3 * H, y: 0.38 * H },
  ];
  const s = cfg.shape;
  if (s === 'wedge') {
    base[0].y = 0.5 * H; base[0].h = 0.5 * H;
    base[1].w = 0.98 * W; base[2].w = 1.0 * W;
    base[4].h = 0.42 * H; base[4].y = 0.4 * H;
    base[5].h = 0.3 * H; base[5].y = 0.36 * H;
    base[6].h = 0.24 * H; base[6].y = 0.34 * H;
    base[7].h = 0.2 * H; base[7].y = 0.32 * H;
    base.forEach(b => b.n = 3.4);
  } else if (s === 'round') {
    base.forEach(b => { b.n = 2.3; b.y *= 0.92; });
  } else if (s === 'roadster') {
    base.forEach(b => { b.n = 2.4; });
    base[3].h = 0.5 * H; base[3].y = 0.4 * H;
    base[4].h = 0.42 * H; base[4].y = 0.38 * H;
  } else if (s === 'rally') {
    base.forEach(b => { b.n = 2.9; b.y += 0.03; });
    base[0].h = 0.5 * H;
  } else if (s === 'duck' || s === 'whale') {
    base.forEach(b => { b.n = 2.5; });
    base[1].w = 0.98 * W; base[2].w = 1.03 * W; base[3].w = 1.02 * W;
    base[0].w = 0.8 * W;
  }
  return base;
}

function cabinSections(cfg) {
  const { L, W, H } = cfg.dims;
  const hl = L / 2;
  const s = cfg.shape;
  let z0 = -hl * 0.42, z1 = hl * 0.2, w = W * 0.74, h = H * 0.36, y = H * 0.82;
  if (s === 'wedge') { z0 = -hl * 0.46; z1 = hl * 0.12; h = H * 0.42; y = H * 0.72; w = W * 0.76; }
  if (s === 'duck' || s === 'whale') { z0 = -hl * 0.4; z1 = hl * 0.14; h = H * 0.34; y = H * 0.8; }
  if (s === 'rally') { z0 = -hl * 0.36; z1 = hl * 0.16; h = H * 0.36; y = H * 0.84; }
  return [
    { z: z0 - 0.12, w: w * 0.7, h: h * 0.4, y: y - h * 0.2, n: 2.4 },
    { z: z0 + 0.14, w: w * 0.94, h: h * 0.86, y, n: 2.4 },
    { z: (z0 + z1) / 2, w: w, h, y: y + h * 0.06, n: 2.5 },
    { z: z1 - 0.16, w: w * 0.94, h: h * 0.88, y, n: 2.4 },
    { z: z1 + 0.1, w: w * 0.66, h: h * 0.36, y: y - h * 0.24, n: 2.3 },
  ];
}

export function createCar(def, opts = {}) {
  const cfg = { ...def, dims: { ...def.dims }, stats: { ...def.stats } };
  if (opts.paint) cfg.paint = opts.paint;
  if (opts.number) cfg.number = opts.number;
  const group = new THREE.Group();
  group.name = cfg.name;
  const body = new THREE.Group();
  group.add(body);
  const paintMat = paint(cfg.paint);
  const accentMat = paint(cfg.accent);
  const interiorMat = new THREE.MeshStandardMaterial({ color: cfg.interior, roughness: 0.85 });
  const { L, W, H, wheelbase, track, wheelR } = cfg.dims;

  const hull = new THREE.Mesh(loftGeo(bodySections(cfg), 18), paintMat);
  body.add(hull);

  const lower = new THREE.Mesh(loftGeo([
    { z: -L * 0.48, w: W * 0.8, h: 0.22, y: 0.28, n: 3 },
    { z: -L * 0.1, w: W * 0.94, h: 0.24, y: 0.27, n: 3 },
    { z: L * 0.34, w: W * 0.9, h: 0.22, y: 0.27, n: 3 },
    { z: L * 0.49, w: W * 0.8, h: 0.18, y: 0.3, n: 3 },
  ], 14), cfg.shape === 'rally' ? SHARED.trim : paintMat);
  lower.position.y = 0.06;
  body.add(lower);

  if (cfg.roof === 'closed') {
    const cab = new THREE.Mesh(loftGeo(cabinSections(cfg), 16), paintMat);
    body.add(cab);
    const cw = W * 0.78;
    const sideGlassGeo = new THREE.BoxGeometry(0.012, H * 0.19, L * 0.2);
    for (const side of [-1, 1]) {
      const g = new THREE.Mesh(sideGlassGeo, SHARED.glassDark);
      g.position.set(side * cw * 0.5, H * 0.8, -L * 0.06);
      g.rotation.z = side * 0.06;
      body.add(g);
      const frame = box(0.02, H * 0.22, L * 0.23, SHARED.trim, side * cw * 0.5 - side * 0.008, H * 0.8, -L * 0.06);
      body.add(frame);
      g.renderOrder = 1;
    }
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(cw * 0.82, H * 0.3), SHARED.glass);
    ws.position.set(0, H * 0.86, L * 0.135);
    ws.rotation.x = -0.9;
    body.add(ws);
    const wsFrame = box(cw * 0.9, 0.025, 0.03, SHARED.trim, 0, H * 0.92, L * 0.12);
    body.add(wsFrame);
    const rw = new THREE.Mesh(new THREE.PlaneGeometry(cw * 0.74, H * 0.24), SHARED.glass);
    rw.position.set(0, H * 0.85, -L * 0.26);
    rw.rotation.x = 0.95;
    body.add(rw);
    const roofLine = box(cw * 0.94, 0.022, 0.02, SHARED.trim, 0, H * 0.955, L * 0.02);
    body.add(roofLine);
  } else {
    const cockpit = box(W * 0.6, 0.1, L * 0.24, SHARED.trim, 0, H * 0.52, -L * 0.06);
    body.add(cockpit);
    for (const side of [-1, 1]) {
      const seat = box(0.32, 0.1, 0.34, interiorMat, side * W * 0.17, H * 0.58, -L * 0.08);
      body.add(seat);
      const back = box(0.32, 0.3, 0.08, interiorMat, side * W * 0.17, H * 0.72, -L * 0.13);
      back.rotation.x = -0.15;
      body.add(back);
    }
    const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.02, 6, 14), SHARED.trim);
    wheelRing.position.set(-W * 0.18, H * 0.64, L * 0.02);
    wheelRing.rotation.x = 1.2;
    body.add(wheelRing);
    const wsGlass = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.56, 0.2), SHARED.glass);
    wsGlass.position.set(0, H * 0.63, L * 0.11);
    wsGlass.rotation.x = -0.5;
    body.add(wsGlass);
    const wsFrame = box(W * 0.58, 0.02, 0.02, SHARED.chrome, 0, H * 0.72, L * 0.095);
    body.add(wsFrame);
    const tonneau = box(W * 0.58, 0.03, L * 0.2, interiorMat, 0, H * 0.53, -L * 0.28);
    body.add(tonneau);
  }

  const axleZ = wheelbase / 2;
  const archR = wheelR + 0.1;
  for (const [sx, sz, front] of [[-1, 1, true], [1, 1, true], [-1, -1, false], [1, -1, false]]) {
    const wheelX = sx * track / 2;
    const wheelZ = sz * axleZ;
    const well = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 1.02, wheelR * 1.02, W * 0.5, 12, 1, true, 0, Math.PI), SHARED.well);
    well.rotation.z = Math.PI / 2;
    well.rotation.y = Math.PI / 2;
    well.position.set(0, wheelR, wheelZ);
    body.add(well);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(archR, cfg.shape === 'whale' || cfg.shape === 'rally' ? 0.07 : 0.045, 6, 14, Math.PI), paintMat);
    arch.rotation.y = Math.PI / 2;
    arch.position.set(sx * (W / 2 - 0.03), wheelR, wheelZ);
    body.add(arch);
  }

  const wheels = [];
  for (const [sx, sz, front] of [[-1, 1, true], [1, 1, true], [-1, -1, false], [1, -1, false]]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * track / 2, wheelR, sz * axleZ);
    const { wheel, spin } = makeWheel(wheelR, cfg.shape === 'rally' || cfg.shape === 'whale' ? 0.26 : 0.22, cfg.shape === 'vautour' ? SHARED.rimGold : SHARED.rim, cfg.shape === 'round' ? 6 : 5);
    pivot.add(wheel);
    group.add(pivot);
    wheels.push({ pivot, spin, front, radius: wheelR });
  }

  const frontZ = L / 2 - 0.04;
  const rearZ = -L / 2 + 0.04;
  const bumperGeo = new THREE.CapsuleGeometry(0.055, W * 0.8, 4, 10);
  bumperGeo.rotateZ(Math.PI / 2);
  const fb = new THREE.Mesh(bumperGeo, SHARED.chrome); fb.position.set(0, 0.34, frontZ + 0.02); body.add(fb);
  const rb = new THREE.Mesh(bumperGeo, SHARED.chrome); rb.position.set(0, 0.34, rearZ - 0.02); body.add(rb);

  const grille = box(W * 0.42, 0.13, 0.05, SHARED.trim, 0, 0.44, frontZ + 0.035);
  body.add(grille);
  for (let i = -2; i <= 2; i++) body.add(box(0.015, 0.11, 0.02, SHARED.chrome, i * W * 0.07, 0.44, frontZ + 0.06));

  for (const side of [-1, 1]) {
    const lampGeo = new THREE.CylinderGeometry(0.082, 0.09, 0.07, 14);
    lampGeo.rotateX(Math.PI / 2);
    const lamp = new THREE.Mesh(lampGeo, SHARED.head);
    lamp.position.set(side * W * 0.33, H * 0.52, frontZ - 0.02);
    body.add(lamp);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.012, 5, 14), SHARED.chrome);
    ring.position.copy(lamp.position); ring.position.z += 0.04;
    body.add(ring);
    body.add(box(0.14, 0.07, 0.04, SHARED.tail, side * W * 0.32, H * 0.5, rearZ + 0.01));
    body.add(box(0.05, 0.06, 0.045, SHARED.amber, side * W * 0.18, H * 0.46, rearZ + 0.01));
    const mirror = box(0.1, 0.05, 0.06, SHARED.chrome, side * (W / 2 + 0.06), H * 0.72, L * 0.18);
    body.add(mirror);
    const stalk = box(0.02, 0.02, 0.1, SHARED.darkChrome, side * (W / 2 + 0.03), H * 0.7, L * 0.18);
    body.add(stalk);
    const doorLine = box(0.005, H * 0.3, 0.008, SHARED.trim, side * (W / 2 + 0.002), H * 0.6, -L * 0.02);
    body.add(doorLine);
    body.add(box(0.02, 0.025, 0.12, SHARED.chrome, side * (W / 2 + 0.008), H * 0.66, -L * 0.13));
    const exhGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.16, 8);
    exhGeo.rotateX(Math.PI / 2);
    const exh = new THREE.Mesh(exhGeo, SHARED.darkChrome);
    exh.position.set(side * W * 0.16, 0.22, rearZ - 0.04);
    body.add(exh);
  }

  if (cfg.shape === 'duck') {
    const duck = box(W * 0.72, 0.06, 0.34, paintMat, 0, H * 0.66, rearZ + 0.05);
    duck.rotation.x = 0.24;
    body.add(duck);
  }
  if (cfg.shape === 'whale') {
    const wing = box(W * 0.94, 0.05, 0.42, SHARED.trim, 0, H * 0.86, rearZ + 0.12);
    body.add(wing);
    body.add(box(W * 0.9, 0.03, 0.08, SHARED.rubber, 0, H * 0.88, rearZ + 0.31));
    body.add(box(0.06, 0.16, 0.3, SHARED.trim, -W * 0.3, H * 0.76, rearZ + 0.12));
    body.add(box(0.06, 0.16, 0.3, SHARED.trim, W * 0.3, H * 0.76, rearZ + 0.12));
  }
  if (cfg.shape === 'wedge') {
    const wing = box(W * 0.84, 0.04, 0.24, accentMat, 0, H * 0.78, rearZ + 0.08);
    wing.rotation.x = -0.12;
    body.add(wing);
    body.add(box(0.05, 0.14, 0.22, SHARED.trim, -W * 0.26, H * 0.7, rearZ + 0.08));
    body.add(box(0.05, 0.14, 0.22, SHARED.trim, W * 0.26, H * 0.7, rearZ + 0.08));
    const lip = box(W * 0.9, 0.05, 0.3, accentMat, 0, 0.3, frontZ + 0.02);
    body.add(lip);
  }
  if (cfg.shape === 'rally') {
    const pod = box(W * 0.5, 0.05, 0.1, SHARED.trim, 0, H * 0.62, L * 0.3);
    body.add(pod);
    for (let i = -1; i <= 1; i++) {
      const lampGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.06, 12);
      lampGeo.rotateX(Math.PI / 2);
      const lamp = new THREE.Mesh(lampGeo, SHARED.head);
      lamp.position.set(i * W * 0.16, H * 0.63, L * 0.32);
      body.add(lamp);
    }
    body.add(box(W * 0.96, 0.055, 0.22, accentMat, 0, 0.2, frontZ - 0.05));
    for (const side of [-1, 1]) {
      body.add(box(0.03, 0.18, 0.16, accentMat, side * W * 0.46, 0.25, frontZ - 0.11));
    }
  }
  if (cfg.shape === 'round') {
    for (const side of [-1, 1]) {
      const fin = box(0.03, 0.12, 0.3, accentMat, side * W * 0.32, H * 0.55, rearZ + 0.08);
      body.add(fin);
    }
    const stripe = box(W * 0.5, 0.012, L * 0.5, accentMat, 0, H * 0.62, L * 0.02);
    body.add(stripe);
  }
  if (cfg.shape === 'duck' || cfg.shape === 'whale') {
    const stripe = box(W * 0.24, 0.014, L * 0.7, accentMat, 0, H * 0.61, L * 0.0);
    body.add(stripe);
  }

  if (cfg.number) {
    const tex = roundelTexture(cfg.number);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
    for (const side of [-1, 1]) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.19, 20), mat);
      disc.position.set(side * (W / 2 + 0.012), H * 0.6, -L * 0.02);
      disc.rotation.y = side * Math.PI / 2;
      body.add(disc);
    }
    const hoodDisc = new THREE.Mesh(new THREE.CircleGeometry(0.17, 20), mat);
    hoodDisc.position.set(0, H * 0.56, L * 0.28);
    hoodDisc.rotation.x = -Math.PI / 2;
    body.add(hoodDisc);
  } else {
    const badge = new THREE.Mesh(new THREE.CircleGeometry(0.045, 12), SHARED.chrome);
    badge.position.set(0, 0.5, frontZ + 0.065);
    body.add(badge);
  }

  const shadowTex = shadowTexture();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.9, L * 1.15),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.6 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  mergeByMaterial(body);
  for (const wh of wheels) mergeByMaterial(wh.spin);
  body.position.y = 0;
  group.userData.body = body;
  return { group, wheels, cfg, paintMat };
}

let _shadowTex = null;
function shadowTexture() {
  if (_shadowTex) return _shadowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.7)'); g.addColorStop(0.6, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  _shadowTex = new THREE.CanvasTexture(c);
  return _shadowTex;
}

export function mergeByMaterial(group) {
  const byMat = new Map();
  for (const child of [...group.children]) {
    if (!child.isMesh || !child.geometry) continue;
    const key = child.material.uuid;
    if (!byMat.has(key)) byMat.set(key, { mat: child.material, geos: [] });
    child.updateMatrix();
    byMat.get(key).geos.push(child.geometry.clone().applyMatrix4(child.matrix));
    group.remove(child);
  }
  for (const { mat, geos } of byMat.values()) {
    const g = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (g) group.add(new THREE.Mesh(g, mat));
    else for (const geo of geos) group.add(new THREE.Mesh(geo, mat));
  }
}
