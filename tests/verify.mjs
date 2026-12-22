// Headless checks for Solstice Cove Grand Prix: run with `node tests/verify.mjs` (Node 22, no deps).
// Imports the game's own simulation modules directly, so every number here is the real game's.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TRACKS } from '../game/src/tracks.js';
import { RACE, HIT, DRIFT } from '../game/src/config.js';
import { createWorld, stepWorld } from '../game/src/world.js';
import { applyHit, placeKart, stepKart } from '../game/src/physics.js';
import { oddsForPlace, rollItem, ITEMS, ITEM_IDS, useItem, updateHazards } from '../game/src/items.js';
import { syncLapState } from '../game/src/race-rules.js';
import { createRng } from '../game/src/random.js';
import { mainLimit } from '../game/src/track-geometry.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DT = RACE.fixedDt;
let passed = 0;
const failed = [];
function check(ok, label) {
  if (ok) passed++; else failed.push(label);
  console.log(`${ok ? '  ok ' : ' FAIL'}  ${label}`);
}
const section = (name) => console.log(`\n${name}`);
const noInput = { throttle: 0, brake: 0, steer: 0, drift: false, useItem: false };
const racingWorld = (def, seed = 1, opts = {}) => {
  const w = createWorld({ trackDef: def, seed, ...opts });
  w.phase = 'racing'; w.countdown = 0;
  return w;
};

// --- Tracks -------------------------------------------------------------------------------------
section('Track splines and shortcuts');
check(TRACKS.length === 3, `three circuits (${TRACKS.map((t) => t.name).join(', ')})`);
for (const def of TRACKS) {
  const T = createWorld({ trackDef: def }).track;
  const S = T.samples;
  const finite = S.every((s) => [s.x, s.y, s.z, s.w, s.tx, s.tz, s.curv].every(Number.isFinite));
  let maxGap = 0, maxTurn = 0;
  for (let i = 0; i < S.length; i++) {
    const a = S[i], b = S[(i + 1) % S.length];
    maxGap = Math.max(maxGap, Math.hypot(b.x - a.x, b.z - a.z));
    maxTurn = Math.max(maxTurn, Math.acos(Math.max(-1, Math.min(1, a.tx * b.tx + a.tz * b.tz))));
  }
  check(finite && T.length > 600 && maxGap < 4 && maxTurn < 0.25,
    `${def.name}: closed spline ${T.length.toFixed(0)} m, ${S.length} samples, max gap ${maxGap.toFixed(2)} m, max turn ${maxTurn.toFixed(3)} rad`);

  // The road must not overlap itself: samples far apart along the track stay apart in space.
  let minSep = Infinity;
  for (let i = 0; i < S.length; i += 3) {
    for (let j = i + 3; j < S.length; j += 3) {
      const along = Math.min(j - i, S.length - (j - i)) * T.step;
      if (along < 120) continue;
      const sep = Math.hypot(S[i].x - S[j].x, S[i].z - S[j].z) - mainLimit(S[i].w) / 2 - mainLimit(S[j].w) / 2;
      minSep = Math.min(minSep, sep);
    }
  }
  check(minSep > 0, `${def.name}: no self-overlap (closest separate sections ${minSep.toFixed(1)} m apart beyond walls)`);

  const sc = T.shortcut;
  const main = T.wrap(sc.exitD - sc.entryD);
  check(sc && sc.length > 40 && sc.length < main - 15,
    `${def.name}: "${sc.name}" shortcut ${sc.length.toFixed(0)} m replaces ${main.toFixed(0)} m of road (saves ${(main - sc.length).toFixed(0)} m)`);
  const m0 = T.pointAt(sc.entryD), m1 = T.pointAt(sc.exitD);
  const reach = (m) => Math.min(...sc.samples.map((s) => Math.hypot(s.x - m.x, s.z - m.z)));
  check(reach(m0) < 1.5 && reach(m1) < 1.5,
    `${def.name}: shortcut mouths join the main road`);
  const prog = [0, 0.25, 0.5, 0.75, 1].map((f) => T.wrap(sc.progressAt(f * sc.length) - sc.entryD));
  check(prog.every((v, i) => i === 0 || v >= prog[i - 1]), `${def.name}: shortcut progress maps monotonically onto lap progress`);
  check(T.checkpoints.length === RACE.checkpoints && T.checkpoints.every((c, i) => i === 0 || c > T.checkpoints[i - 1]), `${def.name}: ${T.checkpoints.length} ordered checkpoints`);
}

