// Synthesised Web Audio: engine purr, drift screech, countdown chimes, item sounds, lap fanfares,
// victory chord and a light coastal groove. Starts only after a user gesture; silent when muted.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicOn = true;
    this.step = 0;
    this.nextNote = 0;
  }

  /** Create the context on the first user gesture (browsers require it). */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
    this.music = ctx.createGain(); this.music.gain.value = this.musicOn ? 0.32 : 0; this.music.connect(this.master);
    // Engine: two detuned oscillators through a low-pass filter.
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 600;
    this.eng1 = ctx.createOscillator(); this.eng1.type = 'sawtooth';
    this.eng2 = ctx.createOscillator(); this.eng2.type = 'square'; this.eng2.detune.value = 7;
    const g2 = ctx.createGain(); g2.gain.value = 0.45;
    this.eng1.connect(this.engFilter); this.eng2.connect(g2); g2.connect(this.engFilter);
    this.engFilter.connect(this.engGain); this.engGain.connect(this.sfx);
    this.eng1.start(); this.eng2.start();
    // Drift screech: looping noise through a band-pass.
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.screech = ctx.createBufferSource(); this.screech.buffer = this.noiseBuf; this.screech.loop = true;
    this.screechFilter = ctx.createBiquadFilter(); this.screechFilter.type = 'bandpass'; this.screechFilter.frequency.value = 1900; this.screechFilter.Q.value = 4;
    this.screechGain = ctx.createGain(); this.screechGain.gain.value = 0;
    this.screech.connect(this.screechFilter); this.screechFilter.connect(this.screechGain); this.screechGain.connect(this.sfx);
    this.screech.start();
    this.nextNote = ctx.currentTime + 0.1;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.05);
  }
  toggleMute() { this.setMuted(!this.muted); return this.muted; }
  toggleMusic() {
    this.musicOn = !this.musicOn;
    if (this.music) this.music.gain.setTargetAtTime(this.musicOn ? 0.32 : 0, this.ctx.currentTime, 0.1);
    return this.musicOn;
  }

  tone(freq, dur, { type = 'sine', vol = 0.3, at = 0, slide = 0, dest, attack = 0.005 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest ?? this.sfx);
    o.start(t); o.stop(t + dur + 0.05);
  }

  noise(dur, { vol = 0.3, at = 0, freq = 1200, q = 1, type = 'bandpass', sweep = 0, dest } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(freq * sweep, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest ?? this.sfx);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }

  bell(freq, vol = 0.25, at = 0) {
    for (const [m, v] of [[1, 1], [2.76, 0.5], [5.4, 0.25], [8.9, 0.12]]) this.tone(freq * m, 1.6 / Math.sqrt(m), { vol: vol * v, at });
  }

  /** React to a world event; `viewer` is the kart index the player hears closest. */
  onEvent(e, viewer) {
    if (!this.ctx) return;
    const mine = e.kart && e.kart.index === viewer;
    switch (e.type) {
      case 'count': this.tone(523, 0.22, { type: 'square', vol: 0.18 }); break;
      case 'go': this.tone(1046, 0.5, { type: 'square', vol: 0.2 }); this.tone(1568, 0.5, { type: 'triangle', vol: 0.12 }); break;
      case 'item-roll': if (mine) for (let i = 0; i < 9; i++) this.tone(900 + (i % 3) * 180, 0.05, { type: 'square', vol: 0.06, at: i * 0.12 }); break;
      case 'item-ready': if (mine) { this.tone(880, 0.12, { type: 'triangle', vol: 0.2 }); this.tone(1320, 0.25, { type: 'triangle', vol: 0.2, at: 0.08 }); } break;
      case 'box-break': if (mine) for (let i = 0; i < 4; i++) this.tone(1800 + Math.random() * 1600, 0.25, { vol: 0.05, at: i * 0.03 }); break;
      case 'item-use':
        if (!mine) break;
        if (e.item === 'turbo' || e.item === 'triple') { this.noise(0.7, { vol: 0.35, freq: 400, sweep: 6, q: 0.8 }); this.tone(180, 0.6, { type: 'sawtooth', vol: 0.12, slide: 3 }); }
        else if (e.item === 'tar') this.noise(0.25, { vol: 0.4, freq: 300, type: 'lowpass' });
        else if (e.item === 'bumper') this.tone(330, 0.4, { type: 'square', vol: 0.18, slide: 0.5 });
        else if (e.item === 'gale') this.noise(0.8, { vol: 0.35, freq: 2500, sweep: 0.2, q: 2 });
        else if (e.item === 'bell') { this.bell(660, 0.3); this.noise(0.6, { vol: 0.2, freq: 600, sweep: 4 }); }
        break;
      case 'hit':
        if (mine || (e.by && e.by.index === viewer)) {
          this.tone(600, 0.85, { type: 'triangle', vol: 0.22, slide: 0.3 });
          this.noise(0.2, { vol: 0.3, freq: 500, type: 'lowpass' });
        }
        break;
      case 'bell-strike': this.bell(440, 0.35); break;
      case 'bonk': this.tone(220, 0.3, { type: 'square', vol: 0.2, slide: 0.6 }); break;
      case 'mini-turbo': if (mine) { this.noise(0.45 + e.tier * 0.15, { vol: 0.25 + e.tier * 0.06, freq: 500, sweep: 5, q: 0.7 }); this.tone(300 + e.tier * 100, 0.3, { type: 'sawtooth', vol: 0.08, slide: 2 }); } break;
      case 'drift-tier': if (mine) this.tone([0, 880, 1175, 1568][e.tier], 0.12, { type: 'triangle', vol: 0.12 }); break;
      case 'boost-pad': if (mine) this.noise(0.5, { vol: 0.3, freq: 700, sweep: 4 }); break;
      case 'rocket-start': this.noise(0.6, { vol: 0.35, freq: 400, sweep: 6 }); break;
      case 'wall': if (mine) this.noise(0.15, { vol: Math.min(0.4, e.impact * 0.03), freq: 220, type: 'lowpass' }); break;
      case 'ramp': if (mine) this.tone(260, 0.35, { type: 'triangle', vol: 0.12, slide: 1.8 }); break;
      case 'lap':
        if (mine) {
          const base = e.final ? 784 : 659;
          [1, 1.25, 1.5, 2].forEach((m, i) => this.tone(base * m, 0.25, { type: 'square', vol: 0.12, at: i * 0.1 }));
          this.bell(base * 2, 0.15, 0.4);
        }
        break;
      case 'finish':
        if (mine) {
          [[523, 659, 784], [587, 740, 880], [659, 831, 988, 1319]].forEach((ch, i) => ch.forEach((f) => this.tone(f, i === 2 ? 1.6 : 0.3, { type: 'sawtooth', vol: 0.07, at: i * 0.28, attack: 0.03 })));
        }
        break;
      default: break;
    }
  }

  /** Per-frame continuous sounds and the music sequencer. */
  update(kart, racing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const sp = Math.max(0, kart ? kart.speed : 0);
    const boost = kart && kart.boostTimer > 0 ? 1 : 0;
    this.eng1.frequency.setTargetAtTime(48 + sp * 3.6 + boost * 30, t, 0.05);
    this.eng2.frequency.setTargetAtTime(48 * 1.5 + sp * 5.4 + boost * 45, t, 0.05);
    this.engFilter.frequency.setTargetAtTime(500 + sp * 45 + boost * 600, t, 0.05);
    this.engGain.gain.setTargetAtTime(racing ? 0.055 + sp * 0.0018 : 0, t, 0.1);
    const drifting = racing && kart && kart.drift.active && kart.hopY < 0.3;
    this.screechGain.gain.setTargetAtTime(drifting ? 0.05 + kart.drift.tier * 0.015 : 0, t, 0.04);
    if (drifting) this.screechFilter.frequency.setTargetAtTime(1700 + kart.drift.tier * 350, t, 0.1);
    this.sequence();
  }

  sequence() {
    const ctx = this.ctx;
    const spb = 60 / 116 / 4; // sixteenth notes
    const bass = [62, 0, 62, 0, 69, 0, 62, 0, 60, 0, 60, 0, 67, 0, 69, 0];
    const chords = [[74, 78, 81], [72, 76, 79], [67, 71, 74], [69, 72, 76]];
    while (this.nextNote < ctx.currentTime + 0.25) {
      const s = this.step % 16;
      const bar = Math.floor(this.step / 16) % 4;
      const at = this.nextNote - ctx.currentTime;
      const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
      const dest = this.music;
      if (bass[s]) this.tone(mtof(bass[s] - 24 + (bar === 2 ? -2 : bar === 3 ? 2 : 0)), 0.22, { type: 'triangle', vol: 0.5, at: Math.max(0, at), dest });
      if (s % 4 === 0) this.tone(110, 0.18, { vol: 0.6, slide: 0.35, at: Math.max(0, at), dest });
      if (s % 8 === 4) this.noise(0.12, { vol: 0.25, freq: 1800, q: 0.6, at: Math.max(0, at), dest });
      if (s % 2 === 1) this.noise(0.04, { vol: 0.12, freq: 8000, type: 'highpass', at: Math.max(0, at), dest });
      if ([0, 3, 6, 10, 12].includes(s)) {
        const ch = chords[bar];
        const n = ch[(s / 3) % 3 | 0];
        this.tone(mtof(n), 0.16, { type: 'square', vol: 0.09, at: Math.max(0, at), dest });
      }
      this.nextNote += spb;
      this.step++;
    }
  }
}
