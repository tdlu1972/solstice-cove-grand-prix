# Solstice Cove Grand Prix

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/tdlu1972/solstice-cove-grand-prix/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/tdlu1972/solstice-cove-grand-prix/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

Built for the [make.fun "Make the best kart racer game" bounty](https://make.fun/bounty/best-kart-racer-game-20261222-1600).

An original 3D arcade kart racer for the browser. Six karts, three seaside-to-canyon circuits with
real shortcuts, a three-tier drift with mini-turbos, and six comeback items. It is plain ES modules,
WebGL2, a Canvas2D HUD and a Web Audio synth. There is no build step, no libraries and no network
requests: every mesh, texture and sound is generated in code.

![Grid at GO](screenshots/1-grid.jpg)

## Features

- **Full race loop:** title screen with track cards and best times, a 3-2-1 countdown with a
  rocket start, 3 laps with ordered checkpoints (reversing or skipping sectors never counts),
  wrong-way warning, a finish camera with confetti, and a standings table with race time, best
  lap, drift boosts and hits.
- **Drifting:** hold drift while steering to hop into a slide. Sparks charge from cyan to amber to
  magenta-gold. Release to get a mini-turbo whose length depends on the tier. Steering into the
  bend charges faster, so tight lines pay.
- **Items with comeback odds:** prism crates roll by position. Leaders get defence, the pack gets
  attack items, and the back gets the big equalisers.
- **Hits spin exactly once:** a hit spins the kart for 0.85 s, then 1.6 s of invulnerability
  stops chained hits.
- **Five AI rivals:** they follow racing lines, wander between lanes, drift corners, seek crates,
  dodge tar, take shortcuts on some laps, use items tactically and recover from walls. A gentle
  rubber band keeps the pack close.
- **Readable HUD:** position badge, lap and timer with best lap, live standings, item slot with
  roulette, a minimap that draws the shortcut dashed, and a km/h speedometer with a drift-tier arc.
- **Feel:** chase camera with boost FOV kick and shake, speed lines, skid marks, boost flames,
  scrolling boost pads, kart lean and wheel spin, and synthesised engine, drift, item and crowd
  sounds.

## Tracks

| Circuit | Theme | Shortcut |
| --- | --- | --- |
| **Citrus Quay** | Harbour town, lighthouse island, beaches and boats | **Timber Pier**: a plank pier across the bay that cuts the harbour hairpin |
| **Saffron Switchbacks** | Desert canyon with mesas, a gorge bridge and hairpins | **Dusty Ledge**: a narrow canyon ledge through a rock arch, ending in a ramp jump |
| **Pinwheel Orchard** | Orchards, windmills, a lake, an aqueduct and lanterns | **Hedge Gap**: a gap in the hedge row, with a speed ramp |

## Items

| Item | Effect | Who gets it |
| --- | --- | --- |
| Turbo Canister | One strong speed boost | Mostly the front |
| Triple Surge | Three boosts, one per press | Middle and back |
| Tar Glob | Drops a tar puddle behind you that spins whoever hits it | Front |
| Brass Bumper | A homing bumper that follows the track to the kart ahead | Middle and back |
| Gale Ring | A shockwave that spins nearby karts and clears hazards | Front and middle |
| Storm Bell | Strikes the race leader and gives you a short shield and boost | Back only |

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Accelerate / brake | W / S or ↑ / ↓ | GAS / BRAKE buttons |
| Steer | A / D or ← / → | ◀ / ▶ buttons |
| Drift (hold) | Space or Shift | DRIFT button |
| Use item | E, Enter, X or F | ITEM button |
| Pause | P or Esc | — |
| Restart race | R | — |
| Mute / music | M / N | — |

Gamepads work too: the left stick or d-pad steers, A or RT accelerates, B or LT brakes, the bumpers
drift, X or Y uses an item and Start pauses. On the title screen, Enter or E starts the race on the selected track.

## Run it

```sh
node serve.ts            # then open http://localhost:8080
```

Any static file server works. `game/index.html` loads only local files.

## Test it

```sh
node tests/verify.mjs               # simulation + static checks (Node 22, no dependencies)
node tools/play-and-capture.mjs     # headless Chrome: renders screenshots/ and play-tests the game
```

`tests/verify.mjs` checks:

- spline validity and shortcut geometry;
- determinism;
- drift tiers;
- the single-spin rule;
- item odds;
- lap counting;
- full AI races on every track (no NaN, no stuck karts);
- a static audit of `game/` (no remote URLs, imports resolve, modules parse).

`tools/play-and-capture.mjs` renders the four screenshots listed in `shots.json` through
`game/index.html?shot=<name>&seed=1`. It then plays the normal page with the keyboard and fails on
any console error, page exception, failed request or request leaving the local server.

## Layout

```
game/index.html, style.css   page shell, title / pause / finish overlays, touch controls
game/src/config.js           tuning: race, physics, drift, boosts, hits, items, roster
game/src/tracks.js           the three circuit definitions
game/src/track-geometry.js   splines, racing line, checkpoints, shortcuts, kart-to-track projection
game/src/physics.js          kart physics, drift tiers, hits, walls, ramps
game/src/items.js            crates, roulette odds and item behaviour
game/src/ai-drivers.js       rival drivers
game/src/race-rules.js       laps, checkpoints, ranking, standings
game/src/world.js            race state and the fixed 60 Hz step
game/src/renderer.js …       WebGL2 renderer, meshes, procedural textures, terrain, scenery, effects
game/src/hud.js, ui.js       Canvas2D HUD and DOM overlays
game/src/audio.js            Web Audio synthesiser
game/src/shots.js            deterministic screenshot staging (?shot=)
tools/                       headless Chrome driver and capture/play-test script
tests/verify.mjs             headless test suite
```

## License

MIT. See `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=psm22q7h&utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