// --- Determinism --------------------------------------------------------------------------------
section('Determinism');
function fingerprint(seed, steps) {
  const w = createWorld({ trackDef: TRACKS[0], seed, playerIsAI: true });
  for (let i = 0; i < steps; i++) { stepWorld(w, null); w.events.length = 0; }
  return w.karts.map((k) => `${k.x.toFixed(4)},${k.z.toFixed(4)},${k.speed.toFixed(4)},${k.item}`).join('|');
}
check(fingerprint(7, 1800) === fingerprint(7, 1800), 'same seed → identical 30 s race state');
check(fingerprint(7, 1800) !== fingerprint(8, 1800), 'different seed → different race');

// --- Drift tiers --------------------------------------------------------------------------------
section('Drift and mini-turbo');
function driftFor(seconds) {
  const w = racingWorld(TRACKS[1]);
  const k = w.karts[0];
  // Hold the kart on the centre of a straight each step (heading and drift state untouched),
  // so the slide is never cut short by a wall while the charge builds.
  placeKart(k, w.track, 10, 0);
  const home = { x: k.x, z: k.z };
  k.speed = 26;
  const events = [];
  const frames = Math.round(seconds / DT);
  for (let i = 0; i < frames; i++) {
    k.x = home.x; k.z = home.z;
    stepKart(k, { throttle: 1, brake: 0, steer: 1, drift: true }, DT, w.track, events);
  }
  k.x = home.x; k.z = home.z;
  const tierHeld = k.drift.tier;
  for (let i = 0; i < 3; i++) stepKart(k, { throttle: 1, brake: 0, steer: 0, drift: false }, DT, w.track, events);
  const mt = events.find((e) => e.type === 'mini-turbo');
  return { tierHeld, released: mt ? mt.tier : 0, boost: k.boostTimer };
}
const tiers = [0.4, 1.2, 1.9, 3.0].map(driftFor);
check(tiers[0].released === 0, 'short hop (0.4 s) gives no mini-turbo');
check(tiers[1].released === 1 && tiers[2].released === 2 && tiers[3].released === 3,
  `drift tiers climb with time held: ${tiers.map((t) => t.released).join(' → ')} (thresholds ${DRIFT.tierCharge.join('/')})`);
check(tiers[1].boost < tiers[2].boost && tiers[2].boost < tiers[3].boost,
  `higher tiers give longer boosts (${tiers.slice(1).map((t) => t.boost.toFixed(2)).join(' < ')} s)`);

// --- Single spin --------------------------------------------------------------------------------
section('Hits spin exactly once');
{
  const w = racingWorld(TRACKS[0]);
  const k = w.karts[2];
  check(applyHit(k) === true, 'first hit lands');
  check(applyHit(k) === false, 'second hit in the same frame is ignored');
  let reHits = 0, steps = 0;
  while (k.spinTimer > 0 && steps < 600) {
    stepKart(k, noInput, DT, w.track, w.events);
    if (applyHit(k)) reHits++;
    steps++;
  }
  check(reHits === 0 && Math.abs(steps * DT - HIT.spinSeconds) < 0.05, `spin lasts ${(steps * DT).toFixed(2)} s with no re-hits`);
  check(k.invulnTimer > 0 && applyHit(k) === false, `then ${HIT.invulnSeconds}s of invulnerability blocks hits`);
  while (k.invulnTimer > 0) stepKart(k, noInput, DT, w.track, w.events);
  check(applyHit(k) === true, 'after invulnerability a new hit lands again');
  check(k.stats.hitsTaken === 2, 'hit counter counts 2 hits (not frames)');

  // Driving through two tar globs back-to-back costs one spin, not two.
  const w2 = racingWorld(TRACKS[0]);
  const v = w2.karts[3];
  placeKart(v, w2.track, 200, 0);
  v.speed = 25;
  const fx = Math.cos(v.heading), fz = Math.sin(v.heading);
  for (const ahead of [4, 7]) w2.hazards.push({ id: 900 + ahead, kind: 'tar', x: v.x + fx * ahead, z: v.z + fz * ahead, y: v.y, owner: 0, age: 5, life: 30 });
  for (let i = 0; i < 90; i++) { stepKart(v, noInput, DT, w2.track, w2.events); updateHazards(w2, DT); }
  check(v.stats.hitsTaken === 1, `two tar globs in a row → ${v.stats.hitsTaken} spin`);
}

