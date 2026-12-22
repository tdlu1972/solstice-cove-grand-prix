// Visual effects director: turns race events and kart state into particles, skid marks and camera
// shake — tiered drift sparks, exhaust flames, crate shatters, hit stars, splats and confetti.

import { createRng } from './random.js';

const SPARK = [
  [[1, 1, 1, 0.5], [0.85, 0.85, 0.85, 0]],
  [[0.45, 0.95, 1, 1], [0.1, 0.55, 1, 0]],
  [[1, 0.78, 0.2, 1], [1, 0.4, 0.05, 0]],
  [[1, 0.3, 0.78, 1], [1, 0.85, 0.2, 0]],
];
export const TIER_COLORS = ['#e8e8e8', '#46e6ff', '#ffb020', '#ff3fb4'];
const CONFETTI = [[1, 0.3, 0.3, 1], [1, 0.82, 0.2, 1], [0.2, 0.8, 0.9, 1], [0.3, 0.5, 1, 1], [0.6, 0.9, 0.3, 1], [1, 0.5, 0.9, 1], [1, 1, 1, 1]];

export function kartPoint(k, lx, ly, lz) {
  const yaw = k.visualYaw + k.spinAngle;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [k.x + c * lx - s * lz, k.y + ly, k.z + s * lx + c * lz];
}

export class Effects {
  constructor(particles, camera) {
    this.ps = particles;
    this.cam = camera;
    this.rng = createRng(77);
    this.trails = new Map();
    this.confettiTimer = 0;
  }

  reset() {
    this.ps.clear();
    this.trails.clear();
  }

  trail(k, w) {
    const key = k.index * 4 + w;
    if (!this.trails.has(key)) this.trails.set(key, {});
    return this.trails.get(key);
  }

  burst(x, y, z, n, opt) {
    const r = this.rng;
    for (let i = 0; i < n; i++) {
      const a = r.range(0, Math.PI * 2), up = r.range(opt.upMin ?? 2, opt.upMax ?? 8), sp = r.range(opt.spMin ?? 2, opt.spMax ?? 8);
      this.ps.emit({
        x, y, z, vx: Math.cos(a) * sp, vy: up, vz: Math.sin(a) * sp,
        life: r.range(opt.lifeMin ?? 0.4, opt.lifeMax ?? 0.9), size: r.range(opt.sizeMin ?? 0.15, opt.sizeMax ?? 0.35), size1: opt.size1 ?? 0.02,
        color: typeof opt.color === 'function' ? opt.color(i) : opt.color, color1: opt.color1, shape: opt.shape ?? 0, add: opt.add ?? false,
        grav: opt.grav ?? 14, drag: opt.drag ?? 1, vrot: r.range(-8, 8), ground: opt.ground ?? null,
      });
    }
  }

