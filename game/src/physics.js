// Arcade kart physics: throttle/brake curves, steering, three-tier drift with mini-turbo,
// boosts, off-road drag, springy wall deflection, hops/ramps, kart-to-kart bumps, and the single-spin hit.

import { PHYSICS, DRIFT, BOOST, HIT } from './config.js';
import { locateKart } from './track-geometry.js';

export function createKart(index, rosterEntry, isPlayer) {
  return {
    index, isPlayer, ...rosterEntry,
    x: 0, z: 0, y: 0, heading: 0, speed: 0,
    kx: 0, kz: 0, // knock-back velocity (walls, bumps)
    hopY: 0, vy: 0, airborne: false,
    steer: 0, yawRate: 0, visualYaw: 0, lean: 0, pitch: 0, wheelSpin: 0,
    drift: { active: false, dir: 0, charge: 0, tier: 0, time: 0 },
    boostTimer: 0, boostScale: 1, boostKind: '',
    spinTimer: 0, spinAngle: 0, invulnTimer: 0, shieldTimer: 0,
    surface: 'road', onShortcut: false, hints: { main: null, sc: null }, lateral: 0, trackTx: 1, trackTz: 0,
    progress: 0, lastProgress: 0, lap: 0, cp: 0, raceDist: 0, place: index + 1,
    finished: false, finishTime: 0, lapStart: 0, lapTimes: [], bestLap: 0,
    item: null, itemCharges: 0, rouletteTimer: 0, rouletteItem: null,
    stats: { driftBoosts: 0, itemsHit: 0, hitsTaken: 0, shortcuts: 0 },
    speedScale: 1, wrongWay: 0, wallTimer: 0, padCooldown: 0, rampDone: false, lastScD: -1,
    skidLeft: null, skidRight: null,
  };
}

/** Place a kart at a track distance and lateral offset, facing along the track. */
export function placeKart(kart, track, d, lateral) {
  const p = track.pointAt(d);
  kart.x = p.x + p.nx * lateral;
  kart.z = p.z + p.nz * lateral;
  kart.y = p.y;
  kart.heading = Math.atan2(p.tz, p.tx);
  kart.visualYaw = kart.heading;
  kart.hints.main = p.i;
  const loc = locateKart(track, kart.x, kart.z, kart.hints);
  kart.progress = loc.progress;
  kart.lastProgress = loc.progress;
  kart.y = loc.y;
}

export function giveBoost(kart, seconds, scale, kind) {
  kart.boostTimer = Math.max(kart.boostTimer, seconds);
  kart.boostScale = Math.max(kart.boostTimer > seconds ? kart.boostScale : 1, scale);
  kart.boostKind = kind;
}

/**
 * Spin a kart from an item hit. Returns true only when the hit lands: a kart already spinning,
 * recovering (invulnerable) or shielded cannot be hit again, so every hit is exactly one 360° spin.
 */
