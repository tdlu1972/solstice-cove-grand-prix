// Procedural low-poly kart: chassis, nose cone, wings, sidepods, spoiler, twin chrome exhausts,
// helmeted driver and number plates, coloured per racer; wheels are a separate spinning mesh.

import { MeshBuilder } from './mesh-builder.js';
import { hexColor, shade } from './math3d.js';

export const WHEELS = [
  { x: 0.8, z: -0.74, front: true }, { x: 0.8, z: 0.74, front: true },
  { x: -0.78, z: -0.76, front: false }, { x: -0.78, z: 0.76, front: false },
];
export const WHEEL_RADIUS = 0.3;

export function buildKartBody(racer) {
  const B = hexColor(racer.body), A = hexColor(racer.accent), H = hexColor(racer.helmet), U = hexColor(racer.suit);
  const D = [0.12, 0.12, 0.15, 1], G = [0.27, 0.28, 0.32, 1], C = [0.86, 0.88, 0.92, 1];
  const mb = new MeshBuilder();
  mb.box(0, 0.2, 0, 2.3, 0.1, 1.15, D);
  mb.box(-0.1, 0.42, 0, 1.5, 0.38, 0.92, B, { topX: 0.9, topZ: 0.92, topColor: shade(B, 1.06) });
  mb.box(0.98, 0.36, 0, 0.86, 0.28, 0.74, B, { topX: 0.55, topZ: 0.7, topShiftX: -0.12, topColor: shade(B, 1.08) });
  mb.box(0.98, 0.505, 0, 0.6, 0.02, 0.2, A);
  mb.box(1.28, 0.2, 0, 0.3, 0.09, 1.62, A, { topX: 0.8 });
  for (const s of [-1, 1]) {
    mb.box(1.28, 0.28, s * 0.8, 0.34, 0.24, 0.05, B);
    mb.box(-0.12, 0.37, s * 0.62, 1.12, 0.32, 0.36, B, { topZ: 0.75, topColor: shade(B, 1.05) });
    mb.box(-0.12, 0.47, s * 0.62, 1.0, 0.06, 0.38, A);
    mb.box(0.45, 0.38, s * 0.62, 0.05, 0.2, 0.28, D);
    mb.box(-1.15, 0.86, s * 0.66, 0.4, 0.56, 0.06, A);
  }
  mb.box(-0.1, 0.62, 0, 1.36, 0.025, 0.24, A);
  mb.box(-0.58, 0.78, 0, 0.14, 0.52, 0.64, D);
  mb.box(-0.95, 0.52, 0, 0.5, 0.38, 0.62, G, { topX: 0.8, topZ: 0.8 });
  for (const s of [-1, 1]) mb.cylinderX(-1.26, 0.6, s * 0.17, 0.085, 0.4, 8, C, [0.15, 0.15, 0.16, 1]);
  mb.box(-1.16, 1.12, 0, 0.46, 0.07, 1.42, B, { topColor: shade(B, 1.1) });
  mb.box(-1.16, 1.16, 0, 0.44, 0.02, 0.3, A);
  mb.box(-1.24, 0.26, 0, 0.12, 0.15, 1.34, D);
  // Driver.
  mb.box(0.2, 0.8, 0, 0.06, 0.26, 0.34, D);
  mb.box(-0.27, 0.88, 0, 0.44, 0.52, 0.54, U, { topX: 0.75, topZ: 0.85 });
  for (const s of [-1, 1]) mb.box(-0.02, 0.9, s * 0.24, 0.48, 0.14, 0.14, U);
  mb.sphere(-0.24, 1.3, 0, 0.28, 10, 7, H, {
    colorFn: (nx, ny, nz) => (Math.abs(nz) < 0.2 && ny > -0.2 ? A : H),
  });
  mb.box(-0.02, 1.31, 0, 0.13, 0.13, 0.38, [0.1, 0.14, 0.2, 1], { topColor: [0.25, 0.4, 0.55, 1] });
  return mb;
}

/** Number plates: rear (towards the chase camera), and on each sidepod. Textured with the plate canvas. */
export function buildKartPlates() {
  const mb = new MeshBuilder();
  const w = [1, 1, 1, 1];
  mb.face([-1.205, 0.36, 0.26], [-1.205, 0.36, -0.26], [-1.205, 0.8, -0.26], [-1.205, 0.8, 0.26], w, [0, 1, 1, 0]);
  for (const s of [-1, 1]) {
    const z = s * 0.805;
    mb.face([-0.42, 0.25, z], [0.08, 0.25, z], [0.08, 0.5, z], [-0.42, 0.5, z], w, s > 0 ? [0, 1, 1, 0] : [1, 1, 0, 0]);
  }
  mb.face([0.72, 0.51, -0.2], [1.1, 0.51, -0.16], [1.1, 0.51, 0.16], [0.72, 0.51, 0.2], w, [0, 1, 1, 0]);
  return mb;
}

export function buildWheel() {
  const mb = new MeshBuilder();
  const tire = [0.1, 0.1, 0.11, 1];
  mb.cylinderZ(0, 0, 0, WHEEL_RADIUS, 0.32, 12, tire, [0.16, 0.16, 0.18, 1], [0.85, 0.86, 0.9, 1]);
  for (const s of [-1, 1]) {
    mb.box(0, 0, s * 0.165, 0.42, 0.07, 0.02, [0.92, 0.92, 0.95, 1]);
    mb.box(0, 0, s * 0.165, 0.07, 0.42, 0.02, [0.92, 0.92, 0.95, 1]);
  }
  return mb;
}