  onEvent(e, world, viewer) {
    const r = this.rng;
    switch (e.type) {
      case 'box-break': {
        const facets = [[1, 0.42, 0.62, 0.9], [1, 0.78, 0.3, 0.9], [0.4, 0.92, 0.84, 0.9], [0.48, 0.66, 1, 0.9], [0.86, 0.5, 1, 0.9]];
        this.burst(e.x, e.y, e.z, 18, { color: (i) => facets[i % facets.length], shape: 1, sizeMin: 0.18, sizeMax: 0.34, size1: 0.1, grav: 16, upMin: 3, upMax: 9, spMin: 3, spMax: 9, ground: e.y - 1.2 });
        this.ps.emit({ x: e.x, y: e.y, z: e.z, life: 0.3, size: 1.2, size1: 4, color: [1, 1, 0.85, 0.9], color1: [1, 0.8, 0.5, 0], add: true });
        break;
      }
      case 'mini-turbo': {
        const k = e.kart;
        const c = SPARK[Math.min(3, e.tier)];
        for (const s of [-1, 1]) {
          const p = kartPoint(k, -1.0, 0.3, s * 0.75);
          this.burst(p[0], p[1], p[2], 10 + e.tier * 4, { color: c[0], color1: c[1], add: true, sizeMin: 0.12, sizeMax: 0.26, grav: 10, spMin: 3, spMax: 9, lifeMin: 0.25, lifeMax: 0.5 });
        }
        if (k.index === viewer) this.cam.boostPunch = Math.min(1.4, this.cam.boostPunch + 0.25 * e.tier);
        break;
      }
      case 'hit': {
        const k = e.kart;
        this.burst(k.x, k.y + 1.2, k.z, 12, { color: [1, 0.86, 0.25, 1], color1: [1, 0.5, 0.1, 0], shape: 2, add: true, sizeMin: 0.3, sizeMax: 0.5, grav: 6, upMin: 3, upMax: 7 });
        this.burst(k.x, k.y + 0.6, k.z, 10, { color: [0.95, 0.95, 0.95, 0.7], color1: [0.8, 0.8, 0.8, 0], sizeMin: 0.5, sizeMax: 0.9, size1: 1.6, grav: -1, spMin: 1, spMax: 3, upMin: 0.5, upMax: 2, lifeMin: 0.6, lifeMax: 1 });
        if (k.index === viewer) this.cam.addShake(0.9);
        break;
      }
      case 'tar-splat':
        this.burst(e.x, e.y + 0.4, e.z, 16, { color: [0.22, 0.12, 0.28, 1], shape: 0, sizeMin: 0.2, sizeMax: 0.4, size1: 0.15, grav: 18, upMin: 3, upMax: 7, ground: e.y + 0.05 });
        break;
      case 'bonk':
      case 'bell-strike':
        this.burst(e.x, e.y, e.z, 20, { color: [1, 0.85, 0.35, 1], color1: [1, 0.5, 0.1, 0], add: true, sizeMin: 0.15, sizeMax: 0.3, grav: 12, spMin: 4, spMax: 11 });
        this.ps.emit({ x: e.x, y: e.y, z: e.z, life: 0.35, size: 1, size1: 5, color: [1, 0.9, 0.5, 0.9], color1: [1, 0.7, 0.3, 0], add: true, shape: 3 });
        break;
      case 'fizzle':
        this.burst(e.x, e.y + 0.6, e.z, 8, { color: [1, 0.85, 0.4, 1], color1: [1, 0.5, 0.1, 0], add: true, grav: 8 });
        break;
      case 'wall': {
        const k = e.kart;
        const p = kartPoint(k, 0.8, 0.4, 0);
        this.burst(p[0], p[1], p[2], Math.min(14, 4 + e.impact), { color: [1, 0.9, 0.6, 1], color1: [1, 0.5, 0.1, 0], add: true, sizeMin: 0.08, sizeMax: 0.16, grav: 12, lifeMin: 0.2, lifeMax: 0.45 });
        if (k.index === viewer) this.cam.addShake(Math.min(0.6, e.impact * 0.04));
        break;
      }
      case 'boost-pad':
      case 'item-use':
        if (e.type === 'item-use' && !['turbo', 'triple', 'bell'].includes(e.item)) break;
        for (const s of [-1, 1]) {
          const p = kartPoint(e.kart, -1.4, 0.6, s * 0.17);
          this.burst(p[0], p[1], p[2], 8, { color: [1, 0.9, 0.4, 1], color1: [1, 0.25, 0.05, 0], add: true, sizeMin: 0.3, sizeMax: 0.5, grav: -2, spMin: 1, spMax: 4, lifeMin: 0.2, lifeMax: 0.4 });
        }
        break;
      case 'land': {
        const k = e.kart;
        this.burst(k.x, k.y + 0.2, k.z, 8, { color: [0.9, 0.85, 0.75, 0.6], color1: [0.9, 0.85, 0.75, 0], sizeMin: 0.5, sizeMax: 0.9, size1: 1.4, grav: 0, upMin: 0.3, upMax: 1.2, spMin: 2, spMax: 4 });
        break;
      }
      case 'finish':
        if (e.kart.index === viewer) this.confettiTimer = 9;
        break;
      default: break;
    }
  }

