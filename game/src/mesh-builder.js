// Geometry builder: accumulates interleaved vertices (position, normal, uv, colour) and indices,
// with primitive helpers (boxes, tapered boxes, cylinders, cones, spheres, ribbons) and a transform stack.

import { compose } from './math3d.js';

export const FLOATS_PER_VERTEX = 12; // pos3 normal3 uv2 color4

export class MeshBuilder {
  constructor() {
    this.data = [];
    this.indices = [];
    this.count = 0;
    this.m = null;
  }

  /** Set a transform applied to every following vertex (null to clear). */
  transform(x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0, sx = 1, sy = sx, sz = sx) {
    this.m = compose(new Float32Array(16), x, y, z, yaw, pitch, roll, sx, sy, sz);
    this.ns = [sx, sy, sz];
    return this;
  }
  identity() { this.m = null; return this; }

  vertex(x, y, z, nx, ny, nz, u, v, c) {
    const m = this.m;
    if (m) {
      const px = m[0] * x + m[4] * y + m[8] * z + m[12];
      const py = m[1] * x + m[5] * y + m[9] * z + m[13];
      const pz = m[2] * x + m[6] * y + m[10] * z + m[14];
      const s = this.ns;
      const ax = nx / s[0], ay = ny / s[1], az = nz / s[2];
      let qx = m[0] * ax + m[4] * ay + m[8] * az;
      let qy = m[1] * ax + m[5] * ay + m[9] * az;
      let qz = m[2] * ax + m[6] * ay + m[10] * az;
      const l = Math.hypot(qx, qy, qz) || 1;
      x = px; y = py; z = pz; nx = qx / l; ny = qy / l; nz = qz / l;
    }
    this.data.push(x, y, z, nx, ny, nz, u, v, c[0], c[1], c[2], c[3] ?? 1);
    return this.count++;
  }

  tri(a, b, c) { this.indices.push(a, b, c); }
  quad(a, b, c, d) { this.indices.push(a, b, c, a, c, d); }

  /** Flat quad from 4 corner positions (counter-clockwise seen from the front). */
  face(p0, p1, p2, p3, c, uv = [0, 0, 1, 1]) {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const a = this.vertex(...p0, nx, ny, nz, uv[0], uv[1], c);
    const b = this.vertex(...p1, nx, ny, nz, uv[2], uv[1], c);
    const d = this.vertex(...p2, nx, ny, nz, uv[2], uv[3], c);
    const e = this.vertex(...p3, nx, ny, nz, uv[0], uv[3], c);
    this.quad(a, b, d, e);
  }

