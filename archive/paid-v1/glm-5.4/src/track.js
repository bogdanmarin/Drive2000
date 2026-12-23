// Builds the road ribbon, terrain heightfield, water and sky, and exposes fast
// ground / route queries used by the physics, AI and scenery placement.
import * as THREE from 'three';
import { smoothstep, lerp, clamp, fbm2, hash2, valueNoise2, makeCanvas, SpatialGrid, mulberry32 } from './util.js';

const TERRAIN_TEX_SCALE = 14;

function noiseTexture(size, base, spread, tint) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const n = fbm2(x / 9, y / 9, 3) * 0.5 + 0.5;
      const n2 = valueNoise2(x / 2.3 + 40, y / 2.3) * 0.5 + 0.5;
      const v = base + (n * 0.7 + n2 * 0.3 - 0.5) * spread;
      const i = (y * size + x) * 4;
      img.data[i] = clamp(v * tint[0], 0, 255);
      img.data[i + 1] = clamp(v * tint[1], 0, 255);
      img.data[i + 2] = clamp(v * tint[2], 0, 255);
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function asphaltTexture() {
  const W = 512, H = 1024;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const n = fbm2(x / 7, y / 7, 3) * 0.5 + 0.5;
      const grain = hash2(x * 3 + 11, y * 3 + 7);
      let v = 70 + (n - 0.5) * 34 + (grain - 0.5) * 38;
      // darker wheel tracks
      const u = x / W;
      const track = Math.exp(-((u - 0.3) * (u - 0.3)) / 0.004) + Math.exp(-((u - 0.7) * (u - 0.7)) / 0.004);
      v -= track * 9;
      const i = (y * W + x) * 4;
      img.data[i] = v * 1.02; img.data[i + 1] = v; img.data[i + 2] = v * 1.04; img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  // edge lines (slightly worn)
  const line = (x0, w, color, alpha) => {
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.fillRect(x0, 0, w, H);
  };
  line(W * 0.045, W * 0.018, '#f2efe6', 0.85);
  line(W * 0.937, W * 0.018, '#f2efe6', 0.85);
  // centre dashes: 3 m of 12 m
  line(W * 0.493, W * 0.014, '#f4f1e8', 0.9);
  ctx.clearRect(W * 0.49, H * 0.25, W * 0.02, H * 0.75);
  // wear speckles on the paint
  ctx.globalAlpha = 0.25;
  for (let i = 0; i < 400; i++) {
    const x = [W * 0.05, W * 0.945, W * 0.5][i % 3] + (Math.random() - 0.5) * W * 0.02;
    ctx.fillStyle = '#555';
    ctx.fillRect(x, Math.random() * H, 2, 2);
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function checkerTexture() {
  const c = makeCanvas(128, 32);
  const ctx = c.getContext('2d');
  for (let x = 0; x < 16; x++)
    for (let y = 0; y < 4; y++) {
      ctx.fillStyle = (x + y) % 2 ? '#111' : '#f5f2ea';
      ctx.fillRect(x * 8, y * 8, 8, 8);
    }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function ribbon(route, o0, o1, yOff, vScale) {
  const S = route.samples;
  const n = S.length;
  const pos = new Float32Array(n * 2 * 3), uv = new Float32Array(n * 2 * 2);
  const idx = [];
  for (let i = 0; i < n; i++) {
    const p = S[i];
    const rx = -Math.cos(p.heading), rz = Math.sin(p.heading); // driver's right
    for (let k = 0; k < 2; k++) {
      const o = k === 0 ? o0 : o1;
      pos[i * 6 + k * 3] = p.x + rx * o;
      pos[i * 6 + k * 3 + 1] = p.y + yOff;
      pos[i * 6 + k * 3 + 2] = p.z + rz * o;
      uv[i * 4 + k * 2] = k === 0 ? 0 : 1;
      uv[i * 4 + k * 2 + 1] = p.s / vScale;
    }
    if (i < n - 1) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildTrack(scene, route, quality) {
  const group = new THREE.Group();
  const rng = mulberry32(1234);
  const S = route.samples;
  const bounds = route.bounds;
  const margin = 300;
  const minX = bounds.minX - margin, maxX = bounds.maxX + margin;
  const minZ = bounds.minZ - margin, maxZ = bounds.maxZ + margin;
  const res = quality.terrainRes;
  const nx = res, nz = Math.round(res * (maxZ - minZ) / (maxX - minX));
  const stepX = (maxX - minX) / (nx - 1), stepZ = (maxZ - minZ) / (nz - 1);
  const heights = new Float32Array(nx * nz);
  const sections = route.sections;

  // Pre-sample the route every other sample for the terrain nearest search.
  const RS = S.filter((_, i) => i % 2 === 0);

  // Rolling hills shared by the near terrain and the far terrain ring.
  function baseHeight(x, z) {
    let base = 30 + fbm2(x * 0.0032 + 3, z * 0.0032 - 7, 4) * 20 + fbm2(x * 0.018, z * 0.018, 3) * 2.2;
    base += (fbm2(x * 0.0011 - 9, z * 0.0011 + 4, 3) * 0.5 + 0.5) * 70;
    const L = route.lake;
    const e = Math.hypot((x - L.cx) / L.rx, (z - L.cz) / L.rz);
    const lakeMask = 1 - smoothstep(0.72, 1.55, e);
    base = lerp(base, -L.depth + fbm2(x * 0.03, z * 0.03, 2) * 1.2, lakeMask);
    if (lakeMask > 0 && base > 0) base = lerp(base, base * 0.6 + 4 * 0.4, lakeMask * 0.5);
    return base;
  }

  function terrainHeight(x, z) {
    let bestD = Infinity, ry = 0, rs = 0;
    for (let i = 0; i < RS.length; i++) {
      const p = RS[i];
      const dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; ry = p.y; rs = p.s; }
    }
    const d = Math.sqrt(bestD);
    let base = baseHeight(x, z);
    // gorge walls
    const gorge = smoothstep(1890, 1990, rs) * (1 - smoothstep(2330, 2430, rs));
    if (gorge > 0) {
      const wall = ry + clamp(d - 5.5, 0, 45) * 0.95 + fbm2(x * 0.05, z * 0.05, 2) * 3;
      base = lerp(base, Math.max(base, wall), gorge);
    }
    // road influence: terrain follows the road, then blends into the hills (wider blend when the hill is high)
    const w1 = Math.max(60, Math.abs(base - ry) * 2.6);
    const inf = 1 - smoothstep(9, w1, d);
    const ditch = -0.55 * Math.exp(-((d - 7) * (d - 7)) / 3.2) * (1 - gorge);
    return lerp(base, ry, inf) + ditch;
  }

  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      heights[j * nx + i] = terrainHeight(minX + i * stepX, minZ + j * stepZ);
    }

  // Far terrain ring so the horizon is made of hills, not an edge.
  {
    const FN = 56, FX0 = -2600, FX1 = 4600, FZ0 = -2600, FZ1 = 4600;
    const fpos = new Float32Array(FN * FN * 3), fcol = new Float32Array(FN * FN * 3), fuv = new Float32Array(FN * FN * 2);
    const fidx = [];
    const c = new THREE.Color();
    for (let j = 0; j < FN; j++)
      for (let i = 0; i < FN; i++) {
        const k = j * FN + i;
        const x = FX0 + (FX1 - FX0) * i / (FN - 1), z = FZ0 + (FZ1 - FZ0) * j / (FN - 1);
        const h = baseHeight(x, z);
        fpos[k * 3] = x; fpos[k * 3 + 1] = h; fpos[k * 3 + 2] = z;
        fuv[k * 2] = x / TERRAIN_TEX_SCALE; fuv[k * 2 + 1] = z / TERRAIN_TEX_SCALE;
        c.setHex(h < 2.2 ? 0xcdbf8a : 0x5f8f36).lerp(new THREE.Color(0x7fae4a), fbm2(x * 0.01, z * 0.01, 2) * 0.5 + 0.5);
        if (h < 0) c.setHex(0x2d4a3a);
        fcol[k * 3] = c.r; fcol[k * 3 + 1] = c.g; fcol[k * 3 + 2] = c.b;
        if (i < FN - 1 && j < FN - 1) fidx.push(k, k + FN, k + 1, k + 1, k + FN, k + FN + 1);
      }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
    fg.setAttribute('color', new THREE.BufferAttribute(fcol, 3));
    fg.setAttribute('uv', new THREE.BufferAttribute(fuv, 2));
    fg.setIndex(fidx);
    fg.computeVertexNormals();
    const farTex = noiseTexture(128, 232, 70, [0.97, 1.0, 0.9]);
    const far = new THREE.Mesh(fg, new THREE.MeshLambertMaterial({ vertexColors: true, map: farTex }));
    far.position.y = -0.4;
    far.name = 'farTerrain';
    scene.add(far);
  }

  // terrain colours: patchwork fields, forest floor, gorge rock, shore and lakebed
  const colA = new THREE.Color();
  const palette = [0xc9b25a, 0x8ea845, 0x6f9a3c, 0xb48b58, 0x9fbf55, 0x7ca64a, 0xd1c070, 0x5e8f3a];
  const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
  const idx = [];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const x = minX + i * stepX, z = minZ + j * stepZ;
      pos[k * 3] = x; pos[k * 3 + 1] = heights[k]; pos[k * 3 + 2] = z;
      uv[k * 2] = x / TERRAIN_TEX_SCALE; uv[k * 2 + 1] = z / TERRAIN_TEX_SCALE;
      const h = heights[k];
      // slope
      const hx = heights[j * nx + Math.min(nx - 1, i + 1)] - heights[j * nx + Math.max(0, i - 1)];
      const hz = heights[Math.min(nz - 1, j + 1) * nx + i] - heights[Math.max(0, j - 1) * nx + i];
      const slope = Math.hypot(hx / (2 * stepX), hz / (2 * stepZ));
      // nearest route info
      let bestD = Infinity, rs = 0;
      for (let q = 0; q < RS.length; q += 2) {
        const p = RS[q], dx = p.x - x, dz = p.z - z, dd = dx * dx + dz * dz;
        if (dd < bestD) { bestD = dd; rs = p.s; }
      }
      const d = Math.sqrt(bestD);
      const n1 = fbm2(x * 0.02 + 5, z * 0.02, 3) * 0.5 + 0.5;
      colA.setHex(0x6f9f3e);
      // grass variation
      colA.setHex(0x5f8f36).lerp(new THREE.Color(0x8ab548), n1);
      const farm = smoothstep(600, 700, rs) * (1 - smoothstep(1380, 1420, rs));
      if (farm > 0.5 && d > 11) {
        const a = 0.35;
        const u = Math.floor((x * Math.cos(a) + z * Math.sin(a)) / 82 + hash2(Math.floor(z / 200), 3) * 0.3);
        const v = Math.floor((-x * Math.sin(a) + z * Math.cos(a)) / 64);
        const id = hash2(u, v);
        const field = palette[Math.floor(id * palette.length)];
        colA.setHex(field).lerp(new THREE.Color(0x4f7a2d), n1 * 0.25);
        // hedge-darkening along the field borders
        const fu = ((x * Math.cos(a) + z * Math.sin(a)) / 82) % 1, fv = ((-x * Math.sin(a) + z * Math.cos(a)) / 64) % 1;
        if (Math.abs(fu) < 0.02 || Math.abs(fv) < 0.02) colA.lerp(new THREE.Color(0x3e6a2a), 0.6);
      }
      const forest = 1 - smoothstep(560, 660, rs);
      if (forest > 0.5) colA.setHex(0x3f6a2a).lerp(new THREE.Color(0x55823a), n1);
      const gorge = smoothstep(1890, 1990, rs) * (1 - smoothstep(2330, 2430, rs));
      if (gorge > 0) colA.lerp(new THREE.Color(0x8a7a66), gorge * clamp(0.35 + slope * 0.8, 0, 1));
      if (slope > 0.55) colA.lerp(new THREE.Color(0x8d8272), clamp((slope - 0.55) * 1.6, 0, 1) * 0.8);
      if (h < 2.2) colA.lerp(new THREE.Color(0xcdbf8a), clamp((2.2 - h) / 1.5, 0, 1)); // shore sand
      if (h < 0) colA.setHex(0x5c6b3a).lerp(new THREE.Color(0x2d4a3a), clamp(-h / 4, 0, 1)); // lakebed
      col[k * 3] = colA.r; col[k * 3 + 1] = colA.g; col[k * 3 + 2] = colA.b;
      if (i < nx - 1 && j < nz - 1) idx.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1);
    }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  tg.setIndex(idx);
  tg.computeVertexNormals();
  const terrainTex = noiseTexture(256, 232, 70, [0.97, 1.0, 0.9]);
  terrainTex.repeat.set(1, 1);
  const terrainMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: terrainTex });
  const terrain = new THREE.Mesh(tg, terrainMat);
  terrain.receiveShadow = quality.shadows;
  terrain.name = 'terrain';
  group.add(terrain);

  // road + shoulders
  const roadMat = new THREE.MeshLambertMaterial({ map: asphaltTexture() });
  const road = new THREE.Mesh(ribbon(route, -route.roadHalf, route.roadHalf, 0.08, 12), roadMat);
  road.receiveShadow = quality.shadows;
  group.add(road);
  const gravel = noiseTexture(128, 215, 60, [1.0, 0.96, 0.88]);
  gravel.repeat.set(1, 1);
  const shoulderMat = new THREE.MeshLambertMaterial({ map: gravel, color: 0xb9ab8f });
  const mkShoulder = (o0, o1) => {
    const m = new THREE.Mesh(ribbon(route, o0, o1, 0.05, 6), shoulderMat);
    m.receiveShadow = quality.shadows;
    group.add(m);
  };
  mkShoulder(route.roadHalf - 0.05, route.roadHalf + route.shoulder);
  mkShoulder(-route.roadHalf - route.shoulder, -route.roadHalf + 0.05);

  // start and finish lines
  const ck = checkerTexture();
  const lineMat = new THREE.MeshLambertMaterial({ map: ck });
  const lineAt = (s, w) => {
    const p = S[Math.min(S.length - 1, Math.round((s / route.length) * (S.length - 1)))];
    const g = new THREE.PlaneGeometry(route.roadHalf * 2, w);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, lineMat);
    m.position.set(p.x, p.y + 0.1, p.z);
    m.rotation.y = p.heading;
    group.add(m);
  };
  lineAt(4, 2);
  lineAt(route.finishS, 2.4);

  // water
  const L = route.lake;
  const wg = new THREE.CircleGeometry(1, 72);
  const waterTex = noiseTexture(128, 200, 90, [0.86, 0.95, 1.0]);
  waterTex.repeat.set(40, 40);
  const waterMat = new THREE.MeshPhongMaterial({
    color: 0x2f7fa6, specular: 0xffffff, shininess: 120, transparent: true, opacity: 0.86, map: waterTex,
  });
  const water = new THREE.Mesh(wg, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.scale.set(L.rx * 1.6, L.rz * 1.6, 1);
  water.position.set(L.cx, L.level, L.cz);
  group.add(water);

  // runtime route lookup grid
  const grid = new SpatialGrid(20);
  for (let i = 0; i < S.length; i++) grid.insert(i, S[i].x, S[i].z, S[i].x, S[i].z);
  const scratch = [];
  function routeInfo(x, z) {
    grid.query(x, z, 20, scratch);
    let bi = -1, bd = Infinity;
    for (const i of scratch) {
      const p = S[i], dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; bi = i; }
    }
    if (bi < 0) return { d: Infinity, s: 0, y: 0, heading: 0, curv: 0, i: -1 };
    const p = S[bi];
    return { d: Math.sqrt(bd), s: p.s, y: p.y, heading: p.heading, curv: p.curv, i: bi };
  }

  function terrainAt(x, z) {
    const fx = clamp((x - minX) / stepX, 0, nx - 1.001), fz = clamp((z - minZ) / stepZ, 0, nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const h00 = heights[j * nx + i], h10 = heights[j * nx + i + 1], h01 = heights[(j + 1) * nx + i], h11 = heights[(j + 1) * nx + i + 1];
    return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), tz);
  }

  // Ground height for a car: exact road height on the asphalt, terrain elsewhere.
  function groundHeight(x, z, info) {
    const r = info || routeInfo(x, z);
    if (r.d < route.roadHalf) return r.y + 0.08;
    const t = terrainAt(x, z);
    if (r.d < route.roadHalf + route.shoulder + 1) return lerp(r.y + 0.05, t, smoothstep(route.roadHalf + route.shoulder, route.roadHalf + route.shoulder + 1, r.d));
    return t;
  }

  scene.add(group);
  return {
    group, terrain, road, water, waterMat, terrainAt, groundHeight, routeInfo, bounds: { minX, maxX, minZ, maxZ }, stepX, stepZ, nx, nz,
    update(dt, t) { waterTex.offset.set(t * 0.004, t * 0.006); },
    sectionAt(s) {
      for (const sec of sections) if (s < sec.s1) return sec.name;
      return sections[sections.length - 1].name;
    },
  };
}

