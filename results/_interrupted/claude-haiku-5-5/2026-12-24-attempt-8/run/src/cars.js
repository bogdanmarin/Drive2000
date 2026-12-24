// Six original sports cars built from lofted geometry (LatheGeometry / shaped extrusions).
// Each car faces +Z in model space (front = +Z). Wheels are groups that spin around local X.
import * as THREE from 'three';

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.1, ...o });
const glassMat = new THREE.MeshStandardMaterial({ color: 0x1b2a33, roughness: 0.08, metalness: 0.6, envMapIntensity: 1 });
const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.15, metalness: 0.9 });
const rubberMat = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.9, metalness: 0 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.3, metalness: 0.8 });
const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff4c8, emissive: 0x332a10, roughness: 0.2 });
const tailMat = new THREE.MeshStandardMaterial({ color: 0xb01c1c, emissive: 0x300000, roughness: 0.3 });
const blackMat = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.6 });
const interiorMat = new THREE.MeshStandardMaterial({ color: 0x2a1e18, roughness: 0.8 });

// Body profile: returns a lofted body. We build body from a cross-section path swept along length.
// Stations: array of {z, w (half width), y0 (bottom), y1 (top), r (corner round)}
function loftBody(stations, color, segs = 16) {
  // Build a closed rounded-rectangle cross-section at each station, connected by quads.
  const geo = new THREE.BufferGeometry();
  const pos = [], idx = [];
  const ring = (st) => {
    const out = [];
    const { w, y0, y1, r, z } = st;
    const cx = (y0 + y1) / 2;
    const hh = (y1 - y0) / 2;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      // superellipse shape
      const c = Math.cos(a), s = Math.sin(a);
      const x = w * Math.sign(c) * Math.pow(Math.abs(c), r);
      const y = cx + hh * Math.sign(s) * Math.pow(Math.abs(s), r);
      out.push([x, y, z]);
    }
    return out;
  };
  const rings = stations.map(ring);
  const base = 0;
  rings.forEach((rg) => rg.forEach(([x, y, z]) => pos.push(x, y, z)));
  for (let s = 0; s < rings.length - 1; s++) {
    for (let i = 0; i < segs; i++) {
      const a = s * segs + i, b = s * segs + ((i + 1) % segs);
      const c = (s + 1) * segs + i, d = (s + 1) * segs + ((i + 1) % segs);
      idx.push(a, c, b, b, c, d);
    }
  }
  // caps
  const capIdx = (s, flip) => {
    const center = pos.length / 3;
    const rg = rings[s];
    const cx = rg.reduce((a, p) => a + p[0], 0) / segs;
    const cy = rg.reduce((a, p) => a + p[1], 0) / segs;
    const cz = rg[0][2];
    pos.push(cx, cy, cz);
    for (let i = 0; i < segs; i++) {
      const a = s * segs + i, b = s * segs + ((i + 1) % segs);
      if (flip) idx.push(center, b, a); else idx.push(center, a, b);
    }
  };
  capIdx(0, true);
  capIdx(rings.length - 1, false);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat(color, { roughness: 0.28, metalness: 0.25 }));
}

// Greenhouse (cabin/roof) lofted the same way but smaller and glass-coloured
function cabin(stations, glassColor = glassMat) {
  const m = loftBody(stations, 0x000000);
  m.material = glassColor;
  return m;
}

function wheel(radius, width, rimColor = rimMat) {
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 28), rubberMat);
  tyre.rotation.z = Math.PI / 2;
  g.add(tyre);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width * 1.02, 20), rimMat);
  rim.rotation.z = Math.PI / 2;
  g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width * 1.06, 12), chromeMat);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  // spokes
  for (let i = 0; i < 5; i++) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(width * 1.04, radius * 0.9, radius * 0.1), rimMat);
    sp.rotation.x = (i / 5) * Math.PI * 2;
    g.add(sp);
  }
  return g;
}

// Fenders (arches) as dark rounded shells above each wheel for visible wheel arches
function arch(x, y, z, radius, width, color) {
  const g = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.12, width * 0.3, 8, 24, Math.PI), blackMat);
  g.rotation.set(0, Math.PI / 2, 0);
  g.position.set(x, y, z);
  return g;
}

