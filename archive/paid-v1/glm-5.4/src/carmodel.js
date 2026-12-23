// Procedural car builder: lofted bodywork, greenhouse with glass, wheels with spokes,
// period details (chrome bumpers, round or rectangular lights, spoilers, grilles, exhausts)
// and a canvas "livery" texture for door seams, handles, roundels and stripes.
import * as THREE from 'three';
import { makeCanvas } from './util.js';

const matCache = new Map();
function mat(key, make) {
  if (!matCache.has(key)) matCache.set(key, make());
  return matCache.get(key);
}
export const MATS = {
  chrome: () => mat('chrome', () => new THREE.MeshStandardMaterial({ color: 0xf4f4f4, metalness: 1, roughness: 0.12 })),
  steel: () => mat('steel', () => new THREE.MeshStandardMaterial({ color: 0xb9bcc2, metalness: 0.9, roughness: 0.35 })),
  dark: () => mat('dark', () => new THREE.MeshStandardMaterial({ color: 0x1c1c1e, metalness: 0.2, roughness: 0.7 })),
  rubber: () => mat('rubber', () => new THREE.MeshStandardMaterial({ color: 0x151515, metalness: 0.0, roughness: 0.95 })),
  glass: () => mat('glass', () => new THREE.MeshStandardMaterial({ color: 0x223244, metalness: 0.9, roughness: 0.08, transparent: true, opacity: 0.9 })),
  headlight: () => mat('headlight', () => new THREE.MeshStandardMaterial({ color: 0xfff8e0, emissive: 0xfff2c0, emissiveIntensity: 0.35, metalness: 0.3, roughness: 0.2 })),
  amber: () => mat('amber', () => new THREE.MeshStandardMaterial({ color: 0xffa020, emissive: 0xff8a10, emissiveIntensity: 0.3, roughness: 0.3 })),
  tail: () => mat('tail', () => new THREE.MeshStandardMaterial({ color: 0xc01818, emissive: 0x901010, emissiveIntensity: 0.4, roughness: 0.3 })),
  interior: () => mat('interior', () => new THREE.MeshStandardMaterial({ color: 0x2a221c, roughness: 0.9 })),
  whitewall: () => mat('whitewall', () => new THREE.MeshStandardMaterial({ color: 0xf0ebe0, roughness: 0.9 })),
};

