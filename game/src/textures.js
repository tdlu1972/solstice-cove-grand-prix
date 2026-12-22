// Procedural canvas textures: asphalt, rumble curbs, checkered line, planks, stone, terrain detail,
// boost chevrons, banners, spectators, number plates and signs. Nothing is loaded from disk.

import { createRng } from './random.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function speckle(g, w, h, count, colors, rng, size = [1, 2]) {
  for (let i = 0; i < count; i++) {
    g.fillStyle = rng.pick(colors);
    const s = rng.range(size[0], size[1]);
    g.fillRect(rng.range(0, w), rng.range(0, h), s, s);
  }
}

export function asphaltTexture() {
  const [c, g] = canvas(256, 512);
  const rng = createRng(5);
  g.fillStyle = '#6d6a6e';
  g.fillRect(0, 0, 256, 512);
  speckle(g, 256, 512, 9000, ['#5f5c61', '#7b787c', '#666368', '#83807f', '#575459'], rng, [1, 2.4]);
  // Worn racing groove down the middle third.
  const grd = g.createLinearGradient(0, 0, 256, 0);
  grd.addColorStop(0, 'rgba(0,0,0,0)');
  grd.addColorStop(0.3, 'rgba(30,26,30,0.18)');
  grd.addColorStop(0.5, 'rgba(30,26,30,0.06)');
  grd.addColorStop(0.7, 'rgba(30,26,30,0.18)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 512);
  // Crisp white edge lines.
  g.fillStyle = '#f4f1ea';
  g.fillRect(5, 0, 6, 512);
  g.fillRect(245, 0, 6, 512);
  return c;
}

export function curbTexture() {
  const [c, g] = canvas(64, 128);
  for (let i = 0; i < 2; i++) {
    g.fillStyle = i ? '#fff4e0' : '#e23d33';
    g.fillRect(0, i * 64, 64, 64);
  }
  const shade = g.createLinearGradient(0, 0, 64, 0);
  shade.addColorStop(0, 'rgba(0,0,0,0.25)');
  shade.addColorStop(0.25, 'rgba(255,255,255,0.12)');
  shade.addColorStop(1, 'rgba(0,0,0,0.12)');
  g.fillStyle = shade;
  g.fillRect(0, 0, 64, 128);
  return c;
}

export function checkerTexture(cols = 12, rows = 3) {
  const [c, g] = canvas(cols * 16, rows * 16);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    g.fillStyle = (x + y) % 2 ? '#141414' : '#fafafa';
    g.fillRect(x * 16, y * 16, 16, 16);
  }
  return c;
}

export function plankTexture() {
  const [c, g] = canvas(128, 256);
  const rng = createRng(9);
  const tones = ['#b07a46', '#a26d3c', '#bb8650', '#9b6536', '#b98047'];
  for (let y = 0; y < 256; y += 16) {
    g.fillStyle = rng.pick(tones);
    g.fillRect(0, y, 128, 15);
    g.fillStyle = 'rgba(60,35,15,0.25)';
    for (let k = 0; k < 6; k++) g.fillRect(rng.range(0, 128), y + rng.range(2, 13), rng.range(10, 50), 1);
    g.fillStyle = '#5a3a1e';
    g.fillRect(0, y + 15, 128, 1);
    g.fillStyle = '#3a2614';
    g.fillRect(8, y + 7, 3, 3);
    g.fillRect(117, y + 7, 3, 3);
  }
  return c;
}

export function stoneTexture(base = '#d8b48c') {
  const [c, g] = canvas(256, 128);
  const rng = createRng(13);
  g.fillStyle = '#8a6a50';
  g.fillRect(0, 0, 256, 128);
  for (let row = 0; row < 4; row++) {
    let x = row % 2 ? -24 : 0;
    while (x < 256) {
      const w = rng.range(36, 64);
      const l = rng.range(-14, 14);
      g.fillStyle = shadeHex(base, l);
      g.fillRect(x + 2, row * 32 + 2, w - 4, 28);
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fillRect(x + 2, row * 32 + 2, w - 4, 4);
      x += w;
    }
  }
  speckle(g, 256, 128, 900, ['rgba(0,0,0,0.12)', 'rgba(255,255,255,0.1)'], rng);
  return c;
}

function shadeHex(hex, delta) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + delta));
  const gg = Math.max(0, Math.min(255, ((n >> 8) & 255) + delta));
  const b = Math.max(0, Math.min(255, (n & 255) + delta));
  return `rgb(${r | 0},${gg | 0},${b | 0})`;
}

/** Neutral detail texture multiplied over terrain vertex colours. */
export function terrainDetailTexture() {
  const [c, g] = canvas(256, 256);
  const rng = createRng(21);
  g.fillStyle = '#d9d9d9';
  g.fillRect(0, 0, 256, 256);
  speckle(g, 256, 256, 7000, ['#c4c4c4', '#ececec', '#b8b8b8', '#f6f6f6'], rng, [1, 3]);
  for (let i = 0; i < 500; i++) {
    g.strokeStyle = rng.chance(0.5) ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.12)';
    const x = rng.range(0, 256), y = rng.range(0, 256);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + rng.range(-2, 2), y - rng.range(3, 7));
    g.stroke();
  }
  return c;
}

