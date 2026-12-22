// Turns a track definition into sampled splines: the closed main loop, the open shortcut, racing line,
// corner speeds, checkpoints, and fast point-to-track projection used by physics, AI, laps and meshes.

import { RACE } from './config.js';

const STEP = 2; // metres between samples

/** Centripetal Catmull-Rom on n-dimensional points. */
function catmull(p0, p1, p2, p3, t) {
  const d = (a, b) => Math.max(1e-3, Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5));
  const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const tt = t1 + (t2 - t1) * t;
  const out = [];
  for (let k = 0; k < p1.length; k++) {
    const a1 = ((t1 - tt) * p0[k] + (tt - t0) * p1[k]) / (t1 - t0);
    const a2 = ((t2 - tt) * p1[k] + (tt - t1) * p2[k]) / (t2 - t1);
    const a3 = ((t3 - tt) * p2[k] + (tt - t2) * p3[k]) / (t3 - t2);
    const b1 = ((t2 - tt) * a1 + (tt - t0) * a2) / (t2 - t0);
    const b2 = ((t3 - tt) * a2 + (tt - t1) * a3) / (t3 - t1);
    out.push(((t2 - tt) * b1 + (tt - t1) * b2) / (t2 - t1));
  }
  return out;
}

/** Densely trace a spline through `pts` ([x,z,y,w]); returns polyline and the arc length at each control point. */
function traceSpline(pts, closed) {
  const n = pts.length;
  const dense = [];
  const knotLen = [];
  let len = 0;
  const segs = closed ? n : n - 3;
  for (let s = 0; s < segs; s++) {
    const i = closed ? s : s + 1;
    const g = (k) => pts[closed ? (k + n) % n : k];
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    knotLen.push(len);
    const sub = 48;
    for (let j = 0; j < sub; j++) {
      const p = catmull(p0, p1, p2, p3, j / sub);
      if (dense.length) {
        const q = dense[dense.length - 1];
        len += Math.hypot(p[0] - q[0], p[1] - q[1]);
      }
      p.push(len);
      dense.push(p);
    }
  }
  const last = closed ? pts[0] : pts[n - 2];
  const q = dense[dense.length - 1];
  len += Math.hypot(last[0] - q[0], last[1] - q[1]);
  if (!closed) { const e = [...last]; e.push(len); dense.push(e); knotLen.push(len); }
  return { dense, length: len, knotLen };
}

