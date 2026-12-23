import * as THREE from 'three';

export const ROAD_HALF = 6.6;
export const SHOULDER = 2.2;
export const START_S = 40;
export const FINISH_MARGIN = 26;

// Normandie-inspired point-to-point route: forest -> farmland -> village -> hills -> canyon -> finish
const CONTROL_POINTS = [
  [0, 0.0, 30],
  [0, 0.0, -40],
  [4, 0.5, -110],
  [22, 1.6, -175],
  [34, 2.6, -235],
  [26, 3.2, -295],
  [2, 3.6, -345],
  [-42, 4.0, -390],
 [-95, 4.8, -435],
 [-130, 6.0, -495],
 [-136, 7.2, -565],
 [-106, 7.8, -625],
 [ -58, 7.2, -662],
 [ -16, 6.4, -702],
 [  34, 6.8, -744],
 [  76, 8.2, -804],
 [  92, 10.0, -874],
 [  64, 11.4, -944],
 [  12, 11.2, -994],
 [ -42, 10.0, -1044],
 [ -94, 9.2, -1104],
 [-124, 8.8, -1174],
 [-112, 8.2, -1254],
 [ -70, 7.4, -1322],
 [ -10, 6.6, -1372],
 [  60, 6.2, -1412],
 [ 120, 6.4, -1462],
 [ 152, 7.4, -1542],
 [ 142, 8.2, -1622],
 [ 112, 8.6, -1692],
 [  92, 8.8, -1762],
 [  92, 8.8, -1830],
];

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function createTrack() {
  const curve = new THREE.CatmullRomCurve3(
    CONTROL_POINTS.map(p => new THREE.Vector3(p[0], p[1], p[2])),
    false,
    'centripetal',
    0.5
  );

  const N = 1100;
  const raw = curve.getSpacedPoints(N);
  const samples = [];
  let total = 0;
  for (let i = 0; i <= N; i++) {
    const p = raw[i];
    if (i > 0) total += p.distanceTo(raw[i - 1]);
    samples.push({ p: p.clone(), s: total, t: 0, tx: 0, ty: 0, tz: -1, lx: -1, ly: 0, lz: 0, curv: 0 });
  }
  for (let i = 0; i <= N; i++) {
    const a = samples[Math.max(0, i - 2)].p;
    const b = samples[Math.min(N, i + 2)].p;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const lxz = Math.hypot(dx, dz) || 1;
    const l3 = Math.hypot(dx, dy, dz) || 1;
    const s = samples[i];
    s.tx = dx / lxz; s.tz = dz / lxz; s.ty = dy / l3;
    // left normal on XZ plane
    s.lx = s.tz; s.lz = -s.tx;
    s.t = s.s / total;
  }
  for (let i = 0; i <= N; i++) {
    const a = samples[Math.max(0, i - 3)];
    const b = samples[Math.min(N, i + 3)];
    const dot = Math.max(-1, Math.min(1, a.tx * b.tx + a.tz * b.tz));
    const ang = Math.acos(dot);
    const ds = Math.max(0.01, b.s - a.s);
    samples[i].curv = ang / ds;
  }

  const track = {
    curve, samples, total, N,
    startS: START_S,
    finishS: total - FINISH_MARGIN,
  };

  // ---------- nearest sample lookup ----------
  track.infoAt = function (x, z, hint = -1, window = 28) {
    let best = 0, bestD = Infinity;
    if (hint >= 0) {
      const a = Math.max(0, hint - window), b = Math.min(N, hint + window);
      for (let i = a; i <= b; i++) {
        const dx = x - samples[i].p.x, dz = z - samples[i].p.z;
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
    }
    if (hint < 0 || bestD > 900) {
      bestD = Infinity;
      for (let i = 0; i <= N; i += 6) {
        const dx = x - samples[i].p.x, dz = z - samples[i].p.z;
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
      const a = Math.max(0, best - 8), b = Math.min(N, best + 8);
      bestD = Infinity;
      for (let i = a; i <= b; i++) {
        const dx = x - samples[i].p.x, dz = z - samples[i].p.z;
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
    }
    const p = samples[best];
    const rx = x - p.p.x, rz = z - p.p.z;
    const lateral = rx * p.lx + rz * p.lz;
    const along = rx * p.tx + rz * p.tz;
    const s = Math.max(0, Math.min(total, p.s + along));
    return {
      index: best, s, t: s / total, lateral, dist: Math.abs(lateral),
      p: p.p, tx: p.tx, ty: p.ty, tz: p.tz, lx: p.lx, lz: p.lz, curv: p.curv,
    };
  };

  track.sampleAtS = function (s) {
    s = Math.max(0, Math.min(total, s));
    let lo = 0, hi = N;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].s < s) lo = mid; else hi = mid;
    }
    const a = samples[lo], b = samples[hi];
    const f = (s - a.s) / Math.max(0.0001, b.s - a.s);
    return {
      x: a.p.x + (b.p.x - a.p.x) * f,
      y: a.p.y + (b.p.y - a.p.y) * f,
      z: a.p.z + (b.p.z - a.p.z) * f,
      tx: a.tx + (b.tx - a.tx) * f,
      ty: a.ty + (b.ty - a.ty) * f,
      tz: a.tz + (b.tz - a.tz) * f,
      lx: a.lx + (b.lx - a.lx) * f,
      lz: a.lz + (b.lz - a.lz) * f,
      s,
    };
  };

  // ---------- terrain height & colour ----------
  function hash2(ix, iz) {
    let h = ix * 374761393 + iz * 668265263;
    h = (h ^ (h >> 13)) * 1274126177;
    h = h ^ (h >> 16);
    return ((h >>> 0) % 10000) / 10000;
  }

  let flatExtra = 15;

  function terrainAt(x, z, info) {
    const p = info.p;
    const d = info.dist;
    const t = info.t;
    const roadY = p.y;
    const flatD = ROAD_HALF + SHOULDER + 0.6 + flatExtra;
    let y;
    if (d <= flatD) {
      y = roadY - 0.1;
    } else {
      const dd = d - flatD;
      const canyon = smoothstep(0.70, 0.76, t) * (1 - smoothstep(0.985, 1.0, t) * 0.5);
      const hill = 0.25 + dd * 0.09
        + 5.4 * Math.sin(x * 0.0085 + 1.3) * Math.cos(z * 0.0072)
        + 2.1 * Math.sin(x * 0.021 + z * 0.014)
        + 0.6 * Math.sin(x * 0.04 - z * 0.03);
      const canyonWall = Math.min(34, dd * 0.27 + 1.0 * Math.sin(x * 0.045) * Math.sin(z * 0.035) + 0.45 * Math.sin(x * 0.11 + z * 0.07));
      y = roadY + (1 - canyon) * Math.min(42, Math.max(0, hill)) + canyon * canyonWall;
      y = roadY + (y - roadY) * smoothstep(0, 24, dd);
    }
    return y;
  }

  function groundY(x, z, hint = -1) {
    const info = track.infoAt(x, z, hint);
    const flatD = ROAD_HALF + SHOULDER + 0.6 + flatExtra;
    if (info.dist <= flatD) return info.p.y - 0.1;
    return terrainAt(x, z, info);
  }

  track.setFlatExtra = (v) => { flatExtra = v; };

  function terrainColor(x, z, info, y, roadY) {
    const t = info.t, d = info.dist;
    const n = (Math.sin(x * 0.13 + z * 0.07) + Math.sin(x * 0.031 - z * 0.043) * 1.5) * 0.5;
    const nFine = (Math.sin(x * 0.31 + z * 0.23) + Math.sin(x * 0.17 - z * 0.29)) * 0.5;
    let r, g, b;
    const forest = 1 - smoothstep(0.17, 0.23, t);
    const farmland = smoothstep(0.17, 0.23, t) * (1 - smoothstep(0.56, 0.62, t));
    const village = smoothstep(0.56, 0.62, t) * (1 - smoothstep(0.68, 0.73, t));
    const canyon = smoothstep(0.68, 0.73, t);

    // base meadow grass
    let cr = 0.20, cg = 0.38, cb = 0.12;
    // forest floor: dark moss with autumn leaf litter
    if (forest > 0) {
      const a = 0.5 + 0.5 * Math.sin(x * 0.09 + z * 0.04) * Math.cos(z * 0.07);
      const litter = smoothstep(0.45, 0.8, a);
      const fr = 0.16 + 0.14 * litter + 0.03 * nFine;
      const fg = 0.24 - 0.06 * litter + 0.03 * nFine;
      const fb = 0.09 + 0.02 * litter;
      cr = cr * (1 - forest) + fr * forest;
      cg = cg * (1 - forest) + fg * forest;
      cb = cb * (1 - forest) + fb * forest;
    }
    // patchwork farmland fields
    if (farmland > 0) {
      const cs = 62;
      const ix = Math.floor((x + 420) / cs + Math.sin(z * 0.004) * 0.75);
      const iz = Math.floor((z - 180) / cs + Math.cos(x * 0.004) * 0.75);
      const h = hash2(ix, iz);
      const h2 = hash2(ix + 17, iz - 9);
      let fr, fg, fb;
      if (h < 0.26) { fr = 0.70; fg = 0.58; fb = 0.25; }       // wheat / stubble
      else if (h < 0.46) { fr = 0.42; fg = 0.55; fb = 0.20; }  // young crop
      else if (h < 0.66) { fr = 0.28; fg = 0.44; fb = 0.16; }  // pasture
      else if (h < 0.84) { fr = 0.44; fg = 0.31; fb = 0.18; }  // ploughed earth
      else { fr = 0.62; fg = 0.58; fb = 0.22; }                // golden meadow
      // subtle inside-field variation
      const row = 1 + 0.06 * Math.sin((x + z * 0.5) * 0.35 + h2 * 6.28);
      const k = farmland * 0.9;
      cr = cr * (1 - k) + fr * row * k;
      cg = cg * (1 - k) + fg * row * k;
      cb = cb * (1 - k) + fb * k;
    }
    // village lawns
    if (village > 0) {
      const k = village * 0.9;
      cr = cr * (1 - k) + 0.24 * k;
      cg = cg * (1 - k) + 0.42 * k;
      cb = cb * (1 - k) + 0.15 * k;
    }
    // canyon rock and scrub
    if (canyon > 0) {
      const a = 0.5 + 0.5 * Math.sin(x * 0.06 + z * 0.04);
      const scrub = smoothstep(0.55, 0.8, 0.5 + 0.5 * Math.sin(x * 0.022 - z * 0.018));
      const rr = (0.50 + 0.08 * a) * (1 - scrub * 0.45) + 0.30 * scrub * 0.45;
      const rg = (0.42 + 0.06 * a) * (1 - scrub * 0.45) + 0.34 * scrub * 0.45;
      const rb = (0.29 + 0.05 * a) * (1 - scrub * 0.45) + 0.17 * scrub * 0.45;
      const k = canyon * 0.94;
      cr = cr * (1 - k) + rr * k;
      cg = cg * (1 - k) + rg * k;
      cb = cb * (1 - k) + rb * k;
    }
    // dirt verge and shoulder
    const shoulderK = 1 - smoothstep(ROAD_HALF - 0.5, ROAD_HALF + SHOULDER + 2.8, d);
    if (shoulderK > 0) {
      cr = cr * (1 - shoulderK) + 0.43 * shoulderK;
      cg = cg * (1 - shoulderK) + 0.36 * shoulderK;
      cb = cb * (1 - shoulderK) + 0.25 * shoulderK;
    }
    // fine noise shading
    const shade = 1 + n * 0.075 + nFine * 0.035;
    return [Math.min(1, cr * shade), Math.min(1, cg * shade), Math.min(1, cb * shade)];
  }

  track.terrainAt = terrainAt;
  track.groundY = groundY;
  track.terrainColor = terrainColor;

  // ---------- road ribbon ----------
  const roadTex = makeRoadTexture();
  const roadGeo = buildRibbon(samples, -ROAD_HALF, ROAD_HALF, 0.03, 1, 0);
  roadGeo.setAttribute('uv', roadUv(samples, 1));
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTex, roughness: 0.92, metalness: 0.0, color: 0xffffff,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;

  const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x857454, roughness: 1 });
  const shoulderGeo = buildShoulders(samples);
  const shoulderMesh = new THREE.Mesh(shoulderGeo, shoulderMat);
  shoulderMesh.receiveShadow = true;

  track.roadMesh = roadMesh;
  track.shoulderMesh = shoulderMesh;
  track.roadTex = roadTex;

  return track;
}

