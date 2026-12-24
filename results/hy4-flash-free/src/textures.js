import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function tex(canvas, repeatX = 1, repeatY = 1, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createTextures() {
  const T = {};

  // Asphalt: granular dark tarmac with edge lines and dashed centre line (v across road, u along road)
  {
    const [c, g] = makeCanvas(256, 512);
    const rnd = seeded(71);
    g.fillStyle = '#3a3d40'; g.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 14000; i++) {
      const x = rnd() * 256, y = rnd() * 512;
      const v = 42 + Math.floor(rnd() * 46);
      g.fillStyle = `rgb(${v},${v + 2},${v + 3})`;
      g.fillRect(x, y, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    for (let i = 0; i < 450; i++) {
      g.strokeStyle = `rgba(20,22,24,${0.08 + rnd() * 0.12})`;
      g.beginPath();
      const x = rnd() * 256, y = rnd() * 512;
      g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 20, y + (rnd() - 0.5) * 40); g.stroke();
    }
    // tyre rubber darkening in wheel tracks
    const gr = g.createLinearGradient(0, 0, 256, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.22, 'rgba(0,0,0,0.16)');
    gr.addColorStop(0.42, 'rgba(0,0,0,0)'); gr.addColorStop(0.58, 'rgba(0,0,0,0)');
    gr.addColorStop(0.78, 'rgba(0,0,0,0.16)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 512);
    // solid white edge lines
    g.fillStyle = 'rgba(238,236,224,0.88)';
    g.fillRect(9, 0, 6, 512); g.fillRect(241, 0, 6, 512);
    // dashed centre line
    g.fillStyle = 'rgba(236,225,178,0.88)';
    g.fillRect(126, 24, 4, 170); g.fillRect(126, 280, 4, 170);
    T.asphalt = tex(c, 1, 1);
  }

  // Gravel shoulder
  {
    const [c, g] = makeCanvas(128, 128);
    const rnd = seeded(19);
    g.fillStyle = '#8b8069'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 6000; i++) {
      const v = 95 + Math.floor(rnd() * 75);
      g.fillStyle = `rgb(${v},${v - 7},${v - 22})`;
      g.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    T.gravel = tex(c, 1, 1);
  }

  // Meadow / patchwork ground texture (tiled)
  {
    const [c, g] = makeCanvas(256, 256);
    const rnd = seeded(303);
    g.fillStyle = '#6f8c46'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 9000; i++) {
      const x = rnd() * 256, y = rnd() * 256;
      const pick = rnd();
      g.fillStyle = pick < 0.45 ? `rgba(112,143,60,${0.2 + rnd() * 0.35})`
        : pick < 0.8 ? `rgba(82,110,48,${0.2 + rnd() * 0.35})`
        : `rgba(176,164,92,${0.15 + rnd() * 0.3})`;
      g.fillRect(x, y, 1 + rnd() * 4, 1 + rnd() * 4);
    }
    T.grass = tex(c, 1, 1);
  }

  // Ploughed field / farmland patch
  {
    const [c, g] = makeCanvas(256, 256);
    const rnd = seeded(404);
    g.fillStyle = '#b09a63'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 7) {
      g.fillStyle = `rgba(${110 + Math.floor(rnd() * 30)},${90 + Math.floor(rnd() * 25)},${50 + Math.floor(rnd() * 20)},0.32)`;
      g.fillRect(0, y, 256, 3);
    }
    for (let i = 0; i < 4000; i++) {
      g.fillStyle = `rgba(230,210,145,${rnd() * 0.25})`;
      g.fillRect(rnd() * 256, rnd() * 256, 2, 2);
    }
    T.field = tex(c, 1, 1);
  }

  // Half-timbered plaster wall
  {
    const [c, g] = makeCanvas(256, 256);
    const rnd = seeded(88);
    g.fillStyle = '#e8ddc4'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3000; i++) {
      g.fillStyle = `rgba(160,140,110,${rnd() * 0.1})`;
      g.fillRect(rnd() * 256, rnd() * 256, 3, 3);
    }
    const beam = (x1, y1, x2, y2, w) => {
      g.strokeStyle = '#4c3526'; g.lineWidth = w;
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      g.strokeStyle = 'rgba(255,240,210,0.18)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x1 - 1, y1 - 1); g.lineTo(x2 - 1, y2 - 1); g.stroke();
    };
    beam(0, 8, 256, 8, 14); beam(0, 124, 256, 124, 12); beam(0, 244, 256, 244, 14);
    beam(8, 0, 8, 256, 14); beam(248, 0, 248, 256, 14); beam(128, 0, 128, 256, 9);
    beam(12, 124, 128, 16, 10); beam(128, 16, 244, 124, 10);
    beam(12, 244, 128, 132, 9); beam(128, 132, 244, 244, 9);
    T.timber = tex(c, 1, 1);
  }

  // Stone / cliff rock
  {
    const [c, g] = makeCanvas(256, 256);
    const rnd = seeded(505);
    g.fillStyle = '#8b8579'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 160; i++) {
      const x = rnd() * 256, y = rnd() * 256, w = 12 + rnd() * 40, h = 8 + rnd() * 24;
      const v = 100 + Math.floor(rnd() * 65);
      g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.5)`;
      g.beginPath();
      g.moveTo(x, y); g.lineTo(x + w, y + (rnd() - 0.5) * 6);
      g.lineTo(x + w - 4, y + h); g.lineTo(x + 2, y + h + (rnd() - 0.5) * 5);
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(55,52,48,0.4)'; g.lineWidth = 1; g.stroke();
    }
    T.stone = tex(c, 1, 1);
  }

  // Roof tiles
  {
    const [c, g] = makeCanvas(128, 128);
    g.fillStyle = '#8a4534'; g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 12) {
      for (let x = 0; x < 128; x += 16) {
        const xx = x + ((y / 12) % 2) * 8;
        g.fillStyle = '#a0523b'; g.fillRect(xx + 1, y + 1, 14, 10);
        g.fillStyle = 'rgba(40,20,15,0.35)'; g.fillRect(xx, y + 10, 16, 2);
      }
    }
    T.roof = tex(c, 2, 2);
  }

  // Bark
  {
    const [c, g] = makeCanvas(64, 128);
    const rnd = seeded(61);
    g.fillStyle = '#594434'; g.fillRect(0, 0, 64, 128);
    for (let i = 0; i < 120; i++) {
      g.strokeStyle = `rgba(${30 + Math.floor(rnd() * 55)},${22 + Math.floor(rnd() * 40)},${16 + Math.floor(rnd() * 30)},0.6)`;
      g.lineWidth = 1 + rnd() * 2;
      const x = rnd() * 64;
      g.beginPath(); g.moveTo(x, rnd() * 128); g.lineTo(x + (rnd() - 0.5) * 6, rnd() * 128); g.stroke();
    }
    T.bark = tex(c, 1, 2);
  }

  // Water normal-ish / ripple texture
  {
    const [c, g] = makeCanvas(256, 256);
    const rnd = seeded(999);
    g.fillStyle = '#2b6f86'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 500; i++) {
      const x = rnd() * 256, y = rnd() * 256;
      g.strokeStyle = `rgba(190,228,235,${0.05 + rnd() * 0.14})`;
      g.lineWidth = 1 + rnd() * 1.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 10 + rnd() * 26, y + (rnd() - 0.5) * 3); g.stroke();
    }
    T.water = tex(c, 1, 1);
  }

  // Hay / straw
  {
    const [c, g] = makeCanvas(128, 128);
    const rnd = seeded(212);
    g.fillStyle = '#c6a654'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 2600; i++) {
      g.strokeStyle = `rgba(${170 + Math.floor(rnd() * 70)},${140 + Math.floor(rnd() * 60)},${65 + Math.floor(rnd() * 40)},0.75)`;
      g.lineWidth = 1;
      const x = rnd() * 128, y = rnd() * 128;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 9, y + 3 + rnd() * 7); g.stroke();
    }
    T.hay = tex(c, 1, 1);
  }

  // Racing roundel (transparent background, white ring + number)
  {
    const [c, g] = makeCanvas(128, 128);
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = '#f4efe0'; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#18283c'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.stroke();
    T.roundel = tex(c, 1, 1);
  }

  return T;
}
