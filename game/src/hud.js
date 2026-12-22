// In-race HUD on a 2D canvas: position badge, lap and timer, item slot with roulette, minimap with
// the dashed shortcut, speedometer with drift-charge arc, countdown, toasts, warnings and speed lines.

import { RACE, PLACE_NAMES, PHYSICS, GAME_TITLE, DRIFT } from './config.js';
import { ITEMS, ITEM_IDS } from './items.js';
import { formatTime } from './race-rules.js';
import { TIER_COLORS } from './effects.js';

const DISPLAY = '"Lilita One", "Baloo 2", "Arial Black", Impact, sans-serif';
const BODY = '"Nunito", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
const PLACE_GRAD = [['#fff27a', '#ffb000'], ['#f4f7fb', '#9fb0c4'], ['#ffc48a', '#c8692a'], ['#8fe3ff', '#2f7fd8'], ['#8fe3ff', '#2f7fd8'], ['#8fe3ff', '#2f7fd8']];

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function pill(g, x, y, w, h, fill = 'rgba(10,22,44,0.72)', stroke = 'rgba(255,255,255,0.22)') {
  rr(g, x, y, w, h, h / 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = stroke;
  g.stroke();
}

function text(g, str, x, y, size, color, { font = DISPLAY, align = 'left', stroke = '#0a1630', sw = 0, base = 'alphabetic', weight = '' } = {}) {
  g.font = `${weight} ${size}px ${font}`;
  g.textAlign = align;
  g.textBaseline = base;
  if (sw) {
    g.lineJoin = 'round';
    g.lineWidth = sw;
    g.strokeStyle = stroke;
    g.strokeText(str, x, y);
  }
  g.fillStyle = color;
  g.fillText(str, x, y);
}

/** Vector icon for each item, drawn centred at (x, y) with radius r. */
export function drawItemIcon(g, id, x, y, r) {
  g.save();
  g.translate(x, y);
  const s = r / 40;
  g.scale(s, s);
  g.lineJoin = 'round';
  const can = (cx, cy, sc) => {
    g.save(); g.translate(cx, cy); g.scale(sc, sc);
    g.fillStyle = '#ff5a1f'; g.beginPath(); g.moveTo(-6, -30); g.quadraticCurveTo(0, -46, 6, -30); g.fill();
    g.fillStyle = '#ffd23f'; g.beginPath(); g.moveTo(-3, -30); g.quadraticCurveTo(0, -40, 3, -30); g.fill();
    rr(g, -14, -28, 28, 50, 8);
    const gr = g.createLinearGradient(-14, 0, 14, 0); gr.addColorStop(0, '#ff9a2a'); gr.addColorStop(0.5, '#ffd06a'); gr.addColorStop(1, '#e0620f');
    g.fillStyle = gr; g.fill(); g.lineWidth = 4; g.strokeStyle = '#4a1d05'; g.stroke();
    g.fillStyle = '#fff6d0'; g.beginPath(); g.moveTo(3, -18); g.lineTo(-7, 0); g.lineTo(0, 0); g.lineTo(-4, 14); g.lineTo(8, -4); g.lineTo(1, -4); g.closePath(); g.fill();
    g.restore();
  };
  switch (id) {
    case 'turbo': can(0, 6, 1.05); break;
    case 'triple': can(-18, 12, 0.7); can(18, 12, 0.7); can(0, -2, 0.8); break;
    case 'tar': {
      g.strokeStyle = '#ffd21f'; g.lineWidth = 6; g.setLineDash([9, 7]); g.beginPath(); g.ellipse(0, 14, 34, 14, 0, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#2c1838'; g.beginPath(); g.ellipse(0, 6, 24, 18, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(-12, -10, 9, 0, Math.PI * 2); g.arc(10, -14, 11, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#7a5a92'; g.beginPath(); g.ellipse(6, -16, 5, 3, -0.5, 0, Math.PI * 2); g.fill();
      break;
    }
    case 'bumper': {
      const gr = g.createRadialGradient(-8, -8, 4, 0, 0, 32); gr.addColorStop(0, '#fff3b0'); gr.addColorStop(0.5, '#f1b62c'); gr.addColorStop(1, '#9a6208');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 30, 0, Math.PI * 2); g.fill();
      g.lineWidth = 4; g.strokeStyle = '#4a2c02'; g.stroke();
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.fillStyle = '#6b4204'; g.beginPath(); g.arc(Math.cos(a) * 22, Math.sin(a) * 22, 4, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#fff6cf'; g.beginPath(); g.arc(0, 0, 8, 0, Math.PI * 2); g.fill();
      break;
    }
    case 'gale': {
      g.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        g.strokeStyle = ['#1fc8b8', '#5fe8da', '#c8fff8'][i]; g.lineWidth = 7 - i;
        g.beginPath(); g.arc(0, 0, 32 - i * 10, i * 0.9, i * 0.9 + Math.PI * 1.5); g.stroke();
      }
      g.fillStyle = '#e8fffb'; g.beginPath(); g.arc(0, 0, 5, 0, Math.PI * 2); g.fill();
      break;
    }
    case 'bell': {
      const gr = g.createLinearGradient(-26, 0, 26, 0); gr.addColorStop(0, '#c98a12'); gr.addColorStop(0.45, '#ffe58a'); gr.addColorStop(1, '#b0700a');
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(-8, -28); g.quadraticCurveTo(0, -36, 8, -28); g.quadraticCurveTo(20, -20, 20, 4); g.lineTo(28, 18); g.lineTo(-28, 18); g.lineTo(-20, 4); g.quadraticCurveTo(-20, -20, -8, -28); g.closePath(); g.fill();
      g.lineWidth = 4; g.strokeStyle = '#4a2c02'; g.stroke();
      g.fillStyle = '#6b4204'; g.beginPath(); g.arc(0, 24, 6, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#7ff3ff'; g.lineWidth = 3;
      for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(sx * 30, -24); g.lineTo(sx * 38, -14); g.lineTo(sx * 32, -12); g.lineTo(sx * 40, 0); g.stroke(); }
      break;
    }
    default: break;
  }
  g.restore();
}

export class Hud {
  constructor(canvas) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.toasts = [];
    this.trackKey = null;
    this.map = null;
    this.showBanner = true;
  }

  reset() { this.toasts = []; }

  resize(w, h) {
    if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; }
  }

  toast(msg, color = '#fff', size = 54, life = 1.6, y = 0.34) {
    this.toasts = this.toasts.filter((t) => t.y !== y);
    this.toasts.push({ msg, color, size, life, age: 0, y });
  }

  onEvent(e, world, viewer) {
    const me = world.karts[viewer];
    switch (e.type) {
      case 'lap': if (e.kart === me) this.toast(e.final ? 'FINAL LAP!' : `LAP ${e.lap}/${world.laps}`, e.final ? '#ffd23f' : '#ffffff', 72, 2); break;
      case 'hit':
        if (e.kart === me) this.toast('SPUN OUT!', '#ff6b5a', 60, 1.2);
        else if (e.by === me) this.toast(`HIT ${e.kart.name.toUpperCase()}!`, '#7dffb0', 44, 1.3, 0.46);
        break;
      case 'mini-turbo': if (e.kart === me) this.toast(['', 'MINI-TURBO', 'SUPER TURBO', 'ULTRA TURBO'][e.tier], TIER_COLORS[e.tier], 34, 0.9, 0.62); break;
      case 'rocket-start': if (e.kart === me) this.toast('ROCKET START!', '#ffd23f', 40, 1.4, 0.575); break;
      case 'item-use': if (e.kart === me && e.item === 'bell') this.toast('STORM BELL → LEADER!', '#ffd23f', 38, 1.4, 0.46); break;
      default: break;
    }
  }

  buildMap(track, size) {
    const pts = track.samples.filter((_, i) => i % 3 === 0).map((s) => [s.x, s.z]);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    const pad = 16;
    const sc = (size - pad * 2) / Math.max(maxX - minX, maxZ - minZ);
    const ox = pad + ((size - pad * 2) - (maxX - minX) * sc) / 2, oz = pad + ((size - pad * 2) - (maxZ - minZ) * sc) / 2;
    const f = (x, z) => [ox + (x - minX) * sc, oz + (z - minZ) * sc];
    this.map = { f, pts: pts.map(([x, z]) => f(x, z)), sc, size, sc2: track.shortcut ? track.shortcut.samples.filter((_, i) => i % 2 === 0).map((s) => f(s.x, s.z)) : null };
    this.trackKey = track.id + size;
  }

  draw(world, viewer, dt, opts = {}) {
    const g = this.g;
    const W = this.c.width, H = this.c.height;
    const s = Math.min(W / 1280, H / 720);
    g.clearRect(0, 0, W, H);
    for (const t of this.toasts) t.age += dt;
    this.toasts = this.toasts.filter((t) => t.age < t.life);
    if (opts.hidden) return;
    const me = world.karts[viewer];
    const racing = world.phase !== 'title';

    // Speed lines while boosting.
    if (me.boostTimer > 0 && world.phase === 'racing') this.speedLines(g, W, H, Math.min(1, me.boostTimer * 2), world.time);

    g.save();
    g.scale(s, s);
    const VW = W / s, VH = H / s;
    this.positionPanel(g, world, me);
    const results = opts.results === true;
    if (!results) this.itemSlot(g, VW, me, world.time);
    this.minimap(g, VW, world, me);
    if (!results) this.speedo(g, VW, VH, me);
    if (!results) this.standings(g, world, me);
    if (opts.banner !== false && (world.phase === 'countdown' || (world.phase === 'racing' && world.raceTime < 2.6))) this.titleBanner(g, VW, VH, world);
    this.countdown(g, VW, VH, world);
    if (me.wrongWay > 1 && world.phase === 'racing') {
      if (Math.floor(world.time * 4) % 2 === 0) {
        pill(g, VW / 2 - 170, VH * 0.42, 340, 70, 'rgba(200,20,30,0.85)', '#fff');
        text(g, 'WRONG WAY', VW / 2, VH * 0.42 + 50, 48, '#fff', { align: 'center', sw: 6 });
      }
    }
    if (me.lockTimer > 0 && me.spinTimer <= 0 && Math.floor(world.time * 6) % 2 === 0) {
      pill(g, VW / 2 - 130, VH - 150, 260, 50, 'rgba(220,40,30,0.85)', '#ffd23f');
      text(g, '⚠ INCOMING!', VW / 2, VH - 114, 34, '#fff', { align: 'center', sw: 5 });
    }
    for (const t of this.toasts) {
      const a = Math.min(1, (t.life - t.age) * 3, t.age * 8);
      const pop = 1 + Math.max(0, 0.25 - t.age) * 1.2;
      g.globalAlpha = Math.max(0, a);
      g.save();
      g.translate(VW / 2, VH * t.y);
      g.scale(pop, pop);
      text(g, t.msg, 0, 0, t.size, t.color, { align: 'center', sw: Math.max(5, t.size / 7) });
      g.restore();
      g.globalAlpha = 1;
    }
    g.restore();
  }

  speedLines(g, W, H, k, time) {
    g.save();
    g.translate(W / 2, H * 0.48);
    const n = 42;
    for (let i = 0; i < n; i++) {
      const seed = Math.sin(i * 91.7 + Math.floor(time * 20) * 13.1) * 43758.5;
      const r = seed - Math.floor(seed);
      const a = (i / n) * Math.PI * 2 + r * 0.2;
      const r0 = Math.max(W, H) * (0.36 + r * 0.12), r1 = r0 + Math.max(W, H) * (0.12 + r * 0.2);
      g.strokeStyle = `rgba(255,255,255,${0.16 * k + r * 0.12 * k})`;
      g.lineWidth = 1.5 + r * 3;
      g.beginPath();
      g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0 * 0.62);
      g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1 * 0.62);
      g.stroke();
    }
    g.restore();
  }

  positionPanel(g, world, me) {
    const place = me.place;
    const x = 22, y = 18;
    const [c0, c1] = PLACE_GRAD[place - 1] ?? PLACE_GRAD[5];
    rr(g, x, y, 150, 104, 22);
    const gr = g.createLinearGradient(0, y, 0, y + 104);
    gr.addColorStop(0, c0); gr.addColorStop(1, c1);
    g.fillStyle = gr; g.fill();
    g.lineWidth = 5; g.strokeStyle = '#0a1630'; g.stroke();
    rr(g, x + 6, y + 6, 138, 40, 16);
    g.fillStyle = 'rgba(255,255,255,0.28)'; g.fill();
    text(g, PLACE_NAMES[place - 1], x + 72, y + 80, 70, '#ffffff', { align: 'center', sw: 9 });
    text(g, `/${world.karts.length}`, x + 140, y + 96, 22, '#0a1630', { align: 'right' });
    // Lap + timer.
    const lap = Math.max(1, Math.min(world.laps, me.lap));
    pill(g, x + 162, y + 4, 172, 50);
    text(g, 'LAP', x + 182, y + 40, 22, '#ffd23f');
    text(g, `${lap}/${world.laps}`, x + 230, y + 42, 36, '#ffffff', { sw: 0 });
    pill(g, x + 162, y + 60, 172, 42);
    const t = world.phase === 'countdown' ? 0 : me.finished ? me.finishTime : world.raceTime;
    text(g, formatTime(t), x + 248, y + 91, 28, '#ffffff', { align: 'center', font: BODY, weight: '800' });
    if (me.bestLap) text(g, `BEST ${formatTime(me.bestLap)}`, x + 248, y + 122, 17, '#d8f3ff', { align: 'center', font: BODY, weight: '800', sw: 4 });
  }

  standings(g, world, me) {
    const order = [...world.karts].sort((a, b) => a.place - b.place);
    const x = 22, y0 = 150;
    order.forEach((k, i) => {
      const y = y0 + i * 29;
      const mine = k === me;
      rr(g, x, y, mine ? 150 : 132, 25, 12.5);
      g.fillStyle = mine ? 'rgba(255,255,255,0.9)' : 'rgba(10,22,44,0.55)';
      g.fill();
      g.beginPath(); g.arc(x + 14, y + 12.5, 8, 0, Math.PI * 2); g.fillStyle = k.body; g.fill();
      g.lineWidth = 2; g.strokeStyle = mine ? '#0a1630' : '#fff'; g.stroke();
      text(g, String(i + 1), x + 32, y + 19, 17, mine ? '#0a1630' : '#ffd23f', { font: BODY, weight: '900' });
      text(g, k.isPlayerKart ? 'YOU' : k.name.toUpperCase(), x + 48, y + 19, 16, mine ? '#0a1630' : '#ffffff', { font: BODY, weight: '800' });
    });
  }

  itemSlot(g, VW, me, time) {
    const size = 96;
    const x = VW / 2 - size / 2, y = 14;
    rr(g, x, y, size, size, 24);
    g.fillStyle = 'rgba(10,22,44,0.72)'; g.fill();
    const id = me.rouletteTimer > 0 ? ITEM_IDS[Math.floor(time * 14) % ITEM_IDS.length] : me.item;
    g.lineWidth = 5;
    g.strokeStyle = id ? ITEMS[id].color : 'rgba(255,255,255,0.35)';
    g.stroke();
    rr(g, x + 7, y + 7, size - 14, size - 14, 18);
    g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.18)'; g.stroke();
    if (id) {
      g.save();
      if (me.rouletteTimer > 0) g.globalAlpha = 0.85;
      drawItemIcon(g, id, VW / 2, y + size / 2, 34);
      g.restore();
      if (!me.rouletteTimer && me.itemCharges > 1) {
        g.beginPath(); g.arc(x + size - 8, y + size - 8, 15, 0, Math.PI * 2); g.fillStyle = '#ffd23f'; g.fill();
        g.lineWidth = 3; g.strokeStyle = '#0a1630'; g.stroke();
        text(g, `×${me.itemCharges}`, x + size - 8, y + size - 1, 17, '#0a1630', { align: 'center', font: BODY, weight: '900' });
      }
      if (!me.rouletteTimer) {
        const name = ITEMS[id].name.toUpperCase();
        g.font = `800 17px ${BODY}`;
        const w = g.measureText(name).width + 66;
        pill(g, VW / 2 - w / 2, y + size + 6, w, 30);
        text(g, name, VW / 2 - 22, y + size + 27, 17, '#ffffff', { align: 'center', font: BODY, weight: '800' });
        rr(g, VW / 2 + w / 2 - 44, y + size + 10, 32, 22, 6);
        g.fillStyle = '#ffd23f'; g.fill();
        text(g, 'E', VW / 2 + w / 2 - 28, y + size + 27, 17, '#0a1630', { align: 'center', font: BODY, weight: '900' });
      }
    } else {
      text(g, 'ITEM', VW / 2, y + size / 2 + 8, 22, 'rgba(255,255,255,0.4)', { align: 'center' });
    }
  }

  minimap(g, VW, world, me) {
    const size = 236;
    if (this.trackKey !== world.track.id + size) this.buildMap(world.track, size);
    const m = this.map;
    const x0 = VW - size - 18, y0 = 14;
    rr(g, x0, y0, size, size, 26);
    g.fillStyle = 'rgba(10,22,44,0.6)'; g.fill();
    g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.25)'; g.stroke();
    g.save();
    g.translate(x0, y0);
    const path = (pts, closed) => { g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); if (closed) g.closePath(); };
    g.lineJoin = 'round'; g.lineCap = 'round';
    path(m.pts, true); g.strokeStyle = '#0a1630'; g.lineWidth = 13; g.stroke();
    path(m.pts, true); g.strokeStyle = '#e9eef5'; g.lineWidth = 8; g.stroke();
    if (m.sc2) {
      path(m.sc2, false); g.strokeStyle = '#0a1630'; g.lineWidth = 8; g.stroke();
      path(m.sc2, false); g.setLineDash([6, 5]); g.strokeStyle = '#ffc23a'; g.lineWidth = 4.5; g.stroke(); g.setLineDash([]);
    }
    // Start line.
    const st = world.track.samples[0];
    const [sx, sz] = m.f(st.x, st.z);
    g.save(); g.translate(sx, sz); g.rotate(Math.atan2(st.tz, st.tx) + Math.PI / 2);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(-8 + i * 4, -4 + j * 4, 4, 4); }
    g.restore();
    // Hazards.
    for (const h of world.hazards) { const [hx, hz] = m.f(h.x, h.z); g.fillStyle = '#ffd21f'; g.fillRect(hx - 2.5, hz - 2.5, 5, 5); }
    for (const p of world.projectiles) { const [hx, hz] = m.f(p.x, p.z); g.beginPath(); g.arc(hx, hz, 3.5, 0, Math.PI * 2); g.fillStyle = '#ffcf3a'; g.fill(); }
    // Karts (player last, on top).
    const order = [...world.karts].sort((a, b) => (a === me) - (b === me) || b.place - a.place);
    for (const k of order) {
      const [kx, kz] = m.f(k.x, k.z);
      if (k === me) {
        g.save(); g.translate(kx, kz); g.rotate(k.heading);
        g.beginPath(); g.moveTo(14, 0); g.lineTo(-6, -8); g.lineTo(-6, 8); g.closePath();
        g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#0a1630'; g.stroke();
        g.restore();
        g.beginPath(); g.arc(kx, kz, 8, 0, Math.PI * 2); g.fillStyle = k.body; g.fill();
        g.lineWidth = 3.5; g.strokeStyle = '#ffffff'; g.stroke();
      } else {
        g.beginPath(); g.arc(kx, kz, 6.5, 0, Math.PI * 2); g.fillStyle = k.body; g.fill();
        g.lineWidth = 2; g.strokeStyle = '#0a1630'; g.stroke();
      }
    }
    g.restore();
  }

  speedo(g, VW, VH, me) {
    const cx = VW - 120, cy = VH - 92, R = 84;
    const kmh = Math.round(Math.max(0, me.speed) * PHYSICS.speedDisplayScale);
    const maxK = PHYSICS.maxSpeed * PHYSICS.speedDisplayScale * 1.45;
    const a0 = Math.PI * 0.8, a1 = Math.PI * 2.2;
    g.beginPath(); g.arc(cx, cy, R + 10, 0, Math.PI * 2); g.fillStyle = 'rgba(10,22,44,0.66)'; g.fill();
    g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.25)'; g.stroke();
    g.lineCap = 'round';
    g.beginPath(); g.arc(cx, cy, R - 6, a0, a1); g.lineWidth = 12; g.strokeStyle = 'rgba(255,255,255,0.14)'; g.stroke();
    const f = Math.min(1, kmh / maxK);
    const boosting = me.boostTimer > 0;
    const gr = g.createLinearGradient(cx - R, 0, cx + R, 0);
    gr.addColorStop(0, '#3ee6ff'); gr.addColorStop(0.6, '#ffd23f'); gr.addColorStop(1, '#ff5a1f');
    g.beginPath(); g.arc(cx, cy, R - 6, a0, a0 + (a1 - a0) * f); g.lineWidth = 12; g.strokeStyle = boosting ? '#ff8a1c' : gr; g.stroke();
    // Drift charge arc (inner).
    const d = me.drift;
    if (d.active) {
      const maxC = DRIFT.tierCharge[2];
      const cf = Math.min(1, d.charge / maxC);
      g.beginPath(); g.arc(cx, cy, R - 24, a0, a1); g.lineWidth = 7; g.strokeStyle = 'rgba(255,255,255,0.12)'; g.stroke();
      g.beginPath(); g.arc(cx, cy, R - 24, a0, a0 + (a1 - a0) * cf); g.lineWidth = 7; g.strokeStyle = TIER_COLORS[d.tier]; g.stroke();
      for (const c of DRIFT.tierCharge) {
        const a = a0 + (a1 - a0) * (c / maxC);
        g.beginPath(); g.moveTo(cx + Math.cos(a) * (R - 30), cy + Math.sin(a) * (R - 30)); g.lineTo(cx + Math.cos(a) * (R - 18), cy + Math.sin(a) * (R - 18));
        g.lineWidth = 2; g.strokeStyle = '#0a1630'; g.stroke();
      }
      if (d.tier > 0) text(g, ['', 'I', 'II', 'III'][d.tier], cx, cy - 34, 22, TIER_COLORS[d.tier], { align: 'center', sw: 4 });
    }
    g.lineCap = 'butt';
    text(g, String(kmh), cx, cy + 14, 52, boosting ? '#ffd23f' : '#ffffff', { align: 'center', sw: 6 });
    text(g, 'KM/H', cx, cy + 40, 17, '#9fd8ff', { align: 'center', font: BODY, weight: '900' });
  }

  titleBanner(g, VW, VH, world) {
    const w = 470, h = 62;
    const x = VW / 2 - w / 2, y = VH - h - 22;
    const a = world.phase === 'racing' ? Math.max(0, 1 - (world.raceTime - 1.8) / 0.8) : 1;
    if (a <= 0) return;
    g.globalAlpha = a;
    rr(g, x, y, w, h, 18);
    const gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, 'rgba(22,51,107,0.9)'); gr.addColorStop(1, 'rgba(13,31,69,0.9)');
    g.fillStyle = gr; g.fill();
    g.lineWidth = 3; g.strokeStyle = '#ffb21c'; g.stroke();
    text(g, GAME_TITLE.toUpperCase(), VW / 2, y + 32, 27, '#fff4d6', { align: 'center' });
    text(g, `${world.track.name.toUpperCase()}  ·  ${world.laps} LAPS`, VW / 2, y + 53, 16, '#ffcf5a', { align: 'center', font: BODY, weight: '900' });
    g.globalAlpha = 1;
  }

  countdown(g, VW, VH, world) {
    let label = null, color = '#fff', t = 0;
    if (world.phase === 'countdown') {
      const n = Math.ceil(world.countdown);
      if (n <= 3) { label = String(n); t = 1 - (world.countdown - (n - 1)); color = ['#7dffb0', '#ffd23f', '#ff6b5a'][n - 1]; }
    } else if (world.phase === 'racing' && world.raceTime < 1.1) {
      label = 'GO!'; t = world.raceTime / 1.1; color = '#5dff8a';
    }
    if (!label) return;
    const cx = VW / 2, cy = VH * 0.36;
    const pop = (1.25 - Math.min(1, t * 4) * 0.25) * (label === 'GO!' ? 0.8 : 0.9);
    if (label === 'GO!') {
      g.save(); g.translate(cx, cy - 26);
      for (let i = 0; i < 16; i++) {
        g.rotate(Math.PI / 8);
        g.beginPath(); g.moveTo(-14, 70); g.lineTo(0, 230 + (i % 2) * 50); g.lineTo(14, 70); g.closePath();
        g.fillStyle = i % 2 ? 'rgba(255,230,90,0.42)' : 'rgba(120,255,160,0.38)'; g.fill();
      }
      g.restore();
    }
    g.save();
    g.translate(cx, cy);
    g.scale(pop, pop);
    g.globalAlpha = label === 'GO!' ? Math.max(0, Math.min(1, (1 - t) * 3)) : 1;
    text(g, label, 0, 36, label === 'GO!' ? 150 : 140, color, { align: 'center', sw: 16 });
    g.restore();
    g.globalAlpha = 1;
  }
}
