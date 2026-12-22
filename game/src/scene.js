// Scene view: uploads a track's terrain, surfaces and scenery to the GPU once, then draws the live
// race each frame — karts, wheels, crates, hazards, gantry lamps, windmills, decals and particles.

import { createTerrain, buildHorizon } from './terrain.js';
import { buildTrackMeshes } from './track-meshes.js';
import { buildScenery } from './scenery.js';
import { buildKartBody, buildKartPlates, buildWheel, WHEELS, WHEEL_RADIUS } from './kart-model.js';
import { buildCrate, buildCrateCore, buildTar, buildBumper, buildBell, buildLamp, buildSails } from './prop-models.js';
import { MeshBuilder } from './mesh-builder.js';
import { FxBatch } from './renderer.js';
import { compose, multiply, hexColor } from './math3d.js';
import { ROSTER, GAME_TITLE, RACE } from './config.js';
import * as T from './textures.js';
import { kartPoint } from './effects.js';

export class SceneView {
  constructor(renderer) {
    this.r = renderer;
    const r = renderer;
    r.white = r.texture('white', T.whiteTexture());
    this.tex = {
      white: r.white,
      asphalt: r.texture('asphalt', T.asphaltTexture()),
      curb: r.texture('curb', T.curbTexture()),
      detail: r.texture('detail', T.terrainDetailTexture()),
      stone: r.texture('stone', T.stoneTexture()),
      checker: r.texture('checker', T.checkerTexture(12, 2)),
      'checker-tall': r.texture('checker-tall', T.checkerTexture(2, 12)),
      pad: r.texture('pad', T.boostPadTexture()),
      planks: r.texture('planks', T.plankTexture()),
      dirt: r.texture('dirt', T.dirtTexture()),
      hedge: r.texture('hedge', T.hedgeTexture()),
      crowd: r.texture('crowd', T.spectatorTexture()),
    };
    this.karts = ROSTER.map((racer) => ({
      body: r.mesh(buildKartBody(racer)),
      plateTex: r.texture(`plate${racer.number}`, T.plateTexture(racer.number, racer.body, racer.accent), { repeat: false }),
      color: hexColor(racer.body),
    }));
    this.plates = r.mesh(buildKartPlates());
    this.wheel = r.mesh(buildWheel());
    this.crate = r.mesh(buildCrate());
    this.crateCore = r.mesh(buildCrateCore());
    this.tar = r.mesh(buildTar());
    this.bumper = r.mesh(buildBumper());
    this.bell = r.mesh(buildBell());
    this.lamp = r.mesh(buildLamp());
    this.sails = r.mesh(buildSails());
    const shield = new MeshBuilder();
    shield.sphere(0, 0, 0, 1, 16, 10, [1, 0.85, 0.35, 1]);
    this.shield = r.mesh(shield);
    this.ground = new FxBatch(30000);
    this.alpha = new FxBatch(30000);
    this.add = new FxBatch(30000);
    this.static = [];
    this.trackId = null;
    this.m = new Float32Array(16);
    this.m2 = new Float32Array(16);
  }

