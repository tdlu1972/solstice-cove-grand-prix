// Procedural models for moving race objects: prism item crates, tar globs, brass bumpers,
// storm bells, the start-gantry signal lamps and windmill sails.

import { MeshBuilder } from './mesh-builder.js';

export function buildCrate() {
  const mb = new MeshBuilder();
  const facets = [[1, 0.42, 0.62, 1], [1, 0.78, 0.3, 1], [0.4, 0.92, 0.84, 1], [0.48, 0.66, 1, 1], [0.86, 0.5, 1, 1], [1, 0.6, 0.38, 1]];
  mb.gem(0, 0, 0, 0.95, 1.25, 6, facets);
  return mb;
}

export function buildCrateCore() {
  const mb = new MeshBuilder();
  mb.gem(0, 0, 0, 0.36, 0.5, 4, [[1, 1, 0.9, 1], [1, 0.95, 0.7, 1]]);
  return mb;
}

export function buildTar() {
  const mb = new MeshBuilder();
  const c = [0.16, 0.1, 0.2, 1];
  mb.sphere(0, 0, 0, 1.25, 12, 6, c, { sy: 0.32, colorFn: (nx, ny) => (ny > 0.75 ? [0.36, 0.26, 0.44, 1] : c) });
  mb.sphere(0.5, 0.32, 0.3, 0.32, 8, 5, [0.24, 0.16, 0.3, 1]);
  mb.sphere(-0.4, 0.26, -0.35, 0.24, 8, 5, [0.24, 0.16, 0.3, 1]);
  return mb;
}

export function buildBumper() {
  const mb = new MeshBuilder();
  const brass = [0.95, 0.72, 0.22, 1], dark = [0.55, 0.36, 0.08, 1];
  mb.cylinderZ(0, 0, 0, 0.75, 0.42, 16, brass, [1, 0.84, 0.4, 1], [1, 0.95, 0.7, 1]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    mb.box(Math.cos(a) * 0.78, Math.sin(a) * 0.78, 0, 0.16, 0.16, 0.5, dark);
  }
  return mb;
}

export function buildBell() {
  const mb = new MeshBuilder();
  const brass = [1, 0.78, 0.25, 1];
  const prof = [[0.2, 1.9], [0.55, 1.75], [0.75, 1.3], [0.85, 0.7], [1.15, 0.15], [1.25, 0]];
  for (let i = 0; i < prof.length - 1; i++) {
    const [r0, y0] = prof[i + 1], [r1, y1] = prof[i];
    mb.cylinder(0, y0, 0, r0, r1, y1 - y0, 14, brass, { capTop: i === 0 });
  }
  mb.sphere(0, -0.15, 0, 0.25, 8, 5, [0.6, 0.4, 0.1, 1]);
  mb.cylinder(0, 1.9, 0, 0.12, 0.12, 0.35, 6, [0.5, 0.35, 0.1, 1]);
  return mb;
}

export function buildLamp() {
  const mb = new MeshBuilder();
  mb.sphere(0, 0, 0, 0.42, 10, 6, [1, 1, 1, 1]);
  return mb;
}

export function buildSails() {
  const mb = new MeshBuilder();
  const cloth = [0.98, 0.95, 0.88, 1], spar = [0.4, 0.27, 0.15, 1];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    // Spar along the arm (in local YZ plane, axis = local X).
    mb.face([0, c * 0.3, s * 0.3], [0, c * 7.5, s * 7.5], [0.05, c * 7.5 + s * 0.12, s * 7.5 - c * 0.12], [0.05, c * 0.3 + s * 0.12, s * 0.3 - c * 0.12], spar);
    const c2 = Math.cos(a + 0.42), s2 = Math.sin(a + 0.42);
    mb.face([0.02, c * 1.2, s * 1.2], [0.02, c * 7.2, s * 7.2], [0.02, c2 * 6.4, s2 * 6.4], [0.02, c2 * 1.6, s2 * 1.6], i % 2 ? cloth : [0.95, 0.46, 0.3, 1]);
  }
  mb.sphere(0.2, 0, 0, 0.5, 8, 5, spar);
  return mb;
}
