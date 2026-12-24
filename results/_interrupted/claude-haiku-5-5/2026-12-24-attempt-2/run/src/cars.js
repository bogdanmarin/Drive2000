// Procedural car models. Each car is built from closed, lofted bodies so it
// reads as a complete vehicle from every angle. Local frame: forward = -Z? No:
// forward is +Z (the car faces +Z), so the rear of the car is at -Z.
import * as THREE from 'three';

export const CARS = [
  {
    id: 'coupe50', name: 'Vallée 52', era: '1952 · Classic coupé',
    body: 0x2b5f8e, accent: 0xe8d9b0, trim: 0x222428,
    top: 178, accel: 5, grip: 6, weight: 1260,
    desc: 'Rounded alloy coupé. Gentle, forgiving, a long-legged cruiser.',
    shape: 'coupe', wheelR: 0.33, track: 0.78, wb: 2.5, len: 4.3, width: 1.7,
  },
  {
    id: 'barchetta', name: 'Rivage Spider', era: '1958 · Open barchetta',
    body: 0xc23b22, accent: 0xf6eccb, trim: 0x1a1a1a,
    top: 186, accel: 6, grip: 5, weight: 980,
    desc: 'Lightweight open roadster. Nimble, playful, unforgiving on the brakes.',
    shape: 'roadster', wheelR: 0.31, track: 0.76, wb: 2.2, len: 3.9, width: 1.6,
  },
  {
    id: 'rally', name: 'Forêt Rally', era: '1974 · Rally special',
    body: 0x2e7d4b, accent: 0xffd23a, trim: 0x111111,
    top: 168, accel: 7, grip: 8, weight: 1120,
    desc: 'Short-wheelbase rally special with a roof-mounted spotlight pod. Planted.',
    shape: 'rally', wheelR: 0.36, track: 0.8, wb: 2.2, len: 3.8, width: 1.75,
  },
  {
    id: 'ducktail', name: 'Chasse Turbo', era: '1985 · Ducktail homologation',
    body: 0xe0e0e0, accent: 0x1b4f9c, trim: 0x111111,
    top: 196, accel: 7, grip: 6, weight: 1210,
    desc: 'Homologation special with a ducktail spoiler and a loud bonnet scoop.',
    shape: 'ducktail', wheelR: 0.33, track: 0.8, wb: 2.4, len: 4.2, width: 1.75,
  },
  {
    id: 'whale', name: 'Baie Widebody', era: '1989 · Whale-tail turbo',
    body: 0x1c1f24, accent: 0xff7a1a, trim: 0x0a0a0a,
    top: 214, accel: 8, grip: 6, weight: 1290,
    desc: 'Wide-arched turbo with a whale-tail wing. Fast and loud, demanding.',
    shape: 'whale', wheelR: 0.36, track: 0.86, wb: 2.4, len: 4.4, width: 1.9,
  },
  {
    id: 'mid', name: 'Haute Route GT', era: '1967 · Mid-engine transaxle',
    body: 0xf0b424, accent: 0x111111, trim: 0x111111,
    top: 200, accel: 6, grip: 7, weight: 1080,
    desc: 'Mid-engined transaxle coupé. Balanced and honest through the sweepers.',
    shape: 'mid', wheelR: 0.34, track: 0.82, wb: 2.35, len: 4.1, width: 1.75,
  },
  {
    id: 'awd', name: 'Lac Supra 4', era: '1995 · AWD supercar',
    body: 0x3a8fb7, accent: 0xf2f2f2, trim: 0x111111,
    top: 222, accel: 9, grip: 9, weight: 1380,
    desc: 'All-wheel supercar with monstrous grip and a dramatic rear wing.',
    shape: 'awd', wheelR: 0.36, track: 0.86, wb: 2.5, len: 4.5, width: 1.9,
  },
];

// Shared geometry/material cache.
const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.1, ...opts }));
  return matCache.get(key);
}
const GLASS = new THREE.MeshStandardMaterial({ color: 0x1b2a38, roughness: 0.08, metalness: 0.5, envMapIntensity: 1 });
const CHROME = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.15, metalness: 0.9 });
const RUBBER = new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.95 });
const RIM = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.3, metalness: 0.8 });
const RIM_DARK = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.5, metalness: 0.6 });
const LIGHT_HEAD = new THREE.MeshStandardMaterial({ color: 0xfff7d6, emissive: 0x554422, roughness: 0.2 });
const LIGHT_TAIL = new THREE.MeshStandardMaterial({ color: 0xc81e1e, emissive: 0x330000, roughness: 0.3 });
const INTERIOR = new THREE.MeshStandardMaterial({ color: 0x2a2320, roughness: 0.9 });
const BLACK = new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: 0.7 });