function headlight(x, y, z, r = 0.18) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), lightMat);
  m.position.set(x, y, z);
  m.scale.set(1.4, 0.8, 0.6);
  return m;
}
function taillight(x, y, z, r = 0.16) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), tailMat);
  m.position.set(x, y, z);
  m.scale.set(1.5, 0.7, 0.5);
  return m;
}
function grille(x, y, z, w, h) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), blackMat);
  m.position.set(x, y, z);
  return m;
}
function exhaust(x, y, z) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.35, 10), chromeMat);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  return m;
}
function label(text, color) {
  // simple number/initial plate using a small coloured flat quad (livery stripe)
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.02), mat(color));
  return m;
}
function stripe(color, w, z0, z1, y) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, z1 - z0), mat(color, { roughness: 0.4 }));
  m.position.set(0, y, (z0 + z1) / 2);
  return m;
}
function add(parent, ...objs) { objs.forEach((o) => parent.add(o)); return parent; }

// Wheel attachment helper: adds 4 wheels with steering on front pair
function addWheels(car, { wr, ww, fz, rz, fx, rx, y }) {
  const front = [], rear = [];
  for (const side of [-1, 1]) {
    const f = wheel(wr, ww); f.position.set(side * fx, y, fz); car.add(f); front.push(f);
    const r = wheel(wr, ww); r.position.set(side * rx, y, rz); car.add(r); rear.push(r);
    car.add(arch(side * fx, y + wr * 0.5, fz, wr, ww, 0x000000));
    car.add(arch(side * rx, y + wr * 0.5, rz, wr, ww, 0x000000));
  }
  return { front, rear };
}

// Wheel placement must be offset from the body; flatten and fix arch positions
function wheelSet(car, o) {
  const w = addWheels(car, o);
  return w;
}

