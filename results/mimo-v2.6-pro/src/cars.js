// Route 2000 — procedural car meshes + specs
import * as THREE from 'three';
import { clamp, lerp, smoothstep, TAU, makeRng } from './util.js';

// ---------------------------------------------------------------------------
// Lofted body builder
// ---------------------------------------------------------------------------
function ringPoints(st, K) {
  // st: {x, w, yB, yT, tumble, round, crown}
  const pts = [];
  const n = st.round;
  const yc = (st.yT + st.yB) / 2;
  const hh = (st.yT - st.yB) / 2;
  for (let k = 0; k < K; k++) {
    const a = (k / K) * TAU - Math.PI / 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    let z = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / n) * st.w;
    let y = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / n) * hh + yc;
    // tumblehome: sides lean inward toward the top
    const above = clamp((y - (st.yB + (st.yT - st.yB) * 0.42)) / Math.max(0.05, (st.yT - st.yB) * 0.58), 0, 1);
    z *= 1 - st.tumble * above;
    // crown: slight bulge on the very top
    if (sa > 0) z *= 1 - st.crown * Math.pow(sa, 3) * 0.5;
    pts.push([st.x, y, z]);
  }
  return pts;
}

function loftBody(stations, K, opts = {}) {
  const rings = stations.map((st) => ringPoints(st, K));
  const nR = rings.length;
  const pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i < nR; i++) {
    for (let k = 0; k < K; k++) {
      const p = rings[i][k];
      pos.push(p[0], p[1], p[2]);
      nor.push(0, 0, 0);
      uv.push(k / K, i / (nR - 1));
    }
  }
  for (let i = 0; i < nR - 1; i++) {
    for (let k = 0; k < K; k++) {
      const k2 = (k + 1) % K;
      const a = i * K + k, b = i * K + k2;
      const c = (i + 1) * K + k, d = (i + 1) * K + k2;
      idx.push(a, c, b, b, c, d);
    }
  }
  // caps
  const capFan = (ringIdx, flip) => {
    const ring = rings[ringIdx];
    let cy = 0, cz = 0;
    for (const p of ring) { cy += p[1]; cz += p[2]; }
    cy /= K; cz /= K;
    const cx = ring[0][0];
    const centre = pos.length / 3;
    pos.push(cx, cy, cz); nor.push(0, 0, 0); uv.push(0.5, 0.5);
    for (let k = 0; k < K; k++) {
      const a = ringIdx * K + k;
      const b = ringIdx * K + ((k + 1) % K);
      if (flip) idx.push(centre, b, a);
      else idx.push(centre, a, b);
    }
  };
  if (opts.capStart !== false) capFan(0, true);
  if (opts.capEnd !== false) capFan(nR - 1, false);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------
