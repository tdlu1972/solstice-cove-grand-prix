// Race rules: ordered checkpoints, lap counting, wrong-way detection, finishing order and standings.

import { RACE } from './config.js';

/** Put a kart on the grid behind the line with the last checkpoint already passed. */
export function resetLapState(kart) {
  kart.cp = RACE.checkpoints - 1;
  kart.lap = 0;
  kart.finished = false;
  kart.finishTime = 0;
  kart.lapTimes = [];
  kart.bestLap = 0;
  kart.lapStart = 0;
  kart.wrongWay = 0;
}

/**
 * Advance checkpoints from the kart's progress change. Checkpoints must be crossed forward and in order,
 * so reversing over the line or skipping sectors never counts; the shortcut maps onto main-track
 * progress, so it legitimately passes the checkpoints it bypasses.
 */
export function updateLapProgress(kart, track, raceTime, events, laps = RACE.laps) {
  const L = track.length;
  const N = RACE.checkpoints;
  const seg = L / N;
  const prev = kart.lastProgress;
  const cur = kart.progress;
  let delta = cur - prev;
  if (delta > L / 2) delta -= L;
  if (delta < -L / 2) delta += L;
  kart.lastProgress = cur;

  // Wrong way: facing against the track tangent while moving.
  const facing = Math.cos(kart.heading) * kart.trackTx + Math.sin(kart.heading) * kart.trackTz;
  if (facing < -0.35 && Math.abs(kart.speed) > 3 && kart.spinTimer <= 0) kart.wrongWay = Math.min(3, kart.wrongWay + 1 / 60);
  else kart.wrongWay = Math.max(0, kart.wrongWay - 2 / 60);

  if (kart.finished || delta <= 0 || delta > seg) return updateRaceDist(kart, track);
  for (let guard = 0; guard < 3; guard++) {
    const next = (kart.cp + 1) % N;
    const cpD = next * seg;
    const rel = (((cpD - prev) % L) + L) % L;
    if ((rel > 0 && rel <= delta + 1e-6) || (rel === 0 && delta > 0)) {
      kart.cp = next;
      if (next === 0) {
        if (kart.lap >= 1) {
          const t = raceTime - kart.lapStart;
          kart.lapTimes.push(t);
          if (!kart.bestLap || t < kart.bestLap) kart.bestLap = t;
        }
        kart.lap++;
        kart.lapStart = raceTime;
        if (kart.lap > laps) {
          kart.finished = true;
          kart.finishTime = raceTime;
          events.push({ type: 'finish', kart });
        } else if (kart.lap > 1) {
          events.push({ type: 'lap', kart, lap: kart.lap, final: kart.lap === laps });
        }
      } else {
        events.push({ type: 'checkpoint', kart, cp: next });
      }
    } else break;
  }
  return updateRaceDist(kart, track);
}

/** Set lap/checkpoint bookkeeping to match a kart's current progress on a given lap (race staging). */
export function syncLapState(kart, track, lap) {
  const seg = track.length / RACE.checkpoints;
  kart.lap = lap;
  kart.cp = Math.floor(track.wrap(kart.progress) / seg) % RACE.checkpoints;
  kart.lastProgress = kart.progress;
  updateRaceDist(kart, track);
}

function updateRaceDist(kart, track) {
  const N = RACE.checkpoints;
  const seg = track.length / N;
  const since = (((kart.progress - kart.cp * seg) % track.length) + track.length) % track.length;
  kart.raceDist = (kart.lap * N + kart.cp) * seg + Math.min(since, seg * 1.5);
}

/** Order karts: finishers by time, then everyone else by distance raced. Writes kart.place. */
export function rankKarts(karts) {
  const order = [...karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.raceDist - a.raceDist;
  });
  order.forEach((k, i) => { k.place = i + 1; });
  return order;
}

/** Final standings; karts still racing get a projected time from their average pace. */
export function buildStandings(world) {
  const { karts, track, raceTime } = world;
  const laps = world.laps;
  const total = laps * track.length;
  const order = rankKarts(karts);
  return order.map((k) => {
    let time = k.finishTime;
    let projected = false;
    if (!k.finished) {
      const done = Math.max(1, k.raceDist - track.length);
      const pace = done / Math.max(1, raceTime);
      time = raceTime + Math.max(0, total - done) / Math.max(5, pace);
      projected = true;
    }
    return {
      place: k.place, name: k.name, number: k.number, color: k.body, isPlayer: k.isPlayer,
      time, projected, bestLap: k.bestLap, driftBoosts: k.stats.driftBoosts, itemsHit: k.stats.itemsHit,
    };
  });
}

export function formatTime(t) {
  if (!isFinite(t) || t <= 0) return '-:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}