/** Resample a dense polyline at uniform STEP spacing into rich samples. */
function resample(trace, closed) {
  const { dense, length } = trace;
  const count = closed ? Math.round(length / STEP) : Math.max(2, Math.round(length / STEP) + 1);
  const step = closed ? length / count : length / (count - 1);
  const samples = [];
  let j = 0;
  for (let i = 0; i < count; i++) {
    const d = i * step;
    while (j < dense.length - 2 && dense[j + 1][4] < d) j++;
    const a = dense[j], b = dense[Math.min(j + 1, dense.length - 1)];
    const span = b[4] - a[4];
    const u = span > 1e-6 ? Math.min(1, Math.max(0, (d - a[4]) / span)) : 0;
    samples.push({
      x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u,
      y: a[2] + (b[2] - a[2]) * u, w: a[3] + (b[3] - a[3]) * u,
      d, tx: 0, tz: 0, nx: 0, nz: 0, curv: 0, line: 0, speed: 0, seaL: 0, seaR: 0, gorge: 0, bank: 0,
    });
  }
  const n = samples.length;
  for (let i = 0; i < n; i++) {
    const prev = samples[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const next = samples[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    let tx = next.x - prev.x, tz = next.z - prev.z;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
    const s = samples[i];
    s.tx = tx; s.tz = tz;
    s.nx = -tz; s.nz = tx; // right-hand side
  }
  for (let i = 0; i < n; i++) {
    const a = samples[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const b = samples[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    let da = Math.atan2(b.tz, b.tx) - Math.atan2(a.tz, a.tx);
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    samples[i].curv = da / (2 * step);
  }
  return { samples, step, length };
}

function smoothArray(arr, radius, closed) {
  const n = arr.length;
  const out = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    let sum = 0, cnt = 0;
    for (let k = -radius; k <= radius; k++) {
      let j = i + k;
      if (closed) j = (j + n) % n; else if (j < 0 || j >= n) continue;
      sum += arr[j]; cnt++;
    }
    out[i] = sum / cnt;
  }
  return out;
}

function nearestOnPolyline(samples, closed, x, z, lo, hi) {
  const n = samples.length;
  let best = Infinity, bi = 0, bu = 0;
  for (let k = lo; k <= hi; k++) {
    let i = k;
    if (closed) i = ((k % n) + n) % n; else if (i < 0 || i >= n - 1) continue;
    const a = samples[i], b = samples[closed ? (i + 1) % n : i + 1];
    const ex = b.x - a.x, ez = b.z - a.z;
    const el = ex * ex + ez * ez || 1;
    let u = ((x - a.x) * ex + (z - a.z) * ez) / el;
    u = Math.max(0, Math.min(1, u));
    const px = a.x + ex * u, pz = a.z + ez * u;
    const dd = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (dd < best) { best = dd; bi = i; bu = u; }
  }
  return { i: bi, u: bu, dist2: best };
}

function locateOn(path, closed, x, z, hint) {
  const n = path.samples.length;
  let r;
  if (hint !== undefined && hint !== null && hint >= 0) {
    r = nearestOnPolyline(path.samples, closed, x, z, hint - 24, hint + 24);
    if (r.dist2 > 60 * 60) r = null;
  }
  if (!r) r = nearestOnPolyline(path.samples, closed, x, z, 0, closed ? n - 1 : n - 2);
  const a = path.samples[r.i];
  const b = path.samples[closed ? (r.i + 1) % n : Math.min(n - 1, r.i + 1)];
  const u = r.u;
  const px = a.x + (b.x - a.x) * u, pz = a.z + (b.z - a.z) * u;
  const nx = a.nx + (b.nx - a.nx) * u, nz = a.nz + (b.nz - a.nz) * u;
  const nl = Math.hypot(nx, nz) || 1;
  const lat = ((x - px) * nx + (z - pz) * nz) / nl;
  return {
    i: r.i, u,
    d: a.d + path.step * u,
    lat,
    y: a.y + (b.y - a.y) * u,
    w: a.w + (b.w - a.w) * u,
    nx: nx / nl, nz: nz / nl,
    tx: a.tx + (b.tx - a.tx) * u, tz: a.tz + (b.tz - a.tz) * u,
    dist: Math.sqrt(r.dist2),
  };
}

function rangeWeight(f, from, to, soft) {
  // Weight of lap fraction f inside [from, to] (wrapping), ramped over `soft` at both ends.
  const span = (((to - from) % 1) + 1) % 1;
  const rel = (((f - from) % 1) + 1) % 1;
  let r;
  if (rel <= span) r = Math.min(1, (rel + soft) / (2 * soft), (span - rel + soft) / (2 * soft));
  else r = (soft - Math.min(1 - rel, rel - span)) / (2 * soft);
  return Math.max(0, Math.min(1, r));
}

/** Build the full runtime description of a track. */
export function buildTrack(def) {
  const mainTrace = traceSpline(def.points, true);
  const main = resample(mainTrace, true);
  const S = main.samples;
  const n = S.length;
  const L = main.length;

  // Smooth heights and widths a little so the ribbon never kinks.
  const ys = smoothArray(S.map((s) => s.y), 6, true);
  const ws = smoothArray(S.map((s) => s.w), 6, true);
  S.forEach((s, i) => { s.y = ys[i]; s.w = ws[i]; });

  // Racing line: lean toward the inside of each bend, apex slightly late.
  const curvSm = smoothArray(S.map((s) => s.curv), 9, true);
  const raw = curvSm.map((k, i) => {
    const kLate = curvSm[(i + n - 4) % n];
    return Math.max(-1, Math.min(1, (k * 0.6 + kLate * 0.4) * 75));
  });
  const line = smoothArray(raw, 10, true);
  // Corner speed: the tightest curvature within the next ~40 m sets a target speed.
  const look = Math.round(40 / main.step);
  S.forEach((s, i) => {
    s.line = line[i] * (s.w * 0.5) * 0.55;
    let kMax = 0;
    for (let k = 0; k < look; k++) kMax = Math.max(kMax, Math.abs(curvSm[(i + k) % n]));
    s.speed = Math.min(40, Math.sqrt(24 / Math.max(kMax, 1e-4)));
    s.bank = Math.max(-1, Math.min(1, curvSm[i] * 40));
  });

  // Terrain sides along the lap.
  const terr = def.terrain ?? {};
  S.forEach((s) => {
    const f = s.d / L;
    for (const [from, to, side] of terr.sea ?? []) {
      const w = rangeWeight(f, from, to, 0.025);
      if (side === 'left' || side === 'both') s.seaL = Math.max(s.seaL, w);
      if (side === 'right' || side === 'both') s.seaR = Math.max(s.seaR, w);
    }
    for (const [from, to] of terr.gorge ?? []) s.gorge = Math.max(s.gorge, rangeWeight(f, from, to, 0.008));
  });

  const knotDist = mainTrace.knotLen.map((kl) => kl * (L / mainTrace.length));

  const track = {
    def, id: def.id, name: def.name,
    samples: S, step: main.step, length: L, knotDist,
    shortcut: null,
    checkpoints: [],
    wrap: (d) => ((d % L) + L) % L,
    locateMain: (x, z, hint) => locateOn(main, true, x, z, hint),
    pointAt: (d) => samplePoint(main, true, d),
  };
  for (let k = 0; k < RACE.checkpoints; k++) track.checkpoints.push((k * L) / RACE.checkpoints);

  if (def.shortcut) track.shortcut = buildShortcut(track, def.shortcut);
  track.boostPads = (def.boostPads ?? []).map((p) => ({ d: p.at * L, lateral: p.lateral, length: p.length, width: 5.2, onShortcut: false }));
  if (track.shortcut) {
    for (const f of def.shortcutPads ?? []) track.boostPads.push({ d: f * track.shortcut.length, lateral: 0, length: 8, width: 4.6, onShortcut: true });
  }
  track.itemSpots = [];
  for (const f of def.itemRows ?? []) {
    const s = track.pointAt(f * L);
    const slots = 4;
    for (let k = 0; k < slots; k++) {
      const lat = ((k + 0.5) / slots - 0.5) * s.w * 0.72;
      track.itemSpots.push({ x: s.x + s.nx * lat, z: s.z + s.nz * lat, y: s.y, d: f * L });
    }
  }
  if (track.shortcut) {
    for (const f of def.shortcutItems ?? []) {
      const sc = track.shortcut;
      const s = samplePoint(sc, false, f * sc.length);
      for (const lat of [-1.6, 1.6]) track.itemSpots.push({ x: s.x + s.nx * lat, z: s.z + s.nz * lat, y: s.y, d: sc.progressAt(f * sc.length), shortcut: true });
    }
  }
  return track;
}

function samplePoint(path, closed, d) {
  const S = path.samples;
  const n = S.length;
  let f;
  if (closed) f = (((d % path.length) + path.length) % path.length) / path.step;
  else f = Math.max(0, Math.min(n - 1.0001, d / path.step));
  const i = Math.floor(f) % n;
  const u = f - Math.floor(f);
  const a = S[i], b = S[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
  const lerp = (p, q) => p + (q - p) * u;
  const tx = lerp(a.tx, b.tx), tz = lerp(a.tz, b.tz);
  const tl = Math.hypot(tx, tz) || 1;
  return {
    x: lerp(a.x, b.x), z: lerp(a.z, b.z), y: lerp(a.y, b.y), w: lerp(a.w, b.w),
    tx: tx / tl, tz: tz / tl, nx: -tz / tl, nz: tx / tl,
    line: lerp(a.line, b.line), speed: lerp(a.speed, b.speed), curv: lerp(a.curv, b.curv), i,
  };
}

function buildShortcut(track, sc) {
  const entryD = track.wrap(track.knotDist[sc.fromPoint] + sc.fromOffset);
  const exitD = track.wrap(track.knotDist[sc.toPoint] + sc.toOffset);
  const a = track.pointAt(entryD), b = track.pointAt(exitD);
  const span = track.wrap(exitD - entryD);
  const via = sc.via.map(([x, z], k) => {
    const t = (k + 1) / (sc.via.length + 1);
    const y = sc.height ?? a.y + (b.y - a.y) * t;
    return [x, z, y, sc.width];
  });
  const pts = [
    [a.x - a.tx * 25, a.z - a.tz * 25, a.y, sc.width],
    [a.x, a.z, a.y, sc.width],
    ...via,
    [b.x, b.z, b.y, sc.width],
    [b.x + b.tx * 25, b.z + b.tz * 25, b.y, sc.width],
  ];
  const trace = traceSpline(pts, false);
  const path = resample(trace, false);
  // Ease heights into the main road at both ends.
  const n = path.samples.length;
  path.samples.forEach((s, i) => {
    const t = i / (n - 1);
    const ends = Math.min(1, Math.min(t, 1 - t) / 0.18);
    const base = a.y + (b.y - a.y) * t;
    const target = sc.height ?? base;
    s.y = base + (target - base) * (ends * ends * (3 - 2 * ends));
  });
  const shortcut = {
    def: sc, name: sc.name, style: sc.style,
    samples: path.samples, step: path.step, length: path.length,
    entryD, exitD, span, width: sc.width,
    progressAt: (sd) => track.wrap(entryD + (Math.max(0, Math.min(path.length, sd)) / path.length) * span),
    locate: (x, z, hint) => locateOn(path, false, x, z, hint),
    pointAt: (d) => samplePoint(path, false, d),
    rampD: (sc.rampAt ?? 0.5) * path.length,
  };
  return shortcut;
}

/** Main-track wall limit (lateral distance from centreline). */
export function mainLimit(w) {
  return w * 0.5 + 6.5;
}
export function shortcutLimit(w, d = Infinity, length = Infinity) {
  // A funnel at both mouths so the branch-off is forgiving at speed.
  const end = Math.min(d, length - d);
  return w * 0.5 + 0.6 + Math.max(0, 1 - end / 34) * 7;
}

/**
 * Locate a world position against the union of the main corridor and the shortcut corridor.
 * Returns surface info, the race progress distance, and how far outside the walls the point is.
 */
export function locateKart(track, x, z, hints = {}) {
  const m = track.locateMain(x, z, hints.main);
  const res = {
    main: m, sc: null, onShortcut: false, surface: 'road', y: m.y, progress: m.d,
    outside: 0, pushX: 0, pushZ: 0, mainIndex: m.i, scIndex: -1, tx: m.tx, tz: m.tz, lateral: m.lat, width: m.w,
  };
  const mLim = mainLimit(m.w);
  const mExcess = Math.abs(m.lat) - mLim;
  let sExcess = Infinity;
  const sc = track.shortcut;
  if (sc) {
    const s = sc.locate(x, z, hints.sc);
    const endCap = (s.i <= 0 && s.u <= 0) || (s.i >= sc.samples.length - 2 && s.u >= 1);
    if (!endCap) {
      res.sc = s;
      sExcess = Math.abs(s.lat) - shortcutLimit(sc.width, s.d, sc.length);
    }
  }
  const onMainRoad = Math.abs(m.lat) <= m.w * 0.5 + 1.2;
  const onScDeck = res.sc && Math.abs(res.sc.lat) <= sc.width * 0.5 + 0.3;
  if (onScDeck && !onMainRoad) {
    res.onShortcut = true;
    res.y = res.sc.y;
    res.progress = sc.progressAt(res.sc.d);
    res.scIndex = res.sc.i;
    res.tx = res.sc.tx; res.tz = res.sc.tz;
    res.lateral = res.sc.lat;
    res.width = sc.width;
    res.surface = 'shortcut';
  } else if (!onMainRoad) {
    res.surface = res.sc && sExcess < 0 ? 'shortcut-edge' : 'offroad';
    if (res.sc && sExcess < 0) {
      res.y = res.sc.y; res.onShortcut = true; res.progress = sc.progressAt(res.sc.d); res.scIndex = res.sc.i;
    }
  }
  if (mExcess > 0 && sExcess > 0) {
    if (mExcess <= sExcess || !res.sc) {
      const sgn = Math.sign(m.lat) || 1;
      res.outside = mExcess;
      res.pushX = -m.nx * sgn; res.pushZ = -m.nz * sgn;
    } else {
      const sgn = Math.sign(res.sc.lat) || 1;
      res.outside = sExcess;
      res.pushX = -res.sc.nx * sgn; res.pushZ = -res.sc.nz * sgn;
      res.y = res.sc.y;
    }
  }
  return res;
}
