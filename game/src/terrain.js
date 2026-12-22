// Terrain heightfield shaped around the track: flattened shoulders, hills and cliffs inland, beaches
// sloping into the sea, canyon walls with rock strata, gorges under bridges, lakes and islands.

import { fbm2 } from './random.js';
import { mainLimit } from './track-geometry.js';
import { MeshBuilder } from './mesh-builder.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

function nearestSample(samples, x, z, stride = 4) {
  let best = Infinity, bi = 0;
  for (let i = 0; i < samples.length; i += stride) {
    const s = samples[i];
    const d = (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z);
    if (d < best) { best = d; bi = i; }
  }
  const n = samples.length;
  for (let k = -stride; k <= stride; k++) {
    const i = (bi + k + n) % n;
    const s = samples[i];
    const d = (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z);
    if (d < best) { best = d; bi = i; }
  }
  return { s: samples[bi], d2: best };
}

function nearestOpen(samples, x, z) {
  let best = Infinity, bi = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const d = (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z);
    if (d < best) { best = d; bi = i; }
  }
  return { s: samples[bi], d: Math.sqrt(best), i: bi };
}

export function createTerrain(track) {
  const def = track.def;
  const terr = def.terrain ?? {};
  const seed = terr.seed ?? 1;
  const theme = def.theme;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of track.samples) { minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); minZ = Math.min(minZ, s.z); maxZ = Math.max(maxZ, s.z); }
  const pad = 420;
  const cell = 6;
  const x0 = minX - pad, z0 = minZ - pad;
  const nx = Math.ceil((maxX - minX + pad * 2) / cell) + 1;
  const nz = Math.ceil((maxZ - minZ + pad * 2) / cell) + 1;
  const flattenShortcut = track.shortcut && track.shortcut.style !== 'pier';

  function rawHeight(x, z) {
    const { s, d2 } = nearestSample(track.samples, x, z);
    const r = Math.sqrt(d2);
    const lat = (x - s.x) * s.nx + (z - s.z) * s.nz;
    const side = lat >= 0 ? 1 : -1;
    const corr = mainLimit(s.w) + 1.6;
    const beyond = Math.max(0, r - corr);
    const roadY = s.y - 0.35;
    const n1 = fbm2(x * 0.011, z * 0.011, 4, seed);
    const n2 = fbm2(x * 0.045, z * 0.045, 3, seed + 5);
    let h;
    let kind = 'land';
    if (theme === 'harbor') {
      if (side > 0) h = roadY + smooth(0, 60, beyond) * (1.5 + n1 * 7) + n2 * 0.8 * smooth(0, 8, beyond);
      else h = roadY + (1 - Math.exp(-beyond / 50)) * (14 + n1 * 34) + n2 * 2.5 * smooth(0, 10, beyond);
      const sw = side < 0 ? s.seaL : s.seaR;
      if (sw > 0) {
        const seaH = roadY - smooth(0, 28, beyond) * (roadY + 5) - n2 * 0.6;
        h = mix(h, seaH, sw);
      }
    } else if (theme === 'canyon') {
      const wall = side > 0 ? 0.65 : 1;
      h = roadY + smooth(0, 18, beyond) * (16 + n1 * 18) * wall + beyond * 0.12 + n2 * 3 * smooth(0, 6, beyond);
      if (s.gorge > 0) {
        const g = roadY - (roadY + 5) * smooth(0, 10, r - s.w * 0.5 - 5);
        h = mix(h, g, s.gorge);
        if (s.gorge > 0.5) kind = 'gorge';
      }
    } else {
      h = roadY + (1 - Math.exp(-beyond / 70)) * (8 + n1 * 26) + Math.sin(x * 0.021) * Math.cos(z * 0.017) * 4 * smooth(0, 30, beyond) + n2 * 1.2 * smooth(0, 8, beyond);
    }
    for (const [lx, lz, lr] of terr.lakes ?? []) {
      const d = Math.hypot(x - lx, z - lz);
      if (d < lr + 30) h = mix(-3.2, h, smooth(lr * 0.6, lr + 30, d));
    }
    for (const [ix, iz, ir, ih] of terr.islands ?? []) {
      const d = Math.hypot(x - ix, z - iz);
      if (d < ir) h = Math.max(h, ih * (1 - (d / ir) ** 2) + n2 * 1.5 - 1);
    }
    if (flattenShortcut) {
      const sc = track.shortcut;
      const near = nearestOpen(sc.samples, x, z);
      const inner = sc.width * 0.5 + 2.2;
      if (near.d < inner + 16) h = mix(near.s.y - 0.35, h, smooth(inner, inner + 16, near.d));
    }
    // Island falloff at the far edges so the world never shows a cut-off rim.
    const edge = Math.min(x - x0, x0 + (nx - 1) * cell - x, z - z0, z0 + (nz - 1) * cell - z);
    h = mix(theme === 'harbor' ? -9 : -4, h, smooth(0, 200, edge));
    return { h, beyond, side, kind, s, n1, n2 };
  }

  const H = new Float32Array(nx * nz);
  const info = new Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const r = rawHeight(x0 + i * cell, z0 + j * cell);
    H[j * nx + i] = r.h;
    info[j * nx + i] = r;
  }

  function heightAt(x, z) {
    const fx = Math.max(0, Math.min(nx - 1.001, (x - x0) / cell));
    const fz = Math.max(0, Math.min(nz - 1.001, (z - z0) / cell));
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const a = H[j * nx + i], b = H[j * nx + i + 1], c = H[(j + 1) * nx + i], d = H[(j + 1) * nx + i + 1];
    return mix(mix(a, b, u), mix(c, d, u), v);
  }

  function buildMesh() {
    const pal = def.palette;
    const mb = new MeshBuilder();
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const h = H[k];
      const hl = H[j * nx + Math.max(0, i - 1)], hr = H[j * nx + Math.min(nx - 1, i + 1)];
      const hd = H[Math.max(0, j - 1) * nx + i], hu = H[Math.min(nz - 1, j + 1) * nx + i];
      let gx = (hr - hl) / (2 * cell), gz = (hu - hd) / (2 * cell);
      const l = Math.hypot(gx, 1, gz);
      const nrm = [-gx / l, 1 / l, -gz / l];
      const slope = 1 - nrm[1];
      const r = info[k];
      const col = terrainColor(theme, pal, h, slope, r);
      mb.vertex(x0 + i * cell, h, z0 + j * cell, nrm[0], nrm[1], nrm[2], (x0 + i * cell) / 9, (z0 + j * cell) / 9, col);
    }
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      mb.quad(a, a + 1, a + nx + 1, a + nx);
    }
    return mb;
  }

  return { heightAt, buildMesh, bounds: { x0, z0, x1: x0 + (nx - 1) * cell, z1: z0 + (nz - 1) * cell }, rawHeight };
}