  /** Continuous emitters for every kart each frame. */
  update(world, dt, viewer) {
    const r = this.rng;
    for (const k of world.karts) {
      const drift = k.drift;
      const grounded = k.hopY < 0.25;
      // Skid marks + sparks while drifting.
      for (let w = 0; w < 2; w++) {
        const s = w ? 1 : -1;
        const p = kartPoint(k, -0.78, 0, s * 0.76);
        const tr = this.trail(k, w);
        if (drift.active && grounded && k.speed > 6) {
          this.ps.skid(tr, p[0], k.y - k.hopY + 0.04, p[2], 0.17, 0.6);
          const tier = drift.tier;
          const rate = tier === 0 ? 10 : 60 + tier * 22;
          const n = Math.floor(rate * dt + r.next());
          const pal = SPARK[tier];
          for (let i = 0; i < n; i++) {
            const out = -drift.dir;
            const sp = kartPoint(k, -1.0, 0.12, s * 0.78);
            const yaw = k.visualYaw;
            const bx = -Math.cos(yaw) * r.range(2, 6) + -Math.sin(yaw) * out * r.range(1, 4);
            const bz = -Math.sin(yaw) * r.range(2, 6) + Math.cos(yaw) * out * r.range(1, 4);
            const color = tier === 3 && r.chance(0.5) ? [1, 0.88, 0.25, 1] : pal[0];
            this.ps.emit({
              x: sp[0], y: sp[1], z: sp[2], vx: bx + k.speed * Math.cos(k.heading) * 0.5, vy: r.range(2, 6), vz: bz + k.speed * Math.sin(k.heading) * 0.5,
              life: r.range(0.2, 0.42), size: tier === 0 ? 0.35 : r.range(0.14, 0.26) + tier * 0.035, size1: tier === 0 ? 0.8 : 0.04,
              color, color1: pal[1], add: tier > 0, grav: 16, drag: 2,
            });
          }
        } else if (grounded && k.surface === 'offroad' && Math.abs(k.speed) > 6 && r.chance(dt * 18)) {
          const col = world.track.def.theme === 'canyon' ? [0.86, 0.6, 0.4, 0.55] : [0.7, 0.75, 0.5, 0.5];
          this.ps.emit({ x: p[0], y: p[1] + 0.2, z: p[2], vx: r.range(-1, 1), vy: r.range(0.5, 2), vz: r.range(-1, 1), life: 0.8, size: 0.4, size1: 1.4, color: col, color1: [col[0], col[1], col[2], 0], grav: -0.5, drag: 1.5 });
          tr.last = null;
        } else {
          tr.last = null;
        }
      }
      // Exhaust flames while boosting.
      if (k.boostTimer > 0) {
        const n = Math.floor(70 * dt + r.next());
        for (let i = 0; i < n; i++) {
          for (const s of [-1, 1]) {
            const p = kartPoint(k, -1.5, 0.6, s * 0.17);
            const yaw = k.visualYaw + k.spinAngle;
            const back = r.range(4, 9);
            const hot = k.boostKind === 'item' || k.boostKind === 'pad';
            this.ps.emit({
              x: p[0], y: p[1], z: p[2], vx: -Math.cos(yaw) * back + Math.cos(k.heading) * k.speed * 0.85, vy: r.range(0, 1.5), vz: -Math.sin(yaw) * back + Math.sin(k.heading) * k.speed * 0.85,
              life: r.range(0.12, 0.22), size: hot ? 0.5 : 0.38, size1: 0.08, color: [1, 0.95, 0.6, 1], color1: hot ? [1, 0.2, 0.05, 0] : [0.3, 0.6, 1, 0], add: true, drag: 3,
            });
          }
        }
      }
      // Shield sparkle.
      if (k.shieldTimer > 0 && r.chance(dt * 20)) {
        const a = r.range(0, Math.PI * 2);
        this.ps.emit({ x: k.x + Math.cos(a) * 1.8, y: k.y + r.range(0.3, 2), z: k.z + Math.sin(a) * 1.8, vy: 1.5, life: 0.6, size: 0.2, size1: 0.02, color: [1, 0.9, 0.4, 1], color1: [1, 0.7, 0.2, 0], shape: 2, add: true });
      }
    }
    // Finish confetti over the gantry and the winner.
    if (this.confettiTimer > 0) {
      this.confettiTimer -= dt;
      const k = world.karts[viewer];
      const n = Math.floor(90 * dt + r.next());
      for (let i = 0; i < n; i++) this.confetti(k.x + r.range(-16, 16), k.y + r.range(4, 13), k.z + r.range(-16, 16));
    }
  }

  confetti(x, y, z) {
    const r = this.rng;
    this.ps.emit({
      x, y, z, vx: r.range(-2, 2), vy: r.range(-1, 3), vz: r.range(-2, 2), life: r.range(3, 5), size: r.range(0.22, 0.36), size1: 0.2,
      color: r.pick(CONFETTI), shape: 1, grav: 2.2, drag: 1.2, rot: r.range(0, 6), vrot: r.range(-9, 9),
    });
  }

  confettiBurst(x, y, z, n) {
    const r = this.rng;
    for (let i = 0; i < n; i++) {
      const a = r.range(0, Math.PI * 2), sp = r.range(3, 12);
      this.ps.emit({ x, y, z, vx: Math.cos(a) * sp, vy: r.range(6, 16), vz: Math.sin(a) * sp, life: r.range(3, 5), size: r.range(0.24, 0.38), size1: 0.22, color: r.pick(CONFETTI), shape: 1, grav: 5, drag: 1.3, rot: r.range(0, 6), vrot: r.range(-10, 10) });
    }
  }
}
