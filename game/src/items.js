// Comeback items: prism crate pickups, position-weighted roulette, and every item's behaviour —
// boosts, dropped tar, the homing brass bumper, the gale shockwave and the storm bell.

import { ITEM_TUNING, BOOST } from './config.js';
import { weightedPick } from './random.js';
import { applyHit, giveBoost } from './physics.js';

export const ITEMS = {
  turbo: { id: 'turbo', name: 'Turbo Canister', color: '#ff8a1c', charges: 1 },
  triple: { id: 'triple', name: 'Triple Surge', color: '#ffb21c', charges: 3 },
  tar: { id: 'tar', name: 'Tar Glob', color: '#30243a', charges: 1 },
  bumper: { id: 'bumper', name: 'Brass Bumper', color: '#d9a21b', charges: 1 },
  gale: { id: 'gale', name: 'Gale Ring', color: '#1fc8b8', charges: 1 },
  bell: { id: 'bell', name: 'Storm Bell', color: '#ffcf3a', charges: 1 },
};
export const ITEM_IDS = Object.keys(ITEMS);

/** Odds by race bracket: leaders get defence, the pack gets attack, the back gets comebacks. */
export const ITEM_ODDS = [
  { bracket: 'front', places: [1, 2], table: { tar: 46, turbo: 40, gale: 14 } },
  { bracket: 'middle', places: [3, 4], table: { bumper: 34, gale: 24, triple: 26, turbo: 10, tar: 6 } },
  { bracket: 'back', places: [5, 6], table: { triple: 34, bell: 32, bumper: 30, turbo: 4 } },
];

export function oddsForPlace(place, kartCount = 6) {
  const scaled = Math.min(6, Math.max(1, Math.ceil((place / kartCount) * 6 - 1e-9)));
  return ITEM_ODDS.find((o) => o.places.includes(scaled)).table;
}

export function rollItem(rng, place, kartCount = 6) {
  return weightedPick(rng, oddsForPlace(place, kartCount));
}

export function createItemBoxes(track) {
  return track.itemSpots.map((s, i) => ({ id: i, x: s.x, y: s.y, z: s.z, d: s.d, shortcut: !!s.shortcut, active: true, timer: 0, phase: i * 0.7 }));
}

let nextId = 1;

/** Crate pickups and the roulette timer for every kart. */
export function updateItemBoxes(world, dt) {
  const { karts, itemBoxes, events, rng } = world;
  const r2 = ITEM_TUNING.boxRadius * ITEM_TUNING.boxRadius;
  for (const box of itemBoxes) {
    if (!box.active) {
      box.timer -= dt;
      if (box.timer <= 0) box.active = true;
      continue;
    }
    for (const k of karts) {
      const dx = k.x - box.x, dz = k.z - box.z;
      if (dx * dx + dz * dz > r2 || Math.abs(k.y - box.y - 1) > 3) continue;
      box.active = false;
      box.timer = ITEM_TUNING.boxRespawn;
      events.push({ type: 'box-break', kart: k, x: box.x, y: box.y + 1.3, z: box.z });
      if (!k.item && k.rouletteTimer <= 0 && !k.finished) {
        k.rouletteTimer = ITEM_TUNING.rouletteSeconds;
        k.rouletteItem = rollItem(rng, k.place, karts.length);
        events.push({ type: 'item-roll', kart: k });
      }
      break;
    }
  }
  for (const k of karts) {
    if (k.rouletteTimer > 0) {
      k.rouletteTimer -= dt;
      if (k.rouletteTimer <= 0) {
        k.rouletteTimer = 0;
        k.item = k.rouletteItem;
        k.itemCharges = ITEMS[k.item].charges;
        k.rouletteItem = null;
        events.push({ type: 'item-ready', kart: k, item: k.item });
      }
    }
  }
}

function kartAhead(world, kart) {
  return world.karts.find((k) => k.place === kart.place - 1) ?? null;
}