// -------- Car definitions --------
// Each builder returns { group, wheels:{front,rear}, body, radius }
const builders = {
  // 1. Classic rounded coupé (1950s)
  bellezza(color) {
    const g = new THREE.Group();
    const body = loftBody([
      { z: -2.15, w: 0.5, y0: 0.42, y1: 0.85, r: 0.5 },
      { z: -1.6, w: 0.85, y0: 0.32, y1: 1.0, r: 0.45 },
      { z: -0.2, w: 0.92, y0: 0.3, y1: 1.1, r: 0.42 },
      { z: 1.0, w: 0.9, y0: 0.3, y1: 1.05, r: 0.4 },
      { z: 1.9, w: 0.82, y0: 0.32, y1: 0.95, r: 0.42 },
      { z: 2.2, w: 0.6, y0: 0.36, y1: 0.85, r: 0.5 },
    ], color);
    body.position.y = 0.0; g.add(body);
    // cabin roof (closed coupé)
    const roof = cabin([
      { z: -0.9, w: 0.72, y0: 1.05, y1: 1.45, r: 0.55 },
      { z: -0.1, w: 0.8, y0: 1.1, y1: 1.6, r: 0.45 },
      { z: 0.4, w: 0.8, y0: 1.1, y1: 1.6, r: 0.45 },
      { z: 0.9, w: 0.7, y0: 1.05, y1: 1.45, r: 0.5 },
    ]);
    g.add(roof);
    g.add(headlight(-0.6, 0.7, 2.18), headlight(0.6, 0.7, 2.18));
    g.add(taillight(-0.7, 0.72, -2.15), taillight(0.7, 0.72, -2.15));
    g.add(grille(0, 0.6, 2.22, 0.9, 0.25));
    g.add(chromeBumpers(2.25, -2.2, 0.35));
    g.add(exhaust(-0.3, 0.28, -2.2), exhaust(0.3, 0.28, -2.2));
    g.add(stripe(0xf3ead2, 0.18, -2.1, 2.1, 0.92));
    const w = wheelSet(g, { wr: 0.36, ww: 0.28, fz: 1.45, rz: -1.35, fx: 0.82, rx: 0.82, y: 0.36 });
    return { group: g, wheels: w, body, color, wr: 0.36 };
  },
  // 2. Open barchetta roadster
  barchetta(color) {
    const g = new THREE.Group();
    const body = loftBody([
      { z: -2.0, w: 0.45, y0: 0.3, y1: 0.7, r: 0.5 },
      { z: -1.2, w: 0.85, y0: 0.22, y1: 0.8, r: 0.42 },
      { z: 0.0, w: 0.9, y0: 0.2, y1: 0.85, r: 0.4 },
      { z: 1.3, w: 0.85, y0: 0.22, y1: 0.8, r: 0.42 },
      { z: 2.0, w: 0.6, y0: 0.28, y1: 0.7, r: 0.5 },
    ], color);
    g.add(body);
    // open cockpit: seats and windscreen only
    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.25, 1.0), interiorMat);
    cockpit.position.set(0, 0.85, 0.1);
    g.add(cockpit);
    g.add(seat(-0.36, 0.95, 0.15), seat(0.36, 0.95, 0.15));
    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.45, 0.05), glassMat);
    ws.position.set(0, 1.05, 0.7); ws.rotation.x = -0.35; g.add(ws);
    // cowl hump behind engine
    g.add(headlight(-0.62, 0.62, 2.0, 0.15), headlight(0.62, 0.62, 2.0, 0.15));
    g.add(taillight(-0.6, 0.56, -2.0, 0.12), taillight(0.6, 0.56, -2.0, 0.12));
    g.add(grille(0, 0.52, 2.02, 0.7, 0.18));
    g.add(stripe(0xf3ead2, 0.22, -1.8, 1.8, 0.88));
    g.add(chromeBumpers(2.05, -2.05, 0.3));
    g.add(exhaust(-0.3, 0.25, -2.02), exhaust(0.3, 0.25, -2.02));
    const w = wheelSet(g, { wr: 0.34, ww: 0.26, fz: 1.3, rz: -1.25, fx: 0.8, rx: 0.8, y: 0.34 });
    return { group: g, wheels: w, body, color, wr: 0.34 };
  },
  // 3. Rally special (high ride, bulged arches)
  rally(color) {
    const g = new THREE.Group();
    const body = loftBody([
      { z: -2.0, w: 0.7, y0: 0.5, y1: 1.0, r: 0.4 },
      { z: -1.2, w: 0.95, y0: 0.5, y1: 1.15, r: 0.38 },
      { z: 0.0, w: 0.98, y0: 0.5, y1: 1.2, r: 0.35 },
      { z: 1.2, w: 0.95, y0: 0.5, y1: 1.1, r: 0.38 },
      { z: 2.0, w: 0.8, y0: 0.55, y1: 1.0, r: 0.4 },
    ], color);
    g.add(body);
    const roof = cabin([
      { z: -0.9, w: 0.78, y0: 1.15, y1: 1.6, r: 0.5 },
      { z: -0.1, w: 0.82, y0: 1.2, y1: 1.9, r: 0.4 },
      { z: 0.6, w: 0.8, y0: 1.18, y1: 1.85, r: 0.4 },
      { z: 1.0, w: 0.72, y0: 1.15, y1: 1.6, r: 0.5 },
    ]);
    g.add(roof);
    g.add(headlight(-0.7, 0.95, 2.0, 0.2), headlight(0.7, 0.95, 2.0, 0.2));
    g.add(taillight(-0.8, 0.95, -2.0, 0.15), taillight(0.8, 0.95, -2.0, 0.15));
    g.add(grille(0, 0.85, 2.02, 1.1, 0.4));
    g.add(stripe(0xf1c232, 0.45, -1.9, 1.9, 1.02));
    // roof lamps
    g.add(lampBar(0.0, 1.95, 0.5));
    // rally spoiler
    g.add(spoiler(-2.0, 1.25, 1.35, 0.05));
    const w = wheelSet(g, { wr: 0.42, ww: 0.32, fz: 1.4, rz: -1.35, fx: 0.9, rx: 0.9, y: 0.42 });
    return { group: g, wheels: w, body, color, wr: 0.42 };
  },
  // 4. Ducktail homologation special
  ducktail(color) {
    const g = new THREE.Group();
    const body = loftBody([
      { z: -2.1, w: 0.6, y0: 0.35, y1: 0.8, r: 0.45 },
      { z: -1.4, w: 0.88, y0: 0.28, y1: 0.95, r: 0.42 },
      { z: -0.2, w: 0.92, y0: 0.27, y1: 1.0, r: 0.4 },
      { z: 1.1, w: 0.9, y0: 0.28, y1: 0.95, r: 0.42 },
      { z: 2.0, w: 0.78, y0: 0.3, y1: 0.85, r: 0.45 },
    ], color);
    g.add(body);
    const roof = cabin([
      { z: -0.9, w: 0.7, y0: 0.95, y1: 1.3, r: 0.5 },
      { z: -0.2, w: 0.76, y0: 0.98, y1: 1.45, r: 0.45 },
      { z: 0.5, w: 0.74, y0: 0.96, y1: 1.4, r: 0.45 },
      { z: 0.9, w: 0.62, y0: 0.94, y1: 1.28, r: 0.5 },
    ]);
    g.add(roof);
    g.add(headlight(-0.6, 0.6, 2.0), headlight(0.6, 0.6, 2.0));
    g.add(taillight(-0.7, 0.66, -2.1), taillight(0.7, 0.66, -2.1));
    g.add(grille(0, 0.52, 2.05, 0.8, 0.22));
    g.add(stripe(0x1d3f8c, 0.42, -2.0, 2.0, 0.84));
    g.add(ducktailSpoiler());
    g.add(chromeBumpers(2.08, -2.08, 0.3));
    g.add(exhaust(-0.32, 0.25, -2.12), exhaust(0.32, 0.25, -2.12));
    const w = wheelSet(g, { wr: 0.35, ww: 0.3, fz: 1.4, rz: -1.35, fx: 0.84, rx: 0.84, y: 0.35 });
    return { group: g, wheels: w, body, color, wr: 0.35 };
  },
  // 5. Whale-tail turbo widebody
  widebody(color) {
    const g = new THREE.Group();
    const body = loftBody([
      { z: -2.2, w: 0.85, y0: 0.3, y1: 0.85, r: 0.38 },
      { z: -1.4, w: 1.05, y0: 0.25, y1: 1.0, r: 0.36 },
      { z: -0.2, w: 1.1, y0: 0.25, y1: 1.05, r: 0.34 },
      { z: 1.0, w: 1.05, y0: 0.27, y1: 0.98, r: 0.36 },
      { z: 2.1, w: 0.85, y0: 0.28, y1: 0.8, r: 0.4 },
    ], color);
    g.add(body);
    const roof = cabin([
      { z: -0.9, w: 0.8, y0: 1.0, y1: 1.35, r: 0.5 },
      { z: -0.1, w: 0.86, y0: 1.02, y1: 1.5, r: 0.42 },
      { z: 0.6, w: 0.82, y0: 1.0, y1: 1.45, r: 0.45 },
      { z: 1.0, w: 0.75, y0: 0.98, y1: 1.32, r: 0.5 },
    ]);
    g.add(roof);
    g.add(headlight(-0.75, 0.65, 2.12, 0.16), headlight(0.75, 0.65, 2.12, 0.16));
    g.add(taillight(-0.85, 0.68, -2.2), taillight(0.85, 0.68, -2.2));
    g.add(grille(0, 0.58, 2.14, 1.0, 0.2));
    g.add(stripe(0xd8402c, 0.4, -2.1, 2.1, 0.9));
    g.add(whaleTail());
    g.add(chromeBumpers(2.15, -2.22, 0.32));
    g.add(exhaust(-0.4, 0.25, -2.22), exhaust(0.4, 0.25, -2.22));
    const w = wheelSet(g, { wr: 0.4, ww: 0.42, fz: 1.45, rz: -1.4, fx: 1.0, rx: 1.0, y: 0.4 });
    return { group: g, wheels: w, body, color, wr: 0.4 };
  },
  // 6. AWD supercar (mid-engine wedge)
  supercar(color) {
    const g = new THREE.Group();
    const body = loftBody([
      { z: -2.0, w: 0.75, y0: 0.22, y1: 0.55, r: 0.45 },
      { z: -1.2, w: 0.98, y0: 0.2, y1: 0.7, r: 0.4 },
      { z: 0.0, w: 1.02, y0: 0.2, y1: 0.8, r: 0.36 },
      { z: 1.0, w: 0.98, y0: 0.2, y1: 0.7, r: 0.4 },
      { z: 2.0, w: 0.7, y0: 0.22, y1: 0.55, r: 0.45 },
    ], color);
    g.add(body);
    const roof = cabin([
      { z: -0.6, w: 0.75, y0: 0.72, y1: 1.05, r: 0.5 },
      { z: 0.1, w: 0.8, y0: 0.75, y1: 1.12, r: 0.45 },
      { z: 0.7, w: 0.78, y0: 0.72, y1: 1.05, r: 0.5 },
      { z: 1.0, w: 0.72, y0: 0.7, y1: 0.95, r: 0.5 },
    ]);
    g.add(roof);
    g.add(headlight(-0.7, 0.45, 2.0, 0.14), headlight(0.7, 0.45, 2.0, 0.14));
    g.add(taillight(-0.75, 0.5, -2.0, 0.12), taillight(0.75, 0.5, -2.0, 0.12));
    g.add(grille(0, 0.4, 2.02, 0.8, 0.12));
    g.add(stripe(0xf3ead2, 0.3, -1.8, 1.8, 0.56));
    g.add(rearWing());
    g.add(chromeBumpers(2.05, -2.05, 0.2));
    g.add(exhaust(-0.4, 0.2, -2.02), exhaust(0.4, 0.2, -2.02));
    const w = wheelSet(g, { wr: 0.36, ww: 0.36, fz: 1.45, rz: -1.35, fx: 0.98, rx: 0.98, y: 0.36 });
    return { group: g, wheels: w, body, color, wr: 0.36 };
  },
};