// Lofted body: a loft through cross-sections (each a closed rounded profile) so
// the bodywork is smooth and closed. Sections run front (+Z) to back (-Z).
// `sections` = [{z, w, y0, y1, r}] where w = half width, y0 = bottom, y1 = top.
function loft(sections, segs = 20) {
  const positions = [];
  const indices = [];
  const rings = sections.length;
  const ringPts = (sec) => {
    const pts = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      // Superellipse: flatter sides, rounded top/bottom
      const c = Math.cos(a), s = Math.sin(a);
      const n = 0.42;
      const x = Math.sign(c) * Math.pow(Math.abs(c), n) * sec.w;
      const yc = (sec.y0 + sec.y1) / 2, yh = (sec.y1 - sec.y0) / 2;
      const y = yc + Math.sign(s) * Math.pow(Math.abs(s), n) * yh;
      pts.push([x, y, sec.z]);
    }
    return pts;
  };
  for (const sec of sections) for (const p of ringPts(sec)) positions.push(...p);
  for (let r = 0; r < rings - 1; r++) {
    for (let i = 0; i < segs; i++) {
      const a = r * segs + i, b = r * segs + ((i + 1) % segs);
      const c = (r + 1) * segs + i, d = (r + 1) * segs + ((i + 1) % segs);
      indices.push(a, c, b, b, c, d);
    }
  }
  // Cap front and back with a fan (closed body).
  const cap = (r, flip) => {
    const center = positions.length / 3;
    const sec = sections[r];
    positions.push(0, (sec.y0 + sec.y1) / 2, sec.z);
    for (let i = 0; i < segs; i++) {
      const a = r * segs + i, b = r * segs + ((i + 1) % segs);
      if (flip) indices.push(center, b, a); else indices.push(center, a, b);
    }
  };
  cap(0, true);
  cap(rings - 1, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function wheel(radius, width, rimMat, tyreMat) {
  const g = new THREE.Group();
  // Tyre: torus-ish cylinder with rounded profile
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 28, 1, false), tyreMat);
  tyre.rotation.z = Math.PI / 2;
  g.add(tyre);
  // Sidewall ring for a rounded tyre look
  const side = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.86, radius * 0.14, 8, 28), tyreMat);
  side.rotation.y = Math.PI / 2; side.position.x = width / 2 - 0.01;
  g.add(side);
  const side2 = side.clone(); side2.position.x = -width / 2 + 0.01; g.add(side2);
  // Rim face
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.66, radius * 0.66, width * 0.62, 20), rimMat);
  rim.rotation.z = Math.PI / 2; g.add(rim);
  const face = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.66, 20), rimMat);
  face.rotation.y = Math.PI / 2; face.position.x = width * 0.32; g.add(face);
  const face2 = face.clone(); face2.position.x = -width * 0.32; face2.rotation.y = -Math.PI / 2; g.add(face2);
  // Spokes
  for (let i = 0; i < 5; i++) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(width * 0.66, radius * 0.5, 0.05), RIM_DARK);
    sp.rotation.x = (i / 5) * Math.PI;
    sp.position.x = 0;
    g.add(sp);
  }
  // Hub
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, width * 0.7, 10), CHROME);
  hub.rotation.z = Math.PI / 2; g.add(hub);
  return g;
}

