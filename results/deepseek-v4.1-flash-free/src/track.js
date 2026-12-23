import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';

export const TRACK_PTS = [
  [0, 6, 0], [130, 6.5, -8], [260, 8, -55], [390, 10, -50], [520, 12, 5], [650, 13, 55],
  [780, 14, 40], [900, 15, -15], [1020, 15, -60], [1130, 15, -30], [1230, 15, 20],
  [1330, 15, 10], [1430, 15, -45], [1530, 18, -85], [1630, 22, -45], [1730, 22, 25],
  [1830, 19, 65], [1940, 15, 30], [2060, 11, -20], [2190, 8, -15], [2320, 6, 25],
  [2440, 5, 30], [2560, 5, 30],
];

export const ROAD_HALF = 4.2;
export const SHOULDER = 5.8;
export const START_S = 40;
export const FINISH_S = 2440;
export const GRID = [40, 47.5, 55, 62.5];

export const SECTIONS = [
  { s0: 0, s1: 520, id: 'forest', name: 'Forêt des Hêtres', fr: 'Forêt' },
  { s0: 520, s1: 1010, id: 'farm', name: 'Campagne de Bray', fr: 'Campagne' },
  { s0: 1010, s1: 1370, id: 'village', name: 'Village de Hautecour', fr: 'Village' },
  { s0: 1370, s1: 1850, id: 'gorge', name: 'Gorges du Loup', fr: 'Gorges' },
  { s0: 1850, s1: 9999, id: 'lake', name: 'Lac & Belvédère', fr: 'Lac' },
];

export function sectionAt(s) {
  for (const sec of SECTIONS) if (s >= sec.s0 && s < sec.s1) return sec;
  return SECTIONS[SECTIONS.length - 1];
}

export function buildTrack() {
  const curve = new THREE.CatmullRomCurve3(TRACK_PTS.map(p => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
  curve.arcLengthDivisions = 2000;
  const length = curve.getLength();
  const STEP = 2;
  const n = Math.ceil(length / STEP);
  const pts = curve.getSpacedPoints(n);
  const samples = [];
  for (let i = 0; i <= n; i++) {
    const p = pts[i];
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)];
    let tx = b.x - a.x, tz = b.z - a.z;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    samples.push({ i, s: i * (length / n), x: p.x, y: p.y, z: p.z, tx, tz, nx: tz, nz: -tx, curv: 0 });
  }
  const ds = length / n;
  for (let i = 1; i < n; i++) {
    const a = samples[i - 1], b = samples[i + 1];
    const dtx = (b.tx - a.tx) / (2 * ds), dtz = (b.tz - a.tz) / (2 * ds);
    samples[i].curv = dtx * samples[i].tz - dtz * samples[i].tx; // signed
  }
  const track = {
    curve, length, step: ds, n, samples,
    finishS: FINISH_S, startS: START_S,
    frame(s) {
      const f = clamp(s, 0, length) / ds;
      const i = Math.min(n - 1, Math.floor(f));
      const a = samples[i], b = samples[i + 1];
      const k = f - i;
      return {
        x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k),
        tx: lerp(a.tx, b.tx, k), tz: lerp(a.tz, b.tz, k),
        nx: lerp(a.nx, b.nx, k), nz: lerp(a.nz, b.nz, k),
        curv: lerp(a.curv, b.curv, k),
      };
    },
    pos(s, t = 0, dy = 0) {
      const f = this.frame(s);
      return new THREE.Vector3(f.x + f.nx * t, f.y + dy, f.z + f.nz * t);
    },
    heightY(s) {
      if (s <= 0) return samples[0].y;
      if (s >= length) return samples[n].y;
      const f = s / ds, i = Math.floor(f);
      return lerp(samples[i].y, samples[i + 1].y, f - i);
    },
    project(x, z, guessIdx = 0, win = 26) {
      let best = -1, bd = 1e18;
      const i0 = Math.max(0, Math.floor(guessIdx) - win), i1 = Math.min(n, Math.floor(guessIdx) + win);
      for (let i = i0; i <= i1; i++) {
        const p = samples[i];
        const dx = x - p.x, dz = z - p.z;
        const d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = i; }
      }
      // global fallback if far
      if (bd > 50 * 50) {
        for (let i = 0; i <= n; i++) {
          const p = samples[i];
          const dx = x - p.x, dz = z - p.z, d = dx * dx + dz * dz;
          if (d < bd) { bd = d; best = i; }
        }
      }
      const p = samples[best];
      const dx = x - p.x, dz = z - p.z;
      const along = dx * p.tx + dz * p.tz;
      const t = dx * p.nx + dz * p.nz;
      return { idx: best, s: clamp(p.s + along, 0, length), t };
    },
  };
  return track;
}
