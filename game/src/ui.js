// DOM menus: title screen with track cards and mini-maps, pause panel, finish banner with the full
// standings table, and the optional on-screen touch buttons.

import { TRACKS } from './tracks.js';
import { getTrack } from './world.js';
import { PLACE_NAMES } from './config.js';
import { formatTime } from './race-rules.js';

const $ = (id) => document.getElementById(id);
const TIPS = [
  'Tip: the timber pier on Citrus Quay saves seconds — line up early, it branches off the harbour hairpin.',
  'Tip: hold a drift until the sparks glow magenta for the biggest mini-turbo.',
  'Tip: hit the throttle just as the last lamp turns green for a rocket start.',
  'Tip: Storm Bells come to racers at the back — they shield you and strike the leader.',
  'Tip: a Gale Ring also clears tar globs and rivals around you.',
  'Tip: every hit spins a kart exactly once, then it blinks invulnerable — no chain-spins.',
];

export class Ui {
  constructor(handlers) {
    this.h = handlers;
    this.screens = { title: $('title'), pause: $('pause'), finish: $('finish') };
    $('race-btn').onclick = () => handlers.race();
    $('resume-btn').onclick = () => handlers.resume();
    $('restart-btn').onclick = () => handlers.race();
    $('pause-tracks-btn').onclick = () => handlers.title();
    $('again-btn').onclick = () => handlers.race();
    $('tracks-btn').onclick = () => handlers.title();
    $('music-btn').onclick = () => { const on = handlers.music(); $('music-btn').textContent = `♪ Music: ${on ? 'on' : 'off'}`; };
    $('touch-btn').onclick = () => this.setTouch(!this.touchOn);
    this.touchOn = false;
    this.buildCards();
    $('tip').textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
  }

  setTouch(on) {
    this.touchOn = on;
    $('touch-btn').textContent = `Touch buttons: ${on ? 'on' : 'off'}`;
    this.syncTouch();
  }

  syncTouch(racing = this.racing) {
    this.racing = racing;
    $('touch').classList.toggle('hidden', !(this.touchOn && racing));
  }

  buildCards() {
    const wrap = $('cards');
    wrap.innerHTML = '';
    this.cards = TRACKS.map((def, i) => {
      const card = document.createElement('div');
      card.className = 'card';
      const cv = document.createElement('canvas');
      cv.width = 452; cv.height = 236;
      card.appendChild(cv);
      card.insertAdjacentHTML('beforeend', `<h3>${def.name}</h3><p>${def.tagline}</p><div class="best" data-best></div>`);
      card.onclick = () => this.h.select(i);
      card.ondblclick = () => this.h.race();
      wrap.appendChild(card);
      drawMiniTrack(cv, getTrack(def));
      return card;
    });
  }

  selectCard(i, bests) {
    this.cards.forEach((c, k) => {
      c.classList.toggle('sel', k === i);
      const b = bests[TRACKS[k].id];
      c.querySelector('[data-best]').textContent = b ? `Best race ${formatTime(b)}` : 'No record yet';
    });
  }

  show(name) {
    for (const [k, el] of Object.entries(this.screens)) el.classList.toggle('hidden', k !== name);
  }

  showFinish(world, standings) {
    const me = standings.find((r) => r.isPlayer) ?? standings[0];
    const place = me.place;
    $('finish-place').textContent = place === 1 ? '1ST PLACE!' : `${PLACE_NAMES[place - 1]} PLACE`;
    $('finish-sub').textContent = `FINISH — LAP ${world.laps}/${world.laps} · ${formatTime(me.time)}`;
    const rows = standings.map((r) => `<tr class="${r.isPlayer ? 'me' : ''}"><td>${r.place}</td><td><span class="chip" style="background:${r.color}">${String(r.number).padStart(2, '0')}</span>${r.isPlayer ? 'YOU' : r.name}</td><td class="${r.projected ? 'proj' : ''}">${formatTime(r.time)}${r.projected ? '*' : ''}</td><td>${formatTime(r.bestLap)}</td><td>${r.driftBoosts}</td><td>${r.itemsHit}</td></tr>`).join('');
    $('results').innerHTML = `<tr><th>POS</th><th>RACER</th><th>TIME</th><th>BEST LAP</th><th>DRIFT BOOSTS</th><th>HITS</th></tr>${rows}`;
    this.show('finish');
  }
}

/** Draw a track's outline, shortcut and start line onto a small canvas. */
export function drawMiniTrack(cv, track) {
  const g = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of track.samples) { minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); minZ = Math.min(minZ, s.z); maxZ = Math.max(maxZ, s.z); }
  const pad = 22;
  const sc = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxZ - minZ));
  const ox = (W - (maxX - minX) * sc) / 2, oz = (H - (maxZ - minZ) * sc) / 2;
  const f = (x, z) => [ox + (x - minX) * sc, oz + (z - minZ) * sc];
  g.clearRect(0, 0, W, H);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const path = (pts, close) => { g.beginPath(); pts.forEach((s, i) => { const [x, z] = f(s.x, s.z); if (i) g.lineTo(x, z); else g.moveTo(x, z); }); if (close) g.closePath(); };
  path(track.samples, true); g.strokeStyle = '#0a1630'; g.lineWidth = 18; g.stroke();
  path(track.samples, true); g.strokeStyle = '#ffffff'; g.lineWidth = 11; g.stroke();
  path(track.samples, true); g.strokeStyle = '#ff6b4a'; g.lineWidth = 2; g.setLineDash([6, 6]); g.stroke(); g.setLineDash([]);
  if (track.shortcut) {
    path(track.shortcut.samples, false); g.strokeStyle = '#0a1630'; g.lineWidth = 10; g.stroke();
    path(track.shortcut.samples, false); g.strokeStyle = '#ffc23a'; g.lineWidth = 6; g.setLineDash([8, 6]); g.stroke(); g.setLineDash([]);
  }
  const s0 = track.samples[0];
  const [sx, sz] = f(s0.x, s0.z);
  g.save(); g.translate(sx, sz); g.rotate(Math.atan2(s0.tz, s0.tx));
  for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(-4 + i * 4, -8 + j * 4, 4, 4); }
  g.restore();
}
