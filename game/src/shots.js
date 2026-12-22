// Deterministic screenshot staging (?shot=grid|drift|shortcut|finish&seed=N): runs the real
// simulation, effects, renderer and HUD to set up four showcase moments, then flags __shotReady.

import { RACE } from './config.js';
import { stepWorld } from './world.js';
import { placeKart, applyHit } from './physics.js';
import { syncLapState, rankKarts, buildStandings } from './race-rules.js';
import { createDriver, driveAI } from './ai-drivers.js';
import { createRng } from './random.js';
import { locateKart } from './track-geometry.js';
import { finishCamera } from './camera.js';

const DT = RACE.fixedDt;

function advance(game, frames, inputFn) {
  for (let i = 0; i < frames; i++) {
    game.tick(inputFn ? inputFn(i) : null);
    game.updateCamera(DT);
  }
}

/** Put a kart on the main track at distance d on a given lap, moving at speed. */
function stage(world, kart, d, lateral, lap, speed) {
  placeKart(kart, world.track, d, lateral);
  syncLapState(kart, world.track, lap);
  kart.speed = speed;
}

/** Put a kart on the shortcut at shortcut-distance sd. */
function stageOnShortcut(world, kart, sd, lateral, lap, speed) {
  const sc = world.track.shortcut;
  const p = sc.pointAt(sd);
  kart.x = p.x + p.nx * lateral; kart.z = p.z + p.nz * lateral;
  kart.heading = Math.atan2(p.tz, p.tx);
  kart.visualYaw = kart.heading;
  kart.hints.main = null; kart.hints.sc = null;
  const loc = locateKart(world.track, kart.x, kart.z, kart.hints);
  kart.hints.main = loc.mainIndex; kart.hints.sc = loc.scIndex;
  kart.progress = loc.progress; kart.y = loc.y; kart.onShortcut = true; kart.surface = loc.surface;
  syncLapState(kart, world.track, lap);
  kart.speed = speed;
}

