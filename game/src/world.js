// The race world: builds a race on a track, owns every kart, crate and hazard, and advances the whole
// simulation one fixed step at a time (countdown, racing, finish). Pure logic: no DOM, no WebGL.

import { RACE, ROSTER, BOOST } from './config.js';
import { createRng } from './random.js';
import { buildTrack } from './track-geometry.js';
import { createKart, placeKart, stepKart, collideKarts, giveBoost } from './physics.js';
import { resetLapState, updateLapProgress, rankKarts } from './race-rules.js';
import { createItemBoxes, updateItemBoxes, updateHazards, useItem } from './items.js';
import { createDriver, driveAI } from './ai-drivers.js';

const trackCache = new Map();
export function getTrack(def) {
  if (!trackCache.has(def.id)) trackCache.set(def.id, buildTrack(def));
  return trackCache.get(def.id);
}

/** Grid slot -> roster index. The player starts fifth so every race is a climb through the pack. */
export const GRID_ORDER = [1, 2, 3, 5, 0, 4];

export function gridSlot(track, slot) {
  const row = Math.floor(slot / 2), col = slot % 2;
  return { d: track.length - 7 - row * 9.5 - (col ? 0 : 4.2), lateral: col ? 3.8 : -3.8 };
}

export function createWorld({ trackDef, seed = 1, playerIsAI = false, laps = RACE.laps } = {}) {
  const track = getTrack(trackDef);
  const rng = createRng(seed);
  const karts = ROSTER.map((r, i) => createKart(i, r, i === 0 && !playerIsAI));
  karts[0].isPlayerKart = true;
  GRID_ORDER.forEach((kartIndex, slot) => {
    const k = karts[kartIndex];
    const g = gridSlot(track, slot);
    placeKart(k, track, g.d, g.lateral);
    resetLapState(k);
  });
  const world = {
    track, rng, seed, laps, karts,
    drivers: karts.map((k) => (k.isPlayer ? null : createDriver(k, createRng(seed * 31 + k.index * 7 + 3)))),
    itemBoxes: createItemBoxes(track),
    hazards: [], projectiles: [], shockwaves: [], bells: [],
    events: [],
    phase: 'countdown',
    countdown: RACE.countdownSeconds,
    time: 0, raceTime: 0, frame: 0,
    throttleHeld: 0,
    playerFinished: false,
  };
  rankKarts(karts);
  return world;
}

/** Advance the world by one fixed step. `playerInput` drives kart 0 unless the world runs it as AI. */
export function stepWorld(world, playerInput, dt = RACE.fixedDt) {
  const { karts, track, events } = world;
  world.time += dt;
  world.frame++;
  const player = karts[0];
  const pin = playerInput ?? { throttle: 0, brake: 0, steer: 0, drift: false, useItem: false };

  if (world.phase === 'countdown') {
    const before = world.countdown;
    world.countdown -= dt;
    if (Math.ceil(before) !== Math.ceil(world.countdown) && world.countdown > 0) events.push({ type: 'count', n: Math.ceil(world.countdown) });
    // Rocket start: throttle pressed only in the final window before GO.
    if (player.isPlayer) {
      if (pin.throttle > 0) world.throttleHeld += dt; else world.throttleHeld = 0;
    }
    for (const k of karts) { k.wheelSpin += (pin.throttle > 0 && k === player ? 0.6 : 0); }
    if (world.countdown <= 0) {
      world.phase = 'racing';
      world.raceTime = 0;
      events.push({ type: 'go' });
      for (const k of karts) {
        if (k.isPlayer) {
          if (world.throttleHeld > 0 && world.throttleHeld <= RACE.rocketStartWindow + 0.05) {
            giveBoost(k, BOOST.rocketSeconds, BOOST.driftSpeedScale, 'rocket');
            events.push({ type: 'rocket-start', kart: k });
          }
        } else if (world.drivers[k.index].rng.chance(0.4)) {
          giveBoost(k, BOOST.rocketSeconds * 0.8, BOOST.driftSpeedScale, 'rocket');
        }
      }
    }
    return;
  }

  world.raceTime += dt;
  const leaderDist = Math.max(...karts.map((k) => k.raceDist));
  for (const k of karts) {
    let input;
    if (k.finished && k.isPlayer) {
      // Victory lap on autopilot.
      const driver = world.drivers[k.index] ?? (world.drivers[k.index] = createDriver(k, createRng(world.seed + 99)));
      input = driveAI(k, driver, world, dt);
      input.throttle = Math.min(input.throttle, 0.55);
      input.drift = false;
    } else if (k.isPlayer) {
      input = pin;
      if (pin.useItem) useItem(world, k);
    } else {
      const driver = world.drivers[k.index] ?? (world.drivers[k.index] = createDriver(k, createRng(world.seed + k.index)));
      // Gentle pacing: rivals far ahead of the player ease off, rivals far behind push a little.
      const ref = player.isPlayer ? player.raceDist : leaderDist;
      const gap = k.raceDist - ref;
      const target = gap > 40 ? Math.max(0.9, 1 - (gap - 40) / 900) : gap < -40 ? Math.min(1.07, 1 + (-gap - 40) / 1000) : 1;
      k.speedScale += (target - k.speedScale) * Math.min(1, dt * 0.5);
      input = driveAI(k, driver, world, dt);
      if (k.finished) { input.throttle = 0.5; input.drift = false; }
    }
    stepKart(k, input, dt, track, events);
  }
  collideKarts(karts, events);
  updateItemBoxes(world, dt);
  updateHazards(world, dt);
  for (const k of karts) updateLapProgress(k, track, world.raceTime, events, world.laps);
  rankKarts(karts);
  if (player.finished && !world.playerFinished) {
    world.playerFinished = true;
    world.phase = 'finished';
  }
}

/** Run the world forward n fixed steps with a function supplying the player input per step. */
export function simulate(world, steps, inputFn) {
  for (let i = 0; i < steps; i++) {
    stepWorld(world, inputFn ? inputFn(world, i) : null);
    world.events.length = 0;
  }
}
