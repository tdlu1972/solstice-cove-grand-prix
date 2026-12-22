// Rival drivers: follow the racing line with personal lane offsets, brake for corners, drift long
// arcs for mini-turbos, take the shortcut on later laps, pick up crates and fire items tactically.

import { PHYSICS, DRIFT } from './config.js';
import { useItem } from './items.js';

export function createDriver(kart, rng) {
  return {
    lane: rng.range(-2.2, 2.2),
    laneTarget: 0,
    laneTimer: rng.range(1, 4),
    lineWeight: rng.range(0.7, 1.05),
    skill: kart.skill ?? 0.97,
    shortcutLap: -1,
    takeShortcut: false,
    onShortcut: false,
    driftHold: 0,
    driftCooldown: 0,
    itemDelay: rng.range(0.6, 2.2),
    holdTime: 0,
    stuck: 0,
    reverse: 0,
    shortcutBias: rng.range(0.35, 0.85),
    rng,
  };
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapAngle = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

/** Produce an input for this kart this step (and fire items directly). */
export function driveAI(kart, ai, world, dt) {
  const { track } = world;
  const sc = track.shortcut;
  const input = { throttle: 1, brake: 0, steer: 0, drift: false };
  if (kart.spinTimer > 0) return input;

  // Lane wandering keeps the pack from driving in single file.
  ai.laneTimer -= dt;
  if (ai.laneTimer <= 0) {
    ai.laneTimer = ai.rng.range(2, 5);
    ai.laneTarget = ai.rng.range(-2.6, 2.6);
  }

  // Shortcut decision once per lap, as the entry approaches.
  if (sc) {
    const toEntry = track.wrap(sc.entryD - kart.progress);
    if (toEntry < 90 && toEntry > 40 && ai.shortcutLap !== kart.lap) {
      ai.shortcutLap = kart.lap;
      const p = kart.lap >= 2 ? ai.shortcutBias : ai.shortcutBias * 0.3;
      ai.takeShortcut = ai.rng.chance(p);
    }
    if (ai.takeShortcut && toEntry < 70) {
      // Line up on the side the shortcut branches toward.
      const side = Math.sign(track.locateMain(sc.pointAt(30).x, sc.pointAt(30).z).lat) || 1;
      ai.laneTarget = side * 3.5;
      ai.lane += (ai.laneTarget - ai.lane) * Math.min(1, dt * 2);
    }
    if (ai.takeShortcut && !ai.onShortcut && (toEntry < 6 || track.wrap(kart.progress - sc.entryD) < 12)) {
      ai.onShortcut = true;
      ai.takeShortcut = false;
      kart.stats.shortcuts++;
    }
  }

  const speed = kart.speed;
  const look = 7 + Math.max(0, speed) * 0.5;
  let tx, tz, targetSpeed, curvAhead = 0;
  if (ai.onShortcut && sc) {
    const s = sc.locate(kart.x, kart.z, kart.hints.sc ?? undefined);
    const p = sc.pointAt(s.d + Math.min(look, 14));
    tx = p.x; tz = p.z;
    let maxCurv = 0;
    for (let k = 4; k <= 30; k += 6) maxCurv = Math.max(maxCurv, Math.abs(sc.pointAt(s.d + k).curv));
    targetSpeed = Math.min(PHYSICS.maxSpeed * 0.98, Math.sqrt(20 / Math.max(maxCurv, 1e-4)));
    if (s.d > sc.length - 6) ai.onShortcut = false;
    // Abort if we missed the mouth and are scraping the main wall.
    if (kart.surface === 'offroad' && Math.abs(s.lat) > sc.width) ai.missTimer = (ai.missTimer ?? 0) + dt; else ai.missTimer = 0;
    if (ai.missTimer > 0.4) { ai.onShortcut = false; ai.missTimer = 0; }
    curvAhead = p.curv;
  } else {
    const d = kart.progress + look;
    const p = track.pointAt(d);
    ai.lane += (ai.laneTarget - ai.lane) * Math.min(1, dt * 0.8);
    let lat = p.line * ai.lineWeight + ai.lane;
    // Swerve toward a crate when empty-handed, away from tar.
    if (!kart.item && kart.rouletteTimer <= 0) {
      let best = null, bestD = 45;
      for (const b of world.itemBoxes) {
        if (!b.active || b.shortcut) continue;
        const bx = b.x - kart.x, bz = b.z - kart.z;
        const along = bx * Math.cos(kart.heading) + bz * Math.sin(kart.heading);
        if (along > 8 && along < bestD) { bestD = along; best = b; }
      }
      if (best) {
        const bp = track.locateMain(best.x, best.z, p.i);
        lat = lat * 0.3 + bp.lat * 0.7;
      }
    }
    for (const h of world.hazards) {
      const hx = h.x - kart.x, hz = h.z - kart.z;
      const along = hx * Math.cos(kart.heading) + hz * Math.sin(kart.heading);
      if (along > 3 && along < 30) {
        const hl = track.locateMain(h.x, h.z, p.i).lat;
        if (Math.abs(hl - lat) < 3.2) lat = hl + (lat >= hl ? 3.6 : -3.6);
      }
    }
    const half = p.w * 0.5 - 1.6;
    lat = clamp(lat, -half, half);
    tx = p.x + p.nx * lat;
    tz = p.z + p.nz * lat;
    const near = track.pointAt(kart.progress + 10 + speed * 0.4);
    targetSpeed = Math.min(near.speed, PHYSICS.maxSpeed * 1.2);
    for (let k = 10; k <= 34; k += 8) curvAhead += track.pointAt(kart.progress + k).curv / 4;
  }

  const desired = Math.atan2(tz - kart.z, tx - kart.x);
  const err = wrapAngle(desired - kart.heading);
  if (kart.drift.active) {
    // During a drift, steering modulates the arc: solve the drift yaw model for the steer we need.
    const dir = kart.drift.dir;
    const needYaw = err * 3;
    const rel = clamp((needYaw * dir - DRIFT.baseYaw) / DRIFT.steerYaw, -1, 1);
    input.steer = rel * dir;
  } else {
    input.steer = clamp(err * 2.4, -1, 1);
  }

  targetSpeed *= ai.skill * kart.speedScale;
  if (speed > targetSpeed + 2.5 && !kart.drift.active) {
    input.throttle = 0;
    input.brake = clamp((speed - targetSpeed) / 8, 0.2, 1);
  } else if (speed > targetSpeed) {
    input.throttle = 0.4;
  }

  // Drift long arcs for mini-turbos.
  ai.driftCooldown -= dt;
  const absC = Math.abs(curvAhead);
  if (kart.drift.active) {
    ai.driftHold += dt;
    input.drift = true;
    const wantStop = absC < 0.006 || Math.sign(curvAhead) !== kart.drift.dir || Math.abs(err) > 0.9;
    if ((wantStop && ai.driftHold > 0.6) || (kart.drift.tier >= 2 && ai.driftHold > 2.2 && absC < 0.012) || ai.driftHold > 4.5) {
      input.drift = false;
      ai.driftCooldown = 0.9;
    }
  } else if (ai.driftCooldown <= 0 && absC > 0.012 && speed > DRIFT.minSpeed + 4 && Math.abs(err) < 0.6 && !ai.onShortcut) {
    input.drift = true;
    input.steer = Math.sign(curvAhead) || 1;
    ai.driftHold = 0;
  }

  // Unstick: reverse briefly if wedged.
  if (world.phase === 'racing' && Math.abs(speed) < 1.5) ai.stuck += dt;
  else if (world.phase === 'racing' && kart.surface === 'offroad' && Math.abs(speed) < 7) ai.stuck += dt * 0.6;
  else ai.stuck = Math.max(0, ai.stuck - dt);
  if (ai.stuck > 1.4) { ai.reverse = 0.9; ai.stuck = 0; }
  if (ai.reverse > 0) {
    ai.reverse -= dt;
    input.throttle = 0; input.brake = 1; input.steer = -clamp(err * 3, -1, 1); input.drift = false;
  }

  decideItem(kart, ai, world, dt, absC);
  return input;
}

function decideItem(kart, ai, world, dt, absC) {
  if (ai.noItems) return;
  if (!kart.item || kart.rouletteTimer > 0) { ai.holdTime = 0; return; }
  ai.holdTime += dt;
  if (ai.holdTime < ai.itemDelay) return;
  const others = world.karts.filter((k) => k !== kart);
  const fx = Math.cos(kart.heading), fz = Math.sin(kart.heading);
  let fire = false;
  switch (kart.item) {
    case 'turbo':
    case 'triple':
      fire = absC < 0.006 || ai.holdTime > 6;
      break;
    case 'tar':
      fire = others.some((k) => { const dx = k.x - kart.x, dz = k.z - kart.z; const a = dx * fx + dz * fz; return a < -3 && a > -24 && Math.abs(dx * -fz + dz * fx) < 5; }) || ai.holdTime > 9;
      break;
    case 'bumper':
      fire = kart.place > 1 ? ai.holdTime > ai.itemDelay + 0.5 : ai.holdTime > 8;
      break;
    case 'gale':
      fire = others.some((k) => Math.hypot(k.x - kart.x, k.z - kart.z) < 9 && k.spinTimer <= 0 && k.invulnTimer <= 0) || ai.holdTime > 10;
      break;
    case 'bell':
      fire = true;
      break;
  }
  if (fire && useItem(world, kart)) {
    ai.holdTime = 0;
    ai.itemDelay = ai.rng.range(0.4, 1.6);
  }
}