export function applyHit(kart) {
  if (kart.spinTimer > 0 || kart.invulnTimer > 0 || kart.shieldTimer > 0 || kart.finished) return false;
  kart.spinTimer = HIT.spinSeconds;
  kart.spinAngle = 0;
  kart.drift.active = false;
  kart.drift.charge = 0;
  kart.drift.tier = 0;
  kart.boostTimer = 0;
  kart.stats.hitsTaken++;
  kart.vy = Math.max(kart.vy, 5);
  return true;
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Advance one kart by dt with an input {throttle, brake, steer, drift}. Pushes events into `events`. */
export function stepKart(kart, input, dt, track, events) {
  const drift = kart.drift;
  // --- timers -------------------------------------------------------------
  if (kart.spinTimer > 0) {
    kart.spinTimer -= dt;
    const p = clamp(1 - kart.spinTimer / HIT.spinSeconds, 0, 1);
    kart.spinAngle = Math.PI * 2 * (1 - Math.pow(1 - p, 2.2));
    kart.speed *= Math.pow(HIT.spinSpeedKeep, dt / HIT.spinSeconds);
    if (kart.spinTimer <= 0) {
      kart.spinTimer = 0;
      kart.spinAngle = 0;
      kart.invulnTimer = HIT.invulnSeconds;
    }
    input = { throttle: 0, brake: 0, steer: 0, drift: false };
  } else if (kart.invulnTimer > 0) kart.invulnTimer = Math.max(0, kart.invulnTimer - dt);
  if (kart.shieldTimer > 0) kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
  if (kart.boostTimer > 0) { kart.boostTimer -= dt; if (kart.boostTimer <= 0) { kart.boostTimer = 0; kart.boostScale = 1; } }
  if (kart.padCooldown > 0) kart.padCooldown -= dt;
  if (kart.wallTimer > 0) kart.wallTimer -= dt;

  kart.steer += (input.steer - kart.steer) * Math.min(1, dt * 11);
  const steer = kart.steer;

  // --- drift ------------------------------------------------------------------
  if (!drift.active && input.drift && !kart.airborne && Math.abs(input.steer) > 0.3 && kart.speed > DRIFT.minSpeed) {
    drift.active = true;
    drift.dir = Math.sign(input.steer);
    drift.charge = 0;
    drift.tier = 0;
    drift.time = 0;
    kart.vy = DRIFT.hopVelocity;
    kart.airborne = true;
    events.push({ type: 'drift-start', kart });
  }
  if (drift.active) {
    if (!input.drift || kart.speed < DRIFT.minSpeed - 3) {
      if (drift.tier > 0 && !input.drift) {
        giveBoost(kart, DRIFT.tierBoost[drift.tier - 1], BOOST.driftSpeedScale, 'drift');
        kart.stats.driftBoosts++;
        events.push({ type: 'mini-turbo', kart, tier: drift.tier });
      }
      drift.active = false;
      drift.charge = 0;
      drift.tier = 0;
    } else {
      drift.time += dt;
      const rel = steer * drift.dir;
      drift.charge += dt * (0.72 + 0.6 * Math.max(0, rel));
      let tier = 0;
      for (const c of DRIFT.tierCharge) if (drift.charge >= c) tier++;
      if (tier > drift.tier) events.push({ type: 'drift-tier', kart, tier });
      drift.tier = tier;
    }
  }

  // --- speed ----------------------------------------------------------------
  const offroad = kart.surface === 'offroad';
  const dusty = kart.surface === 'shortcut' && track.shortcut?.style === 'ledge';
  let maxS = PHYSICS.maxSpeed * kart.speedScale;
  if (drift.active) maxS *= DRIFT.speedScale;
  if (kart.boostTimer > 0) maxS *= kart.boostScale;
  else if (offroad) maxS *= PHYSICS.offroadSpeedScale;
  else if (dusty) maxS *= 0.93;
  const throttle = input.throttle ?? 0, brake = input.brake ?? 0;
  if (kart.boostTimer > 0 && kart.speed < maxS) {
    kart.speed = Math.min(maxS, kart.speed + BOOST.accel * dt);
  } else if (throttle > 0 && kart.speed >= 0) {
    if (kart.speed < maxS) {
      const r = kart.speed / maxS;
      kart.speed = Math.min(maxS, kart.speed + PHYSICS.accel * throttle * (1 - r * r * 0.92) * dt);
    }
  } else if (brake > 0) {
    if (kart.speed > 0) kart.speed = Math.max(-0.01, kart.speed - PHYSICS.brake * brake * dt);
    else kart.speed = Math.max(-PHYSICS.reverseMax, kart.speed - PHYSICS.accel * 0.55 * brake * dt);
  } else if (throttle > 0 && kart.speed < 0) {
    kart.speed = Math.min(0, kart.speed + PHYSICS.brake * dt);
  } else {
    const s = Math.sign(kart.speed);
    kart.speed = s * Math.max(0, Math.abs(kart.speed) - PHYSICS.coastDrag * dt);
  }
  if (kart.speed > maxS) kart.speed = Math.max(maxS, kart.speed - (offroad ? PHYSICS.offroadDrag : PHYSICS.overSpeedDrag) * dt);

  // --- steering -----------------------------------------------------------------
  const sp = kart.speed;
  let yawRate;
  if (drift.active) {
    const rel = clamp(steer * drift.dir, -1, 1);
    yawRate = drift.dir * (DRIFT.baseYaw + DRIFT.steerYaw * rel) * clamp(sp / 12, 0, 1);
  } else {
    const turnScale = clamp(Math.abs(sp) / 6, 0, 1) * (1 - 0.24 * clamp(Math.abs(sp) / PHYSICS.maxSpeed, 0, 1.3));
    yawRate = steer * PHYSICS.turnRate * turnScale * Math.sign(sp || 1);
    if (kart.airborne && !drift.active) yawRate *= 0.6;
  }
  if (kart.spinTimer > 0) yawRate = 0;
  kart.yawRate = yawRate;
  kart.heading += yawRate * dt;

  // --- integrate ------------------------------------------------------------------
  const fx = Math.cos(kart.heading), fz = Math.sin(kart.heading);
  kart.x += (fx * sp + kart.kx) * dt;
  kart.z += (fz * sp + kart.kz) * dt;
  const kd = Math.exp(-6 * dt);
  kart.kx *= kd; kart.kz *= kd;

  let loc = locateKart(track, kart.x, kart.z, kart.hints);
  if (loc.outside > 0) {
    kart.x += loc.pushX * loc.outside;
    kart.z += loc.pushZ * loc.outside;
    const vx = fx * sp, vz = fz * sp;
    const vn = vx * loc.pushX + vz * loc.pushZ;
    if (vn < 0) {
      const tx = vx - loc.pushX * vn, tz = vz - loc.pushZ * vn;
      const tl = Math.hypot(tx, tz);
      const impact = -vn;
      if (tl > 2) {
        const nh = Math.atan2(tz, tx);
        let dh = nh - kart.heading;
        while (dh > Math.PI) dh -= 2 * Math.PI;
        while (dh < -Math.PI) dh += 2 * Math.PI;
        if (Math.abs(dh) < Math.PI / 2) kart.heading += dh * 0.55;
        kart.speed = Math.sign(sp) * Math.max(tl, Math.abs(sp) * 0.5) * PHYSICS.wallSpeedKeep;
      } else {
        kart.speed *= 0.3;
      }
      kart.kx += loc.pushX * impact * PHYSICS.wallRestitution;
      kart.kz += loc.pushZ * impact * PHYSICS.wallRestitution;
      if (impact > 4 && kart.wallTimer <= 0) {
        events.push({ type: 'wall', kart, impact });
        kart.wallTimer = 0.25;
      }
      if (impact > 9 && drift.active) { drift.active = false; drift.charge = 0; drift.tier = 0; }
    }
    loc = locateKart(track, kart.x, kart.z, kart.hints);
  }
  kart.hints.main = loc.mainIndex;
  kart.hints.sc = loc.scIndex >= 0 ? loc.scIndex : null;
  kart.surface = loc.surface;
  if (kart.surface === 'shortcut-edge') kart.surface = 'shortcut';
  kart.onShortcut = loc.onShortcut;
  kart.progress = loc.progress;
  kart.lateral = loc.lateral;
  kart.trackTx = loc.tx; kart.trackTz = loc.tz;

  // --- vertical: hops, ramps, landing ----------------------------------------------
  const sc = track.shortcut;
  if (loc.onShortcut && loc.sc && sc) {
    const sd = loc.sc.d;
    if (kart.lastScD >= 0 && kart.lastScD < sc.rampD && sd >= sc.rampD && kart.speed > 8) {
      kart.vy = Math.max(kart.vy, 6.5 + kart.speed * 0.12);
      kart.airborne = true;
      events.push({ type: 'ramp', kart });
    }
    kart.lastScD = sd;
  } else kart.lastScD = -1;
  const groundY = loc.y;
  if (kart.airborne || kart.hopY > 0 || kart.vy > 0) {
    kart.vy -= PHYSICS.gravity * dt;
    kart.hopY += kart.vy * dt;
    if (kart.hopY <= 0) {
      if (kart.vy < -6) events.push({ type: 'land', kart });
      kart.hopY = 0;
      kart.vy = 0;
      kart.airborne = false;
    }
  }
  kart.y = groundY + kart.hopY;

  // --- boost pads -------------------------------------------------------------------
  if (kart.padCooldown <= 0) {
    for (const pad of track.boostPads) {
      let along, lat;
      if (pad.onShortcut) {
        if (!loc.onShortcut || !loc.sc) continue;
        along = loc.sc.d - pad.d; lat = loc.sc.lat - pad.lateral;
      } else {
        if (loc.onShortcut && loc.surface === 'shortcut') continue;
        along = track.wrap(loc.main.d - pad.d + track.length / 2) - track.length / 2; lat = loc.main.lat - pad.lateral;
      }
      if (along > -pad.length / 2 && along < pad.length / 2 && Math.abs(lat) < pad.width / 2 + 0.6 && kart.hopY < 1.2) {
        giveBoost(kart, BOOST.padSeconds, BOOST.padSpeedScale, 'pad');
        kart.speed = Math.max(kart.speed, PHYSICS.maxSpeed * 0.95);
        kart.padCooldown = 0.5;
        events.push({ type: 'boost-pad', kart });
        break;
      }
    }
  }

  // --- visual state -------------------------------------------------------------------
  const targetYaw = kart.heading + (drift.active ? drift.dir * DRIFT.visualAngle : 0) + steer * 0.06;
  let dy = targetYaw - kart.visualYaw;
  while (dy > Math.PI) dy -= 2 * Math.PI;
  while (dy < -Math.PI) dy += 2 * Math.PI;
  kart.visualYaw += dy * Math.min(1, dt * 9);
  const leanTarget = clamp(-yawRate * Math.abs(sp) * 0.011, -0.2, 0.2);
  kart.lean += (leanTarget - kart.lean) * Math.min(1, dt * 7);
  kart.wheelSpin += (sp * dt) / 0.3;
}

/** Push overlapping karts apart and trade a little momentum. */
export function collideKarts(karts, events) {
  const r = PHYSICS.kartRadius * 2;
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.x - a.x, dz = b.z - a.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r || d2 < 1e-6 || Math.abs(a.y - b.y) > 2.5) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, nz = dz / d;
      const push = (r - d) * 0.5;
      a.x -= nx * push; a.z -= nz * push;
      b.x += nx * push; b.z += nz * push;
      const va = Math.cos(a.heading) * a.speed * nx + Math.sin(a.heading) * a.speed * nz;
      const vb = Math.cos(b.heading) * b.speed * nx + Math.sin(b.heading) * b.speed * nz;
      const rel = va - vb;
      if (rel > 0) {
        const imp = rel * 0.5;
        a.kx -= nx * imp * 0.6; a.kz -= nz * imp * 0.6;
        b.kx += nx * imp * 0.6; b.kz += nz * imp * 0.6;
        a.speed *= 0.97; b.speed *= 0.99;
        if (rel > 3) events.push({ type: 'bump', kart: a, other: b });
      }
    }
  }
}