  /** Axis-aligned box centred at (cx,cy,cz) with full sizes. `top` scales the top face (taper). */
  box(cx, cy, cz, sx, sy, sz, c, opt = {}) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const tx = hx * (opt.topX ?? 1), tz = hz * (opt.topZ ?? 1);
    const ox = opt.topShiftX ?? 0;
    const B = [[cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz + hz], [cx - hx, cy - hy, cz + hz]];
    const T = [[cx - tx + ox, cy + hy, cz - tz], [cx + tx + ox, cy + hy, cz - tz], [cx + tx + ox, cy + hy, cz + tz], [cx - tx + ox, cy + hy, cz + tz]];
    const top = opt.topColor ?? c, side = opt.sideColor ?? c, bottom = opt.bottomColor ?? c;
    this.face(T[0], T[3], T[2], T[1], top);
    this.face(B[0], B[1], B[2], B[3], bottom);
    this.face(B[3], B[2], T[2], T[3], side); // +z
    this.face(B[1], B[0], T[0], T[1], side); // -z
    this.face(B[2], B[1], T[1], T[2], opt.frontColor ?? side); // +x
    this.face(B[0], B[3], T[3], T[0], opt.backColor ?? side); // -x
  }

  /** Cylinder/cone frustum along +Y from y0 with radii r0 (bottom) and r1 (top). */
  cylinder(cx, y0, cz, r0, r1, h, seg, c, opt = {}) {
    const flat = opt.flat ?? false;
    const cTop = opt.topColor ?? c;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p = (a, r, y) => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
      const slope = (r0 - r1) / h;
      if (flat) {
        this.face(p(a0, r0, y0), p(a0, r1, y0 + h), p(a1, r1, y0 + h), p(a1, r0, y0), opt.colors ? opt.colors[i % opt.colors.length] : c);
      } else {
        const n = (a) => { const l = Math.hypot(1, slope); return [Math.cos(a) / l, slope / l, Math.sin(a) / l]; };
        const col = opt.colors ? opt.colors[i % opt.colors.length] : c;
        const v0 = this.vertex(...p(a0, r0, y0), ...n(a0), i / seg, 0, col);
        const v1 = this.vertex(...p(a1, r0, y0), ...n(a1), (i + 1) / seg, 0, col);
        const v2 = this.vertex(...p(a1, r1, y0 + h), ...n(a1), (i + 1) / seg, 1, col);
        const v3 = this.vertex(...p(a0, r1, y0 + h), ...n(a0), i / seg, 1, col);
        this.quad(v0, v3, v2, v1);
      }
      if (opt.capTop !== false && r1 > 0) {
        const ct = this.vertex(cx, y0 + h, cz, 0, 1, 0, 0.5, 0.5, cTop);
        const t0 = this.vertex(...p(a0, r1, y0 + h), 0, 1, 0, 0, 0, cTop);
        const t1 = this.vertex(...p(a1, r1, y0 + h), 0, 1, 0, 1, 0, cTop);
        this.tri(ct, t1, t0);
      }
      if (opt.capBottom) {
        const cb = this.vertex(cx, y0, cz, 0, -1, 0, 0.5, 0.5, c);
        const b0 = this.vertex(...p(a0, r0, y0), 0, -1, 0, 0, 0, c);
        const b1 = this.vertex(...p(a1, r0, y0), 0, -1, 0, 1, 0, c);
        this.tri(cb, b0, b1);
      }
    }
  }

  /** Cylinder lying along local X (wheels, exhausts): centre, radius, length. */
  cylinderX(cx, cy, cz, r, len, seg, c, capColor) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const y0 = Math.cos(a0) * r, z0 = Math.sin(a0) * r, y1 = Math.cos(a1) * r, z1 = Math.sin(a1) * r;
      const v0 = this.vertex(cx - len / 2, cy + y0, cz + z0, 0, Math.cos(a0), Math.sin(a0), 0, 0, c);
      const v1 = this.vertex(cx + len / 2, cy + y0, cz + z0, 0, Math.cos(a0), Math.sin(a0), 1, 0, c);
      const v2 = this.vertex(cx + len / 2, cy + y1, cz + z1, 0, Math.cos(a1), Math.sin(a1), 1, 1, c);
      const v3 = this.vertex(cx - len / 2, cy + y1, cz + z1, 0, Math.cos(a1), Math.sin(a1), 0, 1, c);
      this.quad(v0, v3, v2, v1);
      const cc = capColor ?? c;
      for (const s of [-1, 1]) {
        const ce = this.vertex(cx + (s * len) / 2, cy, cz, s, 0, 0, 0.5, 0.5, cc);
        const e0 = this.vertex(cx + (s * len) / 2, cy + y0, cz + z0, s, 0, 0, 0, 0, cc);
        const e1 = this.vertex(cx + (s * len) / 2, cy + y1, cz + z1, s, 0, 0, 1, 0, cc);
        if (s > 0) this.tri(ce, e0, e1); else this.tri(ce, e1, e0);
      }
    }
  }

  /** Cylinder along local Z (axles / wheels facing sideways). */
  cylinderZ(cx, cy, cz, r, len, seg, c, capColor, hubColor) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const x0 = Math.cos(a0) * r, y0 = Math.sin(a0) * r, x1 = Math.cos(a1) * r, y1 = Math.sin(a1) * r;
      const v0 = this.vertex(cx + x0, cy + y0, cz - len / 2, Math.cos(a0), Math.sin(a0), 0, 0, 0, c);
      const v1 = this.vertex(cx + x0, cy + y0, cz + len / 2, Math.cos(a0), Math.sin(a0), 0, 1, 0, c);
      const v2 = this.vertex(cx + x1, cy + y1, cz + len / 2, Math.cos(a1), Math.sin(a1), 0, 1, 1, c);
      const v3 = this.vertex(cx + x1, cy + y1, cz - len / 2, Math.cos(a1), Math.sin(a1), 0, 0, 1, c);
      this.quad(v0, v1, v2, v3);
      for (const s of [-1, 1]) {
        const cc = capColor ?? c;
        const ce = this.vertex(cx, cy, cz + (s * len) / 2, 0, 0, s, 0.5, 0.5, hubColor ?? cc);
        const e0 = this.vertex(cx + x0, cy + y0, cz + (s * len) / 2, 0, 0, s, 0, 0, cc);
        const e1 = this.vertex(cx + x1, cy + y1, cz + (s * len) / 2, 0, 0, s, 1, 0, cc);
        if (s > 0) this.tri(ce, e0, e1); else this.tri(ce, e1, e0);
      }
    }
  }

  /** Low-poly UV sphere (optionally squashed). */
  sphere(cx, cy, cz, r, seg, rings, c, opt = {}) {
    const sy = opt.sy ?? 1;
    const base = this.count;
    for (let j = 0; j <= rings; j++) {
      const v = j / rings;
      const phi = v * Math.PI;
      for (let i = 0; i <= seg; i++) {
        const u = i / seg;
        const th = u * Math.PI * 2;
        const nx = Math.sin(phi) * Math.cos(th), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(th);
        const col = opt.colorFn ? opt.colorFn(nx, ny, nz) : c;
        this.vertex(cx + nx * r, cy + ny * r * sy, cz + nz * r, nx, ny / sy, nz, u, v, col);
      }
    }
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < seg; i++) {
        const a = base + j * (seg + 1) + i, b = a + seg + 1;
        this.quad(a, a + 1, b + 1, b);
      }
    }
  }

  /** Octahedral gem (item crates). */
  gem(cx, cy, cz, r, h, seg, colors) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * r, cy, cz + Math.sin(a0) * r];
      const p1 = [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r];
      const top = [cx, cy + h, cz], bot = [cx, cy - h, cz];
      const c = colors[i % colors.length];
      this.face(p0, top, top, p1, c);
      this.face(p1, bot, bot, p0, c);
    }
  }

  /** A ribbon between two polylines of equal length (left/right edges), v along length. */
  ribbon(left, right, c, vScale = 1, uRange = [0, 1], colorFn = null) {
    const base = this.count;
    let dist = 0;
    for (let i = 0; i < left.length; i++) {
      if (i > 0) dist += Math.hypot(left[i][0] - left[i - 1][0], left[i][2] - left[i - 1][2]) * 0.5 + Math.hypot(right[i][0] - right[i - 1][0], right[i][2] - right[i - 1][2]) * 0.5;
      const ex = right[i][0] - left[i][0], ey = right[i][1] - left[i][1], ez = right[i][2] - left[i][2];
      const j = Math.min(left.length - 1, i + 1), k = Math.max(0, i - 1);
      const fx = left[j][0] - left[k][0], fy = left[j][1] - left[k][1], fz = left[j][2] - left[k][2];
      let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1;
      const cl = colorFn ? colorFn(i, 0) : c, cr = colorFn ? colorFn(i, 1) : c;
      this.vertex(...left[i], nx / l, ny / l, nz / l, uRange[0], dist * vScale, cl);
      this.vertex(...right[i], nx / l, ny / l, nz / l, uRange[1], dist * vScale, cr);
    }
    for (let i = 0; i < left.length - 1; i++) {
      const a = base + i * 2;
      this.quad(a, a + 2, a + 3, a + 1);
    }
  }

  build() {
    return { vertices: new Float32Array(this.data), indices: new Uint32Array(this.indices), vertexCount: this.count };
  }
}
