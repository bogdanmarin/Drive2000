// The garage: original cars spanning the 1950s to the 1990s.
// Each car is a lofted body (stations: [z, halfWidth, yBottom, yTop, roundness]) plus a
// cabin loft, wheel/axle geometry, detail flags and the physics stats.
import { wrapAngle } from './util.js';

export const CARS = [
  {
    id: 'montclair', name: 'Montclair 1600', year: 1955, tag: 'Classic coupé', num: 12,
    blurb: 'Rounded fenders, a singing twin-cam and whitewalls. Slowest in a straight line, but it wears its grip gracefully and forgives almost anything.',
    color: 0x8a1c24, color2: 0x1f3a6e,
    width: 1.6, wheelR: 0.31, wheelW: 0.17, axles: [1.25, -1.25], spokes: 8, rimColor: '#d8d8d8', whitewall: true,
    lights: 'round', chromeBumpers: true, pods: true, exhausts: 1, door: [0.6, -0.65],
    body: [[-2.0, 0.6, 0.5, 0.74, 1], [-1.85, 0.78, 0.42, 0.86, 1], [-1.4, 0.82, 0.32, 0.98, 0.95], [-0.6, 0.8, 0.3, 1.02, 0.9], [0.4, 0.8, 0.3, 1.0, 0.9], [1.2, 0.8, 0.32, 0.92, 0.95], [1.7, 0.74, 0.4, 0.8, 1], [2.0, 0.6, 0.52, 0.68, 1]],
    cabin: [[-1.1, 0.6, 1.0, 1.08, 1], [-0.8, 0.68, 1.0, 1.36, 0.9], [-0.2, 0.68, 1.0, 1.4, 0.85], [0.45, 0.64, 1.0, 1.32, 0.9], [0.9, 0.55, 0.98, 1.08, 1]],
    topSpeed: 51, accel: 6.2, grip: 0.92, brake: 10.5, gears: 4,
    stats: { speed: 2, accel: 3, grip: 4 },
  },
  {
    id: 'marlin', name: 'Marlin Barchetta', year: 1958, tag: 'Open roadster', num: 7,
    blurb: 'A boat-tailed roadster with no roof and no excuses. Light, nimble and a touch nervous — it dances through the village corners.',
    color: 0x1e6f3e, color2: 0xc8a23a,
    width: 1.6, wheelR: 0.3, wheelW: 0.17, axles: [1.22, -1.22], spokes: 6, rimColor: '#e0d070', whitewall: true,
    lights: 'round', chromeBumpers: true, exhausts: 2, open: true, door: [0.4, -0.6],
    body: [[-1.95, 0.58, 0.5, 0.8, 1], [-1.7, 0.78, 0.38, 0.9, 1], [-1.2, 0.8, 0.3, 0.92, 0.95], [-0.4, 0.8, 0.28, 0.9, 0.9], [0.4, 0.8, 0.28, 0.86, 0.9], [1.2, 0.78, 0.3, 0.8, 0.95], [1.7, 0.7, 0.38, 0.74, 1], [1.95, 0.56, 0.5, 0.66, 1]],
    topSpeed: 53, accel: 6.8, grip: 0.9, brake: 10.5, gears: 4,
    stats: { speed: 2, accel: 4, grip: 4 },
  },
  {
    id: 'corso', name: 'Corso Rallye', year: 1971, tag: 'Rally special', num: 23,
    blurb: 'Boxy, loud and covered in spot lamps. Built for forest lanes: huge grip on loose surfaces and a chassis that loves to be thrown.',
    color: 0xe9e2cc, color2: 0xd8451e, stripes: ['#d8451e', -1.9, 1.9, 0.5], roundel: 23,
    width: 1.64, wheelR: 0.31, wheelW: 0.19, axles: [1.3, -1.28], spokes: 4, rimColor: '#b8b8b8',
    lights: 'round', spots: true, mudflaps: true, roofVent: true, exhausts: 1, door: [0.75, -0.6],
    body: [[-2.05, 0.74, 0.4, 0.86, 0.6], [-1.7, 0.8, 0.32, 0.98, 0.55], [-1.0, 0.81, 0.3, 1.04, 0.5], [0, 0.81, 0.3, 1.06, 0.5], [1.0, 0.8, 0.3, 1.0, 0.5], [1.7, 0.76, 0.34, 0.9, 0.55], [2.05, 0.66, 0.42, 0.78, 0.6]],
    cabin: [[-1.6, 0.68, 1.02, 1.12, 0.7], [-1.2, 0.72, 1.04, 1.4, 0.6], [0.0, 0.72, 1.04, 1.44, 0.6], [0.6, 0.68, 1.02, 1.36, 0.65], [1.1, 0.58, 1.0, 1.08, 0.7]],
    topSpeed: 56, accel: 7.6, grip: 1.02, brake: 11.5, gears: 5,
    stats: { speed: 3, accel: 5, grip: 5 },
  },
  {
    id: 'squalo', name: 'Squalo GT', year: 1973, tag: 'Ducktail homologation special', num: 46,
    blurb: 'A lightweight rear-engined coupé with a ducktail and nothing it does not need. The classic Normandie weapon: carry speed, never lift.',
    color: 0xf0ece0, color2: 0xf0b21a, spoiler: 'ducktail', rearEngine: true, roundel: 46,
    width: 1.62, wheelR: 0.31, wheelW: 0.2, axles: [1.3, -1.27], spokes: 5, rimColor: '#c8c8cc',
    lights: 'round', exhausts: 1, door: [0.7, -0.6],
    body: [[-2.07, 0.78, 0.4, 0.86, 0.7], [-1.8, 0.82, 0.3, 0.94, 0.65], [-1.2, 0.82, 0.26, 0.98, 0.6], [-0.3, 0.8, 0.26, 1.0, 0.55], [0.6, 0.78, 0.26, 0.9, 0.55], [1.4, 0.76, 0.28, 0.78, 0.6], [1.9, 0.68, 0.34, 0.68, 0.7], [2.07, 0.56, 0.42, 0.6, 0.8]],
    cabin: [[-1.2, 0.64, 0.96, 1.06, 0.75], [-0.8, 0.7, 0.98, 1.3, 0.65], [0.0, 0.7, 0.98, 1.32, 0.6], [0.5, 0.66, 0.98, 1.22, 0.65], [0.95, 0.56, 0.94, 1.04, 0.75]],
    topSpeed: 60, accel: 8.6, grip: 0.98, brake: 11.5, gears: 5,
    stats: { speed: 4, accel: 6, grip: 5 },
  },
  {
    id: 'vulcano', name: 'Vulcano Turbo', year: 1978, tag: 'Whale-tail turbo widebody', num: 9,
    blurb: 'Flared hips, a whale tail and lag you can time with a sundial. Brutal once the turbo spools; it rewards a brave entry and a patient exit.',
    color: 0xd8451e, color2: 0x141414, spoiler: 'whale', rearEngine: true, flare: 1, hoodScoop: true,
    width: 1.76, wheelR: 0.32, wheelW: 0.24, axles: [1.34, -1.3], spokes: 6, rimColor: '#d0d0d4',
    lights: 'round', exhausts: 1, door: [0.7, -0.6],
    body: [[-2.15, 0.84, 0.42, 0.9, 0.7], [-1.9, 0.88, 0.3, 0.96, 0.65], [-1.3, 0.88, 0.26, 0.98, 0.6], [-0.3, 0.86, 0.26, 1.0, 0.55], [0.6, 0.82, 0.26, 0.9, 0.55], [1.5, 0.82, 0.28, 0.76, 0.6], [2.0, 0.74, 0.34, 0.66, 0.7], [2.15, 0.6, 0.42, 0.58, 0.8]],
    cabin: [[-1.35, 0.66, 0.98, 1.08, 0.75], [-0.95, 0.72, 1.0, 1.3, 0.65], [-0.1, 0.72, 1.0, 1.32, 0.6], [0.5, 0.68, 0.98, 1.22, 0.65], [1.0, 0.58, 0.94, 1.04, 0.75]],
    topSpeed: 68, accel: 9.8, grip: 0.96, brake: 12, gears: 5,
    stats: { speed: 6, accel: 7, grip: 5 },
  },
  {
    id: 'aurelia', name: 'Aurelia GT', year: 1968, tag: 'Front-engine transaxle coupé', num: 31,
    blurb: 'Long bonnet, short deck and a perfectly balanced tail. The gentleman express — effortless, stable and beautifully tied down at speed.',
    color: 0x1f3a6e, color2: 0xb8b0a0, chromeBumpers: true,
    width: 1.66, wheelR: 0.32, wheelW: 0.19, axles: [1.42, -1.35], spokes: 10, rimColor: '#e0e0e4',
    lights: 'rect', exhausts: 2, door: [0.75, -0.65],
    body: [[-2.25, 0.7, 0.44, 0.76, 0.8], [-2.0, 0.82, 0.32, 0.9, 0.7], [-1.4, 0.86, 0.26, 0.96, 0.6], [-0.4, 0.86, 0.25, 0.98, 0.55], [0.6, 0.85, 0.25, 0.96, 0.55], [1.5, 0.82, 0.27, 0.86, 0.6], [2.05, 0.72, 0.34, 0.72, 0.75], [2.25, 0.56, 0.44, 0.62, 0.9]],
    cabin: [[-1.3, 0.62, 0.94, 1.04, 0.8], [-0.9, 0.7, 0.96, 1.3, 0.65], [-0.1, 0.7, 0.96, 1.33, 0.6], [0.5, 0.68, 0.96, 1.26, 0.6], [1.1, 0.58, 0.94, 1.06, 0.75]],
    topSpeed: 62, accel: 8.2, grip: 0.94, brake: 11.5, gears: 5,
    stats: { speed: 4, accel: 6, grip: 4 },
  },
  {
    id: 'tempesta', name: 'Tempesta IV', year: 1994, tag: 'AWD supercar', num: 3,
    blurb: 'Four driven wheels, a mid-mounted V8 and absolutely no drama. The fastest thing on the route — if you can keep it out of the hedges.',
    color: 0xf3c21b, color2: 0x1a1a1a, spoiler: 'wing', rearEngine: true, sideIntakes: true, metallic: true, exhausts: 2,
    width: 1.9, wheelR: 0.33, wheelW: 0.26, axles: [1.38, -1.32], spokes: 5, rimColor: '#c0c0c4',
    lights: 'rect', door: [0.75, -0.6],
    body: [[-2.2, 0.9, 0.4, 0.86, 0.6], [-1.95, 0.96, 0.28, 0.98, 0.55], [-1.3, 0.96, 0.24, 1.0, 0.5], [-0.3, 0.94, 0.24, 1.0, 0.45], [0.6, 0.9, 0.24, 0.86, 0.45], [1.5, 0.86, 0.26, 0.7, 0.5], [2.05, 0.78, 0.3, 0.58, 0.6], [2.2, 0.6, 0.36, 0.5, 0.8]],
    cabin: [[-1.5, 0.66, 0.98, 1.08, 0.75], [-1.0, 0.74, 1.0, 1.22, 0.6], [-0.2, 0.74, 1.0, 1.24, 0.55], [0.4, 0.7, 0.98, 1.14, 0.6], [0.95, 0.6, 0.94, 1.0, 0.7]],
    topSpeed: 76, accel: 11.5, grip: 1.06, brake: 13, gears: 6,
    stats: { speed: 10, accel: 9, grip: 7 },
  },
  {
    id: 'nuvola', name: 'Nuvola GT3', year: 1990, tag: 'Modern classic', num: 55,
    blurb: 'Rounded aero, a high-revving six and a chassis that talks to you. The all-rounder: quick everywhere and endlessly adjustable on the throttle.',
    color: 0x2a8a8a, color2: 0xe8e2d0, spoiler: 'wing', rearEngine: true, metallic: true, exhausts: 2,
    width: 1.78, wheelR: 0.32, wheelW: 0.22, axles: [1.35, -1.3], spokes: 6, rimColor: '#d0d0d4',
    lights: 'rect', door: [0.7, -0.6],
    body: [[-2.12, 0.8, 0.42, 0.9, 0.75], [-1.9, 0.86, 0.3, 0.98, 0.65], [-1.2, 0.88, 0.26, 1.02, 0.55], [-0.2, 0.88, 0.25, 1.04, 0.5], [0.8, 0.86, 0.26, 0.94, 0.5], [1.6, 0.82, 0.28, 0.8, 0.55], [2.0, 0.72, 0.34, 0.68, 0.7], [2.12, 0.6, 0.42, 0.6, 0.85]],
    cabin: [[-1.3, 0.68, 1.0, 1.1, 0.75], [-0.9, 0.74, 1.02, 1.36, 0.6], [0.0, 0.74, 1.02, 1.38, 0.55], [0.6, 0.7, 1.0, 1.28, 0.6], [1.1, 0.6, 0.96, 1.08, 0.7]],
    topSpeed: 70, accel: 10.2, grip: 1.0, brake: 12.5, gears: 6,
    stats: { speed: 8, accel: 8, grip: 6 },
  },
];