// Car spec table (original designs)
// ---------------------------------------------------------------------------
export const CARS = [
  {
    id: 'ravello',
    name: 'Ravello 2500 Sport',
    year: 1957,
    era: 'The rounded grand tourer',
    desc: 'Hand-beaten aluminium over a tubular frame. Long bonnet, tall cabin, wire wheels and more charm than downforce. Gentle, forgiving, endlessly talkative at the limit.',
    body: 0x9d2b26, trim: 0xd8c9a8, roof: 0x2a1d18,
    stats: { top: 198, accel: 8.4, grip: 6.3 },
    physics: {
      mass: 1180, power: 92, drive: 'rwd', gripF: 1.02, gripR: 1.0,
      drag: 0.62, downforce: 0.02, steer: 1.05, wheelR: 0.355,
      gearTop: 5, redline: 6200, shiftRpm: 5600,
    },
    shape: {
      L: 4.38, W: 1.62, roofY: 1.30, bonnetY: 0.80, deckY: 0.84, beltY: 0.92,
      cabinR: 0.40, cabinF: 0.66, noseY: 0.66, tailY: 0.70,
      noseW: 0.78, tailW: 0.80, haunchR: 1.05, haunchF: 1.02,
      tumble: 0.26, round: 2.25, crown: 0.12, rWind: 0.10, rRear: 0.09,
      spoiler: 'none', bumper: 'chrome', lights: 'round', archFlare: 0.06,
      roofLights: false, windshield: 'tall', exhausts: 2,
    },
  },
  {
    id: 'barchetta',
    name: 'Barchetta 750 Ventoso',
    year: 1961,
    era: 'The open roadster',
    desc: 'No roof, no pretence. A tiny windscreen, a flat crank rasp and a kerb weight you could almost carry. Rewards smooth hands and early throttle.',
    body: 0x1e5f8c, trim: 0xcfcfc6, roof: 0x20242a,
    stats: { top: 174, accel: 9.1, grip: 6.7 },
    physics: {
      mass: 880, power: 68, drive: 'rwd', gripF: 1.06, gripR: 1.03,
      drag: 0.68, downforce: 0.0, steer: 1.12, wheelR: 0.335,
      gearTop: 5, redline: 7200, shiftRpm: 6600,
    },
    shape: {
      L: 3.88, W: 1.50, roofY: 1.06, bonnetY: 0.72, deckY: 0.78, beltY: 0.80,
      cabinR: 0.46, cabinF: 0.62, noseY: 0.60, tailY: 0.66,
      noseW: 0.80, tailW: 0.84, haunchR: 1.06, haunchF: 1.02,
      tumble: 0.22, round: 2.15, crown: 0.10, rWind: 0.07, rRear: 0.05,
      spoiler: 'none', bumper: 'chrome', lights: 'round', archFlare: 0.05,
      roofLights: false, windshield: 'small', exhausts: 1,
      roadster: true,
    },
  },
  {
    id: 'tramontana',
    name: 'Tramontana 1600 Rallye',
    year: 1972,
    era: 'The works rally special',
    desc: 'Built for forest stages and gravel hairpins. Stiffer shell, roof light pod, mud flaps and a dog-leg gearbox. Never pretty, always quick.',
    body: 0xd8c23c, trim: 0x2c2c2c, roof: 0x2c2c2c,
    stats: { top: 206, accel: 7.5, grip: 7.5 },
    physics: {
      mass: 1050, power: 118, drive: 'rwd', gripF: 1.14, gripR: 1.12,
      drag: 0.60, downforce: 0.05, steer: 1.10, wheelR: 0.365,
      gearTop: 5, redline: 7600, shiftRpm: 7000,
    },
    shape: {
      L: 4.05, W: 1.70, roofY: 1.36, bonnetY: 0.86, deckY: 0.92, beltY: 0.98,
      cabinR: 0.38, cabinF: 0.64, noseY: 0.72, tailY: 0.78,
      noseW: 0.88, tailW: 0.90, haunchR: 1.06, haunchF: 1.05,
      tumble: 0.14, round: 3.3, crown: 0.04, rWind: 0.06, rRear: 0.07,
      spoiler: 'duck', bumper: 'body', lights: 'rect', archFlare: 0.11,
      roofLights: true, windshield: 'tall', exhausts: 1, mudflaps: true,
    },
  },
  {
    id: 'kestrel',
    name: 'Kestrel 300 Coda',
    year: 1974,
    era: 'The ducktail homologation special',
    desc: 'A road car shaped by the homologation rulebook. Flared arches, a kicked-up tail and a chassis that rotates beautifully on a trailing throttle.',
    body: 0xd96a1e, trim: 0x22262b, roof: 0x22262b,
    stats: { top: 233, accel: 6.3, grip: 7.9 },
    physics: {
      mass: 1120, power: 152, drive: 'rwd', gripF: 1.18, gripR: 1.20,
      drag: 0.58, downforce: 0.07, steer: 1.06, wheelR: 0.375,
      gearTop: 5, redline: 7300, shiftRpm: 6800,
    },
    shape: {
      L: 4.29, W: 1.76, roofY: 1.31, bonnetY: 0.80, deckY: 0.86, beltY: 0.90,
      cabinR: 0.36, cabinF: 0.62, noseY: 0.66, tailY: 0.74,
      noseW: 0.84, tailW: 0.92, haunchR: 1.10, haunchF: 1.05,
      tumble: 0.18, round: 2.8, crown: 0.07, rWind: 0.07, rRear: 0.12,
      spoiler: 'duck', bumper: 'body', lights: 'rect', archFlare: 0.14,
      roofLights: false, windshield: 'sloped', exhausts: 2,
    },
  },
  {
    id: 'nordwind',
    name: 'Nordwind Turbo RS',
    year: 1981,
    era: 'The whale-tail turbo widebody',
    desc: 'Forced induction, enormous rear rubber and a wing you can see from orbit. Lag, then violence. The most demanding car here — and the most rewarding.',
    body: 0x2b3f78, trim: 0x1a1d22, roof: 0x1a1d22,
    stats: { top: 268, accel: 5.2, grip: 7.3 },
    physics: {
      mass: 1210, power: 205, drive: 'rwd', gripF: 1.10, gripR: 1.22,
      drag: 0.56, downforce: 0.13, steer: 0.98, wheelR: 0.385,
      gearTop: 5, redline: 7000, shiftRpm: 6500,
      turbo: true,
    },
    shape: {
      L: 4.30, W: 1.92, roofY: 1.31, bonnetY: 0.78, deckY: 0.84, beltY: 0.90,
      cabinR: 0.36, cabinF: 0.62, noseY: 0.62, tailY: 0.72,
      noseW: 0.82, tailW: 1.0, haunchR: 1.16, haunchF: 1.10,
      tumble: 0.16, round: 2.7, crown: 0.06, rWind: 0.07, rRear: 0.13,
      spoiler: 'whale', bumper: 'body', lights: 'rect', archFlare: 0.22,
      roofLights: false, windshield: 'sloped', exhausts: 2,
    },
  },
  {
    id: 'aurora',
    name: 'Aurora 4.2 Transaxle',
    year: 1986,
    era: 'The front-engine transaxle GT',
    desc: 'Long, low and unburstable. Front V8, rear gearbox, near-perfect balance. A continent-crusher that still loves a tight mountain road.',
    body: 0xb8b2a6, trim: 0x2f3438, roof: 0x2f3438,
    stats: { top: 253, accel: 5.9, grip: 7.7 },
    physics: {
      mass: 1340, power: 190, drive: 'rwd', gripF: 1.15, gripR: 1.16,
      drag: 0.54, downforce: 0.08, steer: 1.0, wheelR: 0.38,
      gearTop: 5, redline: 6600, shiftRpm: 6100,
    },
    shape: {
      L: 4.56, W: 1.84, roofY: 1.28, bonnetY: 0.76, deckY: 0.88, beltY: 0.88,
      cabinR: 0.34, cabinF: 0.60, noseY: 0.58, tailY: 0.80,
      noseW: 0.86, tailW: 0.94, haunchR: 1.08, haunchF: 1.06,
      tumble: 0.20, round: 2.9, crown: 0.10, rWind: 0.14, rRear: 0.16,
      spoiler: 'none', bumper: 'integrated', lights: 'rect', archFlare: 0.10,
      roofLights: false, windshield: 'sloped', exhausts: 2, hatch: true,
    },
  },
  {
    id: 'strada',
    name: 'Strada Quattro 20V',
    year: 1991,
    era: 'The all-wheel-drive supercar',
    desc: 'Four driven wheels, a screaming flat-ten and a chassis that simply refuses to let go. Point it, squeeze it, and hold on.',
    body: 0xc4322e, trim: 0x1c1f22, roof: 0x1c1f22,
    stats: { top: 282, accel: 4.3, grip: 8.9 },
    physics: {
      mass: 1320, power: 268, drive: 'awd', gripF: 1.26, gripR: 1.24,
      drag: 0.52, downforce: 0.16, steer: 1.02, wheelR: 0.395,
      gearTop: 6, redline: 8200, shiftRpm: 7800,
    },
    shape: {
      L: 4.42, W: 1.94, roofY: 1.17, bonnetY: 0.68, deckY: 0.82, beltY: 0.82,
      cabinR: 0.36, cabinF: 0.64, noseY: 0.48, tailY: 0.68,
      noseW: 0.80, tailW: 0.98, haunchR: 1.14, haunchF: 1.12,
      tumble: 0.12, round: 3.1, crown: 0.05, rWind: 0.06, rRear: 0.12,
      spoiler: 'wing', bumper: 'integrated', lights: 'rect', archFlare: 0.18,
      roofLights: false, windshield: 'wedge', exhausts: 2, sideIntake: true,
    },
  },
  {
    id: 'corsa',
    name: 'Corsa Moderna 3.6',
    year: 1997,
    era: 'The modern classic',
    desc: 'Round headlights, wide haunches and a flat-six singing behind your ears. The last of the analogue ones — and the best of them.',
    body: 0x2e6b4f, trim: 0x22262a, roof: 0x22262a,
    stats: { top: 275, accel: 4.8, grip: 8.6 },
    physics: {
      mass: 1280, power: 238, drive: 'rwd', gripF: 1.22, gripR: 1.26,
      drag: 0.53, downforce: 0.12, steer: 1.04, wheelR: 0.39,
      gearTop: 6, redline: 7600, shiftRpm: 7200,
    },
    shape: {
      L: 4.26, W: 1.84, roofY: 1.28, bonnetY: 0.74, deckY: 0.86, beltY: 0.88,
      cabinR: 0.38, cabinF: 0.64, noseY: 0.62, tailY: 0.76,
      noseW: 0.86, tailW: 1.0, haunchR: 1.13, haunchF: 1.08,
      tumble: 0.18, round: 2.6, crown: 0.12, rWind: 0.11, rRear: 0.13,
      spoiler: 'lip', bumper: 'integrated', lights: 'round', archFlare: 0.14,
      roofLights: false, windshield: 'tall', exhausts: 2,
    },
  },
];

