import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function extrudeProfile(points, depth, bevel, segments = 3) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.9,
    bevelSegments: segments,
    curveSegments: 6,
    steps: 1,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(Math.PI / 2); // shape +x -> -Z (front of car)
  return geo;
}

function makeRoundelTexture(number) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 256, 256);
  x.beginPath(); x.arc(128, 128, 112, 0, Math.PI * 2);
  x.fillStyle = '#f4efe2'; x.fill();
  x.lineWidth = 14; x.strokeStyle = '#1c1c1c'; x.stroke();
  x.fillStyle = '#1c1c1c';
  x.font = 'bold 128px Georgia';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(number, 128, 138);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// panel spanning z from p1[0] to p2[0], rising from p1[1] to p2[1]
function slopePanel(p1, p2, width, thickness, material, push = 0.03) {
  const dz = p2[0] - p1[0], dy = p2[1] - p1[1];
  const len = Math.hypot(dz, dy);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, thickness, len), material);
  const ang = -Math.atan2(dy, dz);
  mesh.rotation.x = ang;
  mesh.position.set(0, (p1[1] + p2[1]) / 2, (p1[0] + p2[0]) / 2);
  // push out along the outward normal of the slope (up / rear)
  const nz = Math.sin(ang), ny = Math.cos(ang);
  mesh.position.z += nz * push;
  mesh.position.y += ny * push;
  return mesh;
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
  const trackW = W * 0.90;
  const wheelZFront = -cfg.wheelbase / 2;
  const wheelZRear = cfg.wheelbase / 2;

  const paint = new THREE.MeshPhysicalMaterial({
    color: cfg.color, metalness: 0.45, roughness: 0.3,
    clearcoat: 1.0, clearcoatRoughness: 0.1, envMapIntensity: 1.25,
  });
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: cfg.accent, metalness: 0.15, roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.2,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x0a1216, metalness: 0.3, roughness: 0.05, clearcoat: 1,
    transparent: true, opacity: 0.92, envMapIntensity: 1.9,
  });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe6e6e0, metalness: 1.0, roughness: 0.16, envMapIntensity: 1.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x141414, metalness: 0.3, roughness: 0.6 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.95, metalness: 0 });
  const rimMat = new THREE.MeshStandardMaterial({ color: cfg.rim, metalness: 0.92, roughness: 0.26, envMapIntensity: 1.5 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffe9a8, emissiveIntensity: 0.8, roughness: 0.15, metalness: 0.1 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xd92a1c, emissive: 0x8c120a, emissiveIntensity: 0.65, roughness: 0.3 });
  const amberMat = new THREE.MeshStandardMaterial({ color: 0xff9a1e, emissive: 0xd06a00, emissiveIntensity: 0.5, roughness: 0.3 });

  // ---------- lower body (rounded hull) ----------
  const bodyPts = [
    [-L2, 0.26 * f],
    [-L2 + 0.015, 0.52 * f],
    [-L2 + 0.045, 0.74 * f],
    [-L2 + 0.11 * L, 0.84 * f],
    [-0.30 * L, 0.865 * f],
    [-0.10 * L, 0.875 * f],
    [0.12 * L, 0.865 * f],
    [0.25 * L, 0.82 * f],
    [0.38 * L, 0.71 * f],
    [L2 - 0.07, 0.60 * f],
    [L2, 0.47 * f],
    [L2 - 0.02, 0.32 * f],
    [L2 - 0.08, 0.26 * f],
  ];
  const bodyBevel = W * 0.06;
  const bodyHalf = W * 0.45; // after bevel: 0.78W/2 + 0.06W
  const bodyMesh = new THREE.Mesh(extrudeProfile(bodyPts, W * 0.78, bodyBevel, 4), paint);
  body.add(bodyMesh);

  // ---------- cabin / fastback ----------
  const cabinPts = [
    [0.135 * L, 0.85 * f],
    [0.015 * L, 1.20 * f],
    [-0.26 * L, 1.235 * f],
    [-0.44 * L, 0.85 * f],
  ];
  const cabinHalf = W * 0.34;
  const cabinMesh = new THREE.Mesh(extrudeProfile(cabinPts, W * 0.58, W * 0.05, 3), paint);
  body.add(cabinMesh);

  // ---------- rounded fenders / haunches ----------
  const fenderGeo = new THREE.SphereGeometry(1, 22, 14);
  const fenderDefs = [
    [-1, wheelZFront, -L2 + 0.56, 0.62],
    [1, wheelZFront, -L2 + 0.56, 0.62],
    [-1, wheelZRear, wheelZRear + 0.06, 0.66],
    [1, wheelZRear, wheelZRear + 0.06, 0.66],
  ];
  for (const [sx, _wz, fz, rz] of fenderDefs) {
    const fender = new THREE.Mesh(fenderGeo, paint);
    fender.scale.set(W * 0.105, 0.24 * f, rz);
    fender.position.set(sx * W * 0.39, 0.56 * f, fz);
    body.add(fender);
  }

  // ---------- windows ----------
  body.add(slopePanel([-0.135 * L, 0.85 * f], [-0.015 * L, 1.20 * f], W * 0.54, 0.03, glass, 0.045));
  body.add(slopePanel([0.26 * L, 1.235 * f], [0.44 * L, 0.85 * f], W * 0.48, 0.03, glass, 0.045));
  const sideWinGeo = new THREE.BoxGeometry(0.03, 0.27 * f, 0.34 * L);
  for (const sx of [-1, 1]) {
    const win = new THREE.Mesh(sideWinGeo, glass);
    win.position.set(sx * (cabinHalf + 0.008), 1.015 * f, 0.085 * L);
    win.rotation.z = sx * -0.085;
    body.add(win);
  }

  // ---------- racing roundels ----------
  const roundelTex = makeRoundelTexture(cfg.number);
  const roundelMat = new THREE.MeshBasicMaterial({ map: roundelTex, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const sx of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), roundelMat);
    r.position.set(sx * (bodyHalf + 0.008), 0.62 * f, 0.06 * L);
    r.rotation.y = sx * Math.PI / 2;
    body.add(r);
  }
  const hoodRoundel = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56), roundelMat);
  hoodRoundel.rotation.set(-Math.PI / 2 - 0.24, 0, Math.PI);
  hoodRoundel.position.set(0, 0.79 * f + 0.098, -0.30 * L);
  body.add(hoodRoundel);

  // ---------- round headlights ----------
  const lensGeo = new THREE.CircleGeometry(0.14, 24);
  const ringGeo = new THREE.TorusGeometry(0.148, 0.024, 8, 24);
  for (const sx of [-1, 1]) {
    const hx = sx * W * 0.35, hy = 0.60 * f, hz = -L2 - 0.085;
    const ring = new THREE.Mesh(ringGeo, chrome);
    ring.position.set(hx, hy, hz - 0.012);
    body.add(ring);
    const lens = new THREE.Mesh(lensGeo, lightMat);
    lens.position.set(hx, hy, hz - 0.022);
    lens.rotation.y = Math.PI;
    body.add(lens);
    const ind = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), amberMat);
    ind.position.set(sx * W * 0.43, 0.44 * f, -L2 - 0.05);
    body.add(ind);
  }
  if (cfg.rallyLights) {
    for (const sx of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 8, 18), chrome);
      r.position.set(sx * W * 0.17, 0.43 * f, -L2 - 0.185);
      body.add(r);
      const l = new THREE.Mesh(new THREE.CircleGeometry(0.095, 18), lightMat);
      l.position.set(sx * W * 0.17, 0.43 * f, -L2 - 0.19);
      l.rotation.y = Math.PI;
      body.add(l);
    }
  }

  // ---------- tail lights ----------
  for (const sx of [-1, 1]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.1, 0.035), chrome);
    frame.position.set(sx * W * 0.29, 0.66 * f, L2 + 0.105);
    body.add(frame);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.072, 0.045), redMat);
    tl.position.set(sx * W * 0.29, 0.66 * f, L2 + 0.112);
    body.add(tl);
  }

  // ---------- chrome bumpers ----------
  const fBumper = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 0.085, 0.13), chrome);
  fBumper.position.set(0, 0.34 * f, -L2 - 0.16);
  body.add(fBumper);
  for (const sx of [-1, 1]) {
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.17, 0.14), chrome);
    guard.position.set(sx * W * 0.22, 0.35 * f, -L2 - 0.185);
    body.add(guard);
  }
  const rBumper = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 0.085, 0.13), chrome);
  rBumper.position.set(0, 0.36 * f, L2 + 0.16);
  body.add(rBumper);
  for (const sx of [-1, 1]) {
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.17, 0.14), chrome);
    guard.position.set(sx * W * 0.22, 0.37 * f, L2 + 0.185);
    body.add(guard);
  }

  // license plate
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.02), accentMat);
  plate.position.set(0, 0.48 * f, L2 + 0.112);
  body.add(plate);

  // ---------- engine grille on rear deck ----------
  const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.46, 0.02, 0.17), dark);
  grille.position.set(0, 0.952, 0.45 * L);
  body.add(grille);
  for (let i = 0; i < 5; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(W * 0.44, 0.014, 0.02), chrome);
    slat.position.set(0, 0.965, 0.405 * L + i * 0.032);
    body.add(slat);
  }

  // ---------- exhaust pipes ----------
  for (const sx of [-1, 1]) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.2, 10), chrome);
    ex.rotation.x = Math.PI / 2;
    ex.position.set(sx * W * 0.2, 0.21, L2 + 0.1);
    body.add(ex);
  }

  // ---------- wing mirrors ----------
  for (const sx of [-1, 1]) {
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.028, 0.028), chrome);
    stem.position.set(sx * (bodyHalf + 0.05), 0.85 * f, -0.075 * L);
    body.add(stem);
    const mir = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), chrome);
    mir.scale.set(1, 0.72, 0.55);
    mir.position.set(sx * (bodyHalf + 0.125), 0.87 * f, -0.075 * L);
    body.add(mir);
  }

  // chrome side trim
  for (const sx of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, L * 0.76), chrome);
    strip.position.set(sx * (bodyHalf + 0.006), 0.45 * f, 0);
    body.add(strip);
  }

  // ---------- ducktail spoiler ----------
  if (cfg.spoiler) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 0.8, 0.055, 0.3), paint);
    wing.position.set(0, 1.02 * f, 0.455 * L);
    wing.rotation.x = -0.24;
    body.add(wing);
    for (const sx of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.15), dark);
      strut.position.set(sx * W * 0.27, 0.955 * f, 0.445 * L);
      body.add(strut);
    }
  }

  // ---------- wheels ----------
  const wheelRadius = cfg.wheelRadius;
  const tireW = cfg.wide ? 0.28 : 0.24;
  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, tireW, 26);
  tireGeo.rotateZ(Math.PI / 2);
  const shoulderGeo = new THREE.TorusGeometry(wheelRadius * 0.86, tireW * 0.2, 8, 26);
  shoulderGeo.rotateY(Math.PI / 2);
  const barrelGeo = new THREE.CylinderGeometry(wheelRadius * 0.64, wheelRadius * 0.64, tireW + 0.008, 22);
  barrelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelRadius * 0.17, wheelRadius * 0.17, tireW + 0.03, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.036, wheelRadius * 1.2, 0.08);

  const wheels = [];
  const wheelDefs = [
    { x: -trackW / 2, z: wheelZFront, front: true },
    { x: trackW / 2, z: wheelZFront, front: true },
    { x: -trackW / 2, z: wheelZRear, front: false },
    { x: trackW / 2, z: wheelZRear, front: false },
  ];
  for (const def of wheelDefs) {
    const pivot = new THREE.Group();
    pivot.position.set(def.x, wheelRadius, def.z);
    const spin = new THREE.Group();
    pivot.add(spin);

    spin.add(new THREE.Mesh(tireGeo, rubber));
    const sh1 = new THREE.Mesh(shoulderGeo, rubber);
    sh1.position.x = tireW / 2 - tireW * 0.1;
    spin.add(sh1);
    const sh2 = new THREE.Mesh(shoulderGeo, rubber);
    sh2.position.x = -(tireW / 2 - tireW * 0.1);
    spin.add(sh2);
    spin.add(new THREE.Mesh(barrelGeo, dark));
    spin.add(new THREE.Mesh(hubGeo, rimMat));
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        spoke.rotation.x = (k / 5) * Math.PI;
        spoke.position.x = sx * (tireW / 2 + 0.008);
        spin.add(spoke);
      }
    }
    root.add(pivot);
    wheels.push({ pivot, spin, front: def.front });
  }

  // merge static parts by material to keep draw calls low
  mergeByMaterial(body);
  for (const w of wheels) mergeByMaterial(w.spin);

  body.traverse(o => { if (o.isMesh) o.castShadow = true; });
  for (const w of wheels) w.pivot.traverse(o => { if (o.isMesh) o.castShadow = true; });

  root.userData = { body, wheels, cfg };
  return root;
}