// --- Items --------------------------------------------------------------------------------------
section('Item odds');
check(ITEM_IDS.join() === 'turbo,triple,tar,bumper,gale,bell', `six items: ${Object.values(ITEMS).map((i) => i.name).join(', ')}`);
{
  const rng = createRng(42);
  const tally = (place) => {
    const c = Object.fromEntries(ITEM_IDS.map((id) => [id, 0]));
    for (let i = 0; i < 20000; i++) c[rollItem(rng, place)]++;
    return c;
  };
  const first = tally(1), mid = tally(3), last = tally(6);
  check(first.bell === 0 && first.bumper === 0 && first.triple === 0, 'leader never rolls Storm Bell, Brass Bumper or Triple Surge');
  check(last.tar === 0 && last.gale === 0, 'last place never rolls defensive Tar Glob or Gale Ring');
  check(last.bell > 5000 && mid.bell === 0, `Storm Bell is a comeback item (${(last.bell / 200).toFixed(1)}% in 6th, 0% mid-pack)`);
  const attack = (c) => (c.bumper + c.triple + c.bell) / 20000;
  check(attack(first) < attack(mid) && attack(mid) < attack(last),
    `attack items scale with position: ${(attack(first) * 100).toFixed(0)}% → ${(attack(mid) * 100).toFixed(0)}% → ${(attack(last) * 100).toFixed(0)}%`);
  check(oddsForPlace(1) !== oddsForPlace(6), 'odds tables differ front vs back');
}
{
  const w = racingWorld(TRACKS[0]);
  const k = w.karts[0];
  k.item = 'triple'; k.itemCharges = 3;
  let uses = 0;
  for (let i = 0; i < 5; i++) if (useItem(w, k)) uses++;
  check(uses === 3 && k.item === null, 'Triple Surge fires three boosts then empties the slot');
}

// --- Full races ---------------------------------------------------------------------------------
section('Full races (all karts AI-driven)');
for (const def of TRACKS) {
  for (const seed of [1, 2]) {
    const w = createWorld({ trackDef: def, seed, playerIsAI: true });
    const counts = {};
    let steps = 0, bad = false, maxStill = 0;
    const still = new Array(6).fill(0);
    while (steps < 60 * 420 && !w.karts.every((k) => k.finished)) {
      stepWorld(w, null);
      for (const e of w.events) counts[e.type] = (counts[e.type] ?? 0) + 1;
      w.events.length = 0;
      steps++;
      w.karts.forEach((k, i) => {
        if (![k.x, k.y, k.z, k.speed, k.heading, k.raceDist].every(Number.isFinite)) bad = true;
        if (w.phase !== 'countdown' && !k.finished) { still[i] = Math.abs(k.speed) < 1.5 ? still[i] + 1 : 0; maxStill = Math.max(maxStill, still[i]); }
      });
    }
    const times = w.karts.map((k) => k.finishTime).sort((a, b) => a - b);
    // Lap 1 starts when a kart crosses the line just after GO, so the lap times sum to slightly less than the race time.
    const lapsOk = w.karts.every((k) => {
      const sum = k.lapTimes.reduce((a, b) => a + b, 0);
      return k.lapTimes.length === RACE.laps && sum <= k.finishTime + 1e-6 && sum > k.finishTime - 3;
    });
    const places = new Set(w.karts.map((k) => k.place));
    check(!bad && w.karts.every((k) => k.finished) && lapsOk && places.size === 6,
      `${def.name} seed ${seed}: all 6 finish ${RACE.laps} laps (${times[0].toFixed(1)}–${times[5].toFixed(1)} s), no NaN, unique places`);
    check(maxStill < 180, `${def.name} seed ${seed}: no kart stuck (longest stop ${(maxStill * DT).toFixed(1)} s)`);
    const sc = w.karts.reduce((a, k) => a + k.stats.shortcuts, 0);
    check((counts['item-use'] ?? 0) > 10 && (counts.hit ?? 0) > 0 && (counts['mini-turbo'] ?? 0) > 10 && sc > 0,
      `${def.name} seed ${seed}: ${counts['item-use']} items used, ${counts.hit} hits, ${counts['mini-turbo']} mini-turbos, ${sc} shortcuts, ${counts.lap ?? 0} lap events`);
  }
}

