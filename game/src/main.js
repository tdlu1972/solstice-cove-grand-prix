// Game shell: boots the renderer and modules, runs the title demo, countdown, race and finish
// states on a fixed 60 Hz simulation step, and routes events to effects, HUD and audio.

import { TRACKS } from './tracks.js';
import { RACE } from './config.js';
import { createWorld, stepWorld } from './world.js';
import { buildStandings } from './race-rules.js';
import { Renderer } from './renderer.js';
import { SceneView } from './scene.js';
import { RaceCamera, finishCamera } from './camera.js';
import { Particles } from './particles.js';
import { Effects } from './effects.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { Ui } from './ui.js';
import { runShot } from './shots.js';

const STORE = 'solstice-cove-gp';

export class Game {
  constructor() {
    this.params = new URLSearchParams(location.search);
    this.shot = this.params.get('shot');
    this.view = document.getElementById('view');
    this.renderer = new Renderer(this.view, { preserve: !!this.shot });
    this.scene = new SceneView(this.renderer);
    this.camera = new RaceCamera();
    this.particles = new Particles();
    this.effects = new Effects(this.particles, this.camera);
    this.hud = new Hud(document.getElementById('hud'));
    this.input = new Input();
    this.audio = new AudioEngine();
    this.save = this.load();
    this.trackIndex = Math.max(0, TRACKS.findIndex((t) => t.id === this.save.track));
    this.viewer = 0;
    this.time = 0;
    this.acc = 0;
    this.mode = 'title';
    this.demoKart = 1;
    this.ui = new Ui({
      race: () => this.startRace(),
      resume: () => this.setPaused(false),
      title: () => this.startDemo(),
      music: () => this.audio.toggleMusic(),
      select: (i) => this.selectTrack(i),
    });
    this.input.onAnyGesture = () => this.audio.unlock();
    this.input.bindTouch(document.getElementById('touch'));
    if (matchMedia('(pointer: coarse)').matches) this.ui.setTouch(true);
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  load() {
    try { return JSON.parse(localStorage.getItem(STORE)) ?? { best: {} }; } catch { return { best: {} }; }
  }
  persist() {
    try { localStorage.setItem(STORE, JSON.stringify(this.save)); } catch { /* storage unavailable */ }
  }

  resize() {
    const w = this.shot ? 1280 : Math.floor(innerWidth * Math.min(devicePixelRatio || 1, 2));
    const h = this.shot ? 720 : Math.floor(innerHeight * Math.min(devicePixelRatio || 1, 2));
    this.renderer.resize(w, h);
    this.hud.resize(w, h);
  }

  get trackDef() { return TRACKS[this.trackIndex]; }

  newWorld(opts) {
    const world = createWorld({ trackDef: this.trackDef, ...opts });
    this.scene.loadTrack(world.track);
    this.effects.reset();
    this.hud.reset();
    this.acc = 0;
    return world;
  }

  selectTrack(i) {
    this.trackIndex = i;
    this.save.track = TRACKS[i].id;
    this.persist();
    this.startDemo();
  }

  startDemo() {
    this.world = this.newWorld({ seed: 1 + Math.floor(Math.random() * 9999), playerIsAI: true });
    this.world.countdown = 0.01;
    this.mode = 'title';
    this.demoKart = 1 + Math.floor(Math.random() * 5);
    this.demoTimer = 0;
    this.ui.show('title');
    this.ui.selectCard(this.trackIndex, this.save.best);
    this.ui.syncTouch(false);
  }

  startRace() {
    this.audio.unlock();
    this.world = this.newWorld({ seed: 1 + (Date.now() % 99991) });
    this.mode = 'race';
    this.finishTimer = 0;
    this.ui.show(null);
    this.ui.syncTouch(true);
    this.camera.updateIntro(this.world.karts[0], 0);
  }

  setPaused(p) {
    if (p && this.mode === 'race') { this.mode = 'paused'; this.ui.show('pause'); }
    else if (!p && this.mode === 'paused') { this.mode = 'race'; this.ui.show(null); }
  }

  /** Process world events through effects, HUD and audio. */
  drainEvents(silent = false) {
    const w = this.world;
    for (const e of w.events) {
      this.effects.onEvent(e, w, this.viewer);
      this.hud.onEvent(e, w, this.viewer);
      if (!silent) this.audio.onEvent(e, this.viewer);
    }
    w.events.length = 0;
  }

  /** One fixed simulation step with the given player input (or the AI in title mode). */
  tick(input) {
    stepWorld(this.world, input, RACE.fixedDt);
    this.drainEvents(!!this.shot);
    this.effects.update(this.world, RACE.fixedDt, this.viewer);
    this.particles.update(RACE.fixedDt);
    this.time += RACE.fixedDt;
  }

  updateCamera(dt) {
    const w = this.world;
    const me = w.karts[this.viewer];
    if (this.mode === 'title') {
      this.demoTimer += dt;
      if (this.demoTimer > 9) { this.demoTimer = 0; this.demoKart = (this.demoKart % 5) + 1; }
      const k = w.karts[this.demoKart];
      this.camera.orbit([k.x, k.y, k.z], 9.5, 3.4, k.heading + Math.PI + Math.sin(this.time * 0.25) * 0.9, 1.1);
      this.camera.fov = 58;
    } else if (w.phase === 'countdown') {
      this.camera.updateIntro(me, Math.min(1, Math.max(0, 1 - (w.countdown - 0.4) / (RACE.countdownSeconds - 0.4))));
      this.camera.yaw = me.heading;
    } else if (this.mode === 'finished') {
      finishCamera(this.camera, me, this.finishTimer);
    } else {
      this.camera.updateChase(me, dt);
    }
  }

  frame(dt) {
    const w = this.world;
    for (const a of this.input.actions()) {
      if (a === 'pause') { if (this.mode === 'race') this.setPaused(true); else if (this.mode === 'paused') this.setPaused(false); }
      else if (a === 'restart' && this.mode !== 'title') this.startRace();
      else if (a === 'mute') this.audio.toggleMute();
      else if (a === 'music') this.audio.toggleMusic();
      else if (a === 'item') { if (this.mode === 'title') this.startRace(); else this.itemQueued = true; }
    }
    if (this.mode !== 'paused') {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= RACE.fixedDt && steps < 6) {
        const input = this.mode === 'title' ? null : this.input.state();
        if (input && this.itemQueued) { input.useItem = true; this.itemQueued = false; }
        this.tick(input);
        this.acc -= RACE.fixedDt;
        steps++;
      }
      if (steps === 6) this.acc = 0;
    }
    if (this.mode === 'race' && w.phase === 'finished') {
      this.mode = 'finished';
      this.finishTimer = 0;
      this.finishShown = false;
    }
    if (this.mode === 'finished') {
      this.finishTimer += dt;
      if (!this.finishShown && this.finishTimer > 1.6) {
        this.finishShown = true;
        const st = buildStandings(w);
        const me = w.karts[this.viewer];
        const best = this.save.best[this.trackDef.id];
        if (!best || me.finishTime < best) { this.save.best[this.trackDef.id] = me.finishTime; this.persist(); }
        this.ui.showFinish(w, st);
        this.ui.syncTouch(false);
      }
    }
    this.updateCamera(dt);
    this.render(dt);
    this.audio.update(w.karts[this.viewer], this.mode === 'race' || this.mode === 'finished');
  }

  render(dt) {
    const cam = this.camera.compute(this.view.width / this.view.height, dt);
    this.scene.render(this.world, cam, this.particles, this.time, { viewer: this.viewer, noPips: this.mode === 'title' });
    this.hud.draw(this.world, this.viewer, dt, { hidden: this.mode === 'title', banner: this.mode !== 'finished', results: this.mode === 'finished' && this.finishShown });
  }

  run() {
    this.startDemo();
    let last = performance.now();
    const loop = (t) => {
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      this.frame(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}

try {
  const game = new Game();
  window.__game = game;
  if (game.shot) runShot(game, game.shot, Number(game.params.get('seed') ?? 1));
  else game.run();
} catch (err) {
  const el = document.getElementById('error');
  el.textContent = `Solstice Cove Grand Prix could not start: ${err.message}`;
  el.classList.remove('hidden');
  console.error(err);
}
