import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function makeProfile(keys, n) {
  const curve = new THREE.CatmullRomCurve3(
    keys.map(k => new THREE.Vector3(k[0], k[1], k[2])), false, 'centripetal', 0.5
  );
  const st = [];
  for (let i = 0; i < n; i++) {
    const v = curve.getPoint(i / (n - 1));
    st.push({ zf: v.x, wf: v.y, top: v.z });
  }
  function at(zf) {
    if (zf >= st[0].zf) return { ...st[0] };
    const last = st[st.length - 1];
    if (zf <= last.zf) return { ...last };
    for (let i = 0; i < st.length - 1; i++) {
      const a = st[i], b = st[i + 1];
      if (zf <= a.zf && zf >= b.zf) {
        const t = (a.zf - zf) / Math.max(1e-6, a.zf - b.zf);
        return {
          zf,
          wf: a.wf + (b.wf - a.wf) * t,
          top: a.top + (b.top - a.top) * t,
        };
      }
    }
    return { ...last };
  }
  return { st, at };
}

function sePoint(a, b, yc, theta, p) {
  const c = Math.cos(theta), s = Math.sin(theta);
  return {
    x: a * Math.sign(c) * Math.pow(Math.abs(c), p),
    y: yc + b * Math.sign(s) * Math.pow(Math.abs(s), p),
  };
}

function loftGeometry(rings, closeCaps) {
  const M = rings[0].pts.length;
  const pos = [];
  const idx = [];
  for (let i = 0; i < rings.length; i++) {
    for (let j = 0; j < M; j++) {
      const pt = rings[i].pts[j];
      pos.push(pt.x, pt.y, rings[i].z);
    }
  }
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < M; j++) {
      const a = i * M + j;
      const b = i * M + (j + 1) % M;
      const c = (i + 1) * M + j;
      const d = (i + 1) * M + (j + 1) % M;
      idx.push(a, c, b, b, c, d);
    }
  }
  if (closeCaps) {
    // rear cap (+Z)
    const r0 = rings[0];
    let c0 = r0.pts.reduce((s, p) => { s.x += p.x / M; s.y += p.y / M; return s; }, { x: 0, y: 0 });
    const ci0 = pos.length / 3;
    pos.push(c0.x, c0.y, r0.z);
    for (let j = 0; j < M; j++) idx.push(ci0, j, (j + 1) % M);
    // front cap (-Z)
    const rl = rings[rings.length - 1];
    let cl = rl.pts.reduce((s, p) => { s.x += p.x / M; s.y += p.y / M; return s; }, { x: 0, y: 0 });
    const cil = pos.length / 3;
    pos.push(cl.x, cl.y, rl.z);
    const base = (rings.length - 1) * M;
    for (let j = 0; j < M; j++) idx.push(cil, base + (j + 1) % M, base + j);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function patchGeometry(samples, mirror) {
  // samples[i][j] = {x, y, z}; rows i, cols j
  const rows = samples.length, cols = samples[0].length;
  const pos = [];
  for (const row of samples) for (const p of row) pos.push(p.x, p.y, p.z);
  const idx = [];
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
      if (mirror) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function makeRoundelTexture(number) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 256, 256);
  x.beginPath(); x.arc(128, 128, 110, 0, Math.PI * 2);
  x.fillStyle = '#f6f1e4'; x.fill();
  x.lineWidth = 13; x.strokeStyle = '#1b1b1b'; x.stroke();
  x.fillStyle = '#1b1b1b';
  x.font = 'bold 124px Georgia';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(number, 128, 138);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function mergeByMaterial(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const meshes = [];
  group.traverse(o => { if (o.isMesh) meshes.push(o); });
  const buckets = new Map();
  for (const o of meshes) {
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(m);
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    }
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(g);
  }
  for (const o of meshes) o.parent.remove(o);
  for (const [mat, geos] of buckets) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    group.add(mesh);
  }
}