function buildRibbon(samples, offL, offR, lift, u0, u1) {
  const pos = [], idx = [];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const y = s.p.y + lift;
    pos.push(
      s.p.x + s.lx * offL, y, s.p.z + s.lz * offL,
      s.p.x + s.lx * offR, y, s.p.z + s.lz * offR
    );
    if (i < samples.length - 1) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function roadUv(samples, vScale) {
  const uv = [];
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i].s / 9;
    uv.push(0, v, 1, v);
  }
  return new THREE.Float32BufferAttribute(uv, 2);
}

function buildShoulders(samples) {
  const pos = [], idx = [];
  const segs = [
    [-ROAD_HALF - SHOULDER, -ROAD_HALF + 0.02, -0.03],
    [ROAD_HALF - 0.02, ROAD_HALF + SHOULDER, -0.03],
  ];
  for (const [a, b, lift] of segs) {
    const base = pos.length / 3;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      pos.push(
        s.p.x + s.lx * a, s.p.y + lift, s.p.z + s.lz * a,
        s.p.x + s.lx * b, s.p.y + lift, s.p.z + s.lz * b
      );
      if (i < samples.length - 1) {
        const k = base + i * 2;
        idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function makeRoadTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const x = c.getContext('2d');
  x.fillStyle = '#4a4b4c';
  x.fillRect(0, 0, 512, 512);
  // asphalt grain
  for (let i = 0; i < 14000; i++) {
    const v = 55 + Math.floor(Math.random() * 55);
    x.fillStyle = `rgba(${v},${v},${v + 4},${0.18 + Math.random() * 0.25})`;
    x.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  // subtle tyre wear bands
  for (const cx of [150, 362]) {
    const g = x.createLinearGradient(cx - 55, 0, cx + 55, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(20,20,20,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g;
    x.fillRect(cx - 55, 0, 110, 512);
  }
  // edge lines (road half = 6.6m, texture spans 13.2m)
  x.fillStyle = '#e9e4d4';
  x.fillRect(18, 0, 12, 512);
  x.fillRect(482, 0, 12, 512);
  // centre dashes
  x.fillStyle = '#e6d8a8';
  for (let y = 0; y < 512; y += 128) x.fillRect(249, y + 20, 14, 72);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildTerrain(track, seg = 150) {
  const SIZE = 3000, SEG = seg;
  const cx = 0, cz = -900;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx;
    const z = pos.getZ(i) + cz;
    const info = track.infoAt(x, z, -1);
    const y = track.terrainAt(x, z, info);
    pos.setXYZ(i, x, y, z);
    const col = track.terrainColor(x, z, info, y, info.p.y);
    colors[i * 3] = col[0]; colors[i * 3 + 1] = col[1]; colors[i * 3 + 2] = col[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}