function seat(x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.32, 0.45), interiorMat);
  m.position.set(x, y, z);
  return m;
}
function chromeBumpers(zf, zr, y) {
  const g = new THREE.Group();
  const f = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.12), chromeMat);
  f.position.set(0, y - 0.15, zf);
  const r = f.clone(); r.position.set(0, y - 0.15, zr);
  g.add(f, r);
  return g;
}
function lampBar(x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 0.1), blackMat);
  m.position.set(x, y, z);
  return m;
}
function spoiler(x, y, z, _d) {
  const g = new THREE.Group();
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.4), blackMat);
  wing.position.set(0, y, z);
  const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.06), blackMat);
  l.position.set(-0.6, y - 0.2, z); const r = l.clone(); r.position.x = 0.6;
  g.add(wing, l, r);
  return g;
}
function ducktailSpoiler() {
  const g = new THREE.Group();
  const lip = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.35), blackMat);
  lip.position.set(0, 0.95, -1.95); lip.rotation.x = -0.15;
  g.add(lip);
  return g;
}
function whaleTail() {
  const g = new THREE.Group();
  const w = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.5), blackMat);
  w.position.set(0, 1.05, -1.9);
  w.rotation.x = -0.45;
  g.add(w);
  const e1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.25, 0.5), blackMat); e1.position.set(-0.8, 0.95, -1.9); g.add(e1);
  const e2 = e1.clone(); e2.position.x = 0.8; g.add(e2);
  return g;
}
function rearWing() {
  const g = new THREE.Group();
  const w = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.07, 0.5), blackMat);
  w.position.set(0, 1.15, -1.7);
  const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.4, 0.3), blackMat); p1.position.set(-0.65, 0.95, -1.7);
  const p2 = p1.clone(); p2.position.x = 0.65;
  g.add(w, p1, p2);
  return g;
}

