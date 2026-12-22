// Renders the four showcase screenshots in headless Google Chrome and play-tests the real game.
//
//   node tools/play-and-capture.mjs            # capture screenshots/ + play-test
//   node tools/play-and-capture.mjs --play     # play-test only
//
// Capture: loads game/index.html?shot=<name>&seed=1 for each entry in shots.json, waits for the
// game to flag __shotReady, and saves the viewport as a 1280x720 JPEG (quality stepped down until
// the file fits the size budget). Play-test: loads the normal page, starts a race with the
// keyboard, drives a lap segment with W/A/D, drifts with Space, fires an item with E, pauses with P,
// and fails on any console error, page exception, failed request or request leaving the local server.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, waitFor, jpegSize } from './browser.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = JSON.parse(readFileSync(join(ROOT, 'shots.json'), 'utf8'));
const MAX_BYTES = 256 * 1024;
const TARGET_BYTES = 210 * 1024;
const PORT = 8700 + Math.floor(Math.random() * 200);
const ORIGIN = `http://localhost:${PORT}`;
const playOnly = process.argv.includes('--play');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const failures = [];
const check = (ok, label) => { console.log(`${ok ? '  ok ' : ' FAIL'}  ${label}`); if (!ok) failures.push(label); };

const server = spawn(process.execPath, ['serve.ts', '--port', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
await sleep(700);
const page = await launchBrowser({ width: 1280, height: 720 });

// --- Watch everything the page does --------------------------------------------------------
const problems = [];
const requests = [];
page.on('Runtime.exceptionThrown', (e) => problems.push(`exception: ${e.exceptionDetails.exception?.description ?? e.exceptionDetails.text}`));
page.on('Runtime.consoleAPICalled', (e) => {
  if (e.type === 'error' || e.type === 'assert') problems.push(`console.${e.type}: ${e.args.map((a) => a.value ?? a.description).join(' ')}`);
});
page.on('Log.entryAdded', (e) => { if (e.entry.level === 'error') problems.push(`log: ${e.entry.text} ${e.entry.url ?? ''}`); });
page.on('Network.requestWillBeSent', (e) => requests.push(e.request.url));
page.on('Network.loadingFailed', (e) => problems.push(`request failed: ${e.errorText}`));
page.on('Network.responseReceived', (e) => { if (e.response.status >= 400) problems.push(`HTTP ${e.response.status}: ${e.response.url}`); });

async function open(url) {
  await page.send('Page.navigate', { url });
  await waitFor(page, 'document.readyState === "complete" && !!window.__game', 60000);
}

// --- 1. Screenshots ----------------------------------------------------------------------------
if (!playOnly) {
  const outDir = join(ROOT, 'screenshots');
  mkdirSync(outDir, { recursive: true });
  for (const f of readdirSync(outDir)) rmSync(join(outDir, f));
  console.log('Capturing screenshots');
  for (const shot of SHOTS) {
    await open(`${ORIGIN}/index.html?shot=${shot.shot}&seed=${shot.seed}`);
    await waitFor(page, 'window.__shotReady === true', 180000);
    await sleep(150);
    let quality = 90, buf;
    for (;;) {
      buf = await page.screenshot(quality);
      if (buf.length <= TARGET_BYTES || quality <= 40) break;
      quality -= 4;
    }
    writeFileSync(join(outDir, shot.file), buf);
    const dim = jpegSize(buf);
    check(dim?.width === 1280 && dim?.height === 720 && buf.length <= MAX_BYTES,
      `${shot.file}: ${dim?.width}x${dim?.height}, ${(buf.length / 1024).toFixed(1)} KiB (q${quality})`);
  }
}

// --- 2. Play-test the normal page ------------------------------------------------------------
console.log('Play-testing index.html');
await open(`${ORIGIN}/index.html`);
await sleep(1500);

const key = async (type, code, keyName = code) => page.send('Input.dispatchKeyEvent', {
  type, code, key: keyName, windowsVirtualKeyCode: { Enter: 13, Space: 32, KeyW: 87, KeyA: 65, KeyD: 68, KeyE: 69, KeyP: 80 }[code] ?? 0,
});
const tap = async (code, keyName) => { await key('keyDown', code, keyName); await sleep(60); await key('keyUp', code, keyName); };
const frameHash = async () => createHash('sha1').update(await page.screenshot(60)).digest('hex');
const state = () => page.evaluate(`(() => { const g = window.__game, w = g.world, k = w.karts[0];
  return { mode: g.mode, phase: w.phase, raceTime: w.raceTime, raceDist: k.raceDist, speed: k.speed,
    drifts: k.stats.driftBoosts, tier: k.drift.tier, item: k.item, lap: k.lap, place: k.place,
    title: !document.getElementById('title').hidden && getComputedStyle(document.getElementById('title')).display !== 'none' }; })()`);

const s0 = await state();
check(s0.mode === 'title' && s0.title, 'title screen is up on load');
const h0 = await frameHash();
await sleep(800);
check((await frameHash()) !== h0, 'title attract mode animates');

await tap('Enter', 'Enter');
await waitFor(page, 'window.__game.mode === "race"', 10000);
check(true, 'Enter starts a race');
await waitFor(page, 'window.__game.world.phase === "racing"', 30000);

// Autopilot that only touches the keyboard: aim at the centreline ~16 m ahead.
const steerCmd = `(() => { const g = window.__game, w = g.world, k = w.karts[0], T = w.track;
  const p = T.pointAt((k.progress + 16) % T.length);
  const dx = p.x - k.x, dz = p.z - k.z, fx = Math.cos(k.heading), fz = Math.sin(k.heading);
  return Math.atan2(fx * dz - fz * dx, fx * dx + fz * dz); })()`;
let held = null;
async function steerTo(code) {
  if (held === code) return;
  if (held) await key('keyUp', held);
  if (code) await key('keyDown', code);
  held = code;
}
async function drive(seconds, { drift = false } = {}) {
  const t0 = Date.now();
  while (Date.now() - t0 < seconds * 1000) {
    const err = await page.evaluate(steerCmd);
    await steerTo(err > 0.05 ? 'KeyD' : err < -0.05 ? 'KeyA' : (drift ? 'KeyD' : null));
    await sleep(70);
  }
}

const startDist = (await state()).raceDist;
const hRace0 = await frameHash();
await key('keyDown', 'KeyW', 'w');
await drive(6);
const s1 = await state();
check(s1.raceTime > 0.5, `race clock advances (raceTime ${s1.raceTime.toFixed(2)} s)`);
check(s1.raceDist - startDist > 25, `player kart drives forward (${(s1.raceDist - startDist).toFixed(1)} m)`);
check(s1.speed > 5, `player kart has speed (${s1.speed.toFixed(1)} m/s)`);
check((await frameHash()) !== hRace0, 'rendered frames change while racing');

// Drift: hold Space while steering into the next bend.
await key('keyDown', 'Space', ' ');
let maxTier = 0;
for (let i = 0; i < 25; i++) {
  await drive(0.12, { drift: true });
  maxTier = Math.max(maxTier, (await state()).tier);
}
await key('keyUp', 'Space', ' ');
await drive(1);
const s2 = await state();
check(maxTier >= 1 || s2.drifts > s1.drifts, `drift charges a spark tier (max tier ${maxTier}, drift boosts ${s2.drifts})`);

// Keep driving until a crate gives us an item, then fire it.
let gotItem = false;
for (let i = 0; i < 40 && !gotItem; i++) { await drive(0.5); gotItem = !!(await state()).item; }
if (gotItem) {
  await page.evaluate('new Promise((r) => { const t = () => window.__game.world.karts[0].rouletteTimer > 0 ? setTimeout(t, 100) : r(); t(); })');
  const before = (await state()).item;
  await tap('KeyE', 'e');
  await drive(0.6);
  check((await state()).item !== before || before === 'triple', `item fires with E (${before})`);
} else {
  check(false, 'picked up an item crate while driving');
}

// Pause / resume.
await tap('KeyP', 'p');
await sleep(300);
const sp = await state();
await sleep(500);
const sp2 = await state();
check(sp.mode === 'paused' && sp2.raceTime === sp.raceTime, 'P pauses the race clock');
await tap('KeyP', 'p');
await sleep(400);
check((await state()).mode === 'race', 'P resumes');
await drive(1.5);
await steerTo(null);
await key('keyUp', 'KeyW', 'w');
const s3 = await state();
check(s3.raceTime > sp2.raceTime, `HUD timer keeps advancing after resume (${s3.raceTime.toFixed(2)} s, place ${s3.place})`);

// --- 3. Network + error audit -------------------------------------------------------------------
const external = requests.filter((u) => !u.startsWith(ORIGIN) && !u.startsWith('data:') && !u.startsWith('blob:'));
check(external.length === 0, `no requests leave the local server (${requests.length} requests total)`);
for (const u of external) console.log('       external:', u);
check(problems.length === 0, 'no console errors, page exceptions or failed requests');
for (const p of problems) console.log('      ', p);

await page.close();
server.kill();
console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nAll play-test checks passed');
process.exit(failures.length ? 1 : 0);