export const DIFFICULTIES = [
  { id: 'rookie', name: 'Rookie', aLat: 5.6, speed: 0.8, blurb: 'Relaxed pace. Ideal for a first drive.' },
  { id: 'club', name: 'Club', aLat: 6.9, speed: 0.88, blurb: 'A proper club race. Clean lines required.' },
  { id: 'pro', name: 'Pro', aLat: 7.9, speed: 0.94, blurb: 'Quick, committed and hard to shake.' },
];

export function carById(id) {
  return CARS.find((c) => c.id === id) || CARS[0];
}

// AI entries for a given player car: three different cars with their own liveries.
export function aiGrid(playerId, rng) {
  const pool = CARS.filter((c) => c.id !== playerId);
  const names = ['R. Delacour', 'M. Lindqvist', 'T. Beaumont'];
  const pick = [];
  const order = pool.slice().sort(() => rng() - 0.5);
  // favour mid/high pace cars so the pack mixes with the player's choice
  for (const c of order) if (pick.length < 3) pick.push(c);
  return pick.map((c, i) => ({ car: c, color: i % 2 ? c.color2 : c.color, name: names[i], roundel: [2, 5, 8][i] }));
}

export const gearTops = (spec) => {
  const n = spec.gears;
  const out = [];
  for (let i = 0; i < n; i++) out.push(spec.topSpeed * (0.22 + 0.78 * Math.pow((i + 1) / n, 1.25)));
  return out;
};