  loadTrack(track) {
    if (this.trackId === track.id) return;
    for (const s of this.static) this.r.freeMesh(s.mesh);
    this.static = [];
    this.track = track;
    this.trackId = track.id;
    const def = track.def;
    this.terrain = createTerrain(track);
    const r = this.r;
    const bannerTex = r.texture(`banner:${def.id}`, T.bannerTexture(GAME_TITLE.toUpperCase(), `${def.name.toUpperCase()}  ·  ${RACE.laps} LAPS`), { repeat: false });
    const add = (item) => {
      let tex = this.tex[item.texture];
      if (item.texture === 'banner') tex = bannerTex;
      if (item.texture?.startsWith('sign:')) {
        const [, style, side] = item.texture.split(':');
        const label = { pier: 'PIER', ledge: 'LEDGE', hedge: 'HEDGE GAP' }[style] ?? 'SHORTCUT';
        tex = r.texture(item.texture + def.id, T.signTexture(label, Number(side)), { repeat: false });
      }
      if (!item.builder.count) return;
      this.static.push({ name: item.name, mesh: r.mesh(item.builder), tex, emissive: item.emissive ?? 0, scroll: item.scroll ?? 0, bob: item.bob ?? false, decal: ['start', 'marks', 'pads'].includes(item.name) });
    };
    add({ name: 'terrain', builder: this.terrain.buildMesh(), texture: 'detail' });
    add({ name: 'horizon', builder: buildHorizon(def.theme), texture: 'white' });
    for (const item of buildTrackMeshes(track, this.terrain)) add(item);
    const scenery = buildScenery(track, this.terrain);
    for (const item of scenery.items) add(item);
    this.dynamic = scenery.dynamic;
    const pal = def.palette;
    this.env = {
      sunDir: normalize([-0.32, 0.72, 0.62]),
      sunColor: [1.08, 0.98, 0.84].map((v, i) => v * (pal.sun[i] / [1, 0.93, 0.78][i] * 0.5 + 0.5)),
      skyTop: pal.skyTop,
      horizon: pal.skyHorizon,
      skyAmb: [0.5, 0.6, 0.74],
      groundAmb: [0.44, 0.38, 0.32],
      fogDensity: 1 / 1250,
    };
    this.water = { shallow: pal.water, deep: pal.deepWater };
  }