// --- Lap rules ----------------------------------------------------------------------------------
section('Lap counting');
{
  const w = racingWorld(TRACKS[0]);
  const k = w.karts[0];
  const L = w.track.length;
  // Reversing back over the line must not count a lap.
  placeKart(k, w.track, 5, 0); syncLapState(k, w.track, 1);
  const lap0 = k.lap;
  for (let d = 5; d > -30; d -= 1) { placeKart(k, w.track, (d + L) % L, 0); stepWorld(w, noInput); }
  for (let d = -30; d < 5; d += 1) { placeKart(k, w.track, (d + L) % L, 0); stepWorld(w, noInput); }
  check(k.lap === lap0, 'backing over the line and returning does not count a lap');
  // Teleporting ahead skips checkpoints, so it does not count either.
  placeKart(k, w.track, L * 0.5, 0); stepWorld(w, noInput);
  placeKart(k, w.track, L - 3, 0); stepWorld(w, noInput);
  placeKart(k, w.track, 4, 0); stepWorld(w, noInput);
  check(k.lap === lap0, 'skipping checkpoints never completes a lap');
}

// --- Static audit -------------------------------------------------------------------------------
section('Static audit of game/');
const files = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p); else files.push(p);
  }
})(join(ROOT, 'game'));
const total = files.reduce((a, f) => a + statSync(f).size, 0);
check(files.length < 993 && total < 48 * 1024 * 1024, `${files.length} files, ${(total / 1024).toFixed(0)} KiB`);
const URL_RE = /\bhttps?:\/\/|(?:["'(=]\s*)\/\/[a-z0-9-]+\.[a-z]/i;
const urlHits = files.filter((f) => /\.(js|html|css)$/.test(f) && URL_RE.test(readFileSync(f, 'utf8'))).map((f) => relative(ROOT, f));
check(urlHits.length === 0, `no http(s):// or protocol-relative URLs${urlHits.length ? ': ' + urlHits.join(', ') : ''}`);
const html = readFileSync(join(ROOT, 'game/index.html'), 'utf8');
const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((r) => !r.startsWith('data:') && !r.startsWith('#'));
check(refs.every((r) => files.includes(join(ROOT, 'game', r))), `index.html references resolve (${refs.join(', ')})`);
let importsOk = true;
for (const f of files.filter((f) => f.endsWith('.js'))) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/^\s*(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]/gm)) {
    if (!m[1].startsWith('.') || !files.includes(resolve(dirname(f), m[1]))) { importsOk = false; console.log('       bad import', relative(ROOT, f), m[1]); }
  }
}
check(importsOk, 'every module import is a relative path to a file in game/');
let parseOk = true;
for (const f of files.filter((f) => f.endsWith('.js'))) {
  // Importing parses and links the module graph; DOM-dependent modules may then throw at runtime
  // under Node (no window/document), which is fine — only syntax and link errors matter here.
  try { await import(pathToFileURL(f).href); } catch (e) {
    if (e instanceof SyntaxError) { parseOk = false; console.log('       parse error', relative(ROOT, f), e.message); }
  }
}
check(parseOk, 'every .js file parses as an ES module');
const banned = /\b(mario|luigi|koopa|yoshi|bowser|mushroom kingdom|blue shell|banana peel|rainbow road|star power)\b/i;
const bannedHits = files.filter((f) => banned.test(readFileSync(f, 'utf8'))).map((f) => relative(ROOT, f));
check(bannedHits.length === 0, 'no references to commercial kart-racing franchises');

console.log(`\n${passed} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