// Public: stats + catalogue
export const CAR_LIST = [
  { id: 'bellezza', name: 'Bellezza 250 GT', tag: 'Classic rounded coupé', color: 0xa41e28, top: 0.62, accel: 0.55, grip: 0.7,
    desc: 'Lofted 1950s grand tourer. Forgiving, elegant, slow to wake up.' },
  { id: 'barchetta', name: 'Barchetta Spider', tag: 'Open roadster', color: 0xe6c200, top: 0.66, accel: 0.62, grip: 0.62,
    desc: 'Light open barchetta. Feels alive over bumps, twitchy on throttle.' },
  { id: 'rally', name: 'Forest Rallye 4', tag: 'Rally special', color: 0x2f7a3a, top: 0.6, accel: 0.7, grip: 0.84,
    desc: 'High-riding rally special. Grips the gravel, grumbles on tarmac.' },
  { id: 'ducktail', name: 'Ducktail Homol. 2', tag: 'Homologation special', color: 0x1d3f8c, top: 0.72, accel: 0.66, grip: 0.7,
    desc: 'Ducktail special built to win Sundays. Balanced and sharp.' },
  { id: 'widebody', name: 'Whale Turbo GTX', tag: 'Turbo widebody', color: 0xd8402c, top: 0.84, accel: 0.8, grip: 0.66,
    desc: 'Flared turbo monster. Brutal acceleration, handle with respect.' },
  { id: 'supercar', name: 'Quattro Vanta 90', tag: 'AWD supercar', color: 0xf0f0ea, top: 0.9, accel: 0.9, grip: 0.9,
    desc: 'All-wheel-drive wedge. Fastest and most planted; hardest to tame.' },
];

export function buildCar(id) {
  const entry = CAR_LIST.find((c) => c.id === id) || CAR_LIST[0];
  const car = builders[entry.id](entry.color);
  // Lift body above the wheels' bottom
  car.group.position.y = 0;
  return car;
}

export function carStats(id) {
  return CAR_LIST.find((c) => c.id === id) || CAR_LIST[0];
}