  /** Draw a full frame of `world` from `cam` (RaceCamera.compute result). */
  render(world, cam, particles, time, opts = {}) {
    const r = this.r;
    const env = this.env;
    r.begin(cam, env, time);
    const m = this.m;
    // Static world.
    for (const s of this.static) {
      const uv = s.scroll ? [0, (time * s.scroll) % 1] : s.bob ? [0, Math.sin(time * 11) > 0.3 ? 0.006 : 0] : undefined;
      r.draw(s.mesh, null, { tex: s.tex, emissive: s.emissive, uv, decal: s.decal, spec: s.name === 'road' ? 0.05 : 0.08 });
    }
    // Windmill sails.
    for (const s of this.dynamic.sails) {
      compose(m, s.x, s.y, s.z, s.yaw, 0, time * s.speed + s.phase);
      r.draw(this.sails, m, {});
    }
    // Gantry lamps.
    const lamps = this.lampState(world, time);
    this.ground.reset(); this.alpha.reset(); this.add.reset();
    const right = cam.right, up = cam.up;
    for (const l of this.dynamic.lamps) {
      const c = lamps[l.k];
      compose(m, l.x, l.y, l.z, 0, 0, 0, 1);
      r.draw(this.lamp, m, { tint: c ? [...c, 1] : [0.2, 0.2, 0.22, 1], emissive: c ? 1 : 0, spec: 0.5 });
      if (c) this.add.billboard(l.x, l.y, l.z, 1.6, [c[0], c[1], c[2], 0.85], 0, right, up);
    }

    // Karts.
    const deferred = [];
    for (const k of world.karts) {
      const blink = k.invulnTimer > 0 && Math.floor(time * 14) % 2 === 0;
      if (blink) { deferred.push(k); continue; }
      this.drawKart(k, 1, time);
    }

    // Item crates (core opaque, shell translucent later).
    const crates = [];
    for (const b of world.itemBoxes) {
      if (!b.active) continue;
      const y = b.y + 1.45 + Math.sin(time * 2.2 + b.phase) * 0.22;
      const yaw = time * 1.4 + b.phase;
      crates.push([b.x, y, b.z, yaw]);
      compose(m, b.x, y, b.z, -yaw * 1.6, 0, 0, 1);
      r.draw(this.crateCore, m, { emissive: 1, tint: [1, 0.95, 0.75, 1] });
      this.add.billboard(b.x, y, b.z, 2.1, [1, 0.85, 0.55, 0.35], 0, right, up);
      this.ground.ground(b.x, b.y + 0.08, b.z, 1.2, [0.05, 0.03, 0.08, 0.3], 5);
    }
    // Tar globs with warning rings.
    for (const h of world.hazards) {
      const pulse = 1 + Math.sin(time * 6 + h.id) * 0.04;
      compose(m, h.x, h.y + 0.05, h.z, h.id, 0, 0, pulse, 1, pulse);
      r.draw(this.tar, m, { spec: 0.9 });
      this.ground.ground(h.x, h.y + 0.07, h.z, 2.6 + Math.sin(time * 5) * 0.12, [1, 0.82, 0.1, 0.95], 4, time * 0.5);
    }
    // Brass bumpers.
    for (const p of world.projectiles) {
      compose(m, p.x, p.y + 0.78, p.z, p.heading, -p.spin, 0, 1);
      r.draw(this.bumper, m, { spec: 1, emissive: 0.15 });
      this.add.billboard(p.x, p.y + 0.8, p.z, 1.8, [1, 0.8, 0.3, 0.5], 0, right, up);
      this.ground.ground(p.x, p.y + 0.06, p.z, 0.9, [0.05, 0.03, 0.02, 0.45], 5);
    }
    // Storm bells.
    for (const b of world.bells) {
      const t = world.karts[b.target];
      compose(m, b.x, b.y, b.z, time * 0.8, Math.sin(time * 7) * 0.25, 0, 1.2);
      r.draw(this.bell, m, { spec: 1, emissive: 0.2 });
      this.add.billboard(b.x, b.y + 1, b.z, 3.2, [1, 0.85, 0.3, 0.45], 0, right, up);
      const p = Math.min(1, b.age / 1.7);
      this.ground.ground(t.x, t.y - t.hopY + 0.08, t.z, 4.2 - p * 1.6, [1, 0.3, 0.2, 0.95], 4, -time);
    }
    // Lock rings under targeted karts; rival pips; blob shadows; spin stars.
    const viewer = world.karts[opts.viewer ?? 0];
    for (const k of world.karts) {
      const gy = k.y - k.hopY + 0.06;
      const yaw = k.visualYaw + k.spinAngle;
      this.ground.ground(k.x, gy, k.z, 1.55, [0.02, 0.02, 0.05, 0.5 - Math.min(0.3, k.hopY * 0.1)], 5, yaw, 1.05);
      if (k.lockTimer > 0) {
        const s = 2.4 + Math.sin(time * 12) * 0.25;
        this.ground.ground(k.x, gy + 0.02, k.z, s, [1, 0.25, 0.2, 0.9], 3);
      }
      if (k.spinTimer > 0) {
        for (let i = 0; i < 3; i++) {
          const a = time * 9 + (i * Math.PI * 2) / 3;
          this.add.billboard(k.x + Math.cos(a) * 0.95, k.y + 1.95 + Math.sin(time * 6 + i) * 0.1, k.z + Math.sin(a) * 0.95, 0.42, [1, 0.88, 0.25, 1], 2, right, up, time * 3);
        }
      }
      if (k !== viewer && !opts.noPips) {
        const d = Math.hypot(k.x - cam.pos[0], k.z - cam.pos[2]);
        if (d < 90 && d > 6) this.add.billboard(k.x, k.y + 2.55, k.z, 0.34, [...this.karts[k.index].color.slice(0, 3), 0.95], 6, right, up);
      }
      if (k.drift.active && k.drift.tier > 0) {
        const tc = [[0, 0, 0], [0.3, 0.9, 1], [1, 0.66, 0.12], [1, 0.3, 0.75]][k.drift.tier];
        for (const s of [-1, 1]) {
          const p = kartPoint(k, -0.95, 0.25, s * 0.78);
          const flick = 0.75 + Math.sin(time * 50 + s * 2) * 0.25;
          this.add.billboard(p[0], p[1], p[2], (0.55 + k.drift.tier * 0.12) * flick, [tc[0], tc[1], tc[2], 0.95], 0, right, up);
          this.add.billboard(p[0], p[1], p[2], 0.22 * flick, [1, 1, 1, 0.9], 0, right, up);
        }
      }
      if (k.boostTimer > 0) {
        for (const s of [-1, 1]) {
          const p = kartPoint(k, -1.48, 0.6, s * 0.17);
          this.add.billboard(p[0], p[1], p[2], 0.55 + Math.sin(time * 40 + s) * 0.08, [1, 0.7, 0.3, 0.9], 0, right, up);
        }
      }
    }
    // Gale shockwaves.
    for (const w of world.shockwaves) {
      const a = Math.max(0, 1 - w.age / 0.9);
      this.ground.ground(w.x, w.y + 0.15, w.z, Math.max(0.5, w.radius), [0.2, 0.95, 0.9, a], 3);
      this.add.ground(w.x, w.y + 0.9, w.z, Math.max(0.5, w.radius * 0.92), [0.4, 1, 0.95, a * 0.6], 3);
    }
    // Skid marks.
    for (const s of particles.skids) {
      const fade = Math.min(1, (14 - s.age) / 4) * s.alpha;
      const c = [0.05, 0.04, 0.05, fade * 0.8];
      this.ground.quad([s.a[0] - s.nxa, s.a[1], s.a[2] - s.nza], [s.a[0] + s.nxa, s.a[1], s.a[2] + s.nza], [s.b[0] + s.nx, s.b[1], s.b[2] + s.nz], [s.b[0] - s.nx, s.b[1], s.b[2] - s.nz], c, 1);
    }
    // Particles.
    for (const p of particles.list) {
      const t = p.age / p.life;
      const size = p.size + (p.size1 - p.size) * t;
      const c = [p.c0[0] + (p.c1[0] - p.c0[0]) * t, p.c0[1] + (p.c1[1] - p.c0[1]) * t, p.c0[2] + (p.c1[2] - p.c0[2]) * t, p.c0[3] + (p.c1[3] - p.c0[3]) * t];
      (p.add ? this.add : this.alpha).billboard(p.x, p.y, p.z, size, c, p.shape, right, up, p.rot);
    }

    r.drawWater(this.water);
    r.drawFx(this.ground.data, this.ground.count, 'alpha', true);
    // Translucent: crate shells, blinking karts, shields.
    r.blend('alpha');
    for (const [x, y, z, yaw] of crates) {
      compose(m, x, y, z, yaw, 0, 0, 1);
      r.draw(this.crate, m, { alpha: 0.72, emissive: 0.45, spec: 1 });
    }
    for (const k of deferred) this.drawKart(k, 0.38, time);
    r.blend('add');
    for (const k of world.karts) {
      if (k.shieldTimer > 0) {
        compose(m, k.x, k.y + 0.8, k.z, time, 0, 0, 2.1, 1.6, 2.1);
        r.draw(this.shield, m, { alpha: 0.28 + Math.sin(time * 10) * 0.06, emissive: 1, tint: [1, 0.8, 0.3, 1] });
      }
    }
    r.blend(false);
    r.drawFx(this.alpha.data, this.alpha.count, 'alpha');
    r.drawFx(this.add.data, this.add.count, 'add');
  }

