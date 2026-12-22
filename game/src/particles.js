// Particle pool and persistent skid marks: sparks, flames, smoke, shards, confetti and splats
// integrate here; the scene draws them as billboards and ground decals.

export class Particles {
  constructor(max = 2600) {
    this.list = [];
    this.max = max;
    this.skids = [];
    this.maxSkids = 1400;
  }

  emit(p) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({
      x: p.x, y: p.y, z: p.z, vx: p.vx ?? 0, vy: p.vy ?? 0, vz: p.vz ?? 0,
      life: p.life ?? 1, age: 0, size: p.size ?? 0.3, size1: p.size1 ?? p.size ?? 0.3,
      c0: p.color, c1: p.color1 ?? p.color, shape: p.shape ?? 0, add: p.add ?? false,
      grav: p.grav ?? 0, drag: p.drag ?? 0, rot: p.rot ?? 0, vrot: p.vrot ?? 0, stretch: p.stretch ?? 1,
      ground: p.ground ?? null,
    });
  }

  update(dt) {
    const L = this.list;
    let w = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      const dr = Math.exp(-p.drag * dt);
      p.vx *= dr; p.vy = p.vy * dr - p.grav * dt; p.vz *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.ground !== null && p.y < p.ground) { p.y = p.ground; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
      p.rot += p.vrot * dt;
      L[w++] = p;
    }
    L.length = w;
    for (const s of this.skids) s.age += dt;
    while (this.skids.length && this.skids[0].age > 14) this.skids.shift();
  }

  /** Extend a skid trail for one wheel. `trail` keeps the previous point per wheel. */
  skid(trail, x, y, z, width = 0.26, alpha = 0.55) {
    if (trail.last) {
      const dx = x - trail.last[0], dz = z - trail.last[2];
      const d = Math.hypot(dx, dz);
      if (d < 0.35) return;
      if (d < 4) {
        const nx = (-dz / d) * width, nz = (dx / d) * width;
        this.skids.push({ a: trail.last, b: [x, y, z], nx, nz, nxa: trail.nx ?? nx, nza: trail.nz ?? nz, age: 0, alpha });
        if (this.skids.length > this.maxSkids) this.skids.shift();
        trail.nx = nx; trail.nz = nz;
      }
    }
    trail.last = [x, y, z];
  }

  clear() { this.list.length = 0; this.skids.length = 0; }
}

export function lerpColor(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
}
