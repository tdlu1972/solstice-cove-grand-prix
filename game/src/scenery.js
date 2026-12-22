// Static scenery for each circuit: the start gantry, grandstands, pennant strings, stone arches,
// lighthouse, whitewashed village, sailboats, windmills, mesas, aqueduct, lanterns and trees.

import { MeshBuilder } from './mesh-builder.js';
import { createRng } from './random.js';
import { mainLimit } from './track-geometry.js';
import { shade } from './math3d.js';

const FLAG_COLORS = [[0.95, 0.3, 0.25, 1], [1, 0.8, 0.2, 1], [0.15, 0.75, 0.78, 1], [1, 0.97, 0.9, 1], [0.2, 0.42, 0.9, 1], [0.6, 0.85, 0.3, 1]];

export function buildScenery(track, terrain) {
  const def = track.def;
  const rng = createRng((def.terrain?.seed ?? 1) * 977 + 5);
  const L = track.length;
  const plain = new MeshBuilder();   // vertex-coloured solids
  const stone = new MeshBuilder();   // stone-textured masonry
  const glow = new MeshBuilder();    // emissive bits (lamps, lantern glass)
  const checker = new MeshBuilder(); // gantry pillars
  const banner = new MeshBuilder();
  const crowd = new MeshBuilder();
  const trees = new MeshBuilder();
  const dynamic = { sails: [], lamps: [], gantry: null };
  const avoid = []; // circles trees keep out of: [x, z, r]
  const H = (x, z) => terrain.heightAt(x, z);
  const frame = (d) => track.pointAt(d);
  const at = (p, lat) => [p.x + p.nx * lat, p.z + p.nz * lat];

  // --- Start/finish gantry -------------------------------------------------------------
  {
    const p = frame(0);
    const yaw = Math.atan2(p.tz, p.tx);
    const span = mainLimit(p.w) + 2.2;
    const y = p.y;
    checker.transform(p.x, y, p.z, yaw);
    for (const s of [-1, 1]) {
      checker.box(0, 5, s * span, 1.6, 10, 1.6, [1, 1, 1, 1]);
    }
    checker.identity();
    plain.transform(p.x, y, p.z, yaw);
    plain.box(0, 10.6, 0, 1.8, 2.6, span * 2 + 1.6, [0.1, 0.16, 0.32, 1]);
    plain.box(0, 12.1, 0, 2.0, 0.4, span * 2 + 2.2, [1, 0.7, 0.12, 1]);
    plain.box(0, 9.15, 0, 2.0, 0.3, span * 2 + 2.2, [1, 0.7, 0.12, 1]);
    plain.box(-0.7, 8.4, 0, 0.6, 1.3, 7.4, [0.08, 0.08, 0.1, 1]);
    for (const s of [-1, 1]) {
      plain.box(0, 13.4, s * span, 0.15, 2.6, 0.15, [0.3, 0.3, 0.3, 1]);
      plain.face([0, 13.6, s * span], [0, 14.6, s * span], [0, 14.1, s * span + s * 2.4], [0, 14.1, s * span + s * 2.4], s > 0 ? FLAG_COLORS[0] : FLAG_COLORS[2]);
    }
    plain.identity();
    banner.transform(p.x, y, p.z, yaw);
    for (const fx of [-0.92, 0.92]) {
      const W = span - 1.2;
      if (fx < 0) banner.face([fx, 9.45, -W], [fx, 9.45, W], [fx, 11.85, W], [fx, 11.85, -W], [1, 1, 1, 1], [0, 1, 1, 0]);
      else banner.face([fx, 9.45, W], [fx, 9.45, -W], [fx, 11.85, -W], [fx, 11.85, W], [1, 1, 1, 1], [0, 1, 1, 0]);
    }
    banner.identity();
    for (let k = 0; k < 5; k++) {
      const lat = (k - 2) * 1.4;
      dynamic.lamps.push({ x: p.x + p.nx * lat - p.tx * 1.05, y: y + 8.4, z: p.z + p.nz * lat - p.tz * 1.05, k });
    }
    dynamic.gantry = { x: p.x, y, z: p.z, yaw };
    avoid.push([p.x, p.z, 30]);
  }

  // --- Props -------------------------------------------------------------------------------
  for (const prop of def.props ?? []) {
    switch (prop.type) {
      case 'grandstand': grandstand(prop); break;
      case 'pennants': pennants(prop); break;
      case 'arch': arch(prop); break;
      case 'lighthouse': lighthouse(prop); break;
      case 'village': village(prop); break;
      case 'boats': boats(prop); break;
      case 'windmill': windmill(prop); break;
      case 'mesas': mesas(prop); break;
      case 'aqueduct': aqueduct(prop); break;
      case 'lanterns': lanterns(); break;
      default: break;
    }
  }
  if (track.shortcut?.style === 'ledge') rockArch();
  if (track.shortcut?.style === 'pier') parasols();

  function grandstand({ at: f, side, length }) {
    const p = frame(f * L);
    const yaw = Math.atan2(p.tz, p.tx);
    const base = mainLimit(p.w) + 3.2;
    const y0 = Math.min(p.y, H(...at(p, side * (base + 6)))) - 0.5;
    const tiers = 6;
    plain.transform(p.x, y0, p.z, yaw);
    crowd.transform(p.x, y0, p.z, yaw);
    for (let t = 0; t < tiers; t++) {
      const lat0 = side * (base + t * 1.9), lat1 = side * (base + (t + 1) * 1.9);
      const top = 1.2 + t * 1.15 + (p.y - y0);
      plain.box(0, top / 2, (lat0 + lat1) / 2, length, top, Math.abs(lat1 - lat0), [0.86, 0.84, 0.8, 1], { topColor: [0.7, 0.72, 0.78, 1] });
      // Spectators on each riser, facing the track.
      const zf = lat0 - side * 0.02;
      const v0 = t / tiers, v1 = (t + 1) / tiers;
      if (side > 0) crowd.face([-length / 2, top - 0.05, zf], [length / 2, top - 0.05, zf], [length / 2, top + 1.05, zf + side * 0.9], [-length / 2, top + 1.05, zf + side * 0.9], [1, 1, 1, 1], [0, v1, length / 12, v0]);
      else crowd.face([length / 2, top - 0.05, zf], [-length / 2, top - 0.05, zf], [-length / 2, top + 1.05, zf + side * 0.9], [length / 2, top + 1.05, zf + side * 0.9], [1, 1, 1, 1], [0, v1, length / 12, v0]);
    }
    const roofY = 1.2 + tiers * 1.15 + (p.y - y0) + 3.2;
    const rl0 = side * (base - 0.5), rl1 = side * (base + tiers * 1.9 + 0.5);
    const stripes = Math.round(length / 4);
    for (let k = 0; k < stripes; k++) {
      const x0 = -length / 2 + (k * length) / stripes;
      plain.box(x0 + length / stripes / 2, roofY, (rl0 + rl1) / 2, length / stripes, 0.35, Math.abs(rl1 - rl0), k % 2 ? [1, 0.96, 0.88, 1] : [0.92, 0.3, 0.24, 1]);
    }
    for (let k = 0; k <= 4; k++) {
      const x = -length / 2 + (k * length) / 4;
      plain.box(x, roofY / 2, rl1, 0.4, roofY, 0.4, [0.3, 0.32, 0.38, 1]);
      plain.box(x, roofY / 2 + 1, rl0 + side * 0.3, 0.3, roofY - 2, 0.3, [0.3, 0.32, 0.38, 1]);
    }
    plain.identity();
    crowd.identity();
    avoid.push([p.x + p.nx * side * (base + 8), p.z + p.nz * side * (base + 8), length * 0.6 + 8]);
  }

  function pennants({ from, to }) {
    let span = ((to - from) % 1 + 1) % 1;
    const step = 26;
    for (let d = from * L; d <= from * L + span * L; d += step) {
      const dd = ((d % L) + L) % L;
      if (dd < 44 || dd > L - 30) continue;
      const p = frame(d);
      const lim = mainLimit(p.w) + 1.9;
      const a = at(p, -lim), b = at(p, lim);
      const ya = p.y, yb = p.y;
      for (const q of [a, b]) {
        plain.cylinder(q[0], p.y - 1, q[1], 0.13, 0.1, 9.2, 5, [0.92, 0.92, 0.95, 1]);
      }
      const n = 30;
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 0.6) / n;
        const sag = (t) => 8 - Math.sin(t * Math.PI) * 1.4;
        const P = (t) => [a[0] + (b[0] - a[0]) * t, ya + (yb - ya) * t + sag(t), a[1] + (b[1] - a[1]) * t];
        const p0 = P(t0), p1 = P(t1);
        const mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 - 0.75, (p0[2] + p1[2]) / 2];
        plain.face(p0, p1, mid, mid, FLAG_COLORS[(k + Math.floor(d / step)) % FLAG_COLORS.length]);
      }
    }
  }

  function arch({ at: f }) {
    const p = frame(f * L);
    const yaw = Math.atan2(p.tz, p.tx);
    const lim = mainLimit(p.w) + 2.4;
    stone.transform(p.x, p.y, p.z, yaw);
    for (const s of [-1, 1]) {
      stone.box(0, 4.5, s * lim, 3.2, 11, 3.2, [1, 0.95, 0.88, 1]);
      stone.box(0, 0.2, s * lim, 4, 2, 4, [0.9, 0.85, 0.78, 1]);
    }
    const segs = 14;
    const rise = 5.5;
    for (let k = 0; k < segs; k++) {
      const t0 = k / segs, t1 = (k + 1) / segs;
      const zA = -lim + 2 * lim * t0, zB = -lim + 2 * lim * t1;
      const yA = 10 + Math.sin(t0 * Math.PI) * rise, yB = 10 + Math.sin(t1 * Math.PI) * rise;
      stone.transform(p.x, p.y, p.z, yaw);
      const cz = (zA + zB) / 2, cy = (yA + yB) / 2;
      stone.box(0, cy, cz, 2.6, 2.2, Math.abs(zB - zA) + 0.3, [1, 0.94, 0.86, 1]);
    }
    stone.identity();
    plain.transform(p.x, p.y, p.z, yaw);
    plain.box(-1.4, 13.4, 0, 0.2, 2.2, 10, [0.1, 0.16, 0.32, 1]);
    plain.identity();
    banner.transform(p.x, p.y, p.z, yaw);
    banner.face([-1.52, 12.4, -4.8], [-1.52, 12.4, 4.8], [-1.52, 14.4, 4.8], [-1.52, 14.4, -4.8], [1, 1, 1, 1], [0, 1, 1, 0]);
    banner.identity();
  }

  function lighthouse({ x, z }) {
    const y = Math.max(H(x, z), 0) - 0.5;
    stone.sphere(x, y, z, 8, 9, 5, [0.8, 0.72, 0.62, 1], { sy: 0.55 });
    const bands = 7, total = 24;
    for (let k = 0; k < bands; k++) {
      const r0 = 3.4 - (k / bands) * 1.1, r1 = 3.4 - ((k + 1) / bands) * 1.1;
      plain.cylinder(x, y + 2 + (k * total) / bands, z, r0, r1, total / bands, 14, k % 2 ? [0.9, 0.2, 0.18, 1] : [0.98, 0.97, 0.94, 1], { capTop: false });
    }
    const top = y + 2 + total;
    plain.cylinder(x, top, z, 3.2, 3.2, 0.5, 14, [0.15, 0.17, 0.2, 1]);
    glow.cylinder(x, top + 0.5, z, 1.7, 1.7, 2.6, 10, [1, 0.92, 0.55, 1]);
    plain.cylinder(x, top + 3.1, z, 2.2, 0.2, 2.6, 10, [0.9, 0.2, 0.18, 1]);
    avoid.push([x, z, 14]);
  }

  function house(x, z, rotation, scale) {
    const y = H(x, z) - 0.5;
    const w = (5 + rng.next() * 4) * scale, d = (5 + rng.next() * 3) * scale, h = (4 + rng.next() * 4) * scale;
    plain.transform(x, y, z, rotation);
    const wall = rng.chance(0.8) ? [0.97, 0.95, 0.9, 1] : rng.pick([[1, 0.86, 0.62, 1], [0.98, 0.76, 0.6, 1], [0.8, 0.9, 0.95, 1]]);
    plain.box(0, h / 2, 0, w, h + 1, d, wall);
    const roofC = rng.chance(0.7) ? [0.8, 0.38, 0.22, 1] : [0.3, 0.5, 0.85, 1];
    plain.box(0, h + 1.5, 0, w + 0.8, 2, d + 0.8, roofC, { topX: 0.1, topZ: 0.5 });
    const trim = rng.pick([[0.18, 0.4, 0.75, 1], [0.15, 0.55, 0.55, 1], [0.6, 0.25, 0.2, 1]]);
    plain.box(w / 2 + 0.02, 1.3, 0, 0.1, 2.4, 1.2, trim);
    for (const s of [-1, 1]) plain.box(w / 2 + 0.02, h * 0.62 + 0.4, s * d * 0.28, 0.1, 1.1, 0.9, trim);
    plain.identity();
    avoid.push([x, z, Math.max(w, d) * 0.8]);
  }

  function nearTrack(x, z, margin) {
    const m = track.locateMain(x, z);
    if (Math.abs(m.lat) < mainLimit(m.w) + margin) return true;
    if (track.shortcut) {
      const s = track.shortcut.locate(x, z);
      if (s.dist < track.shortcut.width / 2 + margin + 2) return true;
    }
    return false;
  }

  function village({ x, z, count, spread }) {
    for (let i = 0; i < count; i++) {
      const hx = x + rng.range(-spread, spread), hz = z + rng.range(-spread, spread) * 0.7;
      if (H(hx, hz) < 1.2 || nearTrack(hx, hz, 10)) continue;
      house(hx, hz, rng.range(0, Math.PI * 2) * 0.2 + rng.int(0, 3) * (Math.PI / 2), 1);
    }
  }

  function boats({ x, z, count, spread }) {
    for (let i = 0; i < count * 3 && count > 0; i++) {
      const bx = x + rng.range(-spread, spread), bz = z + rng.range(-spread * 0.4, spread * 0.4);
      if (H(bx, bz) > -2.5) continue;
      count--;
      const yaw = rng.range(0, Math.PI * 2);
      const hull = rng.pick([[0.98, 0.98, 0.96, 1], [0.2, 0.42, 0.85, 1], [0.92, 0.3, 0.25, 1], [1, 0.8, 0.25, 1]]);
      const s = rng.range(0.8, 1.5);
      plain.transform(bx, 0, bz, yaw, 0, 0, s);
      plain.box(0, 0.3, 0, 7, 1.4, 2.4, hull, { topX: 1.08, topZ: 1.1, bottomColor: hull });
      plain.box(3.6, 0.4, 0, 1.4, 1.2, 1.6, hull, { topZ: 0.2 });
      plain.box(-0.4, 1.1, 0, 3.4, 0.15, 2.2, [0.75, 0.55, 0.32, 1]);
      plain.cylinder(0.6, 1, 0, 0.1, 0.08, 8, 5, [0.9, 0.9, 0.9, 1]);
      plain.face([0.7, 1.6, 0.05], [0.7, 8.6, 0.05], [3.6, 1.6, 0.05], [3.6, 1.6, 0.05], [1, 0.98, 0.93, 1]);
      plain.face([0.4, 1.8, 0.05], [0.4, 7.6, 0.05], [-2.8, 1.8, 0.05], [-2.8, 1.8, 0.05], rng.pick(FLAG_COLORS));
      plain.identity();
    }
  }

  function windmill({ x, z }) {
    if (nearTrack(x, z, 8)) return;
    const y = H(x, z) - 0.5;
    plain.cylinder(x, y, z, 3.6, 3.0, 11, 12, [0.98, 0.96, 0.92, 1], { capTop: false });
    plain.cylinder(x, y + 11, z, 3.3, 0.3, 4, 12, [0.62, 0.36, 0.2, 1]);
    // Face the track.
    const m = track.locateMain(x, z);
    const tp = track.pointAt(m.d);
    const yaw = Math.atan2(tp.z - z, tp.x - x);
    plain.transform(x, y, z, yaw);
    plain.box(3.2, 1.4, 0, 0.3, 2.6, 1.4, [0.3, 0.42, 0.7, 1]);
    plain.box(3.0, 6.5, 0, 0.3, 1.2, 1.0, [0.3, 0.42, 0.7, 1]);
    plain.identity();
    dynamic.sails.push({ x: x + Math.cos(yaw) * 3.4, y: y + 11.8, z: z + Math.sin(yaw) * 3.4, yaw, speed: 0.8 + rng.next() * 0.5, phase: rng.next() * 6 });
    avoid.push([x, z, 10]);
  }

  function mesas({ count }) {
    const b = terrain.bounds;
    let made = 0;
    for (let i = 0; i < 400 && made < count; i++) {
      const x = rng.range(b.x0 + 150, b.x1 - 150), z = rng.range(b.z0 + 150, b.z1 - 150);
      const m = track.locateMain(x, z);
      if (Math.abs(m.lat) < 90) continue;
      const y = H(x, z) - 2;
      const r = rng.range(14, 34), h = rng.range(26, 70);
      const layers = 4;
      for (let k = 0; k < layers; k++) {
        const col = [[0.82, 0.4, 0.22, 1], [0.94, 0.62, 0.38, 1], [0.72, 0.32, 0.18, 1], [0.96, 0.76, 0.52, 1]][k % 4];
        const r0 = r * (1 - k * 0.06), r1 = r * (1 - (k + 1) * 0.06);
        plain.cylinder(x, y + (k * h) / layers, z, r0, r1, h / layers, 7, col, { flat: true, capTop: k === layers - 1 });
      }
      made++;
      avoid.push([x, z, r + 4]);
    }
  }

  function aqueduct({ at: f }) {
    const p = frame(f * L);
    const yaw = Math.atan2(p.tz, p.tx);
    const topY = p.y + 13;
    const clear = mainLimit(p.w) + 3;
    for (let lat = -130; lat <= 130; lat += 13) {
      if (Math.abs(lat) < clear) continue;
      const [x, z] = at(p, lat);
      const g = H(x, z) - 1;
      if (nearTrack(x, z, 3)) continue;
      stone.transform(x, 0, z, yaw);
      stone.box(0, (g + topY - 1.5) / 2, 0, 3.2, topY - 1.5 - g, 3.2, [1, 0.94, 0.86, 1]);
      stone.identity();
    }
    for (const s of [-1, 1]) {
      const [x, z] = at(p, s * clear);
      stone.transform(x, 0, z, yaw);
      stone.box(0, (p.y - 1 + topY - 1.5) / 2, 0, 3.6, topY - 1.5 - p.y + 1, 3.6, [1, 0.94, 0.86, 1]);
      stone.identity();
    }
    stone.transform(p.x, topY, p.z, yaw);
    stone.box(0, 0, 0, 3.6, 3, 262, [1, 0.95, 0.88, 1]);
    stone.box(0, 1.8, 0, 3.8, 0.6, 262, [0.92, 0.86, 0.78, 1]);
    for (let lat = -130 + 6.5; lat < 130; lat += 13) {
      if (Math.abs(lat) < clear) continue;
      stone.box(0, -2.2, lat, 3, 1.4, 8, [0.95, 0.9, 0.82, 1], { topZ: 1.4 });
    }
    stone.identity();
    glow.transform(p.x, topY, p.z, yaw);
    glow.box(0, 1.55, 0, 2.6, 0.2, 262, [0.25, 0.75, 0.9, 1]);
    glow.identity();
  }

  function lanterns() {
    const sc = track.shortcut;
    if (!sc) return;
    for (let d = 14; d < sc.length - 14; d += 11) {
      const s = sc.pointAt(d);
      const m = track.locateMain(s.x, s.z);
      if (Math.abs(m.lat) < mainLimit(m.w) + 3) continue;
      for (const side of [-1, 1]) {
        const lat = side * (sc.width / 2 + 3.2);
        const x = s.x + s.nx * lat, z = s.z + s.nz * lat;
        plain.cylinder(x, s.y - 0.4, z, 0.09, 0.09, 3.2, 5, [0.15, 0.15, 0.18, 1]);
        glow.box(x, s.y + 3.1, z, 0.55, 0.7, 0.55, [1, 0.72, 0.3, 1]);
        plain.box(x, s.y + 3.55, z, 0.75, 0.15, 0.75, [0.15, 0.15, 0.18, 1]);
      }
    }
    // Trellis gate over the hedge-gap mouth.
    const s = sc.pointAt(sc.length * 0.18);
    const yaw = Math.atan2(s.tz, s.tx);
    plain.transform(s.x, s.y, s.z, yaw);
    for (const side of [-1, 1]) plain.box(0, 2.6, side * (sc.width / 2 + 1.6), 0.5, 5.4, 0.5, [0.95, 0.93, 0.88, 1]);
    plain.box(0, 5.5, 0, 0.7, 0.5, sc.width + 4.2, [0.95, 0.93, 0.88, 1]);
    for (let k = 0; k < 9; k++) plain.sphere(0, 5.9, -sc.width / 2 - 1.6 + (k * (sc.width + 3.2)) / 8, 0.45, 6, 4, rng.pick([[1, 0.4, 0.55, 1], [1, 0.85, 0.3, 1], [0.95, 0.95, 1, 1]]));
    plain.identity();
  }

  function rockArch() {
    const sc = track.shortcut;
    const s = sc.pointAt(sc.length * 0.42);
    const yaw = Math.atan2(s.tz, s.tx);
    const rock = [...def.palette.rock, 1];
    plain.transform(s.x, s.y, s.z, yaw);
    for (const side of [-1, 1]) {
      plain.box(0, 4, side * (sc.width / 2 + 2.6), 5, 10, 3.6, shade(rock, 0.95), { topX: 0.8, topZ: 0.8 });
    }
    plain.box(0, 9.6, 0, 5.4, 2.6, sc.width + 9.5, shade(rock, 1.05), { topX: 0.85, topZ: 0.9 });
    plain.box(0, 11.2, 0.6, 4, 1.4, sc.width + 4, shade(rock, 1.15), { topX: 0.7, topZ: 0.7 });
    plain.identity();
  }

  function parasols() {
    for (let i = 0; i < 70; i++) {
      const d = rng.range(0.38, 0.84) * L;
      const p = frame(d);
      if (p.seaL === 0 && track.samples[p.i].seaL < 0.8) continue;
      const lat = -(mainLimit(p.w) + rng.range(4, 12));
      const [x, z] = at(p, lat);
      const h = H(x, z);
      if (h < 0.3 || h > 2.4 || nearTrack(x, z, 2)) continue;
      const c = rng.pick(FLAG_COLORS);
      plain.cylinder(x, h - 0.2, z, 0.06, 0.06, 2.6, 4, [0.95, 0.95, 0.95, 1]);
      plain.cylinder(x, h + 2.0, z, 1.7, 0.05, 0.7, 8, c, { flat: true, colors: [c, [1, 0.98, 0.92, 1]] });
      plain.box(x + 1.1, h + 0.1, z, 1.8, 0.2, 0.8, [1, 0.98, 0.92, 1]);
    }
  }

  // --- Trees ------------------------------------------------------------------------------
  const kinds = def.trees?.kinds ?? ['olive'];
  const target = def.trees?.count ?? 150;
  let placed = 0;
  for (let attempt = 0; attempt < target * 8 && placed < target; attempt++) {
    const d = rng.next() * L;
    const p = frame(d);
    if (d < 140 || d > L - 120) { if (rng.chance(0.7)) continue; }
    const side = rng.chance(0.5) ? 1 : -1;
    const dist = mainLimit(p.w) + 4 + Math.pow(rng.next(), 1.6) * 110;
    const [x, z] = at(p, side * dist);
    const h = H(x, z);
    if (h < 0.9) continue;
    if (nearTrack(x, z, 3.5)) continue;
    if (avoid.some(([ax, az, r]) => (ax - x) ** 2 + (az - z) ** 2 < r * r)) continue;
    const near = Math.abs(h - p.y) < 6;
    let kind = rng.pick(kinds);
    if (kind === 'palm' && !near && rng.chance(0.6)) kind = rng.pick(kinds);
    tree(trees, kind, x, h - 0.3, z, rng);
    placed++;
  }

  return {
    items: [
      { name: 'scenery', builder: plain, texture: 'white' },
      { name: 'masonry', builder: stone, texture: 'stone' },
      { name: 'gantry-checker', builder: checker, texture: 'checker-tall' },
      { name: 'banner', builder: banner, texture: 'banner', emissive: 0.25 },
      { name: 'crowd', builder: crowd, texture: 'crowd', bob: true },
      { name: 'trees', builder: trees, texture: 'white' },
      { name: 'glow', builder: glow, texture: 'white', emissive: 0.9 },
    ],
    dynamic,
  };
}