/** Fire the held item. Returns true if something was used. */
export function useItem(world, kart) {
  if (!kart.item || kart.rouletteTimer > 0 || kart.spinTimer > 0 || kart.finished) return false;
  const id = kart.item;
  const fx = Math.cos(kart.heading), fz = Math.sin(kart.heading);
  const ev = { type: 'item-use', kart, item: id };
  switch (id) {
    case 'turbo':
      giveBoost(kart, BOOST.turboSeconds, BOOST.itemSpeedScale, 'item');
      break;
    case 'triple':
      giveBoost(kart, BOOST.tripleSeconds, BOOST.itemSpeedScale, 'item');
      break;
    case 'tar':
      world.hazards.push({ id: nextId++, kind: 'tar', x: kart.x - fx * 3, z: kart.z - fz * 3, y: kart.y - kart.hopY, owner: kart.index, age: 0, life: ITEM_TUNING.tarLifetime });
      if (world.hazards.length > 12) world.hazards.shift();
      break;
    case 'bumper': {
      const target = kartAhead(world, kart);
      world.projectiles.push({
        id: nextId++, kind: 'bumper', x: kart.x + fx * 2.6, z: kart.z + fz * 2.6, y: kart.y - kart.hopY,
        heading: kart.heading, speed: Math.max(ITEM_TUNING.bumperSpeed, kart.speed + 14), owner: kart.index,
        target: target ? target.index : -1, age: 0, life: ITEM_TUNING.bumperLifetime, hint: kart.hints.main, spin: 0,
      });
      break;
    }
    case 'gale':
      world.shockwaves.push({ id: nextId++, x: kart.x, z: kart.z, y: kart.y, owner: kart.index, age: 0, radius: 0, hit: [] });
      break;
    case 'bell': {
      kart.shieldTimer = ITEM_TUNING.bellShieldSeconds;
      giveBoost(kart, ITEM_TUNING.bellBoostSeconds, BOOST.itemSpeedScale, 'item');
      let target = world.karts.find((k) => k.place === 1);
      if (target === kart) target = world.karts.find((k) => k.place === 2);
      if (target) world.bells.push({ id: nextId++, owner: kart.index, target: target.index, age: 0, x: target.x, z: target.z, y: target.y + 9 });
      break;
    }
  }
  kart.itemCharges--;
  if (kart.itemCharges <= 0) { kart.item = null; kart.itemCharges = 0; }
  world.events.push(ev);
  return true;
}

function hitKart(world, victim, attacker, cause) {
  if (!applyHit(victim)) return false;
  if (attacker && attacker !== victim) attacker.stats.itemsHit++;
  world.events.push({ type: 'hit', kart: victim, by: attacker, cause });
  return true;
}

