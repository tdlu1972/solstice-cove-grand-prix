// Track surface meshes: asphalt ribbon, coral/cream rumble curbs, shoulders, stone walls with gaps at
// the shortcut mouths, the shortcut deck (pier / ledge / hedge path), ramp, bridge, start line,
// painted grid boxes, chevron boost pads and shortcut signposts.

import { MeshBuilder } from './mesh-builder.js';
import { mainLimit, shortcutLimit } from './track-geometry.js';
import { hexColor, shade } from './math3d.js';
import { GRID_ORDER, gridSlot } from './world.js';

const edge = (s, lat, dy = 0) => [s.x + s.nx * lat, s.y + dy, s.z + s.nz * lat];

function insideShortcut(track, x, z, extra = 1.5) {
  const sc = track.shortcut;
  if (!sc) return false;
  const l = sc.locate(x, z);
  if ((l.i <= 0 && l.u <= 0) || (l.i >= sc.samples.length - 2 && l.u >= 1)) return false;
  return Math.abs(l.lat) < shortcutLimit(sc.width, l.d, sc.length) + extra;
}

/** Split a closed sample loop into runs where `ok(i)` holds; returns arrays of indices. */
function runs(n, ok, closed = true) {
  const flags = Array.from({ length: n }, (_, i) => ok(i));
  const out = [];
  if (closed && flags.every(Boolean)) return [[...Array(n + 1).keys()].map((i) => i % n)];
  let start = closed ? flags.indexOf(false) : 0;
  if (start < 0) start = 0;
  let cur = [];
  for (let k = 0; k <= n; k++) {
    const i = closed ? (start + k) % n : k;
    if (!closed && k === n) break;
    if (flags[i]) cur.push(i);
    else if (cur.length) { out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out.filter((r) => r.length > 1);
}

export function buildTrackMeshes(track, terrain) {
  const S = track.samples;
  const n = S.length;
  const def = track.def;
  const pal = def.palette;
  const loop = [...S, S[0]];
  const items = [];

  // Asphalt.
  const road = new MeshBuilder();
  road.ribbon(loop.map((s) => edge(s, -s.w / 2)), loop.map((s) => edge(s, s.w / 2)), [1, 1, 1, 1], 1 / 22);
  items.push({ name: 'road', builder: road, texture: 'asphalt' });

  // Rumble curbs on every edge.
  const curbs = new MeshBuilder();
  for (const side of [-1, 1]) {
    const a = loop.map((s) => edge(s, side * (s.w / 2 - 0.25), 0.03));
    const b = loop.map((s) => edge(s, side * (s.w / 2 + 1.6), 0.14));
    if (side < 0) curbs.ribbon(b, a, [1, 1, 1, 1], 1 / 6); else curbs.ribbon(a, b, [1, 1, 1, 1], 1 / 6);
  }
  items.push({ name: 'curbs', builder: curbs, texture: 'curb' });

  // Shoulders out to the walls.
  const shoulders = new MeshBuilder();
  const grassC = [...pal.grass, 1];
  const sandC = [...pal.sand, 1];
  const shoulderColor = (s, side) => {
    if (s.gorge > 0.5) return [0.86, 0.72, 0.56, 1];
    const sea = side < 0 ? s.seaL : s.seaR;
    if (def.theme === 'canyon') return [0.9, 0.7, 0.48, 1];
    if (sea > 0.4) return sandC;
    return shade(grassC, 1.08);
  };
  for (const side of [-1, 1]) {
    const a = loop.map((s) => edge(s, side * (s.w / 2 + 1.5), 0.02));
    const b = loop.map((s) => edge(s, side * (mainLimit(s.w) + 2.2), -0.05));
    const fn = (i) => shoulderColor(loop[i], side);
    if (side < 0) shoulders.ribbon(b, a, null, 1 / 9, [0, 1], fn); else shoulders.ribbon(a, b, null, 1 / 9, [0, 1], fn);
  }
  items.push({ name: 'shoulders', builder: shoulders, texture: 'detail' });

  // Stone walls, open where the shortcut leaves and rejoins.
  const walls = new MeshBuilder();
  const caps = new MeshBuilder();
  const wallC = [...pal.wall, 1];
  const capC = [1, 0.95, 0.85, 1];
  for (const side of [-1, 1]) {
    const lat = (s) => side * (mainLimit(s.w) + 1.15);
    const ok = (i) => { const p = edge(S[i], lat(S[i])); return !insideShortcut(track, p[0], p[2], 2.5); };
    for (const run of runs(n, ok)) {
      const pts = run.map((i) => S[i]);
      const inner = pts.map((s) => edge(s, lat(s) - side * 0.45, -0.4));
      const innerTop = pts.map((s) => edge(s, lat(s) - side * 0.45, 1.05));
      const outer = pts.map((s) => edge(s, lat(s) + side * 0.45, -1.2));
      const outerTop = pts.map((s) => edge(s, lat(s) + side * 0.45, 1.05));
      walls.ribbon(inner, innerTop, wallC, 1 / 4, [0, 0.5]);
      walls.ribbon(outerTop, outer, shade(wallC, 0.9), 1 / 4, [0, 0.5]);
      const capIn = pts.map((s) => edge(s, lat(s) - side * 0.55, 1.05));
      const capOut = pts.map((s) => edge(s, lat(s) + side * 0.55, 1.05));
      const capInTop = pts.map((s) => edge(s, lat(s) - side * 0.55, 1.3));
      const capOutTop = pts.map((s) => edge(s, lat(s) + side * 0.55, 1.3));
      caps.ribbon(capInTop, capOutTop, capC);
      caps.ribbon(capIn, capInTop, capC);
      caps.ribbon(capOutTop, capOut, capC);
    }
  }
  items.push({ name: 'walls', builder: walls, texture: 'stone' });

  // Start/finish checkered band.
  const start = new MeshBuilder();
  {
    const a = track.pointAt(-1.6), b = track.pointAt(1.6);
    start.face(edge(a, -a.w / 2, 0.05), edge(a, a.w / 2, 0.05), edge(b, b.w / 2, 0.05), edge(b, -b.w / 2, 0.05), [1, 1, 1, 1], [0, 0, 1, 1]);
  }
  items.push({ name: 'start', builder: start, texture: 'checker' });

  // Painted grid boxes.
  const marks = new MeshBuilder();
  const white = [0.98, 0.97, 0.94, 1];
  for (let slot = 0; slot < GRID_ORDER.length; slot++) {
    const g = gridSlot(track, slot);
    const quad = (d0, d1, l0, l1) => {
      const a = track.pointAt(g.d + d0), b = track.pointAt(g.d + d1);
      marks.face(edge(a, g.lateral + l0, 0.045), edge(a, g.lateral + l1, 0.045), edge(b, g.lateral + l1, 0.045), edge(b, g.lateral + l0, 0.045), white);
    };
    quad(1.9, 2.3, -1.7, 1.7);
    quad(-1.4, 2.3, -1.7, -1.35);
    quad(-1.4, 2.3, 1.35, 1.7);
  }
  // Pit-wall style lane arrows on the start straight.
  caps.identity();
  items.push({ name: 'marks', builder: marks, texture: 'white' });

  // Chevron boost pads (scrolling).
  const pads = new MeshBuilder();
  for (const p of track.boostPads) {
    const path = p.onShortcut ? track.shortcut : track;
    const steps = 6;
    const left = [], right = [];
    for (let k = 0; k <= steps; k++) {
      const s = path.pointAt(p.d - p.length / 2 + (p.length * k) / steps);
      left.push(edge(s, p.lateral - p.width / 2, p.onShortcut ? 0.08 : 0.06));
      right.push(edge(s, p.lateral + p.width / 2, p.onShortcut ? 0.08 : 0.06));
    }
    pads.ribbon(left, right, [1, 1, 1, 1], 1 / 4.2);
  }
  items.push({ name: 'pads', builder: pads, texture: 'pad', scroll: -1.6, emissive: 0.55 });

  // Shortcut.
  const rails = new MeshBuilder();
  if (track.shortcut) buildShortcut(track, items, rails, terrain);

  // Bridge structure under gorge sections.
  if (S.some((s) => s.gorge > 0.5)) {
    const bridge = new MeshBuilder();
    const ids = [];
    for (let i = 0; i < n; i++) if (S[i].gorge > 0.5) ids.push(i);
    const pts = ids.map((i) => S[i]);
    const L = (s) => mainLimit(s.w) + 1.7;
    bridge.ribbon(pts.map((s) => edge(s, -L(s), -0.1)), pts.map((s) => edge(s, -L(s), -2.6)), wallC, 1 / 4);
    bridge.ribbon(pts.map((s) => edge(s, L(s), -2.6)), pts.map((s) => edge(s, L(s), -0.1)), wallC, 1 / 4);
    bridge.ribbon(pts.map((s) => edge(s, -L(s), -2.6)), pts.map((s) => edge(s, L(s), -2.6)), shade(wallC, 0.7), 1 / 4);
    for (let k = 0; k < pts.length; k += 12) {
      const s = pts[k];
      for (const lat of [-L(s) + 2.5, 0, L(s) - 2.5]) {
        const c = edge(s, lat);
        const top = s.y - 2.6;
        bridge.transform(c[0], 0, c[2], Math.atan2(s.tz, s.tx));
        bridge.box(0, (top - 6) / 2, 0, 4.5, top + 6, 3.2, wallC, { topX: 0.8, topZ: 0.8 });
        bridge.identity();
      }
    }
    items.push({ name: 'bridge', builder: bridge, texture: 'stone' });
  }

  items.push({ name: 'caps', builder: caps, texture: 'white' });
  items.push({ name: 'rails', builder: rails, texture: 'white' });
  return items;
}

function buildShortcut(track, items, rails, terrain) {
  const sc = track.shortcut;
  const SS = sc.samples;
  const style = sc.style;
  const onMain = (s, pad = 1.6) => {
    const m = track.locateMain(s.x, s.z);
    return Math.abs(m.lat) < m.w / 2 + pad;
  };
  // Deck from where it leaves the curbs.
  const deckIdx = [];
  SS.forEach((s, i) => { if (!onMain(s, 0.2)) deckIdx.push(i); });
  if (deckIdx.length > 1) {
    const first = Math.max(0, deckIdx[0] - 3), last = Math.min(SS.length - 1, deckIdx[deckIdx.length - 1] + 3);
    const pts = SS.slice(first, last + 1);
    const deck = new MeshBuilder();
    const dy = style === 'pier' ? 0.06 : 0.03;
    const tone = style === 'hedge' ? [0.85, 0.82, 0.62, 1] : [1, 1, 1, 1];
    deck.ribbon(pts.map((s) => edge(s, -sc.width / 2 - 0.4, dy)), pts.map((s) => edge(s, sc.width / 2 + 0.4, dy)), tone, 1 / 6);
    // Ramp kicker just before the jump point.
    const rampLen = 5;
    const r0 = sc.pointAt(sc.rampD - rampLen), r1 = sc.pointAt(sc.rampD);
    const hw = sc.width / 2;
    deck.face(edge(r0, -hw, dy + 0.02), edge(r0, hw, dy + 0.02), edge(r1, hw, 0.75), edge(r1, -hw, 0.75), shade(tone, 1.1), [0, 0, 1, 1]);
    deck.face(edge(r1, -hw, 0.75), edge(r1, hw, 0.75), edge(r1, hw, dy), edge(r1, -hw, dy), shade(tone, 0.6));
    items.push({ name: 'deck', builder: deck, texture: style === 'pier' ? 'planks' : 'dirt' });
  }

  // Side barriers where the shortcut is outside the main corridor.
  const wood = [0.55, 0.36, 0.2, 1], woodDark = [0.38, 0.24, 0.13, 1];
  const rock = [...track.def.palette.rock, 1];
  const hedges = new MeshBuilder();
  for (const side of [-1, 1]) {
    const lat = (s, i) => side * (shortcutLimit(sc.width, i * sc.step, sc.length) + 1.0);
    const ok = (i) => {
      const s = SS[i];
      const p = edge(s, lat(s, i));
      const m = track.locateMain(p[0], p[2]);
      return Math.abs(m.lat) > mainLimit(m.w) + 1.5;
    };
    for (const run of runs(SS.length, ok, false)) {
      if (style === 'pier') {
        const top = run.map((i) => edge(SS[i], lat(SS[i], i), 1.15));
        const top2 = run.map((i) => edge(SS[i], lat(SS[i], i), 1.4));
        const mid = run.map((i) => edge(SS[i], lat(SS[i], i), 0.55));
        const mid2 = run.map((i) => edge(SS[i], lat(SS[i], i), 0.75));
        rails.ribbon(top, top2, [0.98, 0.95, 0.88, 1]);
        rails.ribbon(mid, mid2, wood);
        run.forEach((i, k) => {
          if (k % 2) return;
          const p = edge(SS[i], lat(SS[i], i));
          rails.box(p[0], p[1] + 0.7, p[2], 0.3, 1.5, 0.3, woodDark);
        });
      } else if (style === 'ledge') {
        run.forEach((i, k) => {
          if (k % 2) return;
          const s = SS[i];
          const p = edge(s, lat(s, i) + side * 0.6);
          const h = 1.4 + ((i * 37) % 7) * 0.25;
          rails.transform(p[0], p[1], p[2], Math.atan2(s.tz, s.tx) + i, 0, 0);
          rails.box(0, h / 2 - 0.3, 0, 2.6, h, 2.2, shade(rock, 0.9 + ((i * 13) % 5) * 0.05), { topX: 0.7, topZ: 0.6 });
          rails.identity();
        });
      } else {
        const lo = run.map((i) => edge(SS[i], lat(SS[i], i), -0.2));
        const hi = run.map((i) => edge(SS[i], lat(SS[i], i), 1.7));
        const lo2 = run.map((i) => edge(SS[i], lat(SS[i], i) + side * 1.4, -0.2));
        const hi2 = run.map((i) => edge(SS[i], lat(SS[i], i) + side * 1.4, 1.7));
        hedges.ribbon(lo, hi, [1, 1, 1, 1], 1 / 3);
        hedges.ribbon(hi, hi2, [1.1, 1.1, 1.05, 1], 1 / 3);
        hedges.ribbon(hi2, lo2, [0.85, 0.85, 0.85, 1], 1 / 3);
      }
    }
  }
  if (style === 'hedge') items.push({ name: 'hedges', builder: hedges, texture: 'hedge' });

  // Pier pilings into the water.
  if (style === 'pier') {
    for (let i = 0; i < SS.length; i += 3) {
      const s = SS[i];
      if (onMain(s, 4)) continue;
      for (const side of [-1, 1]) {
        const p = edge(s, side * (sc.width / 2 + 0.2));
        rails.cylinder(p[0], -3, p[2], 0.32, 0.32, s.y + 2.9, 6, woodDark, { capTop: false });
      }
      const a = edge(s, -sc.width / 2 - 0.4, -0.15), b = edge(s, sc.width / 2 + 0.4, -0.15);
      rails.box((a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2, 0.5, 0.35, 0.5, woodDark);
    }
  }

  // Signposts at the mouth.
  const branch = sc.pointAt(26);
  const m = track.locateMain(branch.x, branch.z);
  const side = Math.sign(m.lat) || 1;
  const before = track.pointAt(sc.entryD - 30);
  const sp = edge(before, side * (mainLimit(before.w) + 0.6));
  const sign = new MeshBuilder();
  const yaw = Math.atan2(before.tz, before.tx);
  sign.transform(sp[0], terrain.heightAt(sp[0], sp[2]) > sp[1] ? sp[1] : sp[1], sp[2], yaw);
  sign.face([-0.05, 2.0, -2.6], [-0.05, 2.0, 2.6], [-0.05, 4.6, 2.6], [-0.05, 4.6, -2.6], [1, 1, 1, 1], [0, 1, 1, 0]);
  sign.identity();
  items.push({ name: 'sign', builder: sign, texture: `sign:${sc.style}:${side}`, emissive: 0.25 });
  rails.transform(sp[0], sp[1], sp[2], yaw);
  rails.box(0.1, 1.2, -2.2, 0.25, 2.6, 0.25, [0.2, 0.2, 0.25, 1]);
  rails.box(0.1, 1.2, 2.2, 0.25, 2.6, 0.25, [0.2, 0.2, 0.25, 1]);
  rails.identity();
}