function tree(mb, kind, x, y, z, rng) {
  const s = rng.range(0.8, 1.3);
  const trunk = [0.45, 0.32, 0.22, 1];
  switch (kind) {
    case 'palm': {
      let px = x, py = y, pz = z;
      const lean = rng.range(0, Math.PI * 2), tilt = rng.range(0.05, 0.25);
      const segs = 6, segH = 1.6 * s;
      for (let k = 0; k < segs; k++) {
        const nx = px + Math.cos(lean) * tilt * segH * (k / segs + 0.3);
        const nz = pz + Math.sin(lean) * tilt * segH * (k / segs + 0.3);
        mb.cylinder(px, py, pz, 0.32 * s - k * 0.02, 0.28 * s - k * 0.02, segH, 6, k % 2 ? trunk : shade(trunk, 1.15), { capTop: false });
        px = nx; py += segH; pz = nz;
      }
      const leaf = [0.25, 0.6, 0.22, 1], leaf2 = [0.35, 0.72, 0.28, 1];
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + rng.range(-0.2, 0.2);
        const len = 4.2 * s;
        const c = Math.cos(a), sn = Math.sin(a);
        const tip = [px + c * len, py - 1.6 * s, pz + sn * len];
        const mid = [px + c * len * 0.5, py + 0.5 * s, pz + sn * len * 0.5];
        const w = 0.8 * s;
        mb.face([px, py, pz], [mid[0] - sn * w, mid[1], mid[2] + c * w], tip, tip, k % 2 ? leaf : leaf2);
        mb.face([px, py, pz], tip, tip, [mid[0] + sn * w, mid[1], mid[2] - c * w], k % 2 ? leaf2 : leaf);
      }
      mb.sphere(px, py - 0.3, pz, 0.45 * s, 6, 4, [0.5, 0.36, 0.18, 1]);
      break;
    }
    case 'olive': {
      mb.cylinder(x, y, z, 0.35 * s, 0.25 * s, 2.2 * s, 6, trunk, { capTop: false });
      const c = [0.48, 0.58, 0.34, 1];
      for (let k = 0; k < 3; k++) {
        mb.sphere(x + rng.range(-1, 1) * s, y + (2.6 + rng.range(0, 1)) * s, z + rng.range(-1, 1) * s, rng.range(1.4, 2) * s, 7, 5, shade(c, rng.range(0.85, 1.1)), { sy: 0.75 });
      }
      break;
    }
    case 'pine': {
      mb.cylinder(x, y, z, 0.4 * s, 0.3 * s, 7 * s, 6, trunk, { capTop: false });
      const c = [0.22, 0.42, 0.22, 1];
      mb.sphere(x, y + 7.6 * s, z, 4 * s, 9, 5, c, { sy: 0.35, colorFn: (nx, ny) => (ny > 0.3 ? shade(c, 1.2) : c) });
      break;
    }
    case 'cypress': {
      mb.cylinder(x, y, z, 0.25 * s, 0.2 * s, 1 * s, 5, trunk, { capTop: false });
      mb.cylinder(x, y + 0.8 * s, z, 1.3 * s, 0.05, 9 * s, 7, [0.16, 0.36, 0.2, 1], { flat: true, colors: [[0.16, 0.36, 0.2, 1], [0.2, 0.42, 0.24, 1]] });
      break;
    }
    case 'orchard': {
      mb.cylinder(x, y, z, 0.25 * s, 0.2 * s, 1.6 * s, 5, trunk, { capTop: false });
      mb.sphere(x, y + 2.6 * s, z, 1.7 * s, 8, 5, [0.3, 0.6, 0.25, 1]);
      for (let k = 0; k < 6; k++) {
        const a = rng.range(0, Math.PI * 2), b = rng.range(-0.5, 0.9);
        mb.sphere(x + Math.cos(a) * Math.cos(b) * 1.65 * s, y + 2.6 * s + Math.sin(b) * 1.6 * s, z + Math.sin(a) * Math.cos(b) * 1.65 * s, 0.22 * s, 5, 3, [1, 0.6, 0.1, 1]);
      }
      break;
    }
    case 'cactus': {
      const c = [0.3, 0.55, 0.3, 1];
      mb.cylinder(x, y, z, 0.45 * s, 0.4 * s, 4.5 * s, 7, c);
      mb.cylinder(x + 0.8 * s, y + 1.8 * s, z, 0.28 * s, 0.25 * s, 1.8 * s, 6, c);
      mb.box(x + 0.5 * s, y + 1.9 * s, z, 0.8 * s, 0.35 * s, 0.35 * s, c);
      break;
    }
    default: break;
  }
}