// ---------- loft ----------
// stations: [z, halfWidth, yBottom, yTop, roundness(0..1), taper(0..)]
function loft(stations, segments = 28, roofSplit = false) {
  const rings = stations.length;
  const pos = [], uv = [], idx = [], groups = [];
  const zMin = stations[0][0], zMax = stations[rings - 1][0];
  const ringY = [];
  for (let i = 0; i < rings; i++) {
    const [z, w, y0, y1, round, taper = 0] = stations[i];
    const ySh = y0 + (y1 - y0) * 0.6;
    const pTop = 0.5 + round * 0.5, pBot = 0.35;
    const ring = [];
    for (let j = 0; j <= segments; j++) {
      const th = (j / segments) * Math.PI * 2;
      const cs = Math.cos(th), sn = Math.sin(th);
      const tx = 1 - taper * Math.max(0, sn);
      const x = w * Math.sign(cs) * Math.pow(Math.abs(cs), 0.55 + round * 0.45) * tx;
      const y = sn >= 0 ? ySh + (y1 - ySh) * Math.pow(sn, pTop) : ySh - (ySh - y0) * Math.pow(-sn, pBot);
      pos.push(x, y, z);
      uv.push(j / segments, (z - zMin) / (zMax - zMin));
      ring.push(y);
    }
    ringY.push(ring);
  }
  const stride = segments + 1;
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * stride + j, b = a + stride;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
      if (roofSplit) {
        const th = ((j + 0.5) / segments) * Math.PI * 2;
        groups.push(Math.abs(th - Math.PI / 2) < Math.PI * 0.2 ? 1 : 0);
      }
    }
  }
  // end caps (flat shaded, duplicated vertices)
  const capIndices = [[0, -1], [rings - 1, 1]];
  for (const [ri, dir] of capIndices) {
    const [z, w, y0, y1] = stations[ri];
    const base = pos.length / 3;
    const yc = y0 + (y1 - y0) * 0.6;
    pos.push(0, yc, z); uv.push(0.5, ri === 0 ? 0 : 1);
    for (let j = 0; j <= segments; j++) {
      const k = ri * stride + j;
      pos.push(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
      uv.push(uv[k * 2], uv[k * 2 + 1]);
    }
    for (let j = 0; j < segments; j++) {
      if (dir > 0) idx.push(base, base + 1 + j, base + 2 + j); else idx.push(base, base + 2 + j, base + 1 + j);
      if (roofSplit) groups.push(0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  if (roofSplit) {
    // convert per-face groups into index ranges
    const ranges = [];
    let cur = groups[0], start = 0;
    for (let i = 1; i <= groups.length; i++) {
      if (i === groups.length || groups[i] !== cur) { ranges.push([start * 3, i * 3, cur]); start = i; cur = groups[i]; }
    }
    for (const [s, e, m] of ranges) g.addGroup(s, e - s, m);
  }
  g.computeVertexNormals();
  return g;
}

// ---------- livery texture ----------
function liveryTexture(spec, colorHex) {
  const W = 1024, H = 512, c = makeCanvas(W, H), ctx = c.getContext('2d');
  const base = new THREE.Color(colorHex);
  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, W, H);
  const stations = spec.body;
  const zMin = stations[0][0], zMax = stations[stations.length - 1][0];
  const vOf = (z) => (z - zMin) / (zMax - zMin);
  const yPix = (z) => (1 - vOf(z)) * H;
  // circumference (approx) for scaling roundels
  const circ = 2 * Math.PI * spec.width * 0.5 * 1.15;
  const pxPerM_u = W / circ, pxPerM_v = H / (zMax - zMin);
  // subtle paint mottling
  for (let i = 0; i < 2500; i++) {
    ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`;
    ctx.fillRect(Math.random() * W, Math.random() * H, 6, 6);
  }
  const door = spec.door;
  if (door) {
    const [zf, zr] = door;
    for (const u of [0, 0.5, 1]) {
      // seams run from the sill to the shoulder on both flanks
      const sideU = [u - 0.11, u + 0.11];
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 2;
      for (const z of [zf, zr]) {
        const y = yPix(z);
        ctx.beginPath(); ctx.moveTo(sideU[0] * W, y); ctx.lineTo(sideU[1] * W, y); ctx.stroke();
      }
      // sill line
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      const ys = yPix((zf + zr) / 2);
      ctx.beginPath(); ctx.moveTo(sideU[0] * W, ys + 0.3 * pxPerM_v * (zMax - zMin)); ctx.lineTo(sideU[1] * W, ys + 0.3 * pxPerM_v * (zMax - zMin)); ctx.stroke();
      // handle (chrome)
      ctx.fillStyle = '#d8d8d8';
      ctx.fillRect((u - 0.02) * W, yPix(zr) - 8, 0.04 * W, 6);
    }
  }
  if (spec.roundel) {
    const rM = 0.17;
    const rw = rM * pxPerM_u, rh = rM * pxPerM_v;
    for (const u of [0.0, 0.5, 1.0]) {
      const cx = u * W, cy = yPix(spec.door ? (spec.door[0] + spec.door[1]) / 2 : 0);
      ctx.fillStyle = '#f4f1e8';
      ctx.beginPath(); ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#111'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#111';
      ctx.font = `bold ${Math.round(rh * 1.2)}px Impact, "Arial Narrow", Arial, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(spec.roundel), cx, cy + rh * 0.05);
    }
  }
  if (spec.stripes) {
    const [color, z0, z1, yFrac] = spec.stripes;
    ctx.fillStyle = color;
    const y0 = yPix(z1), y1 = yPix(z0);
    // centre stripes over the top (u 0.2..0.3) and flanks at shoulder height
    ctx.fillRect(0.22 * W, y0, 0.06 * W, y1 - y0);
    for (const u of [0, 0.5, 1]) ctx.fillRect((u - 0.03) * W, y0, 0.06 * W, y1 - y0);
  }
  if (spec.spoiler === 'ducktail' || spec.spoiler === 'whale') {
    // black rear deck band, period "RS" look
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillRect(0, 0, W, yPix(stations[0][0] + 0.55));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function rimTexture(spokes, color) {
  const S = 128, c = makeCanvas(S, S), ctx = c.getContext('2d');
  ctx.fillStyle = '#2a2a2a'; ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(S / 2, S / 2, S * 0.48, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1a1a1a';
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    ctx.save(); ctx.translate(S / 2, S / 2); ctx.rotate(a);
    ctx.beginPath(); ctx.moveTo(-S * 0.07, -S * 0.12); ctx.lineTo(S * 0.4, -S * 0.04); ctx.lineTo(S * 0.4, S * 0.04); ctx.lineTo(-S * 0.07, S * 0.12); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(S / 2, S / 2, S * 0.12, 0, Math.PI * 2); ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function strut(a, b, r, material) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r, r, len, 6);
  const m = new THREE.Mesh(g, material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

function wheel(spec, x, z, r, width, isFront, side) {
  const pivot = new THREE.Group();
  pivot.position.set(x, r, z);
  const spin = new THREE.Group();
  pivot.add(spin);
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, width, 24), MATS.rubber());
  tire.rotation.z = Math.PI / 2;
  spin.add(tire);
  const rimMat = new THREE.MeshStandardMaterial({ map: rimTexture(spec.spokes || 5, spec.rimColor || '#c8c8cc'), metalness: 0.6, roughness: 0.35, color: 0xffffff });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.64, r * 0.64, width * 0.75, 20), [MATS.steel(), rimMat, rimMat]);
  rim.rotation.z = Math.PI / 2;
  spin.add(rim);
  if (spec.whitewall) {
    const ww = new THREE.Mesh(new THREE.RingGeometry(r * 0.68, r * 0.84, 24), MATS.whitewall());
    ww.rotation.y = side * Math.PI / 2;
    ww.position.x = side * (width / 2 + 0.004);
    spin.add(ww);
  }
  tire.castShadow = true;
  return { pivot, spin, r };
}