// ---------------------------------------------------------------------------
// Mesh factory
// ---------------------------------------------------------------------------
function makeWheel(radius, width, style) {
  const g = new THREE.Group();
  const tyreMat = new THREE.MeshLambertMaterial({ color: 0x191b1d });
  const rimMat = new THREE.MeshPhongMaterial({
    color: style === 'wire' ? 0xc9c4b8 : 0xb9bec4,
    shininess: 60, specular: 0x666a70,
  });
  const brakeMat = new THREE.MeshLambertMaterial({ color: 0x4a4d50 });

  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 18, 1), tyreMat);
  tyre.rotation.x = Math.PI / 2;
  tyre.castShadow = true;
  g.add(tyre);

  // tread blocks for silhouette
  const tread = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.97, width * 0.12, 5, 18), tyreMat);
  g.add(tread);

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width * 1.02, 16), rimMat);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);

  const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, width * 0.5, 14), brakeMat);
  disc.rotation.x = Math.PI / 2;
  g.add(disc);

  const spokes = style === 'wire' ? 12 : 5;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * TAU;
    const sp = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.1, radius * 0.62, width * 0.22), rimMat);
    sp.position.set(Math.cos(a) * radius * 0.31, Math.sin(a) * radius * 0.31, 0);
    sp.rotation.z = a + Math.PI / 2;
    g.add(sp);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.17, radius * 0.17, width * 1.15, 10), rimMat);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);

  return g;
}