const STAGES = {
  /** Cover: the grid at GO with a rocket start, gantry lamps green. */
  grid(game, seed) {
    game.trackIndex = 0;
    game.world = game.newWorld({ seed });
    game.mode = 'race';
    const total = Math.round(RACE.countdownSeconds / DT);
    game.camera.updateIntro(game.world.karts[0], 0);
    advance(game, total + 26, (i) => ({ throttle: i > total - 20 ? 1 : 0, brake: 0, steer: 0, drift: false }));
    game.camera.updateIntro(game.world.karts[0], 1);
    game.hud.reset(); // keep the cover clean: the GO! burst reads better without the toast on top
  },

  /** Mid-race: drifting into the harbour hairpin, pier shortcut branching off, holding a Brass Bumper. */
  drift(game, seed) {
    game.trackIndex = 0;
    const world = (game.world = game.newWorld({ seed }));
    game.mode = 'race';
    world.phase = 'racing';
    world.raceTime = 58.4;
    world.countdown = 0;
    const T = world.track;
    const d0 = T.knotDist[12] - 34;
    const [me, azz, men, sol, pru, rib] = world.karts;
    stage(world, me, d0, 1.5, 2, 26);
    stage(world, azz, d0 + 15, 3.5, 2, 25);
    stage(world, men, d0 - 11, -4.2, 2, 25);
    stage(world, sol, d0 - 15, 2.6, 2, 26);
    stage(world, pru, d0 - 26, -1, 2, 25);
    stage(world, rib, d0 - 36, 2, 2, 25);
    me.lapTimes = [44.1]; me.bestLap = 44.1;
    me.item = 'bumper'; me.itemCharges = 1;
    me.stats.driftBoosts = 6;
    rankKarts(world.karts);
    const driver = createDriver(me, createRng(seed + 5));
    driver.noItems = true;
    game.camera.snapChase(me);
    let started = false;
    const steer = () => {
      const inp = driveAI(me, driver, world, DT);
      inp.useItem = false;
      if (!started) { inp.steer = 1; started = me.drift.active; }
      inp.drift = true;
      inp.throttle = 1; inp.brake = 0;
      return inp;
    };
    for (let f = 0; f < 200 && !(me.drift.tier >= 2 && f > 100); f++) advance(game, 1, steer);
  },

  /** Peak moment: boosting across the timber pier, a rival spinning once beside, tar ahead. */
  shortcut(game, seed) {
    game.trackIndex = 0;
    const world = (game.world = game.newWorld({ seed }));
    game.mode = 'race';
    world.phase = 'racing';
    world.raceTime = 71.2;
    world.countdown = 0;
    const T = world.track;
    const sc = T.shortcut;
    const [me, azz, men, sol, pru, rib] = world.karts;
    stageOnShortcut(world, me, 12, 0.8, 2, 33);
    stageOnShortcut(world, azz, 16, -2.4, 2, 26);
    stage(world, sol, sc.entryD - 26, 2, 2, 28);
    stage(world, men, sc.entryD - 45, -2, 2, 28);
    stage(world, pru, sc.entryD - 70, 1, 2, 27);
    stage(world, rib, sc.entryD - 90, -1, 2, 27);
    me.lapTimes = [43.2]; me.bestLap = 43.2;
    me.item = 'triple'; me.itemCharges = 3;
    me.stats.driftBoosts = 9;
    const tarAt = sc.pointAt(50);
    world.hazards.push({ id: 900, kind: 'tar', x: tarAt.x + tarAt.nx * 1.6, z: tarAt.z + tarAt.nz * 1.6, y: tarAt.y, owner: 3, age: 5, life: 26 });
    rankKarts(world.karts);
    game.camera.snapChase(me);
    let fired = false;
    advance(game, 30, (i) => {
      const s = sc.locate(me.x, me.z, me.hints.sc ?? undefined);
      const p = sc.pointAt(s.d + 12);
      let err = Math.atan2(p.z - me.z, p.x - me.x) - me.heading;
      while (err > Math.PI) err -= 2 * Math.PI;
      while (err < -Math.PI) err += 2 * Math.PI;
      const inp = { throttle: 1, brake: 0, steer: Math.max(-1, Math.min(1, err * 2.4)), drift: false, useItem: false };
      if (i === 4 && !fired) { inp.useItem = true; fired = true; }
      if (i === 8) {
        applyHit(azz);
        world.events.push({ type: 'hit', kart: azz, by: null, cause: 'tar' });
        world.events.push({ type: 'tar-splat', x: azz.x, y: azz.y, z: azz.z });
      }
      return inp;
    });
  },

  /** Crossing the checkered line first: a real full race replayed to the finish, then the results. */
  finish(game, seed) {
    game.trackIndex = 0;
    // Find a seed (deterministically) where the orange #01 kart wins on autopilot.
    let pick = seed, finishFrame = 0;
    for (let s = seed; s < seed + 40; s++) {
      const w = game.newWorld({ seed: s, playerIsAI: true });
      let f = 0;
      while (!w.karts[0].finished && f < 60 * 400) { stepWorld(w, null); w.events.length = 0; f++; }
      const second = Math.min(...w.karts.slice(1).map((k) => (k.finished ? k.finishTime : Infinity)));
      if (w.karts[0].place === 1 && w.karts[0].finished && (second === Infinity || second - w.karts[0].finishTime > 0.4)) { pick = s; finishFrame = f; break; }
    }
    const world = (game.world = game.newWorld({ seed: pick, playerIsAI: true }));
    game.mode = 'race';
    for (let f = 0; f < finishFrame - 70; f++) { stepWorld(world, null); world.events.length = 0; }
    game.camera.snapChase(world.karts[0]);
    advance(game, 70 + 96, null);
    const me = world.karts[0];
    me.isPlayer = true;
    game.effects.confettiBurst(me.x, me.y + 8, me.z, 160);
    advance(game, 24, null);
    game.mode = 'finished';
    game.finishTimer = 3;
    game.finishShown = true;
    const st = buildStandings(world);
    game.ui.showFinish(world, st);
    finishCamera(game.camera, me, 3);
  },
};

export function runShot(game, name, seed = 1) {
  game.ui.show(null);
  const fn = STAGES[name] ?? STAGES.grid;
  fn(game, seed);
  if (name !== 'finish') game.ui.show(null);
  const cam = game.params.get('cam');
  if (cam) {
    const v = cam.split(',').map(Number);
    game.camera.set(v.slice(0, 3), v.slice(3, 6), v[6] || 60);
  }
  game.render(DT);
  game.render(DT);
  window.__shotReady = true;
}

export const SHOT_NAMES = Object.keys(STAGES);
