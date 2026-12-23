import * as THREE from 'three';
import { hash2, clamp } from './util.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function tex(c, repeatX = false, repeatY = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = repeatX ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = repeatY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  return t;
}

export function makeRoadTexture() {
  const W = 512, H = 1024;
  const c = canvas(W, H), g = c.getContext('2d');
  const img = g.createImageData(W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H;
      const i = (y * W + x) * 4;
      const n = hash2(x * 0.71, y * 0.37) * 0.5 + hash2(x * 0.13, y * 0.17) * 0.5;
      let r, gg, b;
      const edge = Math.min(u, 1 - u);
      if (edge < 0.165) {
        // gravel shoulder
        const k = 0.82 + n * 0.45;
        r = 132 * k; gg = 121 * k; b = 100 * k;
      } else {
        // asphalt with subtle wheel-polish bands
        const track = Math.exp(-Math.pow((u - 0.34) / 0.06, 2)) + Math.exp(-Math.pow((u - 0.66) / 0.06, 2));
        const k = 0.86 + n * 0.34 - track * 0.06;
        r = 70 * k; gg = 73 * k; b = 79 * k;
        // edge lines
        const lineW = 0.019;
        if (Math.abs(u - 0.20) < lineW || Math.abs(u - 0.80) < lineW) {
          const wear = hash2(x * 0.9, y * 0.21) > 0.14 ? 1 : 0.45;
          r = 236 * wear; gg = 232 * wear; b = 218 * wear;
        }
        // centre dashed line (dash 4.6m of 16m tile)
        if (Math.abs(u - 0.5) < 0.017 && v < 0.30) {
          const wear = hash2(x * 0.7, y * 0.33) > 0.1 ? 1 : 0.5;
          r = 228 * wear; gg = 203 * wear; b = 120 * wear;
        }
      }
      d[i] = clamp(r, 0, 255); d[i + 1] = clamp(gg, 0, 255); d[i + 2] = clamp(b, 0, 255); d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // cracks / tar seams
  g.strokeStyle = 'rgba(20,20,24,0.35)';
  for (let k = 0; k < 7; k++) {
    g.lineWidth = 1 + (k % 2);
    g.beginPath();
    let x = 110 + hash2(k, 3.1) * 290, y = hash2(k, 7.7) * H;
    g.moveTo(x, y);
    for (let j = 0; j < 10; j++) { x += (hash2(k + j, 1.3) - 0.5) * 44; y += 12 + hash2(j, k) * 26; g.lineTo(x, y); }
    g.stroke();
  }
  const t = tex(c, false, true);
  t.anisotropy = 8;
  return t;
}

export function makeFinishStripeTexture() {
  const c = canvas(256, 64), g = c.getContext('2d');
  const s = 16;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) {
    g.fillStyle = (x + y) % 2 ? '#f2f0e8' : '#1b1b1e';
    g.fillRect(x * s, y * s, s, s);
  }
  return tex(c);
}

export function makeCloudTexture() {
  const c = canvas(256, 128), g = c.getContext('2d');
  g.clearRect(0, 0, 256, 128);
  for (let i = 0; i < 26; i++) {
    const x = 40 + hash2(i, 1.1) * 176, y = 54 + (hash2(i, 2.2) - 0.5) * 44;
    const r = 18 + hash2(i, 3.3) * 34;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.34)');
    gr.addColorStop(0.55, 'rgba(250,252,255,0.16)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill();
  }
  return tex(c);
}

export function makeSoftParticleTexture() {
  const c = canvas(64, 64), g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.4, 'rgba(255,255,255,0.65)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return tex(c);
}

export function makeBlobShadowTexture() {
  const c = canvas(128, 128), g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,0.62)');
  gr.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return tex(c);
}

export function makeRoundelTexture(num, accent = '#b3202a') {
  const S = 128, c = canvas(S, S), g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  g.fillStyle = '#f3efe2'; g.beginPath(); g.arc(64, 64, 58, 0, 6.3); g.fill();
  g.lineWidth = 6; g.strokeStyle = '#17181c'; g.beginPath(); g.arc(64, 64, 55, 0, 6.3); g.stroke();
  g.lineWidth = 3; g.strokeStyle = accent; g.beginPath(); g.arc(64, 64, 46, 0, 6.3); g.stroke();
  g.fillStyle = '#17181c'; g.font = 'bold 62px Arial, Helvetica, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(num), 64, 68);
  return tex(c);
}

export function makeBannerTexture(title, sub, checkered = true) {
  const W = 1024, H = 160, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#14251d'; g.fillRect(0, 0, W, H);
  if (checkered) {
    const s = 20;
    for (let side = 0; side < 2; side++) {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 5; x++) {
        g.fillStyle = (x + y) % 2 ? '#f1ede0' : '#15161a';
        g.fillRect(side === 0 ? x * s : W - (x + 1) * s, y * s, s, s);
      }
    }
  }
  g.fillStyle = '#f4efe0';
  g.font = 'bold 86px Georgia, "Times New Roman", serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(title, W / 2, H / 2 - (sub ? 12 : -4));
  if (sub) {
    g.font = 'bold 26px Arial, sans-serif'; g.fillStyle = '#e2b64a';
    g.fillText(sub, W / 2, H / 2 + 46);
  }
  g.strokeStyle = '#c9a13b'; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6);
  return tex(c);
}

export function makeSignTexture(text, bg = '#1f4a36', fg = '#f4efe0') {
  const W = 512, H = 128, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#e9e3d2'; g.lineWidth = 8; g.strokeRect(8, 8, W - 16, H - 16);
  g.fillStyle = fg; g.font = 'bold 58px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, W / 2, H / 2 + 4);
  return tex(c);
}

export function makeWoodTexture() {
  const W = 128, H = 128, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#7a5a3a'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = `rgba(${40 + hash2(i, 2) * 40},${25 + hash2(i, 4) * 30},12,${0.25 + hash2(i, 6) * 0.3})`;
    g.lineWidth = 1 + hash2(i, 8) * 1.5;
    const y = hash2(i, 1) * H;
    g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(40, y + 4, 90, y - 4, W, y + 2); g.stroke();
  }
  return tex(c, true, true);
}

export function makeStoneTexture() {
  const W = 128, H = 128, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#8f8a7c'; g.fillRect(0, 0, W, H);
  for (let y = 0; y < 6; y++) {
    for (let x = 0; x < 5; x++) {
      const px = x * 26 + (y % 2 ? 13 : 0) + hash2(x, y) * 5, py = y * 22 + 2;
      const v = 120 + hash2(x * 3, y * 5) * 50;
      g.fillStyle = `rgb(${v},${v - 5},${v - 16})`;
      g.fillRect(px + 1, py + 1, 23, 19);
    }
  }
  return tex(c, true, true);
}

export function makeHedgeTexture() {
  const W = 128, H = 128, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#2b4a24'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 600; i++) {
    const x = hash2(i, 1.2) * W, y = hash2(i, 2.4) * H;
    const v = hash2(i, 3.6);
    g.fillStyle = v > 0.5 ? `rgba(${60 + v * 40},${100 + v * 50},${40 + v * 20},0.55)` : 'rgba(16,30,14,0.45)';
    g.beginPath(); g.arc(x, y, 1.5 + hash2(i, 5) * 3.5, 0, 6.3); g.fill();
  }
  return tex(c, true, true);
}