function buildCar(spec, quality = 'high') {
  const sh = spec.shape;
  const g = new THREE.Group();
  const rng = makeRng(spec.name.length * 7919 + spec.year);

  const bodyMat = new THREE.MeshPhongMaterial({
    color: spec.body, shininess: 86, specular: 0x8b9198,
  });
  const glassMat = new THREE.MeshPhongMaterial({
    color: 0x22343f, shininess: 110, specular: 0xbfe0f0,
    transparent: true, opacity: 0.62,
  });
  const trimMat = new THREE.MeshPhongMaterial({
    color: spec.trim, shininess: 70, specular: 0x777c82,
  });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x14161a });
  const chromeMat = new THREE.MeshPhongMaterial({
    color: 0xd7dde2, shininess: 120, specular: 0xffffff,
  });
  const lightMat = new THREE.MeshPhongMaterial({
    color: 0xfff3d0, emissive: 0x8a7440, shininess: 90,
  });
  const tailMat = new THREE.MeshPhongMaterial({
    color: 0xd6352a, emissive: 0x6e120c, shininess: 60,
  });

  const L = sh.L, W = sh.W;
  const x0 = -L / 2, x1 = L / 2;

  // ----- main body silhouette -----
  const stations = [];
  const N = 34;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);          // 0 = rear, 1 = front
    const x = lerp(x0, x1, t);

    // width envelope
    let w = W / 2;
    w *= lerp(sh.tailW, sh.noseW, smoothstep(0, 1, t));
    // haunches (wheel arch bulges)
    const archR = Math.exp(-Math.pow((t - 0.17) / 0.11, 2));
    const archF = Math.exp(-Math.pow((t - 0.83) / 0.11, 2));
    w *= 1 + (sh.haunchR - 1) * archR + (sh.haunchF - 1) * archF;
    // taper the very ends
    w *= lerp(0.82, 1, smoothstep(0, 0.09, t)) * lerp(0.82, 1, smoothstep(1, 0.91, t));

    // top line (bonnet / beltline / deck)
    let yT;
    const belt = sh.beltY;
    if (t <= sh.cabinR) {
      // rear deck -> tail
      const u = t / Math.max(0.001, sh.cabinR);
      yT = lerp(sh.deckY, belt, smoothstep(0.25, 1, u));
      yT = lerp(sh.tailY, yT, smoothstep(0, 0.35, u));
    } else if (t >= sh.cabinF) {
      // bonnet -> nose
      const u = (t - sh.cabinF) / Math.max(0.001, 1 - sh.cabinF);
      yT = lerp(belt, sh.bonnetY, smoothstep(0, 0.75, u));
      yT = lerp(yT, sh.noseY, smoothstep(0.72, 1, u));
    } else {
      yT = belt + Math.sin((t - sh.cabinR) / (sh.cabinF - sh.cabinR) * Math.PI) * 0.015;
    }

    // bottom line (sill / valance)
    let yB = 0.14 + Math.pow(Math.abs(t - 0.5) * 2, 3) * 0.12;
    if (t > 0.92 || t < 0.08) yB += 0.05;

    stations.push({
      x, w, yB, yT,
      tumble: sh.tumble,
      round: sh.round,
      crown: sh.crown,
    });
  }

  const bodyGeo = loftBody(stations, 22, { capStart: true, capEnd: true });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // ----- greenhouse (cabin) -----
  if (!sh.roadster) {
    const cR = sh.cabinR, cF = sh.cabinF;
    const roofStations = [];
    const M = 16;
    for (let i = 0; i < M; i++) {
      const u = i / (M - 1);
      const t = lerp(cR - 0.02, cF + 0.02, u);
      const x = lerp(x0, x1, t);
      // roof height profile: rises over windscreen, flat, falls over rear glass
      let yTop;
      const windLen = sh.rWind, rearLen = sh.rRear;
      const a0 = 0.06 + rearLen;         // roof rear edge (u-space)
      const a1 = 0.94 - windLen;         // roof front edge
      if (u < a0) {
        yTop = lerp(sh.beltY + 0.02, sh.roofY, smoothstep(0, a0, u));
      } else if (u > a1) {
        yTop = lerp(sh.roofY, sh.beltY + 0.02, smoothstep(a1, 1, u));
      } else {
        yTop = sh.roofY + Math.sin((u - a0) / (a1 - a0) * Math.PI) * 0.012;
      }
      const wScale = 0.90 - 0.10 * smoothstep(0, 1, Math.abs(u - 0.5) * 2);
      const bodyW = W / 2 * lerp(sh.tailW, sh.noseW, smoothstep(0, 1, t));
      const w = bodyW * wScale * 0.92;
      const yB = sh.beltY - 0.06;
      roofStations.push({
        x, w, yB, yT: yTop, tumble: 0.30, round: 2.6, crown: 0.16,
      });
    }
    const roofGeo = loftBody(roofStations, 18, { capStart: true, capEnd: true });
    const canopy = new THREE.Mesh(roofGeo, glassMat);
    canopy.castShadow = true;
    g.add(canopy);

    // roof panel (body colour) — slightly above the canopy top
    const panelStations = [];
    for (let i = 0; i < M; i++) {
      const u = i / (M - 1);
      const t = lerp(cR - 0.02, cF + 0.02, u);
      const x = lerp(x0, x1, t);
      const windLen = sh.rWind, rearLen = sh.rRear;
      const a0 = 0.06 + rearLen, a1 = 0.94 - windLen;
      let yTop;
      if (u < a0) yTop = lerp(sh.beltY + 0.02, sh.roofY, smoothstep(0, a0, u));
      else if (u > a1) yTop = lerp(sh.roofY, sh.beltY + 0.02, smoothstep(a1, 1, u));
      else yTop = sh.roofY + Math.sin((u - a0) / (a1 - a0) * Math.PI) * 0.012;
      if (u < a0 + 0.08 || u > a1 - 0.08) {
        panelStations.push(null);
        continue;
      }
      const bodyW = W / 2 * lerp(sh.tailW, sh.noseW, smoothstep(0, 1, t));
      panelStations.push({
        x, w: bodyW * 0.62, yB: yTop - 0.16, yT: yTop + 0.012,
        tumble: 0.22, round: 3.2, crown: 0.1,
      });
    }
    const valid = panelStations.filter(Boolean);
    if (valid.length > 3) {
      const roofPanel = new THREE.Mesh(loftBody(valid, 14, {}), bodyMat);
      roofPanel.castShadow = true;
      g.add(roofPanel);
    }

    // A-pillars + B-pillars
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.55, 0.075), trimMat);
      const t = lerp(cR, cF, 0.9);
      pillar.position.set(lerp(x0, x1, t), sh.beltY + 0.28, side * W * 0.36);
      pillar.rotation.z = -0.55;
      pillar.rotation.x = side * 0.12;
      g.add(pillar);
      const bp = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.52, 0.075), trimMat);
      const t2 = lerp(cR, cF, 0.1);
      bp.position.set(lerp(x0, x1, t2), sh.beltY + 0.26, side * W * 0.36);
      bp.rotation.z = 0.42;
      g.add(bp);
    }
  } else {
    // roadster: small windscreen + tonneau humps
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, W * 0.66), glassMat);
    const t = lerp(sh.cabinR, sh.cabinF, 0.85);
    screen.position.set(lerp(x0, x1, t), sh.beltY + 0.16, 0);
    screen.rotation.z = -0.55;
    g.add(screen);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, W * 0.68), chromeMat);
    frame.position.set(lerp(x0, x1, t) + 0.02, sh.beltY + 0.32, 0);
    frame.rotation.z = -0.55;
    g.add(frame);
    for (const side of [-1, 1]) {
      const hump = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), bodyMat);
      hump.scale.set(1.5, 0.6, 1.0);
      hump.position.set(lerp(x0, x1, 0.32), sh.beltY + 0.1, side * W * 0.26);
      g.add(hump);
    }
  }

  // ----- wheel arch shadows -----
  const archXs = [
    { x: lerp(x0, x1, 0.17), r: sh.archFlare },
    { x: lerp(x0, x1, 0.83), r: sh.archFlare },
  ];
  const wheelR = spec.physics.wheelR;
  for (const a of archXs) {
    for (const side of [-1, 1]) {
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(wheelR * 1.16, 0.055 + a.r * 0.35, 6, 14, Math.PI),
        darkMat
      );
      arch.position.set(a.x, wheelR + 0.03, side * (W / 2 * 0.94));
      arch.rotation.y = side > 0 ? 0 : Math.PI;
      arch.rotation.x = 0;
      g.add(arch);
      if (a.r > 0.1) {
        const flare = new THREE.Mesh(
          new THREE.TorusGeometry(wheelR * 1.2, 0.075 + a.r * 0.55, 6, 14, Math.PI),
          bodyMat
        );
        flare.position.set(a.x, wheelR + 0.03, side * (W / 2 * 0.97));
        flare.rotation.y = side > 0 ? 0 : Math.PI;
        g.add(flare);
      }
    }
  }

  // ----- wheels -----
  const wheels = [];
  const track = W / 2 * 0.90;
  const wheelStyle = spec.id === 'ravello' || spec.id === 'barchetta' ? 'wire' : 'cast';
  const positions = [
    { x: lerp(x0, x1, 0.17), z: track, front: false },
    { x: lerp(x0, x1, 0.17), z: -track, front: false },
    { x: lerp(x0, x1, 0.83), z: track, front: true },
    { x: lerp(x0, x1, 0.83), z: -track, front: true },
  ];
  for (const p of positions) {
    const w = makeWheel(wheelR, 0.24 + (sh.archFlare > 0.15 ? 0.06 : 0), wheelStyle);
    w.position.set(p.x, wheelR, p.z);
    if (p.z < 0) w.rotation.y = Math.PI;
    w.userData.wheelMark = true;
    w.userData.front = p.front;
    g.add(w);
    wheels.push({ group: w, front: p.front, baseZ: p.z });
  }

  // ----- bumpers -----
  const bumperH = 0.16, bumperY = 0.36;
  const bMat = sh.bumper === 'chrome' ? chromeMat : (sh.bumper === 'integrated' ? bodyMat : trimMat);
  const frontB = new THREE.Mesh(new THREE.BoxGeometry(0.22, bumperH + 0.1, W * 0.92), bMat);
  frontB.position.set(x1 - 0.12, bumperY, 0);
  g.add(frontB);
  const rearB = new THREE.Mesh(new THREE.BoxGeometry(0.22, bumperH + 0.1, W * 0.92), bMat);
  rearB.position.set(x0 + 0.12, bumperY, 0);
  g.add(rearB);

  // ----- grille / intake -----
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, W * 0.42), darkMat);
  grille.position.set(x1 - 0.06, 0.52, 0);
  g.add(grille);
  for (let i = 0; i < 5; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.025, W * 0.4), chromeMat);
    slat.position.set(x1 - 0.1, 0.44 + i * 0.038, 0);
    g.add(slat);
  }
  if (sh.sideIntake) {
    for (const side of [-1, 1]) {
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.1), darkMat);
      intake.position.set(lerp(x0, x1, 0.32), 0.62, side * (W / 2 * 0.99));
      g.add(intake);
    }
  }

  // ----- headlights -----
  const lightY = sh.noseY + 0.12;
  if (sh.lights === 'round') {
    for (const side of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.035, 8, 14), chromeMat);
      ring.position.set(x1 - 0.16, lightY, side * W * 0.32);
      ring.rotation.y = Math.PI / 2;
      g.add(ring);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), lightMat);
      lamp.position.set(x1 - 0.18, lightY, side * W * 0.32);
      lamp.scale.set(0.55, 1, 1);
      g.add(lamp);
    }
  } else {
    for (const side of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.34), lightMat);
      lamp.position.set(x1 - 0.14, lightY, side * W * 0.31);
      g.add(lamp);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.38), trimMat);
      hood.position.set(x1 - 0.12, lightY, side * W * 0.31);
      g.add(hood);
    }
  }

  // ----- taillights -----
  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.30), tailMat);
    tl.position.set(x0 + 0.1, sh.tailY - 0.16, side * W * 0.30);
    g.add(tl);
  }

  // ----- exhausts -----
  for (let i = 0; i < sh.exhausts; i++) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.22, 8), chromeMat);
    ex.rotation.z = Math.PI / 2;
    const off = sh.exhausts === 1 ? 0.34 : (i === 0 ? 0.30 : -0.30);
    ex.position.set(x0 - 0.02, 0.28, off * W * 0.5 + (sh.exhausts === 1 ? 0 : 0));
    if (sh.exhausts === 1) ex.position.z = 0.34;
    g.add(ex);
  }

  // ----- mirrors -----
  if (!sh.roadster || true) {
    for (const side of [-1, 1]) {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.14, 6), trimMat);
      const t = lerp(cabinT(sh), 0, 0) || 0.55;
      const tx = lerp(x0, x1, sh.cabinF - 0.02);
      stalk.position.set(tx, sh.beltY + 0.12, side * (W / 2 * 0.92));
      stalk.rotation.x = Math.PI / 2;
      g.add(stalk);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.05), bodyMat);
      cap.position.set(tx, sh.beltY + 0.16, side * (W / 2 * 0.98));
      g.add(cap);
    }
  }

  // ----- door lines -----
  for (const side of [-1, 1]) {
    for (const t of [0.40, 0.68]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.5, 0.012), darkMat);
      line.position.set(lerp(x0, x1, t), sh.beltY - 0.28, side * (W / 2 * 0.985));
      g.add(line);
    }
    // door handle
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.03), chromeMat);
    handle.position.set(lerp(x0, x1, 0.56), sh.beltY - 0.12, side * (W / 2 * 1.005));
    g.add(handle);
  }

  // ----- spoilers -----
  const spoilerY = sh.deckY;
  if (sh.spoiler === 'duck') {
    for (const side of [-1, 1]) {
      const duck = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, W * 0.36), bodyMat);
      duck.position.set(x0 + 0.42, spoilerY + 0.12, side * W * 0.22);
      duck.rotation.z = -0.22;
      duck.rotation.x = side * 0.06;
      g.add(duck);
    }
  } else if (sh.spoiler === 'whale') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, W * 0.96), bodyMat);
    wing.position.set(x0 + 0.36, spoilerY + 0.34, 0);
    wing.rotation.z = -0.13;
    g.add(wing);
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.06), bodyMat);
      strut.position.set(x0 + 0.42, spoilerY + 0.2, side * W * 0.32);
      strut.rotation.z = -0.25;
      g.add(strut);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.16), darkMat);
      plate.position.set(x0 + 0.42, spoilerY + 0.36, side * W * 0.44);
      g.add(plate);
    }
  } else if (sh.spoiler === 'wing') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.055, W * 0.9), trimMat);
    wing.position.set(x0 + 0.30, spoilerY + 0.30, 0);
    wing.rotation.z = -0.16;
    g.add(wing);
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.05), trimMat);
      strut.position.set(x0 + 0.32, spoilerY + 0.16, side * W * 0.30);
      g.add(strut);
    }
  } else if (sh.spoiler === 'lip') {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, W * 0.82), bodyMat);
    lip.position.set(x0 + 0.22, spoilerY + 0.06, 0);
    lip.rotation.z = -0.18;
    g.add(lip);
  }

  // ----- roof light pod (rally) -----
  if (sh.roofLights) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.13, W * 0.42), trimMat);
    const t = lerp(sh.cabinR, sh.cabinF, 0.78);
    pod.position.set(lerp(x0, x1, t), sh.roofY + 0.10, 0);
    g.add(pod);
    for (let i = 0; i < 4; i++) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 10), lightMat);
      lamp.rotation.z = Math.PI / 2;
      lamp.position.set(lerp(x0, x1, t) + 0.12, sh.roofY + 0.10, (i - 1.5) * W * 0.09);
      g.add(lamp);
    }
  }

  // ----- mudflaps -----
  if (sh.mudflaps) {
    for (const p of positions) {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.3, 0.28), darkMat);
      flap.position.set(p.x + (p.front ? -0.42 : 0.42), wheelR * 0.62, p.z);
      g.add(flap);
    }
  }

  // ----- side stripes / racing roundel -----
  {
    const canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f2f0ea';
    ctx.beginPath(); ctx.arc(64, 64, 58, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1c2024';
    ctx.font = 'bold 72px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const num = 3 + (spec.year % 30);
    ctx.fillText(String(num), 64, 68);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    for (const side of [-1, 1]) {
      const disc = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), new THREE.MeshBasicMaterial({
        map: tex, transparent: true,
      }));
      disc.position.set(lerp(x0, x1, 0.52), sh.beltY - 0.30, side * (W / 2 * 1.012));
      disc.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      g.add(disc);
    }
  }

  // ----- bonnet vents / NACA-ish detail -----
  if (spec.year > 1975) {
    for (const side of [-1, 1]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.16), darkMat);
      vent.position.set(lerp(x0, x1, 0.74), sh.bonnetY + 0.03, side * W * 0.18);
      g.add(vent);
    }
  }

  g.userData.wheels = wheels;
  g.userData.spec = spec;
  return g;
}

function cabinT(sh) { return sh.cabinF; }

const cache = new Map();
export function buildCarInstance(id, quality = 'high') {
  const key = id + ':' + quality;
  let src = cache.get(key);
  if (!src) {
    const spec = CARS.find((c) => c.id === id) || CARS[0];
    src = buildCar(spec, quality);
    cache.set(key, src);
  }
  const mesh = src.clone(true);
  const wheels = [];
  mesh.traverse((o) => {
    if (o.userData && o.userData.wheelMark) wheels.push(o);
  });
  mesh.userData.wheels = wheels;
  mesh.userData.spec = src.userData.spec;
  return mesh;
}

export { buildCar };
