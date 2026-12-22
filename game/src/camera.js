// Cameras: lagging chase cam with boost FOV punch and shake, the countdown intro swoop,
// the title-screen orbit and the finish-line orbit. Produces view/projection matrices.

import { mat4, perspective, lookAt, multiply, invert } from './math3d.js';

const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class RaceCamera {
  constructor() {
    this.eye = [0, 10, 0];
    this.target = [0, 0, 0];
    this.fov = 64;
    this.yaw = 0;
    this.shake = 0;
    this.boostPunch = 0;
    this.view = mat4();
    this.proj = mat4();
    this.viewProj = mat4();
    this.invViewProj = mat4();
    this.right = [1, 0, 0];
    this.up = [0, 1, 0];
    this.forward = [0, 0, 1];
    this.orbitAngle = 0;
    this.seed = 1;
  }

  chaseGoal(kart, dist = 7.2, height = 3.05, ahead = 5.5) {
    const fx = Math.cos(this.yaw), fz = Math.sin(this.yaw);
    return {
      eye: [kart.x - fx * dist, kart.y - kart.hopY * 0.5 + height, kart.z - fz * dist],
      target: [kart.x + fx * ahead, kart.y - kart.hopY * 0.5 + 1.25, kart.z + fz * ahead],
    };
  }

  snapChase(kart, opts = {}) {
    this.yaw = kart.heading;
    const g = this.chaseGoal(kart, opts.dist, opts.height, opts.ahead);
    this.eye = g.eye; this.target = g.target;
  }

  updateChase(kart, dt, opts = {}) {
    // Only the heading is smoothed: position is rebuilt from the kart each frame so framing never
    // drifts at high speed, while the lagging yaw lets drifts and slides read on screen.
    const drifting = kart.drift.active;
    const rate = drifting ? 3.0 : 5.5;
    this.yaw += wrap(kart.heading - this.yaw) * Math.min(1, dt * rate);
    const boosting = kart.boostTimer > 0;
    this.boostPunch = lerp(this.boostPunch, boosting ? 1 : 0, Math.min(1, dt * (boosting ? 6 : 2.5)));
    const speedK = Math.min(1, Math.max(0, kart.speed) / 32);
    const dist = (opts.dist ?? 6.6) + this.boostPunch * 1.3 + speedK * 0.5;
    const height = (opts.height ?? 2.75) + speedK * 0.15;
    const g = this.chaseGoal(kart, dist, height, opts.ahead ?? 6);
    this.eye[0] = g.eye[0];
    this.eye[2] = g.eye[2];
    this.eye[1] = lerp(this.eye[1], g.eye[1], Math.min(1, dt * 6));
    this.eye[1] = Math.max(this.eye[1], kart.y + 1.4);
    for (let i = 0; i < 3; i++) this.target[i] = lerp(this.target[i], g.target[i], Math.min(1, dt * 16));
    this.fov = 64 + this.boostPunch * 12 + speedK * 3;
  }

  /** Countdown swoop: from a high front view of the grid down to the chase position. */
  updateIntro(kart, t) {
    this.yaw = kart.heading;
    const fx = Math.cos(kart.heading), fz = Math.sin(kart.heading);
    const rx = -fz, rz = fx;
    const chase = this.chaseGoal(kart, 9.5, 4.6, 7);
    const e = t * t * (3 - 2 * t);
    const start = [kart.x + fx * 34 + rx * 14, kart.y + 13, kart.z + fz * 34 + rz * 14];
    const startT = [kart.x + fx * 6, kart.y + 1, kart.z + fz * 6];
    for (let i = 0; i < 3; i++) {
      this.eye[i] = lerp(start[i], chase.eye[i], e);
      this.target[i] = lerp(startT[i], chase.target[i], e);
    }
    this.fov = 62;
  }

  orbit(center, radius, height, angle, lookY = 0) {
    this.eye = [center[0] + Math.cos(angle) * radius, center[1] + height, center[2] + Math.sin(angle) * radius];
    this.target = [center[0], center[1] + lookY, center[2]];
  }

  set(eye, target, fov) {
    this.eye = [...eye];
    this.target = [...target];
    if (fov) this.fov = fov;
  }

  addShake(amount) { this.shake = Math.min(1.2, this.shake + amount); }

  compute(aspect, dt = 0) {
    const eye = [...this.eye];
    if (this.shake > 0.001) {
      this.seed = (this.seed * 16807) % 2147483647;
      const r1 = (this.seed % 1000) / 1000 - 0.5;
      this.seed = (this.seed * 16807) % 2147483647;
      const r2 = (this.seed % 1000) / 1000 - 0.5;
      eye[0] += r1 * this.shake * 0.6;
      eye[1] += r2 * this.shake * 0.4;
      this.shake *= Math.exp(-dt * 7);
    }
    perspective(this.proj, (this.fov * Math.PI) / 180, aspect, 0.3, 4200);
    lookAt(this.view, eye, this.target);
    multiply(this.viewProj, this.proj, this.view);
    invert(this.invViewProj, this.viewProj);
    const v = this.view;
    this.right = [v[0], v[4], v[8]];
    this.up = [v[1], v[5], v[9]];
    this.forward = [-v[2], -v[6], -v[10]];
    return { viewProj: this.viewProj, invViewProj: this.invViewProj, pos: eye, right: this.right, up: this.up, forward: this.forward };
  }
}

/** Celebration camera: in front of the winner looking back toward the finish gantry, slowly arcing. */
export function finishCamera(camera, k, t) {
  const a = k.heading + Math.PI * 0.86 - Math.min(t, 20) * 0.05;
  const fx = Math.cos(k.heading), fz = Math.sin(k.heading);
  camera.eye = [k.x + Math.cos(a) * -8.5 + fx * 1.5, k.y + 2.3, k.z + Math.sin(a) * -8.5 + fz * 1.5];
  camera.target = [k.x - fx * 3.5, k.y + 1.6, k.z - fz * 3.5];
  camera.fov = 62;
}