export function buildCar(cfg) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const L = cfg.length, W = cfg.width, H = cfg.height;
  const f = H / 1.30;
  const L2 = L / 2;
  const zWheelF = -cfg.wheelbase / 2;
  const zWheelR = cfg.wheelbase / 2;

  // ---------- materials ----------
  const paint = new THREE.MeshPhysicalMaterial({
    color: cfg.color, metalness: 0.42, roughness: 0.28,
    clearcoat: 1.0, clearcoatRoughness: 0.08, envMapIntensity: 1.35,
  });
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: cfg.accent, metalness: 0.12, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.2,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x0b1418, metalness: 0.35, roughness: 0.04, clearcoat: 1,
    transparent: true, opacity: 0.9, envMapIntensity: 2.2,
  });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe9e9e4, metalness: 1.0, roughness: 0.14, envMapIntensity: 1.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x131313, metalness: 0.35, roughness: 0.55 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.96, metalness: 0 });
  const rimMat = new THREE.MeshStandardMaterial({ color: cfg.rim, metalness: 0.95, roughness: 0.22, envMapIntensity: 1.7 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xffeaa8, emissiveIntensity: 0.9, roughness: 0.1, metalness: 0.1 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xd8241a, emissive: 0x8a120a, emissiveIntensity: 0.7, roughness: 0.25 });
  const amberMat = new THREE.MeshStandardMaterial({ color: 0xff9a1e, emissive: 0xd06a00, emissiveIntensity: 0.55, roughness: 0.3 });

  // ---------- body profile ----------
  const bodyKeys = [
    [0.500, 0.80, 0.76],
    [0.470, 0.90, 0.81],
    [0.410, 0.97, 0.865],
    [0.320, 1.00, 0.895],
    [0.180, 1.00, 0.905],
    [0.000, 1.00, 0.905],
    [-0.160, 0.995, 0.895],
    [-0.270, 0.97, 0.855],
    [-0.360, 0.93, 0.79],
    [-0.430, 0.88, 0.70],
    [-0.480, 0.82, 0.60],
    [-0.500, 0.72, 0.51],
  ];
  const bodyProf = makeProfile(bodyKeys, 34);
  const fenderSigma = L * 0.068;
  const wheelBump = (z) =>
    Math.exp(-((z - zWheelF) ** 2) / (2 * fenderSigma ** 2)) +
    Math.exp(-((z - zWheelR) ** 2) / (2 * fenderSigma ** 2));
  const frontFenderBump = (z) =>
    Math.exp(-((z + L * 0.435) ** 2) / (2 * (L * 0.062) ** 2));
  const bodyDimsAt = (zf) => {
    const z = zf * L;
    const k = bodyProf.at(zf);
    const bump = wheelBump(z);
    const fb = frontFenderBump(z);
    const yBottom = f * (0.22 + 0.065 * smoothstep(0.34, 0.50, Math.abs(zf)));
    const a = W * 0.455 * k.wf + W * 0.05 * bump + W * 0.03 * fb;
    const yTop = Math.max(yBottom + 0.06, f * k.top + f * 0.055 * bump + f * 0.06 * fb);
    return { a, yTop, yBottom, yc: (yTop + yBottom) / 2, b: (yTop - yBottom) / 2 };
  };

  const M = 32;
  const bodyRings = bodyProf.st.map((k, i) => {
    const { a, yTop, yBottom } = bodyDimsAt(k.zf);
    const yc = (yTop + yBottom) / 2, b = (yTop - yBottom) / 2;
    const pts = [];
    for (let j = 0; j < M; j++) pts.push(sePoint(a, b, yc, (j / M) * Math.PI * 2, 0.62));
    return { z: k.zf * L, pts };
  });
  body.add(new THREE.Mesh(loftGeometry(bodyRings, true), paint));

  // ---------- canopy / fastback ----------
  const canopyKeys = [
    [0.470, 0.25, 0.86],
    [0.430, 0.42, 0.92],
    [0.350, 0.55, 1.03],
    [0.250, 0.62, 1.155],
    [0.140, 0.655, 1.22],
    [0.030, 0.66, 1.24],
    [-0.030, 0.645, 1.205],
    [-0.085, 0.625, 1.11],
    [-0.135, 0.59, 0.98],
    [-0.175, 0.55, 0.86],
  ];
  const canopyProf = makeProfile(canopyKeys, 24);
  const cabBot = 0.80 * f;
  const canopyDimsAt = (zf) => {
    const k = canopyProf.at(zf);
    const a = k.wf * W * 0.5;
    const yTop = k.top * f;
    const yBottom = cabBot;
    return { a, yTop, yBottom, yc: (yTop + yBottom) / 2, b: (yTop - yBottom) / 2 };
  };
  const CM = 28;
  const canopyRings = canopyProf.st.map(k => {
    const { a, yc, b } = canopyDimsAt(k.zf);
    const pts = [];
    for (let j = 0; j < CM; j++) pts.push(sePoint(a, b, yc, (j / CM) * Math.PI * 2, 0.72));
    return { z: k.zf * L, pts };
  });
  body.add(new THREE.Mesh(loftGeometry(canopyRings, true), paint));

  // ---------- glass panels (conforming patches over the canopy) ----------
  const canopySurface = (zf, theta, offset = 0) => {
    const { a, yc, b } = canopyDimsAt(zf);
    const p = sePoint(a, b, yc, theta, 0.72);
    const s = 1 + offset;
    return { x: p.x * s, y: yc + (p.y - yc) * s, z: zf * L };
  };
  const makePatch = (z0, z1, th0, th1, rows, cols, mirror) => {
    const grid = [];
    for (let i = 0; i < rows; i++) {
      const zf = z0 + (z1 - z0) * (i / (rows - 1));
      const row = [];
      for (let j = 0; j < cols; j++) {
        const th = THREE.MathUtils.degToRad(th0 + (th1 - th0) * (j / (cols - 1)));
        const p = canopySurface(zf, th, 0.022);
        if (mirror) p.x = -p.x;
        row.push(p);
      }
      grid.push(row);
    }
    return patchGeometry(grid, mirror);
  };
  // windshield
  body.add(new THREE.Mesh(makePatch(-0.066, -0.176, 42, 138, 6, 11, false), glass));
  // rear window (fastback)
  body.add(new THREE.Mesh(makePatch(0.432, 0.252, 42, 138, 7, 11, false), glass));
  // side windows
  body.add(new THREE.Mesh(makePatch(0.178, -0.064, -30, 44, 6, 8, false), glass));
  body.add(new THREE.Mesh(makePatch(0.178, -0.064, -30, 44, 6, 8, true), glass));

  // window trim strips (thin dark outline)
  const trimMat = dark;

  // ---------- headlight pods + lamps (fender-mounted) ----------
  for (const sx of [-1, 1]) {
    const px = sx * W * 0.30;
    const py = 0.675 * f;
    const pz = -0.425 * L;
    const pod = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), paint);
    pod.scale.set(0.19, 0.155, 0.33);
    pod.position.set(px, py, pz);
    body.add(pod);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.022, 8, 26), chrome);
    ring.position.set(px, py, pz - 0.325);
    body.add(ring);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.137, 26), lightMat);
    lens.position.set(px, py, pz - 0.333);
    lens.rotation.y = Math.PI;
    body.add(lens);
    const ind = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), amberMat);
    ind.position.set(sx * W * 0.43, 0.47 * f, -0.487 * L);
    body.add(ind);
  }
  if (cfg.rallyLights) {
    for (const sx of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 8, 18), chrome);
      r.position.set(sx * W * 0.17, 0.47 * f, -L2 - 0.075);
      body.add(r);
      const l = new THREE.Mesh(new THREE.CircleGeometry(0.094, 18), lightMat);
      l.position.set(sx * W * 0.17, 0.47 * f, -L2 - 0.082);
      l.rotation.y = Math.PI;
      body.add(l);
    }
  }

  // ---------- tail lights ----------
  for (const sx of [-1, 1]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.105, 0.035), chrome);
    frame.position.set(sx * W * 0.265, 0.58 * f, 0.498 * L);
    body.add(frame);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.078, 0.045), redMat);
    tl.position.set(sx * W * 0.265, 0.58 * f, 0.503 * L);
    body.add(tl);
  }

  // ---------- chrome tube bumpers ----------
  const bumperGeo = new THREE.CylinderGeometry(0.056, 0.056, W * 0.86, 14, 1);
  bumperGeo.rotateZ(Math.PI / 2);
  const endGeo = new THREE.SphereGeometry(0.056, 10, 8);
  for (const [z, y] of [[-L2 - 0.055, 0.36 * f], [L2 + 0.06, 0.38 * f]]) {
    const tube = new THREE.Mesh(bumperGeo, chrome);
    tube.position.set(0, y, z);
    body.add(tube);
    for (const sx of [-1, 1]) {
      const cap = new THREE.Mesh(endGeo, chrome);
      cap.position.set(sx * W * 0.43, y, z);
      body.add(cap);
      const over = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.23, 10), chrome);
      over.position.set(sx * W * 0.23, y + 0.03, z);
      body.add(over);
    }
  }

  // license plate + frame
  const plateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.145, 0.02), chrome);
  plateFrame.position.set(0, 0.46 * f, 0.5 * L + 0.035);
  body.add(plateFrame);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.11, 0.03), accentMat);
  plate.position.set(0, 0.46 * f, 0.5 * L + 0.042);
  body.add(plate);

  // ---------- engine lid grille ----------
  for (let i = 0; i < 5; i++) {
    const zf = 0.441 + i * 0.0125;
    const dims = bodyDimsAt(zf);
    const slat = new THREE.Mesh(new THREE.BoxGeometry(W * 0.34, 0.014, 0.026), i % 2 ? chrome : dark);
    slat.position.set(0, dims.yTop + 0.012, zf * L);
    slat.rotation.x = 0.3;
    body.add(slat);
  }

  // hood handle + wipers
  {
    const hd = bodyDimsAt(-0.462);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.022, 0.19), chrome);
    handle.position.set(0, hd.yTop + 0.02, -0.462 * L);
    handle.rotation.x = 0.26;
    body.add(handle);
    for (const sx of [-1, 1]) {
      const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 0.34), dark);
      wiper.position.set(sx * W * 0.12, bodyDimsAt(-0.2).yTop + 0.016, -0.205 * L);
      wiper.rotation.y = sx * -0.3;
      body.add(wiper);
    }
  }

  // ---------- exhaust pipes ----------
  for (const sx of [-1, 1]) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.042, 0.22, 12), chrome);
    ex.rotation.x = Math.PI / 2;
    ex.position.set(sx * W * 0.19, 0.205 * f, L2 + 0.08);
    body.add(ex);
  }

  // ---------- mirrors ----------
  for (const sx of [-1, 1]) {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.16), paint);
    foot.position.set(sx * W * 0.43, 0.86 * f, -0.085 * L);
    body.add(foot);
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.026, 0.026), chrome);
    stem.position.set(sx * (W * 0.43 + 0.05), 0.92 * f, -0.085 * L);
    body.add(stem);
    const mir = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), chrome);
    mir.scale.set(1, 0.78, 0.55);
    mir.position.set(sx * (W * 0.43 + 0.11), 0.94 * f, -0.085 * L);
    body.add(mir);
  }

  // ---------- side trim + door handles ----------
  const trimGeo = new THREE.BoxGeometry(0.012, 0.032, L * 0.6);
  for (const sx of [-1, 1]) {
    const strip = new THREE.Mesh(trimGeo, chrome);
    strip.position.set(sx * W * 0.462, 0.5 * f, 0.0);
    body.add(strip);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.035, 0.15), chrome);
    handle.position.set(sx * W * 0.458, 0.77 * f, -0.03 * L);
    body.add(handle);
  }

  // ---------- racing roundels ----------
  const roundelMat = new THREE.MeshBasicMaterial({
    map: makeRoundelTexture(cfg.number), transparent: true,
    polygonOffset: true, polygonOffsetFactor: -2,
  });
  for (const sx of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.44), roundelMat);
    r.position.set(sx * (W * 0.463), 0.615 * f, 0.045 * L);
    r.rotation.y = sx * Math.PI / 2;
    body.add(r);
  }
  {
    const hoodY = bodyProf.at(-0.3).top * f + f * 0.055 * wheelBump(-0.3 * L) + 0.012;
    const hoodRoundel = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.52), roundelMat);
    hoodRoundel.rotation.set(-Math.PI / 2 - 0.17, 0, Math.PI);
    hoodRoundel.position.set(0, hoodY, -0.3 * L);
    body.add(hoodRoundel);
  }

  // ---------- ducktail spoiler ----------
  if (cfg.spoiler) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 0.78, 0.05, 0.32), paint);
    wing.position.set(0, 1.02 * f, 0.455 * L);
    wing.rotation.x = -0.22;
    body.add(wing);
    for (const sx of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.16), dark);
      strut.position.set(sx * W * 0.26, 0.94 * f, 0.44 * L);
      body.add(strut);
    }
  }

  // ---------- wheels ----------
  const wheelRadius = cfg.wheelRadius;
  const tireW = cfg.wide ? 0.285 : 0.24;
  const trackW = W * 0.84;
  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, tireW, 28);
  tireGeo.rotateZ(Math.PI / 2);
  const shoulderGeo = new THREE.TorusGeometry(wheelRadius * 0.86, tireW * 0.21, 8, 28);
  shoulderGeo.rotateY(Math.PI / 2);
  const dishGeo = new THREE.CylinderGeometry(wheelRadius * 0.6, wheelRadius * 0.55, tireW * 0.6, 22);
  dishGeo.rotateZ(Math.PI / 2);
  const lipGeo = new THREE.TorusGeometry(wheelRadius * 0.62, 0.026, 8, 24);
  lipGeo.rotateY(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.036, wheelRadius * 1.02, 0.068);
  const hubGeo = new THREE.CylinderGeometry(wheelRadius * 0.16, wheelRadius * 0.16, tireW + 0.015, 12);
  hubGeo.rotateZ(Math.PI / 2);

  const wheels = [];
  const wheelDefs = [
    { x: -trackW / 2, z: zWheelF, front: true },
    { x: trackW / 2, z: zWheelF, front: true },
    { x: -trackW / 2, z: zWheelR, front: false },
    { x: trackW / 2, z: zWheelR, front: false },
  ];
  for (const def of wheelDefs) {
    const pivot = new THREE.Group();
    pivot.position.set(def.x, wheelRadius, def.z);
    const spin = new THREE.Group();
    pivot.add(spin);

    spin.add(new THREE.Mesh(tireGeo, rubber));
    for (const sx of [-1, 1]) {
      const sh = new THREE.Mesh(shoulderGeo, rubber);
      sh.position.x = sx * (tireW / 2 - tireW * 0.09);
      spin.add(sh);
      const lip = new THREE.Mesh(lipGeo, rimMat);
      lip.position.x = sx * (tireW / 2 - 0.005);
      spin.add(lip);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.17, wheelRadius * 0.17, 0.035, 12).rotateZ(Math.PI / 2), chrome);
      cap.position.x = sx * (tireW / 2 + 0.004);
      spin.add(cap);
      for (let k = 0; k < 5; k++) {
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        spoke.rotation.x = (k / 5) * Math.PI;
        spoke.position.x = sx * (tireW / 2 + 0.002);
        spin.add(spoke);
      }
    }
    spin.add(new THREE.Mesh(dishGeo, dark));
    spin.add(new THREE.Mesh(hubGeo, rimMat));
    root.add(pivot);
    wheels.push({ pivot, spin, front: def.front });
  }

  // merge static parts by material (keeps draw calls low)
  mergeByMaterial(body);
  for (const w of wheels) mergeByMaterial(w.spin);

  body.traverse(o => { if (o.isMesh) o.castShadow = true; });
  for (const w of wheels) w.pivot.traverse(o => { if (o.isMesh) o.castShadow = true; });

  root.userData = { body, wheels, cfg };
  return root;
}