export function boostPadTexture() {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#2a1408';
  g.fillRect(0, 0, 128, 128);
  for (let k = 0; k < 2; k++) {
    const y = k * 64;
    const grd = g.createLinearGradient(0, y, 0, y + 64);
    grd.addColorStop(0, '#ffe25a');
    grd.addColorStop(1, '#ff6a1a');
    g.fillStyle = grd;
    g.beginPath();
    // Tip points toward +v, which the pad mesh maps to the direction of travel.
    g.moveTo(14, y + 12); g.lineTo(64, y + 54); g.lineTo(114, y + 12);
    g.lineTo(92, y + 12); g.lineTo(64, y + 34); g.lineTo(36, y + 12);
    g.closePath();
    g.fill();
  }
  g.strokeStyle = '#fff6c8';
  g.lineWidth = 5;
  g.strokeRect(2, -4, 124, 136);
  return c;
}

export function bannerTexture(title, subtitle) {
  const [c, g] = canvas(1024, 160);
  const grd = g.createLinearGradient(0, 0, 0, 160);
  grd.addColorStop(0, '#16336b');
  grd.addColorStop(1, '#0d1f45');
  g.fillStyle = grd;
  g.fillRect(0, 0, 1024, 160);
  g.fillStyle = '#ffb21c';
  g.fillRect(0, 0, 1024, 10);
  g.fillRect(0, 150, 1024, 10);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 76px "Lilita One", "Baloo 2", "Arial Black", sans-serif';
  g.lineWidth = 8;
  g.strokeStyle = '#08142e';
  g.strokeText(title, 512, 70);
  g.fillStyle = '#fff4d6';
  g.fillText(title, 512, 70);
  if (subtitle) {
    g.font = '700 30px "Nunito", "Arial", sans-serif';
    g.fillStyle = '#ffcf5a';
    g.fillText(subtitle, 512, 128);
  }
  return c;
}

export function spectatorTexture() {
  const [c, g] = canvas(256, 128);
  const rng = createRng(33);
  for (let row = 0; row < 8; row++) {
    g.fillStyle = row % 2 ? '#3b4a63' : '#32405a';
    g.fillRect(0, row * 16, 256, 16);
    for (let x = 2; x < 256; x += rng.range(6, 10)) {
      g.fillStyle = rng.pick(['#ff5a5f', '#ffd23f', '#3ec1d3', '#ffffff', '#ff9f1c', '#6a4c93', '#8ac926', '#f15bb5', '#1982c4']);
      g.beginPath();
      g.arc(x + 3, row * 16 + 9, 3.2, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = rng.pick(['#f1c27d', '#c68642', '#8d5524', '#ffdbac', '#e0ac69']);
      g.beginPath();
      g.arc(x + 3, row * 16 + 4, 2.2, 0, Math.PI * 2);
      g.fill();
    }
  }
  return c;
}

export function plateTexture(number, body, accent) {
  const [c, g] = canvas(128, 128);
  g.fillStyle = body;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(64, 64, 52, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = accent;
  g.stroke();
  g.fillStyle = '#111';
  g.font = '900 66px "Lilita One", "Arial Black", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(number).padStart(2, '0'), 64, 68);
  return c;
}

export function signTexture(text, arrow = 1, bg = '#ffb21c', fg = '#13213d') {
  const [c, g] = canvas(256, 128);
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 128);
  g.lineWidth = 10;
  g.strokeStyle = fg;
  g.strokeRect(5, 5, 246, 118);
  g.fillStyle = fg;
  g.font = '900 40px "Lilita One", "Arial Black", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 44);
  // Chevron arrows.
  for (let k = 0; k < 3; k++) {
    const x = 128 + (k - 1) * 46;
    g.beginPath();
    g.moveTo(x - 14 * arrow, 72); g.lineTo(x + 12 * arrow, 92); g.lineTo(x - 14 * arrow, 112);
    g.lineTo(x - 4 * arrow, 112); g.lineTo(x + 22 * arrow, 92); g.lineTo(x - 4 * arrow, 72);
    g.closePath();
    g.fill();
  }
  return c;
}

export function dirtTexture() {
  const [c, g] = canvas(128, 256);
  const rng = createRng(41);
  g.fillStyle = '#c9905c';
  g.fillRect(0, 0, 128, 256);
  speckle(g, 128, 256, 4000, ['#b47c4a', '#d9a36e', '#a86f40', '#e2b483'], rng, [1, 3]);
  g.fillStyle = 'rgba(90,50,20,0.18)';
  g.fillRect(30, 0, 14, 256);
  g.fillRect(84, 0, 14, 256);
  return c;
}

export function hedgeTexture() {
  const [c, g] = canvas(128, 128);
  const rng = createRng(51);
  g.fillStyle = '#2f6b2a';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 700; i++) {
    g.fillStyle = rng.pick(['#3f8a35', '#2a5e25', '#4c9c3f', '#24511f', '#5aab48']);
    g.beginPath();
    g.ellipse(rng.range(0, 128), rng.range(0, 128), rng.range(2, 5), rng.range(1.5, 3.5), rng.range(0, 3), 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

export function whiteTexture() {
  const [c, g] = canvas(4, 4);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 4, 4);
  return c;
}
