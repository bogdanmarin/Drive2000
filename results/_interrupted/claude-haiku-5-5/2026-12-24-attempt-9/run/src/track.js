// Route definition: a centreline spline in the XZ plane with height and road half-width.
// Points are hand-authored control points (x, z, y, halfWidth, section name).
import * as THREE from 'three';

// Control points: [x, z, y, halfWidth, section]
// Route runs roughly from the forest start (0,0) westward/northward to a lake-valley finish.
export const CONTROL = [
  [0, 0, 0, 4.2, 'Forest Lane'],
  [-60, 10, 0.5, 4.2, 'Forest Lane'],
  [-130, 14, 1, 4.2, 'Forest Lane'],
  [-200, 8, 1.5, 4.2, 'Forest Lane'],
  [-260, -10, 2, 4.4, 'Farmland'],
  [-320, -20, 3, 4.4, 'Farmland'],
  [-380, -18, 4, 4.4, 'Farmland'],
  [-430, -34, 4.5, 4.4, 'Farmland'],
  [-470, -60, 5, 4.6, 'Village'],
  [-500, -100, 5.5, 4.6, 'Village'],
  [-500, -150, 5.5, 4.6, 'Village'],
  [-470, -190, 5, 4.6, 'Village'],
  [-430, -210, 4.5, 4.6, 'Gorge'],
  [-380, -220, 4, 4.4, 'Gorge'],
  [-330, -240, 3, 4.4, 'Gorge'],
  [-290, -270, 2, 4.4, 'Gorge'],
  [-260, -320, 1, 4.6, 'Gorge'],
  [-230, -360, 0, 4.6, 'Lakeside'],
  [-180, -380, -1, 4.6, 'Lakeside'],
  [-120, -375, -1.5, 4.6, 'Lakeside'],
  [-60, -370, -1.5, 4.6, 'Lakeside'],
  [0, -380, -1, 4.6, 'Overlook'],
  [40, -400, 0, 4.6, 'Overlook'],
  [60, -440, 1, 4.6, 'Overlook'],
  [90, -470, 1.5, 4.6, 'Overlook'],
];

// Build a smooth Catmull-Rom curve through the control points.
export function buildCurve() {
  const pts = CONTROL.map(c => new THREE.Vector3(c[0], c[2], c[1]));
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
}

export function sectionAt(t) {
  // t in [0,1]; map to control index
  const idx = Math.min(CONTROL.length - 1, Math.floor(t * (CONTROL.length - 1)));
  return CONTROL[idx][4];
}