// Sky dome with gradient + sun glow, plus a PMREM environment for car paint reflections.
export function buildSky(scene, sunDir, quality) {
  const uniforms = {
    topColor: { value: new THREE.Color(0x2b63c8) },
    midColor: { value: new THREE.Color(0x7fb2ea) },
    bottomColor: { value: new THREE.Color(0xd7e6f3) },
    sunDir: { value: sunDir.clone().normalize() },
    sunColor: { value: new THREE.Color(0xfff1d6) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `varying vec3 vWorld; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vWorld = normalize(wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `
      uniform vec3 topColor, midColor, bottomColor, sunDir, sunColor; varying vec3 vWorld;
      void main(){
        float h = clamp(vWorld.y, -0.1, 1.0);
        vec3 c = mix(bottomColor, midColor, smoothstep(0.0, 0.18, h));
        c = mix(c, topColor, smoothstep(0.12, 0.7, h));
        float sd = max(dot(normalize(vWorld), normalize(sunDir)), 0.0);
        c += sunColor * (pow(sd, 600.0) * 1.2 + pow(sd, 12.0) * 0.22 + pow(sd, 3.0) * 0.06);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3800, 32, 16), mat);
  sky.name = 'sky';
  scene.add(sky);
  scene.fog = new THREE.Fog(0xc9dcee, 160, quality.fogFar);

  // environment map for reflections
  let env = null;
  try {
    const pmrem = new THREE.PMREMGenerator(quality.renderer);
    const envScene = new THREE.Scene();
    const s2 = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 12), mat.clone());
    envScene.add(s2);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 24), new THREE.MeshBasicMaterial({ color: 0x5a7a3a }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -2;
    envScene.add(ground);
    env = pmrem.fromScene(envScene, 0.02).texture;
    pmrem.dispose();
  } catch (e) {
    env = null;
  }
  if (env) scene.environment = env;
  return { sky, env };
}

// Soft cloud sprites drifting over the valley.
export function buildClouds(scene, quality) {
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0.85 });
  const sprites = [];
  const rng = mulberry32(77);
  const n = quality.low ? 10 : 22;
  for (let i = 0; i < n; i++) {
    const sp = new THREE.Sprite(mat);
    const cx = 900 + (rng() - 0.5) * 3600, cz = 800 + (rng() - 0.5) * 3600;
    sp.position.set(cx, 260 + rng() * 160, cz);
    const s = 260 + rng() * 420;
    sp.scale.set(s, s * 0.42, 1);
    sp.userData.speed = 2.5 + rng() * 3;
    scene.add(sp);
    sprites.push(sp);
  }
  return {
    update(dt) { for (const sp of sprites) { sp.position.x += sp.userData.speed * dt; if (sp.position.x > 2800) sp.position.x = -1000; } },
  };
}