// Build a car. Returns { group, wheels:[{mesh,steer,radius}], lights, ... }
export function buildCar(def) {
  const group = new THREE.Group();
  const root = new THREE.Group(); // visual body, lifted so wheels touch the ground
  group.add(root);
  const bodyMat = mat(def.body, { roughness: 0.28, metalness: 0.25 });
  const accentMat = mat(def.accent, { roughness: 0.35, metalness: 0.2 });
  const trimMat = mat(def.trim, { roughness: 0.6 });
  const halfW = def.width / 2;
  const L = def.len / 2; // half length
  const r = def.wheelR;
  const lift = r; // body bottom sits at wheel-centre height minus clearance
  const pieces = [];
  const add = (geo, m, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    root.add(mesh);
    pieces.push(mesh);
    return mesh;
  };

  const s = def.shape;
  // Common lower body (lofted rocker to shoulder) from rear (-Z) to front (+Z).
  let sec;
  if (s === 'roadster') {
    sec = [
      { z: -L, w: halfW * 0.85, y0: lift + 0.25, y1: lift + 0.75 },
      { z: -L * 0.5, w: halfW * 0.98, y0: lift + 0.22, y1: lift + 0.82 },
      { z: 0, w: halfW, y0: lift + 0.18, y1: lift + 0.9 },
      { z: L * 0.55, w: halfW * 0.96, y0: lift + 0.18, y1: lift + 0.86 },
      { z: L * 0.9, w: halfW * 0.7, y0: lift + 0.2, y1: lift + 0.6 },
      { z: L, w: halfW * 0.45, y0: lift + 0.22, y1: lift + 0.5 },
    ];
  } else if (s === 'mid') {
    sec = [
      { z: -L, w: halfW * 0.92, y0: lift + 0.2, y1: lift + 0.95 },
      { z: -L * 0.55, w: halfW, y0: lift + 0.16, y1: lift + 0.9 },
      { z: 0, w: halfW, y0: lift + 0.15, y1: lift + 1.0 },
      { z: L * 0.6, w: halfW * 0.96, y0: lift + 0.16, y1: lift + 0.82 },
      { z: L, w: halfW * 0.6, y0: lift + 0.22, y1: lift + 0.6 },
    ];
  } else {
    sec = [
      { z: -L, w: halfW * 0.95, y0: lift + 0.2, y1: lift + 0.92 },
      { z: -L * 0.6, w: halfW, y0: lift + 0.16, y1: lift + 0.96 },
      { z: -L * 0.1, w: halfW, y0: lift + 0.14, y1: lift + 0.98 },
      { z: L * 0.5, w: halfW * 0.98, y0: lift + 0.16, y1: lift + 0.9 },
      { z: L * 0.92, w: halfW * 0.8, y0: lift + 0.2, y1: lift + 0.72 },
      { z: L, w: halfW * 0.55, y0: lift + 0.24, y1: lift + 0.5 },
    ];
  }
  if (s === 'whale' || s === 'awd') {
    sec = sec.map((q) => ({ ...q, w: q.w * 1.04 }));
  }
  add(loft(sec, 22), bodyMat);

  // Cabin / greenhouse: a closed lofted roof with glass. Open cars get a seat/cockpit.
  const cabinStart = s === 'roadster' ? -0.4 : -0.9; // z position of greenhouse rear
  const cabinEnd = s === 'roadster' ? 0.4 : 0.55;
  const roofTop = lift + (s === 'rally' ? 1.52 : s === 'mid' ? 1.26 : s === 'roadster' ? 1.22 : 1.42);
  if (s === 'roadster') {
    // Open cockpit: low seats and a tonneau cowl; windscreen only.
    const seatL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.35, 0.5), INTERIOR);
    seatL.position.set(-0.36, lift + 0.8, -0.05); root.add(seatL);
    const seatR = seatL.clone(); seatR.position.x = 0.36; root.add(seatR);
    const cowl = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.2, 1.1), bodyMat);
    cowl.position.set(0, lift + 0.95, -0.6); root.add(cowl);
    const wind = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.6, 0.04), GLASS);
    wind.position.set(0, lift + 1.1, 0.42); wind.rotation.x = -0.25; root.add(wind);
    // Dashboard fascia
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.25, 0.4), trimMat);
    dash.position.set(0, lift + 0.85, 0.35); root.add(dash);
    // Racing stripe on top
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, L * 1.9), accentMat);
    stripe.position.set(0, lift + 0.91, -0.1); root.add(stripe);
  } else {
    // Closed greenhouse: lofted roof with rounded glass surround.
    const ghSec = [
      { z: cabinStart, w: halfW * 0.82, y0: lift + 0.88, y1: roofTop - 0.05 },
      { z: cabinStart + 0.6, w: halfW * 0.86, y0: lift + 0.92, y1: roofTop },
      { z: (cabinStart + cabinEnd) / 2, w: halfW * 0.84, y0: lift + 0.92, y1: roofTop + 0.02 },
      { z: cabinEnd - 0.4, w: halfW * 0.8, y0: lift + 0.92, y1: roofTop - 0.02 },
      { z: cabinEnd, w: halfW * 0.68, y0: lift + 0.9, y1: roofTop - 0.15 },
    ];
    const roof = add(loft(ghSec, 18), bodyMat);
    roof.scale.set(1, 1, 1);
    // Glass: a slightly inset lofted shell so the roof reads as glazed on sides/front.
    const glassSec = ghSec.map((q) => ({ ...q, w: q.w * 0.985, y0: q.y0 + 0.08, y1: q.y1 - 0.12 }));
    const glass = new THREE.Mesh(loft(glassSec, 18), GLASS);
    glass.position.z = 0; root.add(glass);
    // Pillars (A/B/C)
    for (const z of [cabinStart + 0.6, cabinEnd - 0.4]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.1, roofTop - lift - 0.9, 0.12), trimMat);
      pil.position.set(halfW * 0.82, lift + (roofTop - lift) / 2, z); root.add(pil);
      const pil2 = pil.clone(); pil2.position.x = -halfW * 0.82; root.add(pil2);
    }
    // Roof-to-body trim line
    const trim = new THREE.Mesh(new THREE.BoxGeometry(def.width * 0.96, 0.05, cabinEnd - cabinStart), trimMat);
    trim.position.set(0, lift + 0.9, (cabinStart + cabinEnd) / 2); root.add(trim);
  }

  // Front windscreen (sloped glass) on closed cars
  if (s !== 'roadster') {
    const ws = new THREE.Mesh(new THREE.BoxGeometry(def.width * 0.8, 0.04, 0.82), GLASS);
    ws.rotation.x = -0.92;
    ws.position.set(0, lift + 1.02, cabinEnd - 0.25);
    root.add(ws);
    const rw = new THREE.Mesh(new THREE.BoxGeometry(def.width * 0.8, 0.04, 0.55), GLASS);
    rw.rotation.x = 0.6;
    rw.position.set(0, lift + 1.1, cabinStart + 0.22);
    root.add(rw);
  }

  // Front: grille, bumper, headlights, bonnet line
  const frontZ = L * 0.98;
  if (s === 'coupe' || s === 'roadster' || s === 'rally') {
    // Round headlights, chrome grille
    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), LIGHT_HEAD);
      hl.scale.set(1, 1, 0.5); hl.position.set(sx * halfW * 0.6, lift + 0.6, frontZ + 0.02); root.add(hl);
    }
    const grille = new THREE.Mesh(new THREE.BoxGeometry(def.width * 0.45, 0.22, 0.08), CHROME);
    grille.position.set(0, lift + 0.45, frontZ + 0.04); root.add(grille);
  } else {
    // Modern: slim headlight strips and a wide intake
    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.1), LIGHT_HEAD);
      hl.position.set(sx * halfW * 0.55, lift + 0.62, frontZ + 0.03); root.add(hl);
    }
    const intake = new THREE.Mesh(new THREE.BoxGeometry(def.width * 0.55, 0.26, 0.1), BLACK);
    intake.position.set(0, lift + 0.42, frontZ + 0.04); root.add(intake);
  }
  // Front bumper
  const fb = new THREE.Mesh(new THREE.BoxGeometry(def.width * 0.98, 0.26, 0.2), trimMat);
  fb.position.set(0, lift + 0.22, frontZ + 0.1); root.add(fb);

  // Rear: tail lights, rear bumper, exhaust
  const rearZ = -L * 0.98;
  for (const sx of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.1), LIGHT_TAIL);
    tl.position.set(sx * halfW * 0.6, lift + 0.7, rearZ - 0.03); root.add(tl);
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.3, 10), CHROME);
    ex.rotation.x = Math.PI / 2; ex.position.set(sx * 0.32, lift + 0.22, rearZ - 0.12); root.add(ex);
  }
  const rb = new THREE.Mesh(new THREE.BoxGeometry(def.width * 0.98, 0.26, 0.2), trimMat);
  rb.position.set(0, lift + 0.22, rearZ - 0.1); root.add(rb);

  // Side mirrors on closed & open cars
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.2), bodyMat);
    m.position.set(sx * (halfW * 0.92 + 0.08), lift + 1.0, cabinEnd - 0.5); root.add(m);
  }

  // Door lines and handles on closed cars
  if (s !== 'roadster') {
    for (const sx of [-1, 1]) {
      const dl = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.42, 1.0), trimMat);
      dl.position.set(sx * (halfW * 0.96 + 0.004), lift + 0.68, 0.0); root.add(dl);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.22), CHROME);
      handle.position.set(sx * (halfW * 0.98 + 0.01), lift + 0.8, -0.1); root.add(handle);
    }
  }

  // Shape-specific features
  if (s === 'rally') {
    // Roof spotlight pod with light bar
    const bar = new THREE.Mesh(new THREE.BoxGeometry(def.width * 0.7, 0.14, 0.2), BLACK);
    bar.position.set(0, roofTop + 0.12, cabinEnd - 0.7); root.add(bar);
    for (const sx of [-0.25, 0.25]) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), LIGHT_HEAD);
      lamp.position.set(sx * def.width * 0.8, roofTop + 0.12, cabinEnd - 0.6); root.add(lamp);
    }
    // Rear wing / spare wheel: big rear-mounted spare tyre
    const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.22, 20), RUBBER);
    spare.rotation.x = Math.PI / 2; spare.position.set(0, lift + 0.7, rearZ - 0.2); root.add(spare);
    // Rally spot grill decals
    const acc = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, L * 1.6), accentMat);
    acc.position.set(0, lift + 1.2, 0); root.add(acc);
  }
  if (s === 'ducktail') {
    // Ducktail spoiler on the tail, sculpted from a lofted lip.
    const duck = new THREE.Mesh(new THREE.BoxGeometry(def.width * 0.9, 0.08, 0.7), bodyMat);
    duck.position.set(0, lift + 1.05, rearZ + 0.25); duck.rotation.x = -0.25; root.add(duck);
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.06), trimMat);
      post.position.set(sx * def.width * 0.38, lift + 0.92, rearZ + 0.25); root.add(post);
    }
    // Bonnet scoop
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.18, 0.7), accentMat);
    scoop.position.set(0, lift + 1.0, frontZ - 0.9); root.add(scoop);
    // Accent stripe
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, L * 1.9), accentMat);
    st.position.set(0, lift + 0.99, 0); root.add(st);
  }
  if (s === 'whale') {
    // Widebody flares over each arch
    for (const sx of [-1, 1]) for (const z of [frontZ - 1.1, rearZ + 1.0]) {
      const fl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.4, 1.4), bodyMat);
      fl.position.set(sx * (halfW + 0.04), lift + 0.52, z); root.add(fl);
    }
    // Whale-tail wing: an upright tail plus a flat lip
    const tailPost = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.15), trimMat);
    tailPost.position.set(0, lift + 1.2, rearZ + 0.15); root.add(tailPost);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(def.width * 0.9, 0.16, 0.7), accentMat);
    tail.position.set(0, lift + 1.5, rearZ + 0.1); tail.rotation.x = -0.12; root.add(tail);
    const endP = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.4), accentMat);
    for (const sx of [-1, 1]) {
      const e = endP.clone(); e.position.set(sx * def.width * 0.45, lift + 1.4, rearZ + 0.1); root.add(e);
    }
    // Bonnet vent
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.9), BLACK);
    vent.position.set(0, lift + 1.0, frontZ - 0.8); root.add(vent);
  }
  if (s === 'mid') {
    // Engine intake behind the cabin and rear vent
    const intake = new THREE.Mesh(new THREE.BoxGeometry(def.width * 0.7, 0.22, 0.8), BLACK);
    intake.position.set(0, lift + 1.05, cabinEnd + 0.2); root.add(intake);
    // Rear engine cover air vents
    for (const sx of [-1, 1]) {
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.9), BLACK);
      v.position.set(sx * 0.5, lift + 0.98, -L * 0.45); root.add(v);
    }
    // Central racing stripe
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, L * 1.8), accentMat);
    st.position.set(0, lift + 1.0, 0); root.add(st);
  }
  if (s === 'awd') {
    // Big rear wing on two uprights
    const wing = new THREE.Mesh(new THREE.BoxGeometry(def.width * 0.95, 0.1, 0.55), accentMat);
    wing.position.set(0, lift + 1.45, rearZ + 0.1); root.add(wing);
    for (const sx of [-1, 1]) {
      const up = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.1), trimMat);
      up.position.set(sx * def.width * 0.35, lift + 1.1, rearZ + 0.1); root.add(up);
    }
    // Front splitter
    const sp = new THREE.Mesh(new THREE.BoxGeometry(def.width * 1.05, 0.05, 0.4), trimMat);
    sp.position.set(0, lift + 0.07, frontZ + 0.18); root.add(sp);
    // Quad exhaust
    for (const sx of [-0.2, 0.2]) {
      const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.24, 10), CHROME);
      ex.rotation.x = Math.PI / 2; ex.position.set(sx, lift + 0.2, rearZ - 0.1); root.add(ex);
    }
    // Side intakes
    for (const sx of [-1, 1]) {
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.25, 0.8), BLACK);
      v.position.set(sx * (halfW + 0.02), lift + 0.6, -0.3); root.add(v);
    }
  }
  if (s === 'coupe') {
    // Coupe rear lamp bar and chrome trim
    const rbar = new THREE.Mesh(new THREE.BoxGeometry(def.width * 0.8, 0.06, 0.06), CHROME);
    rbar.position.set(0, lift + 0.78, rearZ - 0.02); root.add(rbar);
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, L * 1.6), accentMat);
    st.position.set(0, lift + 0.99, 0); root.add(st);
    // Round roof badge
    const badge = new THREE.Mesh(new THREE.CircleGeometry(0.18, 16), accentMat);
    badge.rotation.x = -Math.PI / 2; badge.position.set(0, lift + 1.45, cabinStart + 0.9); root.add(badge);
  }

  // Wheels: four complete rolling wheels.
  const tyreMat = RUBBER;
  const rimMat = def.shape === 'roadster' ? RIM_DARK : RIM;
  const wheels = [];
  const wheelDefs = [
    { x: -def.track / 2, z: frontZ - 0.25, steer: true, name: 'FL' },
    { x: def.track / 2, z: frontZ - 0.25, steer: true, name: 'FR' },
    { x: -def.track / 2, z: rearZ + 0.4, steer: false, name: 'RL' },
    { x: def.track / 2, z: rearZ + 0.4, steer: false, name: 'RR' },
  ];
  const wWidth = 0.32 + (def.shape === 'whale' || def.shape === 'awd' ? 0.12 : 0);
  for (const w of wheelDefs) {
    const pivot = new THREE.Group(); // steering pivot (Y axis)
    pivot.position.set(w.x, r, w.z);
    const spin = new THREE.Group(); // spin axis (X)
    pivot.add(spin);
    const mesh = wheel(r, wWidth, rimMat, tyreMat);
    spin.add(mesh);
    root.add(pivot);
    // Wheel arch: dark recess around the top of each wheel so it reads as an opening.
    const arch = new THREE.Mesh(new THREE.TorusGeometry(r + 0.06, 0.05, 8, 24, Math.PI), BLACK);
    arch.rotation.y = Math.PI / 2;
    arch.rotation.z = w.x < 0 ? Math.PI / 2 : -Math.PI / 2;
    arch.position.set(w.x + (w.x < 0 ? -0.02 : 0.02), r, w.z); root.add(arch);
    wheels.push({ pivot, spin, steer: w.steer, radius: r, name: w.name });
  }
  // Fender flares (for wide bodies) and wheel-well dark fill so arches look finished
  for (const w of wheelDefs) {
    const well = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.08, r + 0.08, wWidth + 0.12, 20), BLACK);
    well.rotation.z = Math.PI / 2; well.position.set(w.x, r, w.z); root.add(well);
  }

  // Lift root so the lowest wheel point touches the ground (y=0 plane of the group).
  root.position.y = 0;
  // Enclosing collider for the car body (used by physics).
  return { group, wheels, def, root };
}

// Public helper: steer front wheels visually; spin wheels by distance travelled.
export function updateWheels(car, steerAngle, spinAngle) {
  for (const w of car.wheels) {
    if (w.steer) w.pivot.rotation.y = steerAngle;
    w.spin.rotation.x = spinAngle;
  }
}