/** Move and resolve every live hazard, projectile, shockwave and bell. */
export function updateHazards(world, dt) {
  const { karts, track } = world;
  // Tar globs.
  for (let i = world.hazards.length - 1; i >= 0; i--) {
    const h = world.hazards[i];
    h.age += dt;
    if (h.age > h.life) { world.hazards.splice(i, 1); continue; }
    for (const k of karts) {
      if (k.index === h.owner && h.age < 1.2) continue;
      const dx = k.x - h.x, dz = k.z - h.z;
      if (dx * dx + dz * dz < ITEM_TUNING.tarRadius * ITEM_TUNING.tarRadius && k.hopY < 1.4) {
        if (hitKart(world, k, karts[h.owner], 'tar')) {
          world.events.push({ type: 'tar-splat', x: h.x, y: h.y, z: h.z });
          world.hazards.splice(i, 1);
        }
        break;
      }
    }
  }
  // Brass bumpers: chase a carrot along the track, then home straight onto the target.
  for (let i = world.projectiles.length - 1; i >= 0; i--) {
    const p = world.projectiles[i];
    p.age += dt;
    p.spin += dt * 14;
    if (p.age > p.life) { world.projectiles.splice(i, 1); world.events.push({ type: 'fizzle', x: p.x, y: p.y, z: p.z }); continue; }
    const loc = track.locateMain(p.x, p.z, p.hint);
    p.hint = loc.i;
    const target = p.target >= 0 ? karts[p.target] : null;
    let aimX, aimZ;
    const tDist = target ? Math.hypot(target.x - p.x, target.z - p.z) : Infinity;
    if (target && (tDist < 22 || target.finished === false && tDist < 30 && Math.abs(target.lateral - loc.lat) < 4)) {
      aimX = target.x; aimZ = target.z;
    } else {
      const c = track.pointAt(loc.d + 14);
      const lat = target ? Math.max(-c.w * 0.4, Math.min(c.w * 0.4, target.lateral)) : loc.lat * 0.8;
      aimX = c.x + c.nx * lat; aimZ = c.z + c.nz * lat;
    }
    let dh = Math.atan2(aimZ - p.z, aimX - p.x) - p.heading;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    p.heading += Math.max(-7 * dt, Math.min(7 * dt, dh));
    p.x += Math.cos(p.heading) * p.speed * dt;
    p.z += Math.sin(p.heading) * p.speed * dt;
    p.y += (loc.y - p.y) * Math.min(1, dt * 8);
    if (target) target.lockTimer = 0.25;
    for (const k of karts) {
      if (k.index === p.owner && p.age < 0.6) continue;
      const dx = k.x - p.x, dz = k.z - p.z;
      if (dx * dx + dz * dz < ITEM_TUNING.bumperRadius * ITEM_TUNING.bumperRadius * 2.2) {
        hitKart(world, k, karts[p.owner], 'bumper');
        world.events.push({ type: 'bonk', x: p.x, y: p.y + 0.8, z: p.z });
        world.projectiles.splice(i, 1);
        break;
      }
    }
  }
  // Gale rings: expanding shockwave, each rival spun at most once per ring.
  for (let i = world.shockwaves.length - 1; i >= 0; i--) {
    const w = world.shockwaves[i];
    const owner = karts[w.owner];
    w.x = owner.x; w.z = owner.z; w.y = owner.y;
    w.age += dt;
    w.radius = ITEM_TUNING.galeRadius * Math.min(1, w.age / ITEM_TUNING.galeSeconds);
    for (const k of karts) {
      if (k.index === w.owner || w.hit.includes(k.index)) continue;
      const dx = k.x - w.x, dz = k.z - w.z;
      const d = Math.hypot(dx, dz);
      if (d < w.radius + 1) {
        w.hit.push(k.index);
        if (hitKart(world, k, owner, 'gale')) {
          k.kx += (dx / (d || 1)) * 10;
          k.kz += (dz / (d || 1)) * 10;
        }
      }
    }
    world.hazards = world.hazards.filter((h) => Math.hypot(h.x - w.x, h.z - w.z) > w.radius || h.owner === w.owner);
    if (w.age > ITEM_TUNING.galeSeconds + 0.35) world.shockwaves.splice(i, 1);
  }
  // Storm bells: hang over the leader with a warning ring, then strike once.
  for (let i = world.bells.length - 1; i >= 0; i--) {
    const b = world.bells[i];
    const t = karts[b.target];
    b.age += dt;
    b.x = t.x; b.z = t.z;
    const p = Math.min(1, b.age / ITEM_TUNING.bellWarnSeconds);
    b.y = t.y + 9 - 7.4 * p * p;
    t.lockTimer = 0.25;
    if (b.age >= ITEM_TUNING.bellWarnSeconds) {
      hitKart(world, t, karts[b.owner], 'bell');
      world.events.push({ type: 'bell-strike', x: t.x, y: t.y + 1.5, z: t.z, kart: t });
      world.bells.splice(i, 1);
    }
  }
  for (const k of karts) if (k.lockTimer > 0) k.lockTimer -= dt;
}