  drawKart(k, alpha, time) {
    const r = this.r;
    const m = this.m, w = this.m2;
    const kr = this.karts[k.index];
    const yaw = k.visualYaw + k.spinAngle;
    const pitch = (k.vy > 0 ? 0.06 : 0) + (k.spinTimer > 0 ? Math.sin(time * 20) * 0.05 : 0);
    compose(m, k.x, k.y, k.z, yaw, pitch, k.lean);
    const mat = { alpha, spec: 0.35, emissive: k.shieldTimer > 0 ? 0.15 : 0 };
    r.draw(kr.body, m, mat);
    r.draw(this.plates, m, { ...mat, tex: kr.plateTex, spec: 0.1 });
    const local = new Float32Array(16);
    for (const wh of WHEELS) {
      const steer = wh.front ? k.steer * 0.42 : 0;
      compose(local, wh.x, WHEEL_RADIUS, wh.z, steer, -k.wheelSpin, 0);
      multiply(w, m, local);
      r.draw(this.wheel, w, { alpha, spec: 0.2 });
    }
  }

  lampState(world, time) {
    const red = [1, 0.18, 0.12], amber = [1, 0.7, 0.1], green = [0.2, 1, 0.35];
    const out = [null, null, null, null, null];
    if (world.phase === 'countdown') {
      const c = world.countdown;
      const lit = c > 2 ? 1 : c > 1 ? 3 : 5;
      for (let i = 0; i < lit; i++) out[i] = c > 1 ? red : amber;
    } else if (world.phase === 'racing' && world.raceTime < 4) {
      out.fill(green);
    } else if (world.phase === 'finished') {
      if (Math.floor(time * 4) % 2) out.fill(green); else out.fill(null);
    }
    return out;
  }
}

function normalize(v) {
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
}