function terrainColor(theme, pal, h, slope, r) {
  const sand = pal.sand, grass = pal.grass, rock = pal.rock;
  const n = r.n1, n2 = r.n2;
  if (h < -0.35) {
    const t = Math.min(1, -h / 5);
    return [mix(sand[0] * 0.9, 0.1, t), mix(sand[1] * 0.92, 0.45, t), mix(sand[2] * 0.85, 0.5, t), 1];
  }
  if (h < 0.5 && (theme !== 'canyon' || r.kind === 'gorge')) return [0.98, 0.94, 0.82, 1];
  let c;
  if (theme === 'canyon') {
    const bands = [[0.82, 0.4, 0.22], [0.92, 0.6, 0.36], [0.7, 0.3, 0.17], [0.96, 0.74, 0.5], [0.78, 0.44, 0.26]];
    const b = bands[Math.floor(Math.abs(h * 0.42 + n * 3)) % bands.length];
    const dust = [0.88, 0.66, 0.44];
    const t = smooth(0.02, 0.18, slope) * smooth(0, 4, r.beyond);
    c = [mix(dust[0], b[0], t), mix(dust[1], b[1], t), mix(dust[2], b[2], t)];
    if (slope < 0.05 && r.beyond > 25) c = [mix(c[0], grass[0], 0.35), mix(c[1], grass[1], 0.35), mix(c[2], grass[2], 0.35)];
  } else {
    const g = [grass[0] * (0.82 + n * 0.4), grass[1] * (0.86 + n * 0.3), grass[2] * (0.8 + n2 * 0.4)];
    if (theme === 'orchard') {
      const rows = Math.sin(h * 2.2 + n * 6) > 0.6 ? 1.12 : 1;
      g[0] *= rows; g[1] *= rows;
    }
    const t = smooth(0.12, 0.3, slope);
    c = [mix(g[0], rock[0], t), mix(g[1], rock[1], t), mix(g[2], rock[2], t)];
    if (theme === 'harbor' && h < 1.4 && r.side < 0) {
      const st = smooth(1.4, 0.6, h);
      c = [mix(c[0], sand[0], st), mix(c[1], sand[1], st), mix(c[2], sand[2], st)];
    }
  }
  return [Math.min(1, c[0]), Math.min(1, c[1]), Math.min(1, c[2]), 1];
}

/** Distant hazy peaks ringing the horizon. */
export function buildHorizon(theme, seed = 3) {
  const mb = new MeshBuilder();
  const R = 2300;
  const seg = 90;
  const col = theme === 'canyon' ? [0.78, 0.5, 0.42, 1] : theme === 'orchard' ? [0.5, 0.62, 0.66, 1] : [0.55, 0.62, 0.7, 1];
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const h0 = 70 + fbm2(i * 0.35, 0.5, 3, seed) * 300;
    const h1 = 70 + fbm2((i + 1) * 0.35, 0.5, 3, seed) * 300;
    if (theme === 'harbor' && Math.sin(a0) > 0.1) continue; // open sea to the south
    mb.face([Math.cos(a0) * R, -20, Math.sin(a0) * R], [Math.cos(a1) * R, -20, Math.sin(a1) * R], [Math.cos(a1) * R, h1, Math.sin(a1) * R], [Math.cos(a0) * R, h0, Math.sin(a0) * R], col);
  }
  return mb;
}