export function buildCar(spec, colorHex) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({
    map: liveryTexture(spec, colorHex), color: 0xffffff, metalness: spec.metallic ? 0.75 : 0.35, roughness: spec.metallic ? 0.28 : 0.42, envMapIntensity: 1.0,
  });
  const body = new THREE.Mesh(loft(spec.body, 32), paint);
  body.castShadow = true; body.receiveShadow = true;
  g.add(body);

  // greenhouse
  if (spec.cabin) {
    const cab = new THREE.Mesh(loft(spec.cabin, 28, true), [MATS.glass(), paint]);
    cab.castShadow = true;
    g.add(cab);
    // pillars
    const c = spec.cabin;
    const front = c[c.length - 2], rear = c[1];
    const top = c.reduce((a, b) => (b[3] > a[3] ? b : a));
    for (const sx of [-1, 1]) {
      g.add(strut(new THREE.Vector3(sx * front[1] * 0.96, front[2], front[0]), new THREE.Vector3(sx * top[1] * 0.9, top[3], top[0] + 0.1), 0.035, MATS.dark()));
      g.add(strut(new THREE.Vector3(sx * rear[1] * 0.96, rear[2], rear[0]), new THREE.Vector3(sx * top[1] * 0.9, top[3], top[0] - 0.1), 0.04, MATS.dark()));
      // B-pillar
      const mid = c[Math.floor(c.length / 2)];
      g.add(strut(new THREE.Vector3(sx * mid[1] * 0.98, mid[2], mid[0]), new THREE.Vector3(sx * mid[1] * 0.93, mid[3], mid[0]), 0.03, MATS.dark()));
    }
    // door mirrors on the A-pillar base
    for (const sx of [-1, 1]) {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 5), MATS.dark());
      stalk.rotation.z = sx * 1.1;
      stalk.position.set(sx * (front[1] + 0.06), front[2] + 0.08, front[0] - 0.1);
      g.add(stalk);
      const mir = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6).scale(1.3, 0.8, 0.9), MATS.chrome());
      mir.position.set(sx * (front[1] + 0.14), front[2] + 0.14, front[0] - 0.1);
      g.add(mir);
    }
  }
  if (spec.open) {
    // cockpit recess + raked windscreen for the barchetta
    const pit = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.62, 0.3, 1.3), MATS.interior());
    pit.position.set(0, spec.body[3][3] - 0.16, -0.35);
    g.add(pit);
    for (const sx of [-1, 1]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.18), MATS.interior());
      seat.position.set(sx * 0.34, spec.body[3][3] - 0.05, -0.75);
      g.add(seat);
    }
    const wsFrame = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.66, 0.03, 0.04), MATS.chrome());
    wsFrame.position.set(0, spec.body[3][3] + 0.26, 0.5);
    g.add(wsFrame);
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(spec.width * 0.64, 0.3), MATS.glass());
    ws.position.set(0, spec.body[3][3] + 0.13, 0.46);
    ws.rotation.x = -0.45;
    g.add(ws);
  }

  // wheels + arches
  const wheels = [];
  const r = spec.wheelR, ww = spec.wheelW;
  const [zF, zR] = spec.axles;
  const track = spec.width / 2 - ww * 0.42;
  for (const [z, front] of [[zF, true], [zR, false]]) {
    for (const sx of [-1, 1]) {
      const w = wheel(spec, sx * track, z, r, ww, front, sx);
      g.add(w.pivot);
      wheels.push({ ...w, front, side: sx });
      // arch flare
      const flareR = r + 0.1 + (spec.flare || 0) * 0.1;
      const flare = new THREE.Mesh(new THREE.TorusGeometry(flareR, 0.035 + (spec.flare || 0) * 0.05, 8, 20, Math.PI), paint);
      flare.rotation.y = Math.PI / 2;
      flare.position.set(sx * (spec.width / 2 - 0.06 - (spec.flare || 0) * 0.08), r, z);
      flare.castShadow = true;
      g.add(flare);
    }
  }

  // bumpers
  const nose = spec.body[spec.body.length - 1], tail = spec.body[0];
  const bumpH = 0.11, bumpD = 0.14;
  const bumperMat = spec.chromeBumpers ? MATS.chrome() : paint;
  for (const [z, dir] of [[nose[0] + 0.02, 1], [tail[0] - 0.02, -1]]) {
    const w = (dir > 0 ? nose[1] : tail[1]) * 2.05;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, bumpH, bumpD), bumperMat);
    b.position.set(0, (dir > 0 ? nose[2] : tail[2]) + 0.12, z + dir * 0.02);
    b.castShadow = true;
    g.add(b);
    if (spec.chromeBumpers) {
      for (const sx of [-1, 1]) {
        const end = new THREE.Mesh(new THREE.CylinderGeometry(bumpH / 2, bumpH / 2, bumpD, 8), bumperMat);
        end.rotation.x = Math.PI / 2;
        end.position.set(sx * w / 2, b.position.y, z + dir * 0.02);
        g.add(end);
      }
    }
  }
  // lights
  const lightY = nose[3] - 0.12;
  if (spec.lights === 'round') {
    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), MATS.headlight());
      hl.position.set(sx * nose[1] * 0.62, lightY, nose[0] - 0.02);
      hl.scale.set(1, 1, 0.55);
      g.add(hl);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.018, 6, 16), MATS.chrome());
      ring.position.copy(hl.position);
      g.add(ring);
    }
  } else {
    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.08), MATS.headlight());
      hl.position.set(sx * nose[1] * 0.6, lightY, nose[0] - 0.02);
      hl.rotation.y = -sx * 0.35;
      g.add(hl);
      const ind = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, 0.06), MATS.amber());
      ind.position.set(sx * nose[1] * 0.86, lightY - 0.1, nose[0] - 0.08);
      g.add(ind);
    }
  }
  // indicator pods for the classic
  if (spec.pods) {
    for (const sx of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 10), MATS.amber());
      pod.rotation.x = Math.PI / 2;
      pod.position.set(sx * nose[1] * 0.62, nose[2] + 0.26, nose[0] + 0.02);
      g.add(pod);
    }
  }
  // spot lamps (rally)
  if (spec.spots) {
    for (const sx of [-1, 1]) for (const z of [-0.1, 0.1]) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.1, 12), MATS.dark());
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(sx * 0.2 + (z > 0 ? 0 : 0) + sx * 0.0, nose[3] + 0.1, nose[0] - 0.15 + z);
      g.add(lamp);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.08, 12), MATS.headlight());
      lens.position.set(lamp.position.x, lamp.position.y, lamp.position.z + 0.055);
      g.add(lens);
    }
  }
  // grille / intakes
  const grilleMat = MATS.dark();
  if (!spec.rearEngine) {
    const grille = new THREE.Mesh(new THREE.BoxGeometry(nose[1] * 1.1, 0.16, 0.06), grilleMat);
    grille.position.set(0, nose[2] + 0.3, nose[0] + 0.03);
    g.add(grille);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(nose[1] * 1.14, 0.19, 0.04), MATS.chrome());
    frame.position.set(0, nose[2] + 0.3, nose[0] + 0.01);
    g.add(frame);
  } else {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(nose[1] * 0.7, 0.1, 0.06), grilleMat);
    intake.position.set(0, nose[2] + 0.16, nose[0] + 0.03);
    g.add(intake);
    // rear engine grille slats on the deck
    for (let i = 0; i < 6; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(tail[1] * 1.2, 0.02, 0.05), grilleMat);
      slat.position.set(0, tail[3] + 0.005, tail[0] + 0.45 + i * 0.09);
      g.add(slat);
    }
  }
  // taillights
  for (const sx of [-1, 1]) {
    const tl = new THREE.Mesh(spec.lights === 'round' ? new THREE.CylinderGeometry(0.07, 0.07, 0.06, 10) : new THREE.BoxGeometry(0.3, 0.1, 0.05), MATS.tail());
    if (spec.lights === 'round') tl.rotation.x = Math.PI / 2;
    tl.position.set(sx * tail[1] * 0.7, tail[3] - 0.12, tail[0] - 0.02);
    g.add(tl);
  }
  // license plate
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.1), new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.6 }));
  plate.position.set(0, tail[2] + 0.12, tail[0] - 0.12);
  plate.rotation.y = Math.PI;
  g.add(plate);
  // exhausts
  const nEx = spec.exhausts || 1;
  for (let i = 0; i < nEx; i++) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.25, 10), MATS.chrome());
    ex.rotation.x = Math.PI / 2;
    ex.position.set(nEx === 1 ? -tail[1] * 0.6 : (i - (nEx - 1) / 2) * 0.18, tail[2] + 0.03, tail[0] - 0.08);
    g.add(ex);
  }
  // spoilers
  if (spec.spoiler === 'ducktail') {
    const dt = new THREE.Mesh(new THREE.BoxGeometry(tail[1] * 1.7, 0.05, 0.32), paint);
    dt.position.set(0, tail[3] + 0.08, tail[0] + 0.22);
    dt.rotation.x = 0.35;
    dt.castShadow = true;
    g.add(dt);
  } else if (spec.spoiler === 'whale') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.045, 0.42), paint);
    wing.position.set(0, tail[3] + 0.42, tail[0] + 0.18);
    wing.rotation.x = -0.12;
    wing.castShadow = true;
    g.add(wing);
    for (const sx of [-1, 1]) {
      const up = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.16), MATS.dark());
      up.position.set(sx * 0.55, tail[3] + 0.21, tail[0] + 0.2);
      g.add(up);
    }
  } else if (spec.spoiler === 'wing') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.95, 0.035, 0.3), paint);
    wing.position.set(0, tail[3] + 0.26, tail[0] + 0.05);
    wing.rotation.x = -0.1;
    wing.castShadow = true;
    g.add(wing);
    for (const sx of [-1, 1]) {
      const up = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.26, 0.12), MATS.dark());
      up.position.set(sx * spec.width * 0.3, tail[3] + 0.13, tail[0] + 0.06);
      g.add(up);
    }
  }
  // side intakes (mid-engine cars)
  if (spec.sideIntakes) {
    for (const sx of [-1, 1]) {
      const si = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.5), MATS.dark());
      si.position.set(sx * (spec.width / 2 - 0.02), spec.body[3][3] - 0.22, -0.9);
      si.rotation.y = sx * 0.15;
      g.add(si);
    }
  }
  // mudflaps (rally)
  if (spec.mudflaps) {
    for (const [z] of [[zF], [zR]]) for (const sx of [-1, 1]) {
      const mf = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.02), MATS.dark());
      mf.position.set(sx * track, r * 0.45, z - r - 0.08);
      g.add(mf);
    }
  }
  // roof vent (rally)
  if (spec.roofVent) {
    const rv = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.3), MATS.dark());
    const top = spec.cabin.reduce((a, b) => (b[3] > a[3] ? b : a));
    rv.position.set(0, top[3] + 0.02, top[0]);
    g.add(rv);
  }
  // hood scoop for the turbo
  if (spec.hoodScoop) {
    const hs = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.3), MATS.dark());
    hs.position.set(0, spec.body[spec.body.length - 2][3] + 0.02, spec.body[spec.body.length - 2][0] - 0.3);
    g.add(hs);
  }
  g.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
  return { group: g, wheels, paint };
}
